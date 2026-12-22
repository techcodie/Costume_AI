/**
 * SIR'S 7 DECEMBER STUDIO, COMMERCE (0178) over HTTP: a rental booking's money
 * and dates, the overlaps refused, who may answer and withdraw; a listing's new
 * words; messages and offers; My Library's counts against the rows this test
 * wrote, and its saved items; Share to team; the Shop's sellers; saved
 * collections; a pin's remark and its place in the plan. Every refusal is
 * checked by its sentence, every write by the row it left.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { GB, limitsFor } from '../src/billing/plans.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c701';
const OTHER = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c702';
const THIRD = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c703';
type Who = 'seller' | 'teammate' | 'viewer' | 'renter' | 'renter2' | 'stranger';
const ORG_OF: Record<Who, string> = { seller: ORG, teammate: ORG, viewer: ORG, renter: OTHER, renter2: OTHER, stranger: THIRD };

let app: FastifyInstance;
let owner: postgres.Sql;
const users = {} as Record<Who, string>;
const ids: Record<string, string> = {};
let today = '';

const headers = (who: Who) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': ORG_OF[who] });
const call = (who: Who, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: headers(who), ...(payload === undefined ? {} : { payload: payload as object }) });
const day = (offset: number): string => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Kalakar Costumes'], [OTHER, 'Moonrise Studios'], [THIRD, 'Third Reel']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const who of Object.keys(ORG_OF) as Who[]) {
    const [u] = await owner<{ id: string }[]>`insert into users (email, display_name) values (${`commerce-${who}@studio.test`}, ${`Person ${who}`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_OF[who]}, ${users[who]}::uuid, ${who === 'viewer' ? 'viewer' : 'designer'})`;
  }
  const [t] = await owner<{ d: string }[]>`select to_char(app.cms_today(), 'YYYY-MM-DD') as d`;
  today = t?.d ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

/** A listed piece of the seller's, published to the marketplace; returns [listing id, public id]. */
async function listAndPublish(body: Record<string, unknown>): Promise<[string, string]> {
  const r = await call('seller', 'POST', '/v1/market/listings', { currency: 'INR', category: 'period', status: 'listed', ...body });
  expect(r.statusCode, r.body).toBe(201);
  const id = (r.json() as { listing: { id: string } }).listing.id;
  const p = await call('seller', 'POST', `/v1/market/listings/${id}/publish`);
  expect(p.statusCode, p.body).toBe(200);
  return [id, (p.json() as { publicId: string }).publicId];
}

describe('a listing says what his List an item asks', () => {
  it('keeps rent-and-sell with both prices, its condition, era, pieces, past use and the seller’s page', async () => {
    const [id, pub] = await listAndPublish({ title: 'Officer greatcoat', offer: 'both', priceMinor: 150000, salePriceMinor: 2600000, depositMinor: 800000,
      condition: 'worn_in', era: '1940s', pieces: 3, pastUse: 'Feature film, 2024', sellerKind: 'rental_house', shopName: 'Kalakar Costumes',
      instagram: '@kalakar.costumes', website: 'https://kalakar.example', city: 'Pune', sizes: ['L'], category: 'uniforms' });
    ids['both'] = id;
    ids['bothPub'] = pub;
    const [row] = await owner<Record<string, unknown>[]>`select offer, sale_price_minor::int, deposit_minor::int, condition, era, pieces, past_use, seller_kind,
      shop_name, instagram, category from market_listings where id = ${id}::uuid`;
    // The @ is the person's, not part of the handle.
    expect(row).toEqual({ offer: 'both', sale_price_minor: 2600000, deposit_minor: 800000, condition: 'worn_in', era: '1940s', pieces: 3,
      past_use: 'Feature film, 2024', seller_kind: 'rental_house', shop_name: 'Kalakar Costumes', instagram: 'kalakar.costumes', category: 'uniforms' });
    const [copy] = await owner<Record<string, unknown>[]>`select offer, sale_price_minor::int, deposit_minor::int, shop_name from public_listings where id = ${pub}::uuid`;
    expect(copy).toEqual({ offer: 'both', sale_price_minor: 2600000, deposit_minor: 800000, shop_name: 'Kalakar Costumes' });
  });

  it('refuses rent-and-sell without its sale price, and a deposit on a piece only for sale, by sentence', async () => {
    const both = await call('seller', 'POST', '/v1/market/listings', { currency: 'INR', category: 'period', title: 'Cape', offer: 'both', priceMinor: 1000 });
    expect(both.statusCode).toBe(400);
    expect(both.json()).toEqual({ error: 'Add a sale price: a piece to rent and to buy has both.' });
    const sell = await call('seller', 'POST', '/v1/market/listings', { currency: 'INR', category: 'period', title: 'Cape', offer: 'sell', priceMinor: 1000, depositMinor: 500 });
    expect(sell.statusCode).toBe(400);
    expect(sell.json()).toEqual({ error: 'A deposit is held on a rental; a piece only for sale has none.' });
  });

  it('another studio sees the published copy with its words; it does not see a draft', async () => {
    const draft = await call('seller', 'POST', '/v1/market/listings', { currency: 'INR', category: 'period', title: 'Unfinished cape', priceMinor: 1000 });
    expect(draft.statusCode).toBe(201);
    const r = await call('renter', 'GET', '/v1/market/board');
    expect(r.statusCode, r.body).toBe(200);
    const listings = (r.json() as { listings: { key: string; title: string; depositMinor: number | null; sellerName: string; instagram: string | null; mine: boolean }[] }).listings;
    const seen = listings.find((l) => l.key === `pub.${ids['bothPub'] ?? ''}`);
    expect(seen).toMatchObject({ title: 'Officer greatcoat', depositMinor: 800000, sellerName: 'Kalakar Costumes', instagram: 'kalakar.costumes', mine: false });
    expect(listings.some((l) => l.title === 'Unfinished cape')).toBe(false);
  });
});

describe('a rental booking', () => {
  let rules: { minDays: number; coverPercent: number; freeCancelHours: number };
  beforeAll(async () => {
    const r = await call('renter', 'GET', '/v1/market/rules');
    rules = (r.json() as { rules: typeof rules }).rules;
    const [rent, rentPub] = await listAndPublish({ title: 'Mughal court angarkha', offer: 'rent', priceMinor: 223000, depositMinor: 900000, category: 'royal' });
    ids['rent'] = rent;
    ids['rentPub'] = rentPub;
  });

  it('is priced by the database from the listing’s day rate and deposit and the stated cover rate', async () => {
    expect(rules).toMatchObject({ minDays: 2, coverPercent: 6 });
    const r = await call('renter', 'POST', '/v1/market/bookings', { key: `pub.${ids['rentPub'] ?? ''}`, startsOn: day(10), endsOn: day(12), cover: true, message: 'For a three-day shoot.' });
    expect(r.statusCode, r.body).toBe(201);
    const b = (r.json() as { booking: Record<string, unknown> }).booking;
    const fee = 3 * 223000;
    const cover = Math.round((fee * rules.coverPercent) / 100);
    expect(b).toMatchObject({ days: 3, dayRateMinor: 223000, depositMinor: 900000, feeMinor: fee, cover: true, coverMinor: cover, totalMinor: fee + cover + 900000, status: 'requested' });
    ids['firstBooking'] = b['id'] as string;
    const [row] = await owner<{ n: number }[]>`select count(*)::int as n from listing_bookings where listing_id = ${ids['rent'] ?? ''}::uuid and booker_org_id = ${OTHER}::uuid`;
    expect(row?.n).toBe(1);
  });

  it('refuses one day, a past date, the seller’s own listing, a piece only for sale, and one without a deposit', async () => {
    const one = await call('renter', 'POST', '/v1/market/bookings', { key: `pub.${ids['rentPub'] ?? ''}`, startsOn: day(20), endsOn: day(20) });
    expect(one.json()).toEqual({ error: 'Minimum rental is 2 days.' });
    expect(one.statusCode).toBe(400);
    const past = await call('renter', 'POST', '/v1/market/bookings', { key: `pub.${ids['rentPub'] ?? ''}`, startsOn: day(-3), endsOn: day(-1) });
    expect(past.json()).toEqual({ error: 'Pick dates from today on.' });
    const mine = await call('seller', 'POST', '/v1/market/bookings', { key: `own.${ids['rent'] ?? ''}`, startsOn: day(30), endsOn: day(31) });
    expect(mine.json()).toEqual({ error: 'This is your own listing.' });
    const [, salePub] = await listAndPublish({ title: 'Victorian bustle gown', offer: 'sell', priceMinor: 1950000 });
    const sale = await call('renter', 'POST', '/v1/market/bookings', { key: `pub.${salePub}`, startsOn: day(30), endsOn: day(31) });
    expect(sale.json()).toEqual({ error: 'This piece is for sale, not for rent.' });
    const [, noDepositPub] = await listAndPublish({ title: 'Peshwa pagdi', offer: 'rent', priceMinor: 50000 });
    const noDeposit = await call('renter', 'POST', '/v1/market/bookings', { key: `pub.${noDepositPub}`, startsOn: day(30), endsOn: day(31) });
    expect(noDeposit.json()).toEqual({ error: 'The owner has not set a refundable deposit yet, so it cannot be booked.' });
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from listing_bookings`;
    expect(n?.n).toBe(1);
  });

  it('only the seller answers it; accepted dates are booked for everyone, and an overlapping request or acceptance is refused', async () => {
    const id = ids['firstBooking'] ?? '';
    // Somebody in a second studio asks for overlapping days before the first is answered: that is allowed while nothing is accepted.
    const second = await call('renter2', 'POST', '/v1/market/bookings', { key: `pub.${ids['rentPub'] ?? ''}`, startsOn: day(11), endsOn: day(14) });
    expect(second.statusCode, second.body).toBe(201);
    const secondId = (second.json() as { booking: { id: string } }).booking.id;
    const notSeller = await call('teammate', 'POST', `/v1/market/bookings/${id}/decide`, { accept: true });
    expect(notSeller.statusCode).toBe(403);
    expect(notSeller.json()).toEqual({ error: "Only the listing's seller answers its bookings." });
    const ok = await call('seller', 'POST', `/v1/market/bookings/${id}/decide`, { accept: true });
    expect(ok.statusCode, ok.body).toBe(200);
    expect((ok.json() as { booking: { status: string } }).booking.status).toBe('accepted');
    // The second request now overlaps accepted days: accepting it is refused, and so is a new one.
    const clash = await call('seller', 'POST', `/v1/market/bookings/${secondId}/decide`, { accept: true });
    expect(clash.statusCode).toBe(409);
    expect(clash.json()).toEqual({ error: 'Those dates are already booked.' });
    const late = await call('stranger', 'POST', '/v1/market/bookings', { key: `pub.${ids['rentPub'] ?? ''}`, startsOn: day(12), endsOn: day(13) });
    expect(late.statusCode).toBe(409);
    expect(late.json()).toEqual({ error: 'Those dates are already booked.' });
    // Every studio that opens the listing reads the booked days, and nothing about who booked them.
    const open = await call('stranger', 'GET', `/v1/market/board/pub.${ids['rentPub'] ?? ''}`);
    expect(open.statusCode, open.body).toBe(200);
    expect((open.json() as { booked: unknown[] }).booked).toEqual([{ startsOn: day(10), endsOn: day(12) }]);
    // Days after the booking are free: a request for them goes in.
    const after = await call('stranger', 'POST', '/v1/market/bookings', { key: `pub.${ids['rentPub'] ?? ''}`, startsOn: day(13), endsOn: day(15) });
    expect(after.statusCode, after.body).toBe(201);
    const [states] = await owner<{ accepted: number; requested: number }[]>`select count(*) filter (where status = 'accepted')::int as accepted,
      count(*) filter (where status = 'requested')::int as requested from listing_bookings where listing_id = ${ids['rent'] ?? ''}::uuid`;
    expect(states).toEqual({ accepted: 1, requested: 2 });
  });

  it('each party reads its own: the asker what it asked, the seller what was asked of its listing, a third studio nothing', async () => {
    const renter = (await call('renter', 'GET', '/v1/market/bookings')).json() as { asked: { id: string }[]; received: unknown[] };
    expect(renter.asked.map((b) => b.id)).toEqual([ids['firstBooking']]);
    expect(renter.received).toEqual([]);
    const seller = (await call('seller', 'GET', '/v1/market/bookings')).json() as { asked: unknown[]; received: { bookerStudio: string }[] };
    expect(seller.asked).toEqual([]);
    expect(seller.received).toHaveLength(3);
    expect(seller.received.map((b) => b.bookerStudio).sort()).toEqual(['Moonrise Studios', 'Moonrise Studios', 'Third Reel']);
    const teammate = (await call('teammate', 'GET', '/v1/market/bookings')).json() as { asked: unknown[]; received: unknown[] };
    expect(teammate).toEqual({ asked: [], received: [] });
  });

  it('the asker withdraws a request; an accepted booking inside the free-cancellation window is refused by sentence', async () => {
    const [soonId, soonPub] = await listAndPublish({ title: 'Nawabi sherwani', offer: 'rent', priceMinor: 120000, depositMinor: 500000 });
    void soonId;
    const soon = await call('renter', 'POST', '/v1/market/bookings', { key: `pub.${soonPub}`, startsOn: day(1), endsOn: day(2) });
    expect(soon.statusCode, soon.body).toBe(201);
    const soonBooking = (soon.json() as { booking: { id: string } }).booking.id;
    await call('seller', 'POST', `/v1/market/bookings/${soonBooking}/decide`, { accept: true });
    const tooLate = await call('renter', 'POST', `/v1/market/bookings/${soonBooking}/cancel`);
    expect(tooLate.statusCode).toBe(400);
    expect(tooLate.json()).toEqual({ error: `Free cancellation ends ${rules.freeCancelHours} hours before the start date. Message the owner to cancel.` });
    const notYours = await call('renter2', 'POST', `/v1/market/bookings/${ids['firstBooking'] ?? ''}/cancel`);
    expect(notYours.statusCode).toBe(404);
    const ok = await call('renter', 'POST', `/v1/market/bookings/${ids['firstBooking'] ?? ''}/cancel`);
    expect(ok.statusCode, ok.body).toBe(200);
    const [row] = await owner<{ status: string }[]>`select status from listing_bookings where id = ${ids['firstBooking'] ?? ''}::uuid`;
    expect(row?.status).toBe('cancelled');
  });
});

describe('messages and offers to a seller', () => {
  it('a message and an offer reach the other studio as enquiries of those kinds; the offer carries its amount', async () => {
    const m = await call('renter', 'POST', `/v1/market/board/pub.${ids['bothPub'] ?? ''}/enquiries`, { kind: 'message', message: 'Is the hem original?' });
    expect(m.statusCode, m.body).toBe(201);
    const o = await call('renter', 'POST', `/v1/market/board/pub.${ids['bothPub'] ?? ''}/enquiries`, { kind: 'offer', offerMinor: 2200000, message: 'Cash on pickup.' });
    expect(o.statusCode, o.body).toBe(201);
    const rows = await owner<{ kind: string; message: string; poster_org_id: string }[]>`
      select kind, message, poster_org_id from listing_enquiries where enquirer_org_id = ${OTHER}::uuid order by created_at, id`;
    expect(rows).toEqual([
      { kind: 'message', message: 'Is the hem original?', poster_org_id: ORG },
      { kind: 'offer', message: 'Offer: ₹22,000\n\nCash on pickup.', poster_org_id: ORG },
    ]);
    const empty = await call('renter', 'POST', `/v1/market/board/pub.${ids['bothPub'] ?? ''}/enquiries`, { kind: 'message', message: '  ' });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toEqual({ error: 'Write your message.' });
  });
});

describe('My Library', () => {
  it('counts each folder from its rows, and storage against the plan’s limit', async () => {
    for (const [name, size] of [['fit_sheet.pdf', 120_000], ['swatch.png', 30_000]] as const) {
      const sha = `${name.length}`.padStart(64, 'a');
      await owner`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${ORG}, 'document', ${`orgs/${ORG}/org/${sha}${size}`}, ${sha}, ${size}, 'application/pdf', ${name}, ${users.seller}::uuid)`;
    }
    const r = await call('seller', 'GET', '/v1/library/overview');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { folders: { key: string; files: number; bytes: number | null; recent: string[] }[]; storage: { usedBytes: number; limitBytes: number } };
    const uploads = body.folders.find((f) => f.key === 'uploads');
    expect(uploads).toMatchObject({ files: 2, bytes: 150_000, recent: ['swatch.png', 'fit_sheet.pdf'] });
    // A table that records no size answers no size, never 0.
    expect(body.folders.find((f) => f.key === 'leads')).toMatchObject({ files: 0, bytes: null });
    const [usage] = await owner<{ b: string }[]>`select storage_bytes::text as b from org_usage where org_id = ${ORG}::uuid`;
    expect(body.storage.usedBytes).toBe(Number(usage?.b));
    const [sub] = await owner<{ plan: string }[]>`select plan from subscriptions where org_id = ${ORG}::uuid`;
    expect(body.storage.limitBytes).toBe(limitsFor((sub?.plan ?? 'plus') as Parameters<typeof limitsFor>[0], null).storageGb * GB);
    const other = (await call('renter', 'GET', '/v1/library/overview')).json() as typeof body;
    expect(other.folders.find((f) => f.key === 'uploads')).toMatchObject({ files: 0 });
  });

  it('keeps the Fashion law library’s work in its own folder: one person’s, as its Saved tab lists it', async () => {
    const [seller, teammate] = [users.seller, users.teammate];
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    await owner`insert into law_answers (id, org_id, user_id, question, answer, chapters, written_by, asked_on, saved_at)
      values (gen_random_uuid(), ${ORG}, ${seller}::uuid, ${'  Can a print be registered as a design?'}, 'Yes, as a design applied to an article.', '{DA-1}', 'library', current_date, ${ago(50)}),
             (gen_random_uuid(), ${ORG}, ${teammate}::uuid, 'Is a cut protected?', 'Only as part of a design.', '{DA-2}', 'library', current_date, ${ago(45)})`;
    await owner`insert into law_matters (id, org_id, user_id, matter, put_aside_at)
      values (gen_random_uuid(), ${ORG}, ${seller}::uuid, ${owner.json({ name: 'Lotus cape' })}, ${ago(40)})`;
    await owner`insert into law_reviews (org_id, user_id, recipient, matter_name, dossier, status, sent_at)
      values (${ORG}, ${seller}::uuid, 'styleit', 'Night market jacket', '{}'::jsonb, 'sent', ${ago(30)}),
             (${ORG}, ${seller}::uuid, 'lawyer', 'Night market jacket', '{}'::jsonb, 'downloaded', ${ago(20)})`;
    // The seller's dossier has a title; the teammate's has neither a title nor a matter name, so it is not yet a thing kept.
    await owner`insert into law_drafts (org_id, user_id, kind, body, updated_at)
      values (${ORG}, ${seller}::uuid, 'dossier', ${owner.json({ title: 'Night market jacket', matter: { name: 'Night market' } })}, ${ago(10)}),
             (${ORG}, ${teammate}::uuid, 'dossier', ${owner.json({ title: ' ', matter: { name: '' } })}, ${ago(5)}),
             (${ORG}, ${seller}::uuid, 'letter', ${owner.json({ title: 'Not a dossier' })}, ${ago(1)})`;

    const read = async (who: Who) => {
      const o = (await call(who, 'GET', '/v1/library/overview')).json() as { folders: { key: string; name: string; group: string; files: number; recent: string[] }[] };
      const f = await call(who, 'GET', '/v1/library/folders/fashion-law');
      expect(f.statusCode, f.body).toBe(200);
      return { folder: o.folders.find((x) => x.key === 'fashion-law'), files: (f.json() as { files: { name: string; source: string; href: string | null }[] }).files };
    };
    const mine = await read('seller');
    expect(mine.folder).toMatchObject({ name: 'Fashion law', group: 'Documents', files: 5,
      recent: ['Design dossier · Night market jacket', 'Downloaded for a lawyer · Night market jacket', 'Sent for review · Night market jacket'] });
    expect(mine.files.map((x) => [x.name, x.source])).toEqual([
      ['Design dossier · Night market jacket', 'Created'],
      ['Downloaded for a lawyer · Night market jacket', 'Created'],
      ['Sent for review · Night market jacket', 'Created'],
      ['Matter · Lotus cape', 'Created'],
      ['Answer · Can a print be registered as a design?', 'Saved'],
    ]);
    // Every row opens the place that lists it.
    expect(new Set(mine.files.map((x) => x.href))).toEqual(new Set(['/fashion-law#saved']));
    // A colleague in the same studio reads only their own; another studio reads none.
    const theirs = await read('teammate');
    expect(theirs.folder?.files).toBe(1);
    expect(theirs.files.map((x) => x.name)).toEqual(['Answer · Is a cut protected?']);
    const elsewhere = await read('renter');
    expect(elsewhere.folder?.files).toBe(0);
    expect(elsewhere.files).toEqual([]);
  });

  it('saves a listing in a folder with its own words, moves it, and removes it', async () => {
    const save = await call('renter', 'POST', '/v1/library/saves', { kind: 'public_listing', refId: ids['bothPub'], folder: 'Wishlist', title: 'Not this title' });
    expect(save.statusCode, save.body).toBe(201);
    const move = await call('renter', 'POST', '/v1/library/saves', { kind: 'public_listing', refId: ids['bothPub'], folder: 'Bridal ideas' });
    expect(move.statusCode).toBe(201);
    const read = (await call('renter', 'GET', '/v1/library/saves?area=products')).json() as { saves: { title: string; folder: string; priceMinor: number }[]; folders: unknown[] };
    expect(read.saves).toHaveLength(1);
    expect(read.saves[0]).toMatchObject({ title: 'Officer greatcoat', folder: 'Bridal ideas', priceMinor: 150000 });
    expect(read.folders).toEqual([{ name: 'Bridal ideas', items: 1 }]);
    const lib = (await call('renter', 'GET', '/v1/library/overview')).json() as { folders: { key: string; files: number }[] };
    expect(lib.folders.find((f) => f.key === 'saved-products')?.files).toBe(1);
    // The folder's entry opens the listing it saved.
    const folder = (await call('renter', 'GET', '/v1/library/folders/saved-products')).json() as { files: { name: string; href: string | null }[] };
    expect(folder.files).toEqual([expect.objectContaining({ name: 'Bridal ideas · Officer greatcoat', href: `/marketplace?item=pub.${ids['bothPub'] ?? ''}` })]);
    const unknown = await call('renter', 'POST', '/v1/library/saves', { kind: 'listing', refId: ids['both'], folder: 'Wishlist' });
    expect(unknown.statusCode).toBe(404);
    const viewer = await call('viewer', 'POST', '/v1/library/saves', { kind: 'listing', refId: ids['both'], folder: 'Wishlist' });
    expect(viewer.statusCode).toBe(403);
    const gone = await call('renter', 'DELETE', `/v1/library/saves/public_listing/${ids['bothPub'] ?? ''}`);
    expect(gone.statusCode).toBe(204);
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from library_saves where org_id = ${OTHER}::uuid`;
    expect(n?.n).toBe(0);
  });
});

describe('Share to team', () => {
  it('offers the studio’s other members, never the person themself or another studio’s', async () => {
    const team = (await call('seller', 'GET', '/v1/share/team')).json() as { members: { id: string; displayName: string }[] };
    expect(team.members.map((m) => m.id).sort()).toEqual([users.teammate, users.viewer].sort());
  });

  it('reaches the chosen teammate’s bell as a share, and refuses a stranger and an outside link', async () => {
    const r = await call('seller', 'POST', '/v1/share', { to: [users.teammate], title: 'Officer greatcoat', subtitle: 'Marketplace · Pune', note: 'For the lake scenes?', link: `/marketplace?item=own.${ids['both'] ?? ''}` });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toEqual({ sent: 1 });
    const rows = await owner<{ kind: string; title: string; body: string | null }[]>`select kind, title, body from notifications where user_id = ${users.teammate}::uuid`;
    expect(rows).toEqual([{ kind: 'share', title: 'Person seller shared “Officer greatcoat” with you', body: 'Marketplace · Pune\n\nFor the lake scenes?' }]);
    const stranger = await call('seller', 'POST', '/v1/share', { to: [users.renter], title: 'Greatcoat', link: '/marketplace' });
    expect(stranger.json()).toEqual({ error: 'Share only with members of your studio.' });
    const outside = await call('seller', 'POST', '/v1/share', { to: [users.teammate], title: 'Greatcoat', link: 'https://example.com/x' });
    expect(outside.json()).toEqual({ error: 'A share links to a page of the studio.' });
  });
});

describe('the Shop’s Instagram sellers and Brands', () => {
  it('says how each verified brand sells, and the console refuses a non-admin who tries to change it', async () => {
    const [b1] = await owner<{ id: string }[]>`insert into cms_brands (name, kind, status, channel, instagram, created_by)
      values ('Loom and Lore', 'budding_designer', 'verified', 'instagram', 'loom.and.lore', ${users.seller}::uuid) returning id`;
    const [b2] = await owner<{ id: string }[]>`insert into cms_brands (name, kind, status, created_by) values ('Rangrez Ateliers', 'brand', 'verified', ${users.seller}::uuid) returning id`;
    for (const [b, name] of [[b1?.id, 'Silk stole'], [b2?.id, 'Zardozi panel']] as const) {
      await owner`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
        values (${b ?? ''}::uuid, ${name}, 'Accessories', 220000, 4, 'ready_to_ship', 'live', ${users.seller}::uuid)`;
    }
    const r = await call('renter', 'GET', '/v1/shop/storefront');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { products: { name: string; channel: string; instagram: string | null }[]; brands: { name: string; channel: string; products: number }[] };
    expect(body.products.map((p) => [p.name, p.channel, p.instagram]).sort()).toEqual([['Silk stole', 'instagram', 'loom.and.lore'], ['Zardozi panel', 'brand', null]]);
    expect(body.brands.map((b) => [b.name, b.channel, b.products])).toEqual([['Loom and Lore', 'instagram', 1], ['Rangrez Ateliers', 'brand', 1]]);
    const refused = await call('seller', 'PUT', `/v1/admin/cms/brands/${b2?.id ?? ''}/channel`, { channel: 'instagram', instagram: 'rangrez' });
    expect(refused.statusCode).toBe(403);
    const [still] = await owner<{ channel: string }[]>`select channel from cms_brands where id = ${b2?.id ?? ''}::uuid`;
    expect(still?.channel).toBe('brand');
  });
});

describe('Plan a collection', () => {
  beforeAll(async () => {
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Winter Letters') returning id`;
    ids['film'] = p?.id ?? '';
    const [c] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${ids['film'] ?? ''}, 'VESNA', 'VESNA') returning id`;
    ids['vesna'] = c?.id ?? '';
  });

  it('reads what Scene Studio passed over: no script yet is nothing passed, and the characters it has', async () => {
    const r = await call('seller', 'GET', `/v1/projects/${ids['film'] ?? ''}/collection-studio`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ scriptCount: 0, scenes: 0, locations: 0, costumeChanges: 0, characters: [{ id: ids['vesna'], name: 'VESNA', photoUrl: null, scenes: 0 }] });
  });

  it('saves a named copy of the looks as the database holds them, and refuses one with no looks', async () => {
    const none = await call('seller', 'POST', `/v1/projects/${ids['film'] ?? ''}/collection-versions`, { name: 'First pass' });
    expect(none.statusCode).toBe(409);
    expect(none.json()).toEqual({ error: 'Plan a look first: a saved collection holds its looks.' });
    const look = await call('seller', 'POST', `/v1/projects/${ids['film'] ?? ''}/collection-looks`, { characterId: ids['vesna'], description: 'Officer greatcoat', garments: 3, costMinor: 8600000, status: 'sourcing' });
    expect(look.statusCode, look.body).toBe(201);
    const saved = await call('seller', 'POST', `/v1/projects/${ids['film'] ?? ''}/collection-versions`, { name: 'First pass' });
    expect(saved.statusCode, saved.body).toBe(201);
    const list = (await call('seller', 'GET', `/v1/projects/${ids['film'] ?? ''}/collection-versions`)).json() as { versions: { name: string; looks: unknown[] }[] };
    expect(list.versions).toHaveLength(1);
    expect(list.versions[0]).toMatchObject({ name: 'First pass', looks: [{ character: 'VESNA', description: 'Officer greatcoat', garments: 3, costMinor: 8600000, status: 'sourcing' }] });
    // A look saved to My Library opens its production's plan.
    const lookId = (look.json() as { look: { id: string } }).look.id;
    expect((await call('seller', 'POST', '/v1/library/saves', { kind: 'collection_look', refId: lookId, folder: 'Winter coats' })).statusCode).toBe(201);
    const planned = (await call('seller', 'GET', '/v1/library/folders/collection-planner')).json() as { files: { name: string; href: string }[] };
    expect(planned.files).toEqual([expect.objectContaining({ name: 'Winter coats · VESNA · Officer greatcoat', href: `/collection-plan?project=${ids['film'] ?? ''}` })]);
    const viewer = await call('viewer', 'POST', `/v1/projects/${ids['film'] ?? ''}/collection-versions`, { name: 'Mine' });
    expect(viewer.statusCode).toBe(403);
    const strange = await call('renter', 'GET', `/v1/projects/${ids['film'] ?? ''}/collection-versions`);
    expect((strange.json() as { versions: unknown[] }).versions).toEqual([]);
  });
});

describe('Pinterest mood board: a pin’s remark and its place in the plan', () => {
  it('keeps a remark, and takes four pins into the plan and refuses a fifth by sentence', async () => {
    const [board] = await owner<{ id: string }[]>`insert into reference_boards (org_id, name, created_by) values (${ORG}, 'Frost palette', ${users.seller}::uuid) returning id`;
    const pins: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const sha = String(i).repeat(64);
      const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', ${`pin${i}.png`}, ${users.seller}::uuid) returning id`;
      const [p] = await owner<{ id: string }[]>`insert into reference_board_items (org_id, board_id, kind, file_id, category, points, brightness, contrast, saturation, grayscale, created_by)
        values (${ORG}, ${board?.id ?? ''}, 'image', ${f?.id ?? ''}, 'costume', '[]'::jsonb, 100, 100, 100, false, ${users.seller}::uuid) returning id`;
      pins.push(p?.id ?? '');
    }
    const remark = await call('seller', 'PUT', `/v1/reference-board-items/${pins[0] ?? ''}/remark`, { remark: 'Keep this collar, narrower cuff.' });
    expect(remark.statusCode, remark.body).toBe(200);
    const slots: number[] = [];
    for (const pin of pins.slice(0, 4)) slots.push((await call('seller', 'POST', `/v1/reference-board-items/${pin}/plan`)).json().planSlot as number);
    expect(slots).toEqual([1, 2, 3, 4]);
    const fifth = await call('seller', 'POST', `/v1/reference-board-items/${pins[4] ?? ''}/plan`);
    expect(fifth.statusCode).toBe(409);
    expect(fifth.json()).toEqual({ error: 'Your plan holds four images. Take one out first.' });
    await call('seller', 'DELETE', `/v1/reference-board-items/${pins[1] ?? ''}/plan`);
    expect((await call('seller', 'POST', `/v1/reference-board-items/${pins[4] ?? ''}/plan`)).json()).toEqual({ id: pins[4], planSlot: 2 });
    const boards = (await call('seller', 'GET', '/v1/reference-boards')).json() as { boards: { id: string; items: { id: string; remark: string | null; planSlot: number | null }[] }[] };
    const items = boards.boards.find((b) => b.id === board?.id)?.items ?? [];
    expect(items.find((i) => i.id === pins[0])).toMatchObject({ remark: 'Keep this collar, narrower cuff.', planSlot: 1 });
    expect(items.filter((i) => i.planSlot !== null)).toHaveLength(4);
    const other = await call('renter', 'PUT', `/v1/reference-board-items/${pins[0] ?? ''}/remark`, { remark: 'Mine now' });
    expect(other.statusCode).toBe(404);
  });
});

describe('My Library: a row that is a picture kept as a file names that file, for the Image workspace', () => {
  it('names the file of an uploaded picture and of a generated image, and no file for anything else', async () => {
    const sha = (c: string): string => c.repeat(64);
    const [pic] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha('7')}`}, ${sha('7')}, 10, 'image/png', 'fitting.png', ${users.seller}::uuid) returning id`;
    const [doc] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'document', ${`orgs/${ORG}/org/${sha('8')}`}, ${sha('8')}, 10, 'application/pdf', 'notes.pdf', ${users.seller}::uuid) returning id`;
    const [gen] = await owner<{ id: string }[]>`insert into image_generations (org_id, file_id, model, size, prompt, created_by)
      values (${ORG}, ${pic?.id ?? ''}::uuid, 'fake-image', '1024', 'A long wool coat', ${users.seller}::uuid) returning id`;
    expect(pic?.id).toMatch(/^[0-9a-f-]{36}$/);

    type Row = { id: string; picture: string | null };
    const uploads = (await call('seller', 'GET', '/v1/library/folders/uploads')).json() as { files: Row[] };
    expect(uploads.files.find((f) => f.id === pic?.id)).toMatchObject({ picture: pic?.id });
    expect(uploads.files.find((f) => f.id === doc?.id)).toMatchObject({ picture: null });
    const generated = (await call('seller', 'GET', '/v1/library/folders/ai-images')).json() as { files: Row[] };
    expect(generated.files.find((f) => f.id === gen?.id)).toMatchObject({ picture: pic?.id });
    // A folder of things that are not pictures names no file, rather than leaving the field out.
    const [board] = await owner<{ id: string }[]>`insert into reference_boards (org_id, name, created_by) values (${ORG}, 'Library check', ${users.seller}::uuid) returning id`;
    const boards = (await call('seller', 'GET', '/v1/library/folders/pinterest-boards')).json() as { files: Row[] };
    expect(boards.files.find((f) => f.id === board?.id)).toMatchObject({ picture: null });
  });
});
