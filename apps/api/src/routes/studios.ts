/**
 * THE STUDIO SWITCHER (0191).
 *
 *   GET  /v1/me/studios                 every studio the signed-in person belongs to: its id, its name, their role
 *                                       there, and which one this request is in — nothing else about any of them
 *   POST /v1/me/studios/:orgId/switch   a session in one of those studios, minted the way accepting an invitation
 *                                       mints one (routes/invitations.ts)
 *
 * A sign-in opens on the person's home studio (app.auth_home_org: owner first). That rule stays: the platform
 * console's people pages read the same function. So a student who joined a class through its link is back in
 * their own studio after the next sign-in, and this is the way back to the class.
 *
 * ── ANOTHER STUDIO IS A 404 ──
 *
 * Switching to a studio the person is not a member of answers exactly what a studio that does not exist answers,
 * so the route says nothing about which ids are real.
 *
 * ── THE SESSION THE SWITCH CAME FROM IS ENDED ──
 *
 * One browser, one session: the new one replaces it in the cookies, so the old one would otherwise sit in
 * Settings › Security as a second sign-in on the same device after every switch.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { mintToken, newSecret, type SessionCache, TOKEN_TTL_SECONDS } from '../auth/session.js';
import { isSecureConnection, openingProject } from './auth.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NOT_YOUR_STUDIO = 'There is no such studio among yours.';
export const NO_PRODUCTION = 'That studio has no open production to open on yet. Ask its owner to start one.';

export interface Studio {
  orgId: string;
  name: string;
  /** Their role in that studio: owner, admin, designer, viewer or guest. */
  role: string;
  /** The studio this request was made in. */
  current: boolean;
}

export interface StudiosOptions {
  jwtSecret: string;
  sessions: SessionCache;
  trustProxy: boolean;
  now?: () => number;
}

export function registerStudios(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: StudiosOptions): void {
  const now = options.now ?? (() => Date.now());

  app.get('/v1/me/studios', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ org_id: string; org_name: string; role: string }[]>`select org_id::text, org_name, role from app.my_studios()`;
    const studios: Studio[] = rows.map((r) => ({ orgId: r.org_id, name: r.org_name, role: r.role, current: r.org_id === membership.orgId }));
    return { studios };
  }));

  app.post('/v1/me/studios/:orgId/switch', async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: NOT_YOUR_STUDIO });
    const [m] = await sql<{ role: string | null }[]>`select app.auth_membership(${userId}::uuid, ${orgId}::uuid) as role`;
    const role = m?.role ?? null;
    if (role === null) return reply.code(404).send({ error: NOT_YOUR_STUDIO });
    // The production it opens on, by the sign-in's own rule. A studio with none would leave the browser holding a
    // session no page can use (every page is a production's), so the person stays where they are instead.
    const projectId = await openingProject(sql, userId, orgId);
    if (projectId === '') return reply.code(409).send({ error: NO_PRODUCTION });
    const secret = newSecret();
    const agent = request.headers['user-agent'];
    const [s] = await sql<{ id: string }[]>`select app.auth_session_start(${userId}::uuid, ${orgId}::uuid, ${secret.hash}, ${typeof agent === 'string' ? agent : null}) as id`;
    const sid = s?.id ?? '';
    const [me] = await sql<{ persona: string | null }[]>`select persona from app.auth_me(${userId}::uuid)`;
    const previous = request.sessionId;
    if (previous !== undefined && previous !== sid) {
      await sql`select app.auth_session_revoke(${previous}::uuid, ${userId}::uuid)`;
      options.sessions.forget(previous);
    }
    return {
      token: mintToken({ sub: userId, sid, persona: me?.persona ?? null, role }, options.jwtSecret, Math.floor(now() / 1000)),
      refreshToken: `${sid}.${secret.token}`,
      orgId, projectId, expiresInSeconds: TOKEN_TTL_SECONDS, persona: me?.persona ?? null,
      secure: isSecureConnection(request, options.trustProxy),
    };
  });
}
