/**
 * A ZIP FILE, WRITTEN BY HAND — Update 5, Prompt 16c. No dependency: the
 * format needed here is small (APPNOTE.TXT 6.3.10, PKWARE):
 *
 *   for each entry   local file header (30 bytes + name) · the data
 *   then             the central directory: one header per entry (46 bytes + name)
 *   then             the end of central directory record (22 bytes)
 *
 * Text (the JSON tables, the manifest) is DEFLATEd (method 8); stored files
 * — pictures, PDFs, video, already compressed — are STOREd (method 0). The
 * CRC-32 is zlib's. Names are UTF-8 (general purpose flag bit 11).
 *
 * NO ZIP64: an archive over 4 GiB, or with 65,535 entries or more, is refused
 * with ZipTooLarge rather than written wrong. The export says so and fails
 * visibly (org/jobs.ts); the build log records the limit.
 */
import { crc32, deflateRawSync } from 'node:zlib';

const MAX_32 = 0xffffffff;
const MAX_ENTRIES = 0xffff;

export class ZipTooLarge extends Error {
  constructor(what: string) {
    super(`The export is too large for one zip file (${what}).`);
    this.name = 'ZipTooLarge';
  }
}

interface Entry { name: Buffer; crc: number; compressed: number; size: number; method: 0 | 8; offset: number }

/** DOS time and date for the entries: the moment the zip was built, in UTC. */
function dosStamp(at: Date): { time: number; date: number } {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | Math.floor(at.getUTCSeconds() / 2);
  const date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  return { time, date };
}

export class ZipWriter {
  private readonly chunks: Buffer[] = [];
  private readonly entries: Entry[] = [];
  private offset = 0;
  private readonly stamp: { time: number; date: number };

  constructor(at: Date = new Date()) {
    this.stamp = dosStamp(at);
  }

  /** Bytes written so far. */
  get size(): number { return this.offset; }

  add(name: string, data: Uint8Array, compress: boolean): void {
    if (this.entries.length + 1 >= MAX_ENTRIES) throw new ZipTooLarge(`more than ${MAX_ENTRIES - 1} entries`);
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const body = compress ? deflateRawSync(raw) : raw;
    const method: 0 | 8 = compress ? 8 : 0;
    if (raw.length > MAX_32 || this.offset + 30 + nameBytes.length + body.length > MAX_32) throw new ZipTooLarge('over 4 GiB');
    const crc = crc32(raw);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);                 // version needed: 2.0
    header.writeUInt16LE(0x0800, 6);             // UTF-8 names
    header.writeUInt16LE(method, 8);
    header.writeUInt16LE(this.stamp.time, 10);
    header.writeUInt16LE(this.stamp.date, 12);
    header.writeUInt32LE(crc >>> 0, 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    header.writeUInt16LE(0, 28);                 // no extra field
    this.entries.push({ name: nameBytes, crc: crc >>> 0, compressed: body.length, size: raw.length, method, offset: this.offset });
    this.chunks.push(header, nameBytes, body);
    this.offset += header.length + nameBytes.length + body.length;
  }

  /** The finished archive. */
  finish(): Buffer {
    const start = this.offset;
    const central: Buffer[] = [];
    let length = 0;
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(20, 4);                    // made by: 2.0
      h.writeUInt16LE(20, 6);                    // needed: 2.0
      h.writeUInt16LE(0x0800, 8);
      h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(this.stamp.time, 12);
      h.writeUInt16LE(this.stamp.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.compressed, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.name.length, 28);
      h.writeUInt16LE(0, 30);                    // extra
      h.writeUInt16LE(0, 32);                    // comment
      h.writeUInt16LE(0, 34);                    // disk
      h.writeUInt16LE(0, 36);                    // internal attributes
      h.writeUInt32LE(0, 38);                    // external attributes
      h.writeUInt32LE(e.offset, 42);
      central.push(h, e.name);
      length += h.length + e.name.length;
    }
    if (start + length > MAX_32) throw new ZipTooLarge('over 4 GiB');
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(length, 12);
    end.writeUInt32LE(start, 16);
    end.writeUInt16LE(0, 20);
    return Buffer.concat([...this.chunks, ...central, end]);
  }
}

/** Read every entry back (for the tests, and nothing else): name → bytes, inflated. */
export async function readZip(zip: Buffer): Promise<Map<string, Buffer>> {
  const { inflateRawSync } = await import('node:zlib');
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip: no end of central directory');
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i += 1) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const method = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const compressed = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const extra = zip.readUInt16LE(p + 30);
    const comment = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLength).toString('utf8');
    const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const body = zip.subarray(dataStart, dataStart + compressed);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    if ((crc32(data) >>> 0) !== crc) throw new Error(`crc mismatch for ${name}`);
    out.set(name, data);
    p += 46 + nameLength + extra + comment;
  }
  return out;
}
