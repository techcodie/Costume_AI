/**
 * JOINING A PRODUCTION BY INVITATION — Update 5, Prompt 6 (0123).
 *
 *   POST   /v1/projects/:id/invitations   {email, persona, projectRole, characterId?}   owners, admins, designers; verified
 *   GET    /v1/invitations/:token          what the link is for (no token needed to ask)
 *   POST   /v1/invitations/:token/accept   the signed-in person whose email it names → a session in that organisation
 *   DELETE /v1/projects/:id/invitations/:invitationId   an invitation not yet accepted
 *   PATCH  /v1/me/account                  {name?, answers?}
 *
 * The token is 32 random bytes, mailed once and stored only as its SHA-256.
 * Accepting makes the person a guest of the organisation (unless already a
 * member) with their role on the production (0123's app.invitation_accept).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import { checkAnswers, isPersona } from '../accounts/roles.js';
import type { OrgRouteWrapper } from '../app.js';
import { mintToken, newSecret, sha256hex, TOKEN_TTL_SECONDS } from '../auth/session.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PROJECT_ROLES = ['designer', 'assistant', 'director', 'producer', 'cast', 'crew', 'production_house'] as const;
const ROLE_LABEL: Record<string, string> = {
  designer: 'designer', assistant: 'assistant', director: 'director', producer: 'producer', cast: 'cast', crew: 'crew', production_house: 'production house',
};

export function registerInvitations(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: { publicUrl: string; jwtSecret: string; now?: () => number }): void {
  const now = options.now ?? (() => Date.now());

  app.post('/v1/projects/:id/invitations', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!['owner', 'admin', 'designer'].includes(membership.role)) return reply.code(403).send({ error: 'Only the studio’s owners, admins and designers invite people.' });
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'production not found' });
    const [project] = await tx<{ title: string }[]>`select title from projects where id = ${id}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'production not found' });
    const [me] = await tx<{ verified: boolean; display_name: string | null; email: string }[]>`select verified, display_name, email from app.auth_me(${membership.userId}::uuid)`;
    if (me?.verified !== true) return reply.code(403).send({ error: 'Confirm your email first: inviting waits for it.' });
    const b = (request.body ?? {}) as { email?: unknown; persona?: unknown; projectRole?: unknown; characterId?: unknown };
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!EMAIL.test(email) || email.length > 200) return reply.code(400).send({ error: 'Enter the email address to invite.' });
    if (!isPersona(b.persona)) return reply.code(400).send({ error: 'Choose the role they sign up as.' });
    if (typeof b.projectRole !== 'string' || !(PROJECT_ROLES as readonly string[]).includes(b.projectRole)) return reply.code(400).send({ error: `projectRole must be one of ${PROJECT_ROLES.join(', ')}` });
    let characterId: string | null = null;
    if (b.projectRole === 'cast') {
      if (typeof b.characterId !== 'string' || !UUID.test(b.characterId)) return reply.code(400).send({ error: 'A cast member is invited to play a character: choose one.' });
      const [ch] = await tx<{ id: string }[]>`select id from characters where id = ${b.characterId}::uuid and project_id = ${id}::uuid`;
      if (ch === undefined) return reply.code(400).send({ error: 'That character is not in this production.' });
      characterId = ch.id;
    }
    const t = newSecret();
    const [inv] = await tx<{ id: string; expires_at: Date }[]>`
      insert into invitations (org_id, project_id, email, persona, project_role, character_id, token_hash, invited_by, expires_at)
      values (${membership.orgId}, ${id}::uuid, ${email}, ${b.persona}, ${b.projectRole}, ${characterId}, ${t.hash}, ${membership.userId}, now() + interval '14 days')
      returning id, expires_at`;
    const inviter = me.display_name ?? me.email;
    const mailId = await enqueueMail(tx, membership, {
      to: email, kind: 'invite',
      ...layout({
        subject: `${inviter} invited you to ${project.title} on Costume AI`,
        heading: `${inviter} invited you to ${project.title}`,
        paragraphs: [`You are invited as ${ROLE_LABEL[b.projectRole] ?? b.projectRole}. The link works for fourteen days.`],
        button: { label: 'Accept the invitation', href: `${options.publicUrl}/invite/${encodeURIComponent(t.token)}` },
      }),
    });
    return reply.code(201).send({ id: inv?.id, expiresAt: inv?.expires_at, mailId });
  }));

  app.delete('/v1/projects/:id/invitations/:invitationId', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!['owner', 'admin', 'designer'].includes(membership.role)) return reply.code(403).send({ error: 'Only the studio’s owners, admins and designers manage invitations.' });
    const { id, invitationId } = request.params as { id: string; invitationId: string };
    if (!UUID.test(id) || !UUID.test(invitationId)) return reply.code(404).send({ error: 'invitation not found' });
    const gone = await tx`delete from invitations where id = ${invitationId}::uuid and project_id = ${id}::uuid and accepted_at is null returning id`;
    return gone.length === 0 ? reply.code(404).send({ error: 'invitation not found' }) : reply.code(204).send(undefined);
  }));

  app.get('/v1/invitations/:token', async (request: FastifyRequest, reply: FastifyReply) => {
    const { token } = request.params as { token: string };
    const [inv] = await sql<{ email: string; persona: string; project_role: string; inviter: string; org_name: string; project_title: string | null; expired: boolean; accepted: boolean }[]>`
      select email, persona, project_role, inviter, org_name, project_title, expired, accepted from app.invitation_by_token(${sha256hex(token)})`;
    if (inv === undefined) return reply.code(404).send({ error: 'This invitation link is not one we know.' });
    return {
      inviter: inv.inviter, organisation: inv.org_name, production: inv.project_title, email: inv.email,
      persona: inv.persona, projectRole: inv.project_role, expired: inv.expired, accepted: inv.accepted,
    };
  });

  app.post('/v1/invitations/:token/accept', async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const { token } = request.params as { token: string };
    const [acc] = await sql<{ org_id: string; project_id: string | null }[]>`select org_id, project_id from app.invitation_accept(${sha256hex(token)}, ${userId}::uuid)`;
    if (acc === undefined) return reply.code(400).send({ error: 'This invitation could not be accepted: it has expired, was already used, or is for a different email.' });
    const secret = newSecret();
    const agent = request.headers['user-agent'];
    const [s] = await sql<{ id: string }[]>`select app.auth_session_start(${userId}::uuid, ${acc.org_id}::uuid, ${secret.hash}, ${typeof agent === 'string' ? agent : null}) as id`;
    const [m] = await sql<{ role: string | null }[]>`select app.auth_membership(${userId}::uuid, ${acc.org_id}::uuid) as role`;
    const [me] = await sql<{ persona: string | null }[]>`select persona from app.auth_me(${userId}::uuid)`;
    return {
      token: mintToken({ sub: userId, sid: s?.id ?? '', persona: me?.persona ?? null, role: m?.role ?? 'guest' }, options.jwtSecret, Math.floor(now() / 1000)),
      refreshToken: `${s?.id ?? ''}.${secret.token}`,
      orgId: acc.org_id, projectId: acc.project_id ?? '', expiresInSeconds: TOKEN_TTL_SECONDS,
    };
  });

  app.patch('/v1/me/account', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as { name?: unknown; answers?: unknown };
    if (b.name !== undefined) {
      if (typeof b.name !== 'string' || b.name.trim() === '' || b.name.trim().length > 120) return reply.code(400).send({ error: 'Enter your name (120 characters or fewer).' });
      await tx`select app.auth_set_name(${membership.userId}::uuid, ${b.name})`;
    }
    if (b.answers !== undefined) {
      const [me] = await tx<{ persona: string | null }[]>`select persona from app.auth_me(${membership.userId}::uuid)`;
      if (!isPersona(me?.persona)) return reply.code(400).send({ error: 'Your account has no role to answer for.' });
      const checked = checkAnswers(me.persona, b.answers);
      if (!checked.ok) return reply.code(400).send({ error: checked.error });
      await tx`select app.auth_save_answers(${membership.userId}::uuid, ${JSON.stringify(checked.answers)}::text::jsonb)`;
    }
    return { saved: true };
  }));

}
