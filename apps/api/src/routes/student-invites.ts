/**
 * A CLASS JOIN LINK (0191) — how a student comes into their teacher's studio.
 *
 * A student who signs up gets a studio of their own, where nobody but them
 * could approve a registration. So the people who teach in a studio make one
 * link for their class, and a student account that opens it joins the studio,
 * registers there, and is approved by its owner or the teacher they name.
 *
 *   GET    /v1/students/invites                   the studio's live link, for its team (never the token: only its hash is kept)
 *   POST   /v1/students/invites                   make one, when none is live                       → the token, once
 *   POST   /v1/students/invites/regenerate        revoke the live one (if any) and make a new one    → the token, once
 *   DELETE /v1/students/invites                   revoke the live one
 *   GET    /v1/students/invites/:token            what the link is, for the signed-in person holding it
 *   POST   /v1/students/invites/:token/accept     join, and a session in that studio
 *
 * ── WHO MAKES ONE ──
 *
 * An owner, admin or designer of the studio — the people who teach there — and
 * never an account made for a student, even one that owns a studio: a class
 * link from a student would let classmates approve each other. The table's
 * policy admits the three roles; the account type is checked here.
 *
 * ── THE TOKEN ──
 *
 * 32 random bytes, kept only as their SHA-256, as an invitation is
 * (routes/invitations.ts). So the link is shown ONCE, when it is made; after
 * that the studio sees when it ends, and makes a new one to share it again.
 * At most 30 days (0191's `expiry_valid`), and one live link per studio
 * (`student_join_links_one_live`).
 *
 * ── WHAT JOINING MAKES ──
 *
 * A `viewer` membership (0191's app.student_join): the least role that still
 * reaches the Students workspace and its registration. A `guest` is confined
 * to auth/guests.ts's routes, which name none of them. A guest of the studio
 * becomes a viewer; any other membership is left as it is.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { mintToken, newSecret, sha256hex, TOKEN_TTL_SECONDS } from '../auth/session.js';
import { withOrgContext, type Membership, type OrgTx } from '../org-context.js';

/** How long a link works: 0191's `expiry_valid` allows no more. */
export const LINK_DAYS = 30;
export const NOT_A_TEACHER = 'A class link is made by the people who teach in this studio: its owners, admins and designers.';
export const STUDENT_CANNOT_MAKE = 'A class link is made by a teacher. An account made for a student cannot make one.';
export const LINK_ALREADY_LIVE = 'This studio already has a live class link. Make a new one to replace it, or stop it first.';
export const NO_LIVE_LINK = 'This studio has no live class link.';
export const LINK_UNKNOWN = 'This class link is not one we know. Ask your teacher for the current link.';
export const LINK_REVOKED = 'This class link was stopped by the studio. Ask your teacher for the current link.';
export const LINK_EXPIRED = 'This class link has expired. Ask your teacher for a new one.';
export const NOT_A_STUDENT = 'A class link is for student accounts. This account was made for another role, so it cannot join a class through it.';

/** `expired` is the database's clock, the one app.student_join reads: the two never disagree about a link. */
interface LinkRow { id: string; created_at: Date; expires_at: Date; expired: boolean; made_by: string }

const toLink = (r: LinkRow): Record<string, unknown> => ({
  id: r.id, createdAt: r.created_at.toISOString(), expiresAt: r.expires_at.toISOString(), expired: r.expired, madeBy: r.made_by,
});

export function registerStudentInvites(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: { publicUrl: string; jwtSecret: string; now?: () => number }): void {
  const now = options.now ?? (() => Date.now());

  /** Null when the caller may manage the studio's class link; otherwise the sentence that refuses them. */
  const refusal = async (tx: OrgTx, membership: Membership): Promise<string | null> => {
    if (!['owner', 'admin', 'designer'].includes(membership.role)) return NOT_A_TEACHER;
    const [me] = await tx<{ persona: string | null }[]>`select persona from app.auth_me(${membership.userId}::uuid)`;
    return me?.persona === 'student' ? STUDENT_CANNOT_MAKE : null;
  };

  /** The studio's one unrevoked link, live or expired. The policy has narrowed this to the studio's team. */
  const current = async (tx: OrgTx): Promise<LinkRow | undefined> => (await tx<LinkRow[]>`
    select l.id::text, l.created_at, l.expires_at, l.expires_at <= now() as expired, coalesce(nullif(btrim(u.display_name), ''), u.email) as made_by
    from student_join_links l join users u on u.id = l.created_by where l.revoked_at is null`)[0];

  const revoke = async (tx: OrgTx, membership: Membership): Promise<number> =>
    (await tx`update student_join_links set revoked_at = now(), revoked_by = ${membership.userId}::uuid where revoked_at is null returning id`).length;

  /** A new link: the token leaves this function once, in the reply, and is never stored. */
  const make = async (tx: OrgTx, membership: Membership): Promise<Record<string, unknown>> => {
    const t = newSecret();
    const [row] = await tx<LinkRow[]>`
      insert into student_join_links (org_id, token_hash, created_by, expires_at)
      values (${membership.orgId}, ${t.hash}, ${membership.userId}::uuid, now() + interval '30 days')
      returning id::text, created_at, expires_at, false as expired, (select coalesce(nullif(btrim(display_name), ''), email) from users where id = ${membership.userId}::uuid) as made_by`;
    if (row === undefined) throw new Error('impossible: the class link was not written');
    return { link: toLink(row), token: t.token, url: `${options.publicUrl}/students/join/${encodeURIComponent(t.token)}` };
  };

  app.get('/v1/students/invites', orgRoute(async ({ tx, membership }) => {
    if ((await refusal(tx, membership)) !== null) return { canManage: false, link: null };
    const row = await current(tx);
    return { canManage: true, link: row === undefined ? null : toLink(row) };
  }));

  app.post('/v1/students/invites', orgRoute(async ({ tx, membership, reply }) => {
    const refused = await refusal(tx, membership);
    if (refused !== null) return reply.code(403).send({ error: refused });
    const live = await current(tx);
    if (live !== undefined && !live.expired) return reply.code(409).send({ error: LINK_ALREADY_LIVE });
    // An expired link that nobody stopped is stopped now: one unrevoked link per studio.
    if (live !== undefined) await revoke(tx, membership);
    return reply.code(201).send(await make(tx, membership));
  }));

  app.post('/v1/students/invites/regenerate', orgRoute(async ({ tx, membership, reply }) => {
    const refused = await refusal(tx, membership);
    if (refused !== null) return reply.code(403).send({ error: refused });
    await revoke(tx, membership);
    return reply.code(201).send(await make(tx, membership));
  }));

  app.delete('/v1/students/invites', orgRoute(async ({ tx, membership, reply }) => {
    const refused = await refusal(tx, membership);
    if (refused !== null) return reply.code(403).send({ error: refused });
    if ((await revoke(tx, membership)) === 0) return reply.code(404).send({ error: NO_LIVE_LINK });
    return reply.code(204).send(undefined);
  }));

  /* ── the student's side: signed in, in whatever studio they are in now ── */

  app.get('/v1/students/invites/:token', async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const { token } = request.params as { token: string };
    const [l] = await sql<{ org_id: string; org_name: string; made_by: string; expires_at: Date; state: 'open' | 'expired' | 'revoked'; persona: string | null; member_role: string | null }[]>`
      select org_id, org_name, made_by, expires_at, state, persona, member_role from app.student_join_link_by_token(${sha256hex(token)}, ${userId}::uuid)`;
    if (l === undefined) return reply.code(404).send({ error: LINK_UNKNOWN });
    const member = l.member_role !== null && l.member_role !== 'guest';
    return {
      organisation: l.org_name, madeBy: l.made_by, expiresAt: l.expires_at.toISOString(), state: l.state,
      student: l.persona === 'student', alreadyMember: member,
      canJoin: l.state === 'open' && l.persona === 'student',
    };
  });

  app.post('/v1/students/invites/:token/accept', async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const { token } = request.params as { token: string };
    const [j] = await sql<{ org_id: string | null; outcome: string }[]>`select org_id, outcome from app.student_join(${sha256hex(token)}, ${userId}::uuid)`;
    const outcome = j?.outcome ?? 'unknown';
    if (outcome === 'unknown' || j?.org_id === null || j?.org_id === undefined) return reply.code(404).send({ error: LINK_UNKNOWN });
    if (outcome === 'revoked') return reply.code(410).send({ error: LINK_REVOKED });
    if (outcome === 'expired') return reply.code(410).send({ error: LINK_EXPIRED });
    if (outcome === 'not_student') return reply.code(403).send({ error: NOT_A_STUDENT });
    if (outcome !== 'joined' && outcome !== 'already_member') throw new Error(`impossible: app.student_join answered ${outcome}`);
    const orgId = j.org_id;
    // A session in the class's studio, as accepting an invitation gives one (routes/invitations.ts).
    const secret = newSecret();
    const agent = request.headers['user-agent'];
    const [s] = await sql<{ id: string }[]>`select app.auth_session_start(${userId}::uuid, ${orgId}::uuid, ${secret.hash}, ${typeof agent === 'string' ? agent : null}) as id`;
    const [m] = await sql<{ role: string | null }[]>`select app.auth_membership(${userId}::uuid, ${orgId}::uuid) as role`;
    const [me] = await sql<{ persona: string | null }[]>`select persona from app.auth_me(${userId}::uuid)`;
    // The studio's first open production, as a sign-in opens on one when nothing else says which.
    const projectId = await withOrgContext(sql, userId, orgId, async (tx) =>
      (await tx<{ id: string }[]>`select id::text from projects where archived_at is null order by created_at, id limit 1`)[0]?.id ?? '');
    return {
      token: mintToken({ sub: userId, sid: s?.id ?? '', persona: me?.persona ?? null, role: m?.role ?? 'viewer' }, options.jwtSecret, Math.floor(now() / 1000)),
      refreshToken: `${s?.id ?? ''}.${secret.token}`,
      orgId, projectId, expiresInSeconds: TOKEN_TTL_SECONDS, persona: me?.persona ?? null,
      joined: outcome === 'joined',
    };
  });
}
