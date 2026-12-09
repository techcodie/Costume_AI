/**
 * SIR'S 7 DECEMBER WISH LIST — "heart anything in the shop, marketplace or gigs. Your wish list gathers it with a
 * running total" (0186).
 *
 *   GET  /v1/wishlist         every hearted thing, one list: the studio's saved products (library_saves, area
 *                             'products') and this person's saved gigs (gig_saves); each with its price read LIVE from
 *                             the thing, the running total, and the productions it can move to
 *   POST /v1/wishlist/move    {projectId, month, keys}: his "Move it to the project" — each item becomes one row of
 *                             the production's Miscellaneous budget (budget_misc), at most once per production
 *
 * Un-hearting stays where it already is (DELETE /v1/library/saves/:kind/:refId, DELETE /v1/gigs/:id/save).
 *
 * ── AN ITEM IS ADDRESSED BY WHAT IT IS ──
 *
 * An item's key is `<kind>:<the thing's own id>` — never a list position and never the save row's id, which changes
 * when somebody un-hearts and hearts again. The budget row carries the same identity (`wish:<kind>:<id>`, 0186), so
 * "already in the budget" is a fact about the fabric, not about a click.
 *
 * ── PRICES ──
 *
 * A price is read from the thing every time (a seller can change it after the heart). What it MEANS is said, not
 * guessed:
 *   each     a price to buy one: a listing for sale, a shop product
 *   from     a starting price for one piece: a design customization ("from ₹X per piece")
 *   per_day  a rental's day rate: shown, never added to a total, never moved (how many days is not known)
 *   none     no price at all: a gig, whose pay is words ("₹2,500 a day, negotiable") — COUNTED and shown as no
 *            price, never added as zero
 * An item whose thing is sold, withdrawn, hidden, closed or gone is shown as such and left out of the total.
 * The total is summed here, per currency, so the page never adds money up itself.
 */
import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { NO_CURRENCY, currencyOf, draftOf, refuseLocked } from './budget-workspace.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The four product kinds 0186's source key may name, and a gig, which has no price and never moves. */
const PRODUCT_KINDS = ['listing', 'public_listing', 'shop_product', 'design_product'] as const;
type ProductKind = (typeof PRODUCT_KINDS)[number];
export type WishKind = ProductKind | 'gig';
export type PriceKind = 'each' | 'from' | 'per_day' | 'none';

export interface Money { currency: string; minor: number }
export interface WishItem {
  /** `<kind>:<the thing's own id>` — the item's identity, here and in a budget row's source key. */
  key: string;
  kind: WishKind;
  refId: string;
  /** Where it was hearted, in his words. */
  from: 'Marketplace' | 'Shop' | 'Design customizations' | 'Freelance gigs';
  title: string;
  seller: string | null;
  price: { kind: PriceKind; minor: number | null; currency: string | null; words: string | null };
  /** False when the thing is sold, withdrawn, hidden, closed or no longer there; `status` says which. */
  available: boolean;
  status: string | null;
  savedAt: string;
  savedBy: string | null;
  href: string;
  /** The productions whose budget already holds it (0186). */
  inBudgets: { projectId: string; title: string }[];
}
export interface WishList {
  items: WishItem[];
  total: {
    /** Summed per currency: the available items with a price to buy (each, or from). */
    totals: Money[];
    count: number; priced: number; noPrice: number; perDay: number; gone: number;
    /** How many of the priced are starting prices — the total is then "from". */
    fromPrices: number;
  };
  projects: { id: string; title: string; months: number | null }[];
  canWrite: boolean;
}

const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());
const words = (v: string | null | undefined): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/** A listing's price, by its offer (0168, 0178): rent is a day rate; rent-and-sell buys at the sale price. */
function listingPrice(offer: string, priceMinor: number, saleMinor: number | null, currency: string): WishItem['price'] {
  if (offer === 'sell') return { kind: 'each', minor: priceMinor, currency, words: null };
  if (offer === 'both' && saleMinor !== null) return { kind: 'each', minor: saleMinor, currency, words: null };
  return { kind: 'per_day', minor: priceMinor, currency, words: null };
}

const LISTING_STATUS: Record<string, string> = { draft: 'Not listed yet', sold: 'Sold', withdrawn: 'Withdrawn' };

/** The whole list, read from the saves and, for each, from the thing itself. */
export async function readWishList(tx: OrgTx, m: Membership): Promise<WishList> {
  const saves = await tx<{ kind: ProductKind; ref_id: string; title: string; created_at: Date; saved_by: string | null }[]>`
    select s.kind, s.ref_id, s.title, s.created_at, coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as saved_by
    from library_saves s left join users u on u.id = s.saved_by
    where s.area = 'products' and s.kind in ('listing', 'public_listing', 'shop_product', 'design_product')
    order by s.created_at desc, s.id desc`;
  const gigs = await tx<{ public_lead_id: string; created_at: Date }[]>`
    select public_lead_id, created_at from gig_saves where user_id = ${m.userId}::uuid order by created_at desc, id desc`;
  const idsOf = (k: ProductKind): string[] => saves.filter((s) => s.kind === k).map((s) => s.ref_id);

  const listings = idsOf('listing').length === 0 ? [] : await tx<{
    id: string; title: string; status: string; offer: string; price_minor: string; sale_price_minor: string | null; currency: string; seller: string | null;
  }[]>`
    select l.id, l.title, l.status, l.offer, l.price_minor::text, l.sale_price_minor::text, l.currency,
           coalesce(nullif(btrim(l.shop_name), ''), nullif(btrim(o.printed_name), ''), o.name) as seller
    from market_listings l join orgs o on o.id = l.org_id where l.id = any(${idsOf('listing')}::uuid[])`;
  const publics = idsOf('public_listing').length === 0 ? [] : await tx<{
    id: string; title: string; hidden: boolean; offer: string; price_minor: string; sale_price_minor: string | null; currency: string; seller: string;
  }[]>`
    select id, title, hidden_at is not null as hidden, offer, price_minor::text, sale_price_minor::text, currency,
           coalesce(nullif(btrim(shop_name), ''), poster_name) as seller
    from public_listings where id = any(${idsOf('public_listing')}::uuid[])`;
  const [shop] = idsOf('shop_product').length === 0 ? [] : await tx<{ v: { products: { id: string; name: string; brand: string; priceMinor: number }[] } }[]>`
    select app.shop_storefront() as v`;
  const [designs] = idsOf('design_product').length === 0 ? [] : await tx<{ v: { id: string; title: string; price: number }[] }[]>`
    select app.our_customizables() as v`;
  const leads = gigs.length === 0 ? [] : await tx<{
    id: string; title: string; role: string | null; status: string; hidden: boolean; budget_text: string | null; poster_name: string;
  }[]>`
    select id, title, role, status, hidden_at is not null as hidden, budget_text, poster_name
    from public_leads where id = any(${gigs.map((g) => g.public_lead_id)}::uuid[])`;

  const keys = [...saves.map((s) => `wish:${s.kind}:${s.ref_id}`)];
  const placed = keys.length === 0 ? [] : await tx<{ source_key: string; project_id: string; title: string }[]>`
    select distinct m.source_key, m.project_id, p.title from budget_misc m join projects p on p.id = m.project_id
    where m.source_key = any(${keys}) order by p.title, m.project_id`;
  const inBudgets = (kind: WishKind, id: string): WishItem['inBudgets'] =>
    placed.filter((r) => r.source_key === `wish:${kind}:${id}`).map((r) => ({ projectId: r.project_id, title: r.title }));

  const items: WishItem[] = [];
  for (const s of saves) {
    const base = { key: `${s.kind}:${s.ref_id}`, kind: s.kind, refId: s.ref_id, savedAt: iso(s.created_at), savedBy: s.saved_by,
      inBudgets: inBudgets(s.kind, s.ref_id) };
    // The title the save kept is the fallback only when the thing itself is gone: it is what the person hearted.
    const gone = { available: false, status: 'No longer there', seller: null, price: { kind: 'none' as const, minor: null, currency: null, words: null } };
    if (s.kind === 'listing') {
      const l = listings.find((x) => x.id === s.ref_id);
      items.push({ ...base, from: 'Marketplace', href: '/marketplace', title: l?.title ?? s.title,
        ...(l === undefined ? gone : {
          available: l.status === 'listed', status: LISTING_STATUS[l.status] ?? null, seller: l.seller,
          price: listingPrice(l.offer, Number(l.price_minor), l.sale_price_minor === null ? null : Number(l.sale_price_minor), l.currency),
        }) });
    } else if (s.kind === 'public_listing') {
      const l = publics.find((x) => x.id === s.ref_id);
      items.push({ ...base, from: 'Marketplace', href: '/marketplace?view=browse', title: l?.title ?? s.title,
        ...(l === undefined ? gone : {
          available: !l.hidden, status: l.hidden ? 'No longer listed' : null, seller: l.seller,
          price: listingPrice(l.offer, Number(l.price_minor), l.sale_price_minor === null ? null : Number(l.sale_price_minor), l.currency),
        }) });
    } else if (s.kind === 'shop_product') {
      const p = (shop?.v.products ?? []).find((x) => x.id === s.ref_id);
      // The Shop sells in rupees: 0178's products carry paise and no currency column.
      items.push({ ...base, from: 'Shop', href: '/shop', title: p?.name ?? s.title,
        ...(p === undefined ? gone : { available: true, status: null, seller: p.brand, price: { kind: 'each', minor: p.priceMinor, currency: 'INR', words: null } }) });
    } else {
      const d = (designs?.v ?? []).find((x) => x.id === s.ref_id);
      // A design customization is priced "from ₹X per piece" in whole rupees (0180), or Free at nought — its own page's words.
      items.push({ ...base, from: 'Design customizations', href: '/designer/styling', title: d?.title ?? s.title,
        ...(d === undefined ? gone : { available: true, status: null, seller: null,
          price: { kind: d.price > 0 ? 'from' : 'each', minor: d.price * 100, currency: 'INR', words: null } }) });
    }
  }
  for (const g of gigs) {
    const l = leads.find((x) => x.id === g.public_lead_id);
    items.push({
      key: `gig:${g.public_lead_id}`, kind: 'gig', refId: g.public_lead_id, from: 'Freelance gigs', href: '/gigs',
      title: l === undefined ? 'A gig no longer on the board' : words(l.role) === null ? l.title : `${l.role} · ${l.title}`,
      seller: l?.poster_name ?? null,
      price: { kind: 'none', minor: null, currency: null, words: words(l?.budget_text) },
      available: l !== undefined && l.status === 'open' && !l.hidden,
      status: l === undefined ? 'No longer there' : l.hidden ? 'No longer listed' : l.status === 'open' ? null : 'Closed',
      savedAt: iso(g.created_at), savedBy: null, inBudgets: [],
    });
  }
  items.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : a.key < b.key ? -1 : 1));

  const by = new Map<string, number>();
  let priced = 0, noPrice = 0, perDay = 0, gone = 0, fromPrices = 0;
  for (const i of items) {
    if (!i.available) { gone += 1; continue; }
    if (i.price.kind === 'none' || i.price.minor === null || i.price.currency === null) { noPrice += 1; continue; }
    if (i.price.kind === 'per_day') { perDay += 1; continue; }
    priced += 1;
    if (i.price.kind === 'from') fromPrices += 1;
    by.set(i.price.currency, (by.get(i.price.currency) ?? 0) + i.price.minor);
  }
  const totals = [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([currency, minor]) => ({ currency, minor }));

  const projects = await tx<{ id: string; title: string; months: number | null }[]>`
    select p.id, p.title, s.months from projects p left join budget_settings s on s.project_id = p.id
    where p.archived_at is null order by lower(p.title), p.id`;
  return { items, total: { totals, count: items.length, priced, noPrice, perDay, gone, fromPrices }, projects, canWrite: writer(m) };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function registerWishList(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/wishlist', orgRoute(async ({ tx, membership }) => readWishList(tx, membership)));

  app.post('/v1/wishlist/move', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'A viewer reads the wish list; moving into a budget is for the team.' });
    const b = (request.body !== null && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
    const projectId = b['projectId'];
    if (typeof projectId !== 'string' || !UUID.test(projectId)) return reply.code(400).send({ error: 'Pick the production to move it to.' });
    const month = b['month'];
    if (typeof month !== 'number' || !Number.isInteger(month) || month < 1 || month > 36) {
      return reply.code(400).send({ error: 'Pick the month of the production it belongs to, from 1 to 36.' });
    }
    const keys = Array.isArray(b['keys']) ? [...new Set(b['keys'].filter((k): k is string => typeof k === 'string'))] : [];
    if (keys.length === 0 || keys.length > 200) return reply.code(400).send({ error: 'Pick what to move, up to 200 items at a time.' });

    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'That production is not this studio’s.' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const currency = await currencyOf(tx, projectId, d.scriptId);
    if (currency === null) return reply.code(409).send(NO_CURRENCY);
    const [project] = await tx<{ title: string }[]>`select title from projects where id = ${projectId}::uuid`;
    if (project === undefined) throw new Error('impossible: draftOf read this production in this request');

    // Re-read here, never trusted from the page: the price is the thing's price NOW.
    const list = await readWishList(tx, membership);
    const byKey = new Map(list.items.map((i) => [i.key, i]));
    let added = 0, already = 0;
    const skipped = { notSaved: 0, gone: 0, noPrice: 0, perDay: 0, otherCurrency: 0 };
    for (const key of keys) {
      const item = byKey.get(key);
      if (item === undefined) { skipped.notSaved += 1; continue; }
      if (!item.available) { skipped.gone += 1; continue; }
      if (item.kind === 'gig' || item.price.kind === 'none' || item.price.minor === null || item.price.currency === null) { skipped.noPrice += 1; continue; }
      if (item.price.kind === 'per_day') { skipped.perDay += 1; continue; }
      if (item.price.currency !== currency) { skipped.otherCurrency += 1; continue; }
      const description = (item.price.kind === 'from' ? `${item.title} (from price, one piece)` : item.title).slice(0, 200);
      const vendor = item.seller === null ? null : item.seller.slice(0, 200);
      // 0186's unique index is the guarantee: a second move of the same thing to the same production inserts nothing.
      const rows = await tx<{ id: string }[]>`
        insert into budget_misc (org_id, project_id, month, category, description, vendor, amount_minor, currency, created_by, source_key)
        values (${membership.orgId}::uuid, ${projectId}::uuid, ${month}, 'other', ${description}, ${vendor}, ${item.price.minor}, ${currency},
                ${membership.userId}::uuid, ${`wish:${item.kind}:${item.refId}`})
        on conflict (project_id, source_key) where source_key is not null do nothing
        returning id`;
      if (rows.length === 1) added += 1; else already += 1;
    }

    const why: string[] = [];
    if (already > 0) why.push(`${plural(already, 'was', 'were')} already in it`);
    if (skipped.noPrice > 0) why.push(`${plural(skipped.noPrice, 'has', 'have')} no price`);
    if (skipped.perDay > 0) why.push(`${plural(skipped.perDay, 'is a rental', 'are rentals')} priced by the day`);
    if (skipped.otherCurrency > 0) why.push(`${plural(skipped.otherCurrency, 'is', 'are')} priced in another currency than ${currency}`);
    if (skipped.gone > 0) why.push(`${plural(skipped.gone, 'is', 'are')} no longer for sale`);
    if (skipped.notSaved > 0) why.push(`${plural(skipped.notSaved, 'is', 'are')} no longer on the wish list`);
    const said = `${plural(added, 'item', 'items')} added to ${project.title} budget.${why.length === 0 ? '' : ` ${why.join('; ').replace(/^./, (c) => c.toUpperCase())}.`}`;
    return { added, already, skipped, project: { id: projectId, title: project.title, currency }, said, list: await readWishList(tx, membership) };
  }));
}
