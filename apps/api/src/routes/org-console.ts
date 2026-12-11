/**
 * THE STUDIO'S CONTROL ROOM — Update 5, Prompt 16a (D57). For an
 * organisation's owners and admins; everyone else is refused here and sees
 * only their own preferences on /settings.
 *
 *   GET    /v1/org/overview                    members, productions, storage and AI spend against the plan, the plan, what needs attention
 *   GET    /v1/org/people                      members and their roles
 *   PUT    /v1/org/people/:userId/role         {role}            admin, designer or viewer
 *   DELETE /v1/org/people/:userId?confirm=     the studio's name typed; their sessions here end at once
 *   GET    /v1/org/invitations                 every invitation not yet accepted
 *   POST   /v1/org/invitations/:id/resend      a new link, mailed; the old one stops working
 *   DELETE /v1/org/invitations/:id
 *   GET    /v1/org/ownership                   a hand-over waiting, if any
 *   POST   /v1/org/ownership                   {userId, confirm}  owners only; the new owner accepts by email
 *   DELETE /v1/org/ownership                   cancel it
 *   POST   /v1/org/ownership/accept            {token}            the person it was offered to
 *   GET    /v1/org/productions                 every production, active and archived
 *   POST   /v1/projects/:id/archive            read-only, and out of every list and picker but "Archived"
 *   POST   /v1/projects/:id/restore
 *   GET    /v1/org/storage                     storage by kind, and the ten largest files with where they are used
 *   GET    /v1/org/connections                 each service by name: Ready, not set up, or turned off — never a key
 *   GET    /v1/org/branding    PUT /v1/org/branding {printedName, logoFileId}
 *
 * Nothing here deletes a production. A destructive action (removing a
 * member, handing the studio over) needs the studio's name typed.
 *
 * ACTIVITY (Prompt 15e): archive, restore, a role changed, a member
 * removed, an invitation resent or revoked, and the hand-over offered,
 * cancelled and accepted each write one `activity_events` row, in the
 * change's own transaction (recordActivity). People are named by the
 * registry's `member` kind; an invitation by its production.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { budgetFor } from '../ai-budget.js';
import { recordActivity } from '../activity.js';
import { FEATURE_KEYS } from '../admin/features.js';
import { SERVICE_NAMES, SERVICE_SWITCH, STATE_WORDS, serviceConfigured, type Presence, type ServiceKey } from '../admin/connections.js';
import type { SessionCache } from '../auth/session.js';
import { newSecret, sha256hex } from '../auth/session.js';
import { readPlanNames } from '../billing/catalogue.js';
import { readExtras } from '../billing/catalogue.js';
import { CREDITS_PER_IMAGE, GB, limitsFor } from '../billing/plans.js';
import { currentSubscription, daysLeft, holdSentence, readUsage, seatRefusal, studioHold } from '../billing/state.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CONTROL_REFUSED = 'The control room is for the studio’s owners and admins.';
export const OWNERS_ONLY = 'Only the studio’s owner can do this.';
export const TYPE_THE_NAME = 'Type the studio’s name exactly to confirm.';
const SETTABLE_ROLES = ['admin', 'designer', 'viewer'] as const;
const ROLE_LABEL: Record<string, string> = {
  designer: 'designer', assistant: 'assistant', director: 'director', producer: 'producer', cast: 'cast', crew: 'crew', production_house: 'production house',
};

export const mayControl = (m: Membership): boolean => m.role === 'owner' || m.role === 'admin';

export async function studioName(tx: OrgTx): Promise<string> {
  const [o] = await tx<{ name: string }[]>`select name from orgs`;
  if (o === undefined) throw new Error('impossible: the organisation in context has no row');
  return o.name;
}

/** What a person is called in a summary: their name, else their email (they are a member, so the users policy shows them). */
async function personName(tx: OrgTx, userId: string): Promise<string> {
  const [u] = await tx<{ name: string }[]>`select coalesce(display_name, email) as name from users where id = ${userId}::uuid`;
  return u?.name ?? 'a former member';
}

/** The studio's name typed to confirm: exact, after trimming the ends. */
export function confirmed(typed: unknown, name: string): boolean {
  return typeof typed === 'string' && typed.trim() === name.trim();
}

const refuse = (reply: DeferredReply, status: number, error: string): DeferredReply => reply.code(status).send({ error });

export function registerOrgConsole(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: {
  sessions: SessionCache;
  publicUrl: string;
  presence: Presence;
  now?: () => Date;
}): void {
  const now = options.now ?? (() => new Date());

  app.get('/v1/org/overview', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const at = now();
    const [counts] = await tx<{ members: number; guests: number; active: number; archived: number; failed: number }[]>`
      select (select count(*)::int from memberships where role <> 'guest') as members,
             (select count(*)::int from memberships where role = 'guest') as guests,
             (select count(*)::int from projects where archived_at is null) as active,
             (select count(*)::int from projects where archived_at is not null) as archived,
             (select count(*)::int from mail_outbox where status = 'failed' and created_at >= ${at}::timestamptz - interval '30 days') as failed`;
    if (counts === undefined) throw new Error('impossible: a select of counts returned no row');
    const failedMail = await tx<{ id: string; to_email: string; subject: string; last_error: string | null; created_at: Date }[]>`
      select id, to_email, subject, last_error, created_at from mail_outbox
      where status = 'failed' and created_at >= ${at}::timestamptz - interval '30 days' order by created_at desc, id limit 5`;
    const { sub } = await currentSubscription(tx, at);
    const hold = await studioHold(tx);
    const usage = await readUsage(tx);
    const limits = limitsFor(sub.plan, sub.customLimits);
    const budget = await budgetFor(tx, at);
    const storageLimit = limits.storageGb * GB;
    const names = await readPlanNames(tx);
    const attention: { kind: string; text: string; href: string | null }[] = [];
    if (hold !== null) attention.push({ kind: hold.kind, text: holdSentence(hold), href: hold.kind === 'closing' ? '/settings?tab=close' : '/care' });
    if (counts.failed > 0) attention.push({ kind: 'failed_mail', text: `${counts.failed} ${counts.failed === 1 ? 'mail' : 'mails'} could not be sent in the last 30 days.`, href: null });
    if (storageLimit > 0 && usage.storageBytes >= storageLimit * 0.9) attention.push({ kind: 'storage', text: 'Storage is at 90% or more of the plan’s limit.', href: '/settings?tab=data' });
    if (budget.used) attention.push({ kind: 'ai_budget', text: 'This month’s AI budget is used.', href: null });
    return {
      members: counts.members,
      guests: counts.guests,
      productions: { active: counts.active, archived: counts.archived },
      storage: { usedBytes: usage.storageBytes, limitBytes: storageLimit },
      // Images counted, the allowance stated in credits as every screen states it.
      generations: { used: usage.generations, limit: limits.generations, creditsUsed: usage.generations * CREDITS_PER_IMAGE, credits: limits.generations * CREDITS_PER_IMAGE },
      aiSpend: { spentUsd: budget.spentUsd, capUsd: budget.capUsd, unpriced: budget.unpriced, renewsOn: budget.renewsOn },
      plan: {
        key: sub.plan, name: names[sub.plan], status: sub.status, readOnly: hold !== null,
        trialDaysLeft: sub.status === 'trialing' && sub.trialEndsAt !== null ? daysLeft(sub.trialEndsAt, at) : null,
      },
      needsAttention: attention,
      failedMail: failedMail.map((m) => ({ id: m.id, to: m.to_email, subject: m.subject, error: m.last_error, at: m.created_at.toISOString() })),
    };
  }));

  /* ── people ── */
  app.get('/v1/org/people', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const rows = await tx<{ user_id: string; role: string; created_at: Date; display_name: string | null; email: string; verified: boolean }[]>`
      select m.user_id, m.role, m.created_at, u.display_name, u.email, u.email_verified_at is not null as verified
      from memberships m join users u on u.id = m.user_id
      order by (m.role = 'owner') desc, (m.role = 'admin') desc, lower(coalesce(u.display_name, u.email)), m.user_id`;
    return {
      you: membership.userId,
      yourRole: membership.role,
      people: rows.map((r) => ({ userId: r.user_id, name: r.display_name, email: r.email, role: r.role, verified: r.verified, since: r.created_at.toISOString() })),
    };
  }));

  app.put('/v1/org/people/:userId/role', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const { userId } = request.params as { userId: string };
    if (!UUID.test(userId)) return refuse(reply, 404, 'That person is not a member of this studio.');
    const role = (request.body as { role?: unknown } | null)?.role;
    if (typeof role !== 'string' || !(SETTABLE_ROLES as readonly string[]).includes(role)) return refuse(reply, 400, 'Choose a role: admin, designer or viewer.');
    if (userId === membership.userId) return refuse(reply, 400, 'You cannot change your own role.');
    const [m] = await tx<{ role: string }[]>`select role from memberships where user_id = ${userId}::uuid`;
    if (m === undefined) return refuse(reply, 404, 'That person is not a member of this studio.');
    if (m.role === 'owner') return refuse(reply, 400, 'The owner’s role changes only by handing the studio over.');
    // A guest made a team member (12 Dec): an invitation makes a guest of one production, so this is the
    // only way a paid team seat is filled by somebody who joined by mail. Designer or viewer first, never
    // straight to admin, and the seat check below counts them like anyone else.
    if (m.role === 'guest' && role === 'admin') return refuse(reply, 400, 'Make a guest a designer or viewer first.');
    // Sir's seats (0192): a change that would take a team seat the plan and the seats bought do not have is refused.
    const extras = await readExtras(tx);
    const price = (kind: 'seat' | 'viewer'): number | null => extras.find((e) => e.kind === kind && e.offered)?.priceMinor ?? null;
    const noSeat = await seatRefusal(tx, m.role, role, { designerMinor: price('seat'), viewerMinor: price('viewer') });
    if (noSeat !== null) return reply.code(402).send(noSeat);
    await tx`update memberships set role = ${role} where user_id = ${userId}::uuid`;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'updated',
      entityKind: 'member', entityIdentity: userId, summary: `Changed ${await personName(tx, userId)}’s role from ${m.role} to ${role}`,
    }, request);
    return { userId, role };
  }));

  app.delete('/v1/org/people/:userId', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const { userId } = request.params as { userId: string };
    if (!UUID.test(userId)) return refuse(reply, 404, 'That person is not a member of this studio.');
    if (!confirmed((request.query as { confirm?: unknown }).confirm, await studioName(tx))) return refuse(reply, 400, TYPE_THE_NAME);
    if (userId === membership.userId) return refuse(reply, 400, 'You cannot remove yourself.');
    const [m] = await tx<{ role: string }[]>`select role from memberships where user_id = ${userId}::uuid`;
    if (m === undefined) return refuse(reply, 404, 'That person is not a member of this studio.');
    if (m.role === 'owner') return refuse(reply, 400, 'The owner cannot be removed. Hand the studio over first.');
    if (m.role === 'admin' && membership.role !== 'owner') return refuse(reply, 403, 'Only the owner removes an admin.');
    const name = await personName(tx, userId);
    await tx`delete from project_members where user_id = ${userId}::uuid`;
    await tx`delete from memberships where user_id = ${userId}::uuid`;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'deleted',
      entityKind: 'member', entityIdentity: userId, summary: `Removed ${name} from the studio`,
    }, request);
    // Their sessions in this studio end now (0133); the next request is also refused by membership.
    const ended = await tx<{ id: string }[]>`select app.org_end_member_sessions(${userId}::uuid) as id`;
    for (const s of ended) options.sessions.forget(s.id);
    return { userId, removed: true, sessionsEnded: ended.length };
  }));

  /* ── invitations (Prompt 6's, across every production) ── */
  app.get('/v1/org/invitations', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const rows = await tx<{ id: string; email: string; persona: string; project_role: string; project_id: string | null; title: string | null; created_at: Date; expires_at: Date }[]>`
      select i.id, i.email, i.persona, i.project_role, i.project_id, p.title, i.created_at, i.expires_at
      from invitations i left join projects p on p.id = i.project_id
      where i.accepted_at is null order by i.created_at desc, i.id`;
    const at = now().getTime();
    return {
      invitations: rows.map((r) => ({
        id: r.id, email: r.email, persona: r.persona, projectRole: r.project_role, projectId: r.project_id, production: r.title,
        sentAt: r.created_at.toISOString(), expiresAt: r.expires_at.toISOString(), expired: r.expires_at.getTime() <= at,
      })),
    };
  }));

  app.post('/v1/org/invitations/:id/resend', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return refuse(reply, 404, 'invitation not found');
    const t = newSecret();
    const [inv] = await tx<{ email: string; project_role: string; project_id: string | null; expires_at: Date }[]>`
      update invitations set token_hash = ${t.hash}, created_at = now(), expires_at = now() + interval '14 days', invited_by = ${membership.userId}::uuid
      where id = ${id}::uuid and accepted_at is null
      returning email, project_role, project_id, expires_at`;
    if (inv === undefined) return refuse(reply, 404, 'invitation not found');
    const [p] = inv.project_id === null ? [] : await tx<{ title: string }[]>`select title from projects where id = ${inv.project_id}::uuid`;
    if (inv.project_id !== null) {
      // The invitee is not a member yet, so the change is the production's; the email stays out of a log every member reads.
      await recordActivity(tx, {
        orgId: membership.orgId, projectId: inv.project_id, actorUserId: membership.userId, verb: 'sent',
        entityKind: 'production', entityIdentity: inv.project_id, summary: `Sent an invitation to ${p?.title ?? 'this production'} again, with a new link`,
      }, request);
    }
    const [me] = await tx<{ display_name: string | null; email: string }[]>`select display_name, email from app.auth_me(${membership.userId}::uuid)`;
    const inviter = me?.display_name ?? me?.email ?? 'Your studio';
    const production = p?.title ?? 'a production';
    const mailId = await enqueueMail(tx, membership, {
      to: inv.email, kind: 'invite',
      ...layout({
        subject: `${inviter} invited you to ${production} on Costume AI`,
        heading: `${inviter} invited you to ${production}`,
        paragraphs: [`You are invited as ${ROLE_LABEL[inv.project_role] ?? inv.project_role}. This new link replaces the earlier one and works for fourteen days.`],
        button: { label: 'Accept the invitation', href: `${options.publicUrl}/invite/${encodeURIComponent(t.token)}` },
      }),
    });
    return { id, expiresAt: inv.expires_at.toISOString(), mailId };
  }));

  app.delete('/v1/org/invitations/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return refuse(reply, 404, 'invitation not found');
    const gone = await tx<{ id: string; project_id: string | null }[]>`delete from invitations where id = ${id}::uuid and accepted_at is null returning id, project_id`;
    const was = gone[0];
    if (was === undefined) return refuse(reply, 404, 'invitation not found');
    if (was.project_id !== null) {
      const [p] = await tx<{ title: string }[]>`select title from projects where id = ${was.project_id}::uuid`;
      await recordActivity(tx, {
        orgId: membership.orgId, projectId: was.project_id, actorUserId: membership.userId, verb: 'deleted',
        entityKind: 'production', entityIdentity: was.project_id, summary: `Revoked an invitation to ${p?.title ?? 'this production'}`,
      }, request);
    }
    return reply.code(204).send(undefined);
  }));

  /* ── handing the studio to a new owner ── */
  app.get('/v1/org/ownership', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const [t] = await tx<{ id: string; to_user_id: string; name: string | null; email: string; expires_at: Date }[]>`
      select t.id, t.to_user_id, u.display_name as name, u.email, t.expires_at from ownership_transfers t join users u on u.id = t.to_user_id
      where t.accepted_at is null and t.cancelled_at is null and t.expires_at > ${now()}::timestamptz`;
    return { pending: t === undefined ? null : { id: t.id, toUserId: t.to_user_id, to: t.name ?? t.email, expiresAt: t.expires_at.toISOString() } };
  }));

  app.post('/v1/org/ownership', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role !== 'owner') return refuse(reply, 403, OWNERS_ONLY);
    const b = (request.body ?? {}) as { userId?: unknown; confirm?: unknown };
    const name = await studioName(tx);
    if (!confirmed(b.confirm, name)) return refuse(reply, 400, TYPE_THE_NAME);
    if (typeof b.userId !== 'string' || !UUID.test(b.userId)) return refuse(reply, 400, 'Choose the member to hand the studio to.');
    if (b.userId === membership.userId) return refuse(reply, 400, 'You already own this studio.');
    const [m] = await tx<{ role: string; email: string; display_name: string | null }[]>`
      select m.role, u.email, u.display_name from memberships m join users u on u.id = m.user_id where m.user_id = ${b.userId}::uuid`;
    if (m === undefined || m.role === 'guest') return refuse(reply, 400, 'The new owner must be a member of the studio, not a guest.');
    // One waiting at a time: a new offer replaces the last.
    await tx`update ownership_transfers set cancelled_at = now() where accepted_at is null and cancelled_at is null`;
    const t = newSecret();
    const [row] = await tx<{ id: string; expires_at: Date }[]>`
      insert into ownership_transfers (org_id, from_user_id, to_user_id, token_hash, expires_at)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${b.userId}::uuid, ${t.hash}, now() + interval '7 days')
      returning id, expires_at`;
    const [me] = await tx<{ display_name: string | null; email: string }[]>`select display_name, email from app.auth_me(${membership.userId}::uuid)`;
    const from = me?.display_name ?? me?.email ?? 'The owner';
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'sent',
      entityKind: 'member', entityIdentity: b.userId, summary: `Offered the studio to ${m.display_name ?? m.email}`,
    }, request);
    const mailId = await enqueueMail(tx, membership, {
      to: m.email, kind: 'notify',
      ...layout({
        subject: `${from} would like you to own ${name} on Costume AI`,
        heading: `Take over ${name}?`,
        paragraphs: [`${from} has asked to hand ${name} to you. If you accept, you become its owner and ${from} becomes an admin. The link works for seven days.`],
        button: { label: 'Accept and become the owner', href: `${options.publicUrl}/settings?tab=people&accept=${encodeURIComponent(t.token)}` },
      }),
    });
    return reply.code(201).send({ id: row?.id, expiresAt: row?.expires_at.toISOString(), mailId });
  }));

  app.delete('/v1/org/ownership', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role !== 'owner') return refuse(reply, 403, OWNERS_ONLY);
    const gone = await tx<{ to_user_id: string }[]>`update ownership_transfers set cancelled_at = now() where accepted_at is null and cancelled_at is null returning to_user_id`;
    const was = gone[0];
    if (was === undefined) return refuse(reply, 404, 'No hand-over is waiting.');
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'updated',
      entityKind: 'member', entityIdentity: was.to_user_id, summary: `Cancelled the offer of the studio to ${await personName(tx, was.to_user_id)}`,
    }, request);
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/org/ownership/accept', orgRoute(async ({ tx, membership, request, reply }) => {
    const token = (request.body as { token?: unknown } | null)?.token;
    if (typeof token !== 'string' || token === '') return refuse(reply, 400, 'This link is not complete. Open it from the mail again.');
    const [t] = await tx<{ id: string; from_user_id: string }[]>`
      select id, from_user_id from ownership_transfers
      where token_hash = ${sha256hex(token)} and to_user_id = ${membership.userId}::uuid
        and accepted_at is null and cancelled_at is null and expires_at > ${now()}::timestamptz
      for update`;
    if (t === undefined) return refuse(reply, 400, 'This hand-over has expired, was cancelled, or is for someone else.');
    const [from] = await tx<{ role: string }[]>`select role from memberships where user_id = ${t.from_user_id}::uuid`;
    if (from?.role !== 'owner') return refuse(reply, 409, 'The person who offered the studio is no longer its owner.');
    await tx`update memberships set role = 'admin' where user_id = ${t.from_user_id}::uuid`;
    await tx`update memberships set role = 'owner' where user_id = ${membership.userId}::uuid`;
    await tx`update ownership_transfers set accepted_at = now() where id = ${t.id}::uuid`;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'approved',
      entityKind: 'member', entityIdentity: membership.userId,
      summary: `${await personName(tx, membership.userId)} accepted the studio and is its owner; ${await personName(tx, t.from_user_id)} is an admin`,
    }, request);
    return { owner: membership.userId, previousOwner: t.from_user_id };
  }));

  /* ── productions: archive and restore, never delete ── */
  app.get('/v1/org/productions', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const rows = await tx<{ id: string; title: string; status: string; created_at: Date; archived_at: Date | null }[]>`
      select id, title, status, created_at, archived_at from projects order by created_at asc, id asc`;
    return {
      productions: rows.map((r) => ({ id: r.id, title: r.title, status: r.status, createdAt: r.created_at.toISOString(), archivedAt: r.archived_at?.toISOString() ?? null })),
    };
  }));

  for (const [verb, archive] of [['archive', true], ['restore', false]] as const) {
    app.post(`/v1/projects/:id/${verb}`, orgRoute(async ({ tx, membership, request, reply }) => {
      if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
      const { id } = request.params as { id: string };
      if (!UUID.test(id)) return refuse(reply, 404, 'project not found');
      const [p] = await tx<{ archived_at: Date | null }[]>`select archived_at from projects where id = ${id}::uuid`;
      if (p === undefined) return refuse(reply, 404, 'project not found');
      if (archive && p.archived_at !== null) return refuse(reply, 409, 'This production is already archived.');
      if (!archive && p.archived_at === null) return refuse(reply, 409, 'This production is not archived.');
      if (archive) {
        const [{ n } = { n: 0 }] = await tx<{ n: number }[]>`select count(*)::int as n from projects where archived_at is null`;
        if (n <= 1) return refuse(reply, 409, 'This is the studio’s only active production. Make another before archiving it.');
      }
      const [row] = await tx<{ id: string; title: string; archived_at: Date | null }[]>`
        update projects set archived_at = ${archive ? now() : null} where id = ${id}::uuid returning id, title, archived_at`;
      // Appendix H, Production: "archived · restored". The log is left out of the archived-production trigger (0133), so this lands.
      await recordActivity(tx, {
        orgId: membership.orgId, projectId: id, actorUserId: membership.userId, verb: 'updated',
        entityKind: 'production', entityIdentity: id, summary: `${archive ? 'Archived' : 'Restored'} the production ${row?.title ?? ''}`,
      }, request);
      // The production a session falls back to: the earliest active one.
      const [next] = await tx<{ id: string }[]>`select id from projects where archived_at is null order by created_at asc, id asc limit 1`;
      return { id: row?.id, title: row?.title, archivedAt: row?.archived_at?.toISOString() ?? null, firstActiveProjectId: next?.id ?? null };
    }));
  }

  /* ── data: storage by kind and the ten largest files ── */
  app.get('/v1/org/storage', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    // The same sources as 0128's org_usage, each stored object counted once by its key; objects stored with no size are not counted (as there).
    /*
     * Where each file is used, as a record the registry links to (kind, identity
     * and, where the route needs one, its parent) — never a hand-built path —
     * or a page of the app when no single record holds it.
     */
    const rows = await tx<{ kind: string; key: string; size: string; name: string | null; ref_kind: string | null; ref_id: string | null; ref_parent: string | null; section: string | null }[]>`
      select distinct on (x.key) x.kind, x.key, x.size::text, x.name, x.ref_kind, x.ref_id, x.ref_parent, x.section from (
        select 'Files — ' || f.kind as kind, f.storage_key as key, f.byte_size::bigint as size, f.original_name as name,
               case when f.project_id is null then null else 'production' end as ref_kind, f.project_id::text as ref_id, null::text as ref_parent, null::text as section from org_files f
        union all select 'Scripts', s.storage_key, s.byte_size, s.filename, 'script', s.id::text, null, null from scripts s
        union all select 'Moodboard pictures', m.storage_key, m.byte_size, null, 'moodboard', m.moodboard_id::text, null, null from moodboard_images m
        union all select 'Moodboard edits', e.storage_key, e.byte_size, null, null, null, null, '/moodboards' from moodboard_image_edits e
        union all select 'Workshop documents', d.storage_key, d.byte_size, coalesce(d.title, d.filename), 'vendor', d.vendor_id::text, null, null from vendor_documents d
        union all select 'Library', l.storage_key, l.byte_size, l.title, case when l.vendor_id is null then null else 'vendor' end, l.vendor_id::text, null,
               case when l.vendor_id is null then '/library' else null end from library_items l
        union all select 'Patterns', p.file_storage_key, p.file_byte_size, coalesce(p.name, p.file_name), 'pattern', p.id::text, p.vendor_id::text, null from patterns p
        union all select 'Pattern previews', p.preview_storage_key, p.preview_byte_size, p.name, 'pattern', p.id::text, p.vendor_id::text, null from patterns p
        union all select 'Message pictures', g.image_storage_key, g.image_byte_size, null, null, null, null, null from messages g
        union all select 'Inventory pictures', i.storage_key, i.byte_size, null, null, null, null, null from inventory_items i
        union all select 'Brand logos', b.storage_key, b.byte_size, null, null, null, null, null from brands b
        union all select 'Character photos', c.photo_storage_key, c.photo_byte_size, null, null, null, null, null from character_profiles c
        union all select 'Student submissions', a.file_storage_key, a.file_byte_size, null, null, null, null, null from assignment_submissions a
        union all select 'Community pictures', cp.image_storage_key, cp.image_byte_size, null, null, null, null, null from community_posts cp
        union all select 'Production covers', pr.cover_storage_key, pr.cover_byte_size, pr.title, 'production', pr.id::text, null, null from projects pr
        union all select 'Tailor request files', t.storage_key, t.byte_size, t.file_name, null, null, null, null from tailor_request_files t
        union all select 'Measurement charts', mc.storage_key, mc.byte_size, null, null, null, null, null from measurement_charts mc
        union all select 'Measurement guide pictures', mg.storage_key, mg.byte_size, null, null, null, null, null from measurement_guide_images mg
      ) x where x.key is not null and x.size is not null
      order by x.key, x.size desc`;
    const byKind = new Map<string, { kind: string; files: number; bytes: number }>();
    for (const r of rows) {
      const k = byKind.get(r.kind) ?? { kind: r.kind, files: 0, bytes: 0 };
      k.files += 1;
      k.bytes += Number(r.size);
      byKind.set(r.kind, k);
    }
    const largest = [...rows].sort((a, b) => Number(b.size) - Number(a.size) || a.key.localeCompare(b.key)).slice(0, 10);
    return {
      totalBytes: rows.reduce((n, r) => n + Number(r.size), 0),
      files: rows.length,
      byKind: [...byKind.values()].sort((a, b) => b.bytes - a.bytes || a.kind.localeCompare(b.kind)),
      // `id` names the stored object without showing its key, so a list can be keyed by identity.
      largest: largest.map((r) => ({
        id: createHash('sha256').update(r.key).digest('hex').slice(0, 16), kind: r.kind, name: r.name, bytes: Number(r.size),
        link: r.ref_kind === null || r.ref_id === null ? null : { kind: r.ref_kind, id: r.ref_id, parent: r.ref_parent },
        section: r.section,
      })),
    };
  }));

  /* ── connections, by name only ── */
  app.get('/v1/org/connections', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const switches = await tx<{ key: string; on: boolean }[]>`select key, value as on from app.features()`;
    const on = (k: string): boolean => switches.find((s) => s.key === k)?.on ?? true;
    const [sent] = await tx<{ at: Date | null }[]>`select max(sent_at) as at from mail_outbox where status = 'sent'`;
    const services = (Object.keys(SERVICE_NAMES) as ServiceKey[]).map((key) => {
      const sw = SERVICE_SWITCH[key];
      const state = sw !== null && !on(sw) ? 'off' : serviceConfigured(options.presence, key) ? 'ready' : 'not_set_up';
      return { key, name: SERVICE_NAMES[key], state, words: STATE_WORDS[state], ...(key === 'email' ? { lastSentAt: sent?.at?.toISOString() ?? null } : {}) };
    });
    return { services, switches: FEATURE_KEYS.length };
  }));

  /* ── branding: the printed name and the logo ── */
  app.get('/v1/org/branding', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const [o] = await tx<{ name: string; printed_name: string | null; logo_file_id: string | null }[]>`select name, printed_name, logo_file_id from orgs`;
    return { name: o?.name ?? '', printedName: o?.printed_name ?? null, logoFileId: o?.logo_file_id ?? null };
  }));

  app.put('/v1/org/branding', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const b = (request.body ?? {}) as { printedName?: unknown; logoFileId?: unknown };
    const printed = b.printedName === null || b.printedName === undefined ? null : typeof b.printedName === 'string' ? b.printedName.trim() : undefined;
    if (printed === undefined || (printed !== null && printed.length > 120)) return refuse(reply, 400, 'The printed name is up to 120 characters, or empty to print the studio’s name.');
    let logo: string | null = null;
    if (b.logoFileId !== null && b.logoFileId !== undefined) {
      if (typeof b.logoFileId !== 'string' || !UUID.test(b.logoFileId)) return refuse(reply, 400, 'Upload the logo, then choose it.');
      const [f] = await tx<{ kind: string }[]>`select kind from org_files where id = ${b.logoFileId}::uuid`;
      if (f?.kind !== 'picture') return refuse(reply, 400, 'The logo must be a picture your studio uploaded.');
      logo = b.logoFileId;
    }
    const value = printed === '' ? null : printed;
    await tx`update orgs set printed_name = ${value}, logo_file_id = ${logo}`;
    return { printedName: value, logoFileId: logo };
  }));
}
