/**
 * SIR'S 7 DECEMBER STUDIO, COMMERCE (docs/studio-7dec.md; tables in 0178).
 *
 * Marketplace (his "CostumeAI Market"):
 *   GET  /v1/market/rules                       his rental terms, from app.market_rental_rules()
 *   GET  /v1/market/board                       every listing a person may see: their studio's own, and other studios' published copies
 *   GET  /v1/market/board/:key                  one of them (own.<id> | pub.<id>), opened: a view; its booked dates; the seller's requests
 *   POST /v1/market/board/:key/enquiries        {kind: message | offer | buy, message, offerMinor?} to its seller
 *   POST /v1/market/bookings                    {key, startsOn, endsOn, cover, message?} a rental request; the money is the database's
 *   GET  /v1/market/bookings                    what the person asked for, and what was asked of their listings
 *   POST /v1/market/bookings/:id/decide         {accept} the listing's seller answers
 *   POST /v1/market/bookings/:id/cancel         the person who asked withdraws
 * My Library:
 *   GET  /v1/library/overview                   his folders, each counted from its table; storage against the plan
 *   GET  /v1/library/folders/:key               a folder's newest 200 entries
 *   GET  /v1/library/saves?area=                saved items and their folders
 *   POST /v1/library/saves                      {kind, refId, folder} save (or move) a thing; its words are read from the thing
 *                                               (kind design_product, 0180: the heart on Design customizations and styling)
 *   DELETE /v1/library/saves/:kind/:refId
 * Share to team:
 *   GET  /v1/share/team                         the studio's other members, to choose from
 *   POST /v1/share                              {to: userIds, title, subtitle?, note?, link} a DM: each person's bell (and mail, as they chose)
 * Shop (his Instagram sellers and Brands):
 *   GET  /v1/shop/storefront                    live products of verified brands, with how each brand sells
 *   PUT  /v1/admin/cms/brands/:id/channel       {channel, instagram} a platform admin says how a brand sells
 * Plan a collection:
 *   GET  /v1/projects/:id/collection-studio     what Scene Studio passed over (scenes, locations, characters, costume changes) and portraits
 *   GET|POST /v1/projects/:id/collection-versions, DELETE /v1/collection-versions/:id   saved collections
 * Pinterest mood board:
 *   PUT  /v1/reference-board-items/:id/remark   {remark}
 *   POST /v1/reference-board-items/:id/plan     push the pin to Plan your mood board (one of four places)
 *   DELETE /v1/reference-board-items/:id/plan
 *
 * No route here takes money. Since 0192 a Marketplace purchase and a rental's payment go through Razorpay in
 * routes/payments.ts; a booking paid that way cannot be cancelled here (the refund is made by hand).
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { readPlanNames } from '../billing/catalogue.js';
import { GB, limitsFor } from '../billing/plans.js';
import type { RazorpayConfig } from '../billing/razorpay.js';
import { addonStorageGb, currentSubscription, readUsage } from '../billing/state.js';
import type { EventBus } from '../events.js';
import { notifyUsers } from '../notify.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { productionBreakdown } from '../tailor/production.js';
import { pictureLinks } from './cms-commerce.js';
import { orgMembers } from './moodboard-comments.js';
import { paymentsState } from './plans.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^(own|pub)\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
const words = (v: unknown, max: number): string | null => (typeof v === 'string' && !v.includes('\u0000') && v.trim() !== '' && v.trim().length <= max ? v.trim() : null);
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';

/** A database refusal as a status and its own sentence; anything else is a fault and is thrown. */
async function viaDb<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string; constraint_name?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '22023' || e.code === '23514' ? 400
      : e.code === '23P01' || e.code === '23505' ? 409 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.code === '23514' ? `That was refused: ${e.constraint_name ?? 'a value is not allowed'}.` : e.message ?? 'refused' });
  }
}
const isReply = (x: unknown): x is DeferredReply => {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r['code'] === 'function' && typeof r['send'] === 'function';
};

/* ══ the marketplace ══════════════════════════════════════════════════════ */

export interface MarketImage { id: string; title: string; url: string }
export interface MarketItem {
  key: string; source: 'own' | 'shared'; listingId: string | null; publicId: string | null;
  title: string; description: string | null; category: string; offer: 'rent' | 'sell' | 'both';
  priceMinor: number; salePriceMinor: number | null; depositMinor: number | null; currency: string; sizes: string[];
  city: string | null; condition: string | null; era: string | null; pieces: number | null; pastUse: string | null;
  sellerKind: string | null; sellerName: string; studio: string; instagram: string | null; facebook: string | null; youtube: string | null; website: string | null;
  mine: boolean; status: string; review: string | null; images: MarketImage[]; saved: boolean; createdAt: string | null;
}

const DETAIL_COLS = `sale_price_minor::text, deposit_minor::text, condition, era, pieces, past_use, seller_kind, shop_name, instagram, facebook, youtube, website`;

function detail(r: Record<string, unknown>): Pick<MarketItem, 'salePriceMinor' | 'depositMinor' | 'condition' | 'era' | 'pieces' | 'pastUse' | 'sellerKind' | 'instagram' | 'facebook' | 'youtube' | 'website'> {
  return {
    salePriceMinor: num(r['sale_price_minor']), depositMinor: num(r['deposit_minor']), condition: r['condition'] as string | null,
    era: r['era'] as string | null, pieces: num(r['pieces']), pastUse: r['past_use'] as string | null, sellerKind: r['seller_kind'] as string | null,
    instagram: r['instagram'] as string | null, facebook: r['facebook'] as string | null, youtube: r['youtube'] as string | null, website: r['website'] as string | null,
  };
}

/** The studio's own listings (listed or sold, and the person's own drafts) and other studios' approved copies. */
export async function marketItems(tx: OrgTx, storage: Storage, m: Membership, only?: { source: 'own' | 'shared'; id: string }): Promise<MarketItem[]> {
  const own = only?.source === 'shared' ? [] : await tx.unsafe<Record<string, unknown>[]>(`
    select l.id, l.title, l.description, l.category, l.offer, l.price_minor::text, l.currency, l.sizes, l.city, l.status, l.created_by, l.created_at,
           ${DETAIL_COLS.split(', ').map((c) => `l.${c}`).join(', ')},
           coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as person, app.org_display_name(l.org_id) as studio,
           r.review
    from market_listings l join users u on u.id = l.created_by
    left join app.my_listing_reviews() r on r.listing_id = l.id
    where (l.status in ('listed', 'sold') or l.created_by = $1::uuid) ${only === undefined ? '' : 'and l.id = $2::uuid'}
    order by l.created_at desc, l.id desc`, (only === undefined ? [m.userId] : [m.userId, only.id]) as never[]);
  const shared = only?.source === 'own' ? [] : await tx.unsafe<Record<string, unknown>[]>(`
    select id, listing_id, title, description, category, offer, price_minor::text, currency, sizes, city, poster_name, published_at, ${DETAIL_COLS}
    from public_listings where poster_org_id <> app.current_org() ${only === undefined ? '' : 'and id = $1::uuid'}
    order by published_at desc, id desc`, (only === undefined ? [] : [only.id]) as never[]);

  const ownIds = own.map((r) => r['id'] as string);
  const sharedIds = shared.map((r) => r['id'] as string);
  const ownImages = ownIds.length === 0 ? [] : await tx<{ listing_id: string; id: string; title: string; storage_key: string | null }[]>`
    select listing_id, id, title, storage_key from library_items where library = 'listing' and listing_id = any(${ownIds}::uuid[]) order by created_at, id`;
  const sharedImages = sharedIds.length === 0 ? [] : await tx<{ public_id: string; image_id: string; title: string; storage_key: string }[]>`
    select public_id, image_id, title, storage_key from app.public_listing_images(${sharedIds}::uuid[])`;
  const saves = ownIds.length + sharedIds.length === 0 ? [] : await tx<{ ref_id: string }[]>`
    select ref_id from library_saves where kind in ('listing', 'public_listing') and ref_id = any(${[...ownIds, ...sharedIds]}::uuid[])`;
  const saved = new Set(saves.map((s) => s.ref_id));
  const url = (key: string): string => storage.presignDownload(key).url;

  const out: MarketItem[] = [];
  for (const r of own) {
    const id = r['id'] as string;
    out.push({
      key: `own.${id}`, source: 'own', listingId: id, publicId: null, title: r['title'] as string, description: r['description'] as string | null,
      category: r['category'] as string, offer: r['offer'] as MarketItem['offer'], priceMinor: Number(r['price_minor']), currency: r['currency'] as string,
      sizes: (r['sizes'] as string[] | null) ?? [], city: r['city'] as string | null, ...detail(r),
      sellerName: (r['shop_name'] as string | null) ?? (r['person'] as string), studio: r['studio'] as string,
      mine: r['created_by'] === m.userId, status: r['status'] as string, review: (r['review'] as string | null) ?? null,
      images: ownImages.filter((i) => i.listing_id === id && i.storage_key !== null).map((i) => ({ id: i.id, title: i.title, url: url(i.storage_key ?? '') })),
      saved: saved.has(id), createdAt: iso(r['created_at']),
    });
  }
  for (const r of shared) {
    const id = r['id'] as string;
    out.push({
      key: `pub.${id}`, source: 'shared', listingId: null, publicId: id, title: r['title'] as string, description: r['description'] as string | null,
      category: r['category'] as string, offer: r['offer'] as MarketItem['offer'], priceMinor: Number(r['price_minor']), currency: r['currency'] as string,
      sizes: (r['sizes'] as string[] | null) ?? [], city: r['city'] as string | null, ...detail(r),
      sellerName: (r['shop_name'] as string | null) ?? (r['poster_name'] as string), studio: r['poster_name'] as string,
      mine: false, status: 'listed', review: 'approved',
      images: sharedImages.filter((i) => i.public_id === id).map((i) => ({ id: i.image_id, title: i.title, url: url(i.storage_key) })),
      saved: saved.has(id), createdAt: iso(r['published_at']),
    });
  }
  return out;
}

/** The market_listings id behind a key the person may see, or null. A shared key resolves through the published copy. */
export async function listingIdOf(tx: OrgTx, key: string): Promise<{ source: 'own' | 'shared'; id: string; listingId: string } | null> {
  const k = KEY.exec(key);
  if (k === null) return null;
  const id = (k[2] ?? '').toLowerCase();
  if (k[1] === 'own') {
    const [r] = await tx<{ id: string }[]>`select id from market_listings where id = ${id}::uuid`;
    return r === undefined ? null : { source: 'own', id, listingId: r.id };
  }
  const [r] = await tx<{ listing_id: string }[]>`select listing_id from public_listings where id = ${id}::uuid and poster_org_id <> app.current_org()`;
  return r === undefined ? null : { source: 'shared', id, listingId: r.listing_id };
}

export interface BookingJson {
  id: string; ref: string; listingId: string; title: string; startsOn: string; endsOn: string; days: number;
  dayRateMinor: number; depositMinor: number; cover: boolean; coverMinor: number; feeMinor: number; totalMinor: number; currency: string;
  message: string | null; status: string; createdAt: string | null; decidedAt: string | null; askedByMe: boolean; bookerName: string | null; bookerStudio: string | null;
  /** 0192: when the booker paid it through Razorpay, seen by both studios; null while unpaid. */
  paidAt: string | null;
}

async function readBookings(tx: OrgTx, userId: string, where: string, params: unknown[]): Promise<BookingJson[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select b.id, b.num, b.listing_id, b.listing_title, to_char(b.starts_on, 'YYYY-MM-DD') as starts_on, to_char(b.ends_on, 'YYYY-MM-DD') as ends_on, b.days,
           b.day_rate_minor::text, b.deposit_minor::text, b.cover, b.cover_minor::text, b.fee_minor::text, b.total_minor::text, b.currency, b.message,
           b.status, b.created_at, b.decided_at, b.booker_user_id,
           coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as booker_name, app.org_display_name(b.booker_org_id) as booker_studio,
           app.market_booking_paid_at(b.id) as paid_at
    from listing_bookings b left join users u on u.id = b.booker_user_id
    where ${where} order by b.created_at desc, b.id desc`, params as never[]);
  return rows.map((r) => ({
    id: r['id'] as string, ref: `BK-${String(r['num'])}`, listingId: r['listing_id'] as string, title: r['listing_title'] as string,
    startsOn: r['starts_on'] as string, endsOn: r['ends_on'] as string, days: Number(r['days']),
    dayRateMinor: Number(r['day_rate_minor']), depositMinor: Number(r['deposit_minor']), cover: r['cover'] === true, coverMinor: Number(r['cover_minor']),
    feeMinor: Number(r['fee_minor']), totalMinor: Number(r['total_minor']), currency: r['currency'] as string, message: r['message'] as string | null,
    status: r['status'] as string, createdAt: iso(r['created_at']), decidedAt: iso(r['decided_at']), askedByMe: r['booker_user_id'] === userId,
    bookerName: r['booker_name'] as string | null, bookerStudio: r['booker_studio'] as string | null, paidAt: iso(r['paid_at']),
  }));
}

/* ══ My Library ═══════════════════════════════════════════════════════════ */

/**
 * His folders, each one a table the studio already writes. `count` and `last` read rows; `bytes` is the stored size
 * where the table records one, and NULL where it does not (his page then prints no size, never "0 MB"); `recent`
 * names the three newest. `list` answers the folder's own view.
 */
interface FolderSpec { key: string; name: string; group: string; icon: string; hint: string; sql: string; list: string }
const LIB_GROUPS = ['Media & images', 'Design', 'Documents', 'Research & scenes', 'Business'] as const;
/* What a person keeps in the Fashion law library (0229), as its Saved tab lists it: the answers saved, the design dossier
   being filed (once it has a title or a matter name), what was sent for review or downloaded for a lawyer, and the
   matters put aside. Every row is one person's: RLS is the studio and the acting user, and the query names the user too. */
const DOSSIER_NAME = `coalesce(nullif(btrim(body ->> 'title'), ''), nullif(btrim(body -> 'matter' ->> 'name'), ''))`;
const LAW_ROWS = `
  select id::text as id, 'Answer · ' || left(btrim(question), 120) as name, 'Saved' as source, saved_at as at from law_answers where user_id = $1::uuid
  union all select 'dossier', 'Design dossier · ' || ${DOSSIER_NAME}, 'Created', updated_at from law_drafts
    where user_id = $1::uuid and kind = 'dossier' and ${DOSSIER_NAME} is not null
  union all select id::text, case when recipient = 'lawyer' then 'Downloaded for a lawyer · ' else 'Sent for review · ' end || matter_name, 'Created', sent_at
    from law_reviews where user_id = $1::uuid
  union all select id::text, 'Matter · ' || btrim(matter ->> 'name'), 'Created', put_aside_at from law_matters where user_id = $1::uuid`;
/* Each `sql` selects n, bytes, last, recent(text[]); each `list` selects id, name, source, bytes, at, href — and `picture`, the
   file id, where the row IS a picture kept as a file, so the Library can open it in the Image workspace. $1 is the person. */
const FOLDERS: readonly FolderSpec[] = [
  { key: 'scripts', name: 'Scenes & scripts', group: 'Research & scenes', icon: 'film', hint: 'Upload a script in Scene Studio',
    sql: `select count(*)::int n, sum(byte_size)::bigint bytes, max(created_at) last, (array_agg(coalesce(filename, 'Script') order by created_at desc))[1:3] recent from scripts`,
    list: `select id, coalesce(filename, 'Script') as name, 'Uploaded' as source, byte_size::bigint as bytes, created_at as at, '/scene?project=' || project_id as href from scripts order by created_at desc, id desc limit 200` },
  { key: 'scene-analysis', name: 'Scene analysis', group: 'Research & scenes', icon: 'list', hint: 'Scenes appear here once a script is parsed',
    sql: `select count(*)::int n, null::bigint bytes, max(s.created_at) last, (array_agg(p.title || ' · ' || coalesce(s.scene_count, 0) || ' scenes parsed' order by s.created_at desc))[1:3] recent
          from scripts s join projects p on p.id = s.project_id where s.status = 'ready'`,
    list: `select s.id, p.title || ' · ' || coalesce(s.scene_count, 0) || ' scenes parsed' as name, 'Created' as source, null::bigint as bytes, s.created_at as at, '/scene?project=' || s.project_id as href
           from scripts s join projects p on p.id = s.project_id where s.status = 'ready' order by s.created_at desc, s.id desc limit 200` },
  { key: 'transcriptions', name: 'Transcriptions', group: 'Research & scenes', icon: 'mic', hint: 'Transcribe a video or a call',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(title order by created_at desc))[1:3] recent from transcripts`,
    list: `select id, title as name, 'Created' as source, null::bigint as bytes, created_at as at, '/transcription?tab=transcripts' as href from transcripts order by created_at desc, id desc limit 200` },
  { key: 'mood-boards', name: 'Mood boards', group: 'Design', icon: 'image', hint: 'Push a look or a board here',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(name order by created_at desc))[1:3] recent from moodboards`,
    list: `select id, name, 'Created' as source, null::bigint as bytes, created_at as at, '/moodboards' as href from moodboards order by created_at desc, id desc limit 200` },
  { key: 'mood-board-images', name: 'Mood-board images', group: 'Media & images', icon: 'image', hint: 'Add pictures to a mood board',
    sql: `select count(*)::int n, sum(byte_size)::bigint bytes, max(created_at) last, (array_agg(coalesce(source_title, note, category) order by created_at desc))[1:3] recent from moodboard_images`,
    list: `select id, coalesce(source_title, note, category) as name, case when source_kind = 'upload' then 'Uploaded' else 'Saved' end as source, byte_size::bigint as bytes, created_at as at, '/moodboards' as href
           from moodboard_images order by created_at desc, id desc limit 200` },
  { key: 'ai-images', name: 'AI-generated images', group: 'Media & images', icon: 'spark', hint: 'Images drawn in the Image workspace',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(left(prompt, 60) order by created_at desc))[1:3] recent from image_generations`,
    list: `select id, left(prompt, 120) as name, 'Created' as source, null::bigint as bytes, created_at as at, '/image-workspace#generated' as href, file_id as picture from image_generations order by created_at desc, id desc limit 200` },
  { key: 'worked-by-ai', name: 'Worked by Costume AI', group: 'Media & images', icon: 'spark', hint: 'Pictures Costume AI edited for you',
    sql: `select count(*)::int n, sum(byte_size)::bigint bytes, max(created_at) last, (array_agg(left(prompt, 60) order by created_at desc))[1:3] recent from moodboard_image_edits`,
    list: `select id, left(prompt, 120) as name, 'Created' as source, byte_size::bigint as bytes, created_at as at, '/moodboards' as href from moodboard_image_edits order by created_at desc, id desc limit 200` },
  { key: 'merchandise', name: 'Movie merchandise', group: 'Design', icon: 'shirt', hint: 'Save a product you like',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(name order by created_at desc))[1:3] recent from merchandise_designs`,
    list: `select id, name, 'Created' as source, null::bigint as bytes, created_at as at, '/merchandise' as href from merchandise_designs order by created_at desc, id desc limit 200` },
  { key: 'pinterest-boards', name: 'Pinterest boards', group: 'Design', icon: 'pinI', hint: 'Make a board on Pinterest mood board',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(name order by created_at desc))[1:3] recent from reference_boards`,
    list: `select id, name, 'Created' as source, null::bigint as bytes, created_at as at, '/designer/moodboards?board=' || id as href from reference_boards order by created_at desc, id desc limit 200` },
  { key: 'proposals', name: 'Proposals', group: 'Business', icon: 'send', hint: 'Send a proposal from the top bar',
    sql: `select count(*)::int n, null::bigint bytes, max(pr.created_at) last, (array_agg('Proposal · ' || p.title order by pr.created_at desc))[1:3] recent from proposals pr join projects p on p.id = pr.project_id`,
    list: `select pr.id, 'Proposal · ' || p.title as name, 'Created' as source, null::bigint as bytes, pr.created_at as at, '/projects/' || pr.project_id as href
           from proposals pr join projects p on p.id = pr.project_id order by pr.created_at desc, pr.id desc limit 200` },
  { key: 'notepad', name: 'Notepad documents', group: 'Documents', icon: 'notepad', hint: 'Write in the Notepad',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(coalesce(nullif(btrim(title), ''), 'Untitled note') order by created_at desc))[1:3] recent
          from notepad_notes where user_id = $1::uuid or shared`,
    list: `select id, coalesce(nullif(btrim(title), ''), 'Untitled note') as name, 'Created' as source, null::bigint as bytes, created_at as at, '/notes' as href
           from notepad_notes where user_id = $1::uuid or shared order by created_at desc, id desc limit 200` },
  { key: 'leads', name: 'Leads', group: 'Business', icon: 'plus', hint: 'Post a lead from the top bar',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(title order by created_at desc))[1:3] recent from leads`,
    list: `select id, title as name, 'Created' as source, null::bigint as bytes, created_at as at, '/gigs' as href from leads order by created_at desc, id desc limit 200` },
  { key: 'support', name: 'Support tickets', group: 'Business', icon: 'headset', hint: 'Ask Support from the top bar',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(subject order by created_at desc))[1:3] recent from care_messages where user_id = $1::uuid`,
    list: `select id, subject as name, 'Created' as source, null::bigint as bytes, created_at as at, '/care' as href from care_messages where user_id = $1::uuid order by created_at desc, id desc limit 200` },
  { key: 'research-uploads', name: 'Research uploads', group: 'Research & scenes', icon: 'upload', hint: 'Attach a document in Research',
    sql: `select count(*)::int n, sum(f.byte_size)::bigint bytes, max(d.created_at) last, (array_agg(d.title order by d.created_at desc))[1:3] recent
          from research_documents d left join org_files f on f.id = d.file_id`,
    list: `select d.id, d.title as name, 'Uploaded' as source, f.byte_size::bigint as bytes, d.created_at as at, '/designer/research' as href
           from research_documents d left join org_files f on f.id = d.file_id order by d.created_at desc, d.id desc limit 200` },
  { key: 'research-reports', name: 'Research reports', group: 'Documents', icon: 'file', hint: 'Write a research note',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(title order by created_at desc))[1:3] recent from research_notes`,
    list: `select id, title as name, 'Created' as source, null::bigint as bytes, created_at as at, '/designer/research' as href from research_notes order by created_at desc, id desc limit 200` },
  // Sir's call of 22 December: the Fashion law library's work kept in My Library. Each row opens the library's Saved tab.
  { key: 'fashion-law', name: 'Fashion law', group: 'Documents', icon: 'book', hint: 'Save an answer or file a design in the Fashion law library',
    sql: `select count(*)::int n, null::bigint bytes, max(at) last, (array_agg(name order by at desc, id desc))[1:3] recent from (${LAW_ROWS}) x`,
    list: `select id, name, source, null::bigint as bytes, at, '/fashion-law#saved' as href from (${LAW_ROWS}) x order by at desc, id desc limit 200` },
  { key: 'tech-packs', name: 'Tech packs', group: 'Design', icon: 'clip', hint: 'Make a tech pack',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(title order by created_at desc))[1:3] recent from tech_packs`,
    list: `select id, title as name, 'Created' as source, null::bigint as bytes, created_at as at, '/designer/tech-packs' as href from tech_packs order by created_at desc, id desc limit 200` },
  { key: 'made-to-measure', name: 'Made to measure', group: 'Design', icon: 'ruler', hint: 'Fit a client on Made to measure',
    sql: `select count(*)::int n, null::bigint bytes, max(m.created_at) last, (array_agg(c.name order by m.created_at desc))[1:3] recent
          from made_to_measure_profiles m join personal_clients c on c.id = m.client_id`,
    list: `select m.id, c.name as name, 'Created' as source, null::bigint as bytes, m.created_at as at, '/designer/made-to-measure' as href
           from made_to_measure_profiles m join personal_clients c on c.id = m.client_id order by m.created_at desc, m.id desc limit 200` },
  { key: 'measurements', name: 'Measurements library', group: 'Design', icon: 'layers', hint: 'Take measurements',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(coalesce(note, project_label, movie, 'Measurement set') order by created_at desc))[1:3] recent from measurement_sets`,
    list: `select id, coalesce(note, project_label, movie, 'Measurement set') as name, 'Created' as source, null::bigint as bytes, created_at as at, '/measurements' as href
           from measurement_sets order by created_at desc, id desc limit 200` },
  { key: 'components', name: 'Saved components', group: 'Design', icon: 'gem', hint: 'Save a component',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(subject || ' · ' || category order by created_at desc))[1:3] recent from component_saves`,
    list: `select id, subject || ' · ' || category as name, 'Saved' as source, null::bigint as bytes, created_at as at, '/components' as href from component_saves order by created_at desc, id desc limit 200` },
  { key: 'shop-market', name: 'Shop & marketplace', group: 'Business', icon: 'cart', hint: 'Orders, bookings and listings',
    sql: `select count(*)::int n, null::bigint bytes, max(at) last, (array_agg(name order by at desc))[1:3] recent from (
            select 'Order OR-' || num as name, created_at as at from cms_orders where user_id = $1::uuid
            union all select 'Booking · ' || listing_title, created_at from listing_bookings where booker_user_id = $1::uuid
            union all select 'Listing · ' || title, created_at from market_listings where created_by = $1::uuid) x`,
    list: `select id, name, source, null::bigint as bytes, at, href from (
             select id, 'Order OR-' || num as name, 'Created' as source, created_at as at, '/shop' as href from cms_orders where user_id = $1::uuid
             union all select id, 'Booking · ' || listing_title, 'Created', created_at, '/marketplace?view=mine' from listing_bookings where booker_user_id = $1::uuid
             union all select id, 'Listing · ' || title, 'Created', created_at, '/marketplace?view=mine' from market_listings where created_by = $1::uuid) x
           order by at desc, id desc limit 200` },
  { key: 'saved-products', name: 'Saved products', group: 'Business', icon: 'bookmark', hint: 'Tap the bookmark on any product',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(folder || ' · ' || title order by created_at desc))[1:3] recent from library_saves where area = 'products'`,
    list: `select id, folder || ' · ' || title as name, 'Saved' as source, null::bigint as bytes, created_at as at,
             case kind when 'listing' then '/marketplace?item=own.' || ref_id when 'public_listing' then '/marketplace?item=pub.' || ref_id
                       when 'shop_product' then '/shop?product=' || ref_id when 'design_product' then '/designer/styling?view=saved' end as href
           from library_saves where area = 'products' order by created_at desc, id desc limit 200` },
  { key: 'collection-planner', name: 'Movie collection planner', group: 'Design', icon: 'layers', hint: 'Push a look from the planner',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(folder || ' · ' || title order by created_at desc))[1:3] recent from library_saves where area = 'plan'`,
    list: `select s.id, s.folder || ' · ' || s.title as name, 'Saved' as source, null::bigint as bytes, s.created_at as at,
             '/collection-plan' || coalesce('?project=' || coalesce(l.project_id, v.project_id), '') as href
           from library_saves s left join collection_looks l on l.id = s.ref_id and s.kind = 'collection_look'
           left join collection_plan_versions v on v.id = s.ref_id and s.kind = 'collection_version'
           where s.area = 'plan' order by s.created_at desc, s.id desc limit 200` },
  { key: 'tailor-network', name: 'Tailor network', group: 'Business', icon: 'users', hint: 'Briefs and catalogues you keep',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(subject order by created_at desc))[1:3] recent from tailor_requests`,
    list: `select id, subject as name, 'Created' as source, null::bigint as bytes, created_at as at, '/tailor-requests' as href from tailor_requests order by created_at desc, id desc limit 200` },
  { key: 'invoices', name: 'Invoices & billing', group: 'Business', icon: 'calc', hint: 'Your plan’s invoices',
    sql: `select count(*)::int n, null::bigint bytes, max(issued_at) last, (array_agg(number order by issued_at desc))[1:3] recent from invoices`,
    list: `select id, number as name, 'Created' as source, null::bigint as bytes, issued_at as at, '/settings?tab=billing' as href from invoices order by issued_at desc, id desc limit 200` },
  { key: 'characters', name: 'Cast & characters', group: 'Documents', icon: 'users', hint: 'Characters come from a parsed script',
    sql: `select count(*)::int n, null::bigint bytes, max(created_at) last, (array_agg(canonical_name order by created_at desc))[1:3] recent from characters`,
    list: `select id, canonical_name as name, 'Created' as source, null::bigint as bytes, created_at as at, '/characters/' || id as href from characters order by created_at desc, id desc limit 200` },
  { key: 'uploads', name: 'Uploads', group: 'Documents', icon: 'upload', hint: 'Upload files here',
    sql: `select count(*)::int n, sum(byte_size)::bigint bytes, max(created_at) last, (array_agg(original_name order by created_at desc))[1:3] recent from org_files`,
    list: `select id, original_name as name, 'Uploaded' as source, byte_size::bigint as bytes, created_at as at, null::text as href,
                 case when kind = 'picture' then id end as picture from org_files order by created_at desc, id desc limit 200` },
];
export const LIBRARY_FOLDER_KEYS = FOLDERS.map((f) => f.key);

/* ══ saved items ══ */
// design_product (0180): a published "Design customization" product, kept with the heart on Design customizations and styling.
const SAVE_KINDS = ['listing', 'public_listing', 'shop_product', 'collection_look', 'collection_version', 'board', 'design_product'] as const;
type SaveKind = (typeof SAVE_KINDS)[number];
const AREA_OF: Record<SaveKind, 'products' | 'plan' | 'mood'> = {
  listing: 'products', public_listing: 'products', shop_product: 'products', collection_look: 'plan', collection_version: 'plan', board: 'mood',
  design_product: 'products',
};

/** What a saved thing is called, read from the thing itself; null when the person cannot see it. */
async function savedWords(tx: OrgTx, kind: SaveKind, id: string): Promise<{ title: string; subtitle: string | null; priceMinor: number | null } | null> {
  if (kind === 'listing') {
    const [r] = await tx<{ title: string; city: string | null; price_minor: string }[]>`select title, city, price_minor::text from market_listings where id = ${id}::uuid`;
    return r === undefined ? null : { title: r.title, subtitle: r.city === null ? 'Marketplace' : `Marketplace · ${r.city}`, priceMinor: Number(r.price_minor) };
  }
  if (kind === 'public_listing') {
    const [r] = await tx<{ title: string; poster_name: string; price_minor: string }[]>`select title, poster_name, price_minor::text from public_listings where id = ${id}::uuid`;
    return r === undefined ? null : { title: r.title, subtitle: `Marketplace · ${r.poster_name}`, priceMinor: Number(r.price_minor) };
  }
  if (kind === 'shop_product') {
    const [r] = await tx<{ v: { products: { id: string; name: string; brand: string; priceMinor: number }[] } }[]>`select app.shop_storefront() as v`;
    const p = (r?.v.products ?? []).find((x) => x.id === id);
    return p === undefined ? null : { title: p.name, subtitle: `Shop · ${p.brand}`, priceMinor: p.priceMinor };
  }
  if (kind === 'design_product') {
    const [r] = await tx<{ v: { id: string; title: string; price: number }[] }[]>`select app.our_customizables() as v`;
    const p = (r?.v ?? []).find((x) => x.id === id);
    return p === undefined ? null : { title: p.title, subtitle: 'Design customization', priceMinor: p.price * 100 };
  }
  if (kind === 'collection_look') {
    const [r] = await tx<{ description: string | null; name: string | null; title: string; cost_minor: string }[]>`
      select l.description, c.canonical_name as name, p.title, l.cost_minor::text from collection_looks l join projects p on p.id = l.project_id
      left join characters c on c.id = l.character_id where l.id = ${id}::uuid`;
    return r === undefined ? null : { title: `${r.name ?? 'Ensemble'} · ${r.description ?? 'Untitled look'}`, subtitle: r.title, priceMinor: Number(r.cost_minor) };
  }
  if (kind === 'collection_version') {
    const [r] = await tx<{ name: string; title: string }[]>`select v.name, p.title from collection_plan_versions v join projects p on p.id = v.project_id where v.id = ${id}::uuid`;
    return r === undefined ? null : { title: r.name, subtitle: r.title, priceMinor: null };
  }
  const [r] = await tx<{ name: string }[]>`select name from reference_boards where id = ${id}::uuid`;
  return r === undefined ? null : { title: r.name, subtitle: 'Pinterest board', priceMinor: null };
}

/* ══ the collection plan's studio facts ══ */

export interface CollectionStudio {
  scriptCount: number; scenes: number; locations: number; characters: { id: string; name: string; photoUrl: string | null; scenes: number }[];
  costumeChanges: number;
}

export function registerCommerceStudio(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { storage: Storage; events: EventBus | null; publicUrl: string; razorpay?: RazorpayConfig | null }): void {
  const { storage } = options;
  const razorpay = options.razorpay ?? null;

  /* ── marketplace ── */
  app.get('/v1/market/rules', orgRoute(async ({ tx }) => {
    const [r] = await tx<{ v: Record<string, number> }[]>`select app.market_rental_rules() as v`;
    // Whether a purchase or an accepted booking can be paid online now (0192), and why not.
    return { rules: r?.v ?? {}, payments: await paymentsState(tx, razorpay) };
  }));

  app.get('/v1/market/board', orgRoute(async ({ tx, membership }) => ({ listings: await marketItems(tx, storage, membership) })));

  app.get('/v1/market/board/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const { key } = request.params as { key: string };
    const at = await listingIdOf(tx, key);
    if (at === null) return reply.code(404).send({ error: 'That listing is not on the marketplace.' });
    // Opening a listing is a view, unless the seller opened their own (0168).
    if (at.source === 'own') await tx`select app.listing_viewed(${at.id}::uuid)`;
    else await tx`select app.public_listing_viewed(${at.id}::uuid)`;
    const [item] = await marketItems(tx, storage, membership, { source: at.source, id: at.id });
    if (item === undefined) return reply.code(404).send({ error: 'That listing is not on the marketplace.' });
    const booked = await tx<{ starts_on: string; ends_on: string }[]>`
      select to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on from app.market_booked(${at.listingId}::uuid)`;
    const bookings = item.mine ? await readBookings(tx, membership.userId, 'b.listing_id = $1::uuid', [at.listingId]) : [];
    const [today] = await tx<{ d: string }[]>`select to_char(app.cms_today(), 'YYYY-MM-DD') as d`;
    return { listing: item, booked: booked.map((b) => ({ startsOn: b.starts_on, endsOn: b.ends_on })), bookings, today: today?.d ?? null };
  }));

  app.post('/v1/market/board/:key/enquiries', orgRoute(async ({ tx, membership, request, reply }) => {
    const { key } = request.params as { key: string };
    const at = await listingIdOf(tx, key);
    if (at === null) return reply.code(404).send({ error: 'That listing is not on the marketplace.' });
    const b = obj(request.body);
    const kind = b['kind'];
    if (kind !== 'message' && kind !== 'offer' && kind !== 'buy') return reply.code(400).send({ error: 'An enquiry is a message, an offer or a request to buy.' });
    const blank = b['message'] === undefined || b['message'] === null || (typeof b['message'] === 'string' && b['message'].trim() === '');
    const typed = blank ? null : words(b['message'], 1800);
    if (!blank && typed === null) return reply.code(400).send({ error: 'A message is 1,800 characters at most.' });
    let message: string;
    if (kind === 'offer') {
      const offer = b['offerMinor'];
      if (typeof offer !== 'number' || !Number.isInteger(offer) || offer <= 0 || offer > 1_000_000_000_000) return reply.code(400).send({ error: 'Write your offer in rupees.' });
      const rupees = (offer / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
      message = `Offer: ₹${rupees}${typed === null ? '' : `\n\n${typed}`}`;
    } else if (kind === 'buy') {
      message = typed ?? 'I would like to buy this piece.';
    } else {
      if (typed === null) return reply.code(400).send({ error: 'Write your message.' });
      message = typed;
    }
    const [who] = await tx<{ name: string; email: string }[]>`select coalesce(nullif(btrim(display_name), ''), email) as name, email from users where id = ${membership.userId}::uuid`;
    if (who === undefined) return reply.code(403).send({ error: 'Sign in again.' });
    if (at.source === 'shared') {
      const done = await viaDb(tx, reply, async (sp) => (await sp<{ id: string }[]>`
        select app.enquire(${at.id}::uuid, ${kind}, ${message}, ${who.name.slice(0, 120)}, ${who.email}) as id`)[0]?.id ?? '');
      return isReply(done) ? done : reply.code(201).send({ id: done, sentTo: 'the studio that listed it' });
    }
    const [l] = await tx<{ status: string; created_by: string }[]>`select status, created_by from market_listings where id = ${at.id}::uuid`;
    if (l === undefined || l.status !== 'listed') return reply.code(409).send({ error: 'This piece is not listed just now.' });
    if (l.created_by === membership.userId) return reply.code(409).send({ error: 'This is your own listing.' });
    const [row] = await tx<{ id: string }[]>`insert into market_enquiries (org_id, listing_id, kind, message, contact_name, contact_email, created_by)
      values (${membership.orgId}::uuid, ${at.id}::uuid, ${kind}, ${message}, ${who.name.slice(0, 120)}, ${who.email}, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ id: row?.id, sentTo: 'the seller' });
  }));

  app.post('/v1/market/bookings', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const at = typeof b['key'] === 'string' ? await listingIdOf(tx, b['key']) : null;
    if (at === null) return reply.code(404).send({ error: 'That listing is not on the marketplace.' });
    const starts = b['startsOn'];
    const ends = b['endsOn'];
    if (typeof starts !== 'string' || !DATE.test(starts) || typeof ends !== 'string' || !DATE.test(ends)) return reply.code(400).send({ error: 'Pick your start and end dates.' });
    if (b['cover'] !== undefined && typeof b['cover'] !== 'boolean') return reply.code(400).send({ error: 'Damage cover is taken or not.' });
    const blank = b['message'] === undefined || b['message'] === null || (typeof b['message'] === 'string' && b['message'].trim() === '');
    const message = blank ? null : words(b['message'], 2000);
    if (!blank && message === null) return reply.code(400).send({ error: 'A message is 2,000 characters at most.' });
    const id = await viaDb(tx, reply, async (sp) => (await sp<{ id: string }[]>`
      select app.market_request_booking(${at.listingId}::uuid, ${starts}::date, ${ends}::date, ${b['cover'] === true}, ${message}) as id`)[0]?.id ?? '');
    if (isReply(id)) return id;
    const [booking] = await readBookings(tx, membership.userId, 'b.id = $1::uuid', [id]);
    return reply.code(201).send({ booking });
  }));

  app.get('/v1/market/bookings', orgRoute(async ({ tx, membership }) => ({
    asked: await readBookings(tx, membership.userId, `b.booker_user_id = $1::uuid`, [membership.userId]),
    received: await readBookings(tx, membership.userId,
      `b.poster_org_id = app.current_org() and exists (select 1 from market_listings l where l.id = b.listing_id and l.created_by = $1::uuid)`, [membership.userId]),
  })));

  app.post('/v1/market/bookings/:id/decide', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such booking.' });
    const accept = obj(request.body)['accept'];
    if (typeof accept !== 'boolean') return reply.code(400).send({ error: 'Accept it or decline it.' });
    const done = await viaDb(tx, reply, async (sp) => (await sp<{ v: string }[]>`select app.market_decide_booking(${id}::uuid, ${accept}) as v`)[0]?.v ?? '');
    if (isReply(done)) return done;
    const [booking] = await readBookings(tx, membership.userId, 'b.id = $1::uuid', [id]);
    return { booking };
  }));

  app.post('/v1/market/bookings/:id/cancel', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such booking of yours.' });
    // 0192: a paid booking's money is with CostumeAI; it is refunded by a person, not by cancelling here.
    const [paid] = await tx<{ at: Date | null }[]>`select app.market_booking_paid_at(${id}::uuid) as at`;
    if (paid?.at != null) return reply.code(409).send({ error: 'This booking is paid. To cancel it, write to Customer care: the refund is made by hand.' });
    const done = await viaDb(tx, reply, async (sp) => (await sp<{ v: string }[]>`select app.market_cancel_booking(${id}::uuid) as v`)[0]?.v ?? '');
    if (isReply(done)) return done;
    const [booking] = await readBookings(tx, membership.userId, 'b.id = $1::uuid', [id]);
    return { booking };
  }));

  /* ── My Library ── */
  app.get('/v1/library/overview', orgRoute(async ({ tx, membership }) => {
    const folders: Record<string, unknown>[] = [];
    for (const f of FOLDERS) {
      const params = f.sql.includes('$1') ? [membership.userId] : [];
      const [r] = await tx.unsafe<{ n: number; bytes: string | null; last: Date | null; recent: string[] | null }[]>(f.sql, params as never[]);
      folders.push({ key: f.key, name: f.name, group: f.group, icon: f.icon, hint: f.hint, files: r?.n ?? 0,
        bytes: r?.bytes === null || r?.bytes === undefined ? null : Number(r.bytes), lastUsed: iso(r?.last ?? null), recent: (r?.recent ?? []).filter((x) => x !== null) });
    }
    const usage = await readUsage(tx);
    const { sub } = await currentSubscription(tx);
    const limits = limitsFor(sub.plan, sub.customLimits);
    const limitBytes = (limits.storageGb + (sub.extraStorageGb ?? 0) + await addonStorageGb(tx)) * GB;
    const [ai] = await tx<{ generated: number; worked: number; transcripts: number; scenes: number; research: number }[]>`
      select (select count(*)::int from image_generations) as generated, (select count(*)::int from moodboard_image_edits) as worked,
             (select count(*)::int from transcripts) as transcripts, (select count(*)::int from scenes) as scenes,
             (select count(*)::int from research_notes) as research`;
    return {
      groups: LIB_GROUPS, folders,
      storage: { usedBytes: usage.storageBytes, limitBytes, plan: (await readPlanNames(tx))[sub.plan] },
      ai: ai ?? { generated: 0, worked: 0, transcripts: 0, scenes: 0, research: 0 },
    };
  }));

  app.get('/v1/library/folders/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const { key } = request.params as { key: string };
    const f = FOLDERS.find((x) => x.key === key);
    if (f === undefined) return reply.code(404).send({ error: 'There is no such folder.' });
    const params = f.list.includes('$1') ? [membership.userId] : [];
    const rows = await tx.unsafe<{ id: string; name: string; source: string; bytes: string | null; at: Date | null; href: string | null; picture?: string | null }[]>(f.list, params as never[]);
    return { folder: { key: f.key, name: f.name, group: f.group, icon: f.icon, hint: f.hint },
      files: rows.map((r) => ({ id: r.id, name: r.name, source: r.source, bytes: r.bytes === null ? null : Number(r.bytes), at: iso(r.at), href: r.href, picture: r.picture ?? null })) };
  }));

  app.get('/v1/library/saves', orgRoute(async ({ tx, request }) => {
    const area = (request.query as { area?: string }).area;
    const rows = await tx<Record<string, unknown>[]>`
      select s.id, s.area, s.folder, s.kind, s.ref_id, s.title, s.subtitle, s.price_minor::text, s.created_at,
             coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as saved_by
      from library_saves s join users u on u.id = s.saved_by
      where (${area ?? null}::text is null or s.area = ${area ?? null}) order by s.created_at desc, s.id desc`;
    const saves = rows.map((r) => ({ id: r['id'], area: r['area'], folder: r['folder'], kind: r['kind'], refId: r['ref_id'], title: r['title'],
      subtitle: r['subtitle'], priceMinor: num(r['price_minor']), savedAt: iso(r['created_at']), savedBy: r['saved_by'] }));
    const folders = [...new Set(saves.map((s) => s.folder as string))].map((name) => ({ name, items: saves.filter((s) => s.folder === name).length }));
    return { saves, folders };
  }));

  app.post('/v1/library/saves', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team keeps things in My Library.' });
    const b = obj(request.body);
    const kind = b['kind'];
    if (typeof kind !== 'string' || !(SAVE_KINDS as readonly string[]).includes(kind)) return reply.code(400).send({ error: `kind is one of ${SAVE_KINDS.join(', ')}` });
    const refId = b['refId'];
    if (typeof refId !== 'string' || !UUID.test(refId)) return reply.code(400).send({ error: 'Say what to save.' });
    const folder = words(b['folder'], 40);
    if (folder === null) return reply.code(400).send({ error: 'Choose a folder or name a new one (40 characters at most).' });
    const w = await savedWords(tx, kind as SaveKind, refId);
    if (w === null) return reply.code(404).send({ error: 'That is not something you can see, so it cannot be saved.' });
    const [row] = await tx<{ id: string }[]>`
      insert into library_saves (org_id, area, folder, kind, ref_id, title, subtitle, price_minor, saved_by)
      values (${membership.orgId}::uuid, ${AREA_OF[kind as SaveKind]}, ${folder}, ${kind}, ${refId}::uuid, ${w.title.slice(0, 200)},
              ${w.subtitle === null ? null : w.subtitle.slice(0, 200)}, ${w.priceMinor}, ${membership.userId}::uuid)
      on conflict (org_id, kind, ref_id) do update set folder = excluded.folder, title = excluded.title, subtitle = excluded.subtitle,
        price_minor = excluded.price_minor, saved_by = excluded.saved_by, created_at = now()
      returning id`;
    return reply.code(201).send({ id: row?.id, area: AREA_OF[kind as SaveKind], folder });
  }));

  app.delete('/v1/library/saves/:kind/:refId', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team keeps things in My Library.' });
    const { kind, refId } = request.params as { kind: string; refId: string };
    if (!UUID.test(refId)) return reply.code(404).send({ error: 'That is not saved.' });
    const gone = await tx`delete from library_saves where kind = ${kind} and ref_id = ${refId}::uuid returning id`;
    return gone.length === 0 ? reply.code(404).send({ error: 'That is not saved.' }) : reply.code(204).send(undefined);
  }));

  /* ── share to team (his "Send as a DM to") ── */
  // Who a person can send to: the studio's other members, by name and role, never an email.
  app.get('/v1/share/team', orgRoute(async ({ tx, membership }) => ({ members: (await orgMembers(tx)).filter((m) => m.id !== membership.userId) })));

  app.post('/v1/share', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const to = Array.isArray(b['to']) ? b['to'].filter((x): x is string => typeof x === 'string' && UUID.test(x)) : [];
    if (to.length === 0) return reply.code(400).send({ error: 'Pick at least one team member.' });
    const members = new Set((await orgMembers(tx)).map((m) => m.id));
    const strangers = to.filter((id) => !members.has(id));
    if (strangers.length > 0) return reply.code(400).send({ error: 'Share only with members of your studio.' });
    if (to.includes(membership.userId) && to.length === 1) return reply.code(400).send({ error: 'Pick somebody other than yourself.' });
    const title = words(b['title'], 160);
    if (title === null) return reply.code(400).send({ error: 'Say what you are sharing.' });
    const subtitle = b['subtitle'] === undefined || b['subtitle'] === null || b['subtitle'] === '' ? null : words(b['subtitle'], 200);
    const note = b['note'] === undefined || b['note'] === null || b['note'] === '' ? null : words(b['note'], 1500);
    const link = b['link'];
    // Only a page of the app: a share never carries somebody to an address it did not make.
    if (typeof link !== 'string' || !/^\/[A-Za-z0-9/_\-?=&.%:]{0,300}$/.test(link) || link.startsWith('//')) return reply.code(400).send({ error: 'A share links to a page of the studio.' });
    const [me] = await tx<{ name: string }[]>`select coalesce(nullif(btrim(display_name), ''), split_part(email, '@', 1)) as name from users where id = ${membership.userId}::uuid`;
    const sent = await notifyUsers(tx, membership, options.events, options.publicUrl, to, {
      kind: 'share', title: `${me?.name ?? 'A teammate'} shared “${title}” with you`,
      body: [subtitle, note].filter((x): x is string => x !== null).join('\n\n') || null, link,
    });
    return reply.code(201).send({ sent });
  }));

  /* ── the shop ── */
  app.get('/v1/shop/storefront', orgRoute(async ({ tx }) => {
    const [r] = await tx<{ v: { products: Record<string, unknown>[]; brands: Record<string, unknown>[] } }[]>`select app.shop_storefront() as v`;
    const products = r?.v.products ?? [];
    const ids = products.map((p) => p['id'] as string);
    const saves = ids.length === 0 ? [] : await tx<{ ref_id: string }[]>`select ref_id from library_saves where kind = 'shop_product' and ref_id = any(${ids}::uuid[])`;
    const saved = new Set(saves.map((s) => s.ref_id));
    // A product's pictures (0202), in order, each its stored picture's sha and a link to show it by; the first is the cover.
    return {
      products: products.map((p) => ({ ...p, pictures: pictureLinks(storage, p['pictures']), saved: saved.has(p['id'] as string) })),
      brands: r?.v.brands ?? [], payments: await paymentsState(tx, razorpay),
    };
  }));

  app.put('/v1/admin/cms/brands/:id/channel', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such brand.' });
    const b = obj(request.body);
    await tx`select set_config('app.request_ip', ${request.ip ?? ''}, true)`;
    const done = await viaDb(tx, reply, async (sp) => (await sp<{ v: unknown }[]>`
      select app.cms_brand_channel(${id}::uuid, ${typeof b['channel'] === 'string' ? b['channel'] : null}, ${typeof b['instagram'] === 'string' ? b['instagram'] : null}) as v`)[0]?.v);
    return isReply(done) ? done : { brand: done };
  }));

  /* ── plan a collection ── */
  app.get('/v1/projects/:id/collection-studio', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const [p] = UUID.test(id) ? await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid` : [];
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    const bd = await productionBreakdown(tx, id);
    const [loc] = bd.script === null ? [] : await tx<{ n: number }[]>`
      select count(distinct location)::int as n from scenes where script_id = ${bd.script.id}::uuid and location is not null`;
    const photos = await tx<{ character_id: string; photo_storage_key: string | null }[]>`
      select cp.character_id, cp.photo_storage_key from character_profiles cp join characters c on c.id = cp.character_id where c.project_id = ${id}::uuid`;
    const photoOf = new Map(photos.filter((x) => x.photo_storage_key !== null).map((x) => [x.character_id, storage.presignDownload(x.photo_storage_key ?? '').url]));
    const sceneCount = new Map<string, number>();
    for (const s of bd.scenes) for (const c of s.characterIds) sceneCount.set(c, (sceneCount.get(c) ?? 0) + 1);
    const studio: CollectionStudio = {
      scriptCount: bd.scriptCount, scenes: bd.scenes.length, locations: loc?.n ?? 0,
      characters: bd.characters.map((c) => ({ id: c.id, name: c.name, photoUrl: photoOf.get(c.id) ?? null, scenes: sceneCount.get(c.id) ?? 0 })),
      costumeChanges: bd.costumes.length,
    };
    return studio;
  }));

  app.get('/v1/projects/:id/collection-versions', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'production not found' });
    const rows = await tx<{ id: string; name: string; budget_minor: string | null; looks: unknown[]; created_at: Date; by: string }[]>`
      select v.id, v.name, v.budget_minor::text, v.looks, v.created_at, coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as by
      from collection_plan_versions v join users u on u.id = v.created_by where v.project_id = ${id}::uuid order by v.created_at desc, v.id desc`;
    return { versions: rows.map((r) => ({ id: r.id, name: r.name, budgetMinor: num(r.budget_minor), looks: r.looks, savedAt: iso(r.created_at), savedBy: r.by })) };
  }));

  app.post('/v1/projects/:id/collection-versions', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team plans a collection.' });
    const { id } = request.params as { id: string };
    const [p] = UUID.test(id) ? await tx<{ id: string; title: string }[]>`select id, title from projects where id = ${id}::uuid` : [];
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    const name = words(obj(request.body)['name'], 120);
    if (name === null) return reply.code(400).send({ error: 'Name the collection (120 characters at most).' });
    // The copy is the looks as the database holds them now, never what the page sent.
    const looks = await tx<Record<string, unknown>[]>`
      select c.canonical_name as character, l.scene, l.description, l.garments, l.cost_minor::text as cost_minor, l.status
      from collection_looks l left join characters c on c.id = l.character_id where l.project_id = ${id}::uuid order by l.position, l.id`;
    if (looks.length === 0) return reply.code(409).send({ error: 'Plan a look first: a saved collection holds its looks.' });
    const [plan] = await tx<{ budget_minor: string | null }[]>`select budget_minor::text from collection_plans where project_id = ${id}::uuid`;
    const snapshot = looks.map((l) => ({ character: l['character'] ?? null, scene: l['scene'] ?? null, description: l['description'] ?? null,
      garments: l['garments'], costMinor: Number(l['cost_minor']), status: l['status'] }));
    const done = await viaDb(tx, reply, async (sp) => (await sp<{ id: string }[]>`
      insert into collection_plan_versions (org_id, project_id, name, budget_minor, looks, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${name}, ${plan?.budget_minor ?? null}, ${sp.json(snapshot as never)}, ${membership.userId}::uuid) returning id`)[0]?.id ?? '');
    return isReply(done) ? done : reply.code(201).send({ id: done, name, looks: snapshot.length });
  }));

  app.delete('/v1/collection-versions/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team plans a collection.' });
    const { id } = request.params as { id: string };
    const gone = UUID.test(id) ? await viaDb(tx, reply, async (sp) => sp`delete from collection_plan_versions where id = ${id}::uuid returning id`) : [];
    if (isReply(gone)) return gone;
    return gone.length === 0 ? reply.code(404).send({ error: 'There is no such saved collection.' }) : reply.code(204).send(undefined);
  }));

  /* ── Pinterest mood board: a pin's remark and its place in the plan ── */
  app.put('/v1/reference-board-items/:id/remark', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team writes on its boards.' });
    const { id } = request.params as { id: string };
    const raw = obj(request.body)['remark'];
    const remark = raw === null || raw === '' || (typeof raw === 'string' && raw.trim() === '') ? null : words(raw, 1000);
    if (raw !== null && raw !== '' && !(typeof raw === 'string' && raw.trim() === '') && remark === null) return reply.code(400).send({ error: 'A remark is 1,000 characters at most.' });
    const [r] = UUID.test(id) ? await tx<{ id: string }[]>`update reference_board_items set remark = ${remark}, updated_at = now() where id = ${id}::uuid returning id` : [];
    return r === undefined ? reply.code(404).send({ error: 'That pin is not on your boards.' }) : { id, remark };
  }));

  app.post('/v1/reference-board-items/:id/plan', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team writes on its boards.' });
    const { id } = request.params as { id: string };
    const [pin] = UUID.test(id) ? await tx<{ board_id: string; plan_slot: number | null }[]>`
      select board_id, plan_slot from reference_board_items where id = ${id}::uuid` : [];
    if (pin === undefined) return reply.code(404).send({ error: 'That pin is not on your boards.' });
    if (pin.plan_slot !== null) return { id, planSlot: pin.plan_slot };
    // The board is locked so two pushes at once do not take the same place.
    await tx`select id from reference_boards where id = ${pin.board_id}::uuid for update`;
    const taken = await tx<{ plan_slot: number }[]>`select plan_slot from reference_board_items where board_id = ${pin.board_id}::uuid and plan_slot is not null`;
    const free = [1, 2, 3, 4].find((s) => !taken.some((t) => t.plan_slot === s));
    if (free === undefined) return reply.code(409).send({ error: 'Your plan holds four images. Take one out first.' });
    await tx`update reference_board_items set plan_slot = ${free}, updated_at = now() where id = ${id}::uuid`;
    return { id, planSlot: free };
  }));

  app.delete('/v1/reference-board-items/:id/plan', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team writes on its boards.' });
    const { id } = request.params as { id: string };
    const [r] = UUID.test(id) ? await tx<{ id: string }[]>`update reference_board_items set plan_slot = null, updated_at = now() where id = ${id}::uuid returning id` : [];
    return r === undefined ? reply.code(404).send({ error: 'That pin is not on your boards.' }) : { id, planSlot: null };
  }));
}
