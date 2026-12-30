window.__ModuleLoader__.load({
  id: 'dsh-ssh-cli',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-ssh-cli';

    const EN = {
      title: 'SSH CLI',
      subtitle: 'Orchestrate multiple vendor CLIs on remote machines through independent, password-authenticated SSH sessions.',
      refresh: 'Refresh',
      badgeUnconfigured: 'Not configured',
      badgeConnecting: 'Connecting…',
      badgeConnected: 'Connected',
      badgeDisconnected: 'Disconnected',
      badgeError: 'Connection error',
      targetListTitle: 'Remote targets',
      addTarget: 'Add target',
      newTarget: 'New target',
      noTargets: 'No targets yet. Add one with the SSH host, password, and launch command.',
      idLabel: 'Target ID',
      idPlaceholder: 'e.g. codex, claude, review',
      idHint: 'Used by the DSH bot as ssh_cli target. Lowercase letters, digits, and hyphens only.',
      idLockedHint: 'Saved target IDs cannot be changed. Add a new target to use another ID.',
      configTitle: 'Target configuration',
      hostLabel: 'SSH host',
      hostPlaceholder: '192.168.1.20 or host.example.com',
      portLabel: 'Port',
      usernameLabel: 'Username',
      passwordLabel: 'SSH password',
      passwordPlaceholder: 'SSH login password',
      passwordSavedPlaceholder: 'Saved — leave blank to keep it',
      launchLabel: 'Launch command',
      launchPlaceholder: 'For example: claude, codex, or your vendor CLI with flags',
      save: 'Save',
      saveAndStart: 'Save and start',
      saving: 'Saving…',
      starting: 'Starting…',
      sending: 'Sending…',
      deleteTarget: 'Delete target',
      deleting: 'Deleting…',
      cancel: 'Cancel',
      deleteConfirm: 'Delete target "{id}", its saved password, pinned host key, and remote session? A persistent remote task will also be terminated if reachable.',
      discardConfirm: 'Discard unsaved changes to the current target?',
      securityHint: 'Each target has its own password record, pinned SSH host-key fingerprint, and remote session. Passwords are kept in the DSH credential store and are never shown again.',
      dirtyHint: 'You have unsaved changes. Start uses the saved configuration, so save before starting.',
      fingerprintLabel: 'Pinned host key',
      persistentLabel: 'Keep running after DSH disconnect (tmux)',
      persistentHint: 'Runs the launch command inside a remote tmux session. DSH restarts, plugin reloads, and network drops only detach; Start reattaches to the same task. Requires tmux on the remote host. Changing the launch command or turning this off does not stop an existing remote task; use Terminate remote task first.',
      resetHostKey: 'Reset host key',
      resetHostKeyConfirm: 'Forget the pinned SSH host-key fingerprint for this target? The next connection will trust and pin the key it sees.',
      savedNotice: 'Configuration saved.',
      startedNotice: 'Remote session ready.',
      stoppedNotice: 'Disconnected from the remote CLI.',
      detachedNotice: 'Detached. The remote task keeps running and can be reattached by starting this target.',
      terminatedNotice: 'Remote task terminated.',
      deletedNotice: 'Target deleted.',
      keyResetNotice: 'Host key fingerprint cleared. The next connection will trust and pin the new key.',
      sessionTitle: 'Remote session',
      outputLabel: 'Remote CLI output',
      emptyOutput: 'No output yet. Start this target to see the remote CLI output.',
      outputNote: 'This view removes ANSI control sequences. It is not a full terminal emulator.',
      start: 'Start',
      stop: 'Disconnect',
      stopping: 'Disconnecting…',
      terminate: 'Terminate remote task',
      terminating: 'Terminating…',
      terminateConfirm: 'Terminate the remote tmux task for target "{id}"? The running CLI will be stopped.',
      disconnectedHint: 'The session is detached. A persistent remote task may still be running; Start will reattach to it.',
      sendPlaceholder: 'Type input for this remote CLI…',
      send: 'Send',
      enterLabel: 'Append Enter',
      interrupt: 'Ctrl+C',
      sendHint: 'The DSH bot drives every target through the ssh_cli tool.',
      maxConcurrencyLabel: 'Max concurrent jobs',
      maxConcurrencyHint: 'How many scheduled jobs this worker may run at once (1–16). Defaults to 1.',
      clusterTitle: 'Cluster scheduler',
      clusterSubtitle: 'Queue batch commands across targets, follow incremental output, and control job lifecycle.',
      clusterNoWorkers: 'No workers configured. Add an SSH target first.',
      jobFormTitle: 'Submit a job',
      jobCommandLabel: 'Command',
      jobCommandPlaceholder: 'One-line shell command, e.g. echo hello. Leave blank to use the target launch command.',
      jobTargetLabel: 'Worker',
      jobAutoTarget: 'Auto (by policy)',
      jobPolicyLabel: 'Scheduling policy',
      jobPolicyLeastBusy: 'Least busy',
      jobPolicyRoundRobin: 'Round robin',
      jobPolicyRandom: 'Random',
      jobPriorityLabel: 'Priority',
      jobTimeoutLabel: 'Timeout (s)',
      jobRetriesLabel: 'Retries',
      jobSubmit: 'Submit job',
      jobSubmitting: 'Submitting…',
      jobListTitle: 'Jobs',
      jobNoJobs: 'No jobs yet. Submit a command to schedule one.',
      jobStateQueued: 'Queued',
      jobStateStarting: 'Starting',
      jobStateRunning: 'Running',
      jobStateSucceeded: 'Succeeded',
      jobStateFailed: 'Failed',
      jobStateTimedOut: 'Timed out',
      jobStateCanceled: 'Canceled',
      jobCancel: 'Cancel job',
      jobCanceling: 'Canceling…',
      jobRetry: 'Retry',
      jobRetrying: 'Retrying…',
      jobCleanup: 'Clear finished',
      jobOutputLabel: 'Job output',
      jobEmptyOutput: 'No output yet.',
      jobAttempts: 'Attempts',
      jobExitCode: 'Exit code',
      jobSelectHint: 'Select a job to view its output and actions.',
      jobCancelConfirm: 'Cancel job "{id}"? A running remote tmux session will be terminated.',
      jobSubmitted: 'Job submitted.',
      jobCanceledNotice: 'Job canceled.',
      jobRetriedNotice: 'Job requeued.',
      jobCleanedNotice: 'Finished jobs cleared.',
      jobDetailTitle: 'Job detail',
      jobPolicyHint: 'Auto jobs are assigned by the chosen policy and each worker’s concurrency limit. Every attempt runs in its own remote tmux session.',
      jobCreated: 'Created',
      jobStarted: 'Started',
      jobFinished: 'Finished',
      genericError: 'Operation failed.',
      errMaxConcurrency: 'Max concurrent jobs must be an integer from 1 to 16.',
      errJobNotFound: 'The job was not found. Refresh the list and try again.',
      errJobRetryTerminal: 'Only a finished job can be retried.',
      errTargetId: 'Target ID must start with a lowercase letter and contain only lowercase letters, digits, and hyphens (max 32 characters).',
      errTargetNotFound: 'The target was not found. Refresh the list and try again.',
      errTargetMulti: 'Multiple targets are configured. Specify a target ID.',
      errTargetLimit: 'The target limit has been reached.',
      errNoTargets: 'No SSH CLI target is configured. Add one in Settings → SSH CLI.',
      errHost: 'Enter a valid SSH host (IP address or domain name). Do not include ssh://, a username, or a slash.',
      errPort: 'SSH port must be an integer from 1 to 65535.',
      errUsername: 'Enter a valid SSH username without spaces.',
      errCommand: 'Enter a single-line launch command (1–4096 characters).',
      errPassword: 'Enter an SSH password (up to 4096 characters).',
      errAuth: 'SSH authentication failed. Check the username and password, and make sure the server allows password authentication.',
      errNetwork: 'Could not reach or resolve the SSH host. Check the address, port, network, and firewall.',
      errHostKeyVerify: 'SSH host-key verification failed. If this is a new host, reset the host key in Settings → SSH CLI and try again.',
      errHostKeyMismatch: 'The SSH host key does not match the pinned fingerprint, so the connection was blocked. If you trust the host, reset the host key in Settings → SSH CLI and try again.',
      errHostKeyPin: 'Could not save the SSH host-key fingerprint, so the connection was cancelled.',
      errStartupClosed: 'The SSH connection closed before the remote CLI finished starting.',
      errNotConfigured: 'The SSH CLI is not ready. Fill in host, password, and launch command in Settings → SSH CLI and save.',
      errNotConnected: 'The remote CLI is not connected.',
      errRemoteExited: 'The remote CLI exited and the SSH session closed.',
      errCancelled: 'The operation was cancelled.',
      errTransport: 'Could not reach the DSH host service. Make sure the plugin is still enabled.',
      errPluginUnloaded: 'The plugin was unloaded.',
      errNoTmux: 'tmux is not installed on the remote host. Install tmux, or turn off “Keep running after DSH disconnect” for this target.',
      errGeneric: 'Operation failed.',
    };

    const ZH = {
      title: 'SSH 远端 CLI',
      subtitle: '通过相互独立的 SSH 密码会话，在远端机器上编排多个第三方 CLI。',
      refresh: '刷新',
      badgeUnconfigured: '未配置',
      badgeConnecting: '连接中…',
      badgeConnected: '已连接',
      badgeDisconnected: '未连接',
      badgeError: '连接错误',
      targetListTitle: '远端目标',
      addTarget: '添加目标',
      newTarget: '新目标',
      noTargets: '还没有目标。添加一个目标，填写 SSH 主机、密码和启动命令。',
      idLabel: '目标标识',
      idPlaceholder: '例如 codex、claude、review',
      idHint: 'DSH bot 调用 ssh_cli 时用它指定目标；只能使用小写字母、数字和连字符。',
      idLockedHint: '已保存的目标标识不能修改；如需其他标识，请添加新目标。',
      configTitle: '目标配置',
      hostLabel: 'SSH 主机',
      hostPlaceholder: '192.168.1.20 或 host.example.com',
      portLabel: '端口',
      usernameLabel: '用户名',
      passwordLabel: 'SSH 密码',
      passwordPlaceholder: 'SSH 登录密码',
      passwordSavedPlaceholder: '已保存，留空则保持不变',
      launchLabel: '启动命令',
      launchPlaceholder: '例如 claude、codex 或你使用的 CLI 及参数',
      save: '保存',
      saveAndStart: '保存并启动',
      saving: '保存中…',
      starting: '启动中…',
      sending: '发送中…',
      deleteTarget: '删除目标',
      deleting: '删除中…',
      cancel: '取消',
      deleteConfirm: '要删除目标「{id}」及其已保存的密码、固定主机密钥和远端会话吗？如果主机可达，也会终止该目标的持久远端任务。',
      discardConfirm: '要放弃当前目标未保存的修改吗？',
      securityHint: '每个目标都有独立的密码记录、固定的 SSH 主机密钥指纹和远端会话。密码保存在 DSH 凭据库中，之后不会回显。',
      dirtyHint: '有未保存的修改。启动使用的是已保存配置，请先保存。',
      fingerprintLabel: '已固定的主机密钥',
      persistentLabel: '断线保活（使用远端 tmux）',
      persistentHint: '启动命令运行在远端 tmux 会话中。DSH 重启、插件重载或网络中断只会断开连接；再次启动会接回同一个任务。要求远端主机已安装 tmux。修改启动命令或关闭此选项不会终止已在运行的远端任务，请先点击「终止远端任务」。',
      resetHostKey: '重置主机密钥',
      resetHostKeyConfirm: '要忘记当前目标已固定的 SSH 主机密钥指纹吗？下次连接会信任并固定届时看到的密钥。',
      savedNotice: '配置已保存。',
      startedNotice: '远端会话已就绪。',
      stoppedNotice: '已断开远端 CLI。',
      detachedNotice: '已断开连接，远端任务继续运行；再次启动该目标即可接回。',
      terminatedNotice: '远端任务已终止。',
      deletedNotice: '目标已删除。',
      keyResetNotice: '主机密钥指纹已清除，下次连接会信任并固定新密钥。',
      sessionTitle: '远端会话',
      outputLabel: '远端 CLI 输出',
      emptyOutput: '暂无输出。启动该目标后即可看到远端 CLI 输出。',
      outputNote: '这里会移除 ANSI 控制序列，并不等同于完整的终端模拟器。',
      start: '启动',
      stop: '断开',
      stopping: '断开中…',
      terminate: '终止远端任务',
      terminating: '终止中…',
      terminateConfirm: '要终止目标「{id}」的远端 tmux 任务吗？正在运行的 CLI 会被停止。',
      disconnectedHint: '当前仅断开连接；持久远端任务可能仍在运行，点击启动会重新接回。',
      sendPlaceholder: '向该远端 CLI 输入内容…',
      send: '发送',
      enterLabel: '追加回车',
      interrupt: 'Ctrl+C',
      sendHint: 'DSH bot 通过 ssh_cli 工具驱动每个目标。',
      maxConcurrencyLabel: '并发任务上限',
      maxConcurrencyHint: '该目标同时最多运行多少个调度任务（1–16），默认 1。',
      clusterTitle: '集群调度',
      clusterSubtitle: '在多个目标之间排队执行批量命令，增量查看输出并管理任务生命周期。',
      clusterNoWorkers: '还没有目标。请先添加一个 SSH 目标。',
      jobFormTitle: '提交任务',
      jobCommandLabel: '命令',
      jobCommandPlaceholder: '单行 shell 命令，例如 echo hello；留空则使用目标启动命令。',
      jobTargetLabel: '工作目标',
      jobAutoTarget: '自动（按策略）',
      jobPolicyLabel: '调度策略',
      jobPolicyLeastBusy: '最少负载',
      jobPolicyRoundRobin: '轮询',
      jobPolicyRandom: '随机',
      jobPriorityLabel: '优先级',
      jobTimeoutLabel: '超时（秒）',
      jobRetriesLabel: '重试次数',
      jobSubmit: '提交任务',
      jobSubmitting: '提交中…',
      jobListTitle: '任务列表',
      jobNoJobs: '暂无任务。提交一条命令即可开始调度。',
      jobStateQueued: '排队中',
      jobStateStarting: '启动中',
      jobStateRunning: '运行中',
      jobStateSucceeded: '成功',
      jobStateFailed: '失败',
      jobStateTimedOut: '已超时',
      jobStateCanceled: '已取消',
      jobCancel: '取消任务',
      jobCanceling: '取消中…',
      jobRetry: '重试',
      jobRetrying: '重试中…',
      jobCleanup: '清理已完成',
      jobOutputLabel: '任务输出',
      jobEmptyOutput: '暂无输出。',
      jobAttempts: '尝试次数',
      jobExitCode: '退出码',
      jobSelectHint: '选择一个任务查看输出和操作。',
      jobCancelConfirm: '要取消任务「{id}」吗？运行中的远端 tmux 会话会被终止。',
      jobSubmitted: '任务已提交。',
      jobCanceledNotice: '任务已取消。',
      jobRetriedNotice: '任务已重新排队。',
      jobCleanedNotice: '已清理已完成任务。',
      jobDetailTitle: '任务详情',
      jobPolicyHint: '自动任务按所选策略和各目标的并发上限分配；每次尝试都在独立的远端 tmux 会话中运行。',
      jobCreated: '创建时间',
      jobStarted: '开始时间',
      jobFinished: '结束时间',
      errMaxConcurrency: '并发任务上限必须是 1 到 16 之间的整数。',
      errJobNotFound: '未找到该任务，请刷新列表后重试。',
      errJobRetryTerminal: '只能重试已结束的任务。',
      genericError: '操作失败。',
      errTargetId: '目标标识必须以小写字母开头，只能包含小写字母、数字和连字符，最长 32 个字符。',
      errTargetNotFound: '未找到该目标，请刷新列表后重试。',
      errTargetMulti: '配置了多个目标，请指定目标标识。',
      errTargetLimit: '目标数量已达上限。',
      errNoTargets: '尚未配置 SSH 远端目标，请在「设置 → SSH 远端 CLI」中添加。',
      errHost: '请填写有效的 SSH 主机（IP 地址或域名），不要包含 ssh://、用户名或斜杠。',
      errPort: 'SSH 端口必须是 1 到 65535 之间的整数。',
      errUsername: '请填写有效的 SSH 用户名（不能包含空白字符）。',
      errCommand: '请填写一行启动命令（1–4096 个字符）。',
      errPassword: '请填写 SSH 密码（最多 4096 个字符）。',
      errAuth: 'SSH 认证失败：请检查用户名和密码，并确认服务器允许密码登录。',
      errNetwork: '无法连接或解析 SSH 主机，请检查地址、端口、网络和防火墙。',
      errHostKeyVerify: 'SSH 主机密钥校验失败。若这是首次配置的主机，请先在「设置 → SSH 远端 CLI」中重置主机密钥后重试。',
      errHostKeyMismatch: 'SSH 主机密钥与已固定的指纹不一致，已阻止连接。确认主机可信后，请在「设置 → SSH 远端 CLI」中重置主机密钥并重试。',
      errHostKeyPin: '无法保存 SSH 主机密钥指纹，已取消连接。',
      errStartupClosed: 'SSH 连接在远端 CLI 启动完成前已关闭。',
      errNotConfigured: 'SSH 远端 CLI 尚未就绪，请在「设置 → SSH 远端 CLI」中填写主机、密码和启动命令并保存。',
      errNotConnected: '远端 CLI 未连接。',
      errRemoteExited: '远端 CLI 已退出，SSH 会话已关闭。',
      errCancelled: '操作已取消。',
      errTransport: '无法连接 DSH 主机服务，请确认插件仍处于启用状态。',
      errPluginUnloaded: '插件已卸载。',
      errNoTmux: '远端未安装 tmux，无法启用断线保活。请在目标主机安装 tmux，或关闭该目标的「断线保活」后重试。',
      errGeneric: '操作失败。',
    };

    const C = {
      panel: 'var(--dsw-alias-bg-layer-1)',
      nested: 'var(--dsw-alias-bg-layer-2)',
      base: 'var(--dsw-alias-bg-base)',
      border: 'var(--dsw-alias-border-l1)',
      borderStrong: 'var(--dsw-alias-border-l2)',
      text: 'var(--dsw-alias-label-primary)',
      muted: 'var(--dsw-alias-label-secondary)',
      brand: 'var(--dsw-alias-brand-primary)',
      success: 'var(--dsw-alias-state-success-primary)',
      error: 'var(--dsw-alias-state-error-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      idle: 'var(--dsw-alias-state-idle-primary)',
      mono: 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace',
    };

    const styles = {
      root: { maxWidth: 880, margin: '0 auto', padding: '8px 0 40px', color: C.text, fontSize: 13 },
      hero: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16 },
      title: { margin: 0, fontSize: 18, fontWeight: 600, lineHeight: 1.4 },
      subtitle: { margin: '6px 0 0', color: C.muted, lineHeight: 1.6 },
      card: { background: C.panel, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 14 },
      cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
      cardTitle: { margin: 0, fontSize: 14, fontWeight: 600 },
      row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      grid: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' },
      field: { display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 200px', minWidth: 160 },
      label: { color: C.muted, fontSize: 12 },
      fieldHint: { color: C.muted, fontSize: 11, lineHeight: 1.45 },
      input: {
        background: C.base,
        border: `1px solid ${C.borderStrong}`,
        borderRadius: 8,
        color: C.text,
        padding: '7px 10px',
        fontSize: 13,
        minWidth: 0,
        width: '100%',
        boxSizing: 'border-box',
      },
      inputDisabled: { background: C.nested, color: C.muted, cursor: 'not-allowed' },
      button: {
        border: `1px solid ${C.borderStrong}`,
        borderRadius: 8,
        padding: '7px 14px',
        fontSize: 13,
        cursor: 'pointer',
        background: 'transparent',
        color: C.text,
        whiteSpace: 'nowrap',
      },
      buttonPrimary: {
        border: `1px solid ${C.brand}`,
        borderRadius: 8,
        padding: '7px 14px',
        fontSize: 13,
        cursor: 'pointer',
        background: 'transparent',
        color: C.brand,
        fontWeight: 600,
        whiteSpace: 'nowrap',
      },
      buttonDanger: {
        border: `1px solid ${C.error}`,
        borderRadius: 8,
        padding: '7px 14px',
        fontSize: 13,
        cursor: 'pointer',
        background: 'transparent',
        color: C.error,
        whiteSpace: 'nowrap',
      },
      disabled: { opacity: 0.5, cursor: 'not-allowed' },
      banner: { borderRadius: 10, padding: '9px 12px', marginBottom: 14, lineHeight: 1.5 },
      badge: {
        background: C.base,
        border: `1px solid ${C.border}`,
        borderRadius: 999,
        padding: '1px 9px',
        fontSize: 11,
        whiteSpace: 'nowrap',
      },
      hint: { color: C.muted, fontSize: 12, lineHeight: 1.65, margin: 0 },
      targetList: { display: 'flex', gap: 8, flexWrap: 'wrap' },
      targetButton: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        border: `1px solid ${C.border}`,
        borderRadius: 8,
        padding: '7px 10px',
        background: C.base,
        color: C.text,
        cursor: 'pointer',
        fontSize: 13,
      },
      targetButtonActive: {
        borderColor: C.brand,
        color: C.brand,
        boxShadow: 'inset 0 0 0 1px var(--dsw-alias-brand-primary)',
      },
      statusDot: { width: 8, height: 8, borderRadius: '50%', display: 'inline-block', flex: 'none' },
      targetMeta: { color: C.muted, fontSize: 11 },
      emptyState: {
        background: C.base,
        border: `1px dashed ${C.borderStrong}`,
        borderRadius: 10,
        padding: '18px 14px',
        color: C.muted,
        textAlign: 'center',
        lineHeight: 1.6,
      },
      output: {
        background: C.base,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        color: C.text,
        fontFamily: C.mono,
        fontSize: 12,
        lineHeight: 1.55,
        padding: 12,
        minHeight: 110,
        maxHeight: 340,
        overflow: 'auto',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        margin: 0,
      },
      sendRow: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' },
      sendInput: {
        flex: '1 1 220px',
        background: C.base,
        border: `1px solid ${C.borderStrong}`,
        borderRadius: 8,
        color: C.text,
        padding: '7px 10px',
        fontSize: 13,
        minWidth: 140,
      },
      checkboxLabel: { display: 'inline-flex', alignItems: 'center', gap: 5, color: C.muted, fontSize: 12, cursor: 'pointer' },
      mono: { fontFamily: C.mono, fontSize: 11, wordBreak: 'break-all' },
      footerActions: { display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 14 },
    };

    async function rpcCall(ctx, endpoint, args = {}) {
      let result;
      try {
        result = await ctx.connection.rpc.call('/api', `sshCli/${endpoint}`, { args });
      } catch (error) {
        throw new Error(`无法连接 DSH 服务，请确认插件仍处于启用状态。${error && error.message ? `（${error.message}）` : ''}`);
      }
      if (!result || result.ok !== true) {
        const message = result && result.error && typeof result.error.message === 'string'
          ? result.error.message
          : '';
        throw new Error(message || '操作失败。');
      }
      return result.value;
    }

    const ERROR_PATTERNS = [
      [/目标 ID 必须以/, 'errTargetId'],
      [/未找到目标/, 'errTargetNotFound'],
      [/未找到任务/, 'errJobNotFound'],
      [/只能重试已结束的任务/, 'errJobRetryTerminal'],
      [/并发上限必须/, 'errMaxConcurrency'],
      [/配置了多个目标，请指定 target/, 'errTargetMulti'],
      [/目标数量已达上限/, 'errTargetLimit'],
      [/尚未配置 SSH 远端目标/, 'errNoTargets'],
      [/远端未安装 tmux/, 'errNoTmux'],
      [/请填写 SSH 主机|SSH 主机名过长|SSH 主机格式不正确/, 'errHost'],
      [/SSH 端口必须/, 'errPort'],
      [/请填写 SSH 用户名|SSH 用户名格式不正确/, 'errUsername'],
      [/请填写启动命令|启动命令过长|启动命令只能填写一行/, 'errCommand'],
      [/请填写 SSH 密码|SSH 密码过长/, 'errPassword'],
      [/SSH 认证失败/, 'errAuth'],
      [/SSH 连接被拒绝|无法解析 SSH 主机名|SSH 连接超时|无法到达 SSH 主机|心跳超时/, 'errNetwork'],
      [/SSH 主机密钥校验失败|Host verification failed/i, 'errHostKeyVerify'],
      [/主机密钥与首次连接时保存的指纹不一致|主机密钥与已保存的指纹不一致/, 'errHostKeyMismatch'],
      [/无法保存 SSH 主机密钥指纹/, 'errHostKeyPin'],
      [/SSH 连接在启动期间已断开|SSH 连接在启动完成前已关闭/, 'errStartupClosed'],
      [/尚未配置 SSH 远端 CLI|尚未保存 SSH 密码|当前 DSH 环境不支持保存插件配置/, 'errNotConfigured'],
      [/插件已卸载/, 'errPluginUnloaded'],
      [/^操作已取消/, 'errCancelled'],
      [/远端 CLI 已退出/, 'errRemoteExited'],
      [/远端 CLI 未连接/, 'errNotConnected'],
      [/^无法连接 DSH 服务/, 'errTransport'],
    ];

    function localizeError(t, raw) {
      if (!raw) return '';
      const message = String(raw);
      for (const [pattern, key] of ERROR_PATTERNS) {
        if (pattern.test(message)) return t(key);
      }
      if (t('title') === 'SSH CLI' && /[\u3400-\u9fff]/.test(message)) return t('errGeneric');
      return message;
    }

    function useTranslate(ctx) {
      const snapshot = React.useSyncExternalStore(
        callback => ctx.locale.subscribe(callback),
        () => ctx.locale.getSnapshot(),
      );
      return React.useMemo(() => ctx.locale.bind(NS), [ctx, snapshot]);
    }

    function Banner({ kind, text }) {
      if (!text) return null;
      const color = kind === 'error' ? C.error : C.success;
      return h('div', {
        role: kind === 'error' ? 'alert' : 'status',
        style: { ...styles.banner, background: C.nested, border: `1px solid ${color}`, color },
      }, text);
    }

    function Field({ label, flex, children }) {
      return h('label', { style: flex ? { ...styles.field, flex } : styles.field },
        h('span', { style: styles.label }, label),
        children);
    }

    const ContextHolder = React.createContext(null);
    const BLANK_DRAFT = Object.freeze({ id: '', host: '', port: '22', username: 'root', launchCommand: '', persistent: true, maxConcurrency: '1' });

    function SshCliSection() {
      const ctx = React.useContext(ContextHolder);
      const t = useTranslate(ctx);
      const [targets, setTargets] = React.useState([]);
      const [selectedId, setSelectedId] = React.useState(null);
      const [creating, setCreating] = React.useState(false);
      const [targetId, setTargetId] = React.useState('');
      const [host, setHost] = React.useState('');
      const [port, setPort] = React.useState('22');
      const [username, setUsername] = React.useState('root');
      const [password, setPassword] = React.useState('');
      const [launchCommand, setLaunchCommand] = React.useState('');
      const [persistent, setPersistent] = React.useState(true);
      const [maxConcurrency, setMaxConcurrency] = React.useState('1');
      const [baseline, setBaseline] = React.useState(null);
      const [input, setInput] = React.useState('');
      const [enter, setEnter] = React.useState(true);
      const [busy, setBusy] = React.useState('');
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [sessionFeedback, setSessionFeedback] = React.useState(null);
      const busyRef = React.useRef('');
      const outputRef = React.useRef(null);
      const inputRef = React.useRef(null);

      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const status = creating ? null : targets.find(target => target.id === selectedId) || null;
      const dirty = baseline !== null && (
        targetId.trim() !== baseline.id
        || host.trim() !== baseline.host
        || (port.trim() === '' ? '22' : port.trim()) !== baseline.port
        || username.trim() !== baseline.username
        || launchCommand.trim() !== baseline.launchCommand
        || persistent !== baseline.persistent
        || (maxConcurrency.trim() === '' ? '1' : maxConcurrency.trim()) !== String(baseline.maxConcurrency)
        || password !== ''
      );

      const setBusyState = React.useCallback(value => {
        busyRef.current = value;
        setBusy(value);
      }, []);

      const flash = React.useCallback((kind, text) => {
        if (kind === 'error') {
          setError(localizeError(t, text));
          setNotice('');
        } else {
          setNotice(text);
          setError('');
        }
      }, [t]);

      function sessionError(text, forState = null) {
        setSessionFeedback({ kind: 'error', text: localizeError(t, text), forState });
      }

      function sessionNotice(text, forState) {
        setSessionFeedback({ kind: 'notice', text, forState });
      }

      function draftFromTarget(target) {
        return {
          id: target?.id || '',
          host: target?.host || '',
          port: String(target?.port || 22),
          username: target?.username || 'root',
          launchCommand: target?.launchCommand || '',
          persistent: target?.persistent !== false,
          maxConcurrency: String(target?.maxConcurrency || 1),
        };
      }

      function loadDraft(draft) {
        setTargetId(draft.id);
        setHost(draft.host);
        setPort(draft.port);
        setUsername(draft.username);
        setLaunchCommand(draft.launchCommand);
        setPersistent(draft.persistent);
        setMaxConcurrency(draft.maxConcurrency);
        setPassword('');
        setBaseline({ ...draft });
        setSessionFeedback(null);
      }

      function loadTargetForm(target) {
        loadDraft(draftFromTarget(target));
      }

      function beginCreating() {
        if (busyRef.current) return;
        if (dirty && typeof window.confirm === 'function' && !window.confirm(t('discardConfirm'))) return;
        setCreating(true);
        setSelectedId(null);
        loadDraft(BLANK_DRAFT);
        setError('');
        setNotice('');
      }

      function cancelCreating() {
        if (busyRef.current) return;
        if (dirty && typeof window.confirm === 'function' && !window.confirm(t('discardConfirm'))) return;
        setCreating(false);
        setSessionFeedback(null);
        setError('');
        setNotice('');
      }

      function selectTarget(id) {
        if (busyRef.current) return;
        if (!creating && selectedId === id) return;
        if (dirty && typeof window.confirm === 'function' && !window.confirm(t('discardConfirm'))) return;
        const target = targets.find(candidate => candidate.id === id);
        if (!target) return;
        setCreating(false);
        setSelectedId(id);
        loadTargetForm(target);
        setError('');
        setNotice('');
      }

      const load = React.useCallback(async (silent = false) => {
        try {
          const list = await rpcCall(ctx, 'list');
          if (silent && busyRef.current !== '') return;
          setTargets(list);
          if (!silent) setError('');
        } catch (loadError) {
          if (!silent) flash('error', loadError.message || t('genericError'));
        }
      }, [ctx, flash, t]);

      React.useEffect(() => {
        load(false);
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden' && busyRef.current === '') load(true);
        }, 1500);
        return () => clearInterval(timer);
      }, [load]);

      React.useEffect(() => {
        if (creating || busyRef.current !== '') return;
        if (selectedId) {
          const selected = targets.find(target => target.id === selectedId);
          if (selected) return;
          if (targets.length > 0) {
            setSelectedId(targets[0].id);
            loadTargetForm(targets[0]);
          } else {
            setSelectedId(null);
            setSessionFeedback(null);
          }
          return;
        }
        if (targets.length > 0) {
          setSelectedId(targets[0].id);
          loadTargetForm(targets[0]);
        }
      }, [targets, creating, selectedId, busy]);

      React.useEffect(() => {
        const element = outputRef.current;
        if (element) element.scrollTop = element.scrollHeight;
      }, [status && status.output]);

      React.useEffect(() => {
        setSessionFeedback(current => {
          if (!current || !current.forState) return current;
          return status && status.state === current.forState ? current : null;
        });
      }, [status && status.state]);

      const transient = message => /no active Remote method exports this endpoint|typert gateway|service-unavailable|invocation-unavailable|gateway\/|无法连接 DSH 服务|未找到/.test(message);

      function replaceTarget(data) {
        setTargets(current => current.map(target => target.id === data.id ? data : target));
      }

      async function fetchListUntil(predicate, attempts = 24) {
        let latest = null;
        let lastError = null;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          await wait(attempt === 0 ? 200 : 250);
          try {
            latest = await rpcCall(ctx, 'list');
            if (!predicate || predicate(latest)) return latest;
          } catch (listError) {
            lastError = listError;
          }
        }
        if (latest) return latest;
        throw lastError || new Error(t('genericError'));
      }

      async function save(startAfter) {
        if (busyRef.current) return;
        setBusyState(startAfter ? 'saveStart' : 'save');
        flash('notice', '');
        const savingId = targetId.trim();
        try {
          let saveFailure = null;
          try {
            await rpcCall(ctx, 'save', {
              request: {
                id: targetId, host, port, username, password, launchCommand, persistent,
                maxConcurrency: maxConcurrency.trim() === '' ? 1 : Number(maxConcurrency),
              },
            });
          } catch (saveError) {
            if (!transient(String(saveError.message || ''))) throw saveError;
            saveFailure = saveError;
          }
          const list = await fetchListUntil(items => items.some(target => target.id === savingId), 24);
          const savedTarget = list.find(target => target.id === savingId);
          if (!savedTarget) throw saveFailure || new Error(t('genericError'));
          setTargets(list);
          setCreating(false);
          setSelectedId(savedTarget.id);
          loadTargetForm(savedTarget);

          if (startAfter) {
            setBusyState('start');
            let started = null;
            let startFailure = null;
            for (let attempt = 0; attempt < 12; attempt += 1) {
              try {
                started = await rpcCall(ctx, 'start', { request: { id: savedTarget.id } });
                startFailure = null;
                break;
              } catch (startError) {
                startFailure = startError;
                if (!transient(String(startError.message || ''))) break;
                await wait(250);
              }
            }
            if (startFailure) throw startFailure;
            replaceTarget(started);
            sessionNotice(t('startedNotice'), 'connected');
          }
          flash('notice', t('savedNotice'));
        } catch (saveError) {
          flash('error', saveError.message || t('genericError'));
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function deleteSelected() {
        if (busyRef.current || creating || !selectedId) return;
        if (typeof window.confirm === 'function' && !window.confirm(t('deleteConfirm').replace('{id}', selectedId))) return;
        const deletingId = selectedId;
        setBusyState('delete');
        flash('notice', '');
        try {
          try {
            await rpcCall(ctx, 'delete', { request: { id: deletingId } });
          } catch (deleteError) {
            if (!transient(String(deleteError.message || ''))) throw deleteError;
          }
          const list = await fetchListUntil(items => !items.some(target => target.id === deletingId), 16);
          if (list.some(target => target.id === deletingId)) throw new Error(t('genericError'));
          setTargets(list);
          setSelectedId(null);
          setCreating(false);
          setSessionFeedback(null);
          flash('notice', t('deletedNotice'));
        } catch (deleteError) {
          flash('error', deleteError.message || t('genericError'));
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function startSession() {
        if (busyRef.current || creating || !selectedId) return;
        setBusyState('start');
        flash('notice', '');
        try {
          const data = await rpcCall(ctx, 'start', { request: { id: selectedId } });
          replaceTarget(data);
          sessionNotice(t('startedNotice'), 'connected');
        } catch (startError) {
          sessionError(startError.message || t('genericError'), 'error');
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function stopSession() {
        if (busyRef.current || creating || !selectedId) return;
        setBusyState('stop');
        try {
          const data = await rpcCall(ctx, 'stop', { request: { id: selectedId } });
          replaceTarget(data);
          sessionNotice(t(data.persistent !== false ? 'detachedNotice' : 'stoppedNotice'), 'disconnected');
        } catch (stopError) {
          sessionError(stopError.message || t('genericError'), 'connected');
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function terminateRemote() {
        if (busyRef.current || creating || !selectedId) return;
        if (typeof window.confirm === 'function' && !window.confirm(t('terminateConfirm').replace('{id}', selectedId))) return;
        setBusyState('terminate');
        try {
          const data = await rpcCall(ctx, 'terminate', { request: { id: selectedId } });
          replaceTarget(data);
          sessionNotice(t('terminatedNotice'), 'disconnected');
        } catch (terminateError) {
          sessionError(terminateError.message || t('genericError'), 'error');
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function sendInput() {
        if (busyRef.current || creating || !selectedId) return;
        if (input === '' && !enter) return;
        setBusyState('send');
        try {
          const data = await rpcCall(ctx, 'send', { request: { id: selectedId, text: input, enter } });
          replaceTarget(data);
          setInput('');
          setError('');
          setSessionFeedback(null);
          inputRef.current?.focus?.();
        } catch (sendError) {
          sessionError(sendError.message || t('genericError'), 'connected');
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function interrupt() {
        if (busyRef.current || creating || !selectedId) return;
        setBusyState('interrupt');
        try {
          const data = await rpcCall(ctx, 'interrupt', { request: { id: selectedId } });
          replaceTarget(data);
          setError('');
          setSessionFeedback(null);
        } catch (interruptError) {
          sessionError(interruptError.message || t('genericError'), 'connected');
          await load(true);
        } finally {
          setBusyState('');
        }
      }

      async function resetHostKey() {
        if (busyRef.current || creating || !selectedId) return;
        if (typeof window.confirm === 'function' && !window.confirm(t('resetHostKeyConfirm'))) return;
        setBusyState('key');
        try {
          const data = await rpcCall(ctx, 'forgetHostKey', { request: { id: selectedId } });
          replaceTarget(data);
          flash('notice', t('keyResetNotice'));
        } catch (keyError) {
          flash('error', keyError.message || t('genericError'));
        } finally {
          setBusyState('');
        }
      }

      function stateLabel(target) {
        if (!target || !target.configured) return t('badgeUnconfigured');
        if (target.state === 'connected') return t('badgeConnected');
        if (target.state === 'connecting') return t('badgeConnecting');
        if (target.state === 'error') return t('badgeError');
        return t('badgeDisconnected');
      }

      function stateColor(target) {
        if (!target || !target.configured) return C.muted;
        if (target.state === 'connected') return C.success;
        if (target.state === 'error') return C.error;
        if (target.state === 'connecting') return C.warn;
        return C.idle;
      }

      const busyAny = busy !== '';
      const connected = !creating && status?.state === 'connected';
      const buttonStyle = (base, isBusy, enabled = true) => ({
        ...styles[base],
        ...(isBusy || !enabled ? styles.disabled : {}),
      });

      const heroBadgeText = creating ? t('newTarget') : stateLabel(status);
      const heroBadgeColor = creating ? C.brand : stateColor(status);

      const roster = h('section', { style: styles.card },
        h('div', { style: styles.cardHead },
          h('h3', { style: styles.cardTitle }, t('targetListTitle')),
          h('button', {
            type: 'button',
            style: buttonStyle('button', busyAny, !creating),
            disabled: busyAny || creating,
            onClick: beginCreating,
          }, t('addTarget'))),
        targets.length === 0 && !creating
          ? h('div', { style: styles.emptyState }, t('noTargets'))
          : h('div', { style: styles.targetList },
              targets.map(target => {
                const active = !creating && selectedId === target.id;
                return h('button', {
                  key: target.id,
                  type: 'button',
                  disabled: busyAny,
                  title: target.host || target.id,
                  style: {
                    ...styles.targetButton,
                    ...(active ? styles.targetButtonActive : {}),
                    ...(busyAny ? styles.disabled : {}),
                  },
                  onClick: () => selectTarget(target.id),
                },
                h('span', { style: { ...styles.statusDot, background: stateColor(target) } }),
                h('span', { style: active ? { color: C.brand, fontWeight: 600 } : null }, target.id),
                h('span', { style: styles.targetMeta }, stateLabel(target)));
              }),
              creating
                ? h('span', {
                    role: 'status',
                    style: { ...styles.targetButton, ...styles.targetButtonActive },
                  },
                  h('span', { style: { ...styles.statusDot, background: C.brand } }),
                  t('newTarget'))
                : null));

      const configCard = creating || status
        ? h('section', { style: styles.card },
            h('div', { style: styles.cardHead },
              h('h3', { style: styles.cardTitle }, creating ? t('newTarget') : `${t('configTitle')} · ${selectedId}`)),
            h('form', {
              onSubmit: event => {
                event.preventDefault();
                save(false);
              },
            },
            h('div', { style: styles.grid },
              h(Field, { label: t('idLabel'), flex: '1 1 170px' },
                h('input', {
                  style: { ...styles.input, ...(!creating ? styles.inputDisabled : {}) },
                  value: targetId,
                  onChange: event => setTargetId(event.target.value.toLowerCase()),
                  placeholder: t('idPlaceholder'),
                  disabled: !creating,
                  autoComplete: 'off',
                  spellCheck: false,
                }),
                h('span', { style: styles.fieldHint }, creating ? t('idHint') : `${t('idHint')} ${t('idLockedHint')}`)),
              h(Field, { label: t('hostLabel'), flex: '2 1 250px' },
                h('input', {
                  style: styles.input,
                  value: host,
                  onChange: event => setHost(event.target.value),
                  placeholder: t('hostPlaceholder'),
                  autoComplete: 'off',
                  spellCheck: false,
                })),
              h(Field, { label: t('portLabel'), flex: '0 0 96px' },
                h('input', {
                  style: styles.input,
                  value: port,
                  onChange: event => setPort(event.target.value),
                  inputMode: 'numeric',
                  autoComplete: 'off',
                }))),
            h('div', { style: { ...styles.grid, marginTop: 10 } },
              h(Field, { label: t('usernameLabel'), flex: '1 1 150px' },
                h('input', {
                  style: styles.input,
                  value: username,
                  onChange: event => setUsername(event.target.value),
                  autoComplete: 'off',
                  spellCheck: false,
                })),
              h(Field, { label: t('passwordLabel'), flex: '1 1 200px' },
                h('input', {
                  style: styles.input,
                  type: 'password',
                  value: password,
                  onChange: event => setPassword(event.target.value),
                  placeholder: status?.hasPassword ? t('passwordSavedPlaceholder') : t('passwordPlaceholder'),
                  autoComplete: 'new-password',
                })),
              h(Field, { label: t('maxConcurrencyLabel'), flex: '0 0 170px' },
                h('input', {
                  style: styles.input,
                  type: 'number',
                  min: 1,
                  max: 16,
                  step: 1,
                  value: maxConcurrency,
                  onChange: event => setMaxConcurrency(event.target.value),
                  inputMode: 'numeric',
                  autoComplete: 'off',
                }),
                h('span', { style: styles.fieldHint }, t('maxConcurrencyHint')))),
            h('div', { style: { ...styles.grid, marginTop: 10 } },
              h(Field, { label: t('launchLabel'), flex: '1 1 100%' },
                h('input', {
                  style: styles.input,
                  value: launchCommand,
                  onChange: event => setLaunchCommand(event.target.value),
                  placeholder: t('launchPlaceholder'),
                  autoComplete: 'off',
                  spellCheck: false,
                }))),
            h('label', {
              style: { display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 12, cursor: 'pointer' },
            },
              h('input', {
                type: 'checkbox',
                checked: persistent,
                onChange: event => setPersistent(event.target.checked),
                style: { marginTop: 3 },
              }),
              h('span', { style: { display: 'flex', flexDirection: 'column', gap: 3 } },
                h('span', { style: { color: C.text, fontSize: 12, fontWeight: 600 } }, t('persistentLabel')),
                h('span', { style: styles.fieldHint }, t('persistentHint')))),
            h('p', { style: { ...styles.hint, marginTop: 12 } }, t('securityHint')),
            dirty
              ? h('p', { style: { ...styles.hint, marginTop: 8, color: C.warn } }, t('dirtyHint'))
              : null,
            status?.hostKeyPinned && !creating
              ? h('div', { style: { ...styles.row, marginTop: 10, alignItems: 'flex-start' } },
                  h('span', { style: { ...styles.label, flex: '0 0 auto', paddingTop: 2 } }, t('fingerprintLabel')),
                  h('code', { style: { ...styles.mono, flex: '1 1 260px', color: C.muted } }, status.fingerprint),
                  h('button', {
                    type: 'button',
                    style: buttonStyle('button', busyAny),
                    disabled: busyAny,
                    onClick: resetHostKey,
                  }, t('resetHostKey')))
              : null,
            h('div', { style: styles.footerActions },
              creating
                ? h('button', {
                    type: 'button',
                    style: buttonStyle('button', busyAny),
                    disabled: busyAny,
                    onClick: cancelCreating,
                  }, t('cancel'))
                : h('button', {
                    type: 'button',
                    style: buttonStyle('buttonDanger', busyAny),
                    disabled: busyAny,
                    onClick: deleteSelected,
                  }, busy === 'delete' ? t('deleting') : t('deleteTarget')),
              h('div', { style: styles.row },
                h('button', {
                  type: 'submit',
                  style: buttonStyle('button', busyAny),
                  disabled: busyAny,
                }, busy === 'save' || busy === 'saveStart' ? t('saving') : t('save')),
                h('button', {
                  type: 'button',
                  style: buttonStyle('buttonPrimary', busyAny),
                  disabled: busyAny,
                  onClick: () => save(true),
                }, busy === 'saveStart' || busy === 'start' ? t('starting') : t('saveAndStart'))))))
        : null;

      const sessionActions = status && !creating
        ? h('div', { style: styles.row },
            connected
              ? h('button', {
                  type: 'button',
                  style: buttonStyle('button', busyAny),
                  disabled: busyAny,
                  onClick: stopSession,
                }, busy === 'stop' ? t('stopping') : t('stop'))
              : h('button', {
                  type: 'button',
                  style: buttonStyle('buttonPrimary', busyAny || !status.configured || dirty),
                  disabled: busyAny || !status.configured || dirty,
                  onClick: startSession,
                }, busy === 'start' ? t('starting') : t('start')),
            h('button', {
              type: 'button',
              style: buttonStyle('buttonDanger', busyAny),
              disabled: busyAny,
              onClick: terminateRemote,
            }, busy === 'terminate' ? t('terminating') : t('terminate')))
        : null;

      const sessionCard = status && !creating
        ? h('section', { style: styles.card },
            h('div', { style: styles.cardHead },
              h('h3', { style: styles.cardTitle }, `${t('sessionTitle')} · ${selectedId}`),
              sessionActions),
            h(Banner, {
              kind: 'error',
              text: sessionFeedback?.kind === 'error' ? sessionFeedback.text : localizeError(t, status.lastError || ''),
            }),
            h(Banner, {
              kind: 'notice',
              text: sessionFeedback?.kind === 'notice' ? sessionFeedback.text : '',
            }),
            !connected && status.persistent !== false && !sessionFeedback
              ? h('p', { style: { ...styles.hint, marginBottom: 10 } }, t('disconnectedHint'))
              : null,
            h('pre', {
              ref: outputRef,
              'aria-label': t('outputLabel'),
              style: styles.output,
            }, status.output ? status.output : t('emptyOutput')),
            h('div', { style: styles.sendRow },
              h('input', {
                ref: inputRef,
                style: styles.sendInput,
                value: input,
                onChange: event => setInput(event.target.value),
                onKeyDown: event => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    sendInput();
                  }
                },
                placeholder: t('sendPlaceholder'),
                disabled: !connected || busyAny,
                'aria-label': t('sendPlaceholder'),
              }),
              h('button', {
                type: 'button',
                style: buttonStyle('button', busyAny || !connected),
                disabled: busyAny || !connected || (input === '' && !enter),
                onClick: sendInput,
              }, busy === 'send' ? t('sending') : t('send')),
              h('button', {
                type: 'button',
                style: buttonStyle('button', busyAny || !connected),
                disabled: busyAny || !connected,
                onClick: interrupt,
              }, busy === 'interrupt' ? '…' : t('interrupt')),
              h('label', { style: styles.checkboxLabel },
                h('input', {
                  type: 'checkbox',
                  checked: enter,
                  onChange: event => setEnter(event.target.checked),
                  disabled: !connected || busyAny,
                }),
                t('enterLabel'))),
            h('p', { style: { ...styles.hint, marginTop: 10 } }, t('outputNote')),
            h('p', { style: { ...styles.hint, marginTop: 5 } }, t('sendHint')))
        : null;

      return h('div', { style: styles.root },
        h('div', { style: styles.hero },
          h('div', null,
            h('h2', { style: styles.title }, t('title')),
            h('p', { style: styles.subtitle }, t('subtitle'))),
          h('div', { style: { ...styles.row, paddingTop: 4 } },
            h('span', {
              role: 'status',
              style: { ...styles.badge, color: heroBadgeColor, borderColor: heroBadgeColor },
            }, heroBadgeText),
            h('button', {
              type: 'button',
              style: buttonStyle('button', busyAny),
              disabled: busyAny,
              onClick: () => load(false),
            }, t('refresh')))),
        h(Banner, { kind: 'error', text: error }),
        h(Banner, { kind: 'notice', text: notice }),
        roster,
        configCard,
        sessionCard,
        h(ClusterPanel));
    }

    const TERMINAL_JOB_STATES = new Set(['succeeded', 'failed', 'timed_out', 'canceled']);
    const JOB_STATE_KEYS = {
      queued: 'jobStateQueued',
      starting: 'jobStateStarting',
      running: 'jobStateRunning',
      succeeded: 'jobStateSucceeded',
      failed: 'jobStateFailed',
      timed_out: 'jobStateTimedOut',
      canceled: 'jobStateCanceled',
    };

    function jobStateColor(state) {
      if (state === 'succeeded') return C.success;
      if (state === 'failed' || state === 'timed_out') return C.error;
      if (state === 'running' || state === 'starting') return C.brand;
      if (state === 'canceled') return C.muted;
      return C.idle;
    }

    function ClusterPanel() {
      const ctx = React.useContext(ContextHolder);
      const t = useTranslate(ctx);
      const [overview, setOverview] = React.useState(null);
      const [jobs, setJobs] = React.useState([]);
      const [selectedJobId, setSelectedJobId] = React.useState(null);
      const [jobSnapshot, setJobSnapshot] = React.useState(null);
      const [command, setCommand] = React.useState('');
      const [target, setTarget] = React.useState('');
      const [policy, setPolicy] = React.useState('least-busy');
      const [priority, setPriority] = React.useState('0');
      const [timeoutSec, setTimeoutSec] = React.useState('0');
      const [retries, setRetries] = React.useState('0');
      const [busy, setBusy] = React.useState('');
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const busyRef = React.useRef('');

      const setBusyState = React.useCallback(value => {
        busyRef.current = value;
        setBusy(value);
      }, []);

      const load = React.useCallback(async (silent = false) => {
        try {
          const [status, listing] = await Promise.all([
            rpcCall(ctx, 'clusterStatus'),
            rpcCall(ctx, 'listJobs', { request: { limit: 50 } }),
          ]);
          if (silent && busyRef.current !== '') return;
          setOverview(status);
          setJobs(listing.jobs || []);
          if (!silent) setError('');
        } catch (loadError) {
          if (!silent) setError(localizeError(t, loadError.message || t('genericError')));
        }
      }, [ctx, t]);

      const loadSnapshot = React.useCallback(async id => {
        if (!id) {
          setJobSnapshot(null);
          return;
        }
        try {
          const snapshot = await rpcCall(ctx, 'jobSnapshot', { request: { job: id } });
          setJobSnapshot(snapshot);
        } catch (snapshotError) {
          setJobSnapshot(null);
          setError(localizeError(t, snapshotError.message || t('genericError')));
        }
      }, [ctx, t]);

      React.useEffect(() => {
        load(false);
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden' && busyRef.current === '') load(true);
        }, 1500);
        return () => clearInterval(timer);
      }, [load]);

      React.useEffect(() => {
        if (!selectedJobId) {
          setJobSnapshot(null);
          return undefined;
        }
        loadSnapshot(selectedJobId);
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden' && busyRef.current === '') loadSnapshot(selectedJobId);
        }, 1500);
        return () => clearInterval(timer);
      }, [selectedJobId, loadSnapshot]);

      async function submitJob() {
        if (busyRef.current) return;
        setBusyState('submit');
        setError('');
        setNotice('');
        try {
          const request = {
            policy,
            priority: Number(priority) || 0,
            timeout_sec: Number(timeoutSec) || 0,
            retries: Number(retries) || 0,
          };
          if (command.trim() !== '') request.command = command;
          if (target !== '') request.target = target;
          const result = await rpcCall(ctx, 'submitJob', { request });
          setNotice(t('jobSubmitted'));
          setCommand('');
          setSelectedJobId(result.id);
          await load(false);
          await loadSnapshot(result.id);
        } catch (submitError) {
          setError(localizeError(t, submitError.message || t('genericError')));
        } finally {
          setBusyState('');
        }
      }

      async function cancelSelected() {
        const job = jobSnapshot;
        if (!job || busyRef.current) return;
        if (typeof window.confirm === 'function'
          && !window.confirm(t('jobCancelConfirm').replace('{id}', job.id))) return;
        setBusyState('cancel');
        setError('');
        setNotice('');
        try {
          await rpcCall(ctx, 'cancelJob', { request: { job: job.id } });
          setNotice(t('jobCanceledNotice'));
          await load(false);
          await loadSnapshot(job.id);
        } catch (cancelError) {
          setError(localizeError(t, cancelError.message || t('genericError')));
        } finally {
          setBusyState('');
        }
      }

      async function retrySelected() {
        const job = jobSnapshot;
        if (!job || busyRef.current) return;
        setBusyState('retry');
        setError('');
        setNotice('');
        try {
          await rpcCall(ctx, 'retryJob', { request: { job: job.id } });
          setNotice(t('jobRetriedNotice'));
          await load(false);
          await loadSnapshot(job.id);
        } catch (retryError) {
          setError(localizeError(t, retryError.message || t('genericError')));
        } finally {
          setBusyState('');
        }
      }

      async function cleanupJobs() {
        if (busyRef.current) return;
        setBusyState('cleanup');
        setError('');
        setNotice('');
        try {
          await rpcCall(ctx, 'cleanupJobs');
          setNotice(t('jobCleanedNotice'));
          setSelectedJobId(null);
          setJobSnapshot(null);
          await load(false);
        } catch (cleanupError) {
          setError(localizeError(t, cleanupError.message || t('genericError')));
        } finally {
          setBusyState('');
        }
      }

      const workers = overview?.targets || [];
      const counts = overview?.counts || {};
      const busyAny = busy !== '';
      const buttonStyle = (base, isBusy, enabled = true) => ({
        ...styles[base],
        ...(isBusy || !enabled ? styles.disabled : {}),
      });
      const selectedJob = selectedJobId
        ? jobSnapshot && jobSnapshot.id === selectedJobId
          ? jobSnapshot
          : jobs.find(job => job.id === selectedJobId) || null
        : null;
      const selectedTerminal = selectedJob ? TERMINAL_JOB_STATES.has(selectedJob.state) : false;
      const runningTotal = (counts.running || 0) + (counts.starting || 0);
      const summary = `${t('jobStateRunning')} ${runningTotal} · ${t('jobStateQueued')} ${counts.queued || 0} · ${t('jobStateSucceeded')} ${counts.succeeded || 0} · ${t('jobStateFailed')} ${(counts.failed || 0) + (counts.timed_out || 0)}`;

      return h('section', { style: styles.card },
        h('div', { style: styles.cardHead },
          h('h3', { style: styles.cardTitle }, t('clusterTitle')),
          h('span', { style: styles.targetMeta }, summary)),
        h('p', { style: { ...styles.hint, marginBottom: 10 } }, t('clusterSubtitle')),
        h(Banner, { kind: 'error', text: error }),
        h(Banner, { kind: 'notice', text: notice }),
        workers.length === 0
          ? h('div', { style: styles.emptyState }, t('clusterNoWorkers'))
          : h('div', { style: styles.targetList },
              workers.map(worker => h('span', {
                key: worker.id,
                style: {
                  ...styles.badge,
                  color: worker.configured ? C.text : C.muted,
                  borderColor: worker.configured ? C.borderStrong : C.border,
                },
                title: `${worker.host || ''} · ${t('jobAttempts')} / ${t('maxConcurrencyLabel')}`,
              }, `${worker.id} · ${worker.running}/${worker.maxConcurrency}${worker.queued ? ` · ${worker.queued} ${t('jobStateQueued')}` : ''}`))),
        h('div', { style: { marginTop: 14 } },
          h('h4', { style: { margin: '0 0 8px', fontSize: 13, fontWeight: 600 } }, t('jobFormTitle')),
          h('div', { style: styles.grid },
            h(Field, { label: t('jobCommandLabel'), flex: '1 1 100%' },
              h('input', {
                style: styles.input,
                value: command,
                onChange: event => setCommand(event.target.value),
                placeholder: t('jobCommandPlaceholder'),
                autoComplete: 'off',
                spellCheck: false,
              }))),
          h('div', { style: { ...styles.grid, marginTop: 10 } },
            h(Field, { label: t('jobTargetLabel'), flex: '1 1 170px' },
              h('select', {
                style: styles.input,
                value: target,
                onChange: event => setTarget(event.target.value),
              },
              h('option', { value: '' }, t('jobAutoTarget')),
              workers.map(worker => h('option', { key: worker.id, value: worker.id }, `${worker.id} (${worker.running}/${worker.maxConcurrency})`)))),
            h(Field, { label: t('jobPolicyLabel'), flex: '1 1 160px' },
              h('select', {
                style: styles.input,
                value: policy,
                onChange: event => setPolicy(event.target.value),
              },
              h('option', { value: 'least-busy' }, t('jobPolicyLeastBusy')),
              h('option', { value: 'round-robin' }, t('jobPolicyRoundRobin')),
              h('option', { value: 'random' }, t('jobPolicyRandom')))),
            h(Field, { label: t('jobPriorityLabel'), flex: '0 0 100px' },
              h('input', {
                style: styles.input,
                type: 'number',
                min: 0,
                max: 9,
                step: 1,
                value: priority,
                onChange: event => setPriority(event.target.value),
                inputMode: 'numeric',
              })),
            h(Field, { label: t('jobTimeoutLabel'), flex: '0 0 110px' },
              h('input', {
                style: styles.input,
                type: 'number',
                min: 0,
                max: 86400,
                step: 1,
                value: timeoutSec,
                onChange: event => setTimeoutSec(event.target.value),
                inputMode: 'numeric',
              })),
            h(Field, { label: t('jobRetriesLabel'), flex: '0 0 100px' },
              h('input', {
                style: styles.input,
                type: 'number',
                min: 0,
                max: 5,
                step: 1,
                value: retries,
                onChange: event => setRetries(event.target.value),
                inputMode: 'numeric',
              }))),
          h('div', { style: { ...styles.row, marginTop: 12 } },
            h('button', {
              type: 'button',
              style: buttonStyle('buttonPrimary', busyAny),
              disabled: busyAny,
              onClick: submitJob,
            }, busy === 'submit' ? t('jobSubmitting') : t('jobSubmit')),
            h('p', { style: { ...styles.hint, flex: '1 1 280px' } }, t('jobPolicyHint')))),
        h('div', { style: { marginTop: 14 } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
            h('h4', { style: { margin: 0, fontSize: 13, fontWeight: 600 } }, t('jobListTitle')),
            h('button', {
              type: 'button',
              style: buttonStyle('button', busyAny),
              disabled: busyAny,
              onClick: cleanupJobs,
            }, busy === 'cleanup' ? '…' : t('jobCleanup'))),
          jobs.length === 0
            ? h('p', { style: { ...styles.hint, marginTop: 8 } }, t('jobNoJobs'))
            : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 } },
                jobs.map(job => {
                  const active = job.id === selectedJobId;
                  return h('button', {
                    key: job.id,
                    type: 'button',
                    disabled: busyAny,
                    onClick: () => {
                      if (busyRef.current) return;
                      setSelectedJobId(job.id);
                    },
                    style: {
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                      background: active ? C.nested : C.base,
                      border: `1px solid ${active ? C.brand : C.border}`,
                      borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: C.text,
                      fontSize: 12, textAlign: 'left', flexWrap: 'wrap',
                    },
                  },
                  h('span', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                    h('span', { style: { ...styles.statusDot, background: jobStateColor(job.state) } }),
                    h('code', { style: { ...styles.mono, color: C.text } }, job.id),
                    h('span', { style: styles.targetMeta }, `${job.target || '—'} · ${t(JOB_STATE_KEYS[job.state] || 'jobStateQueued')}`)),
                  h('span', { style: styles.targetMeta }, `${t('jobAttempts')} ${job.attempts}${job.exitCode !== null && job.exitCode !== undefined ? ` · ${t('jobExitCode')} ${job.exitCode}` : ''}`));
                })),
          selectedJob
            ? h('div', { style: { marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` } },
                h('div', { style: styles.cardHead },
                  h('h4', { style: { margin: 0, fontSize: 13, fontWeight: 600 } }, `${t('jobDetailTitle')} · ${selectedJob.id}`),
                  h('div', { style: styles.row },
                    !selectedTerminal
                      ? h('button', {
                          type: 'button',
                          style: buttonStyle('buttonDanger', busyAny),
                          disabled: busyAny,
                          onClick: cancelSelected,
                        }, busy === 'cancel' ? t('jobCanceling') : t('jobCancel'))
                      : null,
                    selectedTerminal
                      ? h('button', {
                          type: 'button',
                          style: buttonStyle('button', busyAny),
                          disabled: busyAny,
                          onClick: retrySelected,
                        }, busy === 'retry' ? t('jobRetrying') : t('jobRetry'))
                      : null)),
                h('p', { style: { ...styles.hint, marginBottom: 8 } },
                  `${t(JOB_STATE_KEYS[selectedJob.state] || 'jobStateQueued')} · ${selectedJob.target || '—'} · ${t('jobAttempts')} ${selectedJob.attempts}${selectedJob.exitCode !== null && selectedJob.exitCode !== undefined ? ` · ${t('jobExitCode')} ${selectedJob.exitCode}` : ''}`),
                selectedJob.error ? h(Banner, { kind: 'error', text: localizeError(t, selectedJob.error) }) : null,
                selectedJob.lastError && selectedJob.lastError !== selectedJob.error
                  ? h('p', { style: { ...styles.hint, marginBottom: 8, color: C.warn } }, selectedJob.lastError)
                  : null,
                h('pre', {
                  'aria-label': t('jobOutputLabel'),
                  style: styles.output,
                }, selectedJob.outputTail || t('jobEmptyOutput')))
            : jobs.length > 0
              ? h('p', { style: { ...styles.hint, marginTop: 10 } }, t('jobSelectHint'))
              : null));
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'ssh-cli: locale');
        ctx.effect(
          () => ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: 'ssh-cli',
            order: 46,
            label: () => ctx.locale.bind(NS)('title'),
          }, function SshCliPage() {
            return h(ContextHolder.Provider, { value: ctx }, h(SshCliSection));
          })),
          'ssh-cli: settings page',
        );
      },
    };
  },
});
