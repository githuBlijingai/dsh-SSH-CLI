import { timingSafeEqual } from 'node:crypto';
import ssh2 from 'ssh2';
import { NO_TMUX_MARKER } from '../lib/tmux.js';

const { Server, utils } = ssh2;

function safeEqual(actual, expected) {
  const a = Buffer.from(String(actual));
  const b = Buffer.from(String(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** In-memory fake vendor CLI; may outlive an SSH channel when persistent. */
class FakeCliEngine {
  constructor({ persistent = false, onExit = () => {} } = {}) {
    this.persistent = persistent;
    this.onExit = onExit;
    this.launched = false;
    this.closed = false;
    this.buffer = '';
    this.lastWasCr = false;
    this.log = '';
    this.timers = new Set();
    this.attached = null;
  }

  attach(stream) {
    this.attached = stream;
    stream.on('data', chunk => this.feed(chunk.toString('utf8')));
    stream.on('close', () => {
      if (this.attached === stream) this.attached = null;
      if (!this.persistent) this.destroy();
    });
    stream.on('error', () => {});
  }

  write(text) {
    if (this.closed) return;
    this.log = (this.log + text).slice(-1024 * 1024);
    if (this.attached) {
      try {
        this.attached.write(text);
      } catch {}
    }
  }

  launch() {
    if (this.closed) return;
    this.launched = true;
    this.write('fake-cli ready\r\nfake-cli$ ');
  }

  later(ms, callback) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.closed) callback();
    }, ms);
    this.timers.add(timer);
  }

  processLine(line) {
    if (!this.launched) {
      this.launched = true;
      this.write('fake-cli ready\r\nfake-cli$ ');
      return;
    }
    if (line === '') {
      this.write('fake-cli$ ');
    } else if (line === 'slow') {
      this.write('slow-start\r\n');
      this.later(350, () => this.write('slow-middle\r\n'));
      this.later(1250, () => this.write('slow-end\r\nfake-cli$ '));
    } else if (line === 'exit') {
      this.closeFromCli();
    } else {
      this.write(`echo: ${line}\r\nfake-cli$ `);
    }
  }

  feed(text) {
    for (const character of text) {
      if (character === '\x03') {
        this.buffer = '';
        this.write('^C\r\nfake-cli$ ');
        this.lastWasCr = false;
        continue;
      }
      if (character === '\r' || character === '\n') {
        if (character === '\n' && this.lastWasCr) {
          this.lastWasCr = false;
          continue;
        }
        const line = this.buffer;
        this.buffer = '';
        this.lastWasCr = character === '\r';
        this.write('\r\n');
        this.processLine(line);
        continue;
      }
      this.lastWasCr = false;
      if (character === '\x7f') {
        if (this.buffer.length > 0) {
          this.buffer = this.buffer.slice(0, -1);
          this.write('\b \b');
        }
        continue;
      }
      if (character >= ' ') {
        this.buffer += character;
        this.write(character);
      }
    }
  }

  closeFromCli() {
    if (this.closed) return;
    this.write('bye\r\n');
    this.closed = true;
    this.clearTimers();
    const stream = this.attached;
    this.attached = null;
    if (stream) {
      try {
        stream.exit(0);
        stream.end();
      } catch {}
    }
    if (this.persistent) this.onExit(this);
  }

  terminate() {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    const stream = this.attached;
    this.attached = null;
    if (stream) {
      try {
        stream.exit(0);
        stream.end();
      } catch {}
    }
    if (this.persistent) this.onExit(this);
  }

  destroy() {
    this.closed = true;
    this.clearTimers();
    this.attached = null;
  }

  clearTimers() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}

/** A tiny password-authenticated SSH server with a deterministic fake vendor CLI. */
export class FakeSshServer {
  constructor({ username = 'tester', password = 'test-secret', tmuxAvailable = true } = {}) {
    this.username = username;
    this.password = password;
    this.tmuxAvailable = tmuxAvailable;
    this.hostKey = utils.generateKeyPairSync('ed25519').private;
    this.clients = new Set();
    this.persistentSessions = new Map();
    this.server = new Server({ hostKeys: [this.hostKey] }, client => this._handle(client));
    this.port = 0;
  }

  _handle(client) {
    this.clients.add(client);
    client.on('close', () => this.clients.delete(client));
    client.on('error', () => {});

    client.on('authentication', context => {
      if (context.method !== 'password') {
        context.reject(['password']);
        return;
      }
      if (safeEqual(context.username, this.username) && safeEqual(context.password, this.password)) {
        context.accept();
      } else {
        context.reject(['password']);
      }
    });

    client.on('ready', () => {
      client.on('session', accept => {
        const session = accept();
        session.on('pty', (acceptPty, rejectPty) => {
          if (acceptPty) acceptPty();
          else rejectPty?.();
        });
        session.on('window-change', (acceptChange) => {
          acceptChange?.();
        });
        session.on('shell', acceptShell => {
          const stream = acceptShell();
          const engine = new FakeCliEngine({ persistent: false });
          engine.attach(stream);
        });
        session.on('exec', (acceptExec, _rejectExec, info) => {
          const stream = acceptExec();
          this._handleExec(stream, String(info?.command || ''));
        });
      });
    });
  }

  _handleExec(stream, command) {
    const attach = command.match(/^# __DSH_SSH_CLI_TMUX__:([a-z0-9-]+)/m);
    if (attach) {
      const targetId = attach[1];
      if (!this.tmuxAvailable) {
        stream.write(`\n${NO_TMUX_MARKER}\n`);
        stream.exit(127);
        stream.end();
        return;
      }
      let engine = this.persistentSessions.get(targetId);
      if (engine && !engine.closed) {
        stream.write('\n');
        stream.write(engine.log.slice(-65536));
        stream.write('\n');
        engine.attach(stream);
      } else {
        engine = new FakeCliEngine({
          persistent: true,
          onExit: current => {
            if (this.persistentSessions.get(targetId) === current) this.persistentSessions.delete(targetId);
          },
        });
        this.persistentSessions.set(targetId, engine);
        engine.attach(stream);
        engine.launch();
      }
      return;
    }
    const terminate = command.match(/^# __DSH_SSH_CLI_TMUX_TERMINATE__:([a-z0-9-]+)/m);
    if (terminate) {
      const engine = this.persistentSessions.get(terminate[1]);
      if (engine) engine.terminate();
      stream.exit(0);
      stream.end();
      return;
    }
    stream.exit(0);
    stream.end();
  }

  async listen(port = 0, host = '127.0.0.1') {
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, host, () => {
        this.server.off('error', reject);
        this.port = this.server.address().port;
        resolve();
      });
    });
    return this.port;
  }

  async close() {
    for (const engine of this.persistentSessions.values()) engine.terminate();
    this.persistentSessions.clear();
    for (const client of this.clients) client.end();
    await new Promise(resolve => this.server.close(() => resolve()));
  }
}
