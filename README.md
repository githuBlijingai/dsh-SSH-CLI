# SSH CLI · 并行 Agent 编排 + 集群调度（DSH 里的 Orca）

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-ssh-cli"><img src="https://img.shields.io/npm/v/dsh-ssh-cli" alt="npm"></a>
  <a href="https://www.npmjs.com/package/dsh-ssh-cli"><img src="https://img.shields.io/npm/l/dsh-ssh-cli" alt="license"></a>
  <a href="https://github.com/githuBlijingai/dsh-SSH-CLI"><img src="https://img.shields.io/github/stars/githuBlijingai/dsh-SSH-CLI?style=social" alt="stars"></a>
</p>

在 DeepSeek Harness 里**并行运行和编排 Claude Code、Codex、Gemini、Cursor 等任意 CLI**。一个插件，三件事：

- **多目标 SSH 会话**：每个目标独立的主机、密码、启动命令、主机密钥指纹和会话。
- **tmux 断线保活**：DSH 重启、插件重载、断网或点击断开都只解除 SSH 连接，远端任务继续跑，再次启动即接回。
- **队列式集群调度**：把一批命令按 `least-busy` / `round-robin` / `random` 策略分配到多台机器，支持并发上限、优先级、超时、自动重试、取消与清理。

它是 [Orca](https://orca.dev/) 这类并行 Agent 编排器的 **DSH 原生替代品**——不用另装桌面应用，直接在 DeepSeek Harness 里由 DSH bot 驱动，可 SSH 到任意远端主机，且跨重启自动保活。

## 为什么它能替代 Orca 这类编排器

- **活在 DSH 里**：不是另一个独立应用。DSH bot 通过 `ssh_cli` / `ssh_cluster` 工具直接驱动，天然和你的 Agent 工作流融为一体。
- **跑在任意机器上**：每个目标是独立的 SSH 端点，而不只是本地 git worktree。远程主机、多台服务器、多账号并行。
- **真正的断线保活**：任务跑在远端 `tmux` 里，重启 DSH 或断开网络都不丢任务，重新启动即接回并恢复输出。
- **任务级调度与进程管理**：队列、策略分配、并发上限、优先级、超时、失败重试、取消、退出码，全套生命周期。
- **按目标隔离凭据与安全**：独立密码记录 + 首次信任固定（TOFU）的 SSH 主机密钥指纹。
- **一个 npm 包即装即用**：`npm install dsh-ssh-cli`，或一句提示词让 DSH 自动装好。

> 从 1.2.0 起目标默认在远端 tmux 中运行；1.3.0 增加 `ssh_cluster` 集群调度。完整交付说明、安全边界、测试记录和打包检查清单见 [交付说明书](docs/MANUAL.zh-CN.md)。

## 安装

### 推荐：一句提示词让 DSH 自动安装

插件已发布到 npm（包名 `dsh-ssh-cli`）。在任意 DSH 对话里直接说：

> 请从 npm 安装并启用 `dsh-ssh-cli` 插件。

DSH 会用插件管理器自动下载、安装并启用，无需手动操作。

### 命令行 npm 安装

```powershell
npm install dsh-ssh-cli
```

npm 页面：<https://www.npmjs.com/package/dsh-ssh-cli>

### 通过 DSH Discover 索引安装

在 DSH 的 **Plugins → 实验性插件** 中开启 **Custom plugin indexes**，再到 **Discover → Add index source** 添加：

```text
https://raw.githubusercontent.com/githuBlijingai/dsh-SSH-CLI/main/index.json
```

索引当前使用 npm 源安装（`dsh-ssh-cli@1.3.0`）。

### 使用发布 ZIP

解压发布包后，在 DSH 的 **Plugins** 中添加解压出的插件目录即可。交付 ZIP 已包含 `node_modules`（`ssh2`）；如果移动目录后依赖缺失，在插件目录执行 `npm install --omit=optional`。

### 从 GitHub 源码安装（开发/手动）

```powershell
git clone https://github.com/githuBlijingai/dsh-SSH-CLI.git
cd dsh-SSH-CLI
npm install --omit=optional
```

然后在 DSH Desktop 中打开 **Plugins**，添加本地插件并指向该目录。源码仓库不提交 `node_modules`，首次安装需要执行上面的依赖安装命令。

当前安装要求：

- DSH `^0.4.0-rc.1`。
- 远端 Linux/Unix 主机需要安装 `tmux` 才能使用断线保活和集群调度（例如 `apt install tmux` 或 `dnf install tmux`）。没有 tmux 时可关闭「断线保活」使用旧的临时会话模式，但调度任务仍需要 tmux。

## 配置多个目标

1. 打开 **设置 → SSH 远端 CLI**。
2. 点击 **添加目标**，填写：
   - **目标标识**：供 DSH bot 使用的短 ID，例如 `codex`、`claude`、`review`。只能使用小写字母、数字和连字符，以字母开头，最长 32 个字符。
   - SSH 主机、端口（默认 22）、用户名（默认 `root`）。
   - SSH 密码和启动命令。
   - **断线保活（使用远端 tmux）**：默认勾选；关闭后使用旧的临时 PTY 会话。
   - **并发任务上限**：该目标同时最多运行的调度任务数（默认 1，范围 1–16）。
3. 点击 **保存并启动**。保存后出现该目标的连接状态；在目标列表中切换即可查看和操作各自的输出。
4. 重复以上步骤可添加更多目标，最多 24 个。

目标标识保存后锁定；如需更换标识，请添加新目标并删除旧目标。保存或删除目标会重载插件：

- 对开启了断线保活的目标，重载只会断开 DSH 的连接，远端 tmux 任务继续运行；再次启动即可接回。
- 对关闭了断线保活的目标，连接断开后远端临时会话会结束。
- 删除目标会尝试同时终止它的远端 tmux 任务；如果主机不可达，远端任务可能残留，需要恢复网络后手工处理。

首次连接某个目标成功后会固定该服务器的主机密钥指纹。之后指纹变化会阻止连接，确认主机可信后可在该目标的配置里点击 **重置主机密钥**。

## 断线保活与重新接回

开启断线保活时：

- 启动命令在远端 tmux 会话 `dsh-ssh-cli-<target-id>` 中运行。
- 输出同时追加到远端日志 `~/.dsh-ssh-cli/<target-id>.log`。
- DSH 对话中断、关闭页面但 Host 仍在运行时，SSH 连接通常保持；SSH 连接真正断开或 DSH 重启时，tmux 任务继续运行。
- 再次执行 `start` 或 `ssh_cli send` 时，插件重新建立 SSH 连接并附着到已有 tmux 会话，不会重新执行启动命令；同时读取最近最多 64 KB 日志作为恢复输出。
- 点击 **断开** / `action=stop` 只解除 DSH 的 SSH 连接，远端任务保留。
- 点击 **终止远端任务** / `action=terminate` 会结束 tmux 会话和其中的远端 CLI。

注意：

- 这里不会续用旧 SSH 连接；实际行为是新建 SSH 连接后重新附着到原 tmux 会话。
- 目标标识相同的 tmux 会话名是固定的；同一远端用户下如果有多个 DSH 实例使用相同目标标识，它们会附着到同一个远端任务。
- 修改启动命令或关闭断线保活选项不会自动终止已经在运行的 tmux 任务；要按新命令启动，请先点击 **终止远端任务**。
- 远端机器重启或 tmux 服务/Session 被删除后，任务会丢失。

## 在对话中编排

设置页通过 DSH 的 Remote RPC 与 Host 通信，因此在 Desktop 和 Web 两种界面下都能使用。DSH bot 可以通过 `ssh_cli` 操作所有目标：

```json
{ "action": "status" }
{ "action": "send", "target": "codex", "text": "审查当前项目的支付模块" }
{ "action": "read", "target": "codex" }
{ "action": "stop", "target": "codex" }
{ "action": "start", "target": "codex" }
{ "action": "terminate", "target": "codex" }
```

工具动作：

- `status`：不传 `target` 时列出所有目标、连接状态及是否启用断线保活；传 `target` 时查看单个目标的详细状态。
- `start`：建立 SSH 连接；持久目标会附着到已有 tmux 会话，若不存在则在 tmux 中启动新任务。临时目标直接重新启动。
- `send`：向指定 CLI 输入文本；该目标未连接时会自动启动或接回。`enter` 默认 `true`，`wait_ms` 默认 `8000`，`idle_ms` 默认 `800`。
- `read`：等待并读取该目标自上次工具读取以来的新输出。
- `interrupt`：向该目标发送 `Ctrl+C`，不会终止 tmux 会话。
- `stop`：解除 SSH 连接（detach）。断线保活目标仍在远端运行；临时目标会随连接结束。
- `terminate`：终止该目标的远端 tmux 任务并解除连接；如果目标已关闭断线保活，也会尽力清理该标识残留的 tmux 会话。

只有一个目标时 `target` 可以省略；配置多个目标后，`start / send / read / interrupt / stop / terminate` 必须指定 `target`。每个目标的输出游标、连接、主机密钥、密码和 tmux 会话互相独立。

编排示例：

> 让 `codex` 目标深入审查当前项目，同时让 `claude` 目标独立给出方案。任务发出后如果 DSH 重启，你重新启动后会接回原任务继续读取结果，不要重新开始。

DSH bot 可以先对多个目标并行 `send`，再分别 `read`。如果对话轮次中断，重新进入对话后说“接上 `codex` 目标之前的任务”即可；同一个 DSH 会话恢复时聊天上下文也保留。

## 集群调度（ssh_cluster）

### 概念

- **目标即工作节点（worker）**。每个目标有一个并发上限 `maxConcurrency`（默认 1），表示它最多同时运行多少个调度任务。
- **任务（job）**：一条单行 shell 命令。每个任务、每次尝试都在独立远端 tmux 会话 `dsh-ssh-cli-job-<job-id>-<attempt>` 中运行，输出写到 `~/.dsh-ssh-cli/jobs/<job-id>-<attempt>.log`，退出码写到同目录的 `.exit` 文件。
- **调度策略**：`least-busy`（默认，最少负载）、`round-robin`（轮询）、`random`（随机）；也可用 `target` 把任务钉在某个目标上。任务支持 `priority`（0–9，越大越先）、`timeout_sec`（超时秒数）、`retries`（失败后自动重试次数）。
- **状态**：`queued` → `starting` → `running` → `succeeded` / `failed` / `timed_out` / `canceled`。

### 工具用法

```json
{ "action": "submit", "command": "make test", "policy": "least-busy", "priority": 1, "timeout_sec": 60, "retries": 1 }
{ "action": "read", "job": "job-…", "wait_ms": 8000, "idle_ms": 800 }
{ "action": "wait", "job": "job-…", "wait_ms": 30000 }
{ "action": "list", "state": "failed" }
{ "action": "cancel", "job": "job-…" }
{ "action": "retry", "job": "job-…" }
{ "action": "cleanup" }
{ "action": "status" }
```

- `submit`：提交命令。`command` 留空则使用所选目标（或策略选中的目标）的启动命令；`target` 留空则由策略分配。提交后立即返回任务 ID，不阻塞。
- `read`：增量读取该任务自上次工具读取以来的新输出；有独立读游标，多个读者互不抢占。
- `wait`：阻塞到任务结束或 `wait_ms` 超时，随后返回新输出和终态。
- `snapshot`：返回最新输出尾部与尝试历史，但不消耗游标（供设置页展示）。
- `cancel` / `retry` / `cleanup`：取消运行中的任务、重新排队已结束的任务、清理已结束记录。
- `status`：查看各目标容量、当前运行/排队数和策略。

### 进程管理与断线恢复

- 任务状态持久化在本机 `~/.dsh-ssh-cli/jobs.json`。DSH 重启后会自动重新接回仍在远端运行的任务；若任务在 DSH 停机期间已经结束，则从 `.exit` 和日志恢复退出码与输出。
- SSH 连接中断不会判定任务失败：调度器会指数退避地重新接回同一个 tmux 会话。
- `timeout_sec` 到期会终止该次尝试；`cancel` 会终止远端 tmux 会话；`retries` 用于失败后自动重试，新尝试使用新的会话与日志。

## 安全与限制

- **密码不进配置、不回显。** 每个目标的密码保存在 DSH 凭据库的 `ssh-cli/<target>-password` 记录中，工具结果和页面只显示是否已保存。DSH 的本地凭据文件由当前操作系统用户保护，不是系统钥匙串；同一用户运行的 Agent 工具进程不是隔离边界。
- **每个目标独立固定主机密钥（TOFU）。** 首次连接接受并保存该服务器主机密钥的 SHA-256 指纹；后续不一致时拒绝连接。
- **所有可访问工具的 DSH bot 都能驱动这些目标。** 远端权限等于对应 SSH 用户的权限；请在受信任的 DSH 环境中使用。
- **断线保活依赖 tmux。** 插件不安装 tmux，也不会在远端创建 systemd 服务；远端重启后不会自动重建任务。
- **调度任务同样依赖 tmux。** 每个任务需要独立的 tmux 会话；目标即使关闭了「断线保活」，只要运行调度任务就需要 tmux。任务状态文件 `~/.dsh-ssh-cli/jobs.json` 位于本机，同一操作系统用户下的多个 DSH profile 会共享它。
- **任务命令必须单行、最多 4096 字符。** 调度任务是非交互 shell 命令，不适合需要持续交互的 CLI；交互式 CLI 请使用 `ssh_cli` 的目标会话。
- **远端日志不自动轮转。** 当前在每次新建 tmux 会话时清空 `~/.dsh-ssh-cli/<target-id>.log`，会话长时间运行期间文件会持续增长，需要自行管理磁盘空间。
- **不等于完整终端模拟器。** 插件用 PTY + tmux 承载交互，输出会移除 ANSI 控制序列，不重放完整全屏 TUI 历史；tmux 历史回放打印的是当前可见屏幕/日志内容，适合行式 CLI 和提示符式 Agent CLI。
- **仅支持密码认证**（含 keyboard-interactive 形式的密码提示）。不支持私钥、跳板机或 SSH Agent。
- **旧版单目标配置兼容。** 升级后，原有的主机、启动命令和密码会以 `default` 目标出现；没有显式 `persistent` 字段的旧目标会默认启用 tmux 断线保活。

## 开发验证

`test/integration.test.mjs` 使用本地模拟 SSH 服务器和模拟 tmux 持久会话，覆盖：

- 两个临时目标使用不同密码、不同服务器主机密钥并同时连接；
- 并行发送时各自的会话和输出不串线；
- 一个目标认证失败或主机密钥变化时，另一个目标保持正常；
- 持久目标在 detach 后继续运行、重新 attach 时恢复中断期间输出、输入可继续；
- `terminate` 终止任务后，下次启动得到全新的 tmux 会话；
- 远端缺少 tmux 时给出明确错误；
- 目标的保存、删除、凭据隔离和旧版单目标迁移；
- 集群调度：策略分配、并发上限、排队与优先级、增量输出读取、退出码、自动重试、超时与取消；
- 任务在 DSH 重启后的重新接回，以及 DSH 停机期间任务完成后的输出与退出码恢复。

```powershell
cd dsh-ssh-cli
node test/integration.test.mjs
```

测试使用临时端口和内存凭据，不连接真实主机。当前自动化测试的 tmux 行为由测试服务器模拟，真实 Linux tmux 环境需在目标主机上实际验证。

## 许可证

本项目采用 [Apache License 2.0](LICENSE) 许可证。第三方依赖保留各自许可证，详见 `package-lock.json` 与依赖目录中的许可证文件。
