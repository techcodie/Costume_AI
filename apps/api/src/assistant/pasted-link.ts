/**
 * A LINK PASTED IN THE CHAT, READ BY THE SERVER (0248; the client's assistant v2, tab 09 "Web-page RAG": "Pasting a
 * link reads the text of that one page only. The site is not crawled.").
 *
 * One page, through the link importer's one guarded GET (moodboards/link-import/net.ts), so the rules proved there
 * hold here unchanged: the address checked inside the DNS lookup Node connects through, every private and local range
 * refused in every spelling, no proxy, no cookies, a timeout, and a byte cap counted after decompression. What this
 * adds, as sitemap-fetch.ts does:
 *
 *   - AN HTTP LINK IS READ AT ITS HTTPS ADDRESS. The guarded GET speaks https on the usual port only; a page offered
 *     over plain http alone is "could not be reached", said so, never fetched in the clear.
 *   - EVERY REDIRECT HOP IS CHECKED AGAIN: three at most, each through the guarded GET with that hop's host as the one
 *     allowed, so a redirect to a private address is refused exactly as the first address would be.
 *   - ONLY A WEB PAGE IS READ: an HTML Content-Type (or, with none, a body that is HTML). A PDF, an image or a file is
 *     "not a web page".
 *   - LINKS ON THE PAGE ARE NEVER FOLLOWED. Nothing fetched is run or rendered: its readable text is taken out by
 *     `readableText` below, as words, and that is all that is kept.
 *
 * Every failure is a sentence the person reads ("That page could not be read: it took too long"), never a silence.
 */
import { guardedGet, type FetchPolicy, type NetDeps } from '../moodboards/link-import/net.js';
import { codePointText } from '../research/extract.js';

export const PAGE_AGENT = 'CostumeAI-PageReader/1.0';
const HOPS = 3;

export interface PageLimits { maxBytes: number; connectMs: number; requestMs: number }
/** 3 MB of page, 5 seconds to connect and 12 to answer. */
export const PAGE_LIMITS: PageLimits = { maxBytes: 3 * 1024 * 1024, connectMs: 5_000, requestMs: 12_000 };
/** The readable text kept of a page: 60,000 characters (0248 `assistant_chat_links_text_bounded`). */
export const PAGE_TEXT_KEEP = 60_000;
/** A page's title as cited: one line, 120 characters at most. */
const TITLE_MAX = 120;

export type LinkFailure = 'not_web' | 'blocked' | 'too_big' | 'timeout' | 'unreachable' | 'sign_in' | 'not_found' | 'refused' | 'error' | 'not_page' | 'no_text' | 'moved' | 'busy';

/** The reasons, as the end of "That page could not be read: …". */
export const LINK_REASONS: Record<LinkFailure, string> = {
  not_web: 'only ordinary web addresses (https) can be read',
  blocked: 'it is on a private network',
  too_big: 'it is too big to read (over 3 MB)',
  timeout: 'it took too long',
  unreachable: 'the website could not be reached',
  sign_in: 'it needs a sign-in',
  not_found: 'the website says there is no such page',
  refused: 'the website is not letting it be read just now',
  error: 'the website answered with an error',
  not_page: 'it is not a web page',
  no_text: 'there is no text on it to read',
  moved: 'it moved too many times',
  busy: 'a lot of pages are being read just now; try again in a minute',
};

/** "That page could not be read: it took too long." */
export const failedLine = (why: LinkFailure): string => `That page could not be read: ${LINK_REASONS[why]}.`;

export type PageRead =
  | { ok: true; url: string; title: string; text: string }
  | { ok: false; url: string; why: LinkFailure };

/**
 * The first http(s) address in a question, and the question without it. The punctuation that ends a sentence is not
 * part of the address ("see https://a.example/x."), nor a closing bracket the address did not open.
 */
export function linkIn(question: string): { url: string; rest: string } | null {
  const m = /\bhttps?:\/\/[^\s<>"'`]+/i.exec(question);
  if (m === null) return null;
  let raw = m[0];
  for (;;) {
    const trimmed = raw.replace(/[.,;:!?'"»”’]+$/, '');
    const unopened = trimmed.endsWith(')') && !trimmed.includes('(') ? trimmed.slice(0, -1) : trimmed;
    if (unopened === raw) break;
    raw = unopened;
  }
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  const rest = `${question.slice(0, m.index)} ${question.slice(m.index + raw.length)}`.replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();
  return { url: raw, rest };
}

/** An http address read at its https one; anything else as it is. Null for what is not an address at all. */
function secure(raw: string, base?: URL): URL | null {
  let u: URL;
  try { u = new URL(raw, base); } catch { return null; }
  if (u.protocol === 'http:') {
    u.protocol = 'https:';
    if (u.port === '80') u.port = '';
  }
  u.hash = '';
  return u;
}

const policyFor = (host: string, limits: PageLimits): FetchPolicy => ({
  allowedHosts: new Set([host.toLowerCase()]), maxBytes: limits.maxBytes, overCap: 'fail',
  connectTimeoutMs: limits.connectMs, requestTimeoutMs: limits.requestMs,
  headers: { 'user-agent': PAGE_AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1' },
});

/** The one page at `raw`, read as words, or why it could not be. Never follows a link on the page. */
export async function readPage(raw: string, net: NetDeps, limits: PageLimits = PAGE_LIMITS): Promise<PageRead> {
  const first = secure(raw);
  if (first === null) return { ok: false, url: raw, why: 'not_web' };
  let url: URL = first;
  for (let hop = 0; ; hop += 1) {
    if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return { ok: false, url: url.toString(), why: 'not_web' };
    const got = await guardedGet(url, policyFor(url.hostname, limits), net);
    const at = url.toString();
    switch (got.kind) {
      case 'disallowed': return { ok: false, url: at, why: 'not_web' };
      case 'blocked_address': return { ok: false, url: at, why: 'blocked' };
      case 'too_large': return { ok: false, url: at, why: 'too_big' };
      case 'timeout': return { ok: false, url: at, why: 'timeout' };
      case 'network_error': return { ok: false, url: at, why: 'unreachable' };
      case 'response': break;
    }
    if (got.status >= 300 && got.status < 400) {
      // Each hop is checked as the first was: the guarded GET again, with only that hop's host allowed.
      const next: URL | null = got.location === null ? null : secure(got.location, url);
      if (next === null || hop >= HOPS) return { ok: false, url: at, why: 'moved' };
      url = next;
      continue;
    }
    if (got.status === 401 || got.status === 403 || got.status === 407) return { ok: false, url: at, why: 'sign_in' };
    if (got.status === 404 || got.status === 410) return { ok: false, url: at, why: 'not_found' };
    if (got.status === 429) return { ok: false, url: at, why: 'refused' };
    if (got.status !== 200) return { ok: false, url: at, why: 'error' };
    const type = (got.contentType ?? '').toLowerCase();
    const html = decode(got.body, type);
    const isPage = type === '' ? /<(!doctype\s+html|html|body|p|div|article)\b/i.test(html.slice(0, 4096)) : /^(text\/html|application\/xhtml\+xml)\b/.test(type);
    if (!isPage) return { ok: false, url: at, why: 'not_page' };
    const text = readableText(html);
    // A sign-in form with little else on it is the page asking who you are, not the page you meant.
    if (/<input\b[^>]*type\s*=\s*["']?password/i.test(html) && text.length < 600) return { ok: false, url: at, why: 'sign_in' };
    if (text.trim() === '') return { ok: false, url: at, why: 'no_text' };
    return { ok: true, url: at, title: titleOf(html) ?? url.hostname, text: cutText(text) };
  }
}

/** The body as text, in the charset the header or the page names; UTF-8 otherwise. */
function decode(body: Buffer, contentType: string): string {
  const named = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]
    ?? /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString('latin1'))?.[1];
  try {
    return new TextDecoder(named ?? 'utf-8').decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•', deg: '°', times: '×', eacute: 'é', egrave: 'è',
};

/** Character references as the characters they name; one that names nothing is left as written. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,10});/gi, (whole, code: string) => {
    const named = ENTITIES[code.toLowerCase()];
    if (named !== undefined) return named;
    // Through codePointText: a reference to a code point that does not exist would make fromCodePoint throw.
    if (/^#x/i.test(code)) return codePointText(Number.parseInt(code.slice(2), 16));
    if (/^#\d+$/.test(code)) return codePointText(Number.parseInt(code.slice(1), 10));
    return whole;
  });
}

const oneLine = (s: string): string => decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The page's title: its og:title, else its <title>, one line, 120 characters at most. Null when it names none. */
export function titleOf(html: string): string | null {
  const og = /<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*>/i.exec(html)?.[0];
  const ogContent = og === undefined ? undefined : /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(og);
  const fromOg = ogContent === undefined || ogContent === null ? '' : oneLine(ogContent[1] ?? ogContent[2] ?? '');
  const fromTitle = oneLine(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  const t = fromOg !== '' ? fromOg : fromTitle;
  if (t === '') return null;
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1).trimEnd()}…` : t;
}

/** What is never read: code, styles, the page's own furniture (menus, footers, sidebars, forms) and anything embedded. */
const DROPPED = ['head', 'script', 'style', 'noscript', 'template', 'svg', 'math', 'iframe', 'object', 'canvas', 'nav', 'footer', 'aside', 'form', 'button', 'select', 'dialog'];
/** Tags that end a line of text. */
const BLOCK = /<\/?(p|div|section|article|main|header|h[1-6]|li|ul|ol|dl|dt|dd|tr|table|thead|tbody|blockquote|pre|figure|figcaption|hr|br)\b[^>]*>/gi;

/**
 * A page's readable text, a line per paragraph, heading or list item: its <article> or <main> when one holds a fair
 * amount of text, else its body; never its code, menus or footer. Words only: nothing in it is a link to follow.
 */
export function readableText(html: string): string {
  let h = html.replace(/<!--[\s\S]*?-->/g, ' ');
  for (const tag of DROPPED) h = h.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), ' ');
  const toText = (part: string): string => decodeEntities(part.replace(BLOCK, '\n').replace(/<\/t[dh]\s*>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .split('\n').map((line) => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim()).filter((line) => line !== '').join('\n');
  for (const tag of ['article', 'main']) {
    const inner = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*)<\\/${tag}\\s*>`, 'i').exec(h)?.[1];
    if (inner !== undefined) {
      const text = toText(inner);
      if (text.length >= 200) return text;
    }
  }
  const body = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(h)?.[1] ?? h;
  return toText(body);
}

/** The text kept: PAGE_TEXT_KEEP characters at most, cut at a line or a space where one is near. */
function cutText(text: string): string {
  if (text.length <= PAGE_TEXT_KEEP) return text;
  const head = text.slice(0, PAGE_TEXT_KEEP);
  const at = Math.max(head.lastIndexOf('\n'), head.lastIndexOf(' '));
  return (at > PAGE_TEXT_KEEP * 0.8 ? head.slice(0, at) : head).trim();
}
