/**
 * GRAPHIC DESIGNERS AND THE MARKETPLACE (prototype parity, Prompt 10), on 0109.
 *
 * Creative talent: profiles with portfolios, a team rating computed from
 * reviews (or "no reviews yet"), and jobs — Hire is a job already in progress
 * with that person. Nothing is "verified".
 *
 * Marketplace: listings by members of this organisation, with the seller's
 * own price and badge. No checkout and no cart: an enquiry goes to the
 * seller's inbox. A save is one per person. A draft or withdrawn listing is
 * visible only to its seller.
 */
import type { FastifyInstance } from 'fastify';

import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, readFields, registerLibrary, unknownFields, type Field, type LibrarySpec } from '../library.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const ROLES = ['graphic_design', 'surface_design', 'jacquard', 'pattern_making', 'video_editing', 'other'] as const;
const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));

export const PORTFOLIO: LibrarySpec = {
  table: 'library_items', noun: 'portfolio image', owner: { table: 'talent_profiles', column: 'talent_id', noun: 'profile' },
  listPath: '/v1/talent/:id/portfolio', fixed: { column: 'library', value: 'portfolio' }, image: true, hasUpdatedAt: true,
  order: 't.created_at asc, t.id asc', fields: [{ key: 'title', column: 'title', kind: 'text', max: 120, required: true }],
  check: (_v, hasImage) => (hasImage ? null : 'a portfolio entry needs its image'),
};
export const LISTING_IMAGES: LibrarySpec = {
  table: 'library_items', noun: 'listing image', owner: { table: 'market_listings', column: 'listing_id', noun: 'listing' },
  listPath: '/v1/market/listings/:id/images', fixed: { column: 'library', value: 'listing' }, image: true, hasUpdatedAt: true,
  order: 't.created_at asc, t.id asc', fields: [{ key: 'title', column: 'title', kind: 'text', max: 120, required: true }],
  check: (_v, hasImage) => (hasImage ? null : 'a listing image needs its image'),
};

const TALENT_FIELDS: readonly Field[] = [
  { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
  { key: 'role', column: 'role', kind: 'enum', options: ROLES, required: true },
  { key: 'headline', column: 'headline', kind: 'text', max: 120 },
  { key: 'skills', column: 'skills', kind: 'list', item: 'text', itemMax: 40, maxItems: 12 },
  { key: 'rateNote', column: 'rate_note', kind: 'text', max: 80 },
  { key: 'city', column: 'city', kind: 'text', max: 120 },
  { key: 'email', column: 'email', kind: 'email', max: 200 },
  { key: 'phone', column: 'phone', kind: 'text', max: 60 },
];

async function readTalent(tx: OrgTx, storage: Storage, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select t.id, t.name, t.role, t.headline, t.skills, t.rate_note, t.city, t.email, t.phone, t.created_at,
           coalesce(nullif(btrim(u.display_name), ''), u.email) as added_by,
           (select round(avg(r.rating)::numeric, 1)::text from reviews r where r.talent_id = t.id) as review_average,
           (select count(*)::int from reviews r where r.talent_id = t.id) as review_count,
           (select count(*)::int from talent_jobs j where j.talent_id = t.id) as job_count
    from talent_profiles t join users u on u.id = t.created_by where ${where} order by lower(t.name), t.id`, params as never[]);
  if (rows.length === 0) return [];
  const images = await tx<{ talent_id: string; id: string; title: string; storage_key: string | null }[]>`
    select talent_id, id, title, storage_key from library_items where library = 'portfolio' and talent_id = any(${rows.map((r) => r['id'] as string)}::uuid[])
    order by created_at asc, id asc`;
  return rows.map((r) => ({
    id: r['id'], name: r['name'], role: r['role'], headline: r['headline'], skills: r['skills'], rateNote: r['rate_note'], city: r['city'],
    email: r['email'], phone: r['phone'], addedBy: r['added_by'], createdAt: iso(r['created_at']),
    reviewAverage: r['review_average'] === null ? null : Number(r['review_average']), reviewCount: r['review_count'], jobCount: r['job_count'],
    portfolio: images.filter((i) => i.talent_id === r['id']).map((i) => ({ id: i.id, title: i.title,
      imageUrl: i.storage_key === null ? null : storage.presignDownload(i.storage_key).url })),
  }));
}

async function readJobs(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select j.id, j.title, j.brief, j.role, j.budget_note, j.status, j.talent_id, t.name as talent_name, j.project_id, p.title as project_title,
           j.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as created_by
    from talent_jobs j join users u on u.id = j.created_by left join talent_profiles t on t.id = j.talent_id left join projects p on p.id = j.project_id
    where ${where} order by j.created_at desc, j.id desc`, params as never[]);
  return rows.map((r) => ({ id: r['id'], title: r['title'], brief: r['brief'], role: r['role'], budgetNote: r['budget_note'], status: r['status'],
    talentId: r['talent_id'], talentName: r['talent_name'], projectId: r['project_id'], projectTitle: r['project_title'],
    createdAt: iso(r['created_at']), createdBy: r['created_by'] }));
}

/* ── market ── */

const LISTING_FIELDS: readonly Field[] = [
  { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
  { key: 'description', column: 'description', kind: 'text', max: 4000 },
  { key: 'maker', column: 'maker', kind: 'text', max: 120 },
  { key: 'material', column: 'material', kind: 'text', max: 120 },
  { key: 'priceMinor', column: 'price_minor', kind: 'int', min: 0, max: 1_000_000_000_000, required: true },
  { key: 'sizes', column: 'sizes', kind: 'list', item: 'text', itemMax: 20, maxItems: 20 },
  // 0178 · sir's 7 December categories (royal, folk, fantasy, uniforms, props) beside the six.
  { key: 'category', column: 'category', kind: 'enum', options: ['period', 'modern', 'bridal', 'heritage', 'embroidered', 'other', 'royal', 'folk', 'fantasy', 'uniforms', 'props'], required: true },
  { key: 'badge', column: 'badge', kind: 'enum', options: ['film_used', 'limited', 'heritage', 'sustainable', 'new', 'military', 'bridal'] },
  { key: 'status', column: 'status', kind: 'enum', options: ['draft', 'listed', 'sold', 'withdrawn'] },
  // 0168 · sir's Marketplace: rent or sell (sell when not said, as every listing before it was), and the city.
  // 0178 · or both: the price is then the day rate and salePriceMinor the price to buy.
  { key: 'offer', column: 'offer', kind: 'enum', options: ['rent', 'sell', 'both'] },
  { key: 'city', column: 'city', kind: 'text', max: 80 },
  // 0178 · sir's 7 December "List an item".
  { key: 'salePriceMinor', column: 'sale_price_minor', kind: 'int', min: 0, max: 1_000_000_000_000 },
  { key: 'depositMinor', column: 'deposit_minor', kind: 'int', min: 0, max: 1_000_000_000_000 },
  { key: 'condition', column: 'condition', kind: 'enum', options: ['like_new', 'good', 'worn_in'] },
  { key: 'era', column: 'era', kind: 'text', max: 80 },
  { key: 'pieces', column: 'pieces', kind: 'int', min: 1, max: 500 },
  { key: 'pastUse', column: 'past_use', kind: 'text', max: 200 },
  { key: 'sellerKind', column: 'seller_kind', kind: 'enum', options: ['production_house', 'rental_house', 'private_seller'] },
  { key: 'shopName', column: 'shop_name', kind: 'text', max: 120 },
  { key: 'instagram', column: 'instagram', kind: 'text', max: 31 },
  { key: 'facebook', column: 'facebook', kind: 'text', max: 200 },
  { key: 'youtube', column: 'youtube', kind: 'text', max: 200 },
  { key: 'website', column: 'website', kind: 'text', max: 200 },
];

/**
 * What the database's CHECKs on a listing hold, said as a sentence before it refuses (0178): both needs its price to
 * buy and nothing else carries one; a deposit is held only on a rental; a handle is Instagram's shape; a link has no
 * spaces. `row` is the listing as it will be after the write.
 */
export function listingProblem(row: ReadonlyMap<string, unknown>): string | null {
  const offer = row.get('offer') ?? 'sell';
  const sale = row.get('sale_price_minor') ?? null;
  const deposit = row.get('deposit_minor') ?? null;
  if (offer === 'both' && sale === null) return 'Add a sale price: a piece to rent and to buy has both.';
  if (offer !== 'both' && sale !== null) return 'Only a piece to rent and to buy has a separate sale price.';
  if (offer === 'sell' && deposit !== null) return 'A deposit is held on a rental; a piece only for sale has none.';
  const handle = row.get('instagram');
  if (typeof handle === 'string' && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) return 'An Instagram handle is letters, numbers, dots and underscores, 30 at most, without the @.';
  for (const k of ['facebook', 'youtube', 'website']) {
    const v = row.get(k);
    if (typeof v === 'string' && !/^\S{3,200}$/.test(v)) return `The ${k} link is one word with no spaces, 3 to 200 characters.`;
  }
  return null;
}

/** An Instagram handle as people type it: the @ is theirs, not part of the handle. */
function tidyHandle(values: Map<string, unknown>): void {
  const h = values.get('instagram');
  if (typeof h === 'string') {
    const bare = h.replace(/^@+/, '');
    values.set('instagram', bare === '' ? null : bare);
  }
}

async function readListings(tx: OrgTx, storage: Storage, userId: string, where: string, params: unknown[], order: string): Promise<Record<string, unknown>[]> {
  const n = params.length;
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select l.id, l.title, l.description, l.maker, l.material, l.price_minor::text, l.currency, l.sizes, l.category, l.badge, l.status,
           l.offer, l.city, l.views, l.created_by, l.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as seller,
           l.sale_price_minor::text, l.deposit_minor::text, l.condition, l.era, l.pieces, l.past_use, l.seller_kind, l.shop_name,
           l.instagram, l.facebook, l.youtube, l.website,
           exists (select 1 from market_saves s where s.listing_id = l.id and s.user_id = $${n + 1}::uuid) as saved,
           (select count(*)::int from market_saves s where s.listing_id = l.id) as saves
    from market_listings l join users u on u.id = l.created_by
    where (l.status in ('listed', 'sold') or l.created_by = $${n + 1}::uuid) and (${where})
    order by ${order}`, [...params, userId] as never[]);
  if (rows.length === 0) return [];
  const images = await tx<{ listing_id: string; id: string; title: string; storage_key: string | null }[]>`
    select listing_id, id, title, storage_key from library_items where library = 'listing' and listing_id = any(${rows.map((r) => r['id'] as string)}::uuid[])
    order by created_at asc, id asc`;
  return rows.map((r) => ({
    id: r['id'], title: r['title'], description: r['description'], maker: r['maker'], material: r['material'],
    priceMinor: Number(r['price_minor']), currency: r['currency'], sizes: r['sizes'], category: r['category'], badge: r['badge'], status: r['status'],
    offer: r['offer'], city: r['city'], views: r['views'],
    salePriceMinor: r['sale_price_minor'] === null ? null : Number(r['sale_price_minor']),
    depositMinor: r['deposit_minor'] === null ? null : Number(r['deposit_minor']),
    condition: r['condition'], era: r['era'], pieces: r['pieces'], pastUse: r['past_use'], sellerKind: r['seller_kind'], shopName: r['shop_name'],
    instagram: r['instagram'], facebook: r['facebook'], youtube: r['youtube'], website: r['website'],
    seller: r['seller'], isSeller: r['created_by'] === userId, createdAt: iso(r['created_at']), saved: r['saved'], saves: r['saves'],
    images: images.filter((i) => i.listing_id === r['id']).map((i) => ({ id: i.id, title: i.title,
      imageUrl: i.storage_key === null ? null : storage.presignDownload(i.storage_key).url })),
  }));
}

const SORTS: Record<string, string> = {
  newest: 'l.created_at desc, l.id desc',
  price_asc: 'l.price_minor asc, l.id asc',
  price_desc: 'l.price_minor desc, l.id asc',
};

export function registerTalentMarket(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  for (const spec of [PORTFOLIO, LISTING_IMAGES]) registerLibrary(app, orgRoute, storage, spec);

  /* ── talent ── */

  app.get('/v1/talent', orgRoute(async ({ tx }) => {
    const talent = await readTalent(tx, storage, 'true', []);
    return { talent, count: talent.length };
  }));

  app.post('/v1/talent', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, TALENT_FIELDS.map((f) => f.key));
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(TALENT_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const cols = ['org_id', 'created_by', ...read.values.keys()];
    const vals: unknown[] = [membership.orgId, membership.userId, ...read.values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(`insert into talent_profiles (${cols.map((c) => `"${c}"`).join(', ')})
      values (${cols.map((c, i) => (c === 'skills' ? `$${i + 1}::text[]` : `$${i + 1}`)).join(', ')}) returning id`, vals as never[]);
    const [created] = await readTalent(tx, storage, 't.id = $1::uuid', [row?.id ?? '']);
    return reply.code(201).send({ talent: created });
  }));

  app.get('/v1/talent/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'profile id must be a uuid' });
    const [talent] = await readTalent(tx, storage, 't.id = $1::uuid', [id]);
    if (talent === undefined) return reply.code(404).send({ error: 'profile not found' });
    const reviews = await tx<{ id: string; rating: number; comment: string | null; created_at: Date | string; who: string }[]>`
      select r.id, r.rating, r.comment, r.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as who
      from reviews r join users u on u.id = r.created_by where r.talent_id = ${id}::uuid order by r.created_at desc, r.id desc`;
    return { talent, jobs: await readJobs(tx, 'j.talent_id = $1::uuid', [id]),
      reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, createdAt: iso(r.created_at), createdBy: r.who })) };
  }));

  app.post('/v1/talent/:id/reviews', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'profile id must be a uuid' });
    const read = readFields([{ key: 'rating', column: 'rating', kind: 'int', min: 1, max: 5, required: true }, { key: 'comment', column: 'comment', kind: 'text', max: 1000 }],
      (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [t] = await tx<{ id: string }[]>`select id from talent_profiles where id = ${id}::uuid`;
    if (t === undefined) return reply.code(404).send({ error: 'profile not found' });
    try {
      await tx.savepoint((sp) => sp`insert into reviews (org_id, talent_id, rating, comment, created_by)
        values (${membership.orgId}::uuid, ${id}::uuid, ${read.values.get('rating') as number}, ${(read.values.get('comment') ?? null) as string | null}, ${membership.userId}::uuid)`);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'you have already reviewed this person' });
      throw error;
    }
    return reply.code(201).send({ ok: true });
  }));

  /* ── jobs ── */

  app.get('/v1/talent-jobs', orgRoute(async ({ tx }) => ({ jobs: await readJobs(tx, 'true', []) })));

  /** Post a job — open; or Hire — the same job, already in progress with the named person. */
  app.post('/v1/talent-jobs', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['title', 'brief', 'role', 'budgetNote', 'talentId', 'projectId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'brief', column: 'brief', kind: 'text', max: 4000 },
      { key: 'role', column: 'role', kind: 'enum', options: ROLES, required: true },
      { key: 'budgetNote', column: 'budget_note', kind: 'text', max: 80 },
      { key: 'talentId', column: 'talent_id', kind: 'ref', table: 'talent_profiles', noun: 'profile' },
      { key: 'projectId', column: 'project_id', kind: 'ref', table: 'projects', noun: 'production' },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    for (const [col, table, noun] of [['talent_id', 'talent_profiles', 'profile'], ['project_id', 'projects', 'production']] as const) {
      const v = read.values.get(col);
      if (typeof v !== 'string') continue;
      const found = await tx.unsafe<{ id: string }[]>(`select id from "${table}" where id = $1::uuid`, [v]);
      if (found.length === 0) return reply.code(404).send({ error: `${noun} not found` });
    }
    const values = new Map<string, unknown>(read.values);
    if (typeof values.get('talent_id') === 'string') values.set('status', 'in_progress');
    const cols = ['org_id', 'created_by', ...values.keys()];
    const vals: unknown[] = [membership.orgId, membership.userId, ...values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(`insert into talent_jobs (${cols.map((c) => `"${c}"`).join(', ')}) values (${vals.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, vals as never[]);
    const [job] = await readJobs(tx, 'j.id = $1::uuid', [row?.id ?? '']);
    /* A hire reaches the person (Update 5, Prompt 7): a mail to their address, Reply-To whoever hired them. */
    let mailId: string | null = null;
    const talentId = values.get('talent_id');
    if (typeof talentId === 'string') {
      const [t] = await tx<{ name: string; email: string | null }[]>`select name, email from talent_profiles where id = ${talentId}::uuid`;
      const [me] = await tx<{ email: string; name: string }[]>`select email, coalesce(display_name, email) as name from users where id = ${membership.userId}::uuid`;
      if (t?.email != null && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t.email)) {
        mailId = await enqueueMail(tx, membership, {
          to: t.email, kind: 'notify', replyTo: me?.email ?? null,
          ...layout({
            subject: `${me?.name ?? 'A costume designer'} would like to hire you: ${String(values.get('title') ?? '')}`,
            heading: `${me?.name ?? 'A costume designer'} would like to hire you`,
            paragraphs: [String(values.get('title') ?? ''), String(values.get('brief') ?? ''), 'Reply to this mail to agree the work with them.'].filter((x) => x !== ''),
          }),
        });
      }
    }
    return reply.code(201).send({ job, mailId });
  }));

  app.patch('/v1/talent-jobs/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'job id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['status', 'talentId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'status', column: 'status', kind: 'enum', options: ['open', 'in_progress', 'closed'] },
      { key: 'talentId', column: 'talent_id', kind: 'ref', table: 'talent_profiles', noun: 'profile' }], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [job] = await tx<{ talent_id: string | null }[]>`select talent_id from talent_jobs where id = ${id}::uuid`;
    if (job === undefined) return reply.code(404).send({ error: 'job not found' });
    const talent = read.values.has('talent_id') ? read.values.get('talent_id') : job.talent_id;
    if (read.values.get('status') === 'in_progress' && talent === null) return reply.code(400).send({ error: 'a job in progress names who is doing it' });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [c, v] of read.values) { vals.push(v); sets.push(`"${c}" = $${vals.length}`); }
    vals.push(id);
    await tx.unsafe(`update talent_jobs set ${sets.join(', ')}, updated_at = now() where id = $${vals.length}::uuid`, vals as never[]);
    const [updated] = await readJobs(tx, 'j.id = $1::uuid', [id]);
    return { job: updated };
  }));

  /* ── market ── */

  app.get('/v1/market/listings', orgRoute(async ({ tx, membership, request, reply }) => {
    const q = request.query as { category?: string; sort?: string; saved?: string };
    const order = SORTS[q.sort ?? 'newest'];
    if (order === undefined) return reply.code(400).send({ error: 'sort is newest, price_asc or price_desc' });
    const clauses: string[] = ['true'];
    const params: unknown[] = [];
    if (q.category !== undefined) { params.push(q.category); clauses.push(`l.category = $${params.length}`); }
    const listings = await readListings(tx, storage, membership.userId, clauses.join(' and '), params, order);
    return { listings: q.saved === '1' ? listings.filter((l) => l['saved'] === true) : listings };
  }));

  app.post('/v1/market/listings', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...LISTING_FIELDS.map((f) => f.key), 'currency']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(LISTING_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const currency = body['currency'];
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return reply.code(400).send({ error: 'currency must be a three-letter code' });
    tidyHandle(read.values);
    const problem = listingProblem(read.values);
    if (problem !== null) return reply.code(400).send({ error: problem });
    const cols = ['org_id', 'created_by', 'currency', ...read.values.keys()];
    const vals: unknown[] = [membership.orgId, membership.userId, currency, ...read.values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(`insert into market_listings (${cols.map((c) => `"${c}"`).join(', ')})
      values (${cols.map((c, i) => (c === 'sizes' ? `$${i + 1}::text[]` : `$${i + 1}`)).join(', ')}) returning id`, vals as never[]);
    const [created] = await readListings(tx, storage, membership.userId, 'l.id = $1::uuid', [row?.id ?? ''], SORTS['newest'] ?? '');
    return reply.code(201).send({ listing: created });
  }));

  app.get('/v1/market/listings/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'listing id must be a uuid' });
    // 0168: opening a listing is a view, unless the seller opened their own (sir's Views column).
    await tx`select app.listing_viewed(${id}::uuid)`;
    const [listing] = await readListings(tx, storage, membership.userId, 'l.id = $1::uuid', [id], SORTS['newest'] ?? '');
    if (listing === undefined) return reply.code(404).send({ error: 'listing not found' });
    return { listing };
  }));

  /** The seller edits their own listing. */
  app.patch('/v1/market/listings/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'listing id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, LISTING_FIELDS.map((f) => f.key));
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(LISTING_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    tidyHandle(read.values);
    const [now] = await tx<Record<string, unknown>[]>`select offer, sale_price_minor, deposit_minor, instagram, facebook, youtube, website
      from market_listings where id = ${id}::uuid and created_by = ${membership.userId}::uuid`;
    if (now === undefined) return reply.code(404).send({ error: 'listing not found' });
    const after = new Map<string, unknown>(Object.entries(now).map(([k, v]) => [k, v === null ? null : k.endsWith('_minor') ? Number(v) : v]));
    for (const [c, v] of read.values) after.set(c, v);
    const problem = listingProblem(after);
    if (problem !== null) return reply.code(400).send({ error: problem });
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [c, v] of read.values) { vals.push(v); sets.push(`"${c}" = $${vals.length}${c === 'sizes' ? '::text[]' : ''}`); }
    vals.push(id, membership.userId);
    const done = await tx.unsafe(`update market_listings set ${sets.join(', ')}, updated_at = now()
      where id = $${vals.length - 1}::uuid and created_by = $${vals.length}::uuid returning id`, vals as never[]);
    if (done.length === 0) return reply.code(404).send({ error: 'listing not found' });
    const [updated] = await readListings(tx, storage, membership.userId, 'l.id = $1::uuid', [id], SORTS['newest'] ?? '');
    return { listing: updated };
  }));

  app.post('/v1/market/listings/:id/save', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'listing id must be a uuid' });
    const [l] = await readListings(tx, storage, membership.userId, 'l.id = $1::uuid', [id], SORTS['newest'] ?? '');
    if (l === undefined) return reply.code(404).send({ error: 'listing not found' });
    const gone = await tx`delete from market_saves where listing_id = ${id}::uuid and user_id = ${membership.userId}::uuid returning listing_id`;
    if (gone.length === 0) await tx`insert into market_saves (listing_id, user_id, org_id) values (${id}::uuid, ${membership.userId}::uuid, ${membership.orgId}::uuid)`;
    return { saved: gone.length === 0 };
  }));

  /** An enquiry about a listed piece goes to its seller. Not about your own. */
  app.post('/v1/market/listings/:id/enquiries', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'listing id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['kind', 'message', 'contactName', 'contactEmail']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'kind', column: 'kind', kind: 'enum', options: ['buy', 'custom'], required: true },
      { key: 'message', column: 'message', kind: 'text', max: 2000, required: true },
      { key: 'contactName', column: 'contact_name', kind: 'text', max: 120, required: true },
      { key: 'contactEmail', column: 'contact_email', kind: 'email', max: 200, required: true },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [l] = await tx<{ status: string; created_by: string }[]>`select status, created_by from market_listings where id = ${id}::uuid`;
    if (l === undefined || (l.status !== 'listed' && l.created_by !== membership.userId)) return reply.code(404).send({ error: 'listing not found' });
    if (l.status !== 'listed') return reply.code(409).send({ error: 'this piece is not listed' });
    if (l.created_by === membership.userId) return reply.code(409).send({ error: 'this is your own listing' });
    await tx`insert into market_enquiries (org_id, listing_id, kind, message, contact_name, contact_email, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${read.values.get('kind') as string}, ${read.values.get('message') as string},
        ${read.values.get('contact_name') as string}, ${read.values.get('contact_email') as string}, ${membership.userId}::uuid)`;
    return reply.code(201).send({ ok: true });
  }));

  /** The seller's inbox: enquiries on their own listings only. */
  app.get('/v1/market/inbox', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select e.id, e.listing_id, l.title as listing_title, e.kind, e.message, e.contact_name, e.contact_email, e.status, e.created_at
      from market_enquiries e join market_listings l on l.id = e.listing_id
      where l.created_by = ${membership.userId}::uuid order by e.created_at desc, e.id desc`;
    return { enquiries: rows.map((r) => ({ id: r['id'], listingId: r['listing_id'], listingTitle: r['listing_title'], kind: r['kind'], message: r['message'],
      contactName: r['contact_name'], contactEmail: r['contact_email'], status: r['status'], createdAt: iso(r['created_at']) })) };
  }));

  app.patch('/v1/market/enquiries/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'enquiry id must be a uuid' });
    const read = readFields([{ key: 'status', column: 'status', kind: 'enum', options: ['new', 'replied', 'closed'], required: true }],
      (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const done = await tx`update market_enquiries e set status = ${read.values.get('status') as string}
      from market_listings l where e.id = ${id}::uuid and l.id = e.listing_id and l.created_by = ${membership.userId}::uuid returning e.id`;
    if (done.length === 0) return reply.code(404).send({ error: 'enquiry not found' });
    return { ok: true };
  }));
}
