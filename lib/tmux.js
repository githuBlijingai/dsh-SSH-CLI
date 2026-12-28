export const NO_TMUX_MARKER = '__DSH_SSH_CLI_NO_TMUX__';
export const TMUX_SESSION_PREFIX = 'dsh-ssh-cli-';

export function tmuxSessionName(targetId) {
  return `${TMUX_SESSION_PREFIX}${targetId}`;
}

/** Quote one literal string for a POSIX shell. */
export function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/**
 * Build the command run through an SSH exec session with a PTY.
 * An existing tmux session is reattached and its recent log is printed first.
 * A new tmux session runs the configured command and exits when it finishes.
 */
export function buildTmuxAttachCommand(targetId, launchCommand) {
  const session = tmuxSessionName(targetId);
  const wrappedLaunch = `(${launchCommand}); exit`;
  return [
    `# __DSH_SSH_CLI_TMUX__:${targetId}`,
    'DIR="$HOME/.dsh-ssh-cli"',
    `LOG="$DIR/${targetId}.log"`,
    `SESSION=${shellQuote(session)}`,
    'if ! command -v tmux >/dev/null 2>&1; then',
    `  printf '\\n${NO_TMUX_MARKER}\\n'`,
    '  exit 127',
    'fi',
    'mkdir -p "$DIR"',
    'chmod 700 "$DIR" 2>/dev/null || true',
    'PIPE_CMD="cat >> \\"$LOG\\""',
    'if tmux has-session -t "$SESSION" 2>/dev/null; then',
    '  tmux pipe-pane -t "$SESSION" "$PIPE_CMD" >/dev/null 2>&1 || true',
    "  printf '\\n'",
    '  tail -c 65536 "$LOG" 2>/dev/null || true',
    "  printf '\\n'",
    'else',
    '  : > "$LOG"',
    '  tmux new-session -d -s "$SESSION" -x 120 -y 36',
    '  tmux pipe-pane -t "$SESSION" "$PIPE_CMD"',
    `  tmux send-keys -t "$SESSION" -l -- ${shellQuote(wrappedLaunch)}`,
    '  tmux send-keys -t "$SESSION" Enter',
    'fi',
    'exec tmux attach-session -t "$SESSION"',
  ].join('\n');
}

/** End the remote tmux session, if it exists, without touching local config. */
export function buildTmuxTerminateCommand(targetId) {
  const session = tmuxSessionName(targetId);
  return [
    `# __DSH_SSH_CLI_TMUX_TERMINATE__:${targetId}`,
    `SESSION=${shellQuote(session)}`,
    'if command -v tmux >/dev/null 2>&1; then',
    '  tmux kill-session -t "$SESSION" 2>/dev/null || true',
    'fi',
  ].join('\n');
}
