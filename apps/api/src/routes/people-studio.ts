/**
 * SIR'S 7 DECEMBER PEOPLE PAGES — what the Discussion room's Community
 * header, the Global forum, Tailor Requests' directory and Freelance gigs
 * read and write that no route did before (0177).
 *
 *   GET    /v1/people/active                     how many of this studio used it in the last 5 minutes, and who; the directory's size
 *
 *   GET    /v1/forum?country=IN                  every country's discussion count and who is online there; that country's posts
 *   POST   /v1/forum/posts                       {country, title, body?}           start a discussion (20 a day per person)
 *   POST   /v1/forum/posts/:id/replies           {body}                            (100 a day per person)
 *   PUT    /v1/forum/posts/:id/like              (DELETE: unlike)
 *
 *   GET    /v1/tailor-directory                  the studio's tailoring workshops: city, speciality, online, rating, orders
 *   GET    /v1/tailor-directory/catalogues       every workshop's catalogue pieces
 *   GET    /v1/tailor-directory/activity         what was sent to workshops; purchase orders and shipments to them
 *
 *   GET    /v1/gigs                              crew requirements on the board, yours, your applications, your saves, and the people offering services
 *   POST   /v1/gigs                              {title, role, crew?, engagement?, pay?, duration?, start?, city?, note?, skills?, whatsapp?, pictureFileIds?}
 *   PUT    /v1/gigs/:publicId/save               (DELETE: unsave)
 *
 * Nothing here is a number nobody recorded. "Active now" and "online" are a
 * session the API saw in the last five minutes; a rating is the average of
 * the studio's own reviews and says how many; "orders" counts purchase orders
 * placed with that workshop; an applicant count is applications received. A
 * WhatsApp link is built only from a number its owner wrote with + or 00.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { LEAD_CATEGORIES, LIMITS } from './public-boards.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Minutes since a session was last seen for its person to count as active now. */
export const ACTIVE_MINUTES = 5;
const LINK_SECONDS = 900;

/** His eleven Global forum countries, in his order. */
export const FORUM_COUNTRIES = [
  { code: 'IN', name: 'India', city: 'Mumbai', industry: 'Bollywood' },
  { code: 'US', name: 'United States', city: 'Los Angeles', industry: 'Hollywood' },
  { code: 'GB', name: 'United Kingdom', city: 'London', industry: 'British TV' },
  { code: 'FR', name: 'France', city: 'Paris', industry: 'French cinema' },
  { code: 'IT', name: 'Italy', city: 'Rome', industry: 'Cinecittà' },
  { code: 'JP', name: 'Japan', city: 'Tokyo', industry: 'Japanese drama' },
  { code: 'AE', name: 'UAE', city: 'Dubai', industry: 'Gulf productions' },
  { code: 'DE', name: 'Germany', city: 'Berlin', industry: 'German TV' },
  { code: 'ES', name: 'Spain', city: 'Madrid', industry: 'Spanish series' },
  { code: 'NG', name: 'Nigeria', city: 'Lagos', industry: 'Nollywood' },
  { code: 'KR', name: 'South Korea', city: 'Seoul', industry: 'K-drama' },
] as const;

/** His twelve crew roles (Freelance gigs). */
export const GIG_ROLES = [
  'Costume designer', 'Assistant designer', 'Wardrobe supervisor', 'Tailor', 'Cutter and pattern maker', 'Embroidery artist',
  'Stylist', 'Dresser', 'Costume illustrator', 'Dyer and fabric artist', 'Milliner and accessories', 'Background wardrobe',
] as const;
export const GIG_ENGAGEMENTS = ['Per day', 'Per project', 'Contract'] as const;

/** A crew role's lead category (0126's nine), so a requirement also reads right on the Leads board. */
export function categoryOfRole(role: string): (typeof LEAD_CATEGORIES)[number] {
  if (role === 'Tailor') return 'Tailors';
  if (role === 'Cutter and pattern maker') return 'Pattern makers';
  if (role === 'Stylist') return 'Stylists';
  if (role === 'Costume illustrator') return 'Illustrators';
  return 'Other';
}

/**
 * A WhatsApp number as stored: written with + or 00, then digits only. Spaces,
 * dashes, dots and brackets are dropped; anything else, or a number without
 * its country, is refused — a link is never built from a guess.
 */
export function whatsappOf(raw: unknown): { ok: true; value: string | null } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false };
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  const compact = t.replace(/[\s().-]/g, '');
  return /^(\+|00)[1-9][0-9]{6,14}$/.test(compact) ? { ok: true, value: compact } : { ok: false };
}

/** A stored phone that WhatsApp can open, or null: the same rule, read from a number somebody chose to show. */
export function whatsappFromShown(phone: string | null | undefined): string | null {
  const w = whatsappOf(phone ?? null);
  return w.ok ? w.value : null;
}

const words = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null);
const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v));
const dayOf = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
};

/** A refusal from a definer function, as an answer with its own sentence. */
async function viaFunction<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string; constraint_name?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '22023' ? 429 : e.code === '23514' ? 400 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.code === '23514' ? `That was refused: ${e.constraint_name ?? 'a value is not allowed'}.` : e.message ?? 'refused' });
  }
}

async function activeIds(tx: OrgTx): Promise<string[]> {
  return (await tx<{ id: string }[]>`select app.active_people(${ACTIVE_MINUTES}::int) as id`).map((r) => r.id);
}

const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';

export function registerPeopleStudio(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const link = (key: string | null | undefined): string | null => (key === null || key === undefined ? null : storage.presignDownload(key, LINK_SECONDS).url);

  /* ── presence ── */
  app.get('/v1/people/active', orgRoute(async ({ tx, membership }) => {
    // 0199: a person who set Busy or Away is shown so, never as Active now, signed in or not.
    const set = await tx<{ user_id: string; presence: 'busy' | 'away' }[]>`select user_id, presence from app.people_presence()`;
    const marked = new Set(set.map((r) => r.user_id));
    const ids = (await activeIds(tx)).filter((id) => !marked.has(id));
    const mine = set.find((r) => r.user_id === membership.userId)?.presence ?? 'available';
    // The Designer directory's size: published portfolios, a sample not counted as a designer.
    const [d] = await tx<{ n: number }[]>`select count(*)::int as n from public_portfolios where not is_sample`;
    return {
      minutes: ACTIVE_MINUTES, activeNow: ids.length, userIds: ids, designers: d?.n ?? 0,
      busy: set.filter((r) => r.presence === 'busy').map((r) => r.user_id), away: set.filter((r) => r.presence === 'away').map((r) => r.user_id), me: mine,
    };
  }));

  /* 0199: a person sets their own status — Available, Busy or Away. */
  app.put('/v1/people/presence', orgRoute(async ({ tx, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'presence');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const p = body['presence'];
    if (p !== 'available' && p !== 'busy' && p !== 'away') return reply.code(400).send({ error: 'Choose Available, Busy or Away.' });
    await tx`select app.set_my_presence(${p})`;
    return { presence: p };
  }));

  /* ── the Global forum ── */
  app.get('/v1/forum', orgRoute(async ({ tx, membership, request }) => {
    const asked = (request.query as { country?: string }).country;
    const country = FORUM_COUNTRIES.find((c) => c.code === asked)?.code ?? 'IN';
    const counts = await tx<{ country: string; n: number }[]>`select country, count(*)::int as n from forum_posts group by country`;
    const online = await tx<{ country: string; online: number }[]>`select country, online from app.forum_online(${ACTIVE_MINUTES}::int)`;
    const posts = await tx<{ id: string; title: string; body: string | null; author_name: string; author_role: string | null; author_user_id: string; created_at: Date }[]>`
      select id, title, body, author_name, author_role, author_user_id, created_at from forum_posts where country = ${country}
      order by created_at desc, id desc limit 100`;
    const ids = posts.map((p) => p.id);
    const replies = ids.length === 0 ? [] : await tx<{ id: string; post_id: string; author_name: string; body: string; created_at: Date }[]>`
      select id, post_id, author_name, body, created_at from forum_replies where post_id = any(${ids}::uuid[]) order by created_at, id`;
    const likes = await tx<{ post_id: string; likes: number }[]>`select post_id, likes from app.forum_like_counts()`;
    const mine = await tx<{ post_id: string }[]>`select post_id from forum_likes where user_id = ${membership.userId}::uuid`;
    const liked = new Set(mine.map((l) => l.post_id));
    return {
      canPost: writer(membership),
      minutes: ACTIVE_MINUTES,
      country,
      countries: FORUM_COUNTRIES.map((c) => ({
        ...c, discussions: counts.find((x) => x.country === c.code)?.n ?? 0, online: online.find((x) => x.country === c.code)?.online ?? 0,
      })),
      posts: posts.map((p) => ({
        id: p.id, title: p.title, body: p.body ?? '', author: p.author_name, role: p.author_role, mine: p.author_user_id === membership.userId,
        at: iso(p.created_at), likes: likes.find((l) => l.post_id === p.id)?.likes ?? 0, liked: liked.has(p.id),
        replies: replies.filter((r) => r.post_id === p.id).map((r) => ({ id: r.id, author: r.author_name, body: r.body, at: iso(r.created_at) })),
      })),
    };
  }));

  app.post('/v1/forum/posts', orgRoute(async ({ tx, request, reply }) => {
    const b = (request.body ?? {}) as { country?: unknown; title?: unknown; body?: unknown };
    if (typeof b.country !== 'string' || !FORUM_COUNTRIES.some((c) => c.code === b.country)) return reply.code(400).send({ error: 'Choose one of the forum’s countries.' });
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (title === '' || title.length > 200) return reply.code(400).send({ error: 'Your topic, in one line (200 characters or fewer).' });
    const body = typeof b.body === 'string' ? b.body.trim() : '';
    if (body.length > 4000) return reply.code(400).send({ error: 'The details hold up to 4,000 characters.' });
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.forum_post(${b.country as string}, ${title}, ${body}) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? reply.code(201).send({ id: done }) : done;
  }));

  app.post('/v1/forum/posts/:id/replies', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'That discussion is not on the forum.' });
    const body = (request.body as { body?: unknown } | null)?.body;
    if (typeof body !== 'string' || body.trim() === '' || body.trim().length > 2000) return reply.code(400).send({ error: 'Write a reply (2,000 characters or fewer).' });
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.forum_reply(${id}::uuid, ${body.trim()}) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? reply.code(201).send({ id: done }) : done;
  }));

  for (const method of ['PUT', 'DELETE'] as const) {
    app.route({ method, url: '/v1/forum/posts/:id/like', handler: orgRoute(async ({ tx, membership, request, reply }) => {
      const { id } = request.params as { id: string };
      if (!writer(membership)) return reply.code(403).send({ error: 'Guests and viewers read the forum.' });
      const [p] = UUID.test(id) ? await tx<{ id: string }[]>`select id from forum_posts where id = ${id}::uuid` : [];
      if (p === undefined) return reply.code(404).send({ error: 'That discussion is not on the forum.' });
      if (method === 'PUT') {
        await tx`insert into forum_likes (org_id, post_id, user_id) values (${membership.orgId}, ${id}::uuid, ${membership.userId}) on conflict (post_id, user_id) do nothing`;
      } else {
        await tx`delete from forum_likes where post_id = ${id}::uuid and user_id = ${membership.userId}::uuid`;
      }
      const [n] = await tx<{ likes: number }[]>`select coalesce((select likes from app.forum_like_counts() where post_id = ${id}::uuid), 0)::int as likes`;
      return { likes: n?.likes ?? 0, liked: method === 'PUT' };
    }) });
  }

  /* ── Tailor Requests: the directory ── */
  app.get('/v1/tailor-directory', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; name: string; city: string | null; speciality: string | null; tagline: string | null; standing: string;
      rating: string | null; reviews: number; orders: number; online: boolean }[]>`
      with active as (select app.active_people(${ACTIVE_MINUTES}::int) as user_id)
      select v.id, v.name, v.city, v.speciality, v.tagline, v.standing,
             (select round(avg(r.rating)::numeric, 1)::text from reviews r where r.vendor_id = v.id) as rating,
             (select count(*)::int from reviews r where r.vendor_id = v.id) as reviews,
             (select count(*)::int from purchase_orders po where po.vendor_id = v.id) as orders,
             exists (select 1 from vendor_access_links l join workshop_desk_claims c on c.link_id = l.id
                     where l.vendor_id = v.id and l.revoked_at is null and c.user_id in (select user_id from active)) as online
      from vendors v where v.kind = 'tailor' and v.retired_at is null
      order by lower(v.name), v.id`;
    return {
      minutes: ACTIVE_MINUTES,
      workshops: rows.map((r) => ({
        id: r.id, name: r.name, city: r.city, speciality: r.speciality ?? r.tagline, standing: r.standing,
        rating: r.rating === null ? null : Number(r.rating), reviews: r.reviews, orders: r.orders, online: r.online,
      })),
    };
  }));

  app.get('/v1/tailor-directory/catalogues', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; vendor_id: string; vendor_name: string; title: string; category: string | null; price_minor: string | null;
      currency: string | null; storage_key: string | null }[]>`
      select t.id, t.vendor_id, v.name as vendor_name, t.title, t.category, t.price_minor::text, t.currency, t.storage_key
      from library_items t join vendors v on v.id = t.vendor_id
      where t.library = 'vendor_work' and v.kind = 'tailor' and v.retired_at is null
      order by t.created_at desc, t.id desc`;
    return {
      pieces: rows.map((r) => ({
        id: r.id, vendorId: r.vendor_id, vendorName: r.vendor_name, title: r.title, category: r.category,
        priceMinor: r.price_minor === null ? null : Number(r.price_minor), currency: r.currency, imageUrl: link(r.storage_key),
      })),
    };
  }));

  app.get('/v1/tailor-directory/activity', orgRoute(async ({ tx }) => {
    const sent = await tx<{ id: string; kind: string; subject: string; status: string; vendor_id: string; vendor_name: string; project_title: string; created_at: Date }[]>`
      select r.id, r.kind, r.subject, r.status, r.vendor_id, v.name as vendor_name, p.title as project_title, r.created_at
      from tailor_requests r join vendors v on v.id = r.vendor_id join projects p on p.id = r.project_id
      where r.created_by_vendor = false
      order by r.created_at desc, r.id desc limit 200`;
    const orders = await tx<{ id: string; title: string; status: string; vendor_id: string; vendor_name: string; project_title: string; due_on: string | null;
      currency: string; total_minor: string; lines: number }[]>`
      select po.id, po.title, po.status, po.vendor_id, v.name as vendor_name, p.title as project_title, po.due_on::text, po.currency,
             coalesce((select round(sum(l.quantity * l.rate_minor)) from purchase_order_lines l where l.purchase_order_id = po.id), 0)::text as total_minor,
             (select count(*)::int from purchase_order_lines l where l.purchase_order_id = po.id) as lines
      from purchase_orders po join vendors v on v.id = po.vendor_id join projects p on p.id = po.project_id
      where v.kind = 'tailor'
      order by po.ordered_on desc, po.created_at desc, po.id desc limit 200`;
    const shipments = await tx<{ id: string; title: string; status: string; vendor_id: string; vendor_name: string; courier_name: string | null;
      tracking_ref: string | null; due_on: string | null; delivered_on: string | null; project_title: string }[]>`
      select s.id, s.title, s.status, s.vendor_id, v.name as vendor_name, c.name as courier_name, s.tracking_ref, s.due_on::text, s.delivered_on::text,
             p.title as project_title
      from shipments s join vendors v on v.id = s.vendor_id join projects p on p.id = s.project_id left join couriers c on c.id = s.courier_id
      where v.kind = 'tailor'
      order by s.created_at desc, s.id desc limit 200`;
    return {
      sent: sent.map((r) => ({ id: r.id, kind: r.kind, subject: r.subject, status: r.status, vendorId: r.vendor_id, vendorName: r.vendor_name, projectTitle: r.project_title, at: iso(r.created_at) })),
      orders: orders.map((r) => ({
        id: r.id, reference: `PO-${r.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`, title: r.title, status: r.status, vendorId: r.vendor_id, vendorName: r.vendor_name,
        projectTitle: r.project_title, dueOn: r.due_on, currency: r.currency, totalMinor: Number(r.total_minor), lines: r.lines,
      })),
      shipments: shipments.map((r) => ({
        id: r.id, title: r.title, status: r.status, vendorId: r.vendor_id, vendorName: r.vendor_name, courier: r.courier_name, trackingRef: r.tracking_ref,
        dueOn: r.due_on, deliveredOn: r.delivered_on, projectTitle: r.project_title,
      })),
    };
  }));

  /* ── Freelance gigs ── */
  app.get('/v1/gigs', orgRoute(async ({ tx, membership }) => {
    const board = await tx<Record<string, unknown>[]>`
      select * from public_leads where role is not null and status = 'open' order by published_at desc, id`;
    const counts = await tx<{ public_lead_id: string; n: number }[]>`
      select public_lead_id, count(*)::int as n from lead_applications where poster_org_id = ${membership.orgId}::uuid group by public_lead_id`;
    const applied = await tx<{ public_lead_id: string; status: string }[]>`select public_lead_id, status from lead_applications where applicant_user_id = ${membership.userId}::uuid`;
    const saved = await tx<{ public_lead_id: string }[]>`select public_lead_id from gig_saves where user_id = ${membership.userId}::uuid`;
    const publicGig = (r: Record<string, unknown>) => ({
      id: r['id'], title: r['title'], role: r['role'], engagement: r['engagement'] ?? null, crew: r['crew'] ?? null, pay: r['budget_text'] ?? null,
      duration: r['duration_text'] ?? null, start: r['start_text'] ?? null, city: r['place'] ?? null, note: r['brief'] ?? '', skills: r['skills'] ?? [],
      whatsapp: r['whatsapp'] ?? null, poster: r['poster_name'], posterKind: r['poster_kind'] ?? null, status: r['status'],
      publishedAt: iso(r['published_at']), mine: r['poster_org_id'] === membership.orgId,
      pictures: ((r['picture_keys'] as string[] | null) ?? []).map((k) => link(k)).filter((u): u is string => u !== null),
      applicants: r['poster_org_id'] === membership.orgId ? counts.find((c) => c.public_lead_id === r['id'])?.n ?? 0 : null,
      myApplication: applied.find((a) => a.public_lead_id === r['id'])?.status ?? null,
    });
    const mine = await tx<Record<string, unknown>[]>`
      select l.*, p.id as public_id, p.picture_keys from leads l left join public_leads p on p.lead_id = l.id
      where l.role is not null order by l.created_at desc, l.id`;
    const apps = await tx<Record<string, unknown>[]>`
      select a.* from lead_applications a where a.poster_org_id = ${membership.orgId}::uuid order by a.created_at, a.id`;
    const sent = await tx<Record<string, unknown>[]>`
      select a.id, a.public_lead_id, a.lead_title, a.status, a.created_at, p.poster_name, p.role from lead_applications a
      left join public_leads p on p.id = a.public_lead_id where a.applicant_user_id = ${membership.userId}::uuid order by a.created_at desc, a.id`;
    const savedRows = saved.length === 0 ? [] : await tx<Record<string, unknown>[]>`
      select * from public_leads where id = any(${saved.map((s) => s.public_lead_id)}::uuid[]) order by published_at desc, id`;

    // The people offering services: published portfolios, with their works and whether their identity was checked.
    const talentRows = await tx<Record<string, unknown>[]>`select * from public_portfolios order by is_sample, updated_at desc, id`;
    const works = await tx<{ public_portfolio_id: string; storage_key: string; title: string }[]>`
      select public_portfolio_id, storage_key, title from public_portfolio_works order by public_portfolio_id, position, id`;
    const kyc = talentRows.length === 0 ? [] : await tx<{ public_portfolio_id: string; verified: boolean }[]>`
      select public_portfolio_id, verified from app.portfolio_kyc(${talentRows.map((t) => t['id'] as string)}::uuid[])`;
    const reviews = await tx<{ public_portfolio_id: string; stars: number }[]>`select public_portfolio_id, stars from portfolio_reviews`;
    const [persona] = await tx<{ persona: string | null }[]>`select persona from users where id = ${membership.userId}::uuid`;
    const [own] = await tx<{ id: string }[]>`select id from freelancer_portfolios where user_id = ${membership.userId}::uuid`;

    return {
      roles: GIG_ROLES,
      engagements: GIG_ENGAGEMENTS,
      me: { freelancer: persona?.persona === 'freelancer', portfolioId: own?.id ?? null, canPost: writer(membership) },
      hiring: board.map(publicGig),
      saved: saved.map((s) => s.public_lead_id),
      savedGigs: savedRows.map(publicGig),
      mine: mine.map((l) => ({
        id: l['id'], publicId: l['public_id'] ?? null, title: l['title'], role: l['role'], engagement: l['engagement'] ?? null, crew: l['crew'] ?? null,
        pay: l['budget_text'] ?? null, duration: l['duration_text'] ?? null, start: l['start_text'] ?? null, city: l['place'] ?? null, note: l['brief'] ?? '',
        skills: l['skills'] ?? [], whatsapp: l['whatsapp'] ?? null, status: l['status'], createdAt: iso(l['created_at']),
        pictures: ((l['picture_keys'] as string[] | null) ?? []).map((k) => link(k)).filter((u): u is string => u !== null),
        applications: apps.filter((a) => a['public_lead_id'] === l['public_id']).map((a) => ({
          id: a['id'], name: a['applicant_name'], message: a['message'], portfolioUrl: a['portfolio_url'] ?? null, status: a['status'], at: iso(a['created_at']),
        })),
      })),
      applications: sent.map((a) => ({ id: a['id'], publicLeadId: a['public_lead_id'], title: a['lead_title'], poster: a['poster_name'] ?? null, role: a['role'] ?? null, status: a['status'], at: iso(a['created_at']) })),
      talent: talentRows.map((r) => {
        const theirs = reviews.filter((v) => v.public_portfolio_id === r['id']);
        const phone = (r['contact_phone'] as string | null) ?? null;
        return {
          id: r['id'], name: r['name'], role: r['role'], category: r['category'], city: r['city'] ?? null, caption: r['caption'] ?? null, bio: r['bio'] ?? null,
          years: r['years'] ?? null, rateText: r['rate_text'] ?? null, ratePer: r['rate_per'] ?? null, instagram: r['instagram'] ?? null,
          tags: r['tags'] ?? [], tools: r['tools'] ?? [], jobs: r['jobs'] ?? [], services: r['services'] ?? [], languages: r['languages'] ?? null,
          available: r['available'] === true, nextFree: dayOf(r['next_free']), replyTime: r['reply_time'] ?? null,
          email: r['contact_email'] ?? null, phone, whatsapp: whatsappFromShown(phone), isSample: r['is_sample'] === true,
          mine: r['user_id'] === membership.userId, emailVerified: r['email_verified'] === true,
          kycVerified: kyc.find((k) => k.public_portfolio_id === r['id'])?.verified === true,
          since: typeof r['years'] === 'number' ? new Date().getFullYear() - (r['years'] as number) : null,
          works: works.filter((w) => w.public_portfolio_id === r['id']).map((w) => ({ title: w.title, url: link(w.storage_key) })).filter((w) => w.url !== null),
          rating: theirs.length === 0 ? null : { average: Math.round((theirs.reduce((a, v) => a + v.stars, 0) / theirs.length) * 10) / 10, count: theirs.length },
        };
      }),
    };
  }));

  app.post('/v1/gigs', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team posts a requirement.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const title = words(b['title'], 200);
    if (title === null) return reply.code(400).send({ error: 'Give the requirement a title.' });
    const role = typeof b['role'] === 'string' && (GIG_ROLES as readonly string[]).includes(b['role']) ? b['role'] : null;
    if (role === null) return reply.code(400).send({ error: `Choose the role you need: ${GIG_ROLES.join(', ')}.` });
    const engagement = b['engagement'] === undefined || b['engagement'] === null || b['engagement'] === '' ? null
      : typeof b['engagement'] === 'string' && (GIG_ENGAGEMENTS as readonly string[]).includes(b['engagement']) ? b['engagement'] : undefined;
    if (engagement === undefined) return reply.code(400).send({ error: `Engagement is ${GIG_ENGAGEMENTS.join(', ')}.` });
    let crew: number | null = null;
    if (b['crew'] !== undefined && b['crew'] !== null && b['crew'] !== '') {
      const n = Number(b['crew']);
      if (!Number.isInteger(n) || n < 1 || n > 500) return reply.code(400).send({ error: 'How many is a whole number from 1 to 500.' });
      crew = n;
    }
    const whatsapp = whatsappOf(b['whatsapp']);
    if (!whatsapp.ok) return reply.code(400).send({ error: 'Write the WhatsApp number with its country code, starting + or 00 (for example +91 98765 43210).' });
    const skills = (Array.isArray(b['skills']) ? b['skills'] : typeof b['skills'] === 'string' ? b['skills'].split(',') : [])
      .filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter((x) => x !== '').slice(0, 12).map((x) => x.slice(0, 60));
    const pictures = Array.isArray(b['pictureFileIds']) ? b['pictureFileIds'] : [];
    if (pictures.length > 2) return reply.code(400).send({ error: 'Up to two reference images.' });
    const pictureIds: string[] = [];
    for (const raw of pictures) {
      const [f] = typeof raw === 'string' && UUID.test(raw) ? await tx<{ id: string; kind: string }[]>`select id, kind from org_files where id = ${raw}::uuid` : [];
      if (f === undefined || f.kind !== 'picture') return reply.code(400).send({ error: 'A reference image is a picture uploaded to this studio.' });
      pictureIds.push(f.id);
    }
    const [w] = await tx<{ n: string }[]>`select n from app.rate_window('lead')`;
    if (Number(w?.n ?? 0) >= LIMITS.lead) return reply.code(429).send({ error: `That is the limit of ${LIMITS.lead} leads a day for your studio. Try again tomorrow.` });
    const [lead] = await tx<{ id: string }[]>`
      insert into leads (org_id, title, category, budget_text, place, brief, role, engagement, crew, duration_text, start_text, skills, whatsapp, created_by)
      values (${membership.orgId}, ${title}, ${categoryOfRole(role)}, ${words(b['pay'], 80)}, ${words(b['city'], 120)}, ${words(b['note'], 4000)},
              ${role}, ${engagement}, ${crew}, ${words(b['duration'], 60)}, ${words(b['start'], 60)}, ${skills}::text[], ${whatsapp.value}, ${membership.userId})
      returning id`;
    const leadId = lead?.id ?? '';
    for (const [i, fileId] of pictureIds.entries()) {
      await tx`insert into lead_pictures (org_id, lead_id, file_id, position) values (${membership.orgId}, ${leadId}::uuid, ${fileId}::uuid, ${i})`;
    }
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.publish_lead(${leadId}::uuid) as id`)[0]?.id ?? '');
    if (typeof done !== 'string') return done;
    return reply.code(201).send({ id: leadId, publicId: done });
  }));

  for (const method of ['PUT', 'DELETE'] as const) {
    app.route({ method, url: '/v1/gigs/:publicId/save', handler: orgRoute(async ({ tx, membership, request, reply }) => {
      const { publicId } = request.params as { publicId: string };
      if (membership.role === 'viewer') return reply.code(403).send({ error: 'A viewer reads the board.' });
      if (method === 'PUT') {
        const [p] = UUID.test(publicId) ? await tx<{ id: string }[]>`select id from public_leads where id = ${publicId}::uuid` : [];
        if (p === undefined) return reply.code(404).send({ error: 'That requirement is not on the board.' });
        await tx`insert into gig_saves (org_id, user_id, public_lead_id) values (${membership.orgId}, ${membership.userId}, ${publicId}::uuid)
                 on conflict (user_id, public_lead_id) do nothing`;
      } else if (UUID.test(publicId)) {
        await tx`delete from gig_saves where user_id = ${membership.userId}::uuid and public_lead_id = ${publicId}::uuid`;
      }
      return { saved: method === 'PUT' };
    }) });
  }
}
