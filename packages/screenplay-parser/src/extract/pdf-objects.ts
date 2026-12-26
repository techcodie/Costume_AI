import { inflateSync } from 'node:zlib';

/**
 * JUST ENOUGH OF A PDF READER TO REACH ITS FONTS AND ITS PAGE STREAMS.
 *
 * pdfjs reads the text; it gives no way to the font files, whose tables say
 * what a glyph the text map leaves out stands for (font-tables.ts). This reads
 * objects, object streams and Flate streams, and nothing else. A file it does
 * not understand throws or yields nothing, and the caller keeps pdfjs's text.
 */
export class PdfName {
  constructor(readonly name: string) {}
}
export class PdfRef {
  constructor(readonly num: number, readonly gen: number) {}
}
/** A string is kept as printed, delimiters included, so it can be written back. */
export type PdfValue = null | boolean | number | string | PdfName | PdfRef | PdfValue[] | PdfDict;
export type PdfDict = Map<string, PdfValue>;

interface PdfObject { value: PdfValue; gen: number; from: number; to: number }

const SPACE = /[\0\t\n\f\r ]/;
const DELIMITER = /[()<>[\]{}/%\0\t\n\f\r ]/;
/** A stream that inflates past this is not a font or a page of a script. */
const MAX_STREAM_BYTES = 64 * 1024 * 1024;
const MAX_DEPTH = 40;

export const latin1 = (bytes: Uint8Array): string =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');

class Lexer {
  constructor(readonly text: string, public at: number) {}

  skipSpace(): void {
    for (;;) {
      const c = this.text[this.at];
      if (c === '%') while (this.at < this.text.length && !/[\r\n]/.test(this.text[this.at] ?? '')) this.at += 1;
      else if (c !== undefined && SPACE.test(c)) this.at += 1;
      else return;
    }
  }

  private word(from: number): string {
    let end = from;
    while (end < this.text.length && !DELIMITER.test(this.text[end] ?? '')) end += 1;
    this.at = end;
    return this.text.slice(from, end);
  }

  value(depth = 0): PdfValue {
    if (depth > MAX_DEPTH) throw new Error('PDF object nested too deeply');
    this.skipSpace();
    const { text } = this;
    const from = this.at;
    if (text.startsWith('<<', from)) {
      this.at += 2;
      const dict: PdfDict = new Map();
      for (;;) {
        this.skipSpace();
        if (text.startsWith('>>', this.at)) { this.at += 2; return dict; }
        const key = this.value(depth + 1);
        if (!(key instanceof PdfName)) throw new Error('PDF dictionary key is not a name');
        dict.set(key.name, this.value(depth + 1));
      }
    }
    if (text[from] === '[') {
      this.at += 1;
      const list: PdfValue[] = [];
      for (;;) {
        this.skipSpace();
        if (text[this.at] === ']') { this.at += 1; return list; }
        list.push(this.value(depth + 1));
      }
    }
    if (text[from] === '/') {
      return new PdfName(this.word(from + 1)
        .replace(/#([0-9a-fA-F]{2})/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))));
    }
    if (text[from] === '(') {
      let open = 0;
      let i = from;
      for (; i < text.length; i += 1) {
        if (text[i] === '\\') i += 1;
        else if (text[i] === '(') open += 1;
        else if (text[i] === ')') { open -= 1; if (open === 0) break; }
      }
      this.at = i + 1;
      return text.slice(from, i + 1);
    }
    if (text[from] === '<') {
      const end = text.indexOf('>', from);
      if (end < 0) throw new Error('PDF hex string does not end');
      this.at = end + 1;
      return text.slice(from, end + 1);
    }
    const word = this.word(from);
    if (word === '') throw new Error('PDF value expected');
    if (/^[+-]?[\d.]+$/.test(word)) {
      const ref = /^[\0\t\n\f\r ]+(\d{1,5})[\0\t\n\f\r ]+R(?![A-Za-z0-9])/.exec(text.slice(this.at, this.at + 24));
      if (ref === null || !/^\d+$/.test(word)) return Number(word);
      this.at += ref[0].length;
      return new PdfRef(Number(word), Number(ref[1]));
    }
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : word;
  }
}

const typeOf = (dict: PdfDict): string => {
  const type = dict.get('Type');
  return type instanceof PdfName ? type.name : '';
};

export class PdfObjects {
  private readonly objects = new Map<number, PdfObject>();
  readonly trailer: PdfDict = new Map();
  /** Where the file's own cross-reference starts, for an appended section to point back to. */
  readonly startXref: number;

  constructor(readonly bytes: Uint8Array) {
    const text = latin1(bytes);
    const objectStreams: PdfObject[] = [];
    // Read in file order, so a later revision of an object replaces an earlier one.
    const next = /(?:^|[\s>])(\d{1,8})\s+(\d{1,5})\s+obj\b|\btrailer\b/g;
    for (let m = next.exec(text); m !== null; m = next.exec(text)) {
      const lexer = new Lexer(text, next.lastIndex);
      let value: PdfValue;
      try { value = lexer.value(); } catch { continue; }
      if (m[1] === undefined) {
        if (value instanceof Map) for (const [k, v] of value) this.trailer.set(k, v);
        next.lastIndex = lexer.at;
        continue;
      }
      const object: PdfObject = { value, gen: Number(m[2]), from: -1, to: -1 };
      lexer.skipSpace();
      if (value instanceof Map && text.startsWith('stream', lexer.at)) {
        let from = lexer.at + 6;
        if (text[from] === '\r') from += 1;
        if (text[from] === '\n') from += 1;
        const length = value.get('Length');
        const stated = typeof length === 'number' && /^\s*endstream/.test(text.slice(from + length, from + length + 20));
        const end = stated ? from + length : text.indexOf('endstream', from);
        object.from = from;
        object.to = end < 0 ? text.length : end;
        lexer.at = object.to;
        if (typeOf(value) === 'ObjStm') objectStreams.push(object);
        if (typeOf(value) === 'XRef') for (const [k, v] of value) this.trailer.set(k, v);
      }
      this.objects.set(Number(m[1]), object);
      next.lastIndex = lexer.at;
    }
    if (!this.encrypted) for (const stream of objectStreams) this.unpack(stream);
    this.startXref = Number(/startxref\s+(\d+)/.exec(text.slice(Math.max(0, text.lastIndexOf('startxref'))))?.[1] ?? 0);
  }

  get encrypted(): boolean { return this.trailer.has('Encrypt'); }

  /** One past the highest object number in use. */
  get nextNumber(): number {
    const size = this.trailer.get('Size');
    let next = typeof size === 'number' ? size : 0;
    for (const num of this.objects.keys()) next = Math.max(next, num + 1);
    return next;
  }

  private unpack(stream: PdfObject): void {
    const bytes = this.decode(stream);
    if (bytes === null || !(stream.value instanceof Map)) return;
    const text = latin1(bytes);
    const first = Number(this.get(stream.value.get('First')) ?? 0);
    const header = text.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i + 1 < header.length; i += 2) {
      const num = header[i] ?? -1;
      if (this.objects.has(num)) continue;
      try {
        this.objects.set(num, { value: new Lexer(text, first + (header[i + 1] ?? 0)).value(), gen: 0, from: -1, to: -1 });
      } catch { /* one unreadable object does not cost the rest */ }
    }
  }

  private decode(object: PdfObject): Uint8Array | null {
    if (object.from < 0 || !(object.value instanceof Map)) return null;
    const raw = this.bytes.subarray(object.from, object.to);
    const filter = this.get(object.value.get('Filter'));
    const only = Array.isArray(filter) ? (filter.length > 1 ? undefined : this.get(filter[0])) : filter;
    if (only === null) return raw;
    if (!(only instanceof PdfName) || !/^(FlateDecode|Fl)$/.test(only.name) || object.value.has('DecodeParms')) return null;
    try { return inflateSync(raw, { finishFlush: 2, maxOutputLength: MAX_STREAM_BYTES }); } catch { return null; }
  }

  /** The value itself, through any chain of references. */
  get(value: PdfValue | undefined): PdfValue {
    let v = value ?? null;
    for (let i = 0; v instanceof PdfRef && i < 20; i += 1) v = this.objects.get(v.num)?.value ?? null;
    return v instanceof PdfRef ? null : v;
  }

  dict(value: PdfValue | undefined): PdfDict | null {
    const v = this.get(value);
    return v instanceof Map ? v : null;
  }

  name(value: PdfValue | undefined): string {
    const v = this.get(value);
    return v instanceof PdfName ? v.name : '';
  }

  stream(value: PdfValue | undefined): Uint8Array | null {
    const object = value instanceof PdfRef ? this.objects.get(value.num) : undefined;
    return object === undefined ? null : this.decode(object);
  }

  /** Every dictionary with its object number and generation. */
  *dictionaries(): Generator<{ num: number; gen: number; dict: PdfDict }> {
    for (const [num, { value, gen }] of this.objects) if (value instanceof Map) yield { num, gen, dict: value };
  }

  /** The pages in reading order. */
  pages(): PdfDict[] {
    const out: PdfDict[] = [];
    const walk = (value: PdfValue | undefined, depth: number): void => {
      const node = this.dict(value);
      if (node === null || depth > MAX_DEPTH) return;
      const kids = this.get(node.get('Kids'));
      if (Array.isArray(kids)) for (const kid of kids) walk(kid, depth + 1);
      else out.push(node);
    };
    walk(this.dict(this.trailer.get('Root'))?.get('Pages'), 0);
    return out;
  }

  /** A page's drawing instructions, or '' when any part of them cannot be read. */
  contents(page: PdfDict): string {
    const own = page.get('Contents');
    const list = this.get(own);
    const parts = (Array.isArray(list) ? list : [own ?? null]).map((part) => this.stream(part));
    return parts.includes(null) ? '' : parts.map((part) => (part === null ? '' : latin1(part))).join('\n');
  }
}

export function writeValue(value: PdfValue): string {
  if (value instanceof PdfName) {
    return `/${value.name.replace(/[^A-Za-z0-9+\-_.*]/g, (c) => `#${c.charCodeAt(0).toString(16).padStart(2, '0')}`)}`;
  }
  if (value instanceof PdfRef) return `${value.num} ${value.gen} R`;
  if (Array.isArray(value)) return `[${value.map(writeValue).join(' ')}]`;
  if (value instanceof Map) return `<<${[...value].map(([k, v]) => `${writeValue(new PdfName(k))} ${writeValue(v)}`).join(' ')}>>`;
  return String(value);
}

/**
 * The file with objects added or replaced, as an incremental update: the
 * original bytes, the new objects, and a cross-reference that points back.
 */
export function appendObjects(pdf: PdfObjects, objects: readonly { num: number; gen: number; body: string }[]): Uint8Array {
  let at = pdf.bytes.length + 1;
  let xref = 'xref\n';
  let body = '\n';
  let size = pdf.nextNumber;
  for (const { num, gen, body: object } of [...objects].sort((a, b) => a.num - b.num)) {
    const text = `${num} ${gen} obj\n${object}\nendobj\n`;
    xref += `${num} 1\n${String(at).padStart(10, '0')} ${String(gen).padStart(5, '0')} n \n`;
    body += text;
    at += text.length;
    size = Math.max(size, num + 1);
  }
  const root = writeValue(pdf.trailer.get('Root') ?? null);
  const tail = `${xref}trailer\n<</Size ${size}/Root ${root}/Prev ${pdf.startXref}>>\nstartxref\n${at}\n%%EOF\n`;
  return new Uint8Array(Buffer.concat([pdf.bytes, Buffer.from(body + tail, 'latin1')]));
}
