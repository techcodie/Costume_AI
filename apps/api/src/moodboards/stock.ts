/**
 * STOCK PHOTOS FROM PEXELS — a licensed alternative to Pinterest.
 *
 * Facts this follows (Pexels API docs and guidelines, checked 2026-10-24;
 * RESEARCH.md): `GET https://api.pexels.com/v1/search?query=&page=&per_page=`
 * (per_page up to 80; we ask 30) and `GET /v1/photos/:id`, the key in the
 * `Authorization` header. 200 requests an hour and 20,000 a month; over the
 * limit answers 429. `X-Ratelimit-Limit/Remaining/Reset` come ONLY on
 * successful responses, so a 429 carries no reset time — the last `Reset`
 * seen is remembered and used. The terms ask for a prominent link to Pexels
 * and a credit to the photographer ("Photo by X on Pexels"). The licence
 * allows modifying photos; nothing in the API terms forbids keeping a copy.
 *
 * The key is read by name and never printed, returned or logged.
 */
import { guardedGet, type NetDeps } from './link-import/net.js';
import { sniffImage } from './link-import/page.js';

export const DEFAULT_PEXELS_BASE = 'https://api.pexels.com';
export const PEXELS_PER_PAGE = 30;
export const PEXELS_IMAGE_HOSTS: ReadonlySet<string> = new Set(['images.pexels.com']);
const TIMEOUT_MS = 15_000;
const IMAGE_BYTES = 20 * 1024 * 1024;

export interface StockConfig { apiKey: string; apiBase: string }

export class StockConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StockConfigError';
  }
}

/** NULL when PEXELS_API_KEY is absent: stock search is then simply off. */
export function readStockConfig(env: Record<string, string | undefined>): StockConfig | null {
  const apiBase = ((env['PEXELS_API_BASE'] ?? '').trim() || DEFAULT_PEXELS_BASE).replace(/\/$/, '');
  if (env['NODE_ENV'] === 'production' && apiBase !== DEFAULT_PEXELS_BASE) {
    throw new StockConfigError('PEXELS_API_BASE is for tests and must not be changed in production.');
  }
  const apiKey = (env['PEXELS_API_KEY'] ?? '').trim();
  return apiKey === '' ? null : { apiKey, apiBase };
}

export interface StockPhoto {
  id: string;
  alt: string | null;
  photographer: string;
  photographerUrl: string;
  pexelsUrl: string;
  width: number;
  height: number;
  /** The medium size, shown by the browser directly. */
  imageUrl: string;
  /** The original, downloaded by the server when the photo is added. */
  originalUrl: string;
}

export type StockAnswer<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'not_found' }
  | { kind: 'rate_limited'; resetAt: string | null }
  | { kind: 'unavailable' };

/** Remembered from successful answers only — Pexels sends no reset on a 429. */
let lastResetAt: string | null = null;

function toPhoto(raw: Record<string, unknown>): StockPhoto | null {
  const src = raw['src'] as Record<string, unknown> | undefined;
  const id = raw['id'];
  if ((typeof id !== 'number' && typeof id !== 'string') || src === undefined) return null;
  const strings = [raw['photographer'], raw['photographer_url'], raw['url'], src['medium'], src['original']];
  if (!strings.every((v) => typeof v === 'string' && v !== '')) return null;
  return {
    id: String(id),
    alt: typeof raw['alt'] === 'string' && raw['alt'].trim() !== '' ? raw['alt'].trim().slice(0, 300) : null,
    photographer: (raw['photographer'] as string).slice(0, 200),
    photographerUrl: raw['photographer_url'] as string,
    pexelsUrl: raw['url'] as string,
    width: typeof raw['width'] === 'number' ? raw['width'] : 0,
    height: typeof raw['height'] === 'number' ? raw['height'] : 0,
    imageUrl: src['medium'] as string,
    originalUrl: src['original'] as string,
  };
}

async function pexelsGet(config: StockConfig, path: string): Promise<StockAnswer<Record<string, unknown>>> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}${path}`, {
      headers: { authorization: config.apiKey, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (response.ok) {
    const reset = Number(response.headers.get('x-ratelimit-reset'));
    if (Number.isFinite(reset) && reset > 0) lastResetAt = new Date(reset > 1e9 ? reset * 1000 : Date.now() + reset * 1000).toISOString();
    try { return { kind: 'ok', value: await response.json() as Record<string, unknown> }; } catch { return { kind: 'unavailable' }; }
  }
  if (response.status === 429) return { kind: 'rate_limited', resetAt: lastResetAt };
  if (response.status === 404) return { kind: 'not_found' };
  return { kind: 'unavailable' };
}

export async function searchStock(config: StockConfig, query: string, page: number): Promise<StockAnswer<{
  photos: StockPhoto[]; page: number; totalResults: number; hasMore: boolean;
}>> {
  const answer = await pexelsGet(config, `/v1/search?query=${encodeURIComponent(query)}&page=${page}&per_page=${PEXELS_PER_PAGE}`);
  if (answer.kind !== 'ok') return answer;
  const raw = Array.isArray(answer.value['photos']) ? answer.value['photos'] as Record<string, unknown>[] : [];
  return {
    kind: 'ok',
    value: {
      photos: raw.map(toPhoto).filter((p): p is StockPhoto => p !== null),
      page,
      totalResults: typeof answer.value['total_results'] === 'number' ? answer.value['total_results'] : 0,
      hasMore: typeof answer.value['next_page'] === 'string',
    },
  };
}

export async function getStockPhoto(config: StockConfig, id: string): Promise<StockAnswer<StockPhoto>> {
  const answer = await pexelsGet(config, `/v1/photos/${encodeURIComponent(id)}`);
  if (answer.kind !== 'ok') return answer;
  const photo = toPhoto(answer.value);
  return photo === null ? { kind: 'unavailable' } : { kind: 'ok', value: photo };
}

/**
 * The original file, through the link importer's guarded layer:
 * images.pexels.com only, the same address check, size cap and image
 * signature check.
 */
export async function downloadStockPhoto(url: string, net: NetDeps): Promise<
  | { outcome: 'ok'; bytes: Buffer; mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' }
  | { outcome: 'image_too_large' | 'not_an_image' | 'stock_unavailable' | 'disallowed' }
> {
  let target: URL;
  try { target = new URL(url); } catch { return { outcome: 'disallowed' }; }
  const result = await guardedGet(target, {
    allowedHosts: PEXELS_IMAGE_HOSTS, maxBytes: IMAGE_BYTES, overCap: 'fail',
    connectTimeoutMs: 5_000, requestTimeoutMs: TIMEOUT_MS,
  }, net);
  if (result.kind === 'disallowed') return { outcome: 'disallowed' };
  if (result.kind === 'too_large') return { outcome: 'image_too_large' };
  if (result.kind !== 'response' || result.status !== 200) return { outcome: 'stock_unavailable' };
  const mediaType = sniffImage(result.body);
  return mediaType === null ? { outcome: 'not_an_image' } : { outcome: 'ok', bytes: result.body, mediaType };
}

/** Test hook: forget the remembered reset time. */
export function resetStockRateMemory(): void {
  lastResetAt = null;
}
