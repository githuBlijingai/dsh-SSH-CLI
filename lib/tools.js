function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value === undefined ? null : value));
}

function output() {
  return {
    schema: { type: 'object', additionalProperties: true },
    render(_args, value) {
      return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
    },
  };
}

function publicStatus(status) {
  return {
    id: status.id,
    configured: status.configured,
    state: status.state,
    host: status.host,
    port: status.port,
    username: status.username,
    launchCommand: status.launchCommand,
    persistent: status.persistent,
    hasPassword: status.hasPassword,
    hostKeyPinned: status.hostKeyPinned,
    fingerprint: status.fingerprint,
    lastError: status.lastError,
  };
}

function completionNote(session, action) {
  if (session.state === 'error') {
    return 'The SSH session failed. Report lastError to the user; do not retry with the password.';
  }
  if (action === 'terminate') {
    return 'The remote task was terminated and the SSH session is disconnected.';
  }
  if (session.state === 'disconnected') {
    return session.config.persistent !== false
      ? 'The SSH session is detached. The persistent remote task may still be running; use start to reattach, or terminate to end it.'
      : 'The remote CLI is no longer connected. Use start to launch it again if needed.';
  }
  if (action === 'send' || action === 'read' || action === 'interrupt') {
    return 'newOutput contains text received since the previous tool read for this target. If the CLI may still be working, call read again; use interrupt to send Ctrl+C.';
  }
  return undefined;
}

function result(session, status, action) {
  const consumed = session.takeToolOutput();
  const note = completionNote(session, action);
  return jsonSafe({
    ...publicStatus(status),
    newOutput: consumed.text,
    newOutputTruncated: consumed.truncated,
    outputLost: consumed.lost,
    ...(note === undefined ? {} : { note }),
  });
}

function targetHint(status) {
  return status.configured
    ? 'Use start to open this target, or send to start and type in one step.'
    : 'Ask the user to edit this target in Settings → SSH CLI and fill in host, username, SSH password, and launch command.';
}

function sessionOptions(args) {
  const input = { ...args };
  if (args.wait_ms !== undefined) input.waitMs = args.wait_ms;
  if (args.idle_ms !== undefined) input.idleMs = args.idle_ms;
  return input;
}

/** One tool multiplexed over independent per-target SSH sessions. */
export function makeTools(service) {
  return [{
    name: 'ssh_cli',
    description: 'Start, type into, read, interrupt, detach from, or terminate vendor CLIs configured for the SSH CLI plugin on remote hosts. Each target id is independent. Persistent targets run inside remote tmux, so stop only detaches and start reattaches to the same task; terminate ends it. Call status without target to list targets. send automatically starts or reattaches the selected session when disconnected. Output is returned incrementally per target; use read for longer responses.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'start', 'send', 'read', 'interrupt', 'stop', 'terminate'],
          description: 'status lists all targets, or inspects one when target is given; start connects and attaches or launches the CLI; send types text into the CLI; read waits for more output; interrupt sends Ctrl+C; stop detaches (persistent tasks keep running); terminate ends the remote persistent task and disconnects.',
        },
        target: {
          type: 'string',
          description: 'Target id shown by action=status, for example "codex". Optional only when exactly one target is configured. Omit it with status to list all targets.',
        },
        text: {
          type: 'string',
          description: 'Text to type verbatim into the selected CLI. Use only with action=send. Limit 65536 characters.',
        },
        enter: {
          type: 'boolean',
          description: 'For send: append Enter after text. Defaults to true. Set false to type without submitting.',
        },
        wait_ms: {
          type: 'integer',
          minimum: 0,
          maximum: 30000,
          description: 'Maximum milliseconds to wait for output. Defaults to 8000 for send and read; read waits for new output only.',
        },
        idle_ms: {
          type: 'integer',
          minimum: 150,
          maximum: 5000,
          description: 'Return after output has been quiet this long. Defaults to 800 ms.',
        },
      },
      required: ['action'],
    },
    output: output(),
    timeoutMs: 60000,
    isConcurrencySafe() {
      return false;
    },
    async execute(args, exec) {
      const action = args?.action;
      if (!['status', 'start', 'send', 'read', 'interrupt', 'stop', 'terminate'].includes(action)) {
        throw new Error('Unknown ssh_cli action.');
      }

      if (action === 'status') {
        if (typeof args.target === 'string' && args.target.trim() !== '') {
          const session = service.sessionFor(args.target);
          const status = await session.status();
          const resultValue = result(session, status, action);
          resultValue.output = session.output.latest(4000);
          resultValue.hint = targetHint(status);
          return jsonSafe(resultValue);
        }
        const targets = await service.listStatuses();
        let hint;
        if (targets.length === 0) {
          hint = 'No targets are configured. Ask the user to open Settings → SSH CLI in DSH and add a target with host, username, SSH password, and launch command.';
        } else if (targets.length === 1) {
            hint = `Only target "${targets[0].id}" is configured; target may be omitted for start, send, read, interrupt, stop, and terminate.`;
        } else {
          hint = 'Pass target with start, send, read, interrupt, stop, and terminate. Each target has an independent session and output stream.';
        }
        return jsonSafe({ targets: targets.map(publicStatus), hint });
      }

      const session = service.sessionFor(args.target);
      if (action === 'start') {
        await session.start();
        return result(session, await session.status(), action);
      }
      if (action === 'send') {
        await session.send(sessionOptions(args), exec.signal);
        return result(session, await session.status(), action);
      }
      if (action === 'read') {
        if (session.state !== 'connected') throw new Error('This SSH CLI target is not connected. Call action=start first.');
        await session.waitForOutput(sessionOptions(args), exec.signal);
        return result(session, await session.status(), action);
      }
      if (action === 'interrupt') {
        await session.interrupt(sessionOptions(args), exec.signal);
        return result(session, await session.status(), action);
      }
      if (action === 'terminate') {
        await session.terminate();
        return result(session, await session.status(), action);
      }
      await session.stop();
      return result(session, await session.status(), action);
    },
  }];
}
