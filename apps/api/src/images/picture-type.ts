/**
 * WHAT A PICTURE'S BYTES ARE, AND HOW BIG — read from the bytes themselves.
 *
 * OpenAI's image API sends PNG; Cloudflare's FLUX sends JPEG. Storing either
 * under a type nobody checked is how a JPEG gets served as `image/png`, so the
 * type and the size come from the signature and the header, never from which
 * service was asked. Zero dependencies: PNG's IHDR (png.ts) and JPEG's
 * start-of-frame segment.
 */
import { pngSize } from './png.js';

/** `image/png`, `image/jpeg`, or null for anything else. */
export function pictureType(bytes: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

/**
 * Width and height of a baseline or progressive JPEG, from its first
 * start-of-frame marker (SOF0–SOF15 except DHT C4, JPG C8 and DAC CC), or null.
 */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (pictureType(bytes) !== 'image/jpeg') return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    // Fill bytes and stand-alone markers carry no length.
    if (marker === 0xff) { at += 1; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (length < 2) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = ((bytes[at + 5] ?? 0) << 8) | (bytes[at + 6] ?? 0);
      const width = ((bytes[at + 7] ?? 0) << 8) | (bytes[at + 8] ?? 0);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    at += 2 + length;
  }
  return null;
}

/** A PNG's or a JPEG's width and height, or null when the bytes are neither. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | null {
  return pngSize(bytes) ?? jpegSize(bytes);
}

/** The file ending for a picture type, for the name a person downloads it under. */
export const extensionFor = (type: 'image/png' | 'image/jpeg'): string => (type === 'image/png' ? 'png' : 'jpg');
