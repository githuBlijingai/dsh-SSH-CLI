import { createHash } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import ssh2 from 'ssh2';
import { normalizeConfig, prepareTarget, targetLimit, validatePassword } from './config.js';
import { OutputBuffer } from './output.js';
import { NO_TMUX_MARKER, buildTmuxAttachCommand, buildTmuxTerminateCommand } from './tmux.js';

const { Client } = ssh2;

export const PASSWORD_KEY = 'ssh-cli/password';
export const HOST_KEY_KEY = 'ssh-cli/host-key';
export function passwordRecordKey(targetId) {
  return `ssh-cli/${targetId}-password`;
}
export function hostKeyRecordKey(targetId) {
  return `ssh-cli/${targetId}-host-key`;
}

const MIN_IDLE_MS = 150;
const MAX_WAIT_MS = 30000;

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const error = new Error('操作已取消');
      error.name = 'AbortError';
      reject(error);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const error = new Error('操作已取消');
      error.name = 'AbortError';
      reject(error);
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

export function friendlySshError(error) {
  const message = error && typeof error === 'object' && typeof error.message === 'string'
    ? error.message
    : String(error ?? '');
  const code = error && typeof error === 'object' ? error.code : undefined;
  const level = error && typeof error === 'object' ? error.level : undefined;
  if (level === 'client-authentication' || /authentication methods failed|authentication failed/i.test(message)) {
    return 'SSH 认证失败：请检查用户名和密码，并确认服务器允许密码登录。';
  }
  if (code === 'ECONNREFUSED') return 'SSH 连接被拒绝：请检查主机 IP 和端口，以及远端 sshd 是否正在运行。';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return '无法解析 SSH 主机名，请检查 IP 地址或域名。';
  if (code === 'ETIMEDOUT' || /timed out/i.test(message)) return 'SSH 连接超时：请检查网络、防火墙和端口。';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return '无法到达 SSH 主机：请检查网络连接。';
  if (/keepalive timeout/i.test(message)) return 'SSH 连接已因心跳超时而断开。';
  if (/host verification failed|host key/i.test(message)) {
    return 'SSH 主机密钥校验失败。若这是首次配置的主机，请先在「设置 → SSH 远端 CLI」中重置主机密钥。';
  }
  return message === '' ? 'SSH 操作失败。' : message;
}

function fingerprintOf(key) {
  const buffer = Buffer.isBuffer(key) ? key : Buffer.from(key);
  return `SHA256:${createHash('sha256').update(buffer).digest('base64').replace(/=+$/, '')}`;
}

function waitOptions(input, defaultWaitMs, defaultIdleMs) {
  const requestedWait = Number(input?.waitMs);
  const requestedIdle = Number(input?.idleMs);
  return {
    maxWaitMs: Number.isFinite(requestedWait)
      ? Math.max(0, Math.min(MAX_WAIT_MS, Math.round(requestedWait)))
      : defaultWaitMs,
    idleMs: Number.isFinite(requestedIdle)
      ? Math.max(MIN_IDLE_MS, Math.min(5000, Math.round(requestedIdle)))
      : defaultIdleMs,
  };
}

function validHostKeyPayload(record) {
  const payload = record?.payload;
  if (typeof payload?.host === 'string'
    && Number.isInteger(payload.port)
    && typeof payload.fingerprint === 'string'
    && payload.fingerprint !== '') {
    return payload;
  }
  return null;
}

async function readPassword(ctx, targetId) {
  const keys = targetId === 'default'
    ? [passwordRecordKey(targetId), PASSWORD_KEY]
    : [passwordRecordKey(targetId)];
  for (const key of keys) {
    const record = await ctx.credentials.readRecord(key);
    if (typeof record?.payload?.password === 'string' && record.payload.password !== '') {
      return record.payload.password;
    }
  }
  return '';
}

async function readHostKey(ctx, targetId) {
  const keys = targetId === 'default'
    ? [hostKeyRecordKey(targetId), HOST_KEY_KEY]
    : [hostKeyRecordKey(targetId)];
  for (const key of keys) {
    const payload = validHostKeyPayload(await ctx.credentials.readRecord(key));
    if (payload) return payload;
  }
  return null;
}

/** One password-authenticated, persistent SSH shell running the configured vendor CLI. */
export class TargetSession {
  constructor(ctx, target) {
    this.ctx = ctx;
    this.id = target.id;
    this.config = target;
    this.state = this.config.host && this.config.launchCommand ? 'disconnected' : 'unconfigured';
    this.connection = null;
    this.lastError = null;
    this.fingerprint = null;
    this.output = new OutputBuffer();
    this.toolCursor = 0;
    this.queue = Promise.resolve();
    this.disposed = false;
  }

  _run(task) {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => {});
    return next;
  }

  async _password() {
    return readPassword(this.ctx, this.id);
  }

  async _hostKeyRecord() {
    return readHostKey(this.ctx, this.id);
  }

  async _pinnedFingerprint(host, port) {
    const record = await this._hostKeyRecord();
    return record && record.host === host && record.port === port ? record.fingerprint : '';
  }

  async _rememberHostKey(host, port, fingerprint) {
    await this.ctx.credentials.modifyRecord(hostKeyRecordKey(this.id), async current => {
      const existing = current?.payload;
      if (existing && existing.host === host && existing.port === port
        && typeof existing.fingerprint === 'string' && existing.fingerprint !== fingerprint) {
        throw new Error('主机密钥与已保存的指纹不一致，拒绝覆盖。');
      }
      return { kind: 'grant', payload: { host, port, fingerprint } };
    });
    this.fingerprint = fingerprint;
  }

  async status() {
    const password = await this._password();
    const hostKey = await this._hostKeyRecord();
    const hasHostKey = Boolean(hostKey && hostKey.host === this.config.host && hostKey.port === this.config.port);
    const configured = Boolean(
      this.config.host
      && this.config.username
      && this.config.launchCommand
      && password !== '',
    );
    return {
      id: this.id,
      configured,
      state: this.state,
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      launchCommand: this.config.launchCommand,
      persistent: this.config.persistent !== false,
      hasPassword: password !== '',
      hostKeyPinned: hasHostKey,
      fingerprint: hasHostKey ? hostKey.fingerprint : null,
      lastError: this.lastError,
      output: this.output.latest(6000),
    };
  }

  async forgetHostKey() {
    if (this.disposed) throw new Error('插件已卸载。');
    await this.ctx.credentials.deleteRecord(hostKeyRecordKey(this.id));
    if (this.id === 'default') await this.ctx.credentials.deleteRecord(HOST_KEY_KEY);
    this.fingerprint = null;
    if (this.state === 'error') {
      this.state = 'disconnected';
      this.lastError = null;
    }
    return { forgotten: true };
  }

  _dropConnection() {
    const handle = this.connection;
    this.connection = null;
    this.fingerprint = null;
    this.lastError = null;
    if (this.state !== 'unconfigured') this.state = 'disconnected';
    if (!handle) return;
    try {
      handle.stream?.end();
    } catch {}
    try {
      handle.conn.end();
    } catch {}
    const timer = setTimeout(() => {
      try {
        handle.conn.destroy();
      } catch {}
    }, 300);
    timer.unref?.();
  }

  _failConnection(handle, message) {
    if (this.connection !== handle) return;
    this.connection = null;
    this.state = 'error';
    this.lastError = message;
    try {
      handle.stream?.end();
    } catch {}
    try {
      handle.conn.end();
    } catch {}
    const timer = setTimeout(() => {
      try {
        handle.conn.destroy();
      } catch {}
    }, 300);
    timer.unref?.();
  }

  _onData(handle, chunk, decoder) {
    if (this.connection !== handle) return;
    const text = decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    if (text !== '') {
      this.output.append(text);
      if (handle.persistent && this.output.latest(1024).includes(NO_TMUX_MARKER)) {
        this._failConnection(handle, '远端未安装 tmux，无法启用断线保活。请在目标主机安装 tmux，或在该目标配置中关闭「断线保活」后重试。');
      }
    }
  }

  _onStreamClosed(handle) {
    if (this.connection !== handle) return;
    for (const decoder of [handle.stdoutDecoder, handle.stderrDecoder]) {
      try {
        const tail = decoder?.end?.();
        if (tail) this.output.append(tail);
      } catch {}
    }
    this.connection = null;
    if (this.state !== 'unconfigured') this.state = 'disconnected';
    this.lastError = this.lastError || '远端 CLI 已退出，SSH 会话已关闭。';
    try {
      handle.conn.end();
    } catch {}
    const timer = setTimeout(() => {
      try {
        handle.conn.destroy();
      } catch {}
    }, 300);
    timer.unref?.();
  }

  _onStreamError(handle, error) {
    if (this.connection !== handle) return;
    this._failConnection(handle, friendlySshError(error));
  }

  async _waitForActivity({ startTotal, maxWaitMs, idleMs, signal }) {
    if (maxWaitMs <= 0) return 'elapsed';
    const started = Date.now();
    let lastChange = started;
    let lastTotal = this.output.total;
    while (true) {
      if (this.disposed) throw new Error('插件已卸载。');
      if (signal?.aborted) {
        const error = new Error('操作已取消');
        error.name = 'AbortError';
        throw error;
      }
      const now = Date.now();
      const total = this.output.total;
      if (total !== lastTotal) {
        lastTotal = total;
        lastChange = now;
      }
      if (this.connection === null) return this.state === 'error' ? 'error' : 'disconnected';
      if (total > startTotal && now - lastChange >= idleMs) return 'idle';
      if (now - started >= maxWaitMs) return total > startTotal ? 'max-wait' : 'no-output';
      await delay(Math.min(50, Math.max(1, maxWaitMs - (now - started))), signal);
    }
  }

  async _startInternal() {
    if (this.disposed) throw new Error('插件已卸载。');
    if (this.state === 'connected' && this.connection?.stream) return;
    if (this.connection) this._dropConnection();

    const config = this.config;
    if (!config.host || !config.launchCommand || !config.username) {
      this.lastError = '尚未配置 SSH 远端 CLI。请在「设置 → SSH 远端 CLI」中填写主机、密码和启动命令。';
      throw new Error(this.lastError);
    }
    const password = await this._password();
    if (password === '') {
      this.lastError = '尚未保存 SSH 密码。请在「设置 → SSH 远端 CLI」中填写密码并保存。';
      this.state = 'unconfigured';
      throw new Error(this.lastError);
    }

    const pinned = await this._pinnedFingerprint(config.host, config.port);
    const conn = new Client();
    const handle = {
      conn,
      stream: null,
      stdoutDecoder: new StringDecoder('utf8'),
      stderrDecoder: new StringDecoder('utf8'),
      hostKeyMismatch: false,
      persistent: config.persistent === true,
    };
    let observedFingerprint = '';
    let settled = false;
    this.state = 'connecting';
    this.lastError = null;
    this.connection = handle;

    await new Promise((resolve, reject) => {
      const fail = (error, message) => {
        if (settled) return;
        settled = true;
        const text = message || friendlySshError(error);
        this._failConnection(handle, text);
        const wrapped = new Error(text);
        wrapped.cause = error;
        reject(wrapped);
      };

      conn.on('keyboard-interactive', (_name, _instructions, _language, prompts, finish) => {
        finish(prompts.map(() => password));
      });

      conn.on('ready', () => {
        if (this.connection !== handle) return;
        const handleChannel = (error, stream) => {
          if (error) {
            fail(error);
            return;
          }
          if (this.connection !== handle) {
            try {
              stream.end();
            } catch {}
            return;
          }
          handle.stream = stream;
          this.fingerprint = observedFingerprint;
          stream.on('data', chunk => this._onData(handle, chunk, handle.stdoutDecoder));
          if (stream.stderr && typeof stream.stderr.on === 'function') {
            stream.stderr.on('data', chunk => this._onData(handle, chunk, handle.stderrDecoder));
          }
          stream.on('close', () => this._onStreamClosed(handle));
          stream.on('error', streamError => this._onStreamError(handle, streamError));
          this.output.clear();
          this.toolCursor = 0;
          this.state = 'connected';
          if (!handle.persistent) {
            try {
              stream.write(`${config.launchCommand}\r`);
            } catch (writeError) {
              fail(writeError);
              return;
            }
          }

          const pin = pinned === ''
            ? Promise.resolve().then(() => this._rememberHostKey(config.host, config.port, observedFingerprint))
            : Promise.resolve();
          pin
            .then(() => this._waitForActivity({
              startTotal: 0,
              maxWaitMs: 4000,
              idleMs: 600,
            }))
            .then(() => {
              if (settled) return;
              if (this.connection !== handle) {
                const text = this.state === 'error' && this.lastError
                  ? this.lastError
                  : 'SSH 连接在启动期间已断开。';
                fail(new Error(text), text);
                return;
              }
              settled = true;
              resolve();
            })
            .catch(error => {
              if (pinned === '') fail(error, '无法保存 SSH 主机密钥指纹，已取消连接。');
              else fail(error);
            });
        };
        if (handle.persistent) {
          conn.exec(buildTmuxAttachCommand(this.id, config.launchCommand), {
            pty: { term: 'xterm-256color', cols: 120, rows: 36 },
          }, handleChannel);
        } else {
          conn.shell({ term: 'xterm-256color', cols: 120, rows: 36 }, handleChannel);
        }
      });

      conn.on('error', error => {
        if (handle.hostKeyMismatch) {
          fail(error, '主机密钥与首次连接时保存的指纹不一致，已阻止连接（可能是中间人攻击）。确认主机可信后，请在「设置 → SSH 远端 CLI」中重置主机密钥并重试。');
        } else {
          fail(error);
        }
      });

      conn.on('close', () => {
        if (this.connection === handle && !settled) {
          fail(new Error('SSH 连接在启动完成前已关闭。'));
        }
      });

      try {
        conn.connect({
          host: config.host,
          port: config.port,
          username: config.username,
          password,
          tryKeyboard: true,
          readyTimeout: 20000,
          keepaliveInterval: 15000,
          keepaliveCountMax: 3,
          hostVerifier: key => {
            observedFingerprint = fingerprintOf(key);
            if (pinned !== '' && pinned !== observedFingerprint) {
              handle.hostKeyMismatch = true;
              return false;
            }
            return true;
          },
        });
      } catch (error) {
        fail(error);
      }
    });
  }

  async start() {
    return this._run(() => this._startInternal());
  }

  async send(input, signal) {
    return this._run(async () => {
      if (this.disposed) throw new Error('插件已卸载。');
      const text = typeof input?.text === 'string' ? input.text : '';
      if (input?.text !== undefined && typeof input.text !== 'string') throw new Error('text 必须是字符串。');
      if (text.length > 65536) throw new Error('单次输入不能超过 65536 个字符。');
      const enter = input?.enter !== false;
      if (this.state !== 'connected' || !this.connection?.stream) await this._startInternal();
      const stream = this.connection?.stream;
      if (!stream) throw new Error('远端 CLI 未连接。');

      let payload = text;
      if (enter && !/[\r\n]$/.test(payload)) payload += '\r';
      const options = waitOptions(input, 8000, 800);
      const before = this.output.total;
      try {
        stream.write(payload);
      } catch (error) {
        this._failConnection(this.connection, friendlySshError(error));
        throw new Error(this.lastError);
      }
      await this._waitForActivity({
        startTotal: before,
        maxWaitMs: options.maxWaitMs,
        idleMs: options.idleMs,
        signal,
      });
    });
  }

  async interrupt(input, signal) {
    return this._run(async () => {
      if (this.disposed) throw new Error('插件已卸载。');
      if (this.state !== 'connected' || !this.connection?.stream) {
        throw new Error('远端 CLI 未连接。');
      }
      const options = waitOptions(input, 2500, 400);
      const before = this.output.total;
      try {
        this.connection.stream.write('\x03');
      } catch (error) {
        this._failConnection(this.connection, friendlySshError(error));
        throw new Error(this.lastError);
      }
      await this._waitForActivity({
        startTotal: before,
        maxWaitMs: options.maxWaitMs,
        idleMs: options.idleMs,
        signal,
      });
    });
  }

  async stop() {
    return this._run(async () => {
      this._dropConnection();
      if (this.state !== 'unconfigured') this.state = 'disconnected';
      return { stopped: true };
    });
  }

  async _execRemote(command) {
    const config = this.config;
    const password = await this._password();
    if (password === '') throw new Error('尚未保存 SSH 密码。请在「设置 → SSH 远端 CLI」中填写密码并保存。');
    const pinned = await this._pinnedFingerprint(config.host, config.port);
    const conn = new Client();
    let mismatch = false;
    let observedFingerprint = '';
    let exitCode = null;
    const chunks = [];
    let collected = 0;
    try {
      await new Promise((resolve, reject) => {
        let settled = false;
        const finish = error => {
          if (settled) return;
          settled = true;
          if (error) reject(error);
          else resolve();
        };
        conn.on('keyboard-interactive', (_name, _instructions, _language, prompts, done) => {
          done(prompts.map(() => password));
        });
        conn.on('ready', () => {
          conn.exec(command, (error, stream) => {
            if (error) return finish(new Error(friendlySshError(error)));
            const collect = chunk => {
              if (collected >= 8192) return;
              const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
              const part = text.slice(0, 8192 - collected);
              collected += part.length;
              chunks.push(part);
            };
            stream.on('data', collect);
            if (stream.stderr && typeof stream.stderr.on === 'function') stream.stderr.on('data', collect);
            stream.on('error', streamError => finish(new Error(friendlySshError(streamError))));
            stream.on('close', code => {
              exitCode = code;
              finish();
            });
          });
        });
        conn.on('error', error => {
          if (mismatch) {
            finish(new Error('主机密钥与首次连接时保存的指纹不一致，已阻止连接（可能是中间人攻击）。确认主机可信后，请在「设置 → SSH 远端 CLI」中重置主机密钥并重试。'));
          } else {
            finish(new Error(friendlySshError(error)));
          }
        });
        try {
          conn.connect({
            host: config.host,
            port: config.port,
            username: config.username,
            password,
            tryKeyboard: true,
            readyTimeout: 20000,
            keepaliveInterval: 15000,
            keepaliveCountMax: 3,
            hostVerifier: key => {
              observedFingerprint = fingerprintOf(key);
              if (pinned !== '' && pinned !== observedFingerprint) {
                mismatch = true;
                return false;
              }
              return true;
            },
          });
        } catch (error) {
          finish(new Error(friendlySshError(error)));
        }
      });
    } finally {
      try {
        conn.end();
      } catch {}
      const timer = setTimeout(() => {
        try {
          conn.destroy();
        } catch {}
      }, 300);
      timer.unref?.();
    }
    if (exitCode !== null && exitCode !== 0) {
      const detail = chunks.join('').trim().slice(0, 500);
      throw new Error(`远端命令执行失败${detail ? `：${detail}` : '。'}`);
    }
  }

  async terminate() {
    return this._run(async () => {
      if (this.disposed) throw new Error('插件已卸载。');
      this._dropConnection();
      const persistent = this.config.persistent !== false;
      try {
        // Also clean up a tmux task left from a target that previously had persistence enabled.
        await this._execRemote(buildTmuxTerminateCommand(this.id));
      } catch (error) {
        if (persistent) {
          this.state = 'error';
          this.lastError = error instanceof Error ? error.message : String(error);
          throw new Error(this.lastError);
        }
      }
      if (this.state !== 'unconfigured') this.state = 'disconnected';
      this.lastError = null;
      return { terminated: true };
    });
  }

  async waitForOutput(input, signal) {
    if (this.state !== 'connected') return 'disconnected';
    const options = waitOptions(input, 8000, 800);
    return this._waitForActivity({
      startTotal: this.output.total,
      maxWaitMs: options.maxWaitMs,
      idleMs: options.idleMs,
      signal,
    });
  }

  takeToolOutput(maxChars = 16000) {
    const { text, lost } = this.output.readSince(this.toolCursor);
    this.toolCursor = this.output.total;
    if (text.length > maxChars) {
      return { text: text.slice(-maxChars), truncated: true, lost };
    }
    return { text, truncated: lost, lost };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._dropConnection();
    if (this.state !== 'unconfigured') this.state = 'disconnected';
  }
}

function withoutLegacyFields(current) {
  const next = { ...current };
  delete next.host;
  delete next.port;
  delete next.username;
  delete next.launchCommand;
  return next;
}

/** Owns the target roster and one independent SSH session per configured target. */
export class RemoteCliService {
  constructor(ctx, rawConfig) {
    this.ctx = ctx;
    this.targets = new Map(normalizeConfig(rawConfig).targets.map(target => [target.id, target]));
    this.sessions = new Map();
    this.disposed = false;
  }

  targetIds() {
    return [...this.targets.keys()];
  }

  resolveTargetId(value) {
    const supplied = typeof value === 'string' ? value.trim() : '';
    const ids = this.targetIds();
    if (supplied !== '') {
      if (!this.targets.has(supplied)) {
        throw new Error(`未找到目标「${supplied}」。可用目标：${ids.length > 0 ? ids.join('、') : '无'}。`);
      }
      return supplied;
    }
    if (ids.length === 0) {
      throw new Error('尚未配置 SSH 远端目标。请在「设置 → SSH 远端 CLI」中添加目标。');
    }
    if (ids.length === 1) return ids[0];
    throw new Error(`配置了多个目标，请指定 target。可用目标：${ids.join('、')}。`);
  }

  _session(targetId) {
    const target = this.targets.get(targetId);
    if (!target) throw new Error(`未找到目标「${targetId}」。`);
    let session = this.sessions.get(targetId);
    if (!session) {
      session = new TargetSession(this.ctx, target);
      this.sessions.set(targetId, session);
    }
    return session;
  }

  sessionFor(value) {
    return this._session(this.resolveTargetId(value));
  }

  async listStatuses() {
    const statuses = [];
    for (const id of this.targetIds()) {
      statuses.push(await this._session(id).status());
    }
    return statuses;
  }

  async saveTarget(input) {
    if (this.disposed) throw new Error('插件已卸载。');
    const next = prepareTarget(input);
    const existingPassword = await readPassword(this.ctx, next.id);
    const password = validatePassword(input?.password, existingPassword === '');
    const editor = this.ctx.get('configEditor');
    const entry = this.ctx.fiber?.entry;
    if (!editor || !entry) throw new Error('当前 DSH 环境不支持保存插件配置。');

    if (!this.targets.has(next.id) && this.targets.size >= targetLimit()) {
      throw new Error(`目标数量已达上限（${targetLimit()} 个）。`);
    }

    if (password !== '') {
      await this.ctx.credentials.modifyRecord(passwordRecordKey(next.id), async () => ({
        kind: 'grant',
        payload: { password },
      }));
    }
    await editor.edit(entry, current => {
      const targets = normalizeConfig(current).targets;
      const index = targets.findIndex(target => target.id === next.id);
      if (index >= 0) targets[index] = next;
      else targets.push(next);
      return { ...withoutLegacyFields(current), targets };
    });
    return { saved: true, id: next.id };
  }

  async deleteTarget(value) {
    if (this.disposed) throw new Error('插件已卸载。');
    const id = this.resolveTargetId(value);
    const session = this._session(id);
    try {
      await session.terminate();
    } catch {
      // Local deletion must still be possible when the host is unreachable.
    }
    session.dispose();
    this.sessions.delete(id);
    await this.ctx.credentials.deleteRecord(passwordRecordKey(id));
    await this.ctx.credentials.deleteRecord(hostKeyRecordKey(id));
    if (id === 'default') {
      await this.ctx.credentials.deleteRecord(PASSWORD_KEY);
      await this.ctx.credentials.deleteRecord(HOST_KEY_KEY);
    }
    const editor = this.ctx.get('configEditor');
    const entry = this.ctx.fiber?.entry;
    if (!editor || !entry) throw new Error('当前 DSH 环境不支持保存插件配置。');
    await editor.edit(entry, current => {
      const targets = normalizeConfig(current).targets.filter(target => target.id !== id);
      return { ...withoutLegacyFields(current), targets };
    });
    this.targets.delete(id);
    return { deleted: true, id };
  }

  async forgetHostKey(value) {
    const session = this.sessionFor(value);
    await session.forgetHostKey();
    return session.status();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const session of this.sessions.values()) session.dispose();
    this.sessions.clear();
  }
}
