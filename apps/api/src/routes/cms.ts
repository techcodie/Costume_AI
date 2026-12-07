/**
 * THE CMS — sir's admin panel (design/uploads/costume-cms-7dec.html), its
 * foundation: who is signed in to it, the sidebar's counts, the top bar's
 * search, his Roles and permissions, and his Admin team.
 *
 *   GET    /v1/admin/cms/me                 the admin, their role, the modules it opens
 *   GET    /v1/admin/cms/counts             the figures beside the sidebar's items
 *   GET    /v1/admin/cms/search?q=          up to three hits per kind, for the top bar
 *   GET    /v1/admin/cms/roles              the role × module table
 *   PUT    /v1/admin/cms/roles              {role, module, allowed}
 *   GET    /v1/admin/cms/admins             the team and the open invitations
 *   POST   /v1/admin/cms/admins             {email, name, role} → granted | invited, and one email
 *   DELETE /v1/admin/cms/admins/:email      off the team (never a Super admin, never yourself)
 *
 * app.ts refuses every /v1/admin route to anyone who is not a platform
 * administrator before it reads a body; each function here checks again, in
 * the database, and checks the admin's ROLE against the module
 * (app.require_cms). Every write leaves one admin_audit row with the
 * request's IP.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { viaAdmin } from '../admin/reason.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { Membership, OrgTx } from '../org-context.js';

export const CMS_ROLES = ['Super admin', 'Content manager', 'Support', 'Finance', 'Moderator', 'Analyst'] as const;
export const CMS_MODULES = ['Users', 'Content', 'Commerce', 'Leads', 'Logs', 'Settings', 'Storage', 'Messaging'] as const;

/**
 * Run CMS SQL: the request's IP goes into the transaction for the audit row,
 * then the call runs in a savepoint whose refusals become statuses (viaAdmin).
 */
export async function cms<T>(tx: OrgTx, request: FastifyRequest, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  await tx`select set_config('app.request_ip', ${request.ip ?? ''}, true)`;
  return viaAdmin(tx, reply, run);
}

/** The jsonb a CMS function answers, or the refusal it was turned into. */
export async function cmsJson<T>(tx: OrgTx, request: FastifyRequest, reply: DeferredReply, call: (sp: OrgTx) => Promise<{ v: T }[]>): Promise<T | DeferredReply> {
  return cms(tx, request, reply, async (sp) => (await call(sp))[0]?.v as T);
}

/**
 * Did the call come back as a refusal (the reply viaAdmin already sent) rather than a value? A value read
 * from the database is JSON and never carries functions; a DeferredReply is three of them.
 */
export const isReply = (x: unknown): x is DeferredReply => {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r['code'] === 'function' && typeof r['send'] === 'function' && typeof r['header'] === 'function';
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : null);

export function registerCms(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { publicUrl: string }): void {
  app.get('/v1/admin/cms/me', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_me() as v`)));

  app.get('/v1/admin/cms/counts', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<Record<string, number>>(tx, request, reply, (sp) => sp`select app.cms_counts() as v`);
    return isReply(v) ? v : { counts: v };
  }));

  app.get('/v1/admin/cms/search', orgRoute(async ({ tx, request, reply }) => {
    const q = (request.query as Record<string, unknown>)['q'];
    const text = typeof q === 'string' ? q.slice(0, 100) : '';
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_search(${text}) as v`);
    return isReply(v) ? v : { hits: v };
  }));

  app.get('/v1/admin/cms/roles', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_role_matrix() as v`);
    return isReply(v) ? v : { roles: CMS_ROLES, modules: CMS_MODULES, matrix: v };
  }));

  app.put('/v1/admin/cms/roles', orgRoute(async ({ tx, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const role = b['role'], module = b['module'], allowed = b['allowed'];
    if (typeof role !== 'string' || typeof module !== 'string' || typeof allowed !== 'boolean') {
      return reply.code(400).send({ error: 'Say which role, which module, and on or off.' });
    }
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_set_permission(${role}, ${module}, ${allowed})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.get('/v1/admin/cms/admins', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_admins() as v`)));

  app.post('/v1/admin/cms/admins', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const email = str(b['email'], 254)?.toLowerCase() ?? null;
    if (email === null || !EMAIL.test(email)) return reply.code(400).send({ error: 'Email is needed' });
    const role = str(b['role'], 40);
    if (role === null || !(CMS_ROLES as readonly string[]).includes(role)) return reply.code(400).send({ error: 'Pick one of the roles.' });
    const name = str(b['name'], 120);
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: 'granted' | 'invited' }[]>`select app.cms_invite_admin(${email}, ${name}, ${role}) as v`;
      return row?.v ?? 'invited';
    });
    if (isReply(done)) return done;
    const mailId = await enqueueMail(tx, membership as Membership, {
      to: email, kind: 'invite',
      ...layout(done === 'granted'
        ? { subject: 'You are on the CostumeAI admin team', heading: 'You are on the admin team',
            paragraphs: [`You can now open the admin panel as ${role}.`], button: { label: 'Open the admin panel', href: `${options.publicUrl}/admin` } }
        : { subject: 'You are invited to the CostumeAI admin team', heading: 'You are invited to the admin team',
            paragraphs: [`Create your account with this email address and you join the admin team as ${role}.`],
            button: { label: 'Create your account', href: `${options.publicUrl}/sign-up` } }),
    });
    return reply.code(201).send({ result: done, mailId });
  }));

  app.delete('/v1/admin/cms/admins/:email', orgRoute(async ({ tx, request, reply }) => {
    const { email } = request.params as { email: string };
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_remove_admin(${decodeURIComponent(email)})`);
    return isReply(done) ? done : { removed: true };
  }));
}
