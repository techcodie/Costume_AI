/**
 * READ A .ZIP IN THE BROWSER, WITH NO DEPENDENCY.
 *
 * Cast photos arrive as a zip: a casting director, or a teacher, sends one
 * folder of headshots per production. Unzipping first is a step a person
 * should not need, and a zip library is a dependency for something the
 * platform already does — `DecompressionStream('deflate-raw')` inflates the
 * entries, and the container itself is a few fixed-size headers.
 *
 * What it reads: the central directory (the zip's own list of what it holds),
 * each entry's local header for where its bytes start, and stored (0) or
 * deflated (8) entries. What it refuses, by name rather than by guessing:
 * ZIP64 (a zip too large for the 32-bit fields), encrypted entries, other
 * compression methods, an entry over the per-file limit, an entry whose bytes
 * do not inflate to the size and checksum its header promises.
 *
 * Folders and macOS's own bookkeeping (`__MACOSX/`, `._name`, `.DS_Store`) are
 * not files anybody put in, so they are left out without a word; everything
 * else that is left out is listed with the reason.
 */

export interface ZipEntry { /** The path inside the zip, as written there. */ name: string; bytes: Uint8Array<ArrayBuffer> }
export interface ZipSkip { name: string; reason: string }
export interface ZipRead { entries: ZipEntry[]; skipped: ZipSkip[] }

export const ZIP_LIMITS = {
  /** Entries in one zip. A cast is tens of people; a thousand is not a cast. */
  entries: 1000,
  /** One entry, inflated. The same ceiling as an uploaded image. */
  entryBytes: 25 * 1024 * 1024,
  /** Everything in one zip, inflated — the guard against a zip that inflates to fill memory. */
  totalBytes: 400 * 1024 * 1024,
} as const;

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

let CRC_TABLE: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (CRC_TABLE === null) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = (CRC_TABLE[(crc ^ b) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Inflate raw deflate, refusing anything that would come out larger than the header said. */
async function inflateRaw(data: Uint8Array, expected: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  writer.write(new Uint8Array(data)).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = stream.readable.getReader();
  const out = new Uint8Array(expected);
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (n + value.length > expected) { await reader.cancel().catch(() => undefined); return null; }
      out.set(value, n);
      n += value.length;
    }
  } catch {
    return null;
  }
  return n === expected ? out : null;
}

/** Folders and the files macOS adds to a zip on its own — never something a person chose. */
function isBookkeeping(name: string): boolean {
  if (name.endsWith('/')) return true;
  if (name.startsWith('__MACOSX/')) return true;
  const base = name.split('/').pop() ?? name;
  return base.startsWith('.');
}

export async function readZip(input: ArrayBuffer | Uint8Array, limits: { entries: number; entryBytes: number; totalBytes: number } = ZIP_LIMITS): Promise<ZipRead | { error: string }> {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const damaged = { error: 'This is not a .zip file, or it is damaged.' };

  // The end-of-central-directory record: 22 bytes, then a comment of up to 65,535.
  let eocd = -1;
  for (let p = u8.length - 22; p >= Math.max(0, u8.length - 22 - 0xffff); p -= 1) {
    if (dv.getUint32(p, true) === EOCD) { eocd = p; break; }
  }
  if (eocd < 0) return damaged;
  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    return { error: 'This .zip is too large to open here. Unzip it and choose the folder instead.' };
  }
  if (cdOffset + cdSize > u8.length) return damaged;
  if (count > limits.entries) return { error: `This .zip holds ${count} files; up to ${limits.entries} can be opened here.` };

  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];
  const skipped: ZipSkip[] = [];
  let total = 0;
  let p = cdOffset;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== CENTRAL) return damaged;
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localAt = dv.getUint32(p + 42, true);
    if (p + 46 + nameLen > u8.length) return damaged;
    const name = decoder.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    if (isBookkeeping(name)) continue;
    if ((flags & 1) !== 0) { skipped.push({ name, reason: 'is password-protected' }); continue; }
    if (method !== 0 && method !== 8) { skipped.push({ name, reason: 'is compressed in a way this page cannot open' }); continue; }
    if (usize > limits.entryBytes) { skipped.push({ name, reason: `is larger than ${Math.round(limits.entryBytes / 1024 / 1024)} MB` }); continue; }
    if (total + usize > limits.totalBytes) { skipped.push({ name, reason: `would take the zip past ${Math.round(limits.totalBytes / 1024 / 1024)} MB` }); continue; }

    if (localAt + 30 > u8.length || dv.getUint32(localAt, true) !== LOCAL) { skipped.push({ name, reason: 'is damaged' }); continue; }
    const start = localAt + 30 + dv.getUint16(localAt + 26, true) + dv.getUint16(localAt + 28, true);
    if (start + csize > u8.length) { skipped.push({ name, reason: 'is damaged' }); continue; }
    const data = u8.subarray(start, start + csize);
    const bytes = method === 0 ? (csize === usize ? data.slice() : null) : await inflateRaw(data, usize);
    if (bytes === null || crc32(bytes) !== crc) { skipped.push({ name, reason: 'is damaged' }); continue; }
    total += usize;
    entries.push({ name, bytes });
  }
  return { entries, skipped };
}
