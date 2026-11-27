/**
 * THE COMMUNITY, AS THE TEACHER DREW IT (27 November 2026) — on 0143.
 *
 * Every studio browses the freelancers who published a portfolio, saves them,
 * and sends a hire request or a message. A freelancer's own account keeps its
 * portfolio — and only that account: a studio cannot write one for somebody.
 *
 *   GET    /v1/community                              published portfolios, what you saved, who you are here
 *   PUT    /v1/community/saves/:publicId              save one (DELETE: unsave)
 *   POST   /v1/community/portfolios/:publicId/requests {kind: hire|message, production?, scene?, neededFrom?, deadline?, budget?, scope?, message?}
 *   POST   /v1/community/portfolios/:publicId/reviews  {stars, body?}   only after the freelancer accepted your hire request
 *   GET    /v1/community/requests                     received and sent
 *   POST   /v1/community/requests/:id/status          {status: accepted|declined}   the freelancer answers
 *
 *   GET    /v1/community/mine                         a freelancer's own portfolio, its works, whether it is published
 *   PUT    /v1/community/mine                         the whole portfolio (made the first time)
 *   POST   /v1/community/mine/works                   {fileId, title, tag?}
 *   PATCH  /v1/community/mine/works/:id               {title?, tag?}      DELETE removes it
 *   PUT    /v1/community/mine/works-order             {ids}
 *   PUT    /v1/community/mine/portrait                {fileId | null}
 *   POST   /v1/community/mine/publish                 publish, or refresh what is published (DELETE: withdraw)
 *
 * Nothing shown is a number nobody recorded: a rating is the average of stored
 * reviews and says how many; years, rates and a skill's level are the
 * freelancer's own words; "verified" is a verified email address. A published
 * portfolio is refreshed whenever its freelancer changes it. Pictures are
 * served by short-lived download links made from the published row's storage
 * key, which the client never names.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const CATEGORIES = ['illustration', 'tailoring', 'embroidery', 'textile', 'styling', 'accessories'] as const;
export const BUDGETS = ['Under ₹10,000', '₹10,000 to 50,000', '₹50,000 to 2 lakh', 'Above 2 lakh', 'Open to quote'] as const;
export const SCOPES = ['Single piece', 'One character', 'Full cast', 'Consultation only'] as const;
const MAX_WORKS = 12;
/** A studio's requests in a day, counted from the rows themselves. */
const REQUESTS_A_DAY = 50;
const LINK_SECONDS = 900;
const FREELANCERS_ONLY = 'Portfolios are kept by freelancers’ own accounts. Studios browse, save and hire here.';
const READ_ONLY = 'Only the studio’s team changes this.';

const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const words = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null);

/** A YouTube video's id from a link in any of its usual shapes, or the id itself. */
export function youtubeId(v: unknown): string | null | undefined {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null;
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/.exec(s);
  return m?.[1] ?? undefined;
}

interface Portfolio {
  name: string; role: string; category: string; city: string | null; caption: string | null; bio: string | null; years: number | null;
  rate_text: string | null; rate_per: string | null; instagram: string | null; tags: string[]; tools: string[];
  skills: { name: string; level: number }[]; jobs: { title: string; detail: string; note: string }[];
  education: { title: string; detail: string }[]; awards: { title: string; detail: string }[];
  testimonials: { name: string; role: string; quote: string }[]; services: { label: string; value: string }[];
  available: boolean; reply_time: string | null; next_free: string | null; languages: string | null;
  phone: string | null; email: string | null; show_contact: boolean; showreel_id: string | null; behind_id: string | null;
}

const objects = (v: unknown, max: number): Record<string, unknown>[] => (Array.isArray(v) ? v : [])
  .filter((x): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)).slice(0, max);
const tagList = (v: unknown, max: number): string[] => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])
  .filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, 40)).filter((x) => x !== ''))].slice(0, max);

/** The whole portfolio from a request, every field checked; every problem said at once. */
export function readPortfolio(b: Record<string, unknown>): { ok: true; value: Portfolio } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const name = words(b['name'], 120);
  if (name === null) errors.push('Add your name.');
  const role = words(b['role'], 80);
  if (role === null) errors.push('Say what you do, for example Costume Illustrator.');
  const category = typeof b['category'] === 'string' && (CATEGORIES as readonly string[]).includes(b['category']) ? b['category'] : null;
  if (category === null) errors.push('Choose your craft.');
  let years: number | null = null;
  if (b['years'] !== null && b['years'] !== undefined && b['years'] !== '') {
    const n = Number(b['years']);
    if (!Number.isInteger(n) || n < 0 || n > 70) errors.push('Years of experience is a whole number from 0 to 70.');
    else years = n;
  }
  let instagram = words(b['instagram'], 31);
  if (instagram !== null) {
    instagram = instagram.replace(/^@/, '');
    if (!/^[A-Za-z0-9._]{1,30}$/.test(instagram)) errors.push('An Instagram handle is letters, numbers, dots and underscores.');
  }
  const email = words(b['email'], 200);
  if (email !== null && !EMAIL.test(email)) errors.push('That email does not look right.');
  const nextFree = b['nextFree'] === null || b['nextFree'] === undefined || b['nextFree'] === '' ? null
    : typeof b['nextFree'] === 'string' && DAY.test(b['nextFree']) ? b['nextFree'] : undefined;
  if (nextFree === undefined) errors.push('Next free date is a date.');
  const showreel = youtubeId(b['showreel']);
  const behind = youtubeId(b['behind']);
  if (showreel === undefined || behind === undefined) errors.push('Paste a YouTube link for a video.');
  const skills = objects(b['skills'], 8).flatMap((s) => {
    const n = words(s['name'], 40);
    const level = Math.round(Number(s['level']));
    return n === null ? [] : [{ name: n, level: Number.isFinite(level) ? Math.min(100, Math.max(1, level)) : 50 }];
  });
  const pair = (rows: Record<string, unknown>[]) => rows.flatMap((r) => {
    const title = words(r['title'], 120);
    return title === null ? [] : [{ title, detail: words(r['detail'], 120) ?? '' }];
  });
  const jobs = objects(b['jobs'], 8).flatMap((r) => {
    const title = words(r['title'], 120);
    return title === null ? [] : [{ title, detail: words(r['detail'], 120) ?? '', note: words(r['note'], 300) ?? '' }];
  });
  const testimonials = objects(b['testimonials'], 4).flatMap((r) => {
    const n = words(r['name'], 80);
    return n === null ? [] : [{ name: n, role: words(r['role'], 80) ?? '', quote: words(r['quote'], 400) ?? '' }];
  });
  const services = objects(b['services'], 8).flatMap((r) => {
    const label = words(r['label'], 60);
    return label === null ? [] : [{ label, value: words(r['value'], 60) ?? '' }];
  });
  if (errors.length > 0 || name === null || role === null || category === null || nextFree === undefined || showreel === undefined || behind === undefined) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      name, role, category, city: words(b['city'], 80), caption: words(b['caption'], 160), bio: words(b['bio'], 1200), years,
      rate_text: words(b['rateText'], 40), rate_per: words(b['ratePer'], 40), instagram, tags: tagList(b['tags'], 8), tools: tagList(b['tools'], 8),
      skills, jobs, education: pair(objects(b['education'], 6)), awards: pair(objects(b['awards'], 6)), testimonials, services,
      available: b['available'] !== false, reply_time: words(b['replyTime'], 40), next_free: nextFree, languages: words(b['languages'], 120),
      phone: words(b['phone'], 40), email, show_contact: b['showContact'] === true, showreel_id: showreel, behind_id: behind,
    },
  };
}

/** A refusal from a 0143 function, as an answer: its own sentence, with the status its code means. */
async function viaFunction<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    // In a savepoint: a refusal must not abort the request's transaction, or its commit fails as a 500.
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string; constraint_name?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '22023' ? 409 : e.code === '23514' ? 400 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.code === '23514' ? `That was refused: ${e.constraint_name ?? 'a value is not allowed'}.` : e.message ?? 'refused' });
  }
}

async function personaOf(tx: OrgTx, userId: string): Promise<string | null> {
  const [u] = await tx<{ persona: string | null }[]>`select persona from users where id = ${userId}::uuid`;
  return u?.persona ?? null;
}

async function me(tx: OrgTx, userId: string): Promise<{ name: string; email: string | null }> {
  const [u] = await tx<{ name: string; email: string }[]>`select coalesce(display_name, email) as name, email from users where id = ${userId}::uuid`;
  return { name: (u?.name ?? 'A designer').slice(0, 200), email: u?.email ?? null };
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v));
const dayOf = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
};

/** The portfolio's words as the screen reads them, from either the private row or its published copy. */
function body(r: Record<string, unknown>) {
  return {
    name: r['name'], role: r['role'], category: r['category'], city: r['city'] ?? null, caption: r['caption'] ?? null, bio: r['bio'] ?? null,
    years: r['years'] ?? null, rateText: r['rate_text'] ?? null, ratePer: r['rate_per'] ?? null, instagram: r['instagram'] ?? null,
    tags: r['tags'] ?? [], tools: r['tools'] ?? [], skills: r['skills'] ?? [], jobs: r['jobs'] ?? [], education: r['education'] ?? [],
    awards: r['awards'] ?? [], testimonials: r['testimonials'] ?? [], services: r['services'] ?? [], available: r['available'] === true,
    replyTime: r['reply_time'] ?? null, nextFree: dayOf(r['next_free']), languages: r['languages'] ?? null,
    showreelId: r['showreel_id'] ?? null, behindId: r['behind_id'] ?? null, isSample: r['is_sample'] === true,
  };
}

export function registerCommunity(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const link = (key: string | null | undefined): string | null => (key === null || key === undefined ? null : storage.presignDownload(key, LINK_SECONDS).url);

  /** Refresh the published copy after a change, when there is one. */
  const refresh = async (tx: OrgTx, portfolioId: string): Promise<void> => {
    const [pub] = await tx<{ id: string }[]>`select id from public_portfolios where portfolio_id = ${portfolioId}::uuid`;
    if (pub !== undefined) await tx`select app.publish_portfolio(${portfolioId}::uuid)`;
  };
  const mine = async (tx: OrgTx, userId: string): Promise<{ id: string } | undefined> =>
    (await tx<{ id: string }[]>`select id from freelancer_portfolios where user_id = ${userId}::uuid`)[0];

  app.get('/v1/community', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from public_portfolios order by is_sample, updated_at desc, id`;
    const works = await tx<{ id: string; public_portfolio_id: string; storage_key: string; title: string; tag: string | null }[]>`
      select id, public_portfolio_id, storage_key, title, tag from public_portfolio_works order by public_portfolio_id, position, id`;
    const reviews = await tx<{ public_portfolio_id: string; reviewer_name: string; stars: number; body: string | null; created_at: Date; reviewer_user_id: string }[]>`
      select public_portfolio_id, reviewer_name, stars, body, created_at, reviewer_user_id from portfolio_reviews order by created_at desc, id`;
    const saved = await tx<{ public_portfolio_id: string }[]>`select public_portfolio_id from portfolio_saves where user_id = ${membership.userId}::uuid`;
    const hired = await tx<{ public_portfolio_id: string }[]>`
      select distinct public_portfolio_id from portfolio_requests
      where requester_org_id = ${membership.orgId}::uuid and kind = 'hire' and status = 'accepted' and public_portfolio_id is not null`;
    const own = await mine(tx, membership.userId);
    const persona = await personaOf(tx, membership.userId);
    const hiredSet = new Set(hired.map((h) => h.public_portfolio_id));
    return {
      me: { persona, freelancer: persona === 'freelancer', portfolioId: own?.id ?? null, publishedId: rows.find((r) => r['portfolio_id'] === own?.id)?.['id'] ?? null },
      saved: saved.map((s) => s.public_portfolio_id),
      portfolios: rows.map((r) => {
        const theirs = reviews.filter((v) => v.public_portfolio_id === r['id']);
        return {
          id: r['id'], ...body(r), mine: r['poster_org_id'] === membership.orgId, emailVerified: r['email_verified'] === true,
          contact: r['contact_phone'] === null && r['contact_email'] === null ? null : { phone: r['contact_phone'] ?? null, email: r['contact_email'] ?? null },
          portraitUrl: link(r['portrait_key'] as string | null),
          works: works.filter((w) => w.public_portfolio_id === r['id']).map((w) => ({ id: w.id, title: w.title, tag: w.tag, url: link(w.storage_key) })),
          rating: theirs.length === 0 ? null : { average: Math.round((theirs.reduce((a, v) => a + v.stars, 0) / theirs.length) * 10) / 10, count: theirs.length },
          reviews: theirs.map((v) => ({ name: v.reviewer_name, stars: v.stars, body: v.body, at: iso(v.created_at), yours: v.reviewer_user_id === membership.userId })),
          canReview: hiredSet.has(r['id'] as string), publishedAt: iso(r['published_at']),
        };
      }),
    };
  }));

  app.put('/v1/community/saves/:publicId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const [p] = UUID.test(publicId) ? await tx<{ id: string }[]>`select id from public_portfolios where id = ${publicId}::uuid` : [];
    if (p === undefined) return reply.code(404).send({ error: 'That portfolio is not published.' });
    await tx`insert into portfolio_saves (org_id, user_id, public_portfolio_id) values (${membership.orgId}, ${membership.userId}, ${publicId}::uuid)
             on conflict (user_id, public_portfolio_id) do nothing`;
    return reply.code(204).send(undefined);
  }));

  app.delete('/v1/community/saves/:publicId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    if (UUID.test(publicId)) await tx`delete from portfolio_saves where user_id = ${membership.userId}::uuid and public_portfolio_id = ${publicId}::uuid`;
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/community/portfolios/:publicId/requests', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That portfolio is not published.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const kind = b['kind'] === 'hire' ? 'hire' : b['kind'] === 'message' ? 'message' : null;
    if (kind === null) return reply.code(400).send({ error: 'A request is a hire or a message.' });
    const message = words(b['message'], 2000);
    const production = words(b['production'], 120);
    if (kind === 'hire' && production === null) return reply.code(400).send({ error: 'Please add the production name.' });
    if (kind === 'message' && message === null) return reply.code(400).send({ error: 'Write a short message first.' });
    const date = (v: unknown): string | null => (typeof v === 'string' && DAY.test(v) ? v : null);
    const neededFrom = kind === 'hire' ? date(b['neededFrom']) : null;
    const deadline = kind === 'hire' ? date(b['deadline']) : null;
    if (neededFrom !== null && deadline !== null && deadline < neededFrom) return reply.code(400).send({ error: 'The deadline comes after the start.' });
    const budget = kind === 'hire' && typeof b['budget'] === 'string' && (BUDGETS as readonly string[]).includes(b['budget']) ? b['budget'] : null;
    const scope = kind === 'hire' && typeof b['scope'] === 'string' && (SCOPES as readonly string[]).includes(b['scope']) ? b['scope'] : null;
    const [w] = await tx<{ n: number }[]>`select count(*)::int as n from portfolio_requests
      where requester_org_id = ${membership.orgId}::uuid and created_at > now() - interval '1 day'`;
    if ((w?.n ?? 0) >= REQUESTS_A_DAY) return reply.code(429).send({ error: `That is the limit of ${REQUESTS_A_DAY} requests a day for your studio. Try again tomorrow.` });
    const who = await me(tx, membership.userId);
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`
      select app.request_portfolio(${publicId}::uuid, ${kind}, ${who.name}, ${who.email}, ${kind === 'hire' ? production : null},
        ${kind === 'hire' ? words(b['scene'], 120) : null}, ${neededFrom}::date, ${deadline}::date, ${budget}, ${scope}, ${message}) as id`)[0]?.id ?? '');
    if (typeof done !== 'string') return done;
    const [r] = await tx<{ mail_id: string | null }[]>`select mail_id from portfolio_requests where id = ${done}::uuid`;
    // Said, not assumed: a sample portfolio, or an account with no address, is mailed nothing.
    return reply.code(201).send({ id: done, mailed: r?.mail_id !== null && r?.mail_id !== undefined });
  }));

  app.post('/v1/community/portfolios/:publicId/reviews', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That portfolio is not published.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const stars = Number(b['stars']);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return reply.code(400).send({ error: 'Give one to five stars.' });
    const who = await me(tx, membership.userId);
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`
      select app.review_portfolio(${publicId}::uuid, ${stars}::int, ${words(b['body'], 1000)}, ${who.name}) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? reply.code(201).send({ id: done }) : done;
  }));

  app.get('/v1/community/requests', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from portfolio_requests order by created_at desc, id`;
    const shape = (r: Record<string, unknown>) => ({
      id: r['id'], portfolioId: r['public_portfolio_id'] ?? null, kind: r['kind'], from: r['requester_name'], to: r['freelancer_name'],
      production: r['production'] ?? null, scene: r['scene'] ?? null, neededFrom: dayOf(r['needed_from']), deadline: dayOf(r['deadline']),
      budget: r['budget'] ?? null, scope: r['scope'] ?? null, message: r['message'] ?? null, status: r['status'], at: iso(r['created_at']),
      mailed: r['mail_id'] !== null,
    });
    return {
      received: rows.filter((r) => r['poster_org_id'] === membership.orgId).map(shape),
      sent: rows.filter((r) => r['requester_org_id'] === membership.orgId).map(shape),
    };
  }));

  app.post('/v1/community/requests/:id/status', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const status = (request.body as { status?: unknown } | null)?.status;
    if (status !== 'accepted' && status !== 'declined') return reply.code(400).send({ error: 'Accept or decline.' });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'request not found' });
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.set_portfolio_request_status(${id}::uuid, ${status})`; return 'ok'; });
    return done === 'ok' ? reply.code(204).send(undefined) : done;
  }));

  /* ── a freelancer's own ── */

  app.get('/v1/community/mine', orgRoute(async ({ tx, membership }) => {
    const persona = await personaOf(tx, membership.userId);
    const [r] = await tx<Record<string, unknown>[]>`
      select f.*, o.storage_key as portrait_key from freelancer_portfolios f left join org_files o on o.id = f.portrait_file_id
      where f.user_id = ${membership.userId}::uuid`;
    if (r === undefined) return { freelancer: persona === 'freelancer', portfolio: null, works: [], published: null };
    const works = await tx<{ id: string; file_id: string; title: string; tag: string | null; storage_key: string }[]>`
      select w.id, w.file_id, w.title, w.tag, o.storage_key from portfolio_works w join org_files o on o.id = w.file_id
      where w.portfolio_id = ${r['id'] as string}::uuid order by w.position, w.created_at, w.id`;
    const [pub] = await tx<{ id: string; updated_at: Date }[]>`select id, updated_at from public_portfolios where portfolio_id = ${r['id'] as string}::uuid`;
    return {
      freelancer: persona === 'freelancer',
      portfolio: { id: r['id'], ...body(r), phone: r['phone'] ?? null, email: r['email'] ?? null, showContact: r['show_contact'] === true,
        portraitFileId: r['portrait_file_id'] ?? null, portraitUrl: link(r['portrait_key'] as string | null), updatedAt: iso(r['updated_at']) },
      works: works.map((w) => ({ id: w.id, fileId: w.file_id, title: w.title, tag: w.tag, url: link(w.storage_key) })),
      published: pub === undefined ? null : { id: pub.id, at: iso(pub.updated_at) },
    };
  }));

  app.put('/v1/community/mine', orgRoute(async ({ tx, membership, request, reply }) => {
    if ((await personaOf(tx, membership.userId)) !== 'freelancer') return reply.code(403).send({ error: FREELANCERS_ONLY });
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const read = readPortfolio((request.body ?? {}) as Record<string, unknown>);
    if (!read.ok) return reply.code(400).send({ error: 'invalid portfolio', detail: read.errors });
    const v = read.value;
    const columns: [string, unknown][] = Object.entries(v).map(([k, x]) => [k, ['skills', 'jobs', 'education', 'awards', 'testimonials', 'services'].includes(k) ? tx.json(x as never) : x]);
    const names = columns.map(([c]) => c);
    const values = columns.map(([, x]) => x);
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into freelancer_portfolios (org_id, user_id, updated_by, ${names.join(', ')})
       values ($1, $2, $2, ${names.map((_, i) => `$${i + 3}`).join(', ')})
       on conflict (user_id) do update set ${names.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_by = excluded.updated_by, updated_at = now()
       returning id`,
      [membership.orgId, membership.userId, ...values] as never[],
    );
    if (row === undefined) throw new Error('portfolio upsert returned no row');
    await refresh(tx, row.id);
    return { id: row.id };
  }));

  const ownPortfolio = async (tx: OrgTx, membership: Membership, reply: DeferredReply): Promise<string | DeferredReply> => {
    if ((await personaOf(tx, membership.userId)) !== 'freelancer') return reply.code(403).send({ error: FREELANCERS_ONLY });
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const own = await mine(tx, membership.userId);
    if (own === undefined) return reply.code(409).send({ error: 'Save your portfolio’s details first.' });
    return own.id;
  };

  app.post('/v1/community/mine/works', orgRoute(async ({ tx, membership, request, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const b = (request.body ?? {}) as Record<string, unknown>;
    const fileId = typeof b['fileId'] === 'string' && UUID.test(b['fileId']) ? b['fileId'] : null;
    const title = words(b['title'], 120);
    if (title === null) return reply.code(400).send({ error: 'Give the work a title.' });
    const [f] = fileId === null ? [] : await tx<{ content_type: string }[]>`select content_type from org_files where id = ${fileId}::uuid`;
    if (f === undefined) return reply.code(404).send({ error: 'file not found' });
    if (!f.content_type.startsWith('image/')) return reply.code(400).send({ error: 'A work is a picture.' });
    const [n] = await tx<{ n: number; next: number }[]>`select count(*)::int as n, coalesce(max(position) + 1, 0)::int as next from portfolio_works where portfolio_id = ${pid}::uuid`;
    if ((n?.n ?? 0) >= MAX_WORKS) return reply.code(409).send({ error: `A portfolio shows up to ${MAX_WORKS} works. Remove one first.` });
    const [w] = await tx<{ id: string }[]>`insert into portfolio_works (org_id, portfolio_id, file_id, title, tag, position, created_by)
      values (${membership.orgId}, ${pid}::uuid, ${fileId}::uuid, ${title}, ${words(b['tag'], 40)}, ${Math.min(99, n?.next ?? 0)}, ${membership.userId}) returning id`;
    await refresh(tx, pid);
    return reply.code(201).send({ id: w?.id });
  }));

  app.patch('/v1/community/mine/works/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const { id } = request.params as { id: string };
    const b = (request.body ?? {}) as Record<string, unknown>;
    const title = b['title'] === undefined ? undefined : words(b['title'], 120);
    if (title === null) return reply.code(400).send({ error: 'Give the work a title.' });
    const tag = b['tag'] === undefined ? undefined : words(b['tag'], 40);
    const [w] = UUID.test(id) ? await tx<{ id: string }[]>`update portfolio_works set
        title = coalesce(${title ?? null}, title), tag = case when ${tag !== undefined} then ${tag ?? null} else tag end
      where id = ${id}::uuid and portfolio_id = ${pid}::uuid returning id` : [];
    if (w === undefined) return reply.code(404).send({ error: 'work not found' });
    await refresh(tx, pid);
    return reply.code(204).send(undefined);
  }));

  app.delete('/v1/community/mine/works/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const { id } = request.params as { id: string };
    const [w] = UUID.test(id) ? await tx<{ id: string }[]>`delete from portfolio_works where id = ${id}::uuid and portfolio_id = ${pid}::uuid returning id` : [];
    if (w === undefined) return reply.code(404).send({ error: 'work not found' });
    await refresh(tx, pid);
    return reply.code(204).send(undefined);
  }));

  app.put('/v1/community/mine/works-order', orgRoute(async ({ tx, membership, request, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const ids = (request.body as { ids?: unknown } | null)?.ids;
    const have = await tx<{ id: string }[]>`select id from portfolio_works where portfolio_id = ${pid}::uuid`;
    const given = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
    // The whole set, by identity: an order that leaves a work out, or names one twice, is refused rather than guessed at.
    if (given.length !== have.length || new Set(given).size !== given.length || !have.every((h) => given.includes(h.id))) {
      return reply.code(400).send({ error: 'Send every work once, in the new order.' });
    }
    for (const [i, id] of given.entries()) await tx`update portfolio_works set position = ${i} where id = ${id}::uuid and portfolio_id = ${pid}::uuid`;
    await refresh(tx, pid);
    return reply.code(204).send(undefined);
  }));

  app.put('/v1/community/mine/portrait', orgRoute(async ({ tx, membership, request, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const fileId = (request.body as { fileId?: unknown } | null)?.fileId;
    if (fileId !== null && !(typeof fileId === 'string' && UUID.test(fileId))) return reply.code(400).send({ error: 'Choose a picture.' });
    if (typeof fileId === 'string') {
      const [f] = await tx<{ content_type: string }[]>`select content_type from org_files where id = ${fileId}::uuid`;
      if (f === undefined) return reply.code(404).send({ error: 'file not found' });
      if (!f.content_type.startsWith('image/')) return reply.code(400).send({ error: 'A portrait is a picture.' });
    }
    await tx`update freelancer_portfolios set portrait_file_id = ${fileId ?? null}, updated_at = now() where id = ${pid}::uuid`;
    await refresh(tx, pid);
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/community/mine/publish', orgRoute(async ({ tx, membership, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.publish_portfolio(${pid}::uuid) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? { id: done } : done;
  }));

  app.delete('/v1/community/mine/publish', orgRoute(async ({ tx, membership, reply }) => {
    const pid = await ownPortfolio(tx, membership, reply);
    if (typeof pid !== 'string') return pid;
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.unpublish_portfolio(${pid}::uuid)`; return 'ok'; });
    return done === 'ok' ? reply.code(204).send(undefined) : done;
  }));
}
