/**
 * A PINTEREST LINK, AS PINTEREST'S OWN EMBED DRAWS IT (0227).
 *
 * The studio has no Pinterest app and asks Pinterest for nothing: a person pastes the address of a pin, a board or a
 * profile, and the page shows it with Pinterest's own widget (`pinit.js`), which needs no app and no approval. The
 * widget draws public pins, boards (up to 50 pins) and profiles. Only the address is kept here.
 *
 * Every address is turned into ONE form, `https://www.pinterest.com/…/`, which is what `pinterest_links_url_canonical`
 * accepts and what the embed page (apps/web/app/api/pinterest-embed/route.ts) re-checks before it draws anything:
 *   - a pin       /pin/<digits>/                     (a title before the id, `/pin/red-coat--12345/`, is dropped)
 *   - a board     /<username>/<board-slug>/
 *   - a profile   /<username>/
 * Country sites (in.pinterest.com, pinterest.co.uk, …) are the same pins and boards under another host.
 *
 * A `pin.it` short link — what Pinterest's phone app copies — is a redirect the widget cannot follow. `resolveShortLink`
 * follows it to the address it names, as a browser opening it would: no app, no key, nothing kept but the address.
 *
 * Pinterest's own Share copies words around the address ("Check out this Pin … https://…"), so the first address in
 * what was pasted is the one read. A pin's address may carry a trailing part after its id (`/pin/<id>/sent/` from a
 * shared invitation); the id alone names the pin.
 */

import { classifyUrl } from './link-import/recognise.js';
import { guardedGet, type FetchPolicy, type NetDeps } from './link-import/net.js';

export type PinterestKind = 'pin' | 'board' | 'profile';
export type PinterestLink = { ok: true; kind: PinterestKind; url: string } | { ok: false; error: string };

/** Pinterest's own sites. A host outside this list is not Pinterest, whatever its name says. */
const HOST = /^(?:(?:www|[a-z]{2})\.)?pinterest\.(?:com|ca|co\.uk|com\.au|com\.mx|co\.kr|de|fr|es|it|pt|at|ch|ie|nz|jp|ph|cl|dk|se|nl|ru|in)$/;
/** Pinterest's own pages that sit where a username would: never a person or a board. */
const NOT_A_USER = new Set([
  'pin', 'search', 'ideas', 'today', 'explore', 'business', 'settings', 'login', 'signup', 'logout', 'about', 'categories',
  'discover', 'topics', 'shopping', 'news_hub', 'videos', 'password', 'resource', 'oauth', 'homefeed', 'following',
  'followers', 'edit', 'notifications', 'messages', 'help', 'policy', 'terms', 'privacy', 'developers', 'board', 'boards',
  'pins', 'create', 'show', 'trending', 'feed', 'home', 'collage', 'shop', 'product', 'stories', 'story', 'sections',
]);
const USER = /^[A-Za-z0-9_]{3,30}$/;
const BOARD = /^[A-Za-z0-9_%.-]{1,120}$/;
const PIN = /^(?:[a-z0-9-]{1,200}--)?([0-9]{1,25})$/i;

/** What is said when a pin.it link could not be followed to a pin, board or profile. */
export const SHORT_LINK = 'That pin.it link could not be opened from here. Open it, then copy the address from the browser (it starts with pinterest.com) and paste that here.';
export const NOT_PINTEREST = 'Paste the address of a Pinterest pin, board or profile, such as pinterest.com/pin/… or pinterest.com/<name>/<board>/.';

/** The first word of pasted text that names a Pinterest or pin.it address, without the brackets and punctuation a
 * sentence puts around it. Text with no such word is read whole, and refused below. */
function addressIn(pasted: string): string {
  const words = pasted.split(/\s+/).map((w) => w.replace(/^[(\[<"']+/, '').replace(/[)\]>"',.;:!?]+$/, ''));
  return words.find((w) => /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:pinterest\.[a-z.]+|pin\.it)(?:[/?#]|$)/i.test(w)) ?? pasted;
}

export function pinterestLink(raw: unknown): PinterestLink {
  const pasted = typeof raw === 'string' ? raw.trim() : '';
  if (pasted === '' || pasted.length > 500) return { ok: false, error: NOT_PINTEREST };
  const text = addressIn(pasted);
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, error: NOT_PINTEREST };
  }
  const host = url.hostname.toLowerCase();
  if (host === 'pin.it' || host.endsWith('.pin.it')) return { ok: false, error: SHORT_LINK };
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username !== '' || url.password !== '' || url.port !== '' || !HOST.test(host)) {
    return { ok: false, error: NOT_PINTEREST };
  }
  const parts = url.pathname.split('/').filter((p) => p !== '');
  const [first, second, ...rest] = parts;
  if (first === undefined) return { ok: false, error: NOT_PINTEREST };
  if (first.toLowerCase() === 'pin') {
    const id = second === undefined || rest.length > 1 ? null : PIN.exec(second)?.[1] ?? null;
    return id === null ? { ok: false, error: NOT_PINTEREST } : { ok: true, kind: 'pin', url: `https://www.pinterest.com/pin/${id}/` };
  }
  if (!USER.test(first) || NOT_A_USER.has(first.toLowerCase())) return { ok: false, error: NOT_PINTEREST };
  if (second === undefined) return { ok: true, kind: 'profile', url: `https://www.pinterest.com/${first}/` };
  // `/<user>/_saved/`, `/<user>/_created/` and the like are tabs of the profile, not boards.
  if (second.startsWith('_')) return rest.length === 0 ? { ok: true, kind: 'profile', url: `https://www.pinterest.com/${first}/` } : { ok: false, error: NOT_PINTEREST };
  // A board's section (/<user>/<board>/<section>/) is drawn as its board: the widget shows boards and profiles.
  if (!BOARD.test(second) || rest.length > 1) return { ok: false, error: NOT_PINTEREST };
  return { ok: true, kind: 'board', url: `https://www.pinterest.com/${first}/${second}/` };
}

/** The embed address of a pin kept on a reference board before 0227 (any form it was pasted in), or null when it cannot
 * be drawn here — a pin.it link, which only Pinterest can resolve. */
export function pinEmbedUrl(pinUrl: string | null): string | null {
  if (pinUrl === null) return null;
  const link = pinterestLink(pinUrl);
  return link.ok && link.kind === 'pin' ? link.url : null;
}

/** The code of the pin.it short link in pasted text (Pinterest's Share puts words around it), or null. */
export function shortLinkCode(raw: unknown): string | null {
  const pasted = typeof raw === 'string' ? raw.trim() : '';
  if (pasted === '' || pasted.length > 500) return null;
  const text = addressIn(pasted);
  const found = classifyUrl(/^https?:\/\//i.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text}`);
  return found.kind === 'short' ? found.code : null;
}

/**
 * A pin.it short link, followed to the Pinterest address it names — or null when it names none.
 *
 * Observed 2026-10-24 and again 2026-12-14: `pin.it/<code>` answers 308 to `api.pinterest.com/url_shortener/<code>/
 * redirect/`, which answers 302 to the pin or board; an unknown code goes to Pinterest's home page. Only those two hosts
 * are ever asked, through the link importer's guarded GET (public addresses only, no cookies, no proxy, a byte cap and
 * timeouts), and no redirect is followed blindly: each Location is read, and the first one that is not another short
 * hop is the answer. That page is never fetched — its address is all the widget needs. At most three hops.
 *
 * The answer is a raw address; the caller passes it through `pinterestLink`, so a home page or a login wall is refused
 * exactly as if it had been pasted.
 */
const SHORT_HOSTS: ReadonlySet<string> = new Set(['pin.it', 'api.pinterest.com']);
const SHORT_POLICY: FetchPolicy = {
  allowedHosts: SHORT_HOSTS, maxBytes: 64 * 1024, overCap: 'truncate', connectTimeoutMs: 4_000, requestTimeoutMs: 6_000,
};

export async function resolveShortLink(code: string, net: NetDeps): Promise<string | null> {
  let current = `https://pin.it/${code}`;
  for (let hops = 0; hops < 3; hops += 1) {
    const r = await guardedGet(new URL(current), SHORT_POLICY, net);
    if (r.kind !== 'response' || r.status < 300 || r.status >= 400 || r.location === null) return null;
    let next: string;
    try {
      next = new URL(r.location, current).toString();
    } catch {
      return null;
    }
    const seen = classifyUrl(next);
    if (seen.kind === 'short') { current = `https://pin.it/${seen.code}`; continue; }
    if (seen.kind === 'shortener') { current = `https://api.pinterest.com/url_shortener/${seen.code}/redirect/`; continue; }
    return next;
  }
  return null;
}

/** Follows one pin.it code to the address it names. `resolveShortLink` over the real network; tests pass their own. */
export type ShortLinkResolver = (code: string) => Promise<string | null>;

/** `pinterestLink`, with a pin.it short link first followed to the address it names. One that leads to no pin, board
 * or profile — an unknown code, Pinterest not answering — is refused with SHORT_LINK, the way round it. */
export async function pinterestLinkFollowing(raw: unknown, follow: ShortLinkResolver): Promise<PinterestLink> {
  const link = pinterestLink(raw);
  if (link.ok || link.error !== SHORT_LINK) return link;
  const code = shortLinkCode(raw);
  const found = code === null ? null : await follow(code).catch(() => null);
  if (found === null) return link;
  const named = pinterestLink(found);
  return named.ok ? named : link;
}
