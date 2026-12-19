/**
 * THE RECORDER'S REFUSALS, as pure functions so each is unit-tested.
 *
 * - No video inside the repository. Media is never committed here, and a file
 *   that is never written into the tree cannot be staged by accident.
 * - No recording against a remote site without saying so: a tour adds a
 *   script, a book and a board to the signed-in account.
 * - No grey-padded video: if Chrome's frames are smaller than the video,
 *   Playwright pads them rather than scaling, and the result looks broken.
 */
import path from 'node:path';

import type { Size } from './formats';

/** A path inside the repository, or the repository itself, is refused. `realpath` resolves symlinks where it can. */
export function outputDirProblem(repoRoot: string, out: string, realpath: (p: string) => string = (p) => p): string | null {
  if (out.trim() === '') return 'no output folder given';
  const root = realpath(path.resolve(repoRoot));
  const target = realpath(path.resolve(out));
  const rel = path.relative(root, target);
  // '..' exactly or '../…' climbs out; a folder merely NAMED '..videos' is still inside.
  const inside = rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
  return inside
    ? `${target} is inside the repository (${root}). Videos, cookies and tokens live outside it: pass --out somewhere else, e.g. ~/costume-promo-videos`
    : null;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Only a local app without `--allow-remote`. A remote one must be https,
 * because the recorder signs in and a session cookie is not sent in the clear.
 */
export function baseUrlProblem(raw: string, allowRemote: boolean): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return `${raw} is not a URL`;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return `${raw}: only http or https`;
  if (url.username !== '' || url.password !== '') return 'put the sign-in in PROMO_EMAIL and PROMO_PASSWORD, never in the URL';
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return `${raw}: give the site's origin only; a tour names its own pages`;
  if (LOCAL_HOSTS.has(url.hostname)) return null;
  if (!allowRemote) {
    return `${url.host} is not this machine. A tour adds a sample script, book and board to the signed-in account: `
      + 'use a separate promo account and pass --allow-remote to record a live site';
  }
  if (url.protocol !== 'https:') return `${url.host}: a remote site must be https, because the recorder signs in`;
  return null;
}

/**
 * The pixel size a JPEG says it is, from its SOF0, SOF1 or SOF2 marker (the
 * baseline, extended and progressive frames Chrome writes), or null for
 * anything that is not a JPEG with one of those.
 */
export function jpegSize(bytes: Uint8Array): Size | null {
  const at = (i: number): number => bytes[i] ?? -1;
  if (at(0) !== 0xff || at(1) !== 0xd8) return null;
  let p = 2;
  while (p + 3 < bytes.length) {
    if (at(p) !== 0xff) return null;
    const marker = at(p + 1);
    if (marker === 0xff) { p += 1; continue; }
    // Markers without a length: TEM and the restart markers.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue; }
    // End of image, or the scan began before any frame header: no size here.
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (at(p + 2) << 8) | at(p + 3);
    if (length < 2) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (p + 8 >= bytes.length) return null;
      const height = (at(p + 5) << 8) | at(p + 6);
      const width = (at(p + 7) << 8) | at(p + 8);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    p += 2 + length;
  }
  return null;
}

/** Why the first frame means the video would be wrong, or null when it is right. */
export function frameProblem(frame: Size | null, video: Size): string | null {
  if (frame === null) return 'the first frame from the browser was not a JPEG the recorder can read';
  if (frame.width < video.width || frame.height < video.height) {
    return `the browser sends ${frame.width}x${frame.height} frames for a ${video.width}x${video.height} video. `
      + 'Playwright would pad them with grey rather than scale them, so this format cannot be recorded this way '
      + '(see "Resolution" in scripts/promo/README.md)';
  }
  return null;
}

/** "scene-studio-reel-20261219T031502Z" — sorts by time, says what it is, and never collides within a second. */
export function videoBaseName(tourId: string, format: string, at: Date): string {
  if (!/^[a-z0-9-]+$/.test(tourId) || !/^[a-z0-9-]+$/.test(format)) throw new Error(`not file-name safe: ${tourId} / ${format}`);
  const stamp = at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return `${tourId}-${format}-${stamp}`;
}

/** The last four characters of a secret, for a log line that must say WHICH key without saying the key. */
export function redact(secret: string): string {
  return secret.length <= 4 ? '****' : `…${secret.slice(-4)}`;
}
