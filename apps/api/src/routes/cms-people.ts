/**
 * SIR'S PEOPLE PAGES (0165, 0170): Users, the approval queue's sign-ups and
 * KYC, Production houses, Freelancers and gigs, Tailor network.
 *
 *   GET    /v1/admin/cms/users                     his Users table
 *   POST   /v1/admin/cms/users                     {name, email, role, plan, houseType?, city?} → account + studio + set-password mail
 *   GET    /v1/admin/cms/users/:id                 his drawer
 *   PATCH  /v1/admin/cms/users/:id                 his Edit user {name, email, role, phone, country, state, city, kyc, plan}
 *   POST   /v1/admin/cms/users/:id/suspend         {reason}: 0133's disable, every session ends
 *   POST   /v1/admin/cms/users/:id/activate
 *   POST   /v1/admin/cms/users/:id/password-link   a set-password link by email, seven days
 *   GET    /v1/admin/cms/users/:id/export          his Export data, as a JSON file
 *   POST   /v1/admin/cms/users/bulk                {ids, action: suspend|activate|plan, plan?, reason?}
 *   GET    /v1/admin/cms/queue/people              waiting sign-ups and KYC
 *   POST   /v1/admin/cms/signups/:id               {approve}
 *   POST   /v1/admin/cms/kyc/:id                   {verified}
 *   GET    /v1/admin/cms/kyc/:id/:kind             a link to one document, minutes long (audited)
 *   GET    /v1/admin/cms/houses                    his Production houses
 *   GET    /v1/admin/cms/houses/:id                his house drawer: projects and requirements
 *   PATCH  /v1/admin/cms/houses/:id                {verified?, type?, founded?}
 *   POST   /v1/admin/cms/houses/:id/suspend        {reason} / activate: 0133's read-only
 *   GET    /v1/admin/cms/freelancers               profiles, requirements, applications
 *   GET    /v1/admin/cms/freelancers/:id           one profile in full for his drawer (0203): works as links, rating, applications
 *   PUT    /v1/admin/cms/freelancers/:id           {name, role, category, caption?, city?, years?, rateText?, ratePer?, available}:
 *                                                  the freelancer's profile AND its published copy, as one act (0203), so
 *                                                  the freelancer's next publish keeps the change
 *   PATCH  /v1/admin/cms/freelancers/:id           {verified?, hidden?}
 *   POST   /v1/admin/cms/gigs/:id                  {state: Flagged|Closed|Open}
 *   POST   /v1/admin/cms/applications/:id         {state: Shortlisted|Hired}
 *   GET    /v1/admin/cms/tailors                   workshops and tailor requests
 *   POST   /v1/admin/cms/workshops/:id             {verified}
 *   POST   /v1/admin/cms/tailor-requests/:id/next
 */
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { readReason, REASON_REQUIRED } from '../admin/reason.js';
import { readPlanNames } from '../billing/catalogue.js';
import { PLANS as PLAN_FACTS, STARTER_LIMITS, isPaidPlan } from '../billing/plans.js';
import type { SessionCache } from '../auth/session.js';
import { sendCmsMessage, type Recipient } from '../cms/messages.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply, str } from './cms.js';
import { PICTURE_LINK_SECONDS, optional } from './cms-commerce.js';
import { CATEGORIES } from './community.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * 0165's functions take his four words for a plan. Since 0192 the paid plans' names are the catalogue's (an
 * administrator renames them), so the page sends a NAME as it reads it and this turns it into 0165's word.
 * The old words still answer, for any caller that kept them.
 */
const PLAN_WORDS = { starter: 'Starter', plus: 'Plus', gold: 'Gold', platinum: 'Platinum', student: 'Student' } as const;
async function planWord(tx: OrgTx, given: string | null): Promise<string | null> {
  if (given === null) return null;
  const names = await readPlanNames(tx);
  for (const key of ['starter', 'plus', 'gold', 'platinum', 'student'] as const) {
    if (given === names[key] || given === PLAN_WORDS[key] || given === key) return PLAN_WORDS[key];
  }
  return null;
}
async function pickSentence(tx: OrgTx): Promise<string> {
  const names = await readPlanNames(tx);
  return `Pick Starter, ${names.plus}, ${names.gold}, ${names.platinum} or Student.`;
}

const idOf = (params: unknown): string | null => {
  const id = (params as { id?: string }).id ?? '';
  return UUID.test(id) ? id : null;
};
const opt = (v: unknown, max = 120): string | null | undefined => (v === undefined ? undefined : v === null ? '' : str(v, max) ?? (typeof v === 'string' && v.trim() === '' ? '' : undefined));

export function registerCmsPeople(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { publicUrl: string; sessions: SessionCache; storage: Storage }): void {
  const sessionsOf = async (sp: OrgTx, userId: string): Promise<string[]> => {
    const [row] = await sp<{ v: { sessions?: { sessionId: string }[] } }[]>`select app.admin_person(${userId}::uuid) as v`;
    return (row?.v?.sessions ?? []).map((s) => s.sessionId);
  };

  app.get('/v1/admin/cms/users', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_users() as v`);
    if (isReply(v)) return v;
    // The plans a person can be put on, by the names the catalogue gives them (0192).
    const names = await readPlanNames(tx);
    return { users: v, plans: (['plus', 'gold', 'platinum', 'student'] as const).map((key) => ({ key, name: names[key] })) };
  }));

  app.get('/v1/admin/cms/users/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const v = await cmsJson<{ planKey: string | null } & Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_user(${id}::uuid) as v`);
    if (isReply(v)) return v;
    // His storage bar: what the plan allows, from the plans themselves (billing/plans.ts). Enterprise is agreed per studio.
    const key = v.planKey;
    // A student studio has Studio's allowance, and Starter its own (billing/plans.ts).
    const paid = key === 'student' ? 'plus' : key;
    return { ...v, storageGb: key === 'starter' ? STARTER_LIMITS.storageGb : paid !== null && isPaidPlan(paid) ? PLAN_FACTS[paid].limits.storageGb : null };
  }));

  app.post('/v1/admin/cms/users', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const given = str(b['plan'], 40);
    const plan = await planWord(tx, given);
    if (given !== null && plan === null) return reply.code(400).send({ error: await pickSentence(tx) });
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: { userId: string; orgId: string; email: string } }[]>`
        select app.cms_create_user(${str(b['email'], 254)}, ${str(b['name'], 120)}, ${str(b['role'], 40)}, ${plan}, ${str(b['houseType'], 40)}, ${str(b['city'], 80)}) as v`;
      const made = row?.v;
      if (made === undefined) return null;
      const token = randomBytes(32).toString('base64url');
      await sp`select app.cms_setup_token(${made.userId}::uuid, ${createHash('sha256').update(token).digest('hex')})`;
      await enqueueMail(sp, membership, {
        to: made.email, kind: 'invite',
        ...layout({
          subject: 'Your CostumeAI Studio account is ready', heading: 'Your account is ready',
          paragraphs: ['The CostumeAI team made an account for you. Choose a password to sign in. The link works for seven days.'],
          button: { label: 'Choose a password', href: `${options.publicUrl}/reset/${encodeURIComponent(token)}` },
        }),
      });
      return made;
    });
    if (isReply(done)) return done;
    return reply.code(201).send(done);
  }));

  app.patch('/v1/admin/cms/users/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const given = b['plan'] === undefined ? null : str(b['plan'], 40);
    // 0165's word for the plan the page names (by the catalogue's name since 0192); an unknown one is refused by 0165 in its words.
    const plan = given === null ? null : (await planWord(tx, given)) ?? given;
    const done = await cms(tx, request, reply, async (sp) => {
      await sp`select app.cms_edit_user(${id}::uuid, ${opt(b['name']) ?? null}, ${opt(b['email'], 254) ?? null}, ${opt(b['role'], 40) ?? null},
        ${opt(b['phone'], 30) ?? null}, ${opt(b['country'], 80) ?? null}, ${opt(b['state'], 80) ?? null}, ${opt(b['city'], 80) ?? null}, ${opt(b['kyc'], 20) ?? null})`;
      if (plan !== null) {
        const [cur] = await sp<{ v: { plan: string } }[]>`select app.cms_user(${id}::uuid) as v`;
        if (await planWord(sp, cur?.v.plan ?? null) !== plan) await sp`select app.cms_set_user_plan(${id}::uuid, ${plan})`;
      }
      return true;
    });
    return isReply(done) ? done : { saved: true };
  }));

  app.post('/v1/admin/cms/users/:id/suspend', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await cms(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Users')`;
      const sids = await sessionsOf(sp, id);
      await sp`select app.admin_disable_user(${id}::uuid, ${reason})`;
      return sids;
    });
    if (isReply(done)) return done;
    for (const sid of done) options.sessions.forget(sid);
    return { suspended: true, sessionsEnded: done.length };
  }));

  app.post('/v1/admin/cms/users/:id/activate', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const done = await cms(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Users')`;
      await sp`select app.admin_enable_user(${id}::uuid, ${readReason(request)})`;
      return true;
    });
    return isReply(done) ? done : { active: true };
  }));

  app.post('/v1/admin/cms/users/:id/password-link', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const token = randomBytes(32).toString('base64url');
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ email: string }[]>`select app.cms_setup_token(${id}::uuid, ${createHash('sha256').update(token).digest('hex')}) as email`;
      const email = row?.email ?? '';
      await enqueueMail(sp, membership, {
        to: email, kind: 'reset',
        ...layout({
          subject: 'Choose a new password for CostumeAI Studio', heading: 'Choose a new password',
          paragraphs: ['The CostumeAI team sent you this link to choose a new password. It works for seven days. If you did not expect it, ignore this mail: nothing has changed.'],
          button: { label: 'Choose a new password', href: `${options.publicUrl}/reset/${encodeURIComponent(token)}` },
        }),
      });
      return email;
    });
    return isReply(done) ? done : { sentTo: done };
  }));

  app.get('/v1/admin/cms/users/:id/export', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_user_export(${id}::uuid) as v`);
    if (isReply(v)) return v;
    return reply.header('content-disposition', `attachment; filename="costumeai-user-${id}.json"`).send(v);
  }));

  app.post('/v1/admin/cms/users/bulk', orgRoute(async ({ tx, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(b['ids']) ? b['ids'].filter((x): x is string => typeof x === 'string' && UUID.test(x)) : [];
    if (ids.length === 0 || ids.length > 500) return reply.code(400).send({ error: 'Tick the people first.' });
    const action = b['action'];
    if (action === 'suspend' && readReason(request) === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const plan = await planWord(tx, str(b['plan'], 40));
    if (action === 'plan' && plan === null) return reply.code(400).send({ error: await pickSentence(tx) });
    if (action !== 'suspend' && action !== 'activate' && action !== 'plan') return reply.code(400).send({ error: 'Suspend, activate or change the plan.' });
    const done = await cms(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Users')`;
      const ended: string[] = [];
      for (const id of ids) {
        if (action === 'suspend') { ended.push(...await sessionsOf(sp, id)); await sp`select app.admin_disable_user(${id}::uuid, ${readReason(request)})`; }
        if (action === 'activate') await sp`select app.admin_enable_user(${id}::uuid, ${null})`;
        if (action === 'plan') await sp`select app.cms_set_user_plan(${id}::uuid, ${plan})`;
      }
      return ended;
    });
    if (isReply(done)) return done;
    for (const sid of done) options.sessions.forget(sid);
    return { changed: ids.length };
  }));

  app.get('/v1/admin/cms/queue/people', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_queue_people() as v`)));

  app.post('/v1/admin/cms/signups/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const approve = (request.body as { approve?: unknown } | null)?.approve;
    if (typeof approve !== 'boolean') return reply.code(400).send({ error: 'Approve or reject.' });
    const done = await cms(tx, request, reply, async (sp) => {
      await sp`select app.cms_decide_signup(${id}::uuid, ${approve})`;
      if (!approve) return { approved: false, welcomed: false };
      // His "approved. Welcome message sent": the Sign-up approved template, on its channels.
      const [t] = await sp<{ v: { name: string; text: string; wa: boolean; em: boolean; sms: boolean }[] }[]>`select app.cms_templates() as v`;
      const tpl = (t?.v ?? []).find((x) => x.name === 'Sign-up approved');
      const [r] = await sp<{ v: (Recipient & { role: string })[] }[]>`select app.cms_recipients(${[id]}::uuid[]) as v`;
      const who = r?.v ?? [];
      if (tpl === undefined || who.length === 0) return { approved: true, welcomed: false };
      const channels = ([['WhatsApp', tpl.wa], ['Email', tpl.em], ['SMS', tpl.sms]] as const).filter(([, on]) => on).map(([c]) => c);
      await sendCmsMessage(sp, membership, { channels, template: tpl.name, to: who, subject: 'Your CostumeAI Studio account is approved', body: tpl.text.replace(/\{role\}/g, who[0]?.role ?? '') });
      return { approved: true, welcomed: true };
    });
    return done;
  }));

  app.post('/v1/admin/cms/kyc/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such person.' });
    const verified = (request.body as { verified?: unknown } | null)?.verified;
    if (typeof verified !== 'boolean') return reply.code(400).send({ error: 'Verify or reject.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_decide_kyc(${id}::uuid, ${verified})`);
    return isReply(done) ? done : { kyc: verified ? 'Verified' : 'Rejected' };
  }));

  app.get('/v1/admin/cms/kyc/:id/:kind', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    const kind = (request.params as { kind?: string }).kind;
    if (id === null || (kind !== 'aadhaar' && kind !== 'pan')) return reply.code(404).send({ error: 'There is no such document.' });
    const v = await cmsJson<{ key: string }>(tx, request, reply, (sp) => sp`select app.cms_kyc_document(${id}::uuid, ${kind}) as v`);
    if (isReply(v)) return v;
    return { url: options.storage.presignDownload(v.key, 300).url, expiresInSeconds: 300 };
  }));

  app.get('/v1/admin/cms/houses', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_houses() as v`);
    return isReply(v) ? v : { houses: v };
  }));

  app.post('/v1/admin/cms/houses', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: { userId: string; orgId: string; email: string } }[]>`
        select app.cms_create_house(${str(b['name'], 120)}, ${str(b['contact'], 120)}, ${str(b['email'], 254)}, ${str(b['type'], 40)}, ${str(b['city'], 80)}) as v`;
      const made = row?.v;
      if (made === undefined) return null;
      const token = randomBytes(32).toString('base64url');
      await sp`select app.cms_setup_token(${made.userId}::uuid, ${createHash('sha256').update(token).digest('hex')})`;
      await enqueueMail(sp, membership, {
        to: made.email, kind: 'invite',
        ...layout({
          subject: 'Your production house is on CostumeAI Studio', heading: 'Your production house is ready',
          paragraphs: ['The CostumeAI team set up your production house. Choose a password to sign in. The link works for seven days.'],
          button: { label: 'Choose a password', href: `${options.publicUrl}/reset/${encodeURIComponent(token)}` },
        }),
      });
      return made;
    });
    if (isReply(done)) return done;
    return reply.code(201).send(done);
  }));

  app.get('/v1/admin/cms/houses/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such house.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_house(${id}::uuid) as v`);
  }));

  app.patch('/v1/admin/cms/houses/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such house.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const verified = typeof b['verified'] === 'boolean' ? b['verified'] : null;
    const founded = typeof b['founded'] === 'number' && Number.isInteger(b['founded']) ? b['founded'] : null;
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_house_set(${id}::uuid, ${verified}, ${str(b['type'], 40)}, ${founded})`);
    return isReply(done) ? done : { saved: true };
  }));

  for (const [path, on] of [['suspend', true], ['activate', false]] as const) {
    app.post(`/v1/admin/cms/houses/:id/${path}`, orgRoute(async ({ tx, request, reply }) => {
      const id = idOf(request.params);
      if (id === null) return reply.code(404).send({ error: 'There is no such house.' });
      const reason = readReason(request);
      if (on && reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
      const done = await cms(tx, request, reply, async (sp) => {
        await sp`select app.require_cms('Users')`;
        await sp`select app.admin_set_read_only(${id}::uuid, ${on}, ${reason})`;
        return true;
      });
      return isReply(done) ? done : { suspended: on };
    }));
  }

  app.get('/v1/admin/cms/freelancers', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_freelancers() as v`)));

  /* His drawer for one profile (0203): its words, the works the Community shows as links (the keys stay here), its rating and applications. */
  app.get('/v1/admin/cms/freelancers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such profile.' });
    const v = await cmsJson<Record<string, unknown> & { works: { id: string; title: string; tag: string | null; key: string }[] }>(tx, request, reply,
      (sp) => sp`select app.cms_portfolio(${id}::uuid) as v`);
    if (isReply(v)) return v;
    const { works, ...rest } = v;
    return { ...rest, works: works.map((w) => ({ id: w.id, title: w.title, tag: w.tag, url: options.storage.presignDownload(w.key, PICTURE_LINK_SECONDS).url })) };
  }));

  /* His Save (0203): the freelancer's profile and its published copy change together, so the freelancer's next publish keeps it. */
  app.put('/v1/admin/cms/freelancers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such profile.' });
    const b = (typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body) ? request.body : {}) as Record<string, unknown>;
    const name = str(b['name'], 120);
    if (name === null) return reply.code(400).send({ error: 'A profile needs a name, 120 characters at most.' });
    const role = str(b['role'], 80);
    if (role === null) return reply.code(400).send({ error: 'Say what they do, for example Costume Illustrator, in 80 characters at most.' });
    const category = typeof b['category'] === 'string' && (CATEGORIES as readonly string[]).includes(b['category']) ? b['category'] : null;
    if (category === null) return reply.code(400).send({ error: 'Pick one of the six crafts.' });
    const caption = optional(b['caption'], 160);
    if (caption === undefined) return reply.code(400).send({ error: 'The caption is 160 characters at most.' });
    const city = optional(b['city'], 80);
    if (city === undefined) return reply.code(400).send({ error: 'The city is 80 characters at most.' });
    const given = b['years'];
    const years = given === undefined || given === null || given === '' ? null
      : typeof given === 'number' && Number.isInteger(given) && given >= 0 && given <= 70 ? given : undefined;
    if (years === undefined) return reply.code(400).send({ error: 'Years of experience is a whole number from 0 to 70.' });
    const rateText = optional(b['rateText'], 40);
    if (rateText === undefined) return reply.code(400).send({ error: 'The rate is 40 characters at most.' });
    const ratePer = optional(b['ratePer'], 40);
    if (ratePer === undefined) return reply.code(400).send({ error: 'What the rate is per is 40 characters at most.' });
    if (typeof b['available'] !== 'boolean') return reply.code(400).send({ error: 'Say whether they are available now.' });
    const available = b['available'];
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_portfolio_edit(${id}::uuid, ${name}, ${role}, ${category}, ${caption}, ${city},
      ${years}::integer, ${rateText}, ${ratePer}, ${available}::boolean)`);
    return isReply(done) ? done : { saved: true };
  }));

  app.patch('/v1/admin/cms/freelancers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such profile.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const verified = typeof b['verified'] === 'boolean' ? b['verified'] : null;
    const hidden = typeof b['hidden'] === 'boolean' ? b['hidden'] : null;
    if (verified === null && hidden === null) return reply.code(400).send({ error: 'Verify, or show or hide the profile.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_freelancer_set(${id}::uuid, ${verified}, ${hidden})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.post('/v1/admin/cms/gigs/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such requirement.' });
    const state = str((request.body as { state?: unknown } | null)?.state, 20);
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_gig_set(${id}::uuid, ${state})`);
    return isReply(done) ? done : { state };
  }));

  app.post('/v1/admin/cms/applications/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such application.' });
    const state = str((request.body as { state?: unknown } | null)?.state, 20);
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_application_set(${id}::uuid, ${state})`);
    return isReply(done) ? done : { state };
  }));

  app.get('/v1/admin/cms/tailors', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_tailors() as v`)));

  app.post('/v1/admin/cms/workshops/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such workshop.' });
    const verified = (request.body as { verified?: unknown } | null)?.verified;
    if (typeof verified !== 'boolean') return reply.code(400).send({ error: 'Verify or remove the verification.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_workshop_verify(${id}::uuid, ${verified})`);
    return isReply(done) ? done : { verified };
  }));

  app.post('/v1/admin/cms/tailor-requests/:id/next', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such request.' });
    const v = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_tailor_request_next(${id}::uuid) as v`);
    return isReply(v) ? v : { status: v };
  }));
}
