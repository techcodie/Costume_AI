/**
 * STOCK PHOTOS FROM FREEPIK — Update 5, Prompt 10e (D16).
 *
 * Freepik's API is now the MAGNIFIC API. Read on 2026-11-22 at
 * https://docs.magnific.com/api-reference/resources/get-all-resources and
 * .../download-a-resource:
 *
 *   GET https://api.magnific.com/v1/resources        the key in `x-magnific-api-key`
 *       term, page (1–100), limit, order, and filters in brackets —
 *       filters[content_type][photo]=1, filters[ids]=<id> (alone)
 *     → data[]: id, title, url (the resource's page), licenses[{type, url}],
 *       image.source.url (a preview), author{id, name}; meta.current_page,
 *       meta.last_page, meta.total
 *   GET https://api.magnific.com/v1/resources/{id}/download?image_size=large
 *     → data.url on downloadscdn<N>.freepik.com; 403 for a premium resource
 *       the account cannot download, 429 at the download limit.
 *
 * The variable is still FREEPIK_API_KEY, as the pack names it. Read by name,
 * never printed, returned or logged. FREEPIK_API_BASE exists for tests and is
 * refused under production, as PEXELS_API_BASE is.
 *
 * Photos only: a vector or a template downloads as a zip, which is not a
 * reference picture.
 */
import type { StockAnswer } from '../moodboards/stock.js';

export const DEFAULT_FREEPIK_BASE = 'https://api.magnific.com';
const TIMEOUT_MS = 15_000;
export const FREEPIK_PER_PAGE = 30;
/** Where a download is served from: downloadscdn5.freepik.com and its siblings. */
export const FREEPIK_DOWNLOAD_HOST = /^downloadscdn\d+\.freepik\.com$/;

export interface FreepikConfig { apiKey: string; apiBase: string }

export class FreepikConfigError extends Error {
  constructor(message: string) { super(message); this.name = 'FreepikConfigError'; }
}

/** NULL when FREEPIK_API_KEY is absent: Freepik is then simply not offered. */
export function readFreepikConfig(env: Record<string, string | undefined>): FreepikConfig | null {
  const apiBase = ((env['FREEPIK_API_BASE'] ?? '').trim() || DEFAULT_FREEPIK_BASE).replace(/\/$/, '');
  if (env['NODE_ENV'] === 'production' && apiBase !== DEFAULT_FREEPIK_BASE) {
    throw new FreepikConfigError('FREEPIK_API_BASE is for tests and must not be changed in production.');
  }
  const apiKey = (env['FREEPIK_API_KEY'] ?? '').trim();
  return apiKey === '' ? null : { apiKey, apiBase };
}

export interface FreepikPhoto {
  id: string;
  title: string;
  /** The resource's own page on Freepik. */
  pageUrl: string;
  previewUrl: string;
  author: string | null;
  licenceType: string;
  licenceUrl: string | null;
}

function toPhoto(raw: Record<string, unknown>): FreepikPhoto | null {
  const id = raw['id'];
  const image = raw['image'] as { source?: { url?: unknown } } | undefined;
  const licences = Array.isArray(raw['licenses']) ? raw['licenses'] as { type?: unknown; url?: unknown }[] : [];
  const author = raw['author'] as { name?: unknown } | undefined;
  const url = raw['url'];
  const preview = image?.source?.url;
  if ((typeof id !== 'number' && typeof id !== 'string') || typeof url !== 'string' || typeof preview !== 'string') return null;
  // The page is kept with the licence (https only, as stock_licences requires); the preview is only shown by the browser.
  if (!/^https:\/\//.test(url) || !/^https?:\/\//.test(preview)) return null;
  const licence = licences.find((l) => typeof l.type === 'string');
  return {
    id: String(id),
    title: typeof raw['title'] === 'string' && raw['title'].trim() !== '' ? raw['title'].trim().slice(0, 300) : 'Freepik photo',
    pageUrl: url,
    previewUrl: preview,
    author: typeof author?.name === 'string' && author.name.trim() !== '' ? author.name.trim().slice(0, 200) : null,
    licenceType: typeof licence?.type === 'string' ? licence.type : 'unknown',
    licenceUrl: typeof licence?.url === 'string' && /^https:\/\//.test(licence.url) ? licence.url : null,
  };
}

async function freepikGet(config: FreepikConfig, path: string): Promise<StockAnswer<Record<string, unknown>>> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}${path}`, {
      headers: { 'x-magnific-api-key': config.apiKey, accept: 'application/json', 'accept-language': 'en-US' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (response.ok) {
    try { return { kind: 'ok', value: await response.json() as Record<string, unknown> }; } catch { return { kind: 'unavailable' }; }
  }
  if (response.status === 429) return { kind: 'rate_limited', resetAt: null };
  if (response.status === 404) return { kind: 'not_found' };
  return { kind: 'unavailable' };
}

export async function searchFreepik(config: FreepikConfig, term: string, page: number): Promise<StockAnswer<{
  photos: FreepikPhoto[]; page: number; totalResults: number; hasMore: boolean;
}>> {
  const query = `/v1/resources?term=${encodeURIComponent(term)}&page=${page}&limit=${FREEPIK_PER_PAGE}&order=relevance&filters[content_type][photo]=1`;
  const answer = await freepikGet(config, query);
  if (answer.kind !== 'ok') return answer;
  const raw = Array.isArray(answer.value['data']) ? answer.value['data'] as Record<string, unknown>[] : [];
  const meta = (answer.value['meta'] ?? {}) as { current_page?: unknown; last_page?: unknown; total?: unknown };
  return {
    kind: 'ok',
    value: {
      photos: raw.map(toPhoto).filter((p): p is FreepikPhoto => p !== null),
      page,
      totalResults: typeof meta.total === 'number' ? meta.total : 0,
      hasMore: typeof meta.last_page === 'number' && page < meta.last_page,
    },
  };
}

/** One resource by id, for what a kept copy records about it. */
export async function getFreepikPhoto(config: FreepikConfig, id: string): Promise<StockAnswer<FreepikPhoto>> {
  const answer = await freepikGet(config, `/v1/resources?filters[ids]=${encodeURIComponent(id)}`);
  if (answer.kind !== 'ok') return answer;
  const raw = Array.isArray(answer.value['data']) ? answer.value['data'] as Record<string, unknown>[] : [];
  const found = raw.map(toPhoto).find((p) => p !== null && p.id === id);
  return found === undefined || found === null ? { kind: 'not_found' } : { kind: 'ok', value: found };
}

/** Where to download a photo from: a downloadscdn host, or a refusal. */
export async function freepikDownloadUrl(config: FreepikConfig, id: string): Promise<StockAnswer<URL> | { kind: 'premium' }> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}/v1/resources/${encodeURIComponent(id)}/download?image_size=large`, {
      headers: { 'x-magnific-api-key': config.apiKey, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (response.status === 403) return { kind: 'premium' };
  if (response.status === 429) return { kind: 'rate_limited', resetAt: null };
  if (response.status === 404) return { kind: 'not_found' };
  if (!response.ok) return { kind: 'unavailable' };
  const body = await response.json().catch(() => ({})) as { data?: { url?: unknown } };
  let target: URL;
  try { target = new URL(String(body.data?.url ?? '')); } catch { return { kind: 'unavailable' }; }
  if (target.protocol !== 'https:' || !FREEPIK_DOWNLOAD_HOST.test(target.hostname.toLowerCase())) return { kind: 'unavailable' };
  return { kind: 'ok', value: target };
}
