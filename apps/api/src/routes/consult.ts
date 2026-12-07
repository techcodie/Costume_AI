/**
 * THE TEACHER'S "CONSULT US", AND A PERSON'S OWN CALL REQUESTS (0152).
 *
 *   GET  /v1/consult/services                         his five services, and what each asks (the form reads this)
 *   POST /v1/consult/requests                         one request; the care team is emailed, the person gets a copy
 *   GET  /v1/consult/requests/mine                    the requests this person sent, with where the team has got to
 *   GET  /v1/care/calls/mine                          the calls this person asked for, with the team's answer
 *   GET  /v1/admin/consult-queue                      every studio's requests (platform administrators)
 *   POST /v1/admin/consult-queue/:id/status           {status, reason}
 *   POST /v1/admin/care-queue/call_request/:id/decision {decision, reason}
 *
 * A request is checked whole before anything is written (orgRoute commits
 * unless the handler throws): the service, its own answers as 0152's
 * function checks them, the kind of work against the vocabulary, the contact.
 * Then the row and both mails go in one transaction.
 *
 * Nothing here is public: a visitor who is not signed in reads the services'
 * names from the menu and the care contacts from /v1/care/public.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { REASON_REQUIRED, readReason, viaAdmin } from '../admin/reason.js';
import {
  CONSULT, CONSULT_STATUS_LABEL, CONSULT_STATUSES, consultProgress, consultService, detailsInWords, parseDetails, plainText, realDay,
  type ConsultStatus,
} from '../consult/services.js';
import { channelsOf } from '../cms/messages.js';
import { channelWords } from './cms-commerce.js';
import { unknownFields } from '../library.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { careAddress } from './messaging.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,29}$/;

/** What a request may carry. Anything else is refused by name rather than dropped unseen. */
export const CONSULT_REQUEST_FIELDS = ['service', 'productionName', 'contentType', 'startOn', 'budget', 'message', 'details',
  'contactName', 'contactEmail', 'contactPhone', 'page', 'updatesVia'] as const;

/**
 * Requests one person may send in a day. Each request mails the address the person typed, with their own words in it,
 * so without a ceiling a signed-in account could use the platform to mail anyone, as often as it liked. Ten is far
 * more than anybody asking for help sends; the eleventh is told when it can be sent, and nothing is written.
 */
export const CONSULT_REQUESTS_A_DAY = 10;

const words = plainText;

export interface CallMine {
  id: string; topic: string; onDate: string; atTime: string; minutes: number; timeZone: string;
  /** requested — nobody has looked yet; handled — answered by email; confirmed / declined — the team's decision. */
  state: 'requested' | 'handled' | 'confirmed' | 'declined';
  decidedAt: string | null; createdAt: string;
  /** 0168 · sir's status and five steps, the same as a Consult us request's. */
  status: ConsultStatus; progress: ReturnType<typeof consultProgress>;
}

export function registerConsult(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/consult/services', orgRoute(async () => ({
    services: CONSULT,
    statuses: CONSULT_STATUSES.map((s) => ({ key: s, label: CONSULT_STATUS_LABEL[s] })),
  })));

  app.post('/v1/consult/requests', orgRoute(async ({ tx, membership, request, reply }) => {
    const raw = request.body ?? {};
    if (typeof raw !== 'object' || Array.isArray(raw)) return reply.code(400).send({ error: 'A request is an object of answers.' });
    const b = raw as Record<string, unknown>;
    const unknown = unknownFields(b, CONSULT_REQUEST_FIELDS);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}` });
    const def = typeof b['service'] === 'string' ? consultService(b['service']) : undefined;
    if (def === undefined) return reply.code(400).send({ error: 'Choose one of the five services.' });

    // ── parse everything first ──
    const productionName = def.asks.production ? words(b['productionName'], 200) : null;
    if (productionName === undefined) return reply.code(400).send({ error: 'The production’s name is at most 200 characters.' });
    const budget = def.asks.budget ? words(b['budget'], 120) : null;
    if (budget === undefined) return reply.code(400).send({ error: 'Say the budget in at most 120 characters.' });
    let startOn: string | null = null;
    if (def.asks.startOn && b['startOn'] !== undefined && b['startOn'] !== null && b['startOn'] !== '') {
      if (!realDay(b['startOn'])) return reply.code(400).send({ error: 'The start is a date.' });
      startOn = b['startOn'];
    }
    let contentType: string | null = null;
    if (def.asks.contentType && b['contentType'] !== undefined && b['contentType'] !== null && typeof b['contentType'] !== 'string') {
      return reply.code(400).send({ error: 'Choose the kind of work from the list.' });
    }
    if (def.asks.contentType && typeof b['contentType'] === 'string' && b['contentType'] !== '') {
      const [known] = await tx<{ key: string }[]>`select key from content_types where key = ${b['contentType']} and enabled`;
      if (known === undefined) return reply.code(400).send({ error: 'Choose the kind of work from the list.' });
      contentType = known.key;
    }
    const message = words(b['message'], 4000);
    if (message === undefined || message === null) return reply.code(400).send({ error: 'Write what you would like the team to know (at most 4,000 characters).' });
    const parsed = parseDetails(def, b['details']);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const contactName = words(b['contactName'], 120);
    if (contactName === undefined || contactName === null) return reply.code(400).send({ error: 'Give the name to reply to.' });
    const contactEmail = words(b['contactEmail'], 200);
    if (contactEmail === undefined || contactEmail === null || !EMAIL.test(contactEmail)) return reply.code(400).send({ error: 'Give an email the team can reply to.' });
    const contactPhone = words(b['contactPhone'], 30);
    if (contactPhone === undefined || (contactPhone !== null && !PHONE.test(contactPhone))) return reply.code(400).send({ error: 'A phone number is digits, with + ( ) - or spaces.' });
    const page = words(b['page'], 300);
    if (page === undefined) return reply.code(400).send({ error: 'page is at most 300 characters' });
    // 0168 · how the person wants updates (sir's "Updates via"). Email when not said: it is the address every reply goes to.
    const via = b['updatesVia'] === undefined || b['updatesVia'] === null || b['updatesVia'] === '' ? ['Email' as const] : channelsOf(b['updatesVia']);
    if (via === null) return reply.code(400).send({ error: 'Updates go by WhatsApp, Email, SMS, or a mix of them.' });
    if ((via.includes('WhatsApp') || via.includes('SMS')) && contactPhone === null) {
      return reply.code(400).send({ error: 'Give a phone number for WhatsApp or SMS updates.' });
    }
    const updatesVia = channelWords(via);

    // ── a valid request, but not an unlimited number of them ──
    const [sent] = await tx<{ n: number }[]>`
      select count(*)::int as n from consult_requests where user_id = ${membership.userId}::uuid and created_at > now() - interval '1 day'`;
    if ((sent?.n ?? 0) >= CONSULT_REQUESTS_A_DAY) {
      return reply.code(429).send({ error: `That is the limit of ${CONSULT_REQUESTS_A_DAY} requests a day. The team has the ones you sent; try again tomorrow.` });
    }

    // ── then write: the row and both mails, together ──
    const [row] = await tx<{ id: string; created_at: Date }[]>`
      insert into consult_requests (org_id, user_id, service, production_name, content_type, start_on, budget, message, details,
        contact_name, contact_email, contact_phone, page, updates_via)
      values (${membership.orgId}, ${membership.userId}, ${def.key}, ${productionName}, ${contentType}, ${startOn}, ${budget}, ${message},
        ${tx.json(parsed.details as never)}, ${contactName}, ${contactEmail}, ${contactPhone}, ${page}, ${updatesVia})
      returning id, created_at`;
    if (row === undefined) throw new Error('impossible: an insert with returning gave no row');
    const [kind] = contentType === null ? [] : await tx<{ label: string }[]>`select label from content_types where key = ${contentType}`;
    const answers = [
      ...(productionName === null ? [] : [`Production: ${productionName}`]),
      ...(kind === undefined ? [] : [`Kind of work: ${kind.label}`]),
      ...(startOn === null ? [] : [`Starts: ${startOn}`]),
      ...(budget === null ? [] : [`Budget, roughly: ${budget}`]),
      ...detailsInWords(def, parsed.details),
    ];
    const careEmail = await careAddress(tx);
    const mailId = await enqueueMail(tx, membership, {
      to: careEmail, kind: 'care', replyTo: contactEmail,
      ...layout({
        subject: `Consult us — ${def.label}`, heading: `${contactName} asks: ${def.label}`,
        paragraphs: [...answers, message, `Reply to ${contactName} — ${contactEmail}${contactPhone === null ? '' : ` · ${contactPhone}`}${page === null ? '' : ` · asked from ${page}`}`],
      }),
    });
    const confirmationMailId = await enqueueMail(tx, membership, {
      to: contactEmail, kind: 'care', replyTo: careEmail,
      ...layout({
        subject: `Your CostumeAI request — ${def.label}`, heading: 'We have your request',
        paragraphs: [`${def.label}.`, ...answers, message, 'The team reads every request and replies to this address. You can see where it has got to under Consult us.'],
      }),
    });
    await tx`update consult_requests set mail_id = ${mailId}::uuid, confirmation_mail_id = ${confirmationMailId}::uuid where id = ${row.id}::uuid`;
    return reply.code(201).send({ id: row.id, status: 'new', mailId, confirmationMailId });
  }));

  app.get('/v1/consult/requests/mine', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; service: string; production_name: string | null; message: string; status: ConsultStatus;
      status_changed_at: Date | null; created_at: Date; confirmation_mail_id: string | null }[]>`
      select id, service, production_name, message, status, status_changed_at, created_at, confirmation_mail_id
      from consult_requests where user_id = ${membership.userId}::uuid order by created_at desc, id limit 100`;
    return {
      requests: rows.map((r) => ({
        id: r.id, service: r.service, serviceLabel: consultService(r.service)?.label ?? r.service, productionName: r.production_name,
        message: r.message, status: r.status, statusLabel: CONSULT_STATUS_LABEL[r.status], statusChangedAt: r.status_changed_at?.toISOString() ?? null,
        createdAt: r.created_at.toISOString(), confirmationMailId: r.confirmation_mail_id,
        // 0168 · sir's five steps, as his drawer shows them to the team.
        progress: consultProgress(r.status),
      })),
    };
  }));

  app.get('/v1/care/calls/mine', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; topic: string; on_date: string; at_time: string; minutes: number; time_zone: string;
      decision: 'confirmed' | 'declined' | null; decided_at: Date | null; handled_at: Date | null; created_at: Date; status: ConsultStatus }[]>`
      select id, topic, to_char(on_date, 'YYYY-MM-DD') as on_date, at_time, minutes, time_zone, decision, decided_at, handled_at, created_at, status
      from call_requests where user_id = ${membership.userId}::uuid order by created_at desc, id limit 50`;
    const calls: CallMine[] = rows.map((r) => ({
      id: r.id, topic: r.topic, onDate: r.on_date, atTime: r.at_time, minutes: r.minutes, timeZone: r.time_zone,
      state: r.decision ?? (r.handled_at === null ? 'requested' : 'handled'),
      decidedAt: r.decided_at?.toISOString() ?? null, createdAt: r.created_at.toISOString(),
      status: r.status, progress: consultProgress(r.status),
    }));
    return { calls };
  }));

  /* ── the platform console ── */
  app.get('/v1/admin/consult-queue', orgRoute(async ({ tx, reply }) => {
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: unknown[] }[]>`select app.admin_consult_queue() as v`)[0]?.v);
    if (done === undefined) return reply.code(500).send({ error: 'The consult queue could not be read.' });
    return Array.isArray(done) ? { requests: done } : done;
  }));

  app.post('/v1/admin/consult-queue/:id/status', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such consult request.' });
    const status = (request.body as { status?: unknown } | null)?.status;
    if (typeof status !== 'string' || !(CONSULT_STATUSES as readonly string[]).includes(status)) {
      return reply.code(400).send({ error: 'A request is new, in progress, answered or closed.' });
    }
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.admin_set_consult_status(${id}::uuid, ${status}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { id, status } : done;
  }));

  app.post('/v1/admin/care-queue/call_request/:id/decision', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such call request.' });
    const decision = (request.body as { decision?: unknown } | null)?.decision;
    if (decision !== 'confirmed' && decision !== 'declined') return reply.code(400).send({ error: 'Confirm the call or decline it.' });
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.admin_decide_call(${id}::uuid, ${decision}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { id, decision } : done;
  }));
}
