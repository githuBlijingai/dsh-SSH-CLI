import { timingSafeEqual } from 'node:crypto';
import ssh2 from 'ssh2';

const { Server, utils } = ssh2;

function safeEqual(actual, expected) {
  const a = Buffer.from(String(actual));
  const b = Buffer.from(String(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A tiny password-authenticated SSH server with a deterministic fake vendor CLI. */
export class FakeSshServer {
  constructor({ username = 'tester', password = 'test-secret' } = {}) {
    this.username = username;
    this.password = password;
    this.hostKey = utils.generateKeyPairSync('ed25519').private;
    this.clients = new Set();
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
          this._runFakeCli(stream);
        });
      });
    });
  }

  _runFakeCli(stream) {
    let launched = false;
    let buffer = '';
    let lastWasCr = false;
    const timers = new Set();
    let closed = false;

    const later = (ms, callback) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!closed) callback();
      }, ms);
      timers.add(timer);
    };

    const write = text => {
      if (!closed) stream.write(text);
    };

    const processLine = line => {
      if (!launched) {
        launched = true;
        write('fake-cli ready\r\nfake-cli$ ');
        return;
      }
      if (line === '') {
        write('fake-cli$ ');
      } else if (line === 'slow') {
        write('slow-start\r\n');
        later(350, () => write('slow-middle\r\n'));
        later(1250, () => write('slow-end\r\nfake-cli$ '));
      } else if (line === 'exit') {
        write('bye\r\n');
        stream.exit(0);
        stream.end();
      } else {
        write(`echo: ${line}\r\nfake-cli$ `);
      }
    };

    stream.on('data', chunk => {
      const text = chunk.toString('utf8');
      for (const character of text) {
        if (character === '\x03') {
          buffer = '';
          write('^C\r\nfake-cli$ ');
          lastWasCr = false;
          continue;
        }
        if (character === '\r' || character === '\n') {
          if (character === '\n' && lastWasCr) {
            lastWasCr = false;
            continue;
          }
          const line = buffer;
          buffer = '';
          lastWasCr = character === '\r';
          write('\r\n');
          processLine(line);
          continue;
        }
        lastWasCr = false;
        if (character === '\x7f') {
          if (buffer.length > 0) {
            buffer = buffer.slice(0, -1);
            write('\b \b');
          }
          continue;
        }
        if (character >= ' ') {
          buffer += character;
          write(character);
        }
      }
    });

    stream.on('close', () => {
      closed = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    });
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
    for (const client of this.clients) client.end();
    await new Promise(resolve => this.server.close(() => resolve()));
  }
}
