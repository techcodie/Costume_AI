/**
 * WHAT REACHES A PERSON — Update 5, Prompt 7 (tables in 0124).
 *
 *   GET  /v1/notifications?before=<iso>|<id>     the bell's panel, newest first (created_at, id)
 *   GET  /v1/notifications/unread                {count}
 *   POST /v1/notifications/read                  {ids?} — none named marks all read
 *   GET  /v1/notifications/prefs                 PUT /v1/notifications/prefs {kind, email}
 *   POST /v1/notifications/look-note             {projectId, roles, title, body} — a look review's note, to the production's people in those roles
 *   POST /v1/care/messages                       {subject, body, contact, page} → the care address, Reply-To the person
 *   POST /v1/care/calls                          {topic, date, time, minutes, timeZone, name, email, page} → the care address and the requester, each with an .ics
 *   GET  /v1/talent/:id/messages                 POST /v1/talent/:id/messages {body} → the freelancer's email, Reply-To the sender
 *   POST /v1/projects/:id/proposal/send          {message?} → the house contact's email; the proposal is sent when the mail is
 *
 * Every send answers with the mail's id; the screen asks `/v1/mail/:id/status`
 * and says queued, sent or failed — never "sent" before it was.
 *
 * The care address is the `care.emailDesigner` platform setting (D19, 0129),
 * read on each send, so an address a platform administrator changes at
 * /admin/settings is where the next message goes. It replaced CARE_EMAIL.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { EventBus } from '../events.js';
import { callInvite } from '../mail/ics.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { registerImporter, type ImportResult } from '../imports.js';
import { notifyUsers } from '../notify.js';
import { settleProposalSend } from './production-records.js';
import { CARE_MAIL_KEY } from '../care/settings.js';
import type { OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const KIND = /^[a-z][a-z0-9-]{0,39}$/;
const CALL_TOPICS = ['Product demo', 'Pricing & plans', 'Customisation', 'Support'] as const;
const PROJECT_ROLES = ['designer', 'assistant', 'director', 'producer', 'cast', 'crew', 'production_house'] as const;
/** The kinds a person can turn email off for, with what each is. */
export const NOTIFICATION_KINDS: Record<string, string> = {
  discussion: 'A message in one of your Discussion room groups',
  'look-note': 'A note on a look review for your role',
  proposal: 'A proposal sent to your house',
  'tech-pack': 'A tech pack sent to you, or to the studio when nobody is assigned',
  share: 'Something a teammate shared with you (Share to team)',
  // 0233: a breakdown sent to you for approval, and the director's decision on one you sent.
  'breakdown-approval': 'A costume breakdown sent to you for approval, or the decision on one you sent',
};

let importersRegistered = false;

/**
 * Call requests one person may send in a day. Each mails a confirmation, with an invitation attached, to the address
 * the person typed — so without a ceiling a signed-in account could have the platform mail anyone, as often as it
 * liked. The same ten as Consult (routes/consult.ts CONSULT_REQUESTS_A_DAY); the eleventh is a 429 and writes nothing.
 */
export const CALL_REQUESTS_A_DAY = 10;

/** Where care mail goes: the setting, read under the member's context. 0129 seeds it and its CHECK keeps it an address. */
export async function careAddress(tx: OrgTx): Promise<string> {
  const [row] = await tx<{ value: unknown }[]>`select value from platform_settings where key = ${CARE_MAIL_KEY}`;
  if (typeof row?.value !== 'string') throw new Error(`impossible: the platform setting ${CARE_MAIL_KEY} is not an address (0129 seeds one; its CHECK requires one)`);
  return row.value;
}

export function registerMessaging(app: FastifyInstance, orgRoute: OrgRouteWrapper, events: EventBus | null, options: { publicUrl: string }): void {
  /*
   * A freelancer's messages kept in a browser (Update 4) move as history: written
   * before anything could be sent, so they carry no mail — and say so on screen.
   */
  if (!importersRegistered) {
    importersRegistered = true;
    registerImporter('talent-messages', {
      scope: 'org',
      async run(ctx, items) {
        const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
        for (const item of items) {
          const talentId = item['talentId'];
          const body = typeof item['text'] === 'string' ? item['text'].trim() : '';
          const at = typeof item['at'] === 'string' && !Number.isNaN(Date.parse(item['at'])) ? item['at'] : null;
          if (typeof talentId !== 'string' || !UUID.test(talentId)) { result.refused.push({ clientId: item.id, reason: 'it names no person' }); continue; }
          if (body === '' || body.length > 4000) { result.refused.push({ clientId: item.id, reason: 'it has no words, or more than 4,000 characters' }); continue; }
          const [t] = await ctx.tx`select id from talent_profiles where id = ${talentId}::uuid`;
          if (t === undefined) { result.refused.push({ clientId: item.id, reason: 'the person is not in this studio' }); continue; }
          const got = await ctx.tx`insert into talent_messages (org_id, talent_id, client_id, author_id, body, created_at)
            values (${ctx.membership.orgId}, ${talentId}::uuid, ${item.id}, ${ctx.membership.userId}, ${body}, coalesce(${at}::timestamptz, now()))
            on conflict (org_id, client_id) do nothing returning id`;
          if (got.length === 1) result.imported += 1; else result.alreadyThere += 1;
        }
        return result;
      },
    });
  }
  // NUL is no text: Postgres cannot store it (22021), so a value carrying one is treated as missing — a 400 naming the field, not a 500.
  const text = (v: unknown, max: number): string | null => (typeof v === 'string' && !v.includes('\u0000') && v.trim() !== '' && v.trim().length <= max ? v.trim() : null);

  /* ── the bell ── */
  app.get('/v1/notifications', orgRoute(async ({ tx, membership, request, reply }) => {
    const raw = (request.query as { before?: string }).before;
    let rows;
    if (typeof raw === 'string' && raw !== '') {
      const [at, id] = raw.split('|');
      if (at === undefined || id === undefined || Number.isNaN(Date.parse(at)) || !UUID.test(id)) return reply.code(400).send({ error: 'before must be <iso time>|<id>' });
      rows = await tx<{ id: string; kind: string; title: string; body: string | null; link: string | null; created_at: Date; read_at: Date | null }[]>`
        select id, kind, title, body, link, created_at, read_at from notifications where user_id = ${membership.userId}::uuid
        and (created_at, id) < (${at}::timestamptz, ${id}::uuid) order by created_at desc, id desc limit 30`;
    } else {
      rows = await tx<{ id: string; kind: string; title: string; body: string | null; link: string | null; created_at: Date; read_at: Date | null }[]>`
        select id, kind, title, body, link, created_at, read_at from notifications where user_id = ${membership.userId}::uuid
        order by created_at desc, id desc limit 30`;
    }
    const items = rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body ?? '', link: r.link, at: new Date(r.created_at).toISOString(), read: r.read_at !== null }));
    const last = items.at(-1);
    return { items, next: items.length === 30 && last !== undefined ? `${last.at}|${last.id}` : null };
  }));

  app.get('/v1/notifications/unread', orgRoute(async ({ tx, membership }) => {
    const [r] = await tx<{ n: number }[]>`select count(*)::int as n from notifications where user_id = ${membership.userId}::uuid and read_at is null`;
    return { count: r?.n ?? 0 };
  }));

  app.post('/v1/notifications/read', orgRoute(async ({ tx, membership, request }) => {
    const ids = (request.body as { ids?: unknown } | null)?.ids;
    const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string' && UUID.test(x)) : null;
    const done = list === null
      ? await tx`update notifications set read_at = now() where user_id = ${membership.userId}::uuid and read_at is null returning id`
      : await tx`update notifications set read_at = now() where user_id = ${membership.userId}::uuid and read_at is null and id = any(${list}::uuid[]) returning id`;
    return { marked: done.length };
  }));

  app.get('/v1/notifications/prefs', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ kind: string; email: boolean }[]>`select kind, email from notification_prefs where user_id = ${membership.userId}::uuid`;
    const set = new Map(rows.map((r) => [r.kind, r.email]));
    return { kinds: Object.entries(NOTIFICATION_KINDS).map(([kind, what]) => ({ kind, what, email: set.get(kind) ?? true })) };
  }));

  app.put('/v1/notifications/prefs', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as { kind?: unknown; email?: unknown };
    if (typeof b.kind !== 'string' || !KIND.test(b.kind) || NOTIFICATION_KINDS[b.kind] === undefined) return reply.code(400).send({ error: `kind must be one of ${Object.keys(NOTIFICATION_KINDS).join(', ')}` });
    if (typeof b.email !== 'boolean') return reply.code(400).send({ error: 'email must be true or false' });
    await tx`insert into notification_prefs (org_id, user_id, kind, email) values (${membership.orgId}, ${membership.userId}::uuid, ${b.kind}, ${b.email})
             on conflict (org_id, user_id, kind) do update set email = excluded.email, updated_at = now()`;
    return { kind: b.kind, email: b.email };
  }));

  app.post('/v1/notifications/look-note', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as { projectId?: unknown; roles?: unknown; title?: unknown; body?: unknown };
    if (typeof b.projectId !== 'string' || !UUID.test(b.projectId)) return reply.code(400).send({ error: 'projectId must name a production' });
    const [p] = await tx<{ title: string }[]>`select title from projects where id = ${b.projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    const roles = Array.isArray(b.roles) ? b.roles.filter((r): r is string => typeof r === 'string' && (PROJECT_ROLES as readonly string[]).includes(r)) : [];
    const title = text(b.title, 200);
    if (roles.length === 0 || title === null) return reply.code(400).send({ error: 'Say who the note is for and what it says.' });
    const people = await tx<{ user_id: string }[]>`select distinct user_id from project_members where project_id = ${b.projectId}::uuid and role = any(${roles}::text[])`;
    const told = await notifyUsers(tx, membership, events, options.publicUrl, people.map((x) => x.user_id), {
      kind: 'look-note', title, body: text(b.body, 2000), link: `/projects/${b.projectId}/looks`,
    });
    return { told };
  }));

  /* ── customer care ── */
  app.post('/v1/care/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as { subject?: unknown; body?: unknown; contact?: unknown; page?: unknown; name?: unknown };
    const subject = text(b.subject, 200);
    const body = text(b.body, 4000);
    if (subject === null || body === null) return reply.code(400).send({ error: 'Write a subject and a message.' });
    const contact = text(b.contact, 200);
    const page = text(b.page, 300);
    const [me] = await tx<{ email: string; name: string }[]>`select email, coalesce(display_name, email) as name from users where id = ${membership.userId}::uuid`;
    const replyTo = contact !== null && EMAIL.test(contact) ? contact : me?.email ?? null;
    const careEmail = await careAddress(tx);
    const mailId = await enqueueMail(tx, membership, {
      to: careEmail, kind: 'care', replyTo,
      ...layout({
        subject: `Care: ${subject}`, heading: subject,
        paragraphs: [body, `From ${text(b.name, 120) ?? me?.name ?? ''} — ${contact ?? me?.email ?? ''}${page === null ? '' : ` · on ${page}`}`],
      }),
    });
    const [row] = await tx<{ id: string }[]>`insert into care_messages (org_id, user_id, subject, body, contact, page, mail_id)
      values (${membership.orgId}, ${membership.userId}, ${subject}, ${body}, ${contact}, ${page}, ${mailId}::uuid) returning id`;
    return reply.code(201).send({ id: row?.id, mailId, to: careEmail });
  }));

  app.post('/v1/care/calls', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const topic = typeof b['topic'] === 'string' && (CALL_TOPICS as readonly string[]).includes(b['topic']) ? b['topic'] : null;
    const date = typeof b['date'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b['date']) ? b['date'] : null;
    const time = typeof b['time'] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(b['time']) ? b['time'] : null;
    // 15 since 0152: the teacher's Support panel offers "Pick a 15-minute slot".
    const minutes = b['minutes'] === 15 || b['minutes'] === 30 || b['minutes'] === 45 || b['minutes'] === 60 ? b['minutes'] : null;
    const zone = text(b['timeZone'], 64);
    const name = text(b['name'], 120);
    const email = typeof b['email'] === 'string' && EMAIL.test(b['email'].trim()) ? b['email'].trim() : null;
    if (topic === null || date === null || time === null || minutes === null || zone === null || name === null || email === null) {
      return reply.code(400).send({ error: 'Choose the day, the time, how long and what it is about, and give your name and email.' });
    }
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { return reply.code(400).send({ error: 'That time zone is not one we know.' }); }
    const page = text(b['page'], 300);
    // A valid request, but not an unlimited number: each one mails the address the person typed (Consult's ceiling, CONSULT_REQUESTS_A_DAY).
    const [asked] = await tx<{ n: number }[]>`
      select count(*)::int as n from call_requests where user_id = ${membership.userId}::uuid and created_at > now() - interval '1 day'`;
    if ((asked?.n ?? 0) >= CALL_REQUESTS_A_DAY) {
      return reply.code(429).send({ error: `That is the limit of ${CALL_REQUESTS_A_DAY} call requests a day. The team has the ones you sent; try again tomorrow.` });
    }
    const [row] = await tx<{ id: string; created_at: Date }[]>`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email, page)
      values (${membership.orgId}, ${membership.userId}, ${topic}, ${date}, ${time}, ${minutes}, ${zone}, ${name}, ${email}, ${page}) returning id, created_at`;
    const careEmail = await careAddress(tx);
    const ics = callInvite({ uid: row?.id ?? '', date, time, timeZone: zone, minutes, topic, organiser: careEmail, attendee: { name, email }, createdAt: row?.created_at ?? new Date() });
    const attachment = { filename: 'costumeai-call.ics', contentType: 'text/calendar; method=REQUEST; charset=utf-8', text: ics };
    const when = `${date} at ${time} (${zone}), ${minutes} minutes`;
    const mailId = await enqueueMail(tx, membership, {
      to: careEmail, kind: 'care', replyTo: email, attachments: [attachment],
      ...layout({ subject: `Call request — ${topic}`, heading: `${name} asks for a call`, paragraphs: [`About: ${topic}`, `When: ${when}`, `Reply to ${email} with the meeting link.${page === null ? '' : ` Asked from ${page}.`}`] }),
    });
    const confirmId = await enqueueMail(tx, membership, {
      to: email, kind: 'care', replyTo: careEmail, attachments: [attachment],
      ...layout({ subject: `Your CostumeAI call request — ${topic}`, heading: 'We have your request', paragraphs: [`${when}.`, 'Requested — the team confirms and sends the meeting link.'] }),
    });
    await tx`update call_requests set mail_id = ${mailId}::uuid where id = ${row?.id ?? ''}::uuid`;
    return reply.code(201).send({ id: row?.id, mailId, confirmationMailId: confirmId });
  }));

  /* ── a freelancer's messages ── */
  app.get('/v1/talent/:id/messages', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const [t] = UUID.test(id) ? await tx`select id from talent_profiles where id = ${id}::uuid` : [];
    if (t === undefined) return reply.code(404).send({ error: 'person not found' });
    const rows = await tx<{ id: string; body: string; created_at: Date; mail_id: string | null; status: string | null; last_error: string | null }[]>`
      select m.id, m.body, m.created_at, m.mail_id, o.status, o.last_error from talent_messages m left join mail_outbox o on o.id = m.mail_id
      where m.talent_id = ${id}::uuid order by m.created_at, m.id`;
    return { messages: rows.map((r) => ({ id: r.id, text: r.body, at: new Date(r.created_at).toISOString(), mailId: r.mail_id, mail: r.status, error: r.last_error })) };
  }));

  app.post('/v1/talent/:id/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    const [t] = UUID.test(id) ? await tx<{ name: string; email: string | null }[]>`select name, email from talent_profiles where id = ${id}::uuid` : [];
    if (t === undefined) return reply.code(404).send({ error: 'person not found' });
    const body = text((request.body as { body?: unknown } | null)?.body, 4000);
    if (body === null) return reply.code(400).send({ error: 'Write the message (4,000 characters or fewer).' });
    if (t.email === null || !EMAIL.test(t.email)) return reply.code(409).send({ error: `${t.name} has no email recorded, so a message cannot reach them. Add one to their profile.` });
    const [me] = await tx<{ email: string; name: string }[]>`select email, coalesce(display_name, email) as name from users where id = ${membership.userId}::uuid`;
    const mailId = await enqueueMail(tx, membership, {
      to: t.email, kind: 'notify', replyTo: me?.email ?? null,
      ...layout({ subject: `A message from ${me?.name ?? 'a costume designer'} on Costume AI`, heading: `${me?.name ?? 'A costume designer'} writes`, paragraphs: [body, 'Reply to this mail to answer them directly.'] }),
    });
    const [row] = await tx<{ id: string }[]>`insert into talent_messages (org_id, talent_id, author_id, body, mail_id)
      values (${membership.orgId}, ${id}::uuid, ${membership.userId}, ${body}, ${mailId}::uuid) returning id`;
    return reply.code(201).send({ id: row?.id, mailId });
  }));

  /* ── "Send to <house>" ── */
  app.post('/v1/projects/:id/proposal/send', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    const [p] = UUID.test(id) ? await tx<{ title: string; production_house_id: string | null }[]>`select title, production_house_id from projects where id = ${id}::uuid` : [];
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    const [prop] = await tx<{ id: string; status: string; send_mail_id: string | null }[]>`select id, status, send_mail_id from proposals where project_id = ${id}::uuid`;
    if (prop === undefined) return reply.code(409).send({ error: 'Write the proposal first.' });
    if (prop.status !== 'draft') return reply.code(409).send({ error: 'This proposal was already sent.' });
    if (p.production_house_id === null) return reply.code(409).send({ error: 'This production has no production house to send it to. Choose one in its setup.' });
    const [house] = await tx<{ name: string; email: string | null; contact: string | null }[]>`
      select h.name, hp.email, hp.contact_name as contact from production_houses h left join house_profiles hp on hp.house_id = h.id where h.id = ${p.production_house_id}::uuid`;
    if (house?.email == null) return reply.code(409).send({ error: `${house?.name ?? 'The house'} has no contact email. Add one to its profile, then send.` });
    // Sir's 7 December Send proposal has a Message box: the designer's own words, in the same mail, above the link.
    const rawMessage = (request.body as { message?: unknown } | null)?.message;
    if (rawMessage !== undefined && rawMessage !== null && typeof rawMessage !== 'string') return reply.code(400).send({ error: 'message must be text' });
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    if (message.length > 2000) return reply.code(400).send({ error: 'message may be at most 2000 characters' });
    const [me] = await tx<{ email: string; name: string }[]>`select email, coalesce(display_name, email) as name from users where id = ${membership.userId}::uuid`;
    const mailId = await enqueueMail(tx, membership, {
      to: house.email, kind: 'notify', replyTo: me?.email ?? null,
      ...layout({
        subject: `Costume design proposal — ${p.title}`,
        heading: `${me?.name ?? 'Your costume designer'} sends the proposal for ${p.title}`,
        paragraphs: [
          `${house.contact === null ? 'Hello' : `Dear ${house.contact}`},`,
          ...(message === '' ? [] : [message]),
          'The costume design proposal is ready. Reply to this mail with any questions.',
        ],
        button: { label: 'Open the proposal', href: `${options.publicUrl}/projects/${id}/proposal/print` },
      }),
    });
    await tx`update proposals set send_mail_id = ${mailId}::uuid, sent_to_house_id = ${p.production_house_id}::uuid, updated_at = now() where id = ${prop.id}::uuid`;
    // A house with an account on this production hears it in-app too (it accepts or declines in Prompt 8).
    const houses = await tx<{ user_id: string }[]>`select user_id from project_members where project_id = ${id}::uuid and role = 'production_house'`;
    await notifyUsers(tx, membership, events, options.publicUrl, houses.map((h) => h.user_id), { kind: 'proposal', title: `The costume proposal for ${p.title}`, link: `/projects/${id}/proposal` });
    return reply.code(202).send({ mailId, sending: await settleProposalSend(tx, id) });
  }));
}
