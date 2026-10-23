/**
 * PASTED TEXT -> IMAGE BYTES, or a named outcome. Never a thrown 500.
 *
 * The server contacts four hosts and no others, each a constant:
 *
 *   www.pinterest.com   the pin page, always rebuilt as /pin/<digits>/
 *   pin.it              a short link
 *   api.pinterest.com   ONLY /url_shortener/<same code>/redirect/
 *   i.pinimg.com        the image
 *
 * Short links, observed 2026-10-24: `pin.it/<code>` answers 308 to
 * `api.pinterest.com/url_shortener/<code>/redirect/`, which answers 302 to the
 * pin; an unknown code 302s to the Pinterest home page. Every hop is requested
 * without following, its Location classified, and at most three redirects are
 * taken in total across the whole import. A hop to any other Pinterest page
 * (the home page, a login wall) is `pin_unavailable`; a hop off Pinterest is
 * `not_a_pinterest_link`.
 */
import { canonicalPinUrl, classifyUrl, originalsVariant, recognise } from './recognise.js';
import { readPinPage, sniffImage } from './page.js';
import { guardedGet, type FetchPolicy, type FetchResult, type NetDeps } from './net.js';

export type ImportFailure =
  | 'not_a_pinterest_link' | 'board_link_not_supported' | 'pin_unavailable' | 'no_image_found'
  | 'pinterest_refused' | 'image_too_large' | 'not_an_image';

export type ImportResult =
  | {
    outcome: 'ok'; bytes: Buffer; mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
    sourceUrl: string; title: string | null; author: string | null;
  }
  | { outcome: ImportFailure };

/** What gets logged per hop: the host, the outcome, the size and the time. Never the URL. */
export interface HopLog { host: string; outcome: string; bytes: number; ms: number }

export const PAGE_HOSTS: ReadonlySet<string> = new Set(['www.pinterest.com', 'pin.it', 'api.pinterest.com']);
export const IMAGE_HOSTS: ReadonlySet<string> = new Set(['i.pinimg.com']);

export const LIMITS = {
  maxRedirects: 3,
  pageBytes: 4 * 1024 * 1024,
  imageBytes: 20 * 1024 * 1024,
  connectTimeoutMs: 5_000,
  requestTimeoutMs: 15_000,
};

export interface ImportDeps {
  net: NetDeps;
  log?: (hop: HopLog) => void;
  /** Overridable so a test can prove a timeout without waiting fifteen seconds. */
  limits?: Partial<typeof LIMITS>;
  /** Try the `originals` size first (default). Off for an address Pinterest's API chose. */
  preferOriginals?: boolean;
}

class Stop {
  constructor(readonly outcome: ImportFailure) {}
}

/** A Location header, resolved and classified. A malformed one is off-Pinterest. */
function hop(location: string, base: string): ReturnType<typeof classifyUrl> {
  try {
    return classifyUrl(new URL(location, base).toString());
  } catch {
    return { kind: 'other' };
  }
}

/** An HTTP status on a Pinterest page or image, as an outcome. */
function statusOutcome(status: number): ImportFailure {
  return status === 404 || status === 410 ? 'pin_unavailable' : 'pinterest_refused';
}

export async function importFromText(text: string, deps: ImportDeps): Promise<ImportResult> {
  const limits = { ...LIMITS, ...deps.limits };
  let redirects = 0;

  const get = async (url: string, policy: FetchPolicy): Promise<FetchResult> => {
    const started = Date.now();
    const target = new URL(url);
    const result = await guardedGet(target, policy, deps.net);
    deps.log?.({
      host: target.hostname,
      outcome: result.kind === 'response' ? `http_${result.status}` : result.kind,
      bytes: result.kind === 'response' ? result.body.length : 0,
      ms: Date.now() - started,
    });
    return result;
  };
  const take = (): void => {
    redirects += 1;
    if (redirects > limits.maxRedirects) throw new Stop('pinterest_refused');
  };
  const pagePolicy: FetchPolicy = {
    allowedHosts: PAGE_HOSTS, maxBytes: limits.pageBytes, overCap: 'truncate',
    connectTimeoutMs: limits.connectTimeoutMs, requestTimeoutMs: limits.requestTimeoutMs,
  };
  const imagePolicy: FetchPolicy = {
    allowedHosts: IMAGE_HOSTS, maxBytes: limits.imageBytes, overCap: 'fail',
    connectTimeoutMs: limits.connectTimeoutMs, requestTimeoutMs: limits.requestTimeoutMs,
  };
  const failed = (r: FetchResult): ImportFailure => (r.kind === 'too_large' ? 'image_too_large' : 'pinterest_refused');

  /** A short link, hop by hop, to the pin id it names. */
  const resolveShort = async (code: string): Promise<string> => {
    let current = `https://pin.it/${code}`;
    for (;;) {
      const r = await get(current, pagePolicy);
      if (r.kind !== 'response') throw new Stop(failed(r));
      if (r.status < 300 || r.status >= 400) {
        // A short link that answers without redirecting names no pin.
        throw new Stop(r.status >= 400 ? statusOutcome(r.status) : 'pin_unavailable');
      }
      if (r.location === null) throw new Stop('pinterest_refused');
      take();
      const next = hop(r.location, current);
      if (next.kind === 'pin') return next.pinId;
      if (next.kind === 'short') { current = `https://pin.it/${next.code}`; continue; }
      if (next.kind === 'shortener' && next.code === code) {
        current = `https://api.pinterest.com/url_shortener/${code}/redirect/`;
        continue;
      }
      throw new Stop(next.kind === 'other' ? 'not_a_pinterest_link' : 'pin_unavailable');
    }
  };

  /** The pin page, rebuilt canonically, read for its image, title and creator. */
  const readPin = async (firstId: string) => {
    let pinId = firstId;
    for (;;) {
      const r = await get(canonicalPinUrl(pinId), pagePolicy);
      if (r.kind !== 'response') throw new Stop(failed(r));
      if (r.status >= 300 && r.status < 400) {
        if (r.location === null) throw new Stop('pinterest_refused');
        take();
        const next = hop(r.location, canonicalPinUrl(pinId));
        if (next.kind === 'pin') { pinId = next.pinId; continue; }
        throw new Stop(next.kind === 'other' ? 'not_a_pinterest_link' : 'pin_unavailable');
      }
      if (r.status !== 200) throw new Stop(statusOutcome(r.status));
      const facts = readPinPage(r.body.toString('utf8'));
      if (facts.imageUrl === null) throw new Stop('no_image_found');
      return { pinId, ...facts, imageUrl: facts.imageUrl };
    }
  };

  /** One image address: originals first when it has a size part, then as found. */
  const download = async (imageUrl: string) => {
    const originals = deps.preferOriginals === false ? null : originalsVariant(imageUrl);
    const candidates = originals === null ? [imageUrl] : [originals, imageUrl];
    for (const [index, candidate] of candidates.entries()) {
      const last = index === candidates.length - 1;
      let current = candidate;
      for (;;) {
        const r = await get(current, imagePolicy);
        if (r.kind !== 'response') throw new Stop(failed(r));
        if (r.status >= 300 && r.status < 400) {
          if (r.location === null) throw new Stop('pinterest_refused');
          // i.pinimg.com redirects between sizes (observed 600x -> 564x).
          // Followed only while it stays a recognised image address.
          const next = hop(r.location, current);
          if (next.kind !== 'image') throw new Stop(next.kind === 'other' ? 'not_a_pinterest_link' : 'pin_unavailable');
          take();
          current = next.url;
          continue;
        }
        if (r.status === 404 || r.status === 410) {
          if (last) throw new Stop('pin_unavailable');
          break;
        }
        if (r.status !== 200) throw new Stop('pinterest_refused');
        const mediaType = sniffImage(r.body);
        if (mediaType === null) throw new Stop('not_an_image');
        return { bytes: r.body, mediaType };
      }
    }
    throw new Stop('pin_unavailable');
  };

  try {
    const found = recognise(text);
    if (found.kind === 'not_a_pinterest_link') return { outcome: 'not_a_pinterest_link' };
    if (found.kind === 'board') return { outcome: 'board_link_not_supported' };
    if (found.kind === 'image') {
      const image = await download(found.url);
      return { outcome: 'ok', ...image, sourceUrl: found.url, title: null, author: null };
    }
    const pinId = found.kind === 'pin' ? found.pinId : await resolveShort(found.code);
    const pin = await readPin(pinId);
    const image = await download(pin.imageUrl);
    return {
      outcome: 'ok', ...image, sourceUrl: canonicalPinUrl(pin.pinId), title: pin.title, author: pin.author,
    };
  } catch (error) {
    if (error instanceof Stop) return { outcome: error.outcome };
    throw error;
  }
}

/**
 * One image address Pinterest's own API returned (a pin's `media.images`),
 * downloaded through the same guarded network layer: i.pinimg.com only, the
 * address check, the caps, the signature check. Exactly that size — no
 * `originals` swap — because the API chose it.
 */
export async function importImageAddress(url: string, deps: ImportDeps): Promise<ImportResult> {
  if (classifyUrl(url).kind !== 'image') return { outcome: 'not_a_pinterest_link' };
  return importFromText(url, { ...deps, preferOriginals: false });
}
