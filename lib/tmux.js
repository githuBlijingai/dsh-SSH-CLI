export const NO_TMUX_MARKER = '__DSH_SSH_CLI_NO_TMUX__';
export const TMUX_SESSION_PREFIX = 'dsh-ssh-cli-';
export const JOB_MISSING_MARKER = '__DSH_SSH_CLI_JOB_MISSING__';

export function tmuxSessionName(targetId) {
  return `${TMUX_SESSION_PREFIX}${targetId}`;
}

export function jobAttemptKey(jobId, attempt) {
  return `${jobId}-${attempt}`;
}

export function jobSessionName(jobId, attempt) {
  return `${TMUX_SESSION_PREFIX}job-${jobAttemptKey(jobId, attempt)}`;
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

function jobPaths(key) {
  return {
    log: `$HOME/.dsh-ssh-cli/jobs/${key}.log`,
    exit: `$HOME/.dsh-ssh-cli/jobs/${key}.exit`,
  };
}

/**
 * Attach to a scheduled job's own tmux session, or launch it on first use.
 * The wrapper records the command exit status into a per-attempt file before
 * the pane shell exits, so the scheduler can distinguish success from failure.
 */
export function buildJobAttachCommand(jobId, attempt, command) {
  const key = jobAttemptKey(jobId, attempt);
  const session = jobSessionName(jobId, attempt);
  const paths = jobPaths(key);
  const wrapped = `(${command}); __dsh_job_code=$?; printf '%s' "$__dsh_job_code" > "${paths.exit}"; exit`;
  const commandBase64 = Buffer.from(String(command), 'utf8').toString('base64');
  return [
    `# __DSH_SSH_CLI_JOB__:${key}`,
    `# __DSH_SSH_CLI_JOB_CMD__:${commandBase64}`,
    `LOG="${paths.log}"`,
    `EXIT="${paths.exit}"`,
    `SESSION=${shellQuote(session)}`,
    'if ! command -v tmux >/dev/null 2>&1; then',
    `  printf '\\n${NO_TMUX_MARKER}\\n'`,
    '  exit 127',
    'fi',
    'mkdir -p "$HOME/.dsh-ssh-cli/jobs"',
    'chmod 700 "$HOME/.dsh-ssh-cli" "$HOME/.dsh-ssh-cli/jobs" 2>/dev/null || true',
    'PIPE_CMD="cat >> \\"$LOG\\""',
    'if tmux has-session -t "$SESSION" 2>/dev/null; then',
    '  tmux pipe-pane -t "$SESSION" "$PIPE_CMD" >/dev/null 2>&1 || true',
    'else',
    '  rm -f "$EXIT"',
    '  : > "$LOG"',
    '  tmux new-session -d -s "$SESSION" -x 120 -y 36',
    '  tmux pipe-pane -t "$SESSION" "$PIPE_CMD"',
    `  tmux send-keys -t "$SESSION" -l -- ${shellQuote(wrapped)}`,
    '  tmux send-keys -t "$SESSION" Enter',
    'fi',
    "  printf '\\n'",
    'tail -c 65536 "$LOG" 2>/dev/null || true',
    "  printf '\\n'",
    'exec tmux attach-session -t "$SESSION"',
  ].join('\n');
}

/**
 * Reattach to an existing job session without ever launching a new one. This is
 * used after the DSH Host restarts, so a missing session is reported instead of
 * silently running the command again.
 */
export function buildJobReattachCommand(jobId, attempt) {
  const key = jobAttemptKey(jobId, attempt);
  const session = jobSessionName(jobId, attempt);
  const paths = jobPaths(key);
  return [
    `# __DSH_SSH_CLI_JOB_REATTACH__:${key}`,
    `LOG="${paths.log}"`,
    `SESSION=${shellQuote(session)}`,
    'if ! command -v tmux >/dev/null 2>&1; then',
    `  printf '\\n${NO_TMUX_MARKER}\\n'`,
    '  exit 127',
    'fi',
    'if ! tmux has-session -t "$SESSION" 2>/dev/null; then',
    `  printf '\\n${JOB_MISSING_MARKER}\\n'`,
    '  exit 3',
    'fi',
    'PIPE_CMD="cat >> \\"$LOG\\""',
    'tmux pipe-pane -t "$SESSION" "$PIPE_CMD" >/dev/null 2>&1 || true',
    "  printf '\\n'",
    'tail -c 65536 "$LOG" 2>/dev/null || true',
    "  printf '\\n'",
    'exec tmux attach-session -t "$SESSION"',
  ].join('\n');
}

export function buildJobTerminateCommand(jobId, attempt) {
  const key = jobAttemptKey(jobId, attempt);
  const session = jobSessionName(jobId, attempt);
  return [
    `# __DSH_SSH_CLI_JOB_TERMINATE__:${key}`,
    `SESSION=${shellQuote(session)}`,
    'if command -v tmux >/dev/null 2>&1; then',
    '  tmux kill-session -t "$SESSION" 2>/dev/null || true',
    'fi',
  ].join('\n');
}

export function buildJobExitReadCommand(jobId, attempt) {
  const key = jobAttemptKey(jobId, attempt);
  const paths = jobPaths(key);
  return [
    `# __DSH_SSH_CLI_JOB_EXIT__:${key}`,
    `cat "${paths.exit}" 2>/dev/null || true`,
  ].join('\n');
}

export function buildJobLogReadCommand(jobId, attempt) {
  const key = jobAttemptKey(jobId, attempt);
  const paths = jobPaths(key);
  return [
    `# __DSH_SSH_CLI_JOB_LOG__:${key}`,
    `tail -c 65536 "${paths.log}" 2>/dev/null || true`,
  ].join('\n');
}
