/**
 * A WEBSITE'S SITEMAP.XML, FETCHED BY THE SERVER (sir's blueprint §11 step 3, "or fetch it from the address").
 *
 * Every request goes through the link importer's one guarded GET (moodboards/link-import/net.ts), so the rules
 * proved there hold here unchanged: https on 443 only, the address checked inside the DNS lookup Node connects
 * through (rebinding), every non-public range refused in every IPv6 spelling of an IPv4 address (mapped, NAT64,
 * 6to4: addresses.ts), no proxy from the environment, no cookies, and a byte cap counted after decompression. What
 * this adds is what our earlier crawler (DECISIONS.md, "Engine") learned to add:
 *
 *   - EVERY REDIRECT HOP IS CHECKED. guardedGet never follows one; this follows three at most, each to the same
 *     host over https, each through guardedGet again. A redirect to another host is refused, not followed.
 *   - ROBOTS.TXT IS READ FIRST: its `Sitemap:` lines (on the same host) say where the site map is, and a `Disallow`
 *     that covers it for us (`*` or `costumeai`) is respected.
 *   - A SITEMAP INDEX is followed one level, to five sitemaps at most, all on the same host.
 *
 * Nothing fetched is run or rendered: the text goes to sitemap.ts, which keeps only addresses on the website.
 */
import { guardedGet, type FetchPolicy, type FetchResult, type NetDeps } from '../moodboards/link-import/net.js';
import { SITEMAP_TEXT_MAX } from './sitemap.js';

export const SITEMAP_AGENT = 'CostumeAI-SiteMap/1.0';
const HOPS = 3;
const INDEX_CHILDREN = 5;

export type Fetched =
  | { ok: true; url: string; texts: string[] }
  | { ok: false; error: string };

const OFFSITE = 'The site map is sent on to another website, which is not followed. Paste the site map instead.';
const WHY: Record<Exclude<Followed['kind'], 'response'>, string> = {
  offsite: OFFSITE,
  disallowed: 'Only an https address on the usual port can be fetched. Paste the site map instead.',
  blocked_address: 'That address points to a private network, so it is not fetched.',
  too_large: 'The site map is over 5 MB. Paste part of it instead.',
  timeout: 'The website took too long to answer. Try again, or paste the site map.',
  network_error: 'The website could not be reached. Try again, or paste the site map.',
};

type Followed = FetchResult | { kind: 'offsite' };

/** One GET, following up to three redirects, each one checked as the first was. */
async function follow(start: URL, policy: FetchPolicy, net: NetDeps): Promise<{ url: URL; result: Followed }> {
  let url = start;
  for (let hop = 0; ; hop += 1) {
    const result = await guardedGet(url, policy, net);
    if (result.kind !== 'response' || result.status < 300 || result.status >= 400) return { url, result };
    if (result.location === null || hop >= HOPS) return { url, result: { kind: 'network_error' } };
    let next: URL;
    try { next = new URL(result.location, url); } catch { return { url, result: { kind: 'network_error' } }; }
    // Never off the website: another host, scheme or port is refused here, and guardedGet would refuse it again.
    if (next.protocol !== 'https:' || next.port !== '' || next.hostname.toLowerCase() !== start.hostname.toLowerCase()) {
      return { url: next, result: { kind: 'offsite' } };
    }
    url = next;
  }
}

/** The `Disallow` paths that apply to us, and the `Sitemap` addresses, from a robots.txt. */
export function readRobots(text: string): { disallow: string[]; sitemaps: string[] } {
  const disallow: string[] = [];
  const sitemaps: string[] = [];
  let applies = false;
  let inGroup = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (m === null) continue;
    const key = (m[1] ?? '').toLowerCase();
    const value = (m[2] ?? '').trim();
    if (key === 'sitemap') { if (value !== '') sitemaps.push(value); continue; }
    if (key === 'user-agent') {
      // Consecutive user-agent lines name one group; a rule line ends the run of names.
      if (!inGroup) applies = false;
      inGroup = true;
      if (value === '*' || /costumeai/i.test(value)) applies = true;
      continue;
    }
    inGroup = false;
    if (applies && key === 'disallow' && value !== '') disallow.push(value);
  }
  return { disallow, sitemaps };
}

function disallowed(path: string, rules: readonly string[]): boolean {
  return rules.some((r) => path.startsWith(r.replace(/\*.*$/, '')));
}

/**
 * The website's site map: robots.txt's first, or /sitemap.xml. `address` is the website's origin; anything but
 * https on the usual port is refused before any request.
 */
export async function fetchSiteMap(address: string, net: NetDeps): Promise<Fetched> {
  let origin: URL;
  try { origin = new URL(address); } catch { return { ok: false, error: WHY.disallowed }; }
  if (origin.protocol !== 'https:' || origin.port !== '') return { ok: false, error: WHY.disallowed };
  const host = origin.hostname.toLowerCase();
  const policy = (maxBytes: number, overCap: FetchPolicy['overCap']): FetchPolicy => ({
    allowedHosts: new Set([host]), maxBytes, overCap, connectTimeoutMs: 5_000, requestTimeoutMs: 15_000,
    headers: { 'user-agent': SITEMAP_AGENT, accept: 'application/xml,text/xml,text/plain;q=0.9,*/*;q=0.5' },
  });

  let rules: string[] = [];
  let candidates: URL[] = [];
  const robots = await follow(new URL('/robots.txt', origin), policy(200_000, 'truncate'), net);
  if (robots.result.kind === 'blocked_address') return { ok: false, error: WHY.blocked_address };
  if (robots.result.kind === 'response' && robots.result.status === 200) {
    const read = readRobots(robots.result.body.toString('utf8'));
    rules = read.disallow;
    for (const s of read.sitemaps) {
      try {
        const u = new URL(s, origin);
        if (u.protocol === 'https:' && u.hostname.toLowerCase() === host && u.port === '') candidates.push(u);
      } catch { /* not an address: left out */ }
    }
  }
  if (candidates.length === 0) candidates = [new URL('/sitemap.xml', origin)];

  let last: string = WHY.network_error;
  for (const candidate of candidates.slice(0, 3)) {
    if (disallowed(candidate.pathname, rules)) { last = 'The website\'s robots.txt asks not to read its site map. Paste it instead.'; continue; }
    const got = await follow(candidate, policy(SITEMAP_TEXT_MAX, 'fail'), net);
    if (got.result.kind !== 'response') { last = WHY[got.result.kind]; if (got.result.kind === 'blocked_address') break; continue; }
    if (got.result.status !== 200) { last = `The website answered ${got.result.status} for ${got.url.pathname}. Paste the site map instead.`; continue; }
    const text = got.result.body.toString('utf8');
    const texts = [text];
    if (/<sitemapindex\b/i.test(text)) {
      // One level down, on the same host: guardedGet refuses any other.
      const children = [...text.matchAll(/<(?:[a-z0-9]+:)?loc\b[^>]*>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/(?:[a-z0-9]+:)?loc>/gi)]
        .map((m) => (m[1] ?? '').trim().replace(/&amp;/g, '&')).slice(0, INDEX_CHILDREN);
      for (const child of children) {
        let u: URL;
        try { u = new URL(child, origin); } catch { continue; }
        if (disallowed(u.pathname, rules)) continue;
        const sub = await follow(u, policy(SITEMAP_TEXT_MAX, 'fail'), net);
        if (sub.result.kind === 'response' && sub.result.status === 200) texts.push(sub.result.body.toString('utf8'));
      }
    }
    return { ok: true, url: got.url.toString(), texts };
  }
  return { ok: false, error: last };
}
