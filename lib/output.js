const CSI = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const OTHER_ESCAPE = /\x1b[@-_]/g;

function incompleteEscape(tail) {
  if (tail === '\x1b') return true;
  if (tail.startsWith('\x1b[')) return !/^\x1b\[[0-?]*[ -/]*[@-~]/.test(tail);
  if (tail.startsWith('\x1b]')) return !/^\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/.test(tail);
  if (/^\x1b[()][0-9A-Za-z]?$/.test(tail)) return true;
  return false;
}

/**
 * Bounded, ANSI-cleaned output history. Text offsets are absolute character
 * counts so different readers (UI tail and tool cursor) do not steal output
 * from one another.
 */
export class OutputBuffer {
  constructor(maxText = 131072) {
    this.maxText = maxText;
    this.tail = '';
    this.total = 0;
    this.base = 0;
    this.pending = '';
  }

  clear() {
    this.tail = '';
    this.total = 0;
    this.base = 0;
    this.pending = '';
  }

  append(text) {
    if (typeof text !== 'string' || text === '') return;
    let value = this.pending + text;
    this.pending = '';

    const lastEscape = value.lastIndexOf('\x1b');
    if (lastEscape !== -1) {
      const tail = value.slice(lastEscape);
      if (incompleteEscape(tail)) {
        this.pending = tail;
        value = value.slice(0, lastEscape);
      }
    }

    value = value
      .replace(OSC, '')
      .replace(CSI, '')
      .replace(OTHER_ESCAPE, '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '')
      .replace(/\x08/g, '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
    if (value === '') return;

    this.total += value.length;
    this.tail = (this.tail + value).slice(-this.maxText);
    this.base = Math.max(0, this.total - this.tail.length);
  }

  latest(maxChars = 6000) {
    return this.tail.slice(-maxChars);
  }

  readSince(cursor) {
    const requested = Number.isFinite(cursor) ? Math.max(0, Math.min(cursor, this.total)) : 0;
    const lost = requested < this.base;
    const start = Math.max(requested, this.base) - this.base;
    return { text: this.tail.slice(start), lost };
  }
}
