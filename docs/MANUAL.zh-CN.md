# SSH 远端 CLI（多目标 · 断线保活 · 集群调度）交付说明书

## 1. 交付信息

| 项目 | 内容 |
|---|---|
| 插件名称 | SSH 远端 CLI / SSH CLI |
| npm 包名 | `dsh-ssh-cli` |
| 版本 | `1.3.0` |
| 开源许可证 | Apache License 2.0（`LICENSE` / `NOTICE`） |
| 适用 DSH | `^0.4.0-rc.1` |
| 运行依赖 | `ssh2@^2.0.0`（发布包附带 `node_modules`） |
| 远端依赖 | `tmux`（断线保活与调度任务需要） |
| 源码位置 | `D:\skill_creater\dsh-ssh-cli` |
| 安装包 | `D:\skill_creater\dsh-ssh-cli.zip` |
| 设置入口 | **设置 → SSH 远端 CLI** |
| Agent 工具 | `ssh_cli`、`ssh_cluster` |

1.2.0 在 1.1.0 多目标版本上增加远端 tmux 持久任务：`stop` 只解除 SSH 连接，`start` 重新接回原任务，`terminate` 才结束远端任务。

1.2.1 为文档与发布同步版本：将 README 安装方式改为 npm 优先并加入“一句提示词让 DSH 自动安装”，运行时行为与 1.2.0 相同。

1.3.0 增加 **集群调度**：新增 `ssh_cluster` 工具和设置页的「集群调度」面板，提供队列、least-busy / round-robin / random 调度策略、每目标并发上限、优先级、超时、自动重试、取消/重试/清理，以及基于独立 tmux 会话的任务进程管理与增量输出读取；作业状态持久化并在 DSH 重启后重新接回。

## 2. 交付物清单

| 文件/目录 | 用途 |
|---|---|
| `package.json` | 插件清单、DSH bundle/client 声明、依赖与版本 |
| `cordis.patch.yml` | 向 DSH profile 插入插件行，初始 `targets: []` |
| `index.js` | Host 插件入口，注册 `ssh_cli` / `ssh_cluster` 工具与设置页 RPC 服务 |
| `lib/config.js` | 多目标配置结构、目标 ID 校验、`persistent`/`maxConcurrency` 默认值、旧版归一化 |
| `lib/service.js` | `RemoteCliService` 多会话管理器、`TargetSession` 目标会话、terminate 远端命令 |
| `lib/tmux.js` | tmux 会话名、PTY attach 脚本、日志恢复脚本、终止脚本 |
| `lib/scheduler.js` | `JobScheduler`：作业队列、调度策略、进程管理、退出码、超时/取消/重试、持久化与重新接回 |
| `lib/ssh-auth.js` | 共享的密码/主机密钥读取、指纹与 SSH 错误友好化 |
| `lib/tools.js` | DSH bot 使用的 `ssh_cli` / `ssh_cluster` 工具定义 |
| `lib/remote.js` | 设置页到 Host 的 DSH RPC 桥接 |
| `lib/output.js` | 有界输出缓存、ANSI 清理、独立读游标 |
| `client/client.js` | 设置页 React UI（目标列表、表单、持久开关、并发上限、会话面板、集群调度面板） |
| `locale/*.json` | 插件管理器展示的英文/中文元数据 |
| `icon.svg` | 插件图标 |
| `README.md` | 面向使用者的说明 |
| `docs/MANUAL.zh-CN.md` | 本交付说明书 |
| `LICENSE` / `NOTICE` | Apache License 2.0 许可证与项目声明 |
| `test/` | 本地模拟 SSH/tmux 服务器与自动化测试 |
| `node_modules/` | 锁定安装的 `ssh2` 及其依赖（发布 ZIP 内含；GitHub 源码仓库不提交） |

## 3. 功能概述

### 3.1 多目标与设置页

- 目标列表：显示全部目标及状态（未配置、未连接、连接中、已连接、连接错误），点击切换。
- 添加目标：填写目标标识、SSH 主机、端口、用户名、SSH 密码、启动命令、「断线保活（使用远端 tmux）」（默认勾选）和「并发任务上限」（默认 1，范围 1–16）。
- 保存：保存目标配置与密码；保存会重载插件并断开当前 SS​H 连接，持久任务留在远端继续运行。
- 保存并启动：保存后建立该目标会话；持久目标存在 tmux 会话时直接接回。
- 断开：仅解除 SSH 连接，不断开远端 tmux 任务。
- 终止远端任务：调用 `tmux kill-session` 结束远端持久任务，再解除连接。
- 删除目标：删除配置、密码记录、主机密钥记录，并尽力终止该标识的远端 tmux 任务。
- 单目标会话面板：输出查看、输入发送、追加回车开关、`Ctrl+C`、启动/断开/终止、重置主机密钥。
- 未保存修改提示；有未保存修改时禁止直接启动，避免使用旧配置造成误操作。
- 每个目标有独立的成功/失败反馈。

### 3.2 断线保活工作方式

开启断线保活后，插件通过 SSH 的 `exec + PTY` 执行远端脚本：

1. 检测远端是否有 `tmux`；缺失时输出明确错误并退出。
2. 确保 `~/.dsh-ssh-cli` 目录存在且权限为 700。
3. 查询 tmux 会话 `dsh-ssh-cli-<target-id>`：
   - 存在：重新设置 `pipe-pane` 日志管道，打印最近最多 64 KB 日志，然后 `tmux attach-session` 接回。
   - 不存在：清空 `~/.dsh-ssh-cli/<target-id>.log`，创建 detached tmux 会话，建立日志管道，向 pane 发送 `(<launch-command>); exit` 并回车，然后附着。
4. 启动命令在主 pane 中运行；命令退出后 shell 执行 `exit`，tmux 会话自动结束。
5. SSH 断开时 tmux 客户端消失，但 tmux server 和 pane 中的 CLI 继续运行。

`stop` 只是断开 DSH 的 SSH 客户端；`start` 再次连接并 attach；`terminate` 使用独立的一次性 SSH exec 执行 `tmux kill-session`。

### 3.3 DSH bot 编排

| 参数 | 必填 | 说明 |
|---|---|---|
| `action` | 是 | `status / start / send / read / interrupt / stop / terminate` |
| `target` | 多目标时必填 | 目标标识；只有一个目标时可省略；`status` 不传时列出所有目标 |
| `text` | `send` 时使用 | 原样发送给远端 CLI 的文本，上限 65536 字符 |
| `enter` | 否 | 默认 `true`，追加回车；`false` 只输入不提交 |
| `wait_ms` | 否 | 等待最长时间，默认 `8000`，范围 0–30000 毫秒 |
| `idle_ms` | 否 | 输出静默多久后返回，默认 `800`，范围 150–5000 毫秒 |

动作语义：

- `status`：不传 `target` 返回所有目标摘要；传 `target` 返回该目标详细状态、`persistent` 标记、当前输出尾部和未读取输出。
- `start`：建立 SSH 连接并 attach 或启动目标。中断后再次调用可接回原任务。
- `send`：未连接时自动启动/接回；写入文本并按 `wait_ms/idle_ms` 等待响应。
- `read`：等待该目标的新输出；每个目标有独立工具读游标。
- `interrupt`：向该目标发送 `Ctrl+C`，不终止 tmux 会话。
- `stop`：解除 SSH 连接（detach）。持久目标仍在远端运行；临时目标随连接结束。
- `terminate`：终止远端 tmux 会话并断开连接；对已关闭持久模式的目标也会尽力清理同名残留 tmux 会话。

示例：

```json
{ "action": "send", "target": "codex", "text": "执行长任务，完成后总结", "wait_ms": 1000 }
{ "action": "stop", "target": "codex" }
{ "action": "start", "target": "codex" }
{ "action": "read", "target": "codex", "wait_ms": 8000 }
{ "action": "terminate", "target": "codex" }
```

DSH 中断并重启后，重新调用 `start` 或 `send` 会接回原 tmux 任务；最近日志会作为恢复输出返回，但中断期间未进入日志之前的极旧输出可能不再完整可见。断线期间输出不会实时推送给模型，只会在重新接回/读取时从 TMUX 日志恢复。

### 3.4 集群调度

`ssh_cluster` 把每个目标当作一个工作节点，在一批单行 shell 命令之间做队列调度与进程管理。每个任务、每次尝试在独立的远端 tmux 会话 `dsh-ssh-cli-job-<job-id>-<attempt>` 中运行，输出与退出码分别写到 `~/.dsh-ssh-cli/jobs/<job-id>-<attempt>.log` 和 `.exit`。

| action | 说明 |
|---|---|
| `status` | 查看各目标容量、当前运行/排队数、策略与状态文件 |
| `submit` | 提交单行命令；`command` 留空用目标启动命令，`target` 留空按策略分配 |
| `list` | 按状态/条数列出任务 |
| `read` | 增量读取该任务自上次工具读取以来的新输出 |
| `wait` | 阻塞到任务结束或 `wait_ms` 超时，随后返回新输出与终态 |
| `snapshot` | 返回最新输出尾部和尝试历史，不消耗读游标（设置页使用） |
| `cancel` | 取消排队/运行中的任务，终止远端 tmux 会话 |
| `retry` | 重新排队一个已结束的任务（作为新的尝试） |
| `cleanup` | 清理已结束的任务记录 |

调度参数：

| 参数 | 默认 | 说明 |
|---|---|---|
| `policy` | `least-busy` | `least-busy` / `round-robin` / `random` |
| `priority` | `0` | 0–9，越大越先调度 |
| `timeout_sec` | `0` | 单次尝试超时秒数；0 表示不限时 |
| `retries` | `0` | 失败后自动重试次数（总尝试 = 1 + retries） |

任务状态：`queued → starting → running → succeeded / failed / timed_out / canceled`。作业状态持久化在本机 `~/.dsh-ssh-cli/jobs.json`；DSH 重启后自动重新接回仍在运行的任务，若任务在停机期间已结束则从 `.exit` 与日志恢复退出码和输出。SSH 连接中断不判失败，会指数退避重新接回。

## 4. 安装与升级

### 4.1 当前机器

插件已安装并在当前 DSH profile 中启用（1.3.0）。要使用断线保活或集群调度，远端主机必须能运行 tmux。

### 4.2 推荐：一句提示词让 DSH 自动安装

插件已发布到 npm（包名 `dsh-ssh-cli`）。在任意 DSH 对话里直接说：

> 请从 npm 安装并启用 `dsh-ssh-cli` 插件。

DSH 会用插件管理器自动下载、安装并启用。

### 4.3 命令行 npm 安装

```powershell
npm install dsh-ssh-cli
```

npm 页面：<https://www.npmjs.com/package/dsh-ssh-cli>

### 4.4 通过 DSH Discover 索引安装

在 **Plugins → 实验性插件** 开启 **Custom plugin indexes**，在 **Discover → Add index source** 添加：

```text
https://raw.githubusercontent.com/githuBlijingai/dsh-SSH-CLI/main/index.json
```

索引使用 npm 源安装（`dsh-ssh-cli@1.3.0`）。

### 4.5 从 GitHub 源码安装（开发/手动）

```powershell
git clone https://github.com/githuBlijingai/dsh-SSH-CLI.git
cd dsh-SSH-CLI
npm install --omit=optional
```

然后在 DSH 的 **Plugins** 中添加该目录。GitHub 仓库不提交 `node_modules`。

### 4.6 使用 ZIP 安装

1. 解压 `dsh-ssh-cli.zip`，得到 `dsh-ssh-cli` 目录。
2. 打开 DSH 的 **Plugins**，选择添加本地插件并指向解压后的目录。
3. 在 **设置 → SSH 远端 CLI** 中添加目标。

### 4.7 从 1.1.0 升级

- 已有的目标配置继续保留。
- 没有显式 `persistent` 字段的目标会被视为 `persistent: true`，即默认启用 tmux 断线保活。
- 目标主机没有 tmux 时：在设置页关闭该目标的「断线保活」并保存，或安装 tmux。
- 修改启动命令或关闭断线保活不会终止已经存在的 tmux 任务；需要先点击 **终止远端任务**。

### 4.8 从 1.0.0 升级

- 新版本继续支持旧版单目标字段：旧主机/启动命令以 `default` 目标出现。
- 旧密码记录 `ssh-cli/password` 和主机密钥记录 `ssh-cli/host-key` 会被 `default` 目标兼容读取。
- 再次保存 `default` 目标后配置写入 `targets` 数组，旧顶层字段被移除；后续新密码使用 `ssh-cli/default-password`。

## 5. 配置与凭据存储

非秘密配置保存在插件行的 `config.targets` 中：

```yaml
targets:
  - id: codex
    host: 192.168.1.20
    port: 22
    username: root
    launchCommand: codex
    persistent: true
    maxConcurrency: 1
```

每个目标独立保存凭据：

| 数据 | 凭据记录键 | 说明 |
|---|---|---|
| 目标密码 | `ssh-cli/<target-id>-password` | `grant` 记录的 `payload.password` |
| 目标主机密钥 | `ssh-cli/<target-id>-host-key` | 主机、端口与 SHA-256 指纹 |
| 旧版默认密码 | `ssh-cli/password` | 仅 `default` 目标兼容读取 |
| 旧版默认主机密钥 | `ssh-cli/host-key` | 仅 `default` 目标兼容读取 |

密码不进入 `cordis.patch.yml`、设置页回显或 Agent 工具结果。

## 6. 安全说明

- 密码仅通过 SSH 密码认证发送给目标主机；支持 keyboard-interactive 形式的密码提示。
- SSH 主机密钥采用首次信任并固定（TOFU）。首次连接成功后记录 SHA-256 指纹；后续变化会阻止连接，需用户确认后在设置页重置。
- 每个目标独立固定指纹；连接同一台服务器但未单独固定过的新目标仍会按 TOFU 接受该服务器密钥。
- DSH 的本地凭据文件由当前操作系统用户保护，不是系统钥匙串；同一用户运行的 Agent 工具进程不是隔离边界。
- 任何能访问本 DSH 工具/设置页的人或 Agent 都可以驱动所有已配置目标。远端权限等于对应 SSH 用户的权限。
- 远端 tmux server 由当前 SSH 用户持有；同一用户下的进程可以查看或控制该 tmux 会话。

## 7. 已知限制与行为

- 仅支持密码认证；不支持私钥、SSH Agent、跳板机。
- 最多 24 个目标。每个目标有一个交互式持久 tmux 会话（会话名由目标标识固定），同时可有最多 `maxConcurrency` 个调度任务会话（会话名由任务 ID 与尝试次数固定）。
- 交互式目标会话一个目标只有一个；同一远端用户下多个 DSH 实例使用相同目标标识会附着到同一交互任务。调度任务则各自独立。
- 保存/删除配置会重载插件并断开所有当前 SSH 连接；持久 tmux 任务继续运行。删除目标会尽力终止远端任务，主机不可达时可能残留。
- 远端机器重启、tmux server 被杀、会话被手工结束都会使任务丢失。
- 修改启动命令或关闭断线保活不会自动终止已运行的 tmux 任务；请先终止远端任务。
- 输出日志 `~/.dsh-ssh-cli/<target-id>.log` 在新建 tmux 会话时清空，长时间运行期间不会自动轮转，可能持续增长。
- 输出清理 ANSI 序列，但不是完整终端模拟器；attach 时会在附着前打印最近 64 KB 日志以恢复上下文。全屏 TUI 可能依赖其非交互模式。
- `stop` 在持久目标上是 detach，不是终止；如需释放远端资源必须使用 `terminate` 或设置页的 **终止远端任务**。
- 调度任务命令必须单行、最多 4096 字符；它是非交互 shell 命令，需要持续交互的 CLI 请使用 `ssh_cli` 目标会话。
- 调度状态文件 `~/.dsh-ssh-cli/jobs.json` 在本机，同一操作系统用户下的多个 DSH profile 会共享；`cleanup` 只清理本机记录，不删除目标主机上的 `~/.dsh-ssh-cli/jobs/` 日志文件。

## 8. 验证记录

### 8.1 自动化测试

执行：

```powershell
cd D:\skill_creater\dsh-ssh-cli
node test/integration.test.mjs
```

本地自动化测试结果：**14 项通过**。

覆盖内容：

1. ANSI 清理、独立输出读游标。
2. tmux attach/terminate 脚本、会话名和 shell 引号。
3. 目标 ID/字段校验、旧版配置归一化。
4. 设置页 RPC 方法元数据（含 terminate）。
5. 旧版单目标凭据读取与保存迁移。
6. 两个临时目标的独立密码、主机密钥、会话、输出、并行操作、认证失败隔离、主机密钥变化、删除清理。
7. 持久 tmux 目标：detach 后远端任务继续运行，重新 attach 恢复中断期间的输出，输入可继续，terminate 后重新启动得到新任务。
8. 远端缺少 tmux 时的明确错误。
9. 集群调度：round-robin 策略、并发上限、排队与优先级、增量输出读取、退出码、自动重试、超时与取消。
10. 任务在 DSH 重启后的重新接回，以及 DSH 停机期间任务完成后的输出与退出码恢复。

### 8.2 DSH Desktop 实机流程

1.1.0 多目标实机流程已完成：两个目标并行连接/输入/输出隔离、目标删除、测试数据清理。

1.2.0 已完成 Host/Client 重载和设置页加载验证；完整持久任务的桌面 UI 手测因操作过程中用户接管窗口而中止，后续以模拟 tmux 的自动化测试覆盖持久任务 attach/detach/terminate 语义。**真实 Linux tmux 环境尚未在本机实机验证**，需要在目标主机部署时确认 tmux 已安装并执行一次断线接回验证。

1.2.1 仅变更版本号与文档，已重新运行自动化测试。

1.3.0 增加了集群调度器与设置页任务面板；自动化测试从 8 项扩展到 14 项。真实 Linux tmux 主机上的调度任务仍未实机验证，部署前建议先在目标主机确认 tmux 可用并跑一次断线接回。

测试使用临时端口和内存凭据，不连接真实主机。

## 9. 打包与发布检查清单

1. 确认 `package.json` 版本与 `package-lock.json` 一致（当前 `1.3.0`）。
2. 运行自动化测试与 `node --check` 语法检查。
3. 确认 `cordis.patch.yml` 初始配置为 `targets: []`。
4. 确认 `package.json` 的 `files` 包含运行文件、locale、client、文档、LICENSE 和 NOTICE。
5. 确认 zip 内包含 `node_modules/ssh2`、`lib/tmux.js`、`docs/MANUAL.zh-CN.md`、`test/`、`client/`、`lib/`。
6. 重新生成 `D:\skill_creater\dsh-ssh-cli.zip`，且不包含 `.git`。
7. 交付前不要把测试主机的密码、主机密钥或测试目标写入正式 profile。

## 10. 故障排查

| 现象 | 处理 |
|---|---|
| 启动报远端未安装 tmux | 在远端安装 tmux（如 `apt install tmux`/`dnf install tmux`），或在目标配置关闭「断线保活」 |
| 设置页看不到插件 | 在 Plugins 中确认 `dsh-ssh-cli` 已启用，刷新页面后重试 |
| 添加目标报目标 ID 错误 | ID 只能是小写字母开头的小写字母、数字、连字符 |
| 多目标下工具说未指定 target | `start/send/read/interrupt/stop/terminate` 传入 `target`，先用 `status` 查看可用目标 |
| 启动报 SSH 认证失败 | 重新填写该目标密码；确认服务器允许密码登录 |
| 保存/删除目标后其他目标离线 | 这是重载行为；持久任务仍在远端，重新点击启动即可接回，临时目标需要重新启动 |
| 点击断开后任务还在运行 | 这是断线保活语义；要结束任务请点击 **终止远端任务** 或使用 `action=terminate` |
| 启动后接回的是旧任务而不是新命令 | 先使用 `terminate` 结束旧 tmux 任务，再 `start` |
| 断线期间输出没有出现在工具结果里 | 重新 `start`/`read`，插件会从最近 64 KB 日志恢复；未写入日志的更早输出可能不可见 |
| 报主机密钥不一致 | 确认目标主机可信后，在对应目标设置中点击 **重置主机密钥**，再重新启动 |
| ZIP 安装后找不到依赖 | 解压时保留 `node_modules`，或在插件目录执行 `npm install --omit=optional` |
| 提交任务报没有可用目标 | 先在「设置 → SSH 远端 CLI」中配置目标并保存 SSH 密码；显式 `target` 时确认该目标已保存密码与启动命令 |
| 任务一直排队 | 用 `ssh_cluster status` 查看各目标并发上限；全部满额时任务会等待，可提高目标 `maxConcurrency` 或取消不必要任务 |
| 任务报远端未安装 tmux | 调度任务也需要 tmux；在目标主机安装 tmux 后重试，交互式断线保活可另用「断线保活」开关 |
| DSH 重启后任务未结束 | 调度器会重新接回仍在运行的 tmux 任务；用 `ssh_cluster read/wait` 继续读取，或用 `cancel` 结束 |
