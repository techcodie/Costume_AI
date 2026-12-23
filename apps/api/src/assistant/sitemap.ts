/**
 * A WEBSITE'S SITE MAP, READ INTO MENU ROWS — sir's RAG blueprint, §11 step 3 ("give the site map"), for the
 * Websites tab. Pure: the text in, rows out. The server's fetch of a sitemap.xml is sitemap-fetch.ts; what the admin
 * ticks becomes menus through app.cms_assistant_menus_import (0242).
 *
 * Three ways in, told apart by what the text is:
 *   - a sitemap.xml (`<urlset>`), each `<loc>` a page; a sitemap index (`<sitemapindex>`) names other sitemaps, which
 *     are listed rather than followed;
 *   - a list of addresses, one a line (full addresses, or paths that start with /);
 *   - a menu outline, one a line: "Group › Page | /link" (sir's v2 "site updates" format), or a group alone on a line
 *     with its pages indented under it as "Page | /link". `>` is read as `›`.
 *
 * WHAT IS READ IS DATA. Nothing in it is followed, run or shown as markup: an address becomes a path on the
 * website's own address or is refused, and every label is plain text that React escapes. Only the website's own
 * origin is kept; another website's address is listed as refused, with why.
 *
 * Each row is compared with the website's menus by its LINK AND ITS PATH, never by its position in either list:
 * both match one menu, `unchanged`; one of them, `changed` (a page renamed, or a link moved); neither, `new`. The
 * menus the list does not name are `gone`. That is the comparison sir's v2 "site updates" page is built on, so this
 * import and that page agree about what is new.
 */
import type { AssistantMenu, AssistantSiteMap, AssistantSiteMapRow } from './contract.js';

/** The rows one site map gives at most; the rest are left out and `truncated` says so. */
export const SITEMAP_ROWS_MAX = 500;
/** What one paste or one fetch may be. */
export const SITEMAP_TEXT_MAX = 5 * 1024 * 1024;

/** The checks 0242 makes of a menu's path and link (app.assistant_menu_checked), so a ticked row is never refused there. */
const PATH_MAX = 160;
const HREF_MAX = 300;
const KEYWORDS_MAX = 1000;

const SKIP: readonly [RegExp, string][] = [
  [/(^|\/)(log-?in|sign-?in|sign-?up|register|log-?out|account|my-account|profile|password)(\/|$)/i, 'an account page'],
  [/(^|\/)(cart|basket|checkout|wishlist|order-received)(\/|$)/i, 'a basket or checkout page'],
  [/(^|\/)(terms|privacy|cookies?|polic(y|ies)|legal|disclaimer|gdpr)([-_/]|$)/i, 'a policy page'],
  [/(^|\/)(search|feed|rss|tag|tags|author|wp-admin|wp-login|wp-json|admin|cdn-cgi)(\/|$)/i, 'a search, feed or admin page'],
  [/(^|\/)page\/\d+(\/|$)/i, 'a numbered list page'],
  [/\.(pdf|jpe?g|png|gif|webp|svg|ico|xml|txt|zip|gz|mp4|mp3|docx?|xlsx?|pptx?|css|js|json)$/i, 'a file, not a page'],
];
const STOP = new Set(['the', 'and', 'for', 'with', 'our', 'your', 'you', 'are', 'was', 'from', 'this', 'that', 'www', 'html', 'htm', 'php', 'aspx', 'index', 'page', 'pages', 'home']);

/** XML's five entities and numeric references; CDATA kept as it is. */
function xmlText(raw: string): string {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  if (cdata?.[1] !== undefined) return cdata[1].trim();
  return raw.trim()
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => safeChar(Number.parseInt(h, 16)))
    .replace(/&#([0-9]{1,7});/g, (_, d: string) => safeChar(Number.parseInt(d, 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function safeChar(code: number): string {
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
}

function locs(xml: string): string[] {
  const out: string[] = [];
  const re = /<(?:[a-z0-9]+:)?loc\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9]+:)?loc>/gi;
  for (let m = re.exec(xml); m !== null; m = re.exec(xml)) out.push(xmlText(m[1] ?? ''));
  return out;
}

/** "running-shoes" → "Running shoes". */
function words(segment: string): string {
  let s = segment;
  try { s = decodeURIComponent(segment); } catch { /* a stray % stays as it is */ }
  const w = s.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_.+]+/g, ' ').replace(/\s+/g, ' ').trim();
  return w === '' ? '' : `${w.charAt(0).toUpperCase()}${w.slice(1).toLowerCase()}`;
}

/** A menu path from a link: "/shop/running-shoes" → "Shop › Running shoes"; "/" → "Home". */
export function pathFromHref(href: string): string {
  const segments = (href.split(/[?#]/)[0] ?? '').split('/').map(words).filter((s) => s !== '');
  const path = segments.length === 0 ? 'Home' : segments.join(' › ');
  return path.length <= PATH_MAX ? path : `${path.slice(0, PATH_MAX - 1).trimEnd()}…`;
}

/** Keywords from a page's name and link: lowercased words of two letters or more, each once, in order. */
export function keywordsOf(path: string, href: string): string {
  const seen = new Set<string>();
  let decoded = href;
  try { decoded = decodeURIComponent(href); } catch { /* as it is */ }
  for (const w of `${path} ${decoded}`.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 2 || /^\d+$/.test(w) || STOP.has(w)) continue;
    seen.add(w);
  }
  let out = '';
  for (const w of seen) {
    if (out.length + w.length + 1 > KEYWORDS_MAX) break;
    out = out === '' ? w : `${out} ${w}`;
  }
  return out;
}

/**
 * A link on the website, as a menu keeps it: its path and query, no fragment. Null, with why, for anything that is
 * not an address on `address` (another website, another scheme, not an address at all).
 */
export function hrefOn(raw: string, address: string): { href: string } | { why: string } {
  const text = raw.trim();
  if (text === '') return { why: 'empty' };
  let u: URL;
  try {
    u = new URL(text, `${address}/`);
  } catch {
    return { why: 'not an address' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { why: 'not a web address' };
  if (u.origin.toLowerCase() !== address) return { why: `another website (${u.origin})` };
  if (u.username !== '' || u.password !== '') return { why: 'an address with a password in it' };
  const href = `${u.pathname}${u.search}`;
  if (!/^\/([^/]|$)/.test(href) || /\s/.test(href) || href.length > HREF_MAX) return { why: 'a link longer than 300 characters' };
  return { href };
}

function skipOf(href: string): string | null {
  const path = href.split('?')[0] ?? href;
  for (const [re, why] of SKIP) if (re.test(path)) return why;
  if (href.includes('?')) return 'a page with a query, often a filter or a search';
  return null;
}

interface Found { path: string; href: string; keywords: string }

function outlineRows(text: string, address: string, refused: AssistantSiteMap['refused']): Found[] {
  const out: Found[] = [];
  let group = '';
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const indented = /^[\t ]+/.test(line);
    const [left = '', link] = line.split('|', 2).map((s) => s.trim());
    const label = left.replace(/\s+>\s+/g, ' › ').replace(/^[-*•]\s*/, '').replace(/\s+/g, ' ').trim();
    if (link === undefined) {
      // A group alone on its line: the pages indented under it are its.
      if (!indented) { group = label; continue; }
      refused.push({ text: line.trim().slice(0, 200), why: 'no link after |' });
      continue;
    }
    // A page on its own line is also the group of the pages indented under it.
    if (!indented) group = label;
    const at = hrefOn(link, address);
    if ('why' in at) { refused.push({ text: line.trim().slice(0, 200), why: at.why }); continue; }
    const named = label === '' ? pathFromHref(at.href) : (indented && group !== '' && !label.includes('›') ? `${group} › ${label}` : label);
    const path = named.length <= PATH_MAX ? named : `${named.slice(0, PATH_MAX - 1).trimEnd()}…`;
    out.push({ path, href: at.href, keywords: keywordsOf(path, at.href) });
  }
  return out;
}

/** Which of the three the text is. */
export function siteMapKind(text: string): AssistantSiteMap['kind'] {
  if (/<sitemapindex\b/i.test(text)) return 'index';
  if (/<urlset\b/i.test(text)) return 'sitemap';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  const addresses = lines.filter((l) => /^(https?:\/\/|\/)\S*$/i.test(l));
  return lines.length > 0 && addresses.length === lines.length ? 'addresses' : 'outline';
}

/**
 * The rows a site map gives for the website at `address` (an origin), compared with its menus. Each row's `key`
 * is its link, which is unique among the rows (the first of two alike is kept).
 */
export function readSiteMap(text: string, address: string, menus: readonly Pick<AssistantMenu, 'id' | 'path' | 'href'>[]): AssistantSiteMap {
  const kind = siteMapKind(text);
  const refused: AssistantSiteMap['refused'] = [];
  const sitemaps: string[] = [];
  let found: Found[] = [];
  if (kind === 'index') {
    for (const loc of locs(text)) {
      const at = hrefOn(loc, address);
      if ('why' in at) refused.push({ text: loc.slice(0, 200), why: at.why });
      else sitemaps.push(`${address}${at.href}`);
    }
  } else if (kind === 'sitemap' || kind === 'addresses') {
    const all = kind === 'sitemap' ? locs(text) : text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
    for (const raw of all) {
      const at = hrefOn(raw, address);
      if ('why' in at) { refused.push({ text: raw.slice(0, 200), why: at.why }); continue; }
      const path = pathFromHref(at.href);
      found.push({ path, href: at.href, keywords: keywordsOf(path, at.href) });
    }
  } else {
    found = outlineRows(text, address, refused);
  }

  const byHref = new Map(menus.map((m) => [m.href, m]));
  const byPath = new Map(menus.map((m) => [m.path.toLowerCase(), m]));
  const seen = new Set<string>();
  const rows: AssistantSiteMapRow[] = [];
  let truncated = false;
  for (const f of found) {
    if (seen.has(f.href)) continue;
    seen.add(f.href);
    if (rows.length >= SITEMAP_ROWS_MAX) { truncated = true; continue; }
    const hrefMatch = byHref.get(f.href);
    const pathMatch = byPath.get(f.path.toLowerCase());
    const status: AssistantSiteMapRow['status'] = hrefMatch !== undefined && hrefMatch === pathMatch ? 'unchanged'
      : hrefMatch !== undefined || pathMatch !== undefined ? 'changed' : 'new';
    const why = skipOf(f.href);
    rows.push({
      key: `r:${f.href}`, path: f.path, href: f.href, keywords: f.keywords,
      suggest: why === null && status === 'new' ? 'tick' : 'skip',
      why: why ?? (status === 'new' ? null : status === 'unchanged' ? 'already a menu' : 'a menu has this link or this name'),
      status, menuId: (hrefMatch ?? pathMatch)?.id ?? null,
    });
  }
  const named = new Set(rows.map((r) => r.href));
  const namedPaths = new Set(rows.map((r) => r.path.toLowerCase()));
  // Every row, not only the first 500, says whether a menu is gone: a long site map must not make menus look gone.
  for (const f of found) { named.add(f.href); namedPaths.add(f.path.toLowerCase()); }
  const gone = kind === 'index' ? [] : menus.filter((m) => !named.has(m.href) && !namedPaths.has(m.path.toLowerCase()))
    .map((m) => ({ id: m.id, path: m.path, href: m.href }));
  return { kind, rows, gone, refused: refused.slice(0, 200), sitemaps: sitemaps.slice(0, 50), truncated };
}
