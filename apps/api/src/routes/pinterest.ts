/**
 * PINTEREST CONNECT ROUTES — a person's own boards, browsed through the
 * official API, and one pin brought onto a moodboard.
 *
 * Every query on `pinterest_connections` filters on the signed-in user as well
 * as the org (RLS), so nobody can use a teammate's connection. Tokens never
 * leave this process: not in a response, an error, or a log line.
 *
 * Errors become states the screen knows:
 *   not connected            409 pinterest_not_connected
 *   refresh failed           409 pinterest_reconnect (status set needs_reconnect)
 *   Pinterest 429            429 pinterest_rate_limited, with resetAt when known
 *   403 PINNER_DATA_ACCESS_DENIED  403 pinterest_access_denied (not retried; still active)
 *   5xx / no answer          502 pinterest_unavailable
 */
import { randomBytes } from 'node:crypto';

import type { FastifyInstance, FastifyReply } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import {
  apiGet, decryptToken, encryptToken, pinImage, PINTEREST_SCOPES, tokenRequest,
  type ApiAnswer, type PinterestConfig, type TokenSet,
} from '../moodboards/pinterest.js';
import { canonicalPinUrl } from '../moodboards/link-import/recognise.js';
import type { Storage } from '../storage.js';
import { PINTEREST_NOT_COPIED } from '../moodboards/pinterest-policy.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const PAGE_SIZE = 50;
const BOOKMARK = /^[A-Za-z0-9+/=_-]{1,512}$/;

interface ConnectionRow {
  id: string; access_token_enc: string; refresh_token_enc: string; access_expires_at: Date;
  refresh_expires_at: Date; pinterest_username: string | null; status: string;
}

export interface PinterestRouteOptions {
  pinterest: PinterestConfig | null;
  moodboards: MoodboardConfig;
}

async function storeTokens(tx: OrgTx, config: PinterestConfig, membership: Membership, tokens: TokenSet, username: string | null): Promise<void> {
  await tx`
    insert into pinterest_connections (org_id, user_id, access_token_enc, refresh_token_enc, access_expires_at,
      refresh_expires_at, scopes, pinterest_username, status)
    values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${encryptToken(config.tokenKey, tokens.accessToken)},
      ${encryptToken(config.tokenKey, tokens.refreshToken)}, ${tokens.accessExpiresAt}, ${tokens.refreshExpiresAt},
      ${tokens.scopes}, ${username}, 'active')
    on conflict (org_id, user_id) do update set
      access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc,
      access_expires_at = excluded.access_expires_at, refresh_expires_at = excluded.refresh_expires_at,
      scopes = excluded.scopes, pinterest_username = coalesce(excluded.pinterest_username, pinterest_connections.pinterest_username),
      status = 'active', updated_at = now()`;
}

/** A call made with the person's own connection, refreshing once on expiry or a 401. Shared with routes/pinterest-boards.ts. */
export async function withConnection(
  tx: OrgTx, config: PinterestConfig, membership: Membership, call: (accessToken: string) => Promise<ApiAnswer>,
): Promise<ApiAnswer | { kind: 'not_connected' } | { kind: 'reconnect' }> {
  const [row] = await tx<ConnectionRow[]>`
    select id, access_token_enc, refresh_token_enc, access_expires_at, refresh_expires_at, pinterest_username, status
    from pinterest_connections where user_id = ${membership.userId}::uuid`;
  if (row === undefined) return { kind: 'not_connected' };
  if (row.status !== 'active') return { kind: 'reconnect' };

  const refresh = async (): Promise<string | null> => {
    const tokens = await tokenRequest(config, {
      grant_type: 'refresh_token', refresh_token: decryptToken(config.tokenKey, row.refresh_token_enc),
    });
    if (tokens === null) {
      await tx`update pinterest_connections set status = 'needs_reconnect', updated_at = now()
               where id = ${row.id}::uuid and user_id = ${membership.userId}::uuid`;
      return null;
    }
    // The NEW refresh token replaces the stored one — Pinterest issues one on every refresh.
    await storeTokens(tx, config, membership, tokens, row.pinterest_username);
    return tokens.accessToken;
  };

  let access = row.access_expires_at.getTime() <= Date.now() ? await refresh() : decryptToken(config.tokenKey, row.access_token_enc);
  if (access === null) return { kind: 'reconnect' };
  let answer = await call(access);
  if (answer.kind === 'unauthorized') {
    access = await refresh();
    if (access === null) return { kind: 'reconnect' };
    answer = await call(access);
    if (answer.kind === 'unauthorized') return { kind: 'reconnect' };
  }
  return answer;
}

/** Every non-ok answer as the status and body the screen expects. */
export function refuse(reply: DeferredReply, answer: Exclude<Awaited<ReturnType<typeof withConnection>>, { kind: 'ok' }>): DeferredReply {
  switch (answer.kind) {
    case 'not_connected': return reply.code(409).send({ error: 'pinterest_not_connected' });
    case 'reconnect': return reply.code(409).send({ error: 'pinterest_reconnect' });
    case 'rate_limited': return reply.code(429).send({ error: 'pinterest_rate_limited', resetAt: answer.resetAt });
    case 'access_denied': return reply.code(403).send({ error: 'pinterest_access_denied' });
    case 'not_found': return reply.code(404).send({ error: 'pinterest_not_found' });
    default: return reply.code(502).send({ error: 'pinterest_unavailable' });
  }
}

function bookmarkParam(request: { query: unknown }): string | null | 'invalid' {
  const raw = (request.query as { bookmark?: string }).bookmark;
  if (raw === undefined || raw === '') return null;
  return BOOKMARK.test(raw) ? raw : 'invalid';
}


export function registerPinterest(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: PinterestRouteOptions): void {
  const { pinterest: config } = options;
  const off = (reply: DeferredReply | FastifyReply) => reply.code(404).send({ error: 'pinterest connect is not set up on this server' });

  app.get('/v1/pinterest/status', orgRoute(async ({ tx, membership, reply }) => {
    if (config === null) return off(reply);
    const [row] = await tx<{ pinterest_username: string | null; status: string }[]>`
      select pinterest_username, status from pinterest_connections where user_id = ${membership.userId}::uuid`;
    return row === undefined
      ? { connected: false, username: null, status: null }
      : { connected: true, username: row.pinterest_username, status: row.status };
  }));

  app.get('/v1/pinterest/connect/start', orgRoute(async ({ tx, membership, reply }) => {
    if (config === null) return off(reply);
    const state = randomBytes(32).toString('hex');
    await tx`insert into pinterest_oauth_states (state, org_id, user_id, expires_at)
             values (${state}, ${membership.orgId}::uuid, ${membership.userId}::uuid, ${new Date(Date.now() + STATE_TTL_MS)})`;
    const url = new URL(config.oauthUrl);
    url.searchParams.set('client_id', config.appId);
    url.searchParams.set('redirect_uri', config.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', PINTEREST_SCOPES);
    url.searchParams.set('state', state);
    return { url: url.toString() };
  }));

  app.post('/v1/pinterest/connect/callback', orgRoute(async ({ tx, membership, request, reply }) => {
    if (config === null) return off(reply);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const { code, state } = body;
    if (typeof code !== 'string' || code === '' || code.length > 2000 || typeof state !== 'string' || !/^[0-9a-f]{64}$/.test(state)) {
      return reply.code(400).send({ error: 'invalid_state' });
    }
    // The state: exists, is this person's in this org, not expired, not used. Then used.
    const used = await tx<{ state: string }[]>`
      update pinterest_oauth_states set used_at = now()
      where state = ${state} and user_id = ${membership.userId}::uuid and used_at is null and expires_at > now()
      returning state`;
    if (used[0] === undefined) return reply.code(400).send({ error: 'invalid_state' });

    const tokens = await tokenRequest(config, { grant_type: 'authorization_code', code, redirect_uri: config.redirectUri });
    if (tokens === null) return reply.code(502).send({ error: 'pinterest_unavailable' });
    const account = await apiGet(config, '/v5/user_account', tokens.accessToken);
    const username = account.kind === 'ok' && typeof account.body['username'] === 'string' ? account.body['username'].slice(0, 100) : null;
    await storeTokens(tx, config, membership, tokens, username === '' ? null : username);
    return { connected: true, username };
  }));

  app.post('/v1/pinterest/disconnect', orgRoute(async ({ tx, membership, reply }) => {
    if (config === null) return off(reply);
    const deleted = await tx<{ id: string }[]>`
      delete from pinterest_connections where user_id = ${membership.userId}::uuid returning id`;
    return { disconnected: deleted.length > 0 };
  }));

  app.get('/v1/pinterest/boards', orgRoute(async ({ tx, membership, request, reply }) => {
    if (config === null) return off(reply);
    const bookmark = bookmarkParam(request);
    if (bookmark === 'invalid') return reply.code(400).send({ error: 'bookmark is not valid' });
    const path = `/v5/boards?page_size=${PAGE_SIZE}${bookmark === null ? '' : `&bookmark=${encodeURIComponent(bookmark)}`}`;
    const answer = await withConnection(tx, config, membership, (token) => apiGet(config, path, token));
    if (answer.kind !== 'ok') return refuse(reply, answer);
    const items = Array.isArray(answer.body['items']) ? answer.body['items'] as Record<string, unknown>[] : [];
    return {
      boards: items.filter((b) => typeof b['id'] === 'string').map((b) => ({
        id: b['id'] as string,
        name: typeof b['name'] === 'string' ? b['name'] : 'Untitled board',
        pinCount: typeof b['pin_count'] === 'number' ? b['pin_count'] : null,
      })),
      bookmark: typeof answer.body['bookmark'] === 'string' ? answer.body['bookmark'] : null,
    };
  }));

  app.get('/v1/pinterest/boards/:boardId/pins', orgRoute(async ({ tx, membership, request, reply }) => {
    if (config === null) return off(reply);
    const { boardId } = request.params as { boardId: string };
    if (!/^[0-9]{1,25}$/.test(boardId)) return reply.code(400).send({ error: 'board id is not valid' });
    const bookmark = bookmarkParam(request);
    if (bookmark === 'invalid') return reply.code(400).send({ error: 'bookmark is not valid' });
    const path = `/v5/boards/${boardId}/pins?page_size=${PAGE_SIZE}${bookmark === null ? '' : `&bookmark=${encodeURIComponent(bookmark)}`}`;
    const answer = await withConnection(tx, config, membership, (token) => apiGet(config, path, token));
    if (answer.kind !== 'ok') return refuse(reply, answer);
    const items = Array.isArray(answer.body['items']) ? answer.body['items'] as Record<string, unknown>[] : [];
    return {
      pins: items.filter((p) => typeof p['id'] === 'string' && /^[0-9]{1,25}$/.test(p['id'] as string)).map((p) => ({
        id: p['id'] as string,
        title: typeof p['title'] === 'string' && p['title'].trim() !== '' ? p['title'] : null,
        link: canonicalPinUrl(p['id'] as string),
        // Shown by the browser directly; the server never downloads these to browse.
        imageUrl: pinImage(p, '600x'),
      })),
      bookmark: typeof answer.body['bookmark'] === 'string' ? answer.body['bookmark'] : null,
    };
  }));

  /* ── one pin onto a moodboard, looked up through the API, never from the client ── */
  // A PIN IS NOT COPIED ONTO A MOODBOARD. Pinterest's guidelines forbid an app
  // storing what it reads through the API (moodboards/pinterest-policy.ts); the
  // Pinterest tab shows pins live with their link back instead.
  app.post('/v1/moodboards/:id/images/from-pinterest', orgRoute(async ({ reply }) => reply.code(410).send(PINTEREST_NOT_COPIED)));
}
