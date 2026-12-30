import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import ssh2 from 'ssh2';
import { OutputBuffer } from './output.js';
import {
  JOB_MISSING_MARKER,
  NO_TMUX_MARKER,
  buildJobAttachCommand,
  buildJobExitReadCommand,
  buildJobLogReadCommand,
  buildJobReattachCommand,
  buildJobTerminateCommand,
  jobAttemptKey,
} from './tmux.js';
import {
  fingerprintOf,
  friendlySshError,
  hostKeyRecordKey,
  readHostKey,
  readPassword,
} from './ssh-auth.js';

const { Client } = ssh2;

export const JOB_POLICIES = Object.freeze(['least-busy', 'round-robin', 'random']);
export const JOB_STATES = Object.freeze([
  'queued', 'starting', 'running', 'succeeded', 'failed', 'timed_out', 'canceled',
]);
export const TERMINAL_JOB_STATES = new Set(['succeeded', 'failed', 'timed_out', 'canceled']);
const DEFAULT_JOBS_FILE = path.join(os.homedir(), '.dsh-ssh-cli', 'jobs.json');
const MAX_WAIT_MS = 30000;
const MIN_IDLE_MS = 150;
const MAX_TERMINAL_JOBS = 200;
const JOB_COMMAND_MAX = 4096;
const MAX_RETRIES = 5;
const MAX_TIMEOUT_SEC = 86400;
const RESULT_MAX_CHARS = 16000;
const SNAPSHOT_OUTPUT_CHARS = 8192;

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

function isoTime(value) {
  return typeof value === 'number' && Number.isFinite(value) ? new Date(value).toISOString() : null;
}

function integerIn(value, name, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} 必须是 ${min} 到 ${max} 之间的整数。`);
  }
  return value;
}

function waitOptions(input, defaultWaitMs = 8000, defaultIdleMs = 800) {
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

function isTerminal(job) {
  return TERMINAL_JOB_STATES.has(job.state);
}

function abortError() {
  const error = new Error('操作已取消');
  error.name = 'AbortError';
  return error;
}

/** One scheduled job: queue metadata, attempts, output stream, and remote session identity. */
export class JobScheduler {
  constructor(ctx, service, options = {}) {
    this.ctx = ctx;
    this.service = service;
    this.jobs = new Map();
    this._seq = 0;
    this._lastTargetIndex = -1;
    this._disposed = false;
    this._restoreDone = false;
    this._scheduleChain = Promise.resolve();
    this._persistChain = Promise.resolve();
    this._tickTimer = null;
    this.jobsFile = options.jobsFile
      || process.env.DSH_SSH_CLI_JOBS_FILE
      || DEFAULT_JOBS_FILE;
    this.lastPersistError = null;
    this.lastLoadError = null;
    this.loadedFromDisk = false;
    this.ready = this._init();
    this.ready.catch(() => {});
  }

  _assertAlive() {
    if (this._disposed) throw new Error('插件已卸载。');
  }

  _newJobId() {
    for (let i = 0; i < 8; i += 1) {
      const id = `job-${randomBytes(6).toString('hex')}`;
      if (!this.jobs.has(id)) return id;
    }
    throw new Error('无法生成唯一的任务 ID。');
  }

  async _init() {
    try {
      await this._load();
    } catch (error) {
      this.lastLoadError = error instanceof Error ? error.message : String(error);
    }
    this._restoreDone = true;
    const restored = [...this.jobs.values()].filter(job => job.state === 'running' || job.state === 'starting');
    for (const job of restored) {
      if (job.attempts < 1) {
        job.state = 'failed';
        job.error = '保存的作业状态不完整，无法重新接回。';
        job.finishedAt = Date.now();
        job.updatedAt = job.finishedAt;
        continue;
      }
      await this._reattachJob(job);
    }
    if (this._disposed) return;
    await this._schedule();
  }

  async _load() {
    let text;
    try {
      text = await fs.readFile(this.jobsFile, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error(`任务状态文件无法解析：${error instanceof Error ? error.message : String(error)}`);
    }
    this.loadedFromDisk = true;
    const list = Array.isArray(data?.jobs) ? data.jobs : Array.isArray(data) ? data : [];
    for (const item of list) {
      const job = this._hydrate(item);
      if (!job) continue;
      this.jobs.set(job.id, job);
      this._seq = Math.max(this._seq, job.seq + 1);
    }
    this._trimTerminal();
  }

  _hydrate(item) {
    if (!item || typeof item !== 'object') return null;
    const id = typeof item.id === 'string' ? item.id : '';
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || this.jobs.has(id)) return null;
    const state = JOB_STATES.includes(item.state) ? item.state : 'failed';
    const output = new OutputBuffer(262144);
    if (isTerminal({ state }) && typeof item.outputTail === 'string') output.append(item.outputTail);
    const requestedCommand = typeof item.requestedCommand === 'string' && item.requestedCommand !== ''
      ? item.requestedCommand
      : null;
    return {
      id,
      seq: Number.isInteger(item.seq) ? item.seq : this._seq,
      requestedCommand,
      command: typeof item.command === 'string' ? item.command : '',
      target: typeof item.target === 'string' ? item.target : null,
      pinnedTarget: typeof item.pinnedTarget === 'string' ? item.pinnedTarget : null,
      policy: JOB_POLICIES.includes(item.policy) ? item.policy : 'least-busy',
      priority: Number.isInteger(item.priority) && item.priority >= 0 && item.priority <= 9 ? item.priority : 0,
      timeoutSec: Number.isInteger(item.timeoutSec) && item.timeoutSec >= 0 && item.timeoutSec <= MAX_TIMEOUT_SEC
        ? item.timeoutSec
        : 0,
      maxRetries: Number.isInteger(item.maxRetries) && item.maxRetries >= 0 && item.maxRetries <= MAX_RETRIES
        ? item.maxRetries
        : 0,
      attempts: Number.isInteger(item.attempts) && item.attempts >= 0 ? item.attempts : 0,
      state,
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
      startedAt: Number.isFinite(item.startedAt) ? item.startedAt : null,
      finishedAt: Number.isFinite(item.finishedAt) ? item.finishedAt : null,
      updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(),
      exitCode: Number.isInteger(item.exitCode) ? item.exitCode : null,
      error: typeof item.error === 'string' ? item.error : null,
      attemptHistory: Array.isArray(item.attemptHistory)
        ? item.attemptHistory.filter(entry => entry && typeof entry === 'object').map(entry => ({ ...entry }))
        : [],
      output,
      toolCursor: 0,
      lastError: null,
      _runner: null,
      _timeoutTimer: null,
      _reattachTimer: null,
      _reattachFailures: 0,
      _abortReason: null,
      _targetConfig: null,
      _launchSeq: 0,
    };
  }

  _snapshot(job) {
    const snapshot = {
      id: job.id,
      seq: job.seq,
      requestedCommand: job.requestedCommand,
      command: job.command,
      target: job.target,
      pinnedTarget: job.pinnedTarget,
      policy: job.policy,
      priority: job.priority,
      timeoutSec: job.timeoutSec,
      maxRetries: job.maxRetries,
      attempts: job.attempts,
      state: job.state,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      updatedAt: job.updatedAt,
      exitCode: job.exitCode,
      error: job.error,
      attemptHistory: job.attemptHistory,
    };
    if (isTerminal(job)) snapshot.outputTail = job.output.latest(SNAPSHOT_OUTPUT_CHARS);
    return snapshot;
  }

  _persist() {
    const payload = JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      jobs: [...this.jobs.values()].map(job => this._snapshot(job)),
    }, null, 2);
    const file = this.jobsFile;
    const run = async () => {
      try {
        await fs.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await fs.writeFile(tmp, payload, 'utf8');
        await fs.rename(tmp, file);
        this.lastPersistError = null;
      } catch (error) {
        this.lastPersistError = error instanceof Error ? error.message : String(error);
      }
    };
    this._persistChain = this._persistChain.then(run, run);
    return this._persistChain;
  }

  _trimTerminal() {
    const terminal = [...this.jobs.values()]
      .filter(isTerminal)
      .sort((left, right) => (left.finishedAt || left.updatedAt || 0) - (right.finishedAt || right.updatedAt || 0));
    while (terminal.length > MAX_TERMINAL_JOBS) {
      const oldest = terminal.shift();
      this.jobs.delete(oldest.id);
    }
  }

  _counts() {
    const counts = {};
    for (const state of JOB_STATES) counts[state] = 0;
    for (const job of this.jobs.values()) counts[job.state] = (counts[job.state] || 0) + 1;
    return counts;
  }

  _runningCount(targetId) {
    let count = 0;
    for (const job of this.jobs.values()) {
      if ((job.state === 'starting' || job.state === 'running') && job.target === targetId) count += 1;
    }
    return count;
  }

  _publicJob(job, { withOutput = false } = {}) {
    const target = job.target ? this.service.targets.get(job.target) : null;
    let command = job.command;
    if (command === '' && job.requestedCommand !== null) command = job.requestedCommand;
    if (command === '' && target?.launchCommand) command = target.launchCommand;
    return {
      id: job.id,
      state: job.state,
      target: job.target,
      command: command || '(target launch command)',
      policy: job.policy,
      priority: job.priority,
      attempts: job.attempts,
      retries: job.maxRetries,
      timeoutSec: job.timeoutSec,
      createdAt: isoTime(job.createdAt),
      startedAt: isoTime(job.startedAt),
      finishedAt: isoTime(job.finishedAt),
      exitCode: job.exitCode,
      error: job.error,
      lastError: job.lastError,
      ...(withOutput ? { outputTail: job.output.latest(4000) } : {}),
    };
  }

  async _loadAvailability() {
    const map = new Map();
    for (const id of this.service.targetIds()) {
      const target = this.service.targets.get(id);
      if (!target) continue;
      let password = '';
      try {
        password = await readPassword(this.ctx, id);
      } catch {
        password = '';
      }
      map.set(id, { target, hasPassword: password !== '' });
    }
    return map;
  }

  _targetEligible(entry, job) {
    const target = entry?.target;
    if (!entry || !target) return false;
    if (!entry.hasPassword) return false;
    if (!target.host || !target.username) return false;
    if (job.requestedCommand === null && !target.launchCommand) return false;
    return true;
  }

  _candidateTargets(job, availability) {
    const ids = job.pinnedTarget ? [job.pinnedTarget] : this.service.targetIds();
    const out = [];
    for (const id of ids) {
      const entry = availability.get(id);
      if (!this._targetEligible(entry, job)) continue;
      const capacity = entry.target.maxConcurrency || 1;
      if (this._runningCount(id) >= capacity) continue;
      out.push({ id, ...entry, capacity, running: this._runningCount(id) });
    }
    return out;
  }

  _nextRoundRobin(candidates) {
    const ids = this.service.targetIds();
    if (ids.length === 0) return null;
    for (let offset = 1; offset <= ids.length; offset += 1) {
      const index = (this._lastTargetIndex + offset + ids.length) % ids.length;
      const id = ids[index];
      const found = candidates.find(candidate => candidate.id === id);
      if (found) return found;
    }
    return null;
  }

  _selectTarget(job, candidates) {
    if (candidates.length === 0) return null;
    if (job.pinnedTarget) return candidates[0];
    if (job.policy === 'random') {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    if (job.policy === 'round-robin') {
      return this._nextRoundRobin(candidates);
    }
    const minRunning = Math.min(...candidates.map(candidate => candidate.running));
    const least = candidates.filter(candidate => candidate.running === minRunning);
    return this._nextRoundRobin(least);
  }

  _assignJob(job, target) {
    const ids = this.service.targetIds();
    this._lastTargetIndex = ids.indexOf(target.id);
    job.target = target.id;
    job.command = job.requestedCommand !== null ? job.requestedCommand : target.launchCommand;
    job.attempts += 1;
    const now = Date.now();
    job.state = 'starting';
    job.startedAt = now;
    job.finishedAt = null;
    job.exitCode = null;
    job.error = null;
    job.lastError = null;
    job.updatedAt = now;
    job._abortReason = null;
    job._targetConfig = { ...target };
    job._reattachFailures = 0;
    if (job.attempts > 1) job.output.append(`\n[retry ${job.attempts} on ${target.id}]\n`);
    job.attemptHistory.push({
      attempt: job.attempts,
      target: target.id,
      command: job.command,
      sessionKey: jobAttemptKey(job.id, job.attempts),
      startedAt: now,
      finishedAt: null,
      exitCode: null,
      error: null,
      state: 'starting',
    });
    const attempt = job.attempts;
    this._launchAttempt(job, attempt, { reattach: false })
      .catch(error => this._handleLaunchError(job, attempt, error, { reattach: false }));
    this._persist();
  }

  _updateHistory(job, attempt, patch) {
    for (let i = job.attemptHistory.length - 1; i >= 0; i -= 1) {
      if (job.attemptHistory[i].attempt === attempt) {
        Object.assign(job.attemptHistory[i], patch);
        return;
      }
    }
  }

  _schedule() {
    const run = this._scheduleChain.then(
      () => this._scheduleOnce(),
      () => this._scheduleOnce(),
    );
    this._scheduleChain = run.catch(() => {});
    return run;
  }

  async _scheduleOnce() {
    if (this._disposed || !this._restoreDone) return;
    const availability = await this._loadAvailability();
    for (let guard = 0; guard < 2000; guard += 1) {
      if (this._disposed) return;
      const queued = [...this.jobs.values()]
        .filter(job => job.state === 'queued')
        .sort((left, right) => right.priority - left.priority || left.seq - right.seq);
      if (queued.length === 0) break;
      let assigned = false;
      for (const job of queued) {
        const candidates = this._candidateTargets(job, availability);
        const selected = this._selectTarget(job, candidates);
        if (!selected) continue;
        this._assignJob(job, selected.target);
        assigned = true;
        break;
      }
      if (!assigned) break;
    }
    const hasQueued = [...this.jobs.values()].some(job => job.state === 'queued');
    if (hasQueued) this._armTick();
    else this._clearTick();
  }

  _armTick() {
    if (this._tickTimer || this._disposed) return;
    this._tickTimer = setTimeout(() => {
      this._tickTimer = null;
      if (!this._disposed) this._schedule().catch(() => {});
    }, 1000);
    this._tickTimer.unref?.();
  }

  _clearTick() {
    if (this._tickTimer) {
      clearTimeout(this._tickTimer);
      this._tickTimer = null;
    }
  }

  async _rememberHostKey(target, fingerprint) {
    await this.ctx.credentials.modifyRecord(hostKeyRecordKey(target.id), async current => {
      const existing = current?.payload;
      if (existing && existing.host === target.host && existing.port === target.port
        && typeof existing.fingerprint === 'string' && existing.fingerprint !== fingerprint) {
        throw new Error('主机密钥与已保存的指纹不一致，拒绝覆盖。');
      }
      return { kind: 'grant', payload: { host: target.host, port: target.port, fingerprint } };
    });
  }

  _closeHandle(handle) {
    if (!handle) return;
    try {
      handle.stream?.end();
    } catch {}
    try {
      handle.conn?.end();
    } catch {}
    const timer = setTimeout(() => {
      try {
        handle.conn?.destroy();
      } catch {}
    }, 300);
    timer.unref?.();
  }

  _appendStream(job, handle, chunk, decoder) {
    if (job._runner !== handle) return;
    const text = decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    if (text !== '') job.output.append(text);
  }

  _flushDecoders(job, handle) {
    for (const decoder of [handle.stdoutDecoder, handle.stderrDecoder]) {
      try {
        const tail = decoder?.end?.();
        if (tail) job.output.append(tail);
      } catch {}
    }
  }

  async _launchAttempt(job, attempt, { reattach }) {
    if (this._disposed) throw new Error('插件已卸载。');
    if (job.attempts !== attempt || isTerminal(job)) return;
    const target = job._targetConfig || this.service.targets.get(job.target);
    if (!target) throw new Error(`目标「${job.target}」不存在或已被删除。`);
    const password = await readPassword(this.ctx, target.id);
    if (password === '') throw new Error('尚未保存 SSH 密码。请在「设置 → SSH 远端 CLI」中填写密码并保存。');
    const pinnedRecord = await readHostKey(this.ctx, target.id);
    const pinned = pinnedRecord && pinnedRecord.host === target.host && pinnedRecord.port === target.port
      ? pinnedRecord.fingerprint
      : '';
    if (this._disposed || job.attempts !== attempt || isTerminal(job)) return;

    const conn = new Client();
    const handle = {
      conn,
      stream: null,
      stdoutDecoder: new StringDecoder('utf8'),
      stderrDecoder: new StringDecoder('utf8'),
      target: { ...target },
      attempt,
      reattach,
      hostKeyMismatch: false,
    };
    let observedFingerprint = '';
    job._runner = handle;
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error, message) => {
        if (settled) return;
        settled = true;
        if (job._runner === handle) job._runner = null;
        this._closeHandle(handle);
        reject(new Error(message || (error instanceof Error ? error.message : String(error))));
      };
      const succeed = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      conn.on('keyboard-interactive', (_name, _instructions, _language, prompts, finish) => {
        finish(prompts.map(() => password));
      });

      conn.on('ready', () => {
        if (this._disposed || job._runner !== handle || job.attempts !== attempt || isTerminal(job)) {
          fail(new Error('任务已在连接前结束或取消。'));
          return;
        }
        const onStream = (error, stream) => {
          if (error) {
            fail(error);
            return;
          }
          if (this._disposed || job._runner !== handle || job.attempts !== attempt || isTerminal(job)) {
            try {
              stream.end();
            } catch {}
            try {
              conn.end();
            } catch {}
            fail(new Error('任务已在启动前结束或取消。'));
            return;
          }
          handle.stream = stream;
          stream.on('data', chunk => this._appendStream(job, handle, chunk, handle.stdoutDecoder));
          if (stream.stderr && typeof stream.stderr.on === 'function') {
            stream.stderr.on('data', chunk => this._appendStream(job, handle, chunk, handle.stderrDecoder));
          }
          stream.on('close', () => {
            this._onRunnerStreamClosed(job, handle).catch(error => {
              this._handleLaunchError(job, attempt, error, { reattach: true }).catch(() => {});
            });
          });
          stream.on('error', streamError => {
            this._onRunnerStreamError(job, handle, streamError).catch(() => {});
          });
          const pin = pinned === ''
            ? this._rememberHostKey(target, observedFingerprint)
            : Promise.resolve();
          pin
            .then(() => {
              if (job.attempts !== attempt || isTerminal(job)) {
                fail(new Error('任务已在启动前结束或取消。'));
                return;
              }
              if (job._runner !== handle) {
                // The stream closed very quickly (for example a one-shot echo).
                // The close handler owns completion; do not turn that into a launch failure.
                succeed();
                return;
              }
              if (job.state === 'starting') {
                job.state = 'running';
                job.updatedAt = Date.now();
                this._updateHistory(job, attempt, { state: 'running' });
              }
              job._reattachFailures = 0;
              job.lastError = null;
              if (job.timeoutSec > 0 && !job._timeoutTimer) {
                job._timeoutTimer = setTimeout(() => {
                  this._abortAttempt(job, 'timed_out', `任务超时（${job.timeoutSec} 秒）。`, true).catch(() => {});
                }, job.timeoutSec * 1000);
                job._timeoutTimer.unref?.();
              }
              this._persist();
              succeed();
            })
            .catch(pinError => fail(pinError));
        };
        const command = reattach
          ? buildJobReattachCommand(job.id, attempt)
          : buildJobAttachCommand(job.id, attempt, job.command);
        conn.exec(command, { pty: { term: 'xterm-256color', cols: 120, rows: 36 } }, onStream);
      });

      conn.on('error', error => {
        if (handle.hostKeyMismatch) {
          fail(error, '主机密钥与首次连接时保存的指纹不一致，已阻止连接（可能是中间人攻击）。确认主机可信后，请在「设置 → SSH 远端 CLI」中重置主机密钥并重试。');
        } else {
          fail(error, friendlySshError(error));
        }
      });
      conn.on('close', () => {
        if (!settled) {
          fail(new Error(reattach ? '重新接回的 SSH 连接在就绪前已关闭。' : 'SSH 连接在任务启动前已关闭。'));
        }
      });

      try {
        conn.connect({
          host: target.host,
          port: target.port,
          username: target.username,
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

  async _handleLaunchError(job, attempt, error, { reattach }) {
    if (this._disposed) return;
    if (job.attempts !== attempt || isTerminal(job)) return;
    const message = error instanceof Error ? error.message : String(error);
    if (reattach) {
      job._runner = null;
      job.lastError = `重新接回远端任务失败：${message}`;
      this._scheduleReattach(job);
      await this._persist();
      return;
    }
    await this._completeAttempt(job, attempt, { error: message });
  }

  _scheduleReattach(job) {
    if (this._disposed || isTerminal(job) || job._reattachTimer) return;
    job._reattachFailures = (job._reattachFailures || 0) + 1;
    const waitMs = Math.min(30000, 1000 * (2 ** Math.min(job._reattachFailures - 1, 4)));
    job._reattachTimer = setTimeout(() => {
      job._reattachTimer = null;
      this._reattachJob(job).catch(() => {});
    }, waitMs);
    job._reattachTimer.unref?.();
  }

  async _reattachJob(job) {
    if (this._disposed || isTerminal(job) || job.state === 'queued' || job._runner) return;
    const target = job._targetConfig || (job.target ? this.service.targets.get(job.target) : null);
    if (!target) {
      await this._completeAttempt(job, job.attempts, {
        error: `目标「${job.target}」不存在或已被删除，无法重新接回任务。`,
        retryable: false,
      });
      return;
    }
    job._targetConfig = { ...target };
    try {
      await this._launchAttempt(job, job.attempts, { reattach: true });
    } catch (error) {
      await this._handleLaunchError(job, job.attempts, error, { reattach: true });
    }
  }

  _takeToolOutput(job) {
    const { text, lost } = job.output.readSince(job.toolCursor);
    job.toolCursor = job.output.total;
    if (text.length > RESULT_MAX_CHARS) {
      return { text: text.slice(-RESULT_MAX_CHARS), truncated: true, lost };
    }
    return { text, truncated: lost, lost };
  }

  async _readExitCode(job, handle) {
    const target = handle.target || job._targetConfig;
    if (!target) return { found: false };
    const command = buildJobExitReadCommand(job.id, handle.attempt);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const result = await this._execCommand(target, command, { timeoutMs: 15000 });
        const line = result.stdout
          .split(/\r?\n/)
          .map(value => value.trim())
          .filter(value => value !== '')
          .pop() || '';
        if (/^-?\d+$/.test(line)) return { found: true, code: Number(line) };
      } catch {}
      if (attempt < 3) await delay(120);
    }
    return { found: false };
  }

  async _readRemoteLog(job, handle) {
    const target = handle.target || job._targetConfig;
    if (!target) return '';
    try {
      const result = await this._execCommand(target, buildJobLogReadCommand(job.id, handle.attempt), {
        maxBytes: 131072,
        timeoutMs: 20000,
      });
      return result.stdout;
    } catch {
      return '';
    }
  }

  async _onRunnerStreamClosed(job, handle) {
    if (this._disposed) return;
    if (job._runner !== handle) return;
    job._runner = null;
    this._flushDecoders(job, handle);
    if (isTerminal(job) || job._abortReason) return;
    const target = handle.target || job._targetConfig;
    const text = job.output.latest(65536);
    if (text.includes(NO_TMUX_MARKER)) {
      await this._completeAttempt(job, handle.attempt, {
        error: '远端未安装 tmux，无法运行调度任务。请在目标主机安装 tmux 后重试。',
        retryable: false,
      });
      return;
    }
    const missing = handle.reattach && text.includes(JOB_MISSING_MARKER);
    const exit = await this._readExitCode(job, handle);
    if (missing) {
      if (exit.found) {
        const log = await this._readRemoteLog(job, handle);
        if (log !== '') job.output.append(log);
        await this._completeAttempt(job, handle.attempt, { exitCode: exit.code });
      } else {
        await this._completeAttempt(job, handle.attempt, {
          error: '远端任务会话已丢失（主机可能已重启，或 tmux 会话被删除）。',
          retryable: true,
        });
      }
      return;
    }
    if (exit.found) {
      await this._completeAttempt(job, handle.attempt, { exitCode: exit.code });
      return;
    }
    job.state = 'running';
    job.lastError = 'SSH 输出流已断开，正在尝试重新接回远端任务。';
    job.updatedAt = Date.now();
    this._scheduleReattach(job);
    await this._persist();
  }

  async _onRunnerStreamError(job, handle, error) {
    if (this._disposed || job._runner !== handle) return;
    job._runner = null;
    this._flushDecoders(job, handle);
    this._closeHandle(handle);
    if (isTerminal(job) || job._abortReason) return;
    job.state = 'running';
    job.lastError = `SSH 输出流错误：${friendlySshError(error)}，正在尝试重新接回远端任务。`;
    job.updatedAt = Date.now();
    this._scheduleReattach(job);
    await this._persist();
  }

  async _completeAttempt(job, attempt, { exitCode, error, retryable = true }) {
    if (this._disposed) return;
    if (job.attempts !== attempt || isTerminal(job) || job._abortReason) return;
    if (job._timeoutTimer) {
      clearTimeout(job._timeoutTimer);
      job._timeoutTimer = null;
    }
    if (job._reattachTimer) {
      clearTimeout(job._reattachTimer);
      job._reattachTimer = null;
    }
    const runner = job._runner;
    job._runner = null;
    if (runner) this._closeHandle(runner);
    const now = Date.now();
    const state = typeof exitCode === 'number' ? (exitCode === 0 ? 'succeeded' : 'failed') : 'failed';
    job.state = state;
    job.exitCode = typeof exitCode === 'number' ? exitCode : null;
    job.error = state === 'succeeded'
      ? null
      : (error || (typeof exitCode === 'number' ? `远端命令以退出码 ${exitCode} 结束。` : '任务失败。'));
    job.lastError = job.error;
    job.finishedAt = now;
    job.updatedAt = now;
    this._updateHistory(job, attempt, {
      state,
      finishedAt: now,
      exitCode: job.exitCode,
      error: job.error,
    });

    if (state === 'failed' && retryable && job.attempts <= job.maxRetries) {
      job.state = 'queued';
      job.target = job.pinnedTarget || null;
      job.command = job.requestedCommand ?? '';
      job.exitCode = null;
      job.error = null;
      job.lastError = null;
      job.startedAt = null;
      job.finishedAt = null;
      job.updatedAt = Date.now();
      job._targetConfig = null;
      job._abortReason = null;
      this._trimTerminal();
      await this._persist();
      await this._schedule();
      return;
    }
    this._trimTerminal();
    await this._persist();
    await this._schedule();
  }

  async _abortAttempt(job, finalState, reason, killRemote) {
    if (isTerminal(job)) return;
    const now = Date.now();
    const attempt = job.attempts;
    const handle = job._runner;
    const target = handle?.target || job._targetConfig;
    job._abortReason = finalState;
    if (job._timeoutTimer) {
      clearTimeout(job._timeoutTimer);
      job._timeoutTimer = null;
    }
    if (job._reattachTimer) {
      clearTimeout(job._reattachTimer);
      job._reattachTimer = null;
    }
    job._runner = null;
    if (handle) this._closeHandle(handle);
    job.state = finalState;
    job.finishedAt = now;
    job.updatedAt = now;
    job.exitCode = null;
    job.error = reason;
    job.lastError = reason;
    this._updateHistory(job, attempt, { state: finalState, finishedAt: now, error: reason });
    if (killRemote && target && attempt > 0) {
      try {
        await this._execCommand(target, buildJobTerminateCommand(job.id, attempt), { timeoutMs: 15000 });
      } catch (error) {
        job.lastError = `${reason} 终止远端会话失败：${error instanceof Error ? error.message : String(error)}`;
      }
    }
    await this._persist();
    await this._schedule();
  }

  async _execCommand(target, command, { maxBytes = 131072, timeoutMs = 30000 } = {}) {
    const password = await readPassword(this.ctx, target.id);
    if (password === '') throw new Error('尚未保存 SSH 密码。');
    const pinnedRecord = await readHostKey(this.ctx, target.id);
    const pinned = pinnedRecord && pinnedRecord.host === target.host && pinnedRecord.port === target.port
      ? pinnedRecord.fingerprint
      : '';
    return await new Promise((resolve, reject) => {
      const conn = new Client();
      let settled = false;
      let observedFingerprint = '';
      let mismatch = false;
      let timer = null;
      const chunks = [];
      let size = 0;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try {
          conn.end();
        } catch {}
        const cleanup = setTimeout(() => {
          try {
            conn.destroy();
          } catch {}
        }, 300);
        cleanup.unref?.();
        if (error) reject(error);
        else resolve(value);
      };
      conn.on('keyboard-interactive', (_name, _instructions, _language, prompts, done) => {
        done(prompts.map(() => password));
      });
      conn.on('ready', () => {
        const proceed = () => {
          conn.exec(command, (error, stream) => {
            if (error) {
              finish(new Error(friendlySshError(error)));
              return;
            }
            const collect = chunk => {
              if (size >= maxBytes) return;
              const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
              const part = text.slice(0, maxBytes - size);
              size += part.length;
              chunks.push(part);
            };
            stream.on('data', collect);
            if (stream.stderr && typeof stream.stderr.on === 'function') stream.stderr.on('data', collect);
            stream.on('error', streamError => finish(new Error(friendlySshError(streamError))));
            stream.on('close', code => {
              finish(null, { stdout: chunks.join(''), exitCode: typeof code === 'number' ? code : null });
            });
          });
        };
        if (pinned === '') {
          this._rememberHostKey(target, observedFingerprint).then(proceed).catch(error => finish(error));
        } else {
          proceed();
        }
      });
      conn.on('error', error => {
        if (mismatch) {
          finish(new Error('主机密钥与首次连接时保存的指纹不一致，已阻止连接（可能是中间人攻击）。确认主机可信后，请在「设置 → SSH 远端 CLI」中重置主机密钥并重试。'));
        } else {
          finish(new Error(friendlySshError(error)));
        }
      });
      conn.on('close', () => {
        if (!settled) finish(new Error('SSH 连接已关闭。'));
      });
      timer = setTimeout(() => finish(new Error('SSH 命令执行超时。')), timeoutMs);
      timer.unref?.();
      try {
        conn.connect({
          host: target.host,
          port: target.port,
          username: target.username,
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
  }

  _waitForJobActivity(job, { startTotal, maxWaitMs, idleMs, signal }) {
    if (maxWaitMs <= 0) return Promise.resolve('elapsed');
    const started = Date.now();
    let lastChange = started;
    let lastTotal = job.output.total;
    return new Promise((resolve, reject) => {
      const finish = value => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve(value);
      };
      const onAbort = () => {
        const error = abortError();
        reject(error);
      };
      signal?.addEventListener?.('abort', onAbort, { once: true });
      const tick = () => {
        if (this._disposed) {
          signal?.removeEventListener?.('abort', onAbort);
          reject(new Error('插件已卸载。'));
          return;
        }
        if (signal?.aborted) {
          onAbort();
          return;
        }
        const now = Date.now();
        const total = job.output.total;
        if (total !== lastTotal) {
          lastTotal = total;
          lastChange = now;
        }
        if (isTerminal(job)) {
          finish(job.state);
          return;
        }
        if (total > startTotal && now - lastChange >= idleMs) {
          finish('idle');
          return;
        }
        if (now - started >= maxWaitMs) {
          finish(total > startTotal ? 'max-wait' : 'no-output');
          return;
        }
        const timer = setTimeout(tick, Math.min(50, Math.max(1, maxWaitMs - (now - started))));
        timer.unref?.();
      };
      tick();
    });
  }

  _waitForTerminal(job, maxWaitMs, signal) {
    if (maxWaitMs <= 0) return Promise.resolve('elapsed');
    const started = Date.now();
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(abortError());
      signal?.addEventListener?.('abort', onAbort, { once: true });
      const tick = () => {
        if (this._disposed) {
          signal?.removeEventListener?.('abort', onAbort);
          reject(new Error('插件已卸载。'));
          return;
        }
        if (signal?.aborted) {
          onAbort();
          return;
        }
        if (isTerminal(job)) {
          signal?.removeEventListener?.('abort', onAbort);
          resolve(job.state);
          return;
        }
        if (Date.now() - started >= maxWaitMs) {
          signal?.removeEventListener?.('abort', onAbort);
          resolve('timeout');
          return;
        }
        const timer = setTimeout(tick, 50);
        timer.unref?.();
      };
      tick();
    });
  }

  _jobNote(job, reason) {
    if (job.state === 'queued') return 'The job is queued and waiting for an available target or capacity. Call status to inspect workers.';
    if (job.state === 'starting') return 'The job is starting on its assigned target. Call read or wait again for output and state.';
    if (job.state === 'running') {
      return reason === 'no-output'
        ? 'No new output yet; the job is still running. Call read again to keep following it, or wait to block until it finishes.'
        : 'The job is still running. newOutput contains text arrived since the previous tool read for this job.';
    }
    if (job.state === 'succeeded') return 'The job succeeded and its remote tmux session has ended.';
    if (job.state === 'failed') return 'The job failed. Inspect error and outputTail before retrying.';
    if (job.state === 'timed_out') return 'The job exceeded timeoutSec and was terminated.';
    if (job.state === 'canceled') return 'The job was canceled.';
    return undefined;
  }

  _readResult(job, reason) {
    const consumed = this._takeToolOutput(job);
    const note = this._jobNote(job, reason);
    return {
      ...this._publicJob(job),
      newOutput: consumed.text,
      newOutputTruncated: consumed.truncated,
      outputLost: consumed.lost,
      ...(note === undefined ? {} : { note }),
    };
  }

  _getJob(jobId) {
    const id = typeof jobId === 'string' ? jobId.trim() : '';
    if (id === '') throw new Error('请提供 job 任务 ID。');
    const job = this.jobs.get(id);
    if (!job) throw new Error(`未找到任务「${id}」。`);
    return job;
  }

  async status() {
    await this.ready;
    this._assertAlive();
    const targets = [];
    for (const id of this.service.targetIds()) {
      const target = this.service.targets.get(id);
      if (!target) continue;
      let password = '';
      try {
        password = await readPassword(this.ctx, id);
      } catch {}
      const capacity = target.maxConcurrency || 1;
      const running = this._runningCount(id);
      const queued = [...this.jobs.values()].filter(job => job.state === 'queued' && job.pinnedTarget === id).length;
      targets.push({
        id,
        configured: Boolean(target.host && target.username && password !== '' && target.launchCommand),
        host: target.host,
        port: target.port,
        username: target.username,
        persistent: target.persistent !== false,
        hasPassword: password !== '',
        maxConcurrency: capacity,
        running,
        available: Math.max(0, capacity - running),
        queued,
      });
    }
    const counts = this._counts();
    let hint = 'Use submit with a command to schedule a job. Jobs run in their own remote tmux sessions and require tmux on the target host.';
    if (targets.length === 0) {
      hint = '尚未配置 SSH 目标。请先在设置 → SSH 远端 CLI 中添加目标。';
    } else if (counts.queued === 0 && counts.starting === 0 && counts.running === 0) {
      hint = 'No jobs are queued or running. Use submit to schedule a command, or list to inspect job history.';
    }
    return {
      policies: [...JOB_POLICIES],
      defaultPolicy: 'least-busy',
      targets,
      counts,
      jobsFile: this.jobsFile,
      loadedFromDisk: this.loadedFromDisk,
      lastLoadError: this.lastLoadError,
      lastPersistError: this.lastPersistError,
      hint,
    };
  }

  async submit(input) {
    await this.ready;
    this._assertAlive();
    const value = input && typeof input === 'object' ? input : {};
    let requestedCommand = null;
    if (Object.prototype.hasOwnProperty.call(value, 'command')) {
      if (typeof value.command !== 'string') throw new Error('command 必须是字符串。');
      const command = value.command.trim();
      if (command === '') throw new Error('command 不能为空。');
      if (command.length > JOB_COMMAND_MAX) throw new Error(`command 过长（上限 ${JOB_COMMAND_MAX} 个字符）。`);
      if (/[\r\n]/.test(command)) throw new Error('command 只能填写一行。');
      requestedCommand = command;
    }
    let pinnedTarget = null;
    if (value.target !== undefined && value.target !== null && String(value.target).trim() !== '') {
      pinnedTarget = String(value.target).trim();
      if (!this.service.targets.has(pinnedTarget)) {
        throw new Error(`未找到目标「${pinnedTarget}」。可用目标：${this.service.targetIds().join('、') || '无'}。`);
      }
    }
    const policy = value.policy === undefined ? 'least-busy' : String(value.policy);
    if (!JOB_POLICIES.includes(policy)) {
      throw new Error(`policy 必须是 ${JOB_POLICIES.join('、')} 之一。`);
    }
    const priority = integerIn(value.priority, 'priority', 0, 9, 0);
    const timeoutSec = integerIn(value.timeout_sec, 'timeout_sec', 0, MAX_TIMEOUT_SEC, 0);
    const maxRetries = integerIn(value.retries, 'retries', 0, MAX_RETRIES, 0);

    const id = this._newJobId();
    const job = {
      id,
      seq: this._seq++,
      requestedCommand,
      command: '',
      target: pinnedTarget,
      pinnedTarget,
      policy,
      priority,
      timeoutSec,
      maxRetries,
      attempts: 0,
      state: 'queued',
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
      updatedAt: Date.now(),
      exitCode: null,
      error: null,
      attemptHistory: [],
      output: new OutputBuffer(262144),
      toolCursor: 0,
      lastError: null,
      _runner: null,
      _timeoutTimer: null,
      _reattachTimer: null,
      _reattachFailures: 0,
      _abortReason: null,
      _targetConfig: null,
      _launchSeq: 0,
    };
    const availability = await this._loadAvailability();
    const eligible = pinnedTarget
      ? (this._targetEligible(availability.get(pinnedTarget), job) ? [availability.get(pinnedTarget)] : [])
      : [...availability.values()].filter(entry => this._targetEligible(entry, job));
    if (eligible.length === 0) {
      throw new Error(pinnedTarget
        ? `目标「${pinnedTarget}」尚不可用：需要已保存的 SSH 密码、主机、用户名，以及目标启动命令或显式 command。`
        : '没有可用目标：请先在设置 → SSH 远端 CLI 中配置目标并保存 SSH 密码。');
    }
    this.jobs.set(id, job);
    await this._persist();
    await this._schedule();
    const publicJob = this._publicJob(job);
    let hint = 'Job accepted. Use ssh_cluster read or wait with this id to follow its output and terminal state; use cancel to stop it.';
    if (job.state === 'queued') hint = 'Job queued. Use status to inspect worker capacity, or read/wait with this id to wait for it.';
    if (job.state === 'running' || job.state === 'starting') hint = 'Job accepted and assigned. Use read or wait with this id to follow output and state.';
    return { ...publicJob, hint };
  }

  async list(input) {
    await this.ready;
    this._assertAlive();
    const value = input && typeof input === 'object' ? input : {};
    let jobs = [...this.jobs.values()];
    if (value.state !== undefined) {
      if (!JOB_STATES.includes(value.state)) {
        throw new Error(`state 必须是 ${JOB_STATES.join('、')} 之一。`);
      }
      jobs = jobs.filter(job => job.state === value.state);
    }
    jobs.sort((left, right) => right.createdAt - left.createdAt || right.seq - left.seq);
    const total = jobs.length;
    const limit = integerIn(value.limit, 'limit', 1, 100, 20);
    jobs = jobs.slice(0, limit);
    const counts = this._counts();
    return {
      jobs: jobs.map(job => this._publicJob(job)),
      counts,
      total,
      hint: total === 0
        ? 'No jobs. Use submit to schedule one.'
        : 'Use read or wait with a job id to inspect its incremental output and final state.',
    };
  }

  /** UI snapshot: latest output tail and attempt history, without consuming the tool cursor. */
  async snapshot(jobId) {
    await this.ready;
    this._assertAlive();
    const job = this._getJob(jobId);
    return {
      ...this._publicJob(job, { withOutput: true }),
      attemptHistory: job.attemptHistory.map(entry => ({ ...entry })),
    };
  }

  async read(jobId, input, signal) {
    await this.ready;
    this._assertAlive();
    const job = this._getJob(jobId);
    if (!isTerminal(job) && job.output.total <= job.toolCursor) {
      const options = waitOptions(input, 8000, 800);
      const reason = await this._waitForJobActivity(job, {
        startTotal: job.output.total,
        maxWaitMs: options.maxWaitMs,
        idleMs: options.idleMs,
        signal,
      });
      return this._readResult(job, reason);
    }
    return this._readResult(job, isTerminal(job) ? job.state : 'buffered');
  }

  async wait(jobId, input, signal) {
    await this.ready;
    this._assertAlive();
    const job = this._getJob(jobId);
    const options = waitOptions(input, 30000, 800);
    let reason = job.state;
    if (!isTerminal(job)) reason = await this._waitForTerminal(job, options.maxWaitMs, signal);
    const result = this._readResult(job, reason);
    if (!isTerminal(job) && reason === 'timeout') {
      result.note = 'The wait timed out before the job finished. Call wait again, or use read to follow incremental output.';
    }
    return result;
  }

  async cancel(jobId) {
    await this.ready;
    this._assertAlive();
    const job = this._getJob(jobId);
    if (isTerminal(job)) {
      return { ...this._publicJob(job), canceled: false, note: `The job is already terminal (${job.state}).` };
    }
    if (job.state === 'queued') {
      const now = Date.now();
      job.state = 'canceled';
      job.finishedAt = now;
      job.updatedAt = now;
      job.error = '任务在排队时被取消。';
      job.lastError = job.error;
      this._trimTerminal();
      await this._persist();
      await this._schedule();
      return { ...this._publicJob(job), canceled: true, note: 'The queued job was canceled before it started.' };
    }
    await this._abortAttempt(job, 'canceled', '任务被取消。', true);
    return { ...this._publicJob(job), canceled: true, note: 'The job was canceled and its remote tmux session was terminated.' };
  }

  async retry(jobId) {
    await this.ready;
    this._assertAlive();
    const job = this._getJob(jobId);
    if (!isTerminal(job)) throw new Error('只能重试已结束的任务；运行中的任务请使用 cancel。');
    if (job._timeoutTimer) {
      clearTimeout(job._timeoutTimer);
      job._timeoutTimer = null;
    }
    if (job._reattachTimer) {
      clearTimeout(job._reattachTimer);
      job._reattachTimer = null;
    }
    job.state = 'queued';
    job.target = job.pinnedTarget || null;
    job.command = job.requestedCommand ?? '';
    job.exitCode = null;
    job.error = null;
    job.lastError = null;
    job.startedAt = null;
    job.finishedAt = null;
    job.updatedAt = Date.now();
    job._targetConfig = null;
    job._abortReason = null;
    job._reattachFailures = 0;
    await this._persist();
    await this._schedule();
    return { ...this._publicJob(job), hint: 'Job requeued as a new attempt. Use read or wait with this id to follow it.' };
  }

  async cleanup() {
    await this.ready;
    this._assertAlive();
    let removed = 0;
    for (const [id, job] of [...this.jobs]) {
      if (isTerminal(job)) {
        this.jobs.delete(id);
        removed += 1;
      }
    }
    await this._persist();
    return {
      removed,
      remaining: this.jobs.size,
      counts: this._counts(),
      hint: removed === 0 ? 'No terminal jobs to clean up.' : 'Terminal job records were removed. Remote logs under ~/.dsh-ssh-cli/jobs are kept on the target hosts.',
    };
  }

  async cancelJobsForTarget(targetId) {
    await this.ready;
    const affected = [...this.jobs.values()].filter(job => job.target === targetId || job.pinnedTarget === targetId);
    for (const job of affected) {
      if (isTerminal(job)) continue;
      if (job.state === 'queued') {
        job.state = 'canceled';
        job.finishedAt = Date.now();
        job.updatedAt = job.finishedAt;
        job.error = `目标「${targetId}」已删除，排队任务被取消。`;
        job.lastError = job.error;
        continue;
      }
      try {
        await this._abortAttempt(job, 'canceled', `目标「${targetId}」已删除，任务被取消。`, true);
      } catch {}
    }
    await this._persist();
    await this._schedule();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._clearTick();
    for (const job of this.jobs.values()) {
      if (job._timeoutTimer) {
        clearTimeout(job._timeoutTimer);
        job._timeoutTimer = null;
      }
      if (job._reattachTimer) {
        clearTimeout(job._reattachTimer);
        job._reattachTimer = null;
      }
      const handle = job._runner;
      job._runner = null;
      if (handle) this._closeHandle(handle);
    }
  }
}
