/**
 * WAV, AS MUCH OF IT AS THE VOICE NEEDS — Groq's Orpheus answers in WAV only and reads at most 200 characters a
 * request (speech/provider.ts), so a longer piece of an answer is several answers joined into one clip.
 *
 * A WAV file is a RIFF container: "RIFF", a size, "WAVE", then chunks, each a four-letter id and a little-endian size.
 * The two that matter are "fmt " (how the samples are laid out) and "data" (the samples). Joining two clips with the
 * same "fmt " is their "data" one after the other under a new header; clips laid out differently are never joined.
 *
 * A streamed WAV may not know its own length when its header is written, and says 0 or 0xFFFFFFFF for "data": then
 * everything after the data header is taken as the samples. No other chunk is copied (a LIST of tags says nothing
 * a voice needs).
 */

const ascii = (bytes: Uint8Array, at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4));
const u32 = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16) | ((bytes[at + 3] ?? 0) << 24)) >>> 0;

function putU32(out: Uint8Array, at: number, v: number): void {
  out[at] = v & 0xff;
  out[at + 1] = (v >>> 8) & 0xff;
  out[at + 2] = (v >>> 16) & 0xff;
  out[at + 3] = (v >>> 24) & 0xff;
}

/** Whether bytes are a RIFF WAVE file. */
export function isWav(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && ascii(bytes, 0) === 'RIFF' && ascii(bytes, 8) === 'WAVE';
}

export interface WavParts { fmt: Uint8Array; data: Uint8Array }

/** A WAV's "fmt " chunk body and its samples, or null when it is not a WAV this can read. */
export function wavParts(bytes: Uint8Array): WavParts | null {
  if (!isWav(bytes)) return null;
  let fmt: Uint8Array | null = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = ascii(bytes, at);
    const size = u32(bytes, at + 4);
    const body = at + 8;
    if (id === 'data') {
      if (fmt === null) return null;
      // A streamed file's "unknown" length, or one longer than what arrived: everything that arrived.
      const end = size === 0 || size === 0xffffffff || body + size > bytes.length ? bytes.length : body + size;
      return { fmt, data: bytes.subarray(body, end) };
    }
    if (body + size > bytes.length) return null;
    if (id === 'fmt ') fmt = bytes.subarray(body, body + size);
    // Chunks are padded to an even length.
    at = body + size + (size % 2);
  }
  return null;
}

/** A WAV file from one "fmt " body and samples. */
export function wavOf(fmt: Uint8Array, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + 8 + fmt.length + 8 + data.length);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  putU32(out, 4, out.length - 8);
  out.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  out.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
  putU32(out, 16, fmt.length);
  out.set(fmt, 20);
  const d = 20 + fmt.length;
  out.set([0x64, 0x61, 0x74, 0x61], d); // data
  putU32(out, d + 4, data.length);
  out.set(data, d + 8);
  return out;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Clips one after another as one WAV, or null when one is not a WAV or they are laid out differently. */
export function joinWav(clips: readonly Uint8Array[]): Uint8Array | null {
  const parts: WavParts[] = [];
  for (const c of clips) {
    const p = wavParts(c);
    if (p === null) return null;
    parts.push(p);
  }
  const [first] = parts;
  if (first === undefined) return null;
  if (!parts.every((p) => sameBytes(p.fmt, first.fmt))) return null;
  const data = new Uint8Array(parts.reduce((n, p) => n + p.data.length, 0));
  let at = 0;
  for (const p of parts) {
    data.set(p.data, at);
    at += p.data.length;
  }
  return wavOf(first.fmt, data);
}

/** `ms` milliseconds of silence as 16-bit mono PCM at 24 kHz, the fake's answer and a test's stand-in clip. */
export function silentWav(ms: number): Uint8Array {
  const rate = 24_000;
  const fmt = new Uint8Array(16);
  fmt.set([1, 0, 1, 0], 0); // PCM, one channel
  putU32(fmt, 4, rate);
  putU32(fmt, 8, rate * 2); // bytes a second
  fmt.set([2, 0, 16, 0], 12); // two bytes a frame, sixteen bits a sample
  return wavOf(fmt, new Uint8Array(Math.max(2, Math.round((rate * ms) / 1000) * 2)));
}
