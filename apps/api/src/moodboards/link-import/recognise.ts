/**
 * WHAT A PASTED PINTEREST LINK IS — pure, no network.
 *
 * The server fetches something a user chose, so the first protection is that
 * almost nothing is recognised. Everything that is not one of the four shapes
 * below is `not_a_pinterest_link` and nothing is fetched for it: plain http, a
 * username or password, a port, an IP address in any spelling (the URL parser
 * normalises `2130706433` and `0x7f.1` to a dotted quad, which is not a
 * Pinterest host), any other host, and `javascript:` / `data:` links (they are
 * not http URLs, so none is found in the text at all).
 *
 * The host the user typed is NEVER contacted: a pin link is reduced to its
 * digits and rebuilt as `https://www.pinterest.com/pin/<digits>/`.
 */

/** Countries where Pinterest serves `pinterest.<cc>` / `www.pinterest.<cc>`. One list, here. */
export const PINTEREST_COUNTRY_DOMAINS = [
  'co.uk', 'ca', 'de', 'fr', 'es', 'it', 'jp', 'com.au', 'com.mx', 'ch', 'at', 'nz', 'ie', 'dk',
  'se', 'pt', 'ph', 'cl', 'com.br', 'nl', 'be', 'co.kr',
] as const;

const MAX_TEXT = 2000;
const PIN_PATH = /^\/pin\/(?:[^/]*--)?([0-9]+)(?:\/.*)?$/;
const SHORT_PATH = /^\/([A-Za-z0-9]{3,20})\/?$/;
const IMAGE_PATH = /^\/[A-Za-z0-9_]+\/[A-Za-z0-9/_.-]+\.(jpg|jpeg|png|webp|gif)$/;
const SHORTENER_PATH = /^\/url_shortener\/([A-Za-z0-9]{3,20})\/redirect\/$/;

export type Recognised =
  | { kind: 'pin'; pinId: string }
  | { kind: 'short'; code: string }
  | { kind: 'image'; url: string }
  | { kind: 'board' }
  | { kind: 'not_a_pinterest_link' };

/** A URL classified, including the two shapes only a redirect may land on. */
export type ClassifiedUrl =
  | Exclude<Recognised, { kind: 'not_a_pinterest_link' }>
  | { kind: 'shortener'; code: string }
  | { kind: 'pinterest_other' }
  | { kind: 'other' };

export function canonicalPinUrl(pinId: string): string {
  return `https://www.pinterest.com/pin/${pinId}/`;
}

export function isPinterestHost(host: string): boolean {
  if (host === 'pinterest.com' || host === 'www.pinterest.com') return true;
  // Two- or three-letter regional host. `api` is three letters and is not a
  // regional site; it is reachable only as the shortener hop below.
  const regional = /^([a-z]{2,3})\.pinterest\.com$/.exec(host);
  if (regional !== null) return regional[1] !== 'api';
  return PINTEREST_COUNTRY_DOMAINS.some((cc) => host === `pinterest.${cc}` || host === `www.pinterest.${cc}`);
}

/** Classify one absolute URL. Used for the pasted link and for every redirect hop. */
export function classifyUrl(raw: string): ClassifiedUrl {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { kind: 'other' };
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '') {
    return { kind: 'other' };
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (host === 'pin.it') {
    const m = SHORT_PATH.exec(path);
    return m?.[1] === undefined ? { kind: 'other' } : { kind: 'short', code: m[1] };
  }
  if (host === 'i.pinimg.com') {
    return IMAGE_PATH.test(path) ? { kind: 'image', url: `https://i.pinimg.com${path}` } : { kind: 'other' };
  }
  if (host === 'api.pinterest.com') {
    const m = SHORTENER_PATH.exec(path);
    return m?.[1] === undefined ? { kind: 'other' } : { kind: 'shortener', code: m[1] };
  }
  if (!isPinterestHost(host)) return { kind: 'other' };

  const pin = PIN_PATH.exec(path);
  if (pin?.[1] !== undefined) {
    return pin[1].length <= 25 ? { kind: 'pin', pinId: pin[1] } : { kind: 'pinterest_other' };
  }
  const segments = path.split('/').filter((s) => s !== '');
  if (segments.length === 2 && segments[0] !== 'pin' && segments[1] !== 'pin') return { kind: 'board' };
  return { kind: 'pinterest_other' };
}

/** The first http(s) URL in at most 2,000 characters of pasted text. */
export function firstUrl(text: string): string | null {
  const m = /https?:\/\/[^\s<>"'`]+/i.exec(text.slice(0, MAX_TEXT));
  if (m === null) return null;
  // Share sheets put a URL at the end of a sentence; trailing punctuation is
  // not part of the link.
  return m[0].replace(/[).,;:!?\]}]+$/, '');
}

export function recognise(text: string): Recognised {
  const found = firstUrl(text);
  if (found === null) return { kind: 'not_a_pinterest_link' };
  const c = classifyUrl(found);
  if (c.kind === 'pin' || c.kind === 'short' || c.kind === 'image' || c.kind === 'board') return c;
  return { kind: 'not_a_pinterest_link' };
}

/** `736x`, `236x`, `600x315` — a size part that has an `originals` sibling. */
export function originalsVariant(imageUrl: string): string | null {
  const m = /^https:\/\/i\.pinimg\.com\/([0-9]+x[0-9]*)\/(.+)$/.exec(imageUrl);
  return m?.[2] === undefined ? null : `https://i.pinimg.com/originals/${m[2]}`;
}
