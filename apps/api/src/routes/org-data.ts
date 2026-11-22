/**
 * EXPORT EVERYTHING AND CLOSING THE STUDIO — Update 5, Prompt 16c and 16d.
 *
 *   POST   /v1/org/export                 owners and admins; queues a zip of everything (org/jobs.ts) — works when read-only (D14)
 *   GET    /v1/org/exports                the latest ten, with their counts and whether each link still works
 *   GET    /v1/org/exports/:id/download   a 60-second address for the zip, while its 24-hour link lasts (the server's clock)
 *   GET    /v1/org/closure                the closure, if one was asked for
 *   POST   /v1/org/closure                {confirm, reason}   owners only: the Razorpay subscription is cancelled FIRST;
 *                                         if that fails nothing else happens. Then read-only, fourteen days, every member mailed.
 *   DELETE /v1/org/closure                owners only, until the day: everything returns as it was
 *
 * A platform administrator sees and cancels closures in the console
 * (admin-console.ts); nobody can schedule one for somebody else.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { cancelSubscription, type RazorpayConfig } from '../billing/razorpay.js';
import { readSubscription } from '../billing/state.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { EXPORT_LINK_HOURS, type OrgJobs } from '../org/jobs.js';
import type { Storage } from '../storage.js';
import { CONTROL_REFUSED, OWNERS_ONLY, TYPE_THE_NAME, confirmed, mayControl, studioName } from './org-console.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EXPORT_EXPIRED = 'This export’s link has expired. Export again for a fresh one.';
export const CLOSURE_REASON = 'Give a reason for closing the studio (three characters or more).';
const CLOSURE_DAYS = 14;

const refuse = (reply: DeferredReply, status: number, error: string): DeferredReply => reply.code(status).send({ error });

function dayWords(d: Date): string {
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

async function members(tx: OrgTx): Promise<{ user_id: string; email: string }[]> {
  return tx<{ user_id: string; email: string }[]>`select m.user_id, u.email from memberships m join users u on u.id = m.user_id order by m.created_at, m.user_id`;
}

export function registerOrgData(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: {
  jobs: OrgJobs;
  razorpay: RazorpayConfig | null;
  publicUrl: string;
  now?: () => Date;
}): void {
  const now = options.now ?? (() => new Date());

  /* ── 16c ── */
  app.post('/v1/org/export', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const [busy] = await tx<{ id: string }[]>`select id from org_exports where status in ('queued', 'building') limit 1`;
    if (busy !== undefined) return refuse(reply, 409, 'An export is already being made. It will be ready shortly.');
    const [row] = await tx<{ id: string }[]>`insert into org_exports (org_id, requested_by) values (${membership.orgId}::uuid, ${membership.userId}::uuid) returning id`;
    // After the commit (the reply is sent then): the worker reads the queued row on its own connection.
    options.jobs.kick();
    return reply.code(202).send({ id: row?.id, status: 'queued' });
  }));

  app.get('/v1/org/exports', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const rows = await tx<{ id: string; status: string; byte_size: string | null; expires_at: Date | null; manifest: Record<string, number> | null; error: string | null; created_at: Date; finished_at: Date | null; by: string | null }[]>`
      select e.id, e.status, e.byte_size::text, e.expires_at, e.manifest, e.error, e.created_at, e.finished_at, coalesce(u.display_name, u.email) as by
      from org_exports e left join users u on u.id = e.requested_by order by e.created_at desc, e.id limit 10`;
    const at = now().getTime();
    return {
      linkHours: EXPORT_LINK_HOURS,
      exports: rows.map((r) => ({
        id: r.id, status: r.status, byteSize: r.byte_size === null ? null : Number(r.byte_size), expiresAt: r.expires_at?.toISOString() ?? null,
        linkWorks: r.status === 'ready' && r.expires_at !== null && r.expires_at.getTime() > at,
        counts: r.manifest, error: r.error, requestedAt: r.created_at.toISOString(), finishedAt: r.finished_at?.toISOString() ?? null, requestedBy: r.by,
      })),
    };
  }));

  app.get('/v1/org/exports/:id/download', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return refuse(reply, 404, 'There is no such export.');
    const [e] = await tx<{ status: string; storage_key: string | null; expires_at: Date | null }[]>`select status, storage_key, expires_at from org_exports where id = ${id}::uuid`;
    if (e === undefined) return refuse(reply, 404, 'There is no such export.');
    if (e.status === 'expired' || (e.status === 'ready' && e.expires_at !== null && e.expires_at.getTime() <= now().getTime())) return refuse(reply, 410, EXPORT_EXPIRED);
    if (e.status !== 'ready' || e.storage_key === null) return refuse(reply, 409, 'This export is not ready yet.');
    const link = storage.presignDownload(e.storage_key);
    return { url: link.url, expiresInSeconds: link.expiresInSeconds, filename: `costumeai-export-${id}.zip` };
  }));

  /* ── 16d ── */
  const closureView = async (tx: OrgTx) => {
    const [c] = await tx<{ requested_at: Date; scheduled_for: Date; cancelled_at: Date | null; completed_at: Date | null; reason: string; by: string | null }[]>`
      select c.requested_at, c.scheduled_for, c.cancelled_at, c.completed_at, c.reason, coalesce(u.display_name, u.email) as by
      from org_closures c left join users u on u.id = c.requested_by`;
    return c === undefined ? null : {
      requestedAt: c.requested_at.toISOString(), scheduledFor: c.scheduled_for.toISOString(), cancelledAt: c.cancelled_at?.toISOString() ?? null,
      completedAt: c.completed_at?.toISOString() ?? null, reason: c.reason, requestedBy: c.by,
      open: c.cancelled_at === null && c.completed_at === null,
    };
  };

  app.get('/v1/org/closure', orgRoute(async ({ tx, membership, reply }) => {
    if (!mayControl(membership)) return refuse(reply, 403, CONTROL_REFUSED);
    return { closure: await closureView(tx), days: CLOSURE_DAYS };
  }));

  app.post('/v1/org/closure', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role !== 'owner') return refuse(reply, 403, OWNERS_ONLY);
    const b = (request.body ?? {}) as { confirm?: unknown; reason?: unknown };
    const name = await studioName(tx);
    if (!confirmed(b.confirm, name)) return refuse(reply, 400, TYPE_THE_NAME);
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    if (reason.length < 3 || reason.length > 1000) return refuse(reply, 400, CLOSURE_REASON);
    const open = await closureView(tx);
    if (open?.open === true) return refuse(reply, 409, `This studio is already closing on ${dayWords(new Date(open.scheduledFor))}.`);
    // 1. Razorpay first. If the subscription cannot be cancelled, nothing else happens.
    const sub = await readSubscription(tx);
    let planEnds: Date | null = null;
    if (sub.razorpaySubscriptionId !== null && (sub.status === 'active' || sub.status === 'past_due') && !sub.cancelAtPeriodEnd) {
      if (options.razorpay === null) return refuse(reply, 503, 'Payments are not set up here, so your Razorpay subscription could not be cancelled. Nothing has changed — write to Customer care.');
      const cancelled = await cancelSubscription(options.razorpay, sub.razorpaySubscriptionId, true);
      if (cancelled.kind !== 'ok') {
        return refuse(reply, 502, 'Razorpay did not cancel the subscription, so the studio is not closing. Nothing has changed — try again, or write to Customer care.');
      }
      planEnds = cancelled.value.currentEnd ?? sub.currentPeriodEnd;
      await tx`update subscriptions set cancel_at_period_end = true, scheduled_plan = null, current_period_end = coalesce(${planEnds}, current_period_end), updated_at = now()`;
    }
    // 2. Read-only from now, closing in fourteen days.
    const at = now();
    const [c] = await tx<{ scheduled_for: Date }[]>`
      insert into org_closures (org_id, org_name, requested_by, reason, requested_at, scheduled_for)
      values (${membership.orgId}::uuid, ${name}, ${membership.userId}::uuid, ${reason}, ${at}, ${at}::timestamptz + interval '14 days')
      on conflict (org_id) do update set org_name = excluded.org_name, requested_by = excluded.requested_by, reason = excluded.reason,
        requested_at = excluded.requested_at, scheduled_for = excluded.scheduled_for, cancelled_at = null, cancelled_by = null
      where org_closures.completed_at is null
      returning scheduled_for`;
    if (c === undefined) throw new Error('impossible: a studio that was closed asked to close again');
    // 3. Every member hears it.
    for (const m of await members(tx)) {
      await enqueueMail(tx, membership, {
        to: m.email, kind: 'notify',
        ...layout({
          subject: `${name} will close on ${dayWords(c.scheduled_for)}`,
          heading: `${name} is closing`,
          paragraphs: [
            `The studio’s owner has asked to close ${name}. It is read-only from now: everything can still be viewed and exported, and nothing new can be made.`,
            `On ${dayWords(c.scheduled_for)} everything it holds is deleted. Until then the owner can cancel the closure in Settings.`,
          ],
          button: { label: 'Open Settings', href: `${options.publicUrl}/settings?tab=close` },
        }),
      });
    }
    return reply.code(201).send({ closure: await closureView(tx), planEnds: planEnds?.toISOString() ?? null });
  }));

  app.delete('/v1/org/closure', orgRoute(async ({ tx, membership, reply }) => {
    if (membership.role !== 'owner') return refuse(reply, 403, OWNERS_ONLY);
    const [c] = await tx<{ scheduled_for: Date }[]>`
      update org_closures set cancelled_at = now(), cancelled_by = ${membership.userId}::uuid
      where cancelled_at is null and completed_at is null and scheduled_for > now()
      returning scheduled_for`;
    if (c === undefined) return refuse(reply, 404, 'No closure is waiting, or the day has come.');
    const name = await studioName(tx);
    const sub = await readSubscription(tx);
    for (const m of await members(tx)) {
      await enqueueMail(tx, membership, {
        to: m.email, kind: 'notify',
        ...layout({
          subject: `${name} is not closing`,
          heading: `${name} is open again`,
          paragraphs: [`The owner cancelled the closure. Everything is as it was, and the studio can be worked in again.`],
          button: { label: 'Open the studio', href: `${options.publicUrl}/settings` },
        }),
      });
    }
    // Razorpay has no "un-cancel": a plan cancelled when the closure was asked for still ends with its period, and says so.
    const note = sub.razorpaySubscriptionId !== null && sub.cancelAtPeriodEnd && sub.currentPeriodEnd !== null
      ? `Your paid plan was cancelled when the closure was asked for, and still ends on ${dayWords(sub.currentPeriodEnd)}. Choose a plan again on Plans & pricing to carry on after that.`
      : null;
    return { closure: await closureView(tx), planNote: note };
  }));
}
