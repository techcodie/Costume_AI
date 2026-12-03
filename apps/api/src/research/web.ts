/**
 * WEB SOURCES FOR RESEARCH — the research box's "Web sources · Search the web"
 * (sir's 30 November file).
 *
 * One provider, Brave Search's Web Search API, used only when its key is set
 * (BRAVE_SEARCH_API_KEY). Without a key the box says "Web search is not
 * switched on on this server" — never a made-up result.
 *
 * ── WHAT THE PROVIDER'S TERMS ALLOW, AND SO WHAT IS DONE ──
 *
 * Brave's API terms (read 3 December 2026) license using Search Results with
 * the customer's application, and forbid storing, caching or building a
 * database of them "other than transient storage required for operation", and
 * using them to train or fine-tune AI models. So results are fetched per
 * search and again per answer, handed to the answer model as sources for that
 * one answer (use, not training), shown with their links, and kept nowhere:
 * a saved piece of research keeps a web source's title and link, not its
 * text. The key should be from a plan whose terms cover use with AI answers;
 * the operator chooses the plan, the code cannot.
 *
 * Reached through the link importer's guarded GET (https only, to the one API
 * host, public addresses only, a byte cap), so a test points it at its fake
 * origin exactly as the link importer's tests do.
 */
import { createHash } from 'node:crypto';

import { guardedGet, type NetDeps } from '../moodboards/link-import/net.js';
import { codePointText } from './extract.js';

export const BRAVE_HOST = 'api.search.brave.com';
export const WEB_OFF = 'Web search is not switched on on this server.';
const RESULTS = 6;

export interface WebSearchConfig { provider: 'brave'; name: string; apiKey: string }

/** NULL when BRAVE_SEARCH_API_KEY is absent: web sources are then simply off. */
export function readWebSearchConfig(env: Record<string, string | undefined>): WebSearchConfig | null {
  const apiKey = (env['BRAVE_SEARCH_API_KEY'] ?? '').trim();
  return apiKey === '' ? null : { provider: 'brave', name: 'Brave Search', apiKey };
}

export interface WebResult {
  /** Stable for a link: the same page found twice is the same source. */
  id: string;
  title: string;
  url: string;
  /** The provider's snippet, plain text. Shown and sent to the answer, never stored. */
  description: string;
}

export type WebAnswer = { kind: 'ok'; results: WebResult[] } | { kind: 'failed'; message: string };

export const webSourceId = (url: string): string => `web:${createHash('sha256').update(url).digest('hex').slice(0, 16)}`;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
/** The provider's text as plain text: no tags it may add for emphasis, its entities decoded. */
export function plain(s: string): string {
  return s.replace(/<[^>]*>/g, '').replace(/&(#\d+|#x[0-9a-f]+|[a-z0-9#]+);/gi, (whole, code: string) => {
    const named = ENTITIES[code.toLowerCase()];
    if (named !== undefined) return named;
    // Through codePointText: a reference to a code point that does not exist would make fromCodePoint throw.
    if (/^#x/i.test(code)) return codePointText(Number.parseInt(code.slice(2), 16));
    if (/^#\d+$/.test(code)) return codePointText(Number.parseInt(code.slice(1), 10));
    return whole;
  }).replace(/\s+/g, ' ').trim();
}

/** Search the web for a question. A failure says what failed; it never returns a partial list as if whole. */
export async function searchWeb(config: WebSearchConfig, question: string, deps: NetDeps): Promise<WebAnswer> {
  const target = new URL(`https://${BRAVE_HOST}/res/v1/web/search`);
  target.searchParams.set('q', question.slice(0, 400));
  target.searchParams.set('count', String(RESULTS));
  target.searchParams.set('safesearch', 'moderate');
  target.searchParams.set('text_decorations', 'false');
  const got = await guardedGet(target, {
    allowedHosts: new Set([BRAVE_HOST]), maxBytes: 2 * 1024 * 1024, overCap: 'fail',
    connectTimeoutMs: 5_000, requestTimeoutMs: 15_000,
    headers: { 'x-subscription-token': config.apiKey, accept: 'application/json' },
  }, deps);
  if (got.kind !== 'response') return { kind: 'failed', message: `${config.name} could not be reached. Try again.` };
  if (got.status === 429) return { kind: 'failed', message: `${config.name} is not taking more searches just now. Try again in a while.` };
  if (got.status === 401 || got.status === 403) return { kind: 'failed', message: `${config.name} refused this server's key.` };
  if (got.status !== 200) return { kind: 'failed', message: `${config.name} did not answer (${got.status}). Try again.` };
  let body: unknown;
  try { body = JSON.parse(got.body.toString('utf8')); } catch { return { kind: 'failed', message: `${config.name} sent an answer that could not be read.` }; }
  const raw = (body as { web?: { results?: unknown } } | null)?.web?.results;
  const results: WebResult[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = r as Record<string, unknown>;
    const url = typeof o['url'] === 'string' ? o['url'] : '';
    if (!/^https?:\/\//i.test(url) || url.length > 2000 || seen.has(url)) continue;
    const title = typeof o['title'] === 'string' ? plain(o['title']).slice(0, 300) : '';
    const description = typeof o['description'] === 'string' ? plain(o['description']).slice(0, 1200) : '';
    if (title === '') continue;
    seen.add(url);
    results.push({ id: webSourceId(url), title, url, description });
  }
  return { kind: 'ok', results };
}
