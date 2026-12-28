# SSH 远端 CLI（多目标）交付说明书

## 1. 交付信息

| 项目 | 内容 |
|---|---|
| 插件名称 | SSH 远端 CLI / SSH CLI |
| npm 包名 | `@local/dsh-ssh-cli` |
| 版本 | `1.1.0` |
| 开源许可证 | Apache License 2.0（`LICENSE` / `NOTICE`） |
| 适用 DSH | `^0.4.0-rc.1` |
| 运行依赖 | `ssh2@^2.0.0`（随包附带 `node_modules`） |
| 源码位置 | `D:\skill_creater\dsh-ssh-cli` |
| 安装包 | `D:\skill_creater\dsh-ssh-cli.zip` |
| 设置入口 | **设置 → SSH 远端 CLI** |
| Agent 工具 | `ssh_cli` |

本版本在原有单目标插件基础上升级为多目标编排版本。每个目标独立保存 SSH 主机、端口、用户名、启动命令、密码记录、主机密钥指纹和远端会话。

## 2. 交付物清单

| 文件/目录 | 用途 |
|---|---|
| `package.json` | 插件清单、DSH bundle/client 声明、依赖与版本 |
| `cordis.patch.yml` | 向 DSH profile 插入插件行，初始 `targets: []` |
| `index.js` | Host 插件入口，注册 `ssh_cli` 工具与设置页 RPC 服务 |
| `lib/config.js` | 多目标配置结构、目标 ID 校验、旧版单目标归一化 |
| `lib/service.js` | 多会话管理器 `RemoteCliService`、单目标会话 `TargetSession` |
| `lib/tools.js` | DSH bot 使用的 `ssh_cli` 工具定义 |
| `lib/remote.js` | 设置页到 Host 的 DSH RPC 桥接 |
| `lib/output.js` | 有界输出缓存、ANSI 清理、独立读游标 |
| `client/client.js` | 设置页 React UI（目标列表、表单、会话面板） |
| `locale/*.json` | 插件管理器展示的英文/中文元数据 |
| `icon.svg` | 插件图标 |
| `README.md` | 面向使用者的说明 |
| `docs/MANUAL.zh-CN.md` | 本交付说明书 |
| `LICENSE` / `NOTICE` | Apache License 2.0 许可证与项目声明 |
| `test/` | 本地模拟 SSH 服务器与自动化测试 |
| `node_modules/` | 锁定安装的 `ssh2` 及其依赖（发布 ZIP 内含；GitHub 源码仓库不提交） |

## 3. 功能概述

### 3.1 设置页

- 目标列表：显示全部目标及状态（未配置、未连接、连接中、已连接、连接错误），点击切换。
- 添加目标：填写目标标识、SSH 主机、端口、用户名、SSH 密码、启动命令。
- 保存：保存目标配置与密码；保存会重载插件并断开当前所有远端会话。
- 保存并启动：保存后立即建立该目标会话并执行启动命令。
- 删除目标：删除配置、该目标的密码记录、主机密钥记录并断开会话。
- 单目标会话面板：输出查看、输入发送、追加回车开关、`Ctrl+C`、启动/断开、重置主机密钥。
- 未保存修改提示；有未保存修改时禁止直接启动，避免使用旧配置造成误操作。
- 每个目标有独立的成功/失败反馈，不会因为滚动到页面下方而看不到当前会话的错误。

### 3.2 DSH bot 编排

DSH bot 通过一个 `ssh_cli` 工具管理全部目标：

| 参数 | 必填 | 说明 |
|---|---|---|
| `action` | 是 | `status / start / send / read / interrupt / stop` |
| `target` | 多目标时必填 | 目标标识；只有一个目标时可省略；`status` 不传时列出所有目标 |
| `text` | `send` 时使用 | 原样发送给远端 CLI 的文本，上限 65536 字符 |
| `enter` | 否 | 默认 `true`，在文本后追加回车；`false` 可只输入不提交 |
| `wait_ms` | 否 | 等待输出的最长时间，默认 `8000`，范围 0–30000 毫秒 |
| `idle_ms` | 否 | 输出静默多久后返回，默认 `800`，范围 150–5000 毫秒 |

工具行为：

- `status`：不传 `target` 返回所有目标摘要；传 `target` 返回该目标详细状态、当前输出尾部和未读取输出。
- `start`：建立 SSH 会话并执行启动命令；已连接时幂等返回。
- `send`：未连接时自动启动；写入文本并按 `wait_ms/idle_ms` 等待响应。
- `read`：等待该目标的新输出；每个目标有独立的工具读游标，多个目标的输出不会串线。
- `interrupt`：向该目标发送 `Ctrl+C`。
- `stop`：仅关闭该目标，其他目标继续运行。

示例编排：

```text
请分别连接 codex 和 claude 两个目标：
1. 让 codex 审查当前项目并列出问题；
2. 让 claude 独立给出修复方案；
3. 读取两边结果后比较，不要修改文件，等我确认。
```

Bot 可以并行对不同目标执行 `send`，再分别 `read`；同一目标内的操作由会话队列串行化。

## 4. 安装与升级

### 4.1 当前机器

插件已安装并在当前 DSH profile 中启用。进入 **设置 → SSH 远端 CLI** 即可配置目标。

### 4.2 全新安装

#### 源码安装（GitHub）

```powershell
git clone https://github.com/githuBlijingai/dsh-SSH-CLI.git
cd dsh-SSH-CLI
npm install --omit=optional
```

然后在 DSH 的 **Plugins** 中添加该目录。GitHub 仓库不提交 `node_modules`。

#### ZIP 安装

1. 解压 `dsh-ssh-cli.zip`，得到 `dsh-ssh-cli` 目录。
2. 打开 DSH 的 **Plugins**，选择添加本地插件并指向解压后的目录。
3. 在 **设置 → SSH 远端 CLI** 中添加目标。

### 4.3 从 1.0.0 升级

- 新版本继续支持旧版单目标字段：若旧配置存在主机/启动命令，它会以 `default` 目标出现。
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

## 7. 已知限制与行为

- 仅支持密码认证；不支持私钥、SSH Agent、跳板机。
- 最多 24 个目标。
- 一个目标同一时间只有一个会话。
- 保存或删除任一目标会重载插件，所有正在运行的远端会话都会断开；远端 CLI 进程通常随 PTY 挂断而结束。此插件不提供断线后台保活。
- 输出清理 ANSI 序列，但不是完整终端模拟器；全屏 TUI 可能需要使用其非交互模式，或发送方向键/回车控制序列。
- 会话断开、DSH 重启、插件重载、保存配置都会结束当前 SSH 会话。

## 8. 验证记录

### 8.1 自动化测试

执行：

```powershell
cd D:\skill_creater\dsh-ssh-cli
node test/integration.test.mjs
```

本地测试结果：**5 项通过**。

覆盖内容：

1. ANSI 清理、独立输出读游标。
2. 目标 ID/字段校验、旧版配置归一化。
3. 设置页 RPC 方法元数据与 DSH SRC 模式导出。
4. 旧版单目标凭据读取与保存迁移。
5. 两个目标的独立密码、主机密钥、会话、输出、并行操作、认证失败隔离、主机密钥变化、删除清理。

### 8.2 DSH Desktop 实机流程

已在真实 DSH Desktop 设置页完成：

- 添加 `codex` 与 `claude` 两个目标；
- 分别保存并启动，两个目标独立连接；
- 通过 Agent 工具并行调用 `ssh_cli send target=codex` 与 `target=claude`，双方输出互不串线；
- 删除一个目标后另一个目标仍保留，再删除剩余目标；
- 测试目标、密码记录和主机密钥记录已清理，插件当前处于未配置、无目标状态。

说明：实机验证使用本地模拟 SSH 服务器；未连接真实外部主机。

## 9. 打包与发布检查清单

1. 确认 `package.json` 版本与 `package-lock.json` 一致（当前 `1.1.0`）。
2. 运行上面的自动化测试与 `node --check` 语法检查。
3. 确认 `cordis.patch.yml` 初始配置为 `targets: []`。
4. 确认 `package.json` 的 `files` 包含运行文件、locale、client、文档和图标。
5. 确认 zip 内包含 `node_modules/ssh2`、`docs/MANUAL.zh-CN.md`、`test/`、`client/`、`lib/`。
6. 重新生成 `D:\skill_creater\dsh-ssh-cli.zip`。
7. 交付前不要把测试主机的密码、主机密钥或测试目标写入正式 profile。

## 10. 故障排查

| 现象 | 处理 |
|---|---|
| 设置页看不到插件 | 在 Plugins 中确认 `@local/dsh-ssh-cli` 已启用，刷新页面后重试 |
| 添加目标报目标 ID 错误 | ID 只能是小写字母开头的小写字母、数字、连字符 |
| 多目标下工具说未指定 target | `start/send/read/interrupt/stop` 传入 `target`，先用 `status` 查看可用目标 |
| 启动报 SSH 认证失败 | 重新填写该目标密码；确认服务器允许密码登录 |
| 保存/删除目标后其他目标离线 | 这是当前版本的重载行为，重新启动需要继续使用的目标 |
| 报主机密钥不一致 | 确认目标主机可信后，在对应目标设置中点击 **重置主机密钥**，再重新启动 |
| ZIP 安装后找不到依赖 | 解压时保留 `node_modules`，或在插件目录执行 `npm install --omit=optional` |
