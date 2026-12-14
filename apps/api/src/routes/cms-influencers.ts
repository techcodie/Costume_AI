/**
 * SIR'S 14 DECEMBER INFLUENCERS (his Influencers group; 0212).
 *
 * His file defines the four pages twice; the later definitions, which are what a browser renders, are the full pages.
 *
 *   GET    /v1/admin/cms/influencers                       {influencers, briefs}
 *   POST   /v1/admin/cms/influencers                       add one → {id}
 *   PUT    /v1/admin/cms/influencers/:id                   edit → {id}
 *   POST   /v1/admin/cms/influencers/:id/decide            {status: approved | declined}: his Approve / Decline
 *   GET    /v1/admin/cms/influencers/scripts               {scripts}
 *   POST   /v1/admin/cms/influencers/scripts               → {id};  PUT …/scripts/:id;  POST …/scripts/:id/copy;  DELETE …/scripts/:id
 *   POST   /v1/admin/cms/influencers/briefs/preview        the mail the first person would get → {to, subject, text}
 *   POST   /v1/admin/cms/influencers/briefs                his Send: one brief, a mail per person → {brief, sent: {queued, failed}}
 *   GET    /v1/admin/cms/coupons                           {coupons}
 *   POST   /v1/admin/cms/coupons;  PUT …/coupons/:id       → {id}
 *   POST   /v1/admin/cms/coupons/:id/pause | resume;  DELETE …/coupons/:id
 *   POST   /v1/admin/cms/coupons/:id/email                 {subject, message, whatsapp} → {sent}
 *   GET    /v1/admin/cms/coupons/conversions               {conversions, payouts}: computed from orders that carried a coupon
 *   POST   /v1/admin/cms/coupons/payouts/:influencerId     his Mark paid → {paid}
 *
 * Email goes through the mail outbox and Messaging (sendCmsMessage). WhatsApp has no provider: each WhatsApp message is
 * recorded in Messaging as not connected, and the page says so. Money in and out of this file is rupees; the database
 * keeps paise.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { sendCmsMessage, type Channel, type Recipient } from '../cms/messages.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply } from './cms.js';
import { rupees } from './cms-commerce.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{64}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const PLATFORMS = ['Instagram', 'YouTube', 'Facebook', 'X', 'Pinterest'] as const;
export const NICHES = ['Fashion', 'Costume history', 'Styling', 'Bridal and ethnic', 'Streetwear', 'Behind the scenes', 'Thrift and upcycling', 'Film and OTT'] as const;
export const PAYOUTS = ['UPI', 'Bank transfer', 'PayPal', 'Wise'] as const;
export const FORMATS = ['Instagram reel', 'YouTube video', 'Story set', 'Static post', 'Blog or article'] as const;
export const SCOPES = ['All purchases', 'Pro plan', 'Studio plan', 'Shop', 'Design Studio', 'Made to measure'] as const;
export const TERMS = ['50% in advance, 50% after posting', 'Full payment after posting', 'Net 15 after posting', 'Net 30 after posting'] as const;
const CURRENCY: Record<string, string> = { INR: '₹', USD: '$', AED: 'AED ', GBP: '£' };
/** Reference pictures in a mail are links; a presigned link lasts at most seven days, and the mail says so. */
const PICTURE_LINK_SECONDS = 7 * 24 * 3600;

type Body = Record<string, unknown>;
const bodyOf = (request: FastifyRequest): Body => {
  const b = request.body;
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Body) : {};
};
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : null);
const optText = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return null;
  return typeof v === 'string' && v.length <= max ? v.trim() : undefined;
};
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const ids = (v: unknown, max: number): string[] | null => {
  if (!Array.isArray(v) || v.length > max || !v.every((x): x is string => typeof x === 'string' && UUID.test(x))) return null;
  return [...new Set(v)];
};
const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;
const inr = (n: number): string => `₹${n.toLocaleString('en-IN')}`;

/* ── the influencer form ── */

interface Influencer { name: string; email: string; phone: string | null; city: string | null; country: string | null; niche: string | null;
  payout: string | null; verified: boolean; channels: { platform: string; handle: string; followers: number; er: number }[];
  application: { campaign: string; ratePaise: number | null } | null }

function influencerOf(b: Body): Influencer | string {
  const name = text(b['name'], 120);
  if (name === null) return 'Give their name.';
  const email = text(b['email'], 200);
  if (email === null || !EMAIL.test(email)) return 'Give an email address the brief can go to.';
  const phone = optText(b['phone'], 30);
  if (phone === undefined || (phone !== null && !/^\+?[0-9][0-9 ()-]{5,29}$/.test(phone))) return 'A phone number is digits, spaces and a leading +.';
  const city = optText(b['city'], 80), country = optText(b['country'], 80);
  if (city === undefined || country === undefined) return 'A city or country is at most 80 letters.';
  const niche = b['niche'] === null || b['niche'] === undefined || b['niche'] === '' ? null : oneOf(NICHES, b['niche']);
  if (niche === null && !(b['niche'] === null || b['niche'] === undefined || b['niche'] === '')) return 'Pick one of the niches.';
  const payout = b['payout'] === null || b['payout'] === undefined || b['payout'] === '' ? null : oneOf(PAYOUTS, b['payout']);
  if (payout === null && !(b['payout'] === null || b['payout'] === undefined || b['payout'] === '')) return 'Pick UPI, Bank transfer, PayPal or Wise.';
  const raw = Array.isArray(b['channels']) ? b['channels'] : [];
  const channels: Influencer['channels'] = [];
  for (const c of raw) {
    const r = typeof c === 'object' && c !== null ? (c as Body) : {};
    const platform = oneOf(PLATFORMS, r['platform']);
    const handle = text(r['handle'], 100);
    const followers = num(r['followers'], 0, 2_000_000_000);
    const er = num(r['er'], 0, 100);
    if (platform === null || handle === null) return 'Each channel needs its platform and handle.';
    if (followers === null || !Number.isInteger(followers)) return 'Followers are a whole number, 0 or more.';
    if (er === null) return 'Engagement is a percentage from 0 to 100.';
    if (channels.some((x) => x.platform === platform)) return 'Each channel once: that one is listed twice.';
    channels.push({ platform, handle, followers, er: Math.round(er * 10) / 10 });
  }
  let application: Influencer['application'] = null;
  const a = b['application'];
  if (typeof a === 'object' && a !== null) {
    const r = a as Body;
    const campaign = text(r['campaign'], 120);
    if (campaign === null) return 'Say which campaign they applied to.';
    const rate = r['rate'] === null || r['rate'] === undefined || r['rate'] === '' ? null : rupees(r['rate'], 10_000_000);
    if (rate === null && !(r['rate'] === null || r['rate'] === undefined || r['rate'] === '')) return 'The fee they asked is rupees, 0 or more.';
    application = { campaign, ratePaise: rate };
  }
  return { name, email, phone, city, country, niche, payout, verified: b['verified'] === true, channels, application };
}

/* ── the script form ── */

function scriptOf(b: Body): Body | string {
  const title = text(b['title'], 120);
  if (title === null) return 'Give the script a name.';
  const campaign = optText(b['campaign'], 120);
  if (campaign === undefined) return 'A campaign is at most 120 letters.';
  const format = oneOf(FORMATS, b['format']);
  if (format === null) return 'Pick what they make.';
  const postBy = b['postBy'] === null || b['postBy'] === undefined || b['postBy'] === '' ? null
    : typeof b['postBy'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b['postBy']) ? b['postBy'] : undefined;
  if (postBy === undefined) return 'Post by is a date.';
  const body = typeof b['body'] === 'string' ? b['body'] : '';
  if (body.length > 20000) return 'A script is at most 20,000 letters.';
  const raw = Array.isArray(b['images']) ? b['images'] : [];
  if (raw.length > 12) return 'Twelve reference pictures at most.';
  const images: { sha: string; caption: string }[] = [];
  for (const m of raw) {
    const r = typeof m === 'object' && m !== null ? (m as Body) : {};
    if (typeof r['sha'] !== 'string' || !SHA.test(r['sha'])) return 'A reference picture was not uploaded.';
    images.push({ sha: r['sha'], caption: typeof r['caption'] === 'string' ? r['caption'].slice(0, 120) : '' });
  }
  return { title, campaign, format, postBy, body, images };
}

/* ── his payout options, and the mail ── */

interface Pay { fix: number | null; bonus: { amount: number; views: string } | null; barter: string | null; affiliate: number | null;
  code: string | null; cur: string; terms: string; postBy: string | null; methods: string[] }

function payOf(v: unknown): Pay | string {
  const r = typeof v === 'object' && v !== null ? (v as Body) : {};
  const cur = typeof r['cur'] === 'string' && r['cur'] in CURRENCY ? r['cur'] : null;
  if (cur === null) return 'Pick a currency.';
  const terms = oneOf(TERMS, r['terms']);
  if (terms === null) return 'Pick the payment terms.';
  const fix = r['fix'] === true ? num(r['fixv'], 1, 100_000_000) : null;
  if (r['fix'] === true && fix === null) return 'The fixed fee is an amount above 0.';
  const bonusAmount = r['bon'] === true ? num(r['bonv'], 1, 100_000_000) : null;
  if (r['bon'] === true && bonusAmount === null) return 'The bonus is an amount above 0.';
  const views = oneOf(['50K', '100K', '500K'] as const, r['bonT']) ?? '50K';
  const barter = r['bar'] === true ? (text(r['barv'], 200) ?? 'Free garments from our catalogue') : null;
  const affiliate = r['aff'] === true ? num(r['affv'], 0.1, 100) : null;
  if (r['aff'] === true && affiliate === null) return 'The commission is a percentage above 0, at most 100.';
  const code = optText(r['code'], 40) ?? null;
  const postBy = typeof r['dl'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r['dl']) ? r['dl'] : null;
  const methods = Array.isArray(r['methods']) ? r['methods'].filter((m): m is string => oneOf(PAYOUTS, m) !== null) : [];
  if (fix === null && bonusAmount === null && barter === null && affiliate === null) return 'Choose at least one payout option.';
  return { fix, bonus: bonusAmount === null ? null : { amount: bonusAmount, views }, barter, affiliate, code, cur, terms, postBy, methods };
}

const money = (pay: Pay, n: number): string => `${CURRENCY[pay.cur] ?? ''}${n.toLocaleString('en-IN')}`;
/** His payout options, one line each, as the mail lists them. */
const payLines = (pay: Pay, couponCode: string | null): string[] => [
  ...(pay.fix === null ? [] : [`Fixed fee per post: ${money(pay, pay.fix)}`]),
  ...(pay.bonus === null ? [] : [`Performance bonus: ${money(pay, pay.bonus.amount)} if the post crosses ${pay.bonus.views} views`]),
  ...(pay.barter === null ? [] : [`Product barter: ${pay.barter}`]),
  ...(pay.affiliate === null ? [] : [`Affiliate commission: ${pay.affiliate}% on sales with your code ${couponCode ?? pay.code ?? 'to follow'}`]),
];
/** His short form, for the Briefs sent table. */
const paySummary = (pay: Pay): string => [
  ...(pay.fix === null ? [] : [`Fixed fee ${money(pay, pay.fix)}`]),
  ...(pay.bonus === null ? [] : [`Bonus ${money(pay, pay.bonus.amount)}`]),
  ...(pay.barter === null ? [] : ['Barter']),
  ...(pay.affiliate === null ? [] : [`${pay.affiliate}% commission`]),
].join(' · ');

interface ScriptIn { title: string; campaign: string | null; format: string; postBy: string | null; body: string; images: { sha: string; caption: string }[] }
interface PersonIn { id: string; name: string; email: string; phone: string | null; payout: string | null; couponCode: string | null }
interface CouponIn { code: string; kind: 'pct' | 'flat'; value: number; min: number; scope: string; start: string; end: string }

const when = (iso: string): string => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const couponWords = (c: { kind: 'pct' | 'flat'; value: number; min: number }): string =>
  `${c.kind === 'pct' ? `${c.value}% off` : `${inr(c.value)} off`}${c.min > 0 ? ` on orders above ${inr(c.min)}` : ''}`;

function briefMail(storage: Storage, person: PersonIn, scripts: ScriptIn[], message: string, pay: Pay, coupon: CouponIn | null): { heading: string; paragraphs: string[] } {
  const first = firstName(person.name);
  const paragraphs: string[] = [message.replace(/\{name\}/g, first)];
  for (const s of scripts) {
    paragraphs.push(`${s.title}\n${[s.campaign, s.format, s.postBy === null ? null : `post by ${s.postBy}`].filter((x) => x !== null).join(' · ')}`);
    const words = s.body.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p !== '');
    paragraphs.push(...(words.length === 0 ? ['Script to follow.'] : words));
    if (s.images.length > 0) {
      paragraphs.push(`Reference pictures (each link opens for seven days):\n${s.images.map((m, i) =>
        `${m.caption.trim() === '' ? `Picture ${i + 1}` : m.caption.trim()}: ${storage.presignDownload(`cms/${m.sha}`, PICTURE_LINK_SECONDS).url}`).join('\n')}`);
    }
  }
  const lines = payLines(pay, person.couponCode);
  paragraphs.push(`Payout options\n${lines.join('\n')}`);
  paragraphs.push(`Payment terms: ${pay.terms}. Paid by: ${pay.methods.length > 0 ? pay.methods.join(', ') : 'UPI or bank transfer'}${person.payout === null ? '' : ` (you chose ${person.payout} when you registered)`}.${pay.postBy === null ? '' : ` Post by: ${pay.postBy}.`}`);
  if (coupon !== null && person.couponCode !== null) {
    paragraphs.push(`Your coupon: ${person.couponCode}\n${couponWords(coupon)} · ${coupon.scope}\nValid ${when(coupon.start)} to ${when(coupon.end)}`);
  }
  paragraphs.push('Reply to this mail to accept, or tell us what you would change.');
  return { heading: `Hi ${first}, we would love to work with you`, paragraphs };
}

/* ── the coupon form ── */

function couponOf(b: Body): Body | string {
  const code = typeof b['code'] === 'string' ? b['code'].trim().toUpperCase() : '';
  if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return 'Code needs 3 to 20 letters, numbers, - or _.';
  const name = optText(b['name'], 120);
  if (name === undefined) return 'A name is at most 120 letters.';
  const kind = oneOf(['pct', 'flat'] as const, b['kind']);
  if (kind === null) return 'Pick percentage or flat amount off.';
  const value = num(b['value'], 1, kind === 'pct' ? 100 : 10_000_000);
  if (value === null || !Number.isInteger(value)) return 'Check the discount value.';
  const min = num(b['min'] ?? 0, 0, 10_000_000), limit = num(b['limit'] ?? 0, 0, 10_000_000);
  if (min === null || !Number.isInteger(min)) return 'The minimum order is whole rupees, 0 for none.';
  if (limit === null || !Number.isInteger(limit)) return 'Total uses is a whole number, 0 for no limit.';
  const scope = oneOf(SCOPES, b['scope']);
  if (scope === null) return 'Pick what it applies to.';
  const comm = num(b['comm'] ?? 0, 0, 100);
  if (comm === null) return 'Commission is a percentage from 0 to 100.';
  const start = typeof b['start'] === 'string' ? Date.parse(b['start']) : Number.NaN;
  const end = typeof b['end'] === 'string' ? Date.parse(b['end']) : Number.NaN;
  if (Number.isNaN(start) || Number.isNaN(end)) return 'Give when it starts and ends.';
  if (end <= start) return 'The end time must be after the start.';
  const people = ids(b['people'] ?? [], 500);
  if (people === null) return 'Pick influencers from the list.';
  return { code, name, kind, value, min, limit, scope, comm: Math.round(comm * 10) / 10, personal: b['personal'] === true,
    start: new Date(start).toISOString(), end: new Date(end).toISOString(), people };
}

export function registerCmsInfluencers(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const idOr404 = (request: FastifyRequest, key: string): string | null => {
    const v = (request.params as Record<string, string>)[key];
    return typeof v === 'string' && UUID.test(v) ? v : null;
  };

  /* ── influencers ── */
  app.get('/v1/admin/cms/influencers', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_influencers() as v`)));

  const saveInfluencer = (withId: boolean) => orgRoute(async ({ tx, request, reply }) => {
    const id = withId ? idOr404(request, 'id') : null;
    if (withId && id === null) return reply.code(404).send({ error: 'There is no such influencer.' });
    const p = influencerOf(bodyOf(request));
    if (typeof p === 'string') return reply.code(400).send({ error: p });
    const saved = await cms(tx, request, reply, async (sp) =>
      (await sp<{ v: string }[]>`select app.cms_influencer_save(${id}::uuid, ${sp.json(JSON.parse(JSON.stringify(p)))}) as v`)[0]?.v);
    return isReply(saved) ? saved : reply.code(withId ? 200 : 201).send({ id: saved });
  });
  app.post('/v1/admin/cms/influencers', saveInfluencer(false));
  app.put('/v1/admin/cms/influencers/:id', saveInfluencer(true));

  app.post('/v1/admin/cms/influencers/:id/decide', orgRoute(async ({ tx, request, reply }) => {
    const id = idOr404(request, 'id');
    if (id === null) return reply.code(404).send({ error: 'There is no such influencer.' });
    const status = oneOf(['approved', 'declined'] as const, bodyOf(request)['status']);
    if (status === null) return reply.code(400).send({ error: 'Approve or decline.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_influencer_decide(${id}::uuid, ${status})`);
    return isReply(done) ? done : { status };
  }));

  /* ── scripts ── */
  app.get('/v1/admin/cms/influencers/scripts', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<(Body & { images: { sha: string; caption: string }[] })[]>(tx, request, reply, (sp) => sp`select app.cms_influencer_scripts() as v`);
    if (isReply(v)) return v;
    // Each picture with a link the page can show, for an hour.
    return { scripts: v.map((s) => ({ ...s, images: s.images.map((m) => ({ ...m, url: storage.presignDownload(`cms/${m.sha}`, 3600).url })) })) };
  }));

  const saveScript = (withId: boolean) => orgRoute(async ({ tx, request, reply }) => {
    const id = withId ? idOr404(request, 'id') : null;
    if (withId && id === null) return reply.code(404).send({ error: 'There is no such script.' });
    const p = scriptOf(bodyOf(request));
    if (typeof p === 'string') return reply.code(400).send({ error: p });
    const saved = await cms(tx, request, reply, async (sp) =>
      (await sp<{ v: string }[]>`select app.cms_influencer_script_save(${id}::uuid, ${sp.json(JSON.parse(JSON.stringify(p)))}) as v`)[0]?.v);
    return isReply(saved) ? saved : reply.code(withId ? 200 : 201).send({ id: saved });
  });
  app.post('/v1/admin/cms/influencers/scripts', saveScript(false));
  app.put('/v1/admin/cms/influencers/scripts/:id', saveScript(true));

  app.post('/v1/admin/cms/influencers/scripts/:id/copy', orgRoute(async ({ tx, request, reply }) => {
    const id = idOr404(request, 'id');
    if (id === null) return reply.code(404).send({ error: 'There is no such script.' });
    const copy = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`select app.cms_influencer_script_copy(${id}::uuid) as v`)[0]?.v);
    return isReply(copy) ? copy : reply.code(201).send({ id: copy });
  }));

  app.delete('/v1/admin/cms/influencers/scripts/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOr404(request, 'id');
    if (id === null) return reply.code(404).send({ error: 'There is no such script.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_influencer_script_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));

  /* ── briefs: his Send ── */
  interface Send { scripts: string[]; people: string[]; subject: string; message: string; pay: Pay; coupon: string | null; whatsapp: boolean; email: boolean }
  const sendOf = (b: Body): Send | string => {
    const scripts = ids(b['scripts'], 20);
    if (scripts === null || scripts.length === 0) return 'Pick at least one script.';
    const people = ids(b['people'], 500);
    if (people === null || people.length === 0) return 'Pick at least one influencer.';
    const subject = text(b['subject'], 300);
    if (subject === null) return 'Add a subject.';
    const message = typeof b['message'] === 'string' && b['message'].length <= 5000 ? b['message'] : '';
    const pay = payOf(b['pay']);
    if (typeof pay === 'string') return pay;
    const coupon = b['coupon'] === null || b['coupon'] === undefined || b['coupon'] === '' ? null : typeof b['coupon'] === 'string' && UUID.test(b['coupon']) ? b['coupon'] : undefined;
    if (coupon === undefined) return 'Pick a coupon from the list.';
    const email = b['email'] !== false, whatsapp = b['whatsapp'] === true;
    if (!email && !whatsapp) return 'Choose email, WhatsApp or both.';
    return { scripts, people, subject, message, pay, coupon, whatsapp, email };
  };
  interface Prepared { scripts: ScriptIn[]; people: PersonIn[]; coupon: CouponIn | null }

  app.post('/v1/admin/cms/influencers/briefs/preview', orgRoute(async ({ tx, request, reply }) => {
    const s = sendOf(bodyOf(request));
    if (typeof s === 'string') return reply.code(400).send({ error: s });
    const v = await cmsJson<Prepared>(tx, request, reply, (sp) =>
      sp`select app.cms_influencer_brief_prepare(${s.scripts}::uuid[], ${s.people.slice(0, 1)}::uuid[], ${s.coupon}::uuid, false) as v`);
    if (isReply(v)) return v;
    const person = v.people[0];
    if (person === undefined) throw new Error('impossible: brief_prepare answered no person for one id');
    const m = briefMail(storage, person, v.scripts, s.message, s.pay, v.coupon);
    return { to: person.name, subject: s.subject, text: [m.heading, '', ...m.paragraphs.flatMap((p) => [p, ''])].join('\n').trim() };
  }));

  app.post('/v1/admin/cms/influencers/briefs', orgRoute(async ({ tx, membership, request, reply }) => {
    const s = sendOf(bodyOf(request));
    if (typeof s === 'string') return reply.code(400).send({ error: s });
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: Prepared }[]>`select app.cms_influencer_brief_prepare(${s.scripts}::uuid[], ${s.people}::uuid[], ${s.coupon}::uuid, true) as v`;
      if (row === undefined) throw new Error('impossible: brief_prepare answered no row');
      const { scripts, people, coupon } = row.v;
      const first = people[0];
      if (first === undefined) throw new Error('impossible: brief_prepare answered no people');
      const mails = people.map((p) => ({ p, m: briefMail(storage, p, scripts, s.message, s.pay, coupon) }));
      const sample = mails[0]?.m;
      const sampleText = sample === undefined ? '' : [sample.heading, '', ...sample.paragraphs.flatMap((x) => [x, ''])].join('\n').trim();
      const [b] = await sp<{ v: string }[]>`select app.cms_influencer_brief_record(${s.subject}, ${s.message}, ${s.scripts}::uuid[], ${s.people}::uuid[],
        ${paySummary(s.pay)}, ${s.pay.terms}, ${s.coupon}::uuid, ${s.whatsapp}, ${sampleText}) as v`;
      if (b === undefined) throw new Error('impossible: brief_record answered no row');
      const channels: Channel[] = [...(s.email ? ['Email' as const] : []), ...(s.whatsapp ? ['WhatsApp' as const] : [])];
      let queued = 0, failed = 0;
      for (const { p, m } of mails) {
        // The mail is already written for them ({name} is their first name); Messaging lists them by their full name.
        const to: Recipient = { id: null, name: p.name, email: p.email, phone: p.phone };
        const sent = await sendCmsMessage(sp, membership, { channels, template: `Creator brief: ${s.subject}`.slice(0, 80), to: [to], subject: s.subject,
          body: [m.heading, ...m.paragraphs].join('\n\n') });
        queued += sent.queued; failed += sent.failed;
      }
      return { brief: b.v, sent: { queued, failed } };
    });
    return done;
  }));

  /* ── coupons ── */
  app.get('/v1/admin/cms/coupons', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_coupons() as v`);
    return isReply(v) ? v : { coupons: v };
  }));

  const saveCoupon = (withId: boolean) => orgRoute(async ({ tx, request, reply }) => {
    const id = withId ? idOr404(request, 'id') : null;
    if (withId && id === null) return reply.code(404).send({ error: 'There is no such coupon.' });
    const p = couponOf(bodyOf(request));
    if (typeof p === 'string') return reply.code(400).send({ error: p });
    const saved = await cms(tx, request, reply, async (sp) =>
      (await sp<{ v: string }[]>`select app.cms_coupon_save(${id}::uuid, ${sp.json(JSON.parse(JSON.stringify(p)))}) as v`)[0]?.v);
    return isReply(saved) ? saved : reply.code(withId ? 200 : 201).send({ id: saved });
  });
  app.post('/v1/admin/cms/coupons', saveCoupon(false));
  app.put('/v1/admin/cms/coupons/:id', saveCoupon(true));

  for (const verb of ['pause', 'resume'] as const) {
    app.post(`/v1/admin/cms/coupons/:id/${verb}`, orgRoute(async ({ tx, request, reply }) => {
      const id = idOr404(request, 'id');
      if (id === null) return reply.code(404).send({ error: 'There is no such coupon.' });
      const done = await cms(tx, request, reply, (sp) => sp`select app.cms_coupon_act(${id}::uuid, ${verb})`);
      return isReply(done) ? done : { paused: verb === 'pause' };
    }));
  }
  app.delete('/v1/admin/cms/coupons/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOr404(request, 'id');
    if (id === null) return reply.code(404).send({ error: 'There is no such coupon.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_coupon_act(${id}::uuid, 'delete')`);
    return isReply(done) ? done : { deleted: true };
  }));

  app.post('/v1/admin/cms/coupons/:id/email', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = idOr404(request, 'id');
    if (id === null) return reply.code(404).send({ error: 'There is no such coupon.' });
    const b = bodyOf(request);
    const subject = text(b['subject'], 300);
    if (subject === null) return reply.code(400).send({ error: 'Add a subject.' });
    const message = typeof b['message'] === 'string' && b['message'].length <= 5000 ? b['message'] : '';
    const email = b['email'] !== false, whatsapp = b['whatsapp'] === true;
    if (!email && !whatsapp) return reply.code(400).send({ error: 'Choose email, WhatsApp or both.' });
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: CouponIn & { people: { id: string; name: string; email: string; phone: string | null; code: string }[] } }[]>`select app.cms_coupon_send_inputs(${id}::uuid) as v`;
      if (row === undefined) throw new Error('impossible: coupon_send_inputs answered no row');
      const c = row.v;
      const channels: Channel[] = [...(email ? ['Email' as const] : []), ...(whatsapp ? ['WhatsApp' as const] : [])];
      let queued = 0, failed = 0;
      for (const p of c.people) {
        const first = firstName(p.name);
        const sent = await sendCmsMessage(sp, membership, {
          channels, template: `Coupon: ${c.code}`, subject,
          to: [{ id: null, name: p.name, email: p.email, phone: p.phone }],
          body: [message.replace(/\{name\}/g, first), `Your coupon: ${p.code}`, `${couponWords(c)} · ${c.scope}`, `Valid ${when(c.start)} to ${when(c.end)}`].filter((x) => x.trim() !== '').join('\n\n'),
        });
        queued += sent.queued; failed += sent.failed;
      }
      return { sent: { queued, failed, people: c.people.length } };
    });
    return done;
  }));

  /* ── conversions and commission ── */
  app.get('/v1/admin/cms/coupons/conversions', orgRoute(async ({ tx, request, reply }) =>
    cmsJson(tx, request, reply, (sp) => sp`select app.cms_coupon_conversions_read() as v`)));

  app.post('/v1/admin/cms/coupons/payouts/:influencerId', orgRoute(async ({ tx, request, reply }) => {
    const id = idOr404(request, 'influencerId');
    if (id === null) return reply.code(404).send({ error: 'There is no such influencer.' });
    const paid = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`select app.cms_commission_pay(${id}::uuid) as v`)[0]?.v);
    return isReply(paid) ? paid : { paid: Number(paid) / 100 };
  }));
}
