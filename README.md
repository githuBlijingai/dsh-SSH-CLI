# SSH 远端 CLI（多目标）

在 DeepSeek Harness 里通过 SSH 编排多个远端第三方 CLI。每个目标都有独立的 SSH 主机、密码、启动命令、主机密钥指纹和持久会话；设置页可以手动操作，DSH bot 可以在对话中通过 `ssh_cli` 的 `target` 参数并行驱动它们。

完整交付说明、安全边界、测试记录和打包检查清单见 [交付说明书](docs/MANUAL.zh-CN.md)。

## 安装

### 从 GitHub 源码安装

```powershell
git clone https://github.com/githuBlijingai/dsh-SSH-CLI.git
cd dsh-SSH-CLI
npm install --omit=optional
```

然后在 DSH Desktop 中打开 **Plugins**，添加本地插件并指向该目录。源码仓库不提交 `node_modules`，首次安装需要执行上面的依赖安装命令。

### 使用发布 ZIP

解压发布包后，在 DSH 的 **Plugins** 中添加解压出的插件目录即可。交付 ZIP 已包含 `node_modules`（`ssh2`）；如果移动目录后依赖缺失，在插件目录执行 `npm install --omit=optional`。

当前安装要求：DSH `^0.4.0-rc.1`。

## 配置多个目标

1. 打开 **设置 → SSH 远端 CLI**。
2. 点击 **添加目标**，填写：
   - **目标标识**：供 DSH bot 使用的短 ID，例如 `codex`、`claude`、`review`。只能使用小写字母、数字和连字符，以字母开头，最长 32 个字符。
   - SSH 主机、端口（默认 22）、用户名（默认 `root`）。
   - SSH 密码和启动命令。
3. 点击 **保存并启动**。保存后会看到该目标出现连接状态；在目标列表中切换即可查看和操作各自的输出。
4. 重复以上步骤可添加更多目标，最多 24 个。

目标标识保存后锁定；如需更换标识，请添加新目标并删除旧目标。保存或删除任一目标都会重载插件，因此其余正在运行的远端会话会被断开，需要重新启动。建议先把目标配置齐全，再开始编排。

首次连接某个目标成功后会固定该服务器的主机密钥指纹。之后指纹变化会阻止连接，确认主机可信后可在该目标的配置里点击 **重置主机密钥**。

## 在对话中编排

设置页通过 DSH 的 Remote RPC 与 Host 通信，因此在 Desktop 和 Web 两种界面下都能使用。DSH bot 可以通过 `ssh_cli` 操作所有目标：

```json
{ "action": "status" }
{ "action": "send", "target": "codex", "text": "审查当前项目的支付模块" }
{ "action": "read", "target": "codex" }
{ "action": "send", "target": "claude", "text": "给出同一模块的修复方案" }
{ "action": "status", "target": "claude" }
```

工具动作：

- `status`：不传 `target` 时列出所有目标及状态；传 `target` 时查看单个目标的详细状态。
- `start`：建立 SSH 会话，在远端 PTY 中执行该目标的启动命令。
- `send`：向指定 CLI 输入文本；该目标未连接时会自动启动。`enter` 默认 `true`，`wait_ms` 默认 `8000`，`idle_ms` 默认 `800`。
- `read`：等待并读取该目标自上次工具读取以来的新输出。
- `interrupt`：向该目标发送 `Ctrl+C`。
- `stop`：关闭该目标的 SSH 会话，不影响其他目标。

只有一个目标时 `target` 可以省略；配置多个目标后，`start / send / read / interrupt / stop` 必须指定 `target`。每个目标的输出游标、连接、主机密钥和密码互相独立。

一个编排示例：

> 分别连接 `codex` 和 `claude`，让 codex 审查当前项目，让 claude 独立给出修复方案；把两边结果整理后互相比较，再让我决定采用哪一边。

DSH bot 可以先对两个目标并行 `send`，再分别 `read`，在对话中汇总并继续追问。设置页显示的是同一组远端会话。

## 安全与限制

- **密码不进配置、不回显。** 每个目标的密码保存在 DSH 凭据库的 `ssh-cli/<target>-password` 记录中，工具结果和页面只显示是否已保存。DSH 的本地凭据文件由当前操作系统用户保护，不是系统钥匙串；同一用户运行的 Agent 工具进程不是隔离边界。
- **每个目标独立固定主机密钥（TOFU）。** 首次连接接受并保存该服务器主机密钥的 SHA-256 指纹；后续不一致时拒绝连接。即使两个目标连接同一台服务器，也各自保留指纹和密码记录。
- **所有可访问工具的 DSH bot 都能驱动这些目标。** 远端权限等于对应 SSH 用户的权限；请在受信任的 DSH 环境中使用。
- **保存/删除配置会重载插件并断开所有会话。** 远端 CLI 进程通常会随 PTY 挂断而结束，此插件不提供断线后台保活。
- **不等于完整终端模拟器。** 插件用 PTY 承载交互，但输出会移除 ANSI 控制序列，不重放全屏 TUI。适合行式 CLI、提示符式 Agent CLI 和可脚本化命令；全屏菜单可尝试发送方向键/回车对应的按键序列，或改用 CLI 的非交互模式。
- **仅支持密码认证**（含 keyboard-interactive 形式的密码提示）。不支持私钥、跳板机或 SSH Agent。
- **旧版单目标配置兼容。** 升级后，原有的主机、启动命令和密码会以 `default` 目标出现；再次保存该目标时迁移为多目标配置。

## 开发验证

`test/integration.test.mjs` 使用本地模拟 SSH 服务器，覆盖：

- 两个目标使用不同密码、不同服务器主机密钥并同时连接；
- 并行发送时各自的会话和输出不串线；
- 一个目标认证失败或主机密钥变化时，另一个目标保持正常；
- 目标的保存、删除、凭据隔离和旧版单目标迁移。

```powershell
cd dsh-ssh-cli
node test/integration.test.mjs
```

测试使用临时端口和内存凭据，不连接真实主机。

## 许可证

本项目采用 [Apache License 2.0](LICENSE) 许可证。第三方依赖保留各自许可证，详见 `package-lock.json` 与依赖目录中的许可证文件。
