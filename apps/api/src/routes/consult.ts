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
 * 0190 · sir's 10 December pages:
 *   GET  /v1/consult/slots?date=&minutes=             the call hours, and one day's half hours, free or not (times only)
 *   POST /v1/consult/bookings                         his Ask us more: a call on a free slot; the team and the person are emailed
 *   POST /v1/consult/bookings/:id/cancel              the person who booked it frees the slot
 *   PUT  /v1/admin/cms/consult/hours                  {days, opens, closes, breakFrom?, breakTo?} — his CMS (Leads)
 *   GET  /v1/admin/cms/consult/:id/script             a short link to a request's script PDF — his CMS (Leads), audited
 *
 * A slot two people ask for at once is refused by the database
 * (call_requests_slot_free), not only by this file reading the free times:
 * the second answers 409 and nothing is written.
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
  CALL_LENGTHS, CALL_MODES, CALL_TIME_ZONE, CALL_TOPICS, CALLER_ROLES, HORIZON_DAYS, LEAD_HOURS, QUERY_MAX, QUERY_MIN,
  addDays, dayClosed, daySlots, holdMinutes, hoursInWords, istDay, istInstant, readHours, startTimes, type Busy, type CallHours,
} from '../consult/calls.js';
import {
  CONSULT, CONSULT_STATUS_LABEL, CONSULT_STATUSES, consultProgress, consultService, detailsInWords, parseDetails, plainText, realDay,
  type ConsultStatus,
} from '../consult/services.js';
import { cms, isReply } from './cms.js';
import { callInvite } from '../mail/ics.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { channelsOf } from '../cms/messages.js';
import { channelWords } from './cms-commerce.js';
import { unknownFields } from '../library.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { CALL_REQUESTS_A_DAY, careAddress } from './messaging.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,29}$/;

/** What a request may carry. Anything else is refused by name rather than dropped unseen. */
export const CONSULT_REQUEST_FIELDS = ['service', 'productionName', 'contentType', 'startOn', 'budget', 'message', 'details',
  'contactName', 'contactEmail', 'contactPhone', 'page', 'updatesVia', 'scriptFileId'] as const;

/** What a booking may carry (his Ask us more form, and the wizard's last step). */
export const CONSULT_BOOKING_FIELDS = ['topic', 'role', 'mode', 'minutes', 'date', 'time', 'name', 'email', 'phone', 'house', 'query',
  'consultRequestId', 'page'] as const;

/** His Ask us more timeline, step by step: where a booked call has got to. */
export const ASK_STEPS = ['Query sent', 'Admin reads it', 'Slot confirmed', 'Consulting call', 'Notes sent'] as const;

/**
 * The step a booked call has reached on his timeline. A scheduled call whose time has come has had its call; the
 * notes are the team's "Done". A cancelled, declined or closed call is closed wherever it stopped.
 */
export function askProgress(status: ConsultStatus, slotStart: Date, now: Date): { steps: readonly string[]; at: number; closed: boolean } {
  const at = status === 'new' ? 0
    : status === 'in_review' || status === 'in_progress' || status === 'quoted' ? 1
      : status === 'scheduled' ? (slotStart.getTime() <= now.getTime() ? 3 : 2)
        : status === 'done' || status === 'answered' ? 4 : 0;
  return { steps: ASK_STEPS, at, closed: status === 'closed' };
}

/** "Wed 16 Dec, 10:30 AM" in IST, for the mails. */
function slotWords(date: string, time: string): string {
  return istInstant(date, time).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: CALL_TIME_ZONE });
}

/** The call hours, read under the member's context. 0190 seeds them and its CHECK keeps them whole. */
export async function callHours(tx: OrgTx): Promise<CallHours> {
  const [row] = await tx<{ value: unknown }[]>`select value from platform_settings where key = 'consult.callHours'`;
  const hours = readHours(row?.value);
  // Continuing would offer slots on hours nobody set: a confident falsehood, so it throws.
  if (hours === null) throw new Error('impossible: the platform setting consult.callHours is missing or not whole (0190 seeds it; its CHECK keeps it whole)');
  return hours;
}

/** A phone his form accepts: digits with + ( ) - or spaces, eight digits at least. */
const callPhone = (v: string): boolean => PHONE.test(v) && v.replace(/\D/g, '').length >= 8;

/**
 * Requests one person may send in a day. Each request mails the address the person typed, with their own words in it,
 * so without a ceiling a signed-in account could use the platform to mail anyone, as often as it liked. Ten is far
 * more than anybody asking for help sends; the eleventh is told when it can be sent, and nothing is written.
 */
export const CONSULT_REQUESTS_A_DAY = 10;

const words = plainText;

export interface CallMine {
  id: string; topic: string; onDate: string; atTime: string; minutes: number; timeZone: string;
  /**
   * requested — nobody has looked yet; handled — answered by email; confirmed / declined — the team's decision;
   * cancelled — 0190, the person freed the slot.
   */
  state: 'requested' | 'handled' | 'confirmed' | 'declined' | 'cancelled';
  decidedAt: string | null; createdAt: string;
  /** 0168 · sir's status and five steps, the same as a Consult us request's. */
  status: ConsultStatus; progress: ReturnType<typeof consultProgress>;
  /** 0190 · a call booked on his Ask us more page (or the wizard's last step); null for a Support-panel request. */
  booking: null | {
    slot: string; mode: string; phone: string | null; house: string | null; role: string | null; query: string | null; name: string;
    requestId: string | null; cancelledAt: string | null; canCancel: boolean; progress: ReturnType<typeof askProgress>;
  };
}

export function registerConsult(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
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
    // His scripts page: "Name your script first".
    if (def.productionRequired && productionName === null) return reply.code(400).send({ error: 'Name your script first.' });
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
    if (message === undefined) return reply.code(400).send({ error: 'Write what you would like the team to know (at most 4,000 characters).' });
    // 0190 · his wizard's script PDF: one this person uploaded to their own studio (RLS keeps it to the org), a PDF.
    // Never read here, never named in a mail: it is client material, opened only by the admin team from the CMS.
    let scriptFileId: string | null = null;
    if (b['scriptFileId'] !== undefined && b['scriptFileId'] !== null && b['scriptFileId'] !== '') {
      if (def.message !== 'unlessScript') return reply.code(400).send({ error: `“${def.label}” does not take a script PDF.` });
      const id = b['scriptFileId'];
      const [file] = typeof id === 'string' && UUID.test(id)
        ? await tx<{ id: string }[]>`select id from org_files where id = ${id}::uuid and created_by = ${membership.userId}::uuid
            and kind = 'document' and content_type = 'application/pdf'`
        : [];
      if (file === undefined) return reply.code(400).send({ error: 'Upload the script as a PDF first.' });
      scriptFileId = file.id;
    }
    if (message === null && def.message === 'required') {
      return reply.code(400).send({ error: 'Write what you would like the team to know (at most 4,000 characters).' });
    }
    if (message === null && def.message === 'unlessScript' && scriptFileId === null) {
      return reply.code(400).send({ error: 'Give us a short brief, or upload the script as a PDF.' });
    }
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
        contact_name, contact_email, contact_phone, page, updates_via, script_file_id)
      values (${membership.orgId}, ${membership.userId}, ${def.key}, ${productionName}, ${contentType}, ${startOn}, ${budget}, ${message},
        ${tx.json(parsed.details as never)}, ${contactName}, ${contactEmail}, ${contactPhone}, ${page}, ${updatesVia}, ${scriptFileId})
      returning id, created_at`;
    if (row === undefined) throw new Error('impossible: an insert with returning gave no row');
    const [kind] = contentType === null ? [] : await tx<{ label: string }[]>`select label from content_types where key = ${contentType}`;
    const answers = [
      ...(productionName === null ? [] : [`Production: ${productionName}`]),
      ...(kind === undefined ? [] : [`Kind of work: ${kind.label}`]),
      ...(startOn === null ? [] : [`Starts: ${startOn}`]),
      ...(budget === null ? [] : [`Budget, roughly: ${budget}`]),
      ...detailsInWords(def, parsed.details),
      // That there is one, never its name: a file name can be a title, and the script is the admin team's alone.
      ...(scriptFileId === null ? [] : ['A script PDF is attached to this request. Open it from the CMS, Consult us.']),
    ];
    const said = message === null ? [] : [message];
    const careEmail = await careAddress(tx);
    const mailId = await enqueueMail(tx, membership, {
      to: careEmail, kind: 'care', replyTo: contactEmail,
      ...layout({
        subject: `Consult us — ${def.label}`, heading: `${contactName} asks: ${def.label}`,
        paragraphs: [...answers, ...said, `Reply to ${contactName} — ${contactEmail}${contactPhone === null ? '' : ` · ${contactPhone}`}${page === null ? '' : ` · asked from ${page}`}`],
      }),
    });
    const confirmationMailId = await enqueueMail(tx, membership, {
      to: contactEmail, kind: 'care', replyTo: careEmail,
      ...layout({
        subject: `Your CostumeAI request — ${def.label}`, heading: 'We have your request',
        paragraphs: [`${def.label}.`, ...answers.filter((a) => !a.startsWith('A script PDF')),
          ...(scriptFileId === null ? [] : ['Your script PDF is with us. Only the CostumeAI admin team can open it.']), ...said, 'The team reads every request and replies to this address. You can see where it has got to under Consult us.'],
      }),
    });
    await tx`update consult_requests set mail_id = ${mailId}::uuid, confirmation_mail_id = ${confirmationMailId}::uuid where id = ${row.id}::uuid`;
    return reply.code(201).send({ id: row.id, status: 'new', mailId, confirmationMailId });
  }));

  app.get('/v1/consult/requests/mine', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; service: string; production_name: string | null; message: string | null; status: ConsultStatus;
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
      decision: 'confirmed' | 'declined' | null; decided_at: Date | null; handled_at: Date | null; created_at: Date; status: ConsultStatus;
      slot_start: Date | null; mode: string | null; phone: string | null; house: string | null; role: string | null; query: string | null;
      name: string; consult_request_id: string | null; cancelled_at: Date | null }[]>`
      select id, topic, to_char(on_date, 'YYYY-MM-DD') as on_date, at_time, minutes, time_zone, decision, decided_at, handled_at, created_at, status,
        slot_start, mode, phone, house, role, query, name, consult_request_id, cancelled_at
      from call_requests where user_id = ${membership.userId}::uuid order by created_at desc, id limit 50`;
    const now = new Date();
    const calls: CallMine[] = rows.map((r) => ({
      id: r.id, topic: r.topic, onDate: r.on_date, atTime: r.at_time, minutes: r.minutes, timeZone: r.time_zone,
      state: r.cancelled_at !== null ? 'cancelled' : r.decision ?? (r.handled_at === null ? 'requested' : 'handled'),
      decidedAt: r.decided_at?.toISOString() ?? null, createdAt: r.created_at.toISOString(),
      status: r.status, progress: consultProgress(r.status),
      booking: r.slot_start === null || r.mode === null ? null : {
        slot: r.slot_start.toISOString(), mode: r.mode, phone: r.phone, house: r.house, role: r.role, query: r.query, name: r.name,
        requestId: r.consult_request_id, cancelledAt: r.cancelled_at?.toISOString() ?? null,
        // The person may cancel a call that is still to come and still open.
        canCancel: r.cancelled_at === null && r.status !== 'closed' && r.status !== 'done' && r.slot_start.getTime() > now.getTime(),
        progress: askProgress(r.status, r.slot_start, now),
      },
    }));
    return { calls };
  }));

  /* ── 0190 · sir's Ask us more: the calendar, a booking, a cancellation ── */
  app.get('/v1/consult/slots', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as { date?: unknown; minutes?: unknown };
    const minutes = q.minutes === undefined ? 30 : Number(q.minutes);
    if (!(CALL_LENGTHS as readonly number[]).includes(minutes)) return reply.code(400).send({ error: `A call is ${CALL_LENGTHS.join(', ')} minutes.` });
    const hours = await callHours(tx);
    const now = new Date();
    const today = istDay(now);
    const head = {
      timeZone: CALL_TIME_ZONE, hours, hoursInWords: hoursInWords(hours), today, lastDay: addDays(today, HORIZON_DAYS),
      leadHours: LEAD_HOURS, minutes, lengths: CALL_LENGTHS, modes: CALL_MODES, topics: CALL_TOPICS, roles: CALLER_ROLES,
    };
    if (q.date === undefined || q.date === '') return { ...head, date: null, closed: null, slots: [] };
    if (!realDay(q.date)) return reply.code(400).send({ error: 'The date is a day, written YYYY-MM-DD.' });
    const date = q.date;
    const closed = dayClosed(hours, date, now);
    if (closed !== null) return { ...head, date, closed, slots: [] };
    // Times only: who booked a slot is nobody else's to see.
    const busy = await tx<Busy[]>`select "from", "to" from app.consult_busy(${istInstant(date, '00:00')}, ${istInstant(addDays(date, 1), '00:00')})`;
    return { ...head, date, closed: null, slots: daySlots(hours, date, minutes, busy, now) };
  }));

  app.post('/v1/consult/bookings', orgRoute(async ({ tx, membership, request, reply }) => {
    const raw = request.body ?? {};
    if (typeof raw !== 'object' || Array.isArray(raw)) return reply.code(400).send({ error: 'A booking is an object of answers.' });
    const b = raw as Record<string, unknown>;
    const unknown = unknownFields(b, CONSULT_BOOKING_FIELDS);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}` });

    // ── his form, checked whole ──
    const topic = b['topic'];
    if (typeof topic !== 'string' || !(CALL_TOPICS as readonly string[]).includes(topic)) return reply.code(400).send({ error: 'Choose what the call is about.' });
    const role = b['role'] === undefined || b['role'] === null || b['role'] === '' ? null : b['role'];
    if (role !== null && (typeof role !== 'string' || !(CALLER_ROLES as readonly string[]).includes(role))) return reply.code(400).send({ error: 'Choose what you are from the list.' });
    const mode = b['mode'];
    if (typeof mode !== 'string' || !(CALL_MODES as readonly string[]).includes(mode)) return reply.code(400).send({ error: 'Choose how we should call you.' });
    const minutes = b['minutes'];
    if (typeof minutes !== 'number' || !(CALL_LENGTHS as readonly number[]).includes(minutes)) return reply.code(400).send({ error: `A call is ${CALL_LENGTHS.join(', ')} minutes.` });
    const name = words(b['name'], 120);
    if (name === undefined || name === null || name.length < 2) return reply.code(400).send({ error: 'Please add your name.' });
    const email = words(b['email'], 200);
    if (email === undefined || email === null || !EMAIL.test(email)) return reply.code(400).send({ error: 'Please add a valid email.' });
    const phone = words(b['phone'], 30);
    if (phone === undefined || phone === null || !callPhone(phone)) return reply.code(400).send({ error: 'Please add a phone number: eight digits at least.' });
    const house = words(b['house'], 200);
    if (house === undefined) return reply.code(400).send({ error: 'The production house or label is at most 200 characters.' });
    const page = words(b['page'], 300);
    if (page === undefined) return reply.code(400).send({ error: 'page is at most 300 characters' });
    let requestId: string | null = null;
    if (b['consultRequestId'] !== undefined && b['consultRequestId'] !== null && b['consultRequestId'] !== '') {
      const id = b['consultRequestId'];
      const [mine] = typeof id === 'string' && UUID.test(id)
        ? await tx<{ id: string }[]>`select id from consult_requests where id = ${id}::uuid and user_id = ${membership.userId}::uuid`
        : [];
      if (mine === undefined) return reply.code(404).send({ error: 'There is no such request of yours.' });
      requestId = mine.id;
    }
    const query = words(b['query'], QUERY_MAX);
    if (query === undefined) return reply.code(400).send({ error: `Your query is at most ${QUERY_MAX} characters.` });
    // A call booked from a request is about that request; on its own it needs the query.
    if ((query === null && requestId === null) || (query !== null && query.length < QUERY_MIN)) {
      return reply.code(400).send({ error: `Please add a short query: ${QUERY_MIN} characters at least.` });
    }

    // ── the slot: an open day, inside the hours, far enough ahead ──
    const date = b['date'];
    const time = b['time'];
    if (!realDay(date) || typeof time !== 'string' || !/^([01]\d|2[0-3]):(00|30)$/.test(time)) return reply.code(400).send({ error: 'Pick a date and a time.' });
    const hours = await callHours(tx);
    const now = new Date();
    const closed = dayClosed(hours, date, now);
    if (closed === 'past') return reply.code(400).send({ error: 'That day has gone. Pick another.' });
    if (closed === 'too-far') return reply.code(400).send({ error: `Calls can be booked up to ${HORIZON_DAYS} days ahead.` });
    if (closed === 'closed-day') return reply.code(400).send({ error: `Calls run ${hoursInWords(hours)}. Pick another day.` });
    if (!startTimes(hours, minutes).includes(time)) return reply.code(400).send({ error: `Calls run ${hoursInWords(hours)}. Pick one of the free times.` });
    const start = istInstant(date, time);
    if (start.getTime() < now.getTime() + LEAD_HOURS * 3_600_000) return reply.code(400).send({ error: `Pick a time at least ${LEAD_HOURS} hours from now.` });
    const end = new Date(start.getTime() + holdMinutes(minutes) * 60_000);

    // ── not an unlimited number: each one mails the address the person typed ──
    const [asked] = await tx<{ n: number }[]>`
      select count(*)::int as n from call_requests where user_id = ${membership.userId}::uuid and created_at > now() - interval '1 day'`;
    if ((asked?.n ?? 0) >= CALL_REQUESTS_A_DAY) {
      return reply.code(429).send({ error: `That is the limit of ${CALL_REQUESTS_A_DAY} calls a day. The team has the ones you booked; try again tomorrow.` });
    }

    // ── write: the database refuses a slot somebody took a moment ago ──
    let row: { id: string; created_at: Date } | undefined;
    try {
      [row] = await tx.savepoint((sp) => sp<{ id: string; created_at: Date }[]>`
        insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email, page,
          slot_start, slot_end, mode, phone, house, role, query, consult_request_id)
        values (${membership.orgId}, ${membership.userId}, ${topic}, ${date}, ${time}, ${minutes}, ${CALL_TIME_ZONE}, ${name}, ${email}, ${page},
          ${start}, ${end}, ${mode}, ${phone}, ${house}, ${role}, ${query}, ${requestId})
        returning id, created_at`);
    } catch (error) {
      if ((error as { code?: string; constraint_name?: string }).constraint_name === 'call_requests_slot_free') {
        return reply.code(409).send({ error: 'That time has just been taken. Pick another.' });
      }
      throw error;
    }
    if (row === undefined) throw new Error('impossible: an insert with returning gave no row');

    const careEmail = await careAddress(tx);
    const when = `${slotWords(date, time)} IST`;
    const ics = callInvite({ uid: row.id, date, time, timeZone: CALL_TIME_ZONE, minutes, topic, organiser: careEmail, attendee: { name, email }, createdAt: row.created_at });
    const attachment = { filename: 'CostumeAI-consulting-call.ics', contentType: 'text/calendar; method=REQUEST; charset=utf-8', text: ics };
    const about = [`${mode} · ${minutes} min · ${topic}`, ...(role === null ? [] : [`You are a: ${role}`]), ...(house === null ? [] : [`Production house or label: ${house}`])];
    const mailId = await enqueueMail(tx, membership, {
      to: careEmail, kind: 'care', replyTo: email, attachments: [attachment],
      ...layout({
        subject: `Consulting call — ${topic}`, heading: `${name} booked a call: ${when}`,
        paragraphs: [...about, ...(query === null ? ['Booked from their Design a movie project request.'] : [query]),
          `Reply to ${name} — ${email} · ${phone}${page === null ? '' : ` · booked from ${page}`}`],
      }),
    });
    const confirmationMailId = await enqueueMail(tx, membership, {
      to: email, kind: 'care', replyTo: careEmail, attachments: [attachment],
      ...layout({
        subject: 'Your CostumeAI consulting call', heading: 'Query received. Slot held for you.',
        paragraphs: [`${when} · ${mode}. We confirm by email within 24 hours.`, ...about, ...(query === null ? [] : [query]),
          'You can follow it, or cancel it, under Consult us, Ask us more.'],
      }),
    });
    await tx`update call_requests set mail_id = ${mailId}::uuid where id = ${row.id}::uuid`;
    return reply.code(201).send({ id: row.id, slot: start.toISOString(), date, time, minutes, mode, topic, mailId, confirmationMailId });
  }));

  app.post('/v1/consult/bookings/:id/cancel', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const [c] = UUID.test(id)
      ? await tx<{ id: string; slot_start: Date | null; cancelled_at: Date | null; status: ConsultStatus; topic: string; on_date: string;
          at_time: string; mode: string | null; name: string; email: string }[]>`
          select id, slot_start, cancelled_at, status, topic, to_char(on_date, 'YYYY-MM-DD') as on_date, at_time, mode, name, email
          from call_requests where id = ${id}::uuid and user_id = ${membership.userId}::uuid for update`
      : [];
    if (c === undefined || c.slot_start === null) return reply.code(404).send({ error: 'There is no such booking of yours.' });
    if (c.cancelled_at !== null) return reply.code(409).send({ error: 'This call is already cancelled.' });
    if (c.status === 'closed' || c.status === 'done') return reply.code(409).send({ error: 'This call is closed.' });
    if (c.slot_start.getTime() <= Date.now()) return reply.code(409).send({ error: 'This call has already started.' });
    await tx`update call_requests set cancelled_at = now(), cancelled_by = ${membership.userId}::uuid, status = 'closed' where id = ${c.id}::uuid`;
    const careEmail = await careAddress(tx);
    const mailId = await enqueueMail(tx, membership, {
      to: careEmail, kind: 'care', replyTo: c.email,
      ...layout({
        subject: `Call cancelled — ${c.topic}`, heading: `${c.name} cancelled a call`,
        paragraphs: [`${slotWords(c.on_date, c.at_time)} IST${c.mode === null ? '' : ` · ${c.mode}`}`, 'The slot is free again.'],
      }),
    });
    return { id: c.id, state: 'cancelled', mailId };
  }));

  /* ── 0190 · his CMS: the call hours, and a request's script ── */
  app.put('/v1/admin/cms/consult/hours', orgRoute(async ({ tx, request, reply }) => {
    const hours = readHours(request.body);
    if (hours === null) {
      return reply.code(400).send({ error: 'Pick at least one day, and opening and closing times on the half hour, opening first; a break sits inside them.' });
    }
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_consult_hours_set(${sp.json(hours as never)})`);
    return isReply(done) ? done : { hours, hoursInWords: hoursInWords(hours) };
  }));

  app.get('/v1/admin/cms/consult/:id/script', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'This request has no script attached.' });
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: { key: string; contentType: string; name: string } }[]>`select app.cms_consult_script(${id}::uuid) as v`;
      if (row === undefined) throw new Error('impossible: cms_consult_script answered no row');
      return row.v;
    });
    if (isReply(done)) return done;
    // A minute's link: long enough to open it, short enough that a forwarded link is dead.
    const link = storage.presignDownload(done.key, 60);
    return { url: link.url, expiresInSeconds: link.expiresInSeconds, name: done.name };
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
