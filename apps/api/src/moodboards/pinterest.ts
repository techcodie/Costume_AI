/**
 * PINTEREST CONNECT — configuration, token encryption and the API client.
 *
 * Facts this follows (Pinterest API v5, checked 2026-10-24; RESEARCH.md):
 *   - authorise at https://www.pinterest.com/oauth/ with client_id,
 *     redirect_uri, response_type=code, scope, state;
 *   - POST https://api.pinterest.com/v5/oauth/token, form-encoded, HTTP Basic
 *     auth (client_id:client_secret), grants authorization_code and
 *     refresh_token;
 *   - access token 30 days; continuous refresh token 60 days, and EVERY
 *     refresh returns a new refresh token that replaces the stored one;
 *   - /v5/user_account (user_accounts:read), /v5/boards (boards:read),
 *     /v5/boards/{id}/pins (boards:read AND pins:read), /v5/pins/{id}
 *     (pins:read); paging by `bookmark`, page_size up to 250 (we ask 50);
 *   - apps registered on or after 2026-09-14 can get 403
 *     PINNER_DATA_ACCESS_DENIED reading another account's data. Not retried.
 *
 * Only read scopes are ever requested. Tokens never appear in a response, an
 * error or a log line; they are stored AES-256-GCM encrypted with
 * PINTEREST_TOKEN_KEY and a fresh nonce for every value.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const PINTEREST_SCOPES = 'boards:read,pins:read,user_accounts:read';
export const DEFAULT_API_BASE = 'https://api.pinterest.com';
export const DEFAULT_OAUTH_URL = 'https://www.pinterest.com/oauth/';
const REQUIRED = ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET', 'PINTEREST_REDIRECT_URI', 'PINTEREST_TOKEN_KEY'] as const;

export interface PinterestConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
  tokenKey: Buffer;
  apiBase: string;
  oauthUrl: string;
}

export class PinterestConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PinterestConfigError';
  }
}

/**
 * `{ config: null, missing }` when any required variable is absent — the
 * feature is then simply off. A malformed value, or a non-default base URL
 * under production, stops the API from starting.
 */
export function readPinterestConfig(env: Record<string, string | undefined>): { config: PinterestConfig | null; missing: string[] } {
  const missing = REQUIRED.filter((name) => (env[name] ?? '').trim() === '');
  const apiBase = (env['PINTEREST_API_BASE'] ?? '').trim() || DEFAULT_API_BASE;
  const oauthUrl = (env['PINTEREST_OAUTH_URL'] ?? '').trim() || DEFAULT_OAUTH_URL;
  if (env['NODE_ENV'] === 'production' && (apiBase !== DEFAULT_API_BASE || oauthUrl !== DEFAULT_OAUTH_URL)) {
    throw new PinterestConfigError('PINTEREST_API_BASE and PINTEREST_OAUTH_URL are for tests and must not be changed in production.');
  }
  if (missing.length > 0) return { config: null, missing: [...missing] };
  const tokenKey = Buffer.from((env['PINTEREST_TOKEN_KEY'] ?? '').trim(), 'base64');
  if (tokenKey.length !== 32) {
    throw new PinterestConfigError('PINTEREST_TOKEN_KEY must be 32 random bytes in base64 (for example: openssl rand -base64 32).');
  }
  return {
    config: {
      appId: (env['PINTEREST_APP_ID'] ?? '').trim(),
      appSecret: (env['PINTEREST_APP_SECRET'] ?? '').trim(),
      redirectUri: (env['PINTEREST_REDIRECT_URI'] ?? '').trim(),
      tokenKey,
      apiBase: apiBase.replace(/\/$/, ''),
      oauthUrl,
    },
    missing: [],
  };
}

/* ── tokens at rest ── */

export function encryptToken(key: Buffer, token: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `v1:${nonce.toString('base64')}:${ciphertext.toString('base64')}:${cipher.getAuthTag().toString('base64')}`;
}

export function decryptToken(key: Buffer, stored: string): string {
  const [version, nonce, ciphertext, tag] = stored.split(':');
  if (version !== 'v1' || nonce === undefined || ciphertext === undefined || tag === undefined) {
    throw new Error('stored token is not in the v1 encrypted shape');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

/* ── the API ── */

export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
  scopes: string;
}

export type ApiAnswer =
  | { kind: 'ok'; body: Record<string, unknown> }
  | { kind: 'unauthorized' }
  | { kind: 'access_denied' }
  | { kind: 'rate_limited'; resetAt: string | null }
  | { kind: 'not_found' }
  | { kind: 'unavailable' };

const TIMEOUT_MS = 15_000;

async function readBody(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

/** Pinterest's answer, as one of the states the screen knows. Never a token in it. */
async function classify(response: Response): Promise<ApiAnswer> {
  if (response.ok) return { kind: 'ok', body: await readBody(response) };
  if (response.status === 401) return { kind: 'unauthorized' };
  if (response.status === 404) return { kind: 'not_found' };
  if (response.status === 429) {
    const reset = response.headers.get('x-ratelimit-reset');
    const seconds = reset === null ? NaN : Number(reset);
    return {
      kind: 'rate_limited',
      // `x-ratelimit-reset` is seconds; read as an epoch when it is one, as a delay otherwise.
      resetAt: Number.isFinite(seconds) ? new Date(seconds > 1e9 ? seconds * 1000 : Date.now() + seconds * 1000).toISOString() : null,
    };
  }
  if (response.status === 403) {
    const text = JSON.stringify(await readBody(response));
    // Any other 403 (a missing scope, a suspended app) is not fixed by a
    // refresh; it is reported as unavailable rather than retried.
    return text.includes('PINNER_DATA_ACCESS_DENIED') ? { kind: 'access_denied' } : { kind: 'unavailable' };
  }
  return { kind: 'unavailable' };
}

export async function apiGet(config: PinterestConfig, path: string, accessToken: string): Promise<ApiAnswer> {
  try {
    const response = await fetch(`${config.apiBase}${path}`, {
      headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await classify(response);
  } catch {
    return { kind: 'unavailable' };
  }
}

/** The token endpoint: HTTP Basic auth, form-encoded. NULL when Pinterest refuses. */
export async function tokenRequest(config: PinterestConfig, form: Record<string, string>): Promise<TokenSet | null> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}/v5/oauth/token`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${config.appId}:${config.appSecret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const body = await readBody(response);
  const access = body['access_token'];
  const refresh = body['refresh_token'];
  const expiresIn = Number(body['expires_in']);
  const refreshExpiresIn = Number(body['refresh_token_expires_in']);
  if (typeof access !== 'string' || typeof refresh !== 'string' || !Number.isFinite(expiresIn)) return null;
  const now = Date.now();
  return {
    accessToken: access,
    refreshToken: refresh,
    accessExpiresAt: new Date(now + expiresIn * 1000),
    refreshExpiresAt: new Date(now + (Number.isFinite(refreshExpiresIn) ? refreshExpiresIn : 60 * 24 * 3600) * 1000),
    scopes: typeof body['scope'] === 'string' ? body['scope'] : PINTEREST_SCOPES,
  };
}

/** The pin's image Pinterest names: 1200x, else the largest present. */
export function pinImage(pin: Record<string, unknown>, prefer: string): string | null {
  const media = pin['media'] as { images?: Record<string, { url?: unknown; width?: unknown }> } | undefined;
  const images = media?.images;
  if (images === undefined) return null;
  const preferred = images[prefer]?.url;
  if (typeof preferred === 'string') return preferred;
  const sizes = Object.entries(images)
    .filter((entry): entry is [string, { url: string; width?: unknown }] => typeof entry[1]?.url === 'string')
    .map(([key, v]) => ({ url: v.url, width: typeof v.width === 'number' ? v.width : Number.parseInt(key, 10) || 0 }))
    .sort((a, b) => b.width - a.width);
  return sizes[0]?.url ?? null;
}
