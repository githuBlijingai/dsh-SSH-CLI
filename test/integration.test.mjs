import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { normalizeConfig, prepareTarget, validateTargetId } from '../lib/config.js';
import { OutputBuffer } from '../lib/output.js';
import { createRemoteService } from '../lib/remote.js';
import {
  NO_TMUX_MARKER,
  buildJobAttachCommand,
  buildJobExitReadCommand,
  buildJobLogReadCommand,
  buildJobReattachCommand,
  buildJobTerminateCommand,
  buildTmuxAttachCommand,
  buildTmuxTerminateCommand,
  JOB_MISSING_MARKER,
  jobAttemptKey,
  jobSessionName,
  shellQuote,
  tmuxSessionName,
} from '../lib/tmux.js';
import {
  HOST_KEY_KEY,
  PASSWORD_KEY,
  RemoteCliService,
  hostKeyRecordKey,
  passwordRecordKey,
} from '../lib/service.js';
import { makeTools } from '../lib/tools.js';
import { FakeSshServer } from './fake-ssh-server.mjs';

class MemoryCredentials {
  constructor() {
    this.records = new Map();
  }

  async readRecord(key) {
    return this.records.get(key);
  }

  async modifyRecord(key, mutate) {
    const current = this.records.get(key);
    const next = await mutate(current);
    if (next === undefined) return current;
    this.records.set(key, next);
    return next;
  }

  async deleteRecord(key) {
    this.records.delete(key);
  }
}

function makeContext(credentials, config) {
  const entry = { config: structuredClone(config) };
  const edits = [];
  const editor = {
    async edit(target, change) {
      const next = change(target.config, {});
      target.config = next;
      edits.push(next);
    },
  };
  const ctx = {
    credentials,
    fiber: { entry },
    get(name) {
      if (name === 'configEditor') return editor;
      return undefined;
    },
  };
  return { ctx, entry, edits };
}

function jobsOptions(label) {
  return {
    jobsFile: path.join(
      os.tmpdir(),
      `dsh-ssh-cli-test-${process.pid}-${label}-${randomBytes(4).toString('hex')}.json`,
    ),
  };
}

const EMPTY_CONFIG = { targets: [] };
const EXEC = { signal: new AbortController().signal };

test('ANSI cleaning is incremental and keeps cursor reads independent', () => {
  const buffer = new OutputBuffer(100);
  buffer.append('\x1b[3');
  buffer.append('1mgreen\x1b[0m\r\n');
  assert.equal(buffer.latest(), 'green\n');
  const first = buffer.readSince(0);
  assert.equal(first.text, 'green\n');
  buffer.append('next');
  assert.equal(buffer.readSince(0).text, 'green\nnext');
  assert.equal(buffer.latest(4), 'next');
});

test('tmux persistence commands use stable session names and quote launch commands', () => {
  assert.equal(tmuxSessionName('codex'), 'dsh-ssh-cli-codex');
  assert.equal(shellQuote("a'b"), "'a'\\''b'");
  const attach = buildTmuxAttachCommand('codex', "claude --model 'x'");
  assert.match(attach, /^# __DSH_SSH_CLI_TMUX__:codex/);
  assert.match(attach, /SESSION='dsh-ssh-cli-codex'/);
  assert.match(attach, /tmux has-session -t "\$SESSION"/);
  assert.match(attach, /PIPE_CMD="cat >> \\"\$LOG\\""/);
  assert.match(attach, /tail -c 65536 "\$LOG"/);
  assert.match(attach, /tmux send-keys -t "\$SESSION" -l -- /);
  assert.match(attach, /; exit'/);
  assert.match(attach, /exec tmux attach-session -t "\$SESSION"/);
  assert.ok(attach.includes(NO_TMUX_MARKER));
  const terminate = buildTmuxTerminateCommand('codex');
  assert.match(terminate, /^# __DSH_SSH_CLI_TMUX_TERMINATE__:codex/);
  assert.match(terminate, /tmux kill-session -t "\$SESSION"/);
  assert.equal(jobAttemptKey('job-abc', 2), 'job-abc-2');
  assert.equal(jobSessionName('job-abc', 2), 'dsh-ssh-cli-job-job-abc-2');
  const jobAttach = buildJobAttachCommand('job-abc', 1, "echo 'hi'");
  assert.match(jobAttach, /^# __DSH_SSH_CLI_JOB__:job-abc-1/);
  assert.match(jobAttach, /^# __DSH_SSH_CLI_JOB_CMD__:/m);
  assert.match(jobAttach, /__dsh_job_code/);
  assert.match(jobAttach, /tmux send-keys -t "\$SESSION" -l -- /);
  assert.match(jobAttach, /exec tmux attach-session -t "\$SESSION"/);
  const jobReattach = buildJobReattachCommand('job-abc', 1);
  assert.match(jobReattach, /^# __DSH_SSH_CLI_JOB_REATTACH__:job-abc-1/);
  assert.ok(jobReattach.includes(JOB_MISSING_MARKER));
  assert.doesNotMatch(jobReattach, /new-session|send-keys/);
  const jobTerminate = buildJobTerminateCommand('job-abc', 1);
  assert.match(jobTerminate, /^# __DSH_SSH_CLI_JOB_TERMINATE__:job-abc-1/);
  assert.match(jobTerminate, /tmux kill-session -t "\$SESSION"/);
  assert.match(buildJobExitReadCommand('job-abc', 1), /# __DSH_SSH_CLI_JOB_EXIT__:job-abc-1/);
  assert.match(buildJobLogReadCommand('job-abc', 1), /# __DSH_SSH_CLI_JOB_LOG__:job-abc-1/);
});

test('target validation and legacy single-target config normalization', () => {
  assert.throws(() => prepareTarget({ id: 'Codex', host: '127.0.0.1', port: 22, username: 'root', launchCommand: 'cli' }), /目标 ID/);
  assert.throws(() => prepareTarget({ id: 'codex', host: 'ssh://1.2.3.4', port: 22, username: 'root', launchCommand: 'cli' }), /主机格式/);
  assert.throws(() => prepareTarget({ id: 'codex', host: '[::1]', port: 70000, username: 'root', launchCommand: 'cli' }), /端口/);
  assert.deepEqual(
    prepareTarget({ id: 'codex', host: '[::1]', port: '2222', username: ' root ', launchCommand: ' cli --flag ' }),
    { id: 'codex', host: '::1', port: 2222, username: 'root', launchCommand: 'cli --flag', persistent: true, maxConcurrency: 1 },
  );
  assert.equal(
    prepareTarget({ id: 'codex', host: '127.0.0.1', port: 22, username: 'root', launchCommand: 'cli', maxConcurrency: 4 }).maxConcurrency,
    4,
  );
  assert.throws(
    () => prepareTarget({ id: 'codex', host: '127.0.0.1', port: 22, username: 'root', launchCommand: 'cli', maxConcurrency: 17 }),
    /并发上限/,
  );
  assert.equal(validateTargetId('codex-review'), 'codex-review');
  assert.deepEqual(
    normalizeConfig({ host: 'legacy.example', port: 2222, username: 'ubuntu', launchCommand: 'vendor-cli' }).targets,
    [{ id: 'default', host: 'legacy.example', port: 2222, username: 'ubuntu', launchCommand: 'vendor-cli', persistent: true, maxConcurrency: 1 }],
  );
  assert.deepEqual(normalizeConfig({ host: '', port: 22, username: 'root', launchCommand: '' }).targets, []);
});

test('settings RPC bridge exposes the multi-target Host operations through DSH SRC metadata', async () => {
  const calls = [];
  const fakeService = {
    ctx: {},
    listStatuses: async () => [{ id: 'codex', configured: false }],
    saveTarget: async input => {
      calls.push(['save', input.id, input.host]);
      return { saved: true, id: input.id };
    },
    deleteTarget: async id => {
      calls.push(['delete', id]);
      return { deleted: true, id };
    },
  };
  const remote = createRemoteService(fakeService);
  assert.equal(remote.typertRemote.service, remote);
  assert.equal(remote.typertRemote.serviceKey, 'sshCli');
  assert.equal(remote.typertRemote.namespace, 'sshCli');
  const descriptor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(remote),
    '@deepseek-ai/dsh-typert-protocol/remote-methods',
  );
  assert.equal(descriptor.value.version, 1);
  assert.deepEqual(
    descriptor.value.methods.map(method => method.method),
    [
      'list', 'save', 'delete', 'start', 'stop', 'terminate', 'send', 'interrupt', 'forgetHostKey',
      'clusterStatus', 'listJobs', 'submitJob', 'jobSnapshot', 'cancelJob', 'retryJob', 'cleanupJobs',
    ],
  );
  assert.ok(descriptor.value.methods.every(method => method.invocation.kind === 'direct'));
  assert.deepEqual(await remote.list(), [{ id: 'codex', configured: false }]);
  assert.deepEqual(await remote.save({ id: 'codex', host: 'example.test' }), { saved: true, id: 'codex' });
  assert.deepEqual(await remote.delete({ id: 'codex' }), { deleted: true, id: 'codex' });
  assert.deepEqual(calls, [['save', 'codex', 'example.test'], ['delete', 'codex']]);
  assert.equal(remote.list.length, 0);
  assert.equal(remote.save.length, 1);
});

test('legacy single-target credentials are read and migrated when the target is saved', async () => {
  const credentials = new MemoryCredentials();
  credentials.records.set(PASSWORD_KEY, { kind: 'grant', payload: { password: 'legacy-secret' } });
  credentials.records.set(HOST_KEY_KEY, {
    kind: 'grant',
    payload: { host: 'old.example', port: 22, fingerprint: 'SHA256:legacy' },
  });
  const legacyConfig = { host: 'old.example', port: 22, username: 'root', launchCommand: 'vendor --old' };
  const initial = makeContext(credentials, legacyConfig);
  const jobs = jobsOptions('legacy');
  const manager = new RemoteCliService(initial.ctx, legacyConfig, jobs);
  const before = await manager.listStatuses();
  assert.equal(before.length, 1);
  assert.equal(before[0].id, 'default');
  assert.equal(before[0].configured, true);
  assert.equal(before[0].hostKeyPinned, true);
  assert.equal(before[0].fingerprint, 'SHA256:legacy');

  await manager.saveTarget({
    id: 'default',
    host: 'new.example',
    port: 2222,
    username: 'deploy',
    password: '',
    launchCommand: 'vendor --new',
    persistent: false,
  });
  assert.deepEqual(initial.entry.config.targets, [{
    id: 'default', host: 'new.example', port: 2222, username: 'deploy', launchCommand: 'vendor --new', persistent: false, maxConcurrency: 1,
  }]);
  assert.equal('host' in initial.entry.config, false);
  assert.equal(credentials.records.has(passwordRecordKey('default')), false);
  assert.equal(credentials.records.get(PASSWORD_KEY).payload.password, 'legacy-secret');

  const migrated = new RemoteCliService(initial.ctx, initial.entry.config, jobs);
  assert.equal((await migrated.listStatuses())[0].configured, true);
  await migrated.deleteTarget('default');
  assert.deepEqual(initial.entry.config.targets, []);
  assert.equal(credentials.records.has(PASSWORD_KEY), false);
  assert.equal(credentials.records.has(HOST_KEY_KEY), false);
  assert.equal(credentials.records.has(passwordRecordKey('default')), false);
});

test('multiple targets keep independent credentials, host keys, sessions, and output', async t => {
  const codexUser = 'codex-user';
  const codexPassword = 'codex-secret';
  const claudeUser = 'claude-user';
  const claudePassword = 'claude-secret';
  const serverA = new FakeSshServer({ username: codexUser, password: codexPassword });
  const serverB = new FakeSshServer({ username: claudeUser, password: claudePassword });
  const portA = await serverA.listen(0);
  const portB = await serverB.listen(0);
  let replacement;
  t.after(async () => {
    await serverA.close().catch(() => {});
    await serverB.close().catch(() => {});
    await replacement?.close().catch(() => {});
  });

  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const jobs = jobsOptions('multi');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, jobs);
  await assert.rejects(
    () => setup.saveTarget({ id: 'missing-password', host: '127.0.0.1', port: portA, username: codexUser, launchCommand: 'fake-cli' }),
    /请填写 SSH 密码/,
  );
  await setup.saveTarget({
    id: 'codex', host: '127.0.0.1', port: portA, username: codexUser, password: codexPassword, launchCommand: 'fake-cli --codex', persistent: false,
  });
  await setup.saveTarget({
    id: 'claude', host: '127.0.0.1', port: portB, username: claudeUser, password: claudePassword, launchCommand: 'fake-cli --claude', persistent: false,
  });
  setup.dispose();

  assert.equal(initial.entry.config.targets.length, 2);
  assert.equal(initial.entry.config.host, undefined);
  assert.equal(JSON.stringify(initial.entry.config).includes(codexPassword), false);
  assert.equal(JSON.stringify(initial.entry.config).includes(claudePassword), false);
  assert.equal(credentials.records.get(passwordRecordKey('codex')).payload.password, codexPassword);
  assert.equal(credentials.records.get(passwordRecordKey('claude')).payload.password, claudePassword);

  const service = new RemoteCliService(initial.ctx, initial.entry.config, jobs);
  const tool = makeTools(service)[0];
  t.after(() => service.dispose());

  const listed = await tool.execute({ action: 'status' }, EXEC);
  assert.deepEqual(listed.targets.map(target => target.id), ['codex', 'claude']);
  assert.ok(listed.targets.every(target => target.configured));
  assert.equal('newOutput' in listed, false);
  assert.match(listed.hint, /Pass target/);

  await assert.rejects(
    () => tool.execute({ action: 'send', text: 'no target' }, EXEC),
    /请指定 target/,
  );
  await assert.rejects(
    () => tool.execute({ action: 'status', target: 'missing' }, EXEC),
    /未找到目标「missing」/,
  );

  const codexStart = await tool.execute({ action: 'start', target: 'codex' }, EXEC);
  assert.equal(codexStart.id, 'codex');
  assert.equal(codexStart.state, 'connected');
  assert.match(codexStart.fingerprint, /^SHA256:/);
  assert.match(codexStart.newOutput, /fake-cli ready/);
  assert.equal(codexStart.lastError, null);
  assert.equal(JSON.stringify(codexStart).includes(codexPassword), false);
  assert.equal((await tool.execute({ action: 'status', target: 'claude' }, EXEC)).state, 'disconnected');

  const sentCodex = await tool.execute({ action: 'send', target: 'codex', text: 'hello-codex' }, EXEC);
  assert.match(sentCodex.newOutput, /echo: hello-codex/);
  const sentClaude = await tool.execute({ action: 'send', target: 'claude', text: 'bonjour-claude' }, EXEC);
  assert.equal(sentClaude.id, 'claude');
  assert.equal(sentClaude.state, 'connected');
  assert.match(sentClaude.newOutput, /echo: bonjour-claude/);

  const codexSession = service.sessionFor('codex');
  const claudeSession = service.sessionFor('claude');
  assert.doesNotMatch(codexSession.output.latest(4000), /bonjour-claude/);
  assert.doesNotMatch(claudeSession.output.latest(4000), /hello-codex/);
  assert.notEqual(codexStart.fingerprint, sentClaude.fingerprint);
  assert.equal(credentials.records.get(hostKeyRecordKey('codex')).payload.fingerprint, codexStart.fingerprint);
  assert.equal(credentials.records.get(hostKeyRecordKey('claude')).payload.fingerprint, sentClaude.fingerprint);

  const stoppedCodex = await tool.execute({ action: 'stop', target: 'codex' }, EXEC);
  assert.equal(stoppedCodex.state, 'disconnected');
  assert.equal((await tool.execute({ action: 'status', target: 'claude' }, EXEC)).state, 'connected');

  const originalCodexPassword = credentials.records.get(passwordRecordKey('codex')).payload.password;
  credentials.records.set(passwordRecordKey('codex'), { kind: 'grant', payload: { password: 'wrong-password' } });
  await assert.rejects(() => tool.execute({ action: 'start', target: 'codex' }, EXEC), /SSH 认证失败/);
  assert.equal(codexSession.state, 'error');
  const claudeStillWorks = await tool.execute({ action: 'send', target: 'claude', text: 'still-separate' }, EXEC);
  assert.match(claudeStillWorks.newOutput, /echo: still-separate/);
  credentials.records.set(passwordRecordKey('codex'), { kind: 'grant', payload: { password: originalCodexPassword } });

  const codexRecovered = await tool.execute({ action: 'start', target: 'codex' }, EXEC);
  assert.equal(codexRecovered.state, 'connected');
  await tool.execute({ action: 'stop', target: 'codex' }, EXEC);

  await tool.execute({ action: 'stop', target: 'claude' }, EXEC);
  await serverB.close();
  replacement = new FakeSshServer({ username: claudeUser, password: claudePassword });
  await replacement.listen(portB);
  await assert.rejects(() => tool.execute({ action: 'start', target: 'claude' }, EXEC), /主机密钥/);
  assert.equal(claudeSession.state, 'error');
  assert.equal(credentials.records.get(hostKeyRecordKey('codex')).payload.fingerprint, codexStart.fingerprint);

  await service.deleteTarget('codex');
  assert.deepEqual(initial.entry.config.targets.map(target => target.id), ['claude']);
  assert.equal(credentials.records.has(passwordRecordKey('codex')), false);
  assert.equal(credentials.records.has(hostKeyRecordKey('codex')), false);
  assert.equal(credentials.records.has(passwordRecordKey('claude')), true);
  assert.throws(() => service.sessionFor('codex'), /未找到目标/);
  await service.deleteTarget('claude');
  assert.deepEqual(initial.entry.config.targets, []);
  assert.equal(credentials.records.has(passwordRecordKey('claude')), false);
  assert.equal(credentials.records.has(hostKeyRecordKey('claude')), false);
});

test('persistent tmux targets survive detach, recover output, and terminate cleanly', async t => {
  const server = new FakeSshServer();
  const port = await server.listen(0);
  t.after(() => server.close());
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const jobs = jobsOptions('persistent');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, jobs);
  await setup.saveTarget({
    id: 'codex',
    host: '127.0.0.1',
    port,
    username: 'tester',
    password: 'test-secret',
    launchCommand: 'fake-cli --codex',
    persistent: true,
  });
  setup.dispose();
  const service = new RemoteCliService(initial.ctx, initial.entry.config, jobs);
  const tool = makeTools(service)[0];
  t.after(() => service.dispose());

  const started = await tool.execute({ action: 'start', target: 'codex' }, EXEC);
  assert.equal(started.persistent, true);
  assert.equal(started.state, 'connected');
  assert.match(started.newOutput, /fake-cli ready/);
  assert.equal(server.persistentSessions.size, 1);

  const slow = await tool.execute({
    action: 'send', target: 'codex', text: 'slow', wait_ms: 200, idle_ms: 150,
  }, EXEC);
  assert.match(slow.newOutput, /slow-start/);
  assert.doesNotMatch(slow.newOutput, /slow-end/);
  const detached = await tool.execute({ action: 'stop', target: 'codex' }, EXEC);
  assert.equal(detached.state, 'disconnected');
  assert.match(detached.note, /persistent remote task may still be running/i);
  assert.equal(server.persistentSessions.size, 1);

  await new Promise(resolve => setTimeout(resolve, 1500));
  const reattached = await tool.execute({ action: 'start', target: 'codex' }, EXEC);
  assert.equal(reattached.state, 'connected');
  assert.equal(reattached.id, 'codex');
  assert.match(reattached.newOutput, /slow-middle/);
  assert.match(reattached.newOutput, /slow-end/);
  assert.match(reattached.newOutput, /fake-cli ready/);
  const afterReattach = await tool.execute({ action: 'send', target: 'codex', text: 'after-reattach' }, EXEC);
  assert.match(afterReattach.newOutput, /echo: after-reattach/);

  const terminated = await tool.execute({ action: 'terminate', target: 'codex' }, EXEC);
  assert.equal(terminated.state, 'disconnected');
  assert.match(terminated.note, /remote task was terminated/i);
  assert.equal(server.persistentSessions.size, 0);

  const fresh = await tool.execute({ action: 'start', target: 'codex' }, EXEC);
  assert.equal(fresh.state, 'connected');
  assert.match(fresh.newOutput, /fake-cli ready/);
  assert.doesNotMatch(fresh.newOutput, /slow-end/);
  await tool.execute({ action: 'terminate', target: 'codex' }, EXEC);
  await service.deleteTarget('codex');
  assert.deepEqual(initial.entry.config.targets, []);
});

test('persistent target reports a missing tmux installation clearly', async t => {
  const server = new FakeSshServer({ tmuxAvailable: false });
  const port = await server.listen(0);
  t.after(() => server.close());
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const jobs = jobsOptions('notmux');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, jobs);
  await setup.saveTarget({
    id: 'codex',
    host: '127.0.0.1',
    port,
    username: 'tester',
    password: 'test-secret',
    launchCommand: 'fake-cli --codex',
    persistent: true,
  });
  setup.dispose();
  const service = new RemoteCliService(initial.ctx, initial.entry.config, jobs);
  const tool = makeTools(service)[0];
  t.after(() => service.dispose());
  await assert.rejects(
    () => tool.execute({ action: 'start', target: 'codex' }, EXEC),
    /未安装 tmux/,
  );
  assert.equal(service.sessionFor('codex').state, 'error');
  await service.deleteTarget('codex');
  assert.deepEqual(initial.entry.config.targets, []);
});

test('cluster scheduler queues jobs, applies round-robin capacity, streams output, and cleans up', async t => {
  const serverA = new FakeSshServer();
  const serverB = new FakeSshServer();
  const portA = await serverA.listen(0);
  const portB = await serverB.listen(0);
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const options = jobsOptions('cluster-rr');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, options);
  await setup.saveTarget({
    id: 'worker-a', host: '127.0.0.1', port: portA, username: 'tester', password: 'test-secret',
    launchCommand: 'echo target-a', persistent: true, maxConcurrency: 1,
  });
  await setup.saveTarget({
    id: 'worker-b', host: '127.0.0.1', port: portB, username: 'tester', password: 'test-secret',
    launchCommand: 'echo target-b', persistent: true, maxConcurrency: 1,
  });
  setup.dispose();
  const service = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster = makeTools(service).find(tool => tool.name === 'ssh_cluster');
  t.after(async () => {
    service.dispose();
    await serverA.close().catch(() => {});
    await serverB.close().catch(() => {});
  });

  const status = await cluster.execute({ action: 'status' }, EXEC);
  assert.deepEqual(status.targets.map(target => target.id), ['worker-a', 'worker-b']);
  assert.ok(status.targets.every(target => target.configured && target.maxConcurrency === 1));
  assert.deepEqual(status.policies, ['least-busy', 'round-robin', 'random']);

  const job1 = await cluster.execute({ action: 'submit', command: 'slow 1500', policy: 'round-robin' }, EXEC);
  const job2 = await cluster.execute({ action: 'submit', command: 'slow 1500', policy: 'round-robin' }, EXEC);
  const job3 = await cluster.execute({ action: 'submit', command: 'echo third', policy: 'round-robin' }, EXEC);
  assert.equal(job1.target, 'worker-a');
  assert.equal(job2.target, 'worker-b');
  assert.equal(job3.state, 'queued');
  assert.equal(job3.target, null);

  const first = await cluster.execute({ action: 'read', job: job1.id, wait_ms: 5000, idle_ms: 200 }, EXEC);
  assert.match(first.newOutput, /job-start/);
  assert.doesNotMatch(first.newOutput, /job-end/);
  const done1 = await cluster.execute({ action: 'wait', job: job1.id, wait_ms: 10000 }, EXEC);
  assert.equal(done1.state, 'succeeded');
  assert.equal(done1.exitCode, 0);
  assert.match(done1.newOutput, /job-middle/);
  assert.match(done1.newOutput, /job-end/);
  const done3 = await cluster.execute({ action: 'wait', job: job3.id, wait_ms: 10000 }, EXEC);
  assert.equal(done3.state, 'succeeded');
  assert.equal(done3.target, 'worker-a');
  assert.match(done3.newOutput, /third/);
  const done2 = await cluster.execute({ action: 'wait', job: job2.id, wait_ms: 10000 }, EXEC);
  assert.equal(done2.state, 'succeeded');
  const listed = await cluster.execute({ action: 'list' }, EXEC);
  assert.equal(listed.total, 3);
  assert.equal(listed.counts.succeeded, 3);
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(serverA.jobSessions.size, 0);
  assert.equal(serverB.jobSessions.size, 0);
  const cleaned = await cluster.execute({ action: 'cleanup' }, EXEC);
  assert.equal(cleaned.removed, 3);
  assert.equal((await cluster.execute({ action: 'list' }, EXEC)).total, 0);
});

test('cluster scheduler least-busy spreads jobs and cancel terminates remote sessions', async t => {
  const serverA = new FakeSshServer();
  const serverB = new FakeSshServer();
  const portA = await serverA.listen(0);
  const portB = await serverB.listen(0);
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const options = jobsOptions('cluster-policy');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, options);
  await setup.saveTarget({
    id: 'worker-a', host: '127.0.0.1', port: portA, username: 'tester', password: 'test-secret',
    launchCommand: 'echo target-a', persistent: true, maxConcurrency: 1,
  });
  await setup.saveTarget({
    id: 'worker-b', host: '127.0.0.1', port: portB, username: 'tester', password: 'test-secret',
    launchCommand: 'echo target-b', persistent: true, maxConcurrency: 1,
  });
  setup.dispose();
  const service = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster = makeTools(service).find(tool => tool.name === 'ssh_cluster');
  t.after(async () => {
    service.dispose();
    await serverA.close().catch(() => {});
    await serverB.close().catch(() => {});
  });

  const job1 = await cluster.execute({ action: 'submit', command: 'hold' }, EXEC);
  const job2 = await cluster.execute({ action: 'submit', command: 'hold', policy: 'least-busy' }, EXEC);
  const job3 = await cluster.execute({ action: 'submit', command: 'hold' }, EXEC);
  assert.equal(job1.target, 'worker-a');
  assert.equal(job2.target, 'worker-b');
  assert.equal(job3.state, 'queued');
  const queuedCancel = await cluster.execute({ action: 'cancel', job: job3.id }, EXEC);
  assert.equal(queuedCancel.canceled, true);
  assert.equal(queuedCancel.state, 'canceled');
  const canceled1 = await cluster.execute({ action: 'cancel', job: job1.id }, EXEC);
  assert.equal(canceled1.state, 'canceled');
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(serverA.jobSessions.size, 0);
  assert.equal(serverB.jobSessions.size, 1);
  const canceled2 = await cluster.execute({ action: 'cancel', job: job2.id }, EXEC);
  assert.equal(canceled2.state, 'canceled');
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(serverB.jobSessions.size, 0);
  const status = await cluster.execute({ action: 'status' }, EXEC);
  assert.equal(status.counts.canceled, 3);
});

test('cluster scheduler records exit codes, retries failures, and enforces timeouts', async t => {
  const server = new FakeSshServer();
  const port = await server.listen(0);
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const options = jobsOptions('cluster-failure');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, options);
  await setup.saveTarget({
    id: 'worker', host: '127.0.0.1', port, username: 'tester', password: 'test-secret',
    launchCommand: 'echo default-worker', persistent: true, maxConcurrency: 1,
  });
  setup.dispose();
  const service = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster = makeTools(service).find(tool => tool.name === 'ssh_cluster');
  t.after(async () => {
    service.dispose();
    await server.close().catch(() => {});
  });

  const failed = await cluster.execute({ action: 'submit', command: 'fail boom', retries: 1 }, EXEC);
  const failedDone = await cluster.execute({ action: 'wait', job: failed.id, wait_ms: 10000 }, EXEC);
  assert.equal(failedDone.state, 'failed');
  assert.equal(failedDone.exitCode, 2);
  assert.equal(failedDone.attempts, 2);
  assert.match(failedDone.error, /退出码 2/);
  assert.equal((failedDone.newOutput.match(/boom/g) || []).length, 2);

  const timed = await cluster.execute({ action: 'submit', command: 'hold', timeout_sec: 1 }, EXEC);
  const timedOut = await cluster.execute({ action: 'wait', job: timed.id, wait_ms: 8000 }, EXEC);
  assert.equal(timedOut.state, 'timed_out');
  assert.match(timedOut.error, /超时/);
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(server.jobSessions.size, 0);

  const retried = await cluster.execute({ action: 'retry', job: failed.id }, EXEC);
  assert.ok(['queued', 'starting', 'running'].includes(retried.state));
  const failedAgain = await cluster.execute({ action: 'wait', job: failed.id, wait_ms: 10000 }, EXEC);
  assert.equal(failedAgain.state, 'failed');
  assert.equal(failedAgain.attempts, 3);
  assert.equal(server.jobSessions.size, 0);
});

test('cluster scheduler reattaches a running job after a Host restart without relaunching', async t => {
  const server = new FakeSshServer();
  const port = await server.listen(0);
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const options = jobsOptions('cluster-restart');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, options);
  await setup.saveTarget({
    id: 'worker', host: '127.0.0.1', port, username: 'tester', password: 'test-secret',
    launchCommand: 'echo default-worker', persistent: true, maxConcurrency: 1,
  });
  setup.dispose();
  const service1 = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster1 = makeTools(service1).find(tool => tool.name === 'ssh_cluster');
  const submitted = await cluster1.execute({ action: 'submit', command: 'slow 1600' }, EXEC);
  const first = await cluster1.execute({ action: 'read', job: submitted.id, wait_ms: 5000, idle_ms: 200 }, EXEC);
  assert.match(first.newOutput, /job-start/);
  assert.equal(server.jobSessions.size, 1);
  service1.dispose();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(server.jobSessions.size, 1);

  const service2 = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster2 = makeTools(service2).find(tool => tool.name === 'ssh_cluster');
  t.after(async () => {
    service2.dispose();
    await server.close().catch(() => {});
  });
  await service2.jobs.ready;
  const done = await cluster2.execute({ action: 'wait', job: submitted.id, wait_ms: 10000 }, EXEC);
  assert.equal(done.state, 'succeeded');
  assert.equal(done.exitCode, 0);
  assert.equal(done.attempts, 1);
  assert.match(done.newOutput, /job-end/);
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(server.jobSessions.size, 0);
});

test('cluster scheduler honors priority when a worker slot frees up', async t => {
  const serverA = new FakeSshServer();
  const serverB = new FakeSshServer();
  const portA = await serverA.listen(0);
  const portB = await serverB.listen(0);
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const options = jobsOptions('cluster-priority');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, options);
  await setup.saveTarget({
    id: 'worker-a', host: '127.0.0.1', port: portA, username: 'tester', password: 'test-secret',
    launchCommand: 'echo target-a', persistent: true, maxConcurrency: 1,
  });
  await setup.saveTarget({
    id: 'worker-b', host: '127.0.0.1', port: portB, username: 'tester', password: 'test-secret',
    launchCommand: 'echo target-b', persistent: true, maxConcurrency: 1,
  });
  setup.dispose();
  const service = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster = makeTools(service).find(tool => tool.name === 'ssh_cluster');
  t.after(async () => {
    service.dispose();
    await serverA.close().catch(() => {});
    await serverB.close().catch(() => {});
  });

  const hold1 = await cluster.execute({ action: 'submit', command: 'hold' }, EXEC);
  const hold2 = await cluster.execute({ action: 'submit', command: 'hold' }, EXEC);
  assert.equal(hold1.target, 'worker-a');
  assert.equal(hold2.target, 'worker-b');
  const low = await cluster.execute({ action: 'submit', command: 'echo low', priority: 0 }, EXEC);
  const high = await cluster.execute({ action: 'submit', command: 'slow 600', priority: 9 }, EXEC);
  assert.equal(low.state, 'queued');
  assert.equal(high.state, 'queued');

  await cluster.execute({ action: 'cancel', job: hold1.id }, EXEC);
  const highStarted = await cluster.execute({ action: 'snapshot', job: high.id }, EXEC);
  assert.ok(['starting', 'running'].includes(highStarted.state));
  assert.equal(highStarted.target, 'worker-a');
  const stillQueued = await cluster.execute({ action: 'list', state: 'queued' }, EXEC);
  assert.ok(stillQueued.jobs.some(job => job.id === low.id));
  const highDone = await cluster.execute({ action: 'wait', job: high.id, wait_ms: 10000 }, EXEC);
  assert.equal(highDone.state, 'succeeded');
  assert.equal(highDone.target, 'worker-a');
  assert.match(highDone.newOutput, /job-end/);
  const lowDone = await cluster.execute({ action: 'wait', job: low.id, wait_ms: 10000 }, EXEC);
  assert.equal(lowDone.state, 'succeeded');
  assert.equal(lowDone.target, 'worker-a');
  await cluster.execute({ action: 'cancel', job: hold2.id }, EXEC);
});

test('cluster scheduler recovers a job that finished while the Host was down', async t => {
  const server = new FakeSshServer();
  const port = await server.listen(0);
  const credentials = new MemoryCredentials();
  const initial = makeContext(credentials, EMPTY_CONFIG);
  const options = jobsOptions('cluster-finished-down');
  const setup = new RemoteCliService(initial.ctx, EMPTY_CONFIG, options);
  await setup.saveTarget({
    id: 'worker', host: '127.0.0.1', port, username: 'tester', password: 'test-secret',
    launchCommand: 'echo default-worker', persistent: true, maxConcurrency: 1,
  });
  setup.dispose();
  const service1 = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster1 = makeTools(service1).find(tool => tool.name === 'ssh_cluster');
  const submitted = await cluster1.execute({ action: 'submit', command: 'slow 700' }, EXEC);
  const first = await cluster1.execute({ action: 'read', job: submitted.id, wait_ms: 5000, idle_ms: 150 }, EXEC);
  assert.match(first.newOutput, /job-start/);
  service1.dispose();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(server.jobSessions.size, 0);

  const service2 = new RemoteCliService(initial.ctx, initial.entry.config, options);
  const cluster2 = makeTools(service2).find(tool => tool.name === 'ssh_cluster');
  t.after(async () => {
    service2.dispose();
    await server.close().catch(() => {});
  });
  await service2.jobs.ready;
  const done = await cluster2.execute({ action: 'wait', job: submitted.id, wait_ms: 10000 }, EXEC);
  assert.equal(done.state, 'succeeded');
  assert.equal(done.exitCode, 0);
  assert.equal(done.attempts, 1);
  assert.match(done.newOutput, /job-end/);
});
