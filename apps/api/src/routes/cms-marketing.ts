/**
 * SIR'S MARKETING (Costume CMS, 14 December; 0215): Overview, Email marketing,
 * WhatsApp campaigns, Audiences and lists, Email designer, Email templates.
 *
 *   GET    /v1/admin/cms/marketing/overview
 *   GET    /v1/admin/cms/marketing/campaigns              his campaign table (email and WhatsApp)
 *   GET    /v1/admin/cms/marketing/campaigns/:id          one, with its email and audience
 *   POST   /v1/admin/cms/marketing/campaigns              save a new draft → {id}
 *   PUT    /v1/admin/cms/marketing/campaigns/:id          save a draft (or a welcome's words)
 *   POST   /v1/admin/cms/marketing/campaigns/:id/copy     his Copy → {id}
 *   DELETE /v1/admin/cms/marketing/campaigns/:id          a draft; a scheduled one before its time (cancelled)
 *   POST   /v1/admin/cms/marketing/campaigns/:id/send     {at?} now, or held in the outbox until `at`
 *   POST   /v1/admin/cms/marketing/campaigns/:id/welcome  {on} switch an automatic welcome
 *   POST   /v1/admin/cms/marketing/test                   {to, subject, html} his "Send a test"
 *   POST   /v1/admin/cms/marketing/audience/count         {spec} → {n, cities, unsubscribed}
 *   POST   /v1/admin/cms/marketing/audience/people        {spec, all?} his "See who" / "Download this list"
 *   POST   /v1/admin/cms/marketing/audience/tag           {spec, tag} his "Tag these people"
 *   GET    /v1/admin/cms/marketing/audiences              saved audiences, lists, tags, figures
 *   POST   /v1/admin/cms/marketing/audiences              {name, spec}
 *   DELETE /v1/admin/cms/marketing/audiences/:id
 *   POST   /v1/admin/cms/marketing/lists                  {name, source, rows:[{name,email,phone,city}]}
 *   DELETE /v1/admin/cms/marketing/lists/:id
 *   POST   /v1/admin/cms/marketing/tags                   {name}
 *   DELETE /v1/admin/cms/marketing/tags/:name
 *   GET    /v1/admin/cms/marketing/templates
 *   POST   /v1/admin/cms/marketing/templates              {name, kind, html, design?} → {id}
 *   PUT    /v1/admin/cms/marketing/templates/:id
 *   DELETE /v1/admin/cms/marketing/templates/:id
 *
 * And for everyone else:
 *   GET    /v1/me/newsletter                              the signed-in person's newsletter state
 *   PUT    /v1/me/newsletter                              {on}; a fresh subscription gets the welcome
 *   GET    /v1/marketing/unsubscribe/:token               (no session) whose link, and its state
 *   POST   /v1/marketing/unsubscribe/:token               (no session) {on}: unsubscribe, or subscribe again
 *
 * Email goes through the existing mail outbox (mail/outbox.ts), one
 * cms_messages row per person, as his Messaging page sends. A scheduled
 * campaign's mails wait in the outbox until their time (next_attempt_at), and
 * an address that unsubscribes meanwhile has its waiting mail cancelled.
 * Every write is one admin_audit row, in the functions.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { enqueueMail } from '../mail/outbox.js';
import { htmlToText, personalise, personaliseSubject } from '../marketing/render.js';
import { sendWelcome, tryWelcome } from '../marketing/welcome.js';
import { withOrgContext } from '../org-context.js';
import { cms, cmsJson, isReply, str } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TOKEN = /^[0-9a-f]{32}$/;
const MAX_HTML = 200_000;

interface Recipient { userId: string | null; contactId: string; name: string; email: string; city: string | null; token: string }

/** The campaign body as his composer sends it; the database checks each field again. */
function campaignOf(b: Record<string, unknown>): Record<string, unknown> | string {
  const html = b['html'];
  if (html !== undefined && html !== null && (typeof html !== 'string' || html.length > MAX_HTML)) return 'The email is 200,000 characters at most.';
  const audience = b['audience'];
  if (audience !== undefined && (typeof audience !== 'object' || audience === null || Array.isArray(audience))) return 'Say who the campaign is for.';
  const design = b['design'];
  if (design !== undefined && design !== null && (typeof design !== 'object' || Array.isArray(design) || JSON.stringify(design).length > MAX_HTML)) return 'That design could not be kept.';
  const pick = (k: string, max: number): string | null => {
    const v = b[k];
    return typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null;
  };
  const sha = typeof b['pictureSha'] === 'string' && /^[0-9a-f]{64}$/.test(b['pictureSha']) ? b['pictureSha'] : null;
  const message = pick('msg', 1001);
  if (message !== null && message.length > 1000) return 'A WhatsApp message is 1,000 characters at most.';
  const subject = pick('subject', 201);
  if (subject !== null && subject.length > 200) return 'A subject line is 200 characters at most.';
  return {
    ch: b['ch'] === 'whatsapp' ? 'whatsapp' : 'email', type: pick('type', 20), wcat: pick('wcat', 20), name: pick('name', 120), subject,
    pre: pick('pre', 200), html: typeof html === 'string' && html.trim() !== '' ? html : null, design: design ?? null, tpl: pick('tpl', 40),
    msg: message, pictureSha: sha, audience: audience ?? {},
  };
}

export function registerCmsMarketing(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: { publicUrl: string }): void {
  const { publicUrl } = options;
  const body = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
  const specOf = (b: Record<string, unknown>): Record<string, unknown> | null => {
    const s = b['spec'];
    return typeof s === 'object' && s !== null && !Array.isArray(s) ? s as Record<string, unknown> : null;
  };

  app.get('/v1/admin/cms/marketing/overview', orgRoute(async ({ tx, request, reply }) =>
    cmsJson(tx, request, reply, (sp) => sp`select app.cms_mk_overview() as v`)));

  app.get('/v1/admin/cms/marketing/campaigns', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_mk_campaigns() as v`);
    return isReply(v) ? v : { campaigns: v };
  }));

  app.get('/v1/admin/cms/marketing/campaigns/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such campaign.' });
    const v = await cmsJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_mk_campaign(${id}::uuid) as v`);
    if (isReply(v)) return v;
    return v === null ? reply.code(404).send({ error: 'There is no such campaign.' }) : { campaign: v };
  }));

  app.post('/v1/admin/cms/marketing/campaigns', orgRoute(async ({ tx, request, reply }) => {
    const c = campaignOf(body(request.body));
    if (typeof c === 'string') return reply.code(400).send({ error: c });
    const done = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_mk_campaign_save(null, ${JSON.stringify(c)}::text::jsonb) as v`);
    return isReply(done) ? done : reply.code(201).send({ id: done });
  }));

  app.put('/v1/admin/cms/marketing/campaigns/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such campaign.' });
    const c = campaignOf(body(request.body));
    if (typeof c === 'string') return reply.code(400).send({ error: c });
    const done = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_mk_campaign_save(${id}::uuid, ${JSON.stringify(c)}::text::jsonb) as v`);
    return isReply(done) ? done : { id: done };
  }));

  app.post('/v1/admin/cms/marketing/campaigns/:id/copy', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such campaign.' });
    const done = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_mk_campaign_copy(${id}::uuid) as v`);
    return isReply(done) ? done : reply.code(201).send({ id: done });
  }));

  app.delete('/v1/admin/cms/marketing/campaigns/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such campaign.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_campaign_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));

  /*
   * SEND OR SCHEDULE. The people are read now; each gets one mail in the outbox, held until `at` when it is
   * later, and one History line naming the campaign. The campaign is then Sent or Scheduled, to that many.
   */
  app.post('/v1/admin/cms/marketing/campaigns/:id/send', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such campaign.' });
    const b = body(request.body);
    let at: Date | null = null;
    if (b['at'] !== undefined && b['at'] !== null) {
      const t = typeof b['at'] === 'string' ? Date.parse(b['at']) : Number.NaN;
      if (!Number.isFinite(t)) return reply.code(400).send({ error: 'Pick a time in the future' });
      if (t < Date.now()) return reply.code(400).send({ error: 'Pick a time in the future' });
      if (t > Date.now() + 365 * 86_400_000) return reply.code(400).send({ error: 'A campaign is scheduled a year ahead at most.' });
      at = new Date(t);
    }
    const done = await cms(tx, request, reply, async (sp) => {
      const [c] = await sp<{ v: { subject: string | null; html: string | null } | null }[]>`select app.cms_mk_campaign(${id}::uuid) as v`;
      if (c?.v == null) return null;
      const [l] = await sp<{ v: Recipient[] }[]>`select app.cms_mk_send_list(${id}::uuid) as v`;
      const people = l?.v ?? [];
      if (people.length === 0) return { people: 0 };
      const subject = c.v.subject ?? '';
      const html = c.v.html ?? '';
      for (const p of people) {
        const person = { name: p.name, city: p.city, token: p.token };
        const filled = personalise(html, person, publicUrl);
        const mailId = await enqueueMail(sp, membership, { to: p.email, kind: 'notify', subject: personaliseSubject(subject, person), text: htmlToText(filled), html: filled });
        if (at !== null) await sp`update mail_outbox set next_attempt_at = ${at} where id = ${mailId}::uuid`;
        await sp`select app.cms_mk_delivery(${id}::uuid, ${p.contactId}::uuid, ${mailId}::uuid)`;
      }
      await sp`select app.cms_mk_campaign_sent(${id}::uuid, ${at ?? new Date()}, ${people.length})`;
      return { people: people.length };
    });
    if (isReply(done)) return done;
    if (done === null) return reply.code(404).send({ error: 'There is no such campaign.' });
    if (done.people === 0) return reply.code(400).send({ error: 'Pick who to send to first' });
    return { people: done.people, scheduled: at !== null, at: at?.toISOString() ?? null };
  }));

  app.post('/v1/admin/cms/marketing/campaigns/:id/welcome', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such campaign.' });
    const on = body(request.body)['on'];
    if (typeof on !== 'boolean') return reply.code(400).send({ error: 'Say on or off.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_welcome_switch(${id}::uuid, ${on})`);
    return isReply(done) ? done : { on };
  }));

  /* His "Send a test": one mail to one address, with his sample fill-ins, in History as "Test: …". */
  app.post('/v1/admin/cms/marketing/test', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = body(request.body);
    const to = str(b['to'], 254)?.toLowerCase() ?? null;
    if (to === null || !EMAIL.test(to)) return reply.code(400).send({ error: 'Check the email address' });
    const subject = str(b['subject'], 200) ?? 'A test from Costume AI Studio';
    const html = typeof b['html'] === 'string' && b['html'].trim() !== '' && b['html'].length <= MAX_HTML ? b['html'] : null;
    if (html === null) return reply.code(400).send({ error: 'Add the email content first.' });
    const done = await cms(tx, request, reply, async (sp) => {
      const [me] = await sp<{ v: { name: string } }[]>`select app.cms_me() as v`;
      const person = { name: me?.v.name ?? 'there', city: null, token: '0'.repeat(32) };
      const filled = personalise(html, person, publicUrl);
      const mailId = await enqueueMail(sp, membership, { to, kind: 'notify', subject: `[Test] ${personaliseSubject(subject, person)}`, text: htmlToText(filled), html: filled });
      await sp`select app.cms_message_record('Email', ${`Test: ${subject}`.slice(0, 80)}, null, ${to}, ${to}, ${subject}, ${'A test of a marketing email'}, ${mailId}::uuid)`;
      return mailId;
    });
    return isReply(done) ? done : reply.code(201).send({ mailId: done });
  }));

  app.post('/v1/admin/cms/marketing/audience/count', orgRoute(async ({ tx, request, reply }) => {
    const spec = specOf(body(request.body));
    if (spec === null) return reply.code(400).send({ error: 'Say who the campaign is for.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_mk_audience_count(${JSON.stringify(spec)}::text::jsonb) as v`);
  }));

  app.post('/v1/admin/cms/marketing/audience/people', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const spec = specOf(b);
    if (spec === null) return reply.code(400).send({ error: 'Say who the campaign is for.' });
    const limit = b['all'] === true ? null : 40;
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_mk_audience_people(${JSON.stringify(spec)}::text::jsonb, ${limit}::integer) as v`);
  }));

  app.post('/v1/admin/cms/marketing/audience/tag', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const spec = specOf(b);
    if (spec === null) return reply.code(400).send({ error: 'Say who the campaign is for.' });
    const tag = str(b['tag'], 40);
    if (tag === null) return reply.code(400).send({ error: 'Give the tag a name' });
    const n = await cmsJson<number>(tx, request, reply, (sp) => sp`select app.cms_mk_tag_people(${JSON.stringify(spec)}::text::jsonb, ${tag}) as v`);
    return isReply(n) ? n : { tagged: n };
  }));

  app.get('/v1/admin/cms/marketing/audiences', orgRoute(async ({ tx, request, reply }) =>
    cmsJson(tx, request, reply, (sp) => sp`select app.cms_mk_audiences() as v`)));

  app.post('/v1/admin/cms/marketing/audiences', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const spec = specOf(b);
    const name = str(b['name'], 80);
    if (spec === null || name === null) return reply.code(400).send({ error: 'Name the audience, 80 characters at most.' });
    const id = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_mk_audience_save(${name}, ${JSON.stringify(spec)}::text::jsonb) as v`);
    return isReply(id) ? id : reply.code(201).send({ id });
  }));

  app.delete('/v1/admin/cms/marketing/audiences/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such audience.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_audience_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));

  app.post('/v1/admin/cms/marketing/lists', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const name = str(b['name'], 80);
    if (name === null) return reply.code(400).send({ error: 'Name the list' });
    const source = b['source'] === 'pasted' ? 'pasted' : 'csv';
    const rows = Array.isArray(b['rows']) ? b['rows'] : null;
    if (rows === null || rows.length === 0) return reply.code(400).send({ error: 'Add a CSV file or paste some rows' });
    if (rows.length > 20_000) return reply.code(400).send({ error: 'A list is 20,000 rows at most.' });
    const clean = rows.map((r) => {
      const o = typeof r === 'object' && r !== null ? r as Record<string, unknown> : {};
      const s = (k: string): string => (typeof o[k] === 'string' ? (o[k] as string).slice(0, 300) : '');
      return { name: s('name'), email: s('email'), phone: s('phone'), city: s('city') };
    });
    const v = await cmsJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_mk_list_import(${name}, ${source}, ${JSON.stringify(clean)}::text::jsonb) as v`);
    return isReply(v) ? v : reply.code(201).send(v);
  }));

  app.delete('/v1/admin/cms/marketing/lists/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such list.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_list_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));

  app.post('/v1/admin/cms/marketing/tags', orgRoute(async ({ tx, request, reply }) => {
    const name = str(body(request.body)['name'], 40);
    if (name === null) return reply.code(400).send({ error: 'Give the tag a name, 40 characters at most.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_tag_add(${name})`);
    return isReply(done) ? done : reply.code(201).send({ name });
  }));

  app.delete('/v1/admin/cms/marketing/tags/:name', orgRoute(async ({ tx, request, reply }) => {
    const { name } = request.params as { name: string };
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_tag_delete(${decodeURIComponent(name)})`);
    return isReply(done) ? done : { deleted: true };
  }));

  app.get('/v1/admin/cms/marketing/templates', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_mk_templates() as v`);
    return isReply(v) ? v : { templates: v };
  }));

  const templateOf = (b: Record<string, unknown>): { name: string; kind: string; html: string; design: unknown } | string => {
    const name = str(b['name'], 80);
    if (name === null) return 'Give it a name';
    const kind = b['kind'];
    if (kind !== 'newsletter' && kind !== 'promo' && kind !== 'welcome') return 'A template is for a newsletter, a promotion or a welcome.';
    const html = b['html'];
    if (typeof html !== 'string' || html.trim() === '' || html.length > MAX_HTML) return 'A template needs its email, 200,000 characters at most.';
    const design = b['design'];
    if (design !== undefined && design !== null && (typeof design !== 'object' || Array.isArray(design) || JSON.stringify(design).length > MAX_HTML)) return 'That design could not be kept.';
    return { name, kind, html, design: design ?? null };
  };

  app.post('/v1/admin/cms/marketing/templates', orgRoute(async ({ tx, request, reply }) => {
    const t = templateOf(body(request.body));
    if (typeof t === 'string') return reply.code(400).send({ error: t });
    const id = await cmsJson<string>(tx, request, reply, (sp) => sp`
      select app.cms_mk_template_save(null, ${t.name}, ${t.kind}, ${t.html}, ${t.design === null ? null : JSON.stringify(t.design)}::text::jsonb) as v`);
    return isReply(id) ? id : reply.code(201).send({ id });
  }));

  app.put('/v1/admin/cms/marketing/templates/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such template.' });
    const t = templateOf(body(request.body));
    if (typeof t === 'string') return reply.code(400).send({ error: t });
    const done = await cmsJson<string>(tx, request, reply, (sp) => sp`
      select app.cms_mk_template_save(${id}::uuid, ${t.name}, ${t.kind}, ${t.html}, ${t.design === null ? null : JSON.stringify(t.design)}::text::jsonb) as v`);
    return isReply(done) ? done : { id: done };
  }));

  app.delete('/v1/admin/cms/marketing/templates/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such template.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_mk_template_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));

  /* ── the person's own newsletter switch (Settings → Privacy) ── */
  app.get('/v1/me/newsletter', orgRoute(async ({ tx }) => {
    const [r] = await tx<{ v: string | null }[]>`select app.mk_my_newsletter() as v`;
    return { state: r?.v ?? 'not_subscribed' };
  }));

  app.put('/v1/me/newsletter', orgRoute(async ({ tx, membership, request, reply }) => {
    const on = body(request.body)['on'];
    if (typeof on !== 'boolean') return reply.code(400).send({ error: 'Say on or off.' });
    const [r] = await tx<{ v: string | null }[]>`select app.mk_set_my_newsletter(${on}) as v`;
    const fresh = r?.v ?? null;
    const welcomed = fresh === null ? false : await tryWelcome(tx, (line) => request.log.error(line),
      (sp) => sendWelcome(sp, membership, 'subscribing', fresh, publicUrl));
    return { state: on ? 'subscribed' : 'unsubscribed', welcomed };
  }));

  /* ── the unsubscribe link (no session: the token in the link is the credential) ── */
  app.get('/v1/marketing/unsubscribe/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    if (!TOKEN.test(token)) return reply.code(404).send({ error: 'This link is not one of ours.' });
    const [r] = await sql<{ v: { email: string; state: string } | null }[]>`select app.mk_unsubscribe_view(${token}) as v`;
    if (r?.v == null) return reply.code(404).send({ error: 'This link is not one of ours.' });
    return reply.header('cache-control', 'no-store').send(r.v);
  });

  app.post('/v1/marketing/unsubscribe/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    if (!TOKEN.test(token)) return reply.code(404).send({ error: 'This link is not one of ours.' });
    const on = body(request.body)['on'] === true;
    const [r] = await sql<{ v: { state: string; fresh: boolean; contact: string; userId: string | null; orgId: string | null } | null }[]>`
      select app.mk_unsubscribe(${token}, ${on}) as v`;
    const v = r?.v ?? null;
    if (v === null) return reply.code(404).send({ error: 'This link is not one of ours.' });
    /*
     * Subscribing again from the link is a person subscribing: their welcome, if one is On, from their own
     * studio's outbox. An imported address with no account has no studio to send from, so it gets none.
     */
    const userId = v.userId;
    const orgId = v.orgId;
    if (v.fresh && userId !== null && orgId !== null) {
      await withOrgContext(sql, userId, orgId, (tx, m) =>
        tryWelcome(tx, (line) => request.log.error(line), (sp) => sendWelcome(sp, m, 'subscribing', v.contact, publicUrl)))
        .catch((error: unknown) => { request.log.error(`welcome email not sent: ${(error as Error).message}`); });
    }
    return { state: v.state };
  });
}
