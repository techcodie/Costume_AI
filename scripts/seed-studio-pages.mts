/**
 * TIER U OF THE DEMO SEED — sir's 7 December pages, with the sample content
 * his design shows, for the demo studio and The Long Winter.
 *
 *  - DISCUSSION ROOM: four rooms of the production, with the studio's own
 *    members in them and a few messages each over the last days, one sharing a
 *    mood board; the dev user has read some and not others, so the unread
 *    counts are stored reads, not a number the page made up. One room has two
 *    queries (one open, one answered), each with a reply.
 *  - GLOBAL FORUM: four discussions in four countries by the studio's members,
 *    through app.forum_post / app.forum_reply, the functions the route calls.
 *  - PLAN A COLLECTION: a budget, a shoot date and notes; four looks for parsed
 *    characters, each with NO scene: the fixture is a spec script and the
 *    parser printed no scene numbers, so none is written; one saved collection,
 *    copied from the looks as the route copies them.
 *  - FREELANCE GIGS: three crew requirements published through
 *    app.publish_lead, each with a drawn reference picture; two of tier S's
 *    sample freelancers apply through app.apply_to_lead, as themselves, and
 *    the studio shortlists one through app.set_application_status. No WhatsApp
 *    number: a sample must not carry a number somebody might call.
 *  - BILLING: two tax invoices (one paid by a matched statement line, one
 *    overdue), a quotation, a purchase invoice and a credit note, to and from
 *    the seeded houses and workshops. Every rate of GST is TYPED on its line
 *    (5 or 12); the totals are the API's own sums (ledger-math.js), and the
 *    numbers are its own series (nextNumber). One bank account, the last four
 *    digits only; no IFSC, no GSTIN, no account number on a document — any of
 *    those could be somebody's real one.
 *  - INVENTORY: twelve catalogue rows across fabric, trims, garments and
 *    accessories; brands and suppliers are the seeded workshops; two sit below
 *    their MOQ, so the low-stock count is a count of stored rows.
 *  - MARKETPLACE: two of tier N's listings become rent-or-buy with a day rate
 *    and a refundable deposit; the studio's other member asks for two
 *    bookings through app.market_request_booking and the seller accepts one
 *    through app.market_decide_booking, so the calendar strikes through real
 *    accepted days. The booker is the studio's other member, not another
 *    studio: another studio sees a listing only once it is published to every
 *    studio's marketplace, which a demo seed does not do on its own
 *    (scripts/sample-catalogue.mts does, once, when an admin asks for sample
 *    cards).
 *  - MY LIBRARY: four saves in two of his folders (Saved products, Movie
 *    collection planner), their words read from the things saved.
 *  - TAILOR REQUESTS: five more sample workshops beside tier F's, each with a
 *    city and what it makes, so his directory has cards to filter. A rating is
 *    the average of stored reviews, one per studio member (the table allows no
 *    more); no orders are made up, so their cards say none. Nothing is marked
 *    preferred or verified.
 *
 * Money is paise with INR beside it. Dates are relative to the day the tier
 * first runs. Idempotent: rows with no natural key carry fixed `dec0de01-…`
 * ids, the rest are found by their natural key (a SKU, a lead's client id, a
 * library save's thing), and anything that hangs off a row is written only
 * when that row was. A second run adds nothing and changes nothing.
 */
import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import { fabricCard, garmentCard, hex, railCover, type Look } from './demo-art.mts';
import { DEV } from './seed.mts';

type Log = (s: string) => void;
interface Storage { put(key: string, bytes: Uint8Array, type: string): Promise<void> }
interface Core { storageKeyFor(orgId: string, projectId: string, sha256: string): string }
type DocType = 'invoice' | 'quote' | 'credit' | 'purchase' | 'debit';
interface LineFigures { quantity: number; rateMinor: number; discountPct: number; taxPct: number | null }
/** The API's own document sums and number series (apps/api/src/ledger-math.ts), passed in from its build. */
export interface Ledger {
  totals(d: { gstMode: 'intra' | 'inter' | 'none'; roundOff: boolean; shipMinor: number; discountMinor: number; lines: readonly LineFigures[] }): { grandMinor: number };
  nextNumber(type: DocType, year: string, taken: readonly string[]): string;
}
/** The gig route's crew role to lead category (apps/api/src/routes/people-studio.ts), passed in from its build. */
export type CategoryOfRole = (role: string) => string;

const uid = (n: number): string => `dec0de01-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = (h: string) => hex(h);

/** Tier U's fixed ids: 1201–1299. */
const U = {
  rooms: [uid(1201), uid(1202), uid(1203), uid(1204)],
  message: (room: number, k: number): string => uid(1210 + room * 10 + k),
  queries: [uid(1251), uid(1252)],
  queryReplies: [uid(1253), uid(1254)],
  looks: [uid(1261), uid(1262), uid(1263), uid(1264)],
  version: uid(1265),
  bank: uid(1281),
  bankLines: [uid(1282), uid(1283), uid(1284), uid(1285)],
  payment: uid(1286),
  workshops: [uid(1301), uid(1302), uid(1303), uid(1304), uid(1305)],
} as const;

const HOUSE = { pravah: uid(101), vesna: uid(102), pravahAds: uid(105) } as const;
const VENDOR = { tailoring: uid(301), fabrics: uid(302), embroidery: uid(303), rentals: uid(304), factory: uid(305) } as const;

const SOL = 'sol.reyes@demo.example';
const MEMBERS = { mira: 'mira.sethi@demo.example', rhea: 'rhea.menon@demo.example', neha: 'neha.joshi@demo.example', sol: SOL } as const;
type Who = 'me' | keyof typeof MEMBERS;

/* ── the Discussion room ── */
interface Room { name: string; kind: string; description: string; members: readonly Who[]; readUpTo: number | null; messages: readonly Said[] }
/** [who, days ago, IST time, body, the mood board shared (tier E's fixed id) or none]. */
type Said = readonly [Who, number, string, string, string | null];
const ROOMS: readonly Room[] = [
  {
    name: 'Costume team', kind: 'costume', description: 'The wardrobe department, day to day.', members: ['me', 'mira', 'rhea', 'neha'], readUpTo: 2,
    messages: [
      ['mira', 2, '09:40', 'Morning all. ALEXEI’s greatcoat toile is on the form, fitting at 11.', null],
      ['neha', 2, '10:05', 'The steamer on the second floor is free after lunch.', null],
      ['me', 2, '12:30', 'Thanks. Rhea, can you bring the melton swatches to the fitting?', null],
      ['rhea', 2, '12:42', 'Will do, all three weights.', null],
      ['mira', 1, '17:10', 'The palette board for the leads, for tomorrow’s review.', uid(601)],
      ['neha', 1, '18:25', 'Hem notes for MARIA’s dress are in the fitting folder.', null],
    ],
  },
  {
    name: 'Fittings and alterations', kind: 'department', description: 'Fitting times, alterations and who has what.', members: ['me', 'neha', 'sol'], readUpTo: 2,
    messages: [
      ['neha', 3, '11:00', 'Thursday’s fittings: ALEXEI at 11, SERGEI at 12:30, MARIA at 3.', null],
      ['sol', 3, '11:20', 'SERGEI’s field coat needs the sleeves let down 2 cm.', null],
      ['neha', 1, '16:40', 'Photos from today’s fittings are in the shared folder.', null],
    ],
  },
  {
    name: 'Fabric sourcing', kind: 'custom', description: 'Swatches, mills and what is on order.', members: ['me', 'rhea', 'mira'], readUpTo: null,
    messages: [
      ['rhea', 4, '14:15', 'Dragutin Fabrics can weave the melton, 24 metres by next week.', null],
      ['me', 4, '14:40', 'Go ahead with the charcoal. Hold the grey until the camera test.', null],
      ['rhea', 1, '11:05', 'Order placed. The purchase invoice is in Billing.', null],
      ['mira', 1, '11:30', 'Zari border lace is under its minimum on the inventory sheet.', null],
    ],
  },
  {
    name: 'Lead cast looks', kind: 'cast', description: 'Looks for the principal cast, a thread per character.', members: ['me', 'mira', 'sol'], readUpTo: 0,
    messages: [
      ['me', 5, '10:00', 'One thread per lead from here. The looks are on Plan a collection.', null],
      ['sol', 1, '15:20', 'VIKTORIA’s coat references are on the day wear board.', uid(602)],
    ],
  },
];
/** The first room's queries: [who, days ago, time, title, body, important, answered (who, days ago, time) or open, reply]. */
const QUERIES: readonly (readonly [Who, number, string, string, string, boolean, readonly [Who, number, string] | null, readonly [Who, number, string, string]])[] = [
  ['rhea', 2, '13:00', 'Which melton weight for ALEXEI’s greatcoat?', 'We have 480, 560 and 640 gsm. It has to read heavy on camera and last a full day of exteriors.',
    true, null, ['mira', 1, '09:15', '560 holds the shape without fighting the actor. 640 only for the double’s coat.']],
  ['neha', 3, '10:20', 'Who signs off the fitting photos?', 'Before they go to the director’s room.',
    false, ['me', 3, '10:45'], ['me', 3, '10:45', 'I do, the same evening. Then they go across.']],
];

/* ── the Global forum: [country, who, days ago, time, title, body, replies as [who, days ago, time, body]] ── */
const FORUM: readonly (readonly [string, Who, number, string, string, string, readonly (readonly [Who, number, string, string])[]])[] = [
  ['IN', 'me', 3, '10:30', 'Small runs of wool melton for a winter period film',
    'Looking for a mill that will weave heavy melton in runs under fifty metres. What has worked for you?',
    [['rhea', 2, '09:50', 'Ask for a sample length first. Most mills quote a short run once they have seen the hand.']]],
  ['GB', 'rhea', 2, '16:00', 'Ageing greatcoats for camera without ruining them',
    'Sandpaper and fuller’s earth on the wear points, then a dye wash. What do you seal it with so it lasts a month of shooting?',
    [['neha', 1, '10:10', 'A light fixative, and keep a clean twin for the close-ups.'], ['me', 1, '12:40', 'Same here. Photograph each level of wear so the twin can be matched.']]],
  ['US', 'neha', 1, '12:00', 'Continuity photos across two units',
    'How do you keep one record when the second unit shoots the same costumes on another day?',
    [['sol', 1, '14:30', 'One shared folder per character, each photo named by day and set-up.']]],
  ['AE', 'sol', 1, '18:00', 'Cooling layers under heavy costume in desert heat',
    'Ice vests, or breathable linen under-layers? Looking for what held up on a long exterior day.', []],
];

/* ── Plan a collection: [character, look, garments, cost in paise, status] ── */
const LOOKS: readonly (readonly [string, string, number, number, string])[] = [
  ['ALEXEI', 'Officer greatcoat, wool melton', 3, 8_600_000, 'sourcing'],
  ['MARIA', 'Knitted shawl and worn wool dress', 4, 4_200_000, 'sketched'],
  ['SERGEI', 'Fur-collar field coat', 3, 6_400_000, 'in_stitching'],
  ['DUBROV', 'Uniform tunic, aged', 2, 2_800_000, 'idea'],
];
const PLAN = {
  budgetMinor: 180_000_000, shootInDays: 45,
  notes: 'Palette: frost greys, oxblood and brass. Wool and felt for the exteriors, worn cotton indoors. Every coat ages through the winter.',
  version: 'First pass, before fittings',
} as const;

/* ── Freelance gigs ── */
interface Gig {
  key: string; title: string; role: string; engagement: string; crew: number; duration: string; startInDays: number; pay: string; city: string;
  brief: string; skills: readonly string[]; picture: () => Buffer;
}
const look = (garment: Look['garment'], cloth: string, trim?: string, weave?: Look['weave']): Look =>
  ({ garment, cloth: C(cloth), ...(trim === undefined ? {} : { trim: C(trim) }), ...(weave === undefined ? {} : { weave }) });
const GIGS: readonly Gig[] = [
  { key: 'demo-gig-tailors', title: 'Tailors for a winter period feature', role: 'Tailor', engagement: 'Per day', crew: 4, duration: '6 weeks', startInDays: 21,
    pay: '₹2,500 / day', city: 'Mumbai', brief: 'Six weeks of coats, tunics and uniforms for a winter period film. Wool tailoring and hand finishing; fittings in the studio.',
    skills: ['Wool tailoring', 'Hand finishing', 'Period cuts'], picture: () => garmentCard(look('greatcoat', '#3a3d42', '#c8a14a', 'twill')) },
  { key: 'demo-gig-dyer', title: 'Dyer to age greatcoats for camera', role: 'Dyer and fabric artist', engagement: 'Per project', crew: 1, duration: '3 weeks', startInDays: 14,
    pay: '₹45,000 / project', city: 'Mumbai', brief: 'Break down and age twelve greatcoats to three levels of wear, matched to the camera test.',
    skills: ['Breakdown', 'Natural dyes', 'Ageing'], picture: () => fabricCard(C('#4a4f4a'), 'twill', C('#8a5a2e')) },
  { key: 'demo-gig-dressers', title: 'Dressers for the winter exterior unit', role: 'Dresser', engagement: 'Contract', crew: 6, duration: '8 weeks', startInDays: 35,
    pay: '₹1,800 / day', city: 'Manali', brief: 'Quick changes and continuity on a cold-weather exterior unit. Travel and stay are covered.',
    skills: ['Quick changes', 'Continuity', 'Layering'],
    picture: () => railCover(C('#e9e2d3'), [look('greatcoat', '#3a3d42'), look('sweater', '#6b5a3a', undefined, 'knit'), look('coat', '#5a1e2e')]) },
];
/** [tier S slug, the gig's key, the message, shortlisted by the studio]. */
const APPLICATIONS: readonly (readonly [string, string, string, boolean])[] = [
  ['imtiaz-qureshi', 'demo-gig-tailors', 'Eighteen years of period suits and coats. I cut from your measurement card and can bring one more hand for the six weeks.', true],
  ['kabir-sethi', 'demo-gig-dyer', 'I age with natural dyes, and can test three levels of wear on one coat before the rest.', false],
];

/* ── Billing: each line is [name, HSN, quantity, unit, rate in paise, GST % as typed] ── */
type BillLine = readonly [string, string | null, number, string, number, number];
interface Doc {
  id: string; type: DocType; issuedInDays: number; dueInDays: number | null; party: { house: string } | { vendor: string };
  notes: string | null; terms: string | null; lines: readonly BillLine[]; paid: boolean; creditFor: string | null;
}
const THANKS = 'Thank you for your business.';
// Ordered by the day issued, so each series is numbered in the order its documents were written.
const DOCS: readonly Doc[] = [
  { id: uid(1271), type: 'invoice', issuedInDays: -47, dueInDays: -17, party: { house: HOUSE.vesna }, notes: THANKS, terms: 'Payment within 30 days.', paid: false, creditFor: null,
    lines: [['Wool greatcoat, aged for camera', '6201', 2, 'pcs', 1_450_000, 12], ['Felt cap', '6505', 6, 'pcs', 65_000, 5]] },
  { id: uid(1272), type: 'invoice', issuedInDays: -38, dueInDays: -8, party: { house: HOUSE.pravah }, notes: THANKS, terms: 'Payment within 30 days.', paid: true, creditFor: null,
    lines: [['Officer greatcoat, wool melton, made to measure', '6201', 3, 'pcs', 1_800_000, 12], ['Knitted shawl, hand finished', '6214', 2, 'pcs', 320_000, 5]] },
  { id: uid(1273), type: 'credit', issuedInDays: -30, dueInDays: null, party: { house: HOUSE.pravah }, notes: 'One shawl returned unworn.', terms: null, paid: false,
    creditFor: uid(1272), lines: [['Knitted shawl, returned', '6214', 1, 'pcs', 320_000, 5]] },
  { id: uid(1274), type: 'purchase', issuedInDays: -19, dueInDays: 11, party: { vendor: VENDOR.fabrics }, notes: null, terms: null, paid: false, creditFor: null,
    lines: [['Wool melton, 150 cm', '5111', 24, 'm', 95_000, 5], ['Brass buttons, domed', '9606', 48, 'pcs', 4_000, 12]] },
  { id: uid(1275), type: 'quote', issuedInDays: -4, dueInDays: 26, party: { house: HOUSE.pravahAds }, notes: THANKS, terms: 'Valid for 30 days.', paid: false, creditFor: null,
    lines: [['Winter campaign look, per set', '6211', 6, 'set', 280_000, 12], ['Felt cap', '6505', 6, 'pcs', 65_000, 5]] },
];
/** [days ago, description, money in (null: the paid invoice's total, matched to it), money out]. */
const STATEMENT: readonly (readonly [number, string, number | null, number])[] = [
  [-24, 'NEFT credit · Studio Pravah', null, 0],
  [-15, 'Courier and packing', 0, 1_240_000],
  [-9, 'UPI credit · A. Okafor', 500_000, 0],
  [-3, 'Steamer repair', 0, 315_000],
];

/* ── Inventory: [category, name, brand and supplier (a seeded workshop), SKU, HSN, qty, unit, sizes, colour, location, MOQ, price before GST, GST %] ── */
const PRODUCTS: readonly (readonly [string, string, string, string, string, number, string, string, string, string, number, number, number])[] = [
  ['Fabric', 'Wool melton, 150 cm', VENDOR.fabrics, 'FAB-WML-001', '5111', 96, 'm', 'Per metre', 'Charcoal', 'Rack A1', 40, 95_000, 5],
  ['Fabric', 'Raw silk, 44 in', VENDOR.fabrics, 'FAB-SLK-002', '5007', 120, 'm', 'Per metre', 'Ivory', 'Rack A2', 50, 68_000, 5],
  ['Fabric', 'Cotton mulmul', VENDOR.fabrics, 'FAB-MUL-003', '5208', 260, 'm', 'Per metre', 'Natural', 'Rack A3', 100, 18_000, 5],
  ['Fabric', 'Satin lining', VENDOR.fabrics, 'FAB-SAT-004', '5407', 84, 'm', 'Per metre', 'Oxblood', 'Rack A4', 60, 22_000, 5],
  ['Trims', 'Zari border lace', VENDOR.embroidery, 'TRM-ZRI-005', '5810', 22, 'm', 'Per metre', 'Gold', 'Drawer T1', 30, 45_000, 12],
  ['Trims', 'Brass buttons, domed', VENDOR.fabrics, 'TRM-BTN-006', '9606', 36, 'doz', 'Dozen', 'Brass', 'Drawer T2', 12, 48_000, 12],
  ['Garments', 'Officer greatcoat, wool', VENDOR.tailoring, 'GAR-GTC-007', '6201', 14, 'pcs', 'S, M, L, XL', 'Charcoal', 'Rail G1', 6, 1_800_000, 12],
  ['Garments', 'Field tunic, aged', VENDOR.factory, 'GAR-TUN-008', '6205', 9, 'pcs', 'M, L, XL', 'Olive', 'Rail G2', 6, 650_000, 12],
  ['Garments', 'Knitted shawl', VENDOR.factory, 'GAR-SHW-009', '6214', 11, 'pcs', 'Free size', 'Moss', 'Rail G3', 4, 320_000, 5],
  ['Accessories', 'Felt cap', VENDOR.rentals, 'ACC-CAP-010', '6505', 3, 'pcs', 'S, M, L', 'Grey', 'Shelf C1', 10, 65_000, 5],
  ['Accessories', 'Leather belt, tan', VENDOR.rentals, 'ACC-BLT-011', '4203', 28, 'pcs', 'S, M, L', 'Tan', 'Shelf C2', 10, 85_000, 12],
  ['Accessories', 'Wool gloves', VENDOR.factory, 'ACC-GLV-012', '6116', 40, 'pairs', 'S, M, L', 'Charcoal', 'Shelf C3', 20, 42_000, 5],
];

/* ── Tailor Requests: [name, city, what it makes, its line, reviews as [member, rating, comment]] ── */
const WORKSHOPS: readonly (readonly [string, string, string, string, readonly (readonly [Who, number, string | null])[]])[] = [
  ['Noor Tailoring House', 'Lucknow', 'Chikankari kurtas and angrakhas, hand-finished.', 'Fine hand finishing for period and festive wear',
    [['mira', 5, 'Neat chikan work, on time for the fitting.'], ['rhea', 4, null]]],
  ['Saffron Stitch Works', 'Jaipur', 'Lehengas, bandhgalas and block-printed linings.', 'Rajasthani cuts and block prints',
    [['neha', 5, 'Patient with three rounds of changes.']]],
  ['Kaveri Couture', 'Chennai', 'Silk blouses, half-sarees and period day wear.', 'Silk tailoring for film and stage',
    [['mira', 4, 'Good silk handling; quote took a week.'], ['neha', 5, null]]],
  ['Harbour Line Menswear', 'Kolkata', 'Suits, sherwanis and uniforms, cut to a measurement card.', 'Menswear cut to your card', []],
  ['Lotus Zari Studio', 'Varanasi', 'Zari borders and hand embroidery on silk.', 'Hand zari for close-ups',
    [['rhea', 5, 'Borders read beautifully on camera.']]],
];

/* ── Marketplace: [tier N's title, its price as tier N wrote it, day rate, deposit] — all paise ── */
const RENTABLE: readonly (readonly [string, number, number, number])[] = [
  ['Brocade waistcoat', 450_000, 90_000, 300_000],
  ['Zardozi lehenga', 950_000, 200_000, 800_000],
];
/** Sol's two requests on the first: [starts in days, ends in days, message, accepted by the seller]. */
const BOOKINGS: readonly (readonly [number, number, string, boolean])[] = [
  [10, 13, 'For a four-day shoot. It comes back dry-cleaned.', true],
  [20, 22, 'Three days for a camera test, if it is free.', false],
];

const day = (base: string, offset: number): string => new Date(Date.parse(`${base}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const shortDay = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export async function tierU(
  sql: postgres.Sql, storage: Storage, core: Core, ledger: Ledger, categoryOfRole: CategoryOfRole, log: Log,
): Promise<void> {
  const made: Record<string, number> = {};
  let rentable = 0;
  const add = (table: string, n: number): void => { if (n > 0) made[table] = (made[table] ?? 0) + n; };
  const missing: string[] = [];

  // Pictures are stored before the transaction: a PUT is not something a rollback undoes.
  const pictures = new Map<string, { key: string; sha: string; size: number }>();
  for (const g of GIGS) {
    const bytes = g.picture();
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, 'org', sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    pictures.set(g.key, { key, sha, size: bytes.length });
  }

  await sql.begin(async (tx) => {
    const as = async (orgId: string, userId: string): Promise<void> => {
      await tx`select set_config('app.current_org', ${orgId}, true)`;
      await tx`select set_config('app.current_user', ${userId}, true)`;
    };
    const people = new Map<Who, { id: string; name: string }>();
    const [me] = await tx<{ id: string; name: string }[]>`select id::text, coalesce(display_name, email) as name from users where id = ${DEV.userId}::uuid`;
    if (me === undefined) throw new Error('impossible: the dev user is missing, and seed() writes it first');
    people.set('me', me);
    for (const [who, email] of Object.entries(MEMBERS) as [Who, string][]) {
      const [u] = await tx<{ id: string; name: string }[]>`
        select u.id::text, coalesce(u.display_name, u.email) as name from users u join memberships m on m.user_id = u.id and m.org_id = ${DEV.orgId}::uuid
        where lower(u.email) = ${email} and m.role not in ('guest', 'viewer')`;
      if (u === undefined) missing.push(`the member ${email}`);
      else people.set(who, u);
    }
    const person = (who: Who): { id: string; name: string } | undefined => people.get(who);
    /** A moment `days` ago at `hm`, India time — a working hour whatever the hour the seed runs. */
    const at = (days: number, hm: string) => tx`(((app.cms_today() - ${days}::int) + ${hm}::time) at time zone 'Asia/Kolkata')`;
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const [{ ist } = { ist: '' }] = await tx<{ ist: string }[]>`select app.cms_today()::text as ist`;

    /* ── the Discussion room ── */
    for (const [r, room] of ROOMS.entries()) {
      const groupId = U.rooms[r] ?? '';
      const g = await tx`insert into discussion_groups (id, org_id, project_id, name, kind, description, created_by)
        values (${groupId}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${room.name}, ${room.kind}, ${room.description}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('discussion_groups', g.length);
      if (g.length === 0) continue; // already seeded: its members, messages and reads are as they were left
      for (const who of room.members) {
        const p = person(who);
        if (p === undefined) continue;
        // The person who makes a room is in it as 'you', as the route writes it; the others are the costume team.
        const m = await tx`insert into discussion_members (org_id, group_id, user_id, display_name, kind, created_by)
          values (${DEV.orgId}::uuid, ${groupId}::uuid, ${p.id}::uuid, ${p.name}, ${who === 'me' ? 'you' : 'costume'}, ${DEV.userId}::uuid)
          on conflict (group_id, user_id) where user_id is not null do nothing returning id`;
        add('discussion_members', m.length);
      }
      for (const [k, [who, days, hm, body, board]] of room.messages.entries()) {
        const p = person(who);
        if (p === undefined) continue;
        const [shared] = board === null ? [] : await tx<{ id: string; name: string }[]>`
          select id::text, name from moodboards where id = ${board}::uuid and project_id = ${DEV.projectId}::uuid`;
        if (board !== null && shared === undefined) missing.push(`tier E's mood board ${board}`);
        const m = await tx`insert into discussion_messages (id, org_id, group_id, author_id, body, moodboard_id, moodboard_title, created_at)
          values (${U.message(r, k)}::uuid, ${DEV.orgId}::uuid, ${groupId}::uuid, ${p.id}::uuid, ${body}, ${shared?.id ?? null}, ${shared?.name ?? null}, ${at(days, hm)})
          on conflict (id) do nothing returning id`;
        add('discussion_messages', m.length);
      }
      // What the dev user has read: up to one message of the room, so what came after it from others is unread.
      if (room.readUpTo !== null) {
        const reads = await tx`insert into discussion_reads (org_id, group_id, user_id, read_at)
          select ${DEV.orgId}::uuid, ${groupId}::uuid, ${DEV.userId}::uuid, created_at from discussion_messages where id = ${U.message(r, room.readUpTo)}::uuid
          on conflict (group_id, user_id) do nothing returning id`;
        add('discussion_reads', reads.length);
      }
    }
    for (const [i, [who, days, hm, title, body, important, answered, [rWho, rDays, rHm, reply]]] of QUERIES.entries()) {
      const p = person(who);
      const rp = person(rWho);
      if (p === undefined || rp === undefined) continue;
      const q = await tx`insert into discussion_queries (id, org_id, group_id, title, body, state, important, created_by, created_at, answered_at)
        values (${U.queries[i] ?? ''}::uuid, ${DEV.orgId}::uuid, ${U.rooms[0]}::uuid, ${title}, ${body}, ${answered === null ? 'open' : 'answered'}, ${important},
          ${p.id}::uuid, ${at(days, hm)}, ${answered === null ? null : at(answered[1], answered[2])})
        on conflict (id) do nothing returning id`;
      add('discussion_queries', q.length);
      if (q.length === 0) continue;
      const rr = await tx`insert into discussion_query_replies (id, org_id, query_id, body, by_user, created_at)
        values (${U.queryReplies[i] ?? ''}::uuid, ${DEV.orgId}::uuid, ${U.queries[i] ?? ''}::uuid, ${reply}, ${rp.id}::uuid, ${at(rDays, rHm)})
        on conflict (id) do nothing returning id`;
      add('discussion_query_replies', rr.length);
      if (answered === null) {
        const like = await tx`insert into discussion_query_likes (org_id, query_id, user_id) values (${DEV.orgId}::uuid, ${U.queries[i] ?? ''}::uuid, ${DEV.userId}::uuid)
          on conflict (query_id, user_id) do nothing returning id`;
        add('discussion_query_likes', like.length);
      }
    }

    /* ── the Global forum, as each author, through the route's functions ── */
    for (const [country, who, days, hm, title, body, replies] of FORUM) {
      const p = person(who);
      if (p === undefined) continue;
      // Found by who wrote what where: the function mints the id, so the natural key is the author, the country and the title.
      const [there] = await tx<{ id: string }[]>`
        select id::text from forum_posts where author_user_id = ${p.id}::uuid and poster_org_id = ${DEV.orgId}::uuid and country = ${country} and title = ${title}`;
      if (there !== undefined) continue;
      await as(DEV.orgId, p.id);
      const [posted] = await tx<{ id: string }[]>`select app.forum_post(${country}, ${title}, ${body})::text as id`;
      if (posted === undefined) throw new Error('impossible: app.forum_post returned no row');
      // The function writes it as of now; the seed dates it to its day, so the forum reads as a few days of talk.
      await tx`update forum_posts set created_at = ${at(days, hm)} where id = ${posted.id}::uuid`;
      add('forum_posts', 1);
      for (const [rWho, rDays, rHm, reply] of replies) {
        const rp = person(rWho);
        if (rp === undefined) continue;
        await as(DEV.orgId, rp.id);
        const [r] = await tx<{ id: string }[]>`select app.forum_reply(${posted.id}::uuid, ${reply})::text as id`;
        if (r === undefined) throw new Error('impossible: app.forum_reply returned no row');
        await tx`update forum_replies set created_at = ${at(rDays, rHm)} where id = ${r.id}::uuid`;
        add('forum_replies', 1);
      }
      // A like from the dev user and from Mira, unless they wrote it: the forum shows counts, never who.
      for (const likeWho of ['me', 'mira'] as const) {
        const liker = person(likeWho);
        if (likeWho === who || liker === undefined) continue;
        const like = await tx`insert into forum_likes (org_id, post_id, user_id) values (${DEV.orgId}::uuid, ${posted.id}::uuid, ${liker.id}::uuid)
          on conflict (post_id, user_id) do nothing returning id`;
        add('forum_likes', like.length);
      }
    }

    /* ── Plan a collection ── */
    const plan = await tx`insert into collection_plans (project_id, org_id, budget_minor, shoot_starts, notes, updated_by)
      values (${DEV.projectId}::uuid, ${DEV.orgId}::uuid, ${PLAN.budgetMinor}, ${day(ist, PLAN.shootInDays)}::date, ${PLAN.notes}, ${DEV.userId}::uuid)
      on conflict (project_id) do nothing returning project_id`;
    add('collection_plans', plan.length);
    const characters = new Map((await tx<{ id: string; name: string }[]>`
      select id::text, canonical_name as name from characters where project_id = ${DEV.projectId}::uuid`).map((c) => [c.name.toUpperCase(), c.id]));
    for (const [i, [name, description, garments, cost, status]] of LOOKS.entries()) {
      const character = characters.get(name);
      if (character === undefined) { missing.push(`the character ${name}`); continue; }
      // A look's scene is the team's words; the fixture's parse printed no scene numbers, so there are none to write.
      const l = await tx`insert into collection_looks (id, org_id, project_id, character_id, scene, description, garments, cost_minor, status, position, created_by)
        select ${U.looks[i] ?? ''}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${character}::uuid, null, ${description}::text, ${garments}::int, ${cost}::bigint, ${status}::text,
          coalesce((select max(position) + 1 from collection_looks where project_id = ${DEV.projectId}::uuid), 0), ${DEV.userId}::uuid
        on conflict (id) do nothing returning id`;
      add('collection_looks', l.length);
    }
    // A saved collection: the looks as the database holds them, copied the way POST /collection-versions copies them.
    const [hasVersion] = await tx<{ id: string }[]>`select id::text from collection_plan_versions where id = ${U.version}::uuid`;
    if (hasVersion === undefined) {
      const looks = await tx<{ character: string | null; scene: string | null; description: string | null; garments: number; cost_minor: string; status: string }[]>`
        select c.canonical_name as character, l.scene, l.description, l.garments, l.cost_minor::text as cost_minor, l.status
        from collection_looks l left join characters c on c.id = l.character_id where l.project_id = ${DEV.projectId}::uuid order by l.position, l.id`;
      const [budget] = await tx<{ budget_minor: string | null }[]>`select budget_minor::text from collection_plans where project_id = ${DEV.projectId}::uuid`;
      if (looks.length > 0) {
        const snapshot = looks.map((l) => ({ character: l.character, scene: l.scene, description: l.description, garments: l.garments, costMinor: Number(l.cost_minor), status: l.status }));
        await tx`insert into collection_plan_versions (id, org_id, project_id, name, budget_minor, looks, created_by)
          values (${U.version}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${PLAN.version}, ${budget?.budget_minor ?? null}, ${tx.json(snapshot)}, ${DEV.userId}::uuid)`;
        add('collection_plan_versions', 1);
      }
    }

    /* ── Freelance gigs ── */
    await as(DEV.orgId, DEV.userId);
    const published = new Map<string, string>();
    for (const g of GIGS) {
      const lead = await tx<{ id: string }[]>`
        insert into leads (org_id, client_id, title, category, budget_text, place, brief, role, engagement, crew, duration_text, start_text, skills, created_by)
        values (${DEV.orgId}::uuid, ${g.key}, ${g.title}, ${categoryOfRole(g.role)}, ${g.pay}, ${g.city}, ${g.brief}, ${g.role}, ${g.engagement}, ${g.crew},
          ${g.duration}, ${`From ${shortDay(day(ist, g.startInDays))}`}, ${tx.array([...g.skills])}::text[], ${DEV.userId}::uuid)
        on conflict (org_id, client_id) where client_id is not null do nothing returning id::text`;
      add('leads', lead.length);
      const [row] = lead.length > 0 ? lead : await tx<{ id: string }[]>`select id::text from leads where org_id = ${DEV.orgId}::uuid and client_id = ${g.key}`;
      if (row === undefined) throw new Error(`impossible: the lead ${g.key} was neither written nor found`);
      const pic = pictures.get(g.key);
      if (lead.length > 0 && pic !== undefined) {
        const [f] = await tx<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
          values (${DEV.orgId}::uuid, 'picture', ${pic.key}, ${pic.sha}, ${pic.size}, 'image/png', ${`${g.key}.png`}, ${DEV.userId}::uuid) returning id::text`;
        if (f === undefined) throw new Error('impossible: the file insert returned no row');
        await tx`insert into lead_pictures (org_id, lead_id, file_id, position) values (${DEV.orgId}::uuid, ${row.id}::uuid, ${f.id}::uuid, 0)`;
        add('org_files', 1);
        add('lead_pictures', 1);
      }
      const [pub] = await tx<{ id: string }[]>`select id::text from public_leads where lead_id = ${row.id}::uuid`;
      if (pub !== undefined) { published.set(g.key, pub.id); continue; }
      const [p] = await tx<{ id: string }[]>`select app.publish_lead(${row.id}::uuid)::text as id`;
      if (p === undefined) throw new Error('impossible: app.publish_lead returned no row');
      published.set(g.key, p.id);
      add('public_leads', 1);
    }
    for (const [slug, gig, message, shortlist] of APPLICATIONS) {
      const publicId = published.get(gig);
      const [f] = await tx<{ user_id: string; org_id: string; name: string }[]>`
        select fp.user_id::text, fp.org_id::text, fp.name from freelancer_portfolios fp join users u on u.id = fp.user_id
        where lower(u.email) = ${`sample-${slug}@samples.costumeai.invalid`} and fp.is_sample`;
      if (f === undefined || publicId === undefined) { missing.push(`tier S's sample freelancer ${slug}`); continue; }
      const [there] = await tx<{ id: string }[]>`select id::text from lead_applications where public_lead_id = ${publicId}::uuid and applicant_user_id = ${f.user_id}::uuid`;
      if (there !== undefined) continue;
      await as(f.org_id, f.user_id);
      const [a] = await tx<{ id: string }[]>`select app.apply_to_lead(${publicId}::uuid, ${f.name}, ${message}, null)::text as id`;
      if (a === undefined) throw new Error('impossible: app.apply_to_lead returned no row');
      add('lead_applications', 1);
      await as(DEV.orgId, DEV.userId);
      if (shortlist) await tx`select app.set_application_status(${a.id}::uuid, 'shortlisted')`;
    }

    /* ── Billing ── */
    const directory = new Map((await tx<{ id: string; name: string }[]>`
      select id::text, name from production_houses where org_id = ${DEV.orgId}::uuid
      union all select id::text, name from vendors where org_id = ${DEV.orgId}::uuid`).map((r) => [r.id, r.name]));
    for (const d of DOCS) {
      const partyId = 'house' in d.party ? d.party.house : d.party.vendor;
      const party = directory.get(partyId);
      if (party === undefined) { missing.push(`the directory row ${partyId}`); continue; }
      const [there] = await tx<{ id: string }[]>`select id::text from bill_documents where id = ${d.id}::uuid`;
      if (there !== undefined) continue;
      const issued = day(today, d.issuedInDays);
      const taken = (await tx<{ number: string }[]>`select number from bill_documents where org_id = ${DEV.orgId}::uuid and doc_type = ${d.type}`).map((r) => r.number);
      const number = ledger.nextNumber(d.type, issued.slice(0, 4), taken);
      const [credited] = d.creditFor === null ? [] : await tx<{ number: string }[]>`select number from bill_documents where id = ${d.creditFor}::uuid`;
      // Both sides are in Maharashtra, so CGST + SGST: the mode a person picks for a sale inside one state.
      await tx`insert into bill_documents (id, org_id, doc_type, number, issued_on, due_on, reference, production_house_id, vendor_id, party_name,
          gst_mode, round_off, ship_minor, discount_minor, notes, terms, template, status, currency, created_by)
        values (${d.id}::uuid, ${DEV.orgId}::uuid, ${d.type}, ${number}, ${issued}::date, ${d.dueInDays === null ? null : day(today, d.dueInDays)}::date,
          ${credited?.number ?? null}, ${'house' in d.party ? partyId : null}, ${'vendor' in d.party ? partyId : null}, ${party},
          'intra', false, 0, 0, ${d.notes}, ${d.terms}, 'reg', 'sent', 'INR', ${DEV.userId}::uuid)`;
      add('bill_documents', 1);
      for (const [pos, [name, hsn, quantity, unit, rateMinor, taxPct]] of d.lines.entries()) {
        await tx`insert into bill_document_lines (org_id, document_id, position, name, hsn, quantity, unit, rate_minor, discount_pct, tax_pct)
          values (${DEV.orgId}::uuid, ${d.id}::uuid, ${pos}, ${name}, ${hsn}, ${quantity}, ${unit}, ${rateMinor}, 0, ${taxPct})`;
        add('bill_document_lines', 1);
      }
    }
    const bank = await tx`insert into bank_accounts (id, org_id, name, account_last4, created_by)
      values (${U.bank}::uuid, ${DEV.orgId}::uuid, 'Studio current account', '4821', ${DEV.userId}::uuid) on conflict (id) do nothing returning id`;
    add('bank_accounts', bank.length);
    const paidDoc = DOCS.find((d) => d.paid);
    // What the paid invoice comes to, summed by the API's own code from the lines as written.
    const paidMinor = paidDoc === undefined ? undefined : ledger.totals({
      gstMode: 'intra', roundOff: false, shipMinor: 0, discountMinor: 0,
      lines: paidDoc.lines.map(([, , quantity, , rateMinor, taxPct]) => ({ quantity, rateMinor, discountPct: 0, taxPct })),
    }).grandMinor;
    for (const [i, [days, description, inMinor, outMinor]] of STATEMENT.entries()) {
      const inAmount = inMinor ?? paidMinor;
      if (inAmount === undefined) continue;
      const line = await tx`insert into bank_statement_lines (id, org_id, line_on, description, money_in_minor, money_out_minor, currency, created_by)
        values (${U.bankLines[i] ?? ''}::uuid, ${DEV.orgId}::uuid, ${day(today, days)}::date, ${description}, ${inAmount}, ${outMinor}, 'INR', ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('bank_statement_lines', line.length);
    }
    if (paidDoc !== undefined && paidMinor !== undefined) {
      // His match: the line pays the document, recorded as a payment naming the line, on the line's day.
      const pay = await tx`insert into bill_payments (id, org_id, document_id, amount_minor, paid_on, bank_line_id, created_by)
        select ${U.payment}::uuid, ${DEV.orgId}::uuid, ${paidDoc.id}::uuid, ${paidMinor}::bigint, l.line_on, l.id, ${DEV.userId}::uuid
        from bank_statement_lines l where l.id = ${U.bankLines[0]}::uuid and exists (select 1 from bill_documents where id = ${paidDoc.id}::uuid)
        on conflict do nothing returning id`;
      add('bill_payments', pay.length);
    }

    /* ── Inventory ── */
    const [sheet] = await tx<{ locked: boolean }[]>`select locked from catalogue_sheets where org_id = ${DEV.orgId}::uuid`;
    if (sheet?.locked === true) missing.push('room on the inventory sheet (it is locked, and a locked sheet takes no rows)');
    else {
      for (const [category, name, vendor, sku, hsn, quantity, unit, sizes, color, location, moq, rateMinor, gst] of PRODUCTS) {
        const maker = directory.get(vendor) ?? null;
        const p = await tx`insert into catalogue_products (org_id, position, category, name, brand, sku, hsn, quantity, unit, sizes, color, supplier, location, moq,
            rate_minor, currency, gst_rate, created_by)
          select ${DEV.orgId}::uuid, coalesce((select max(position) + 1 from catalogue_products where org_id = ${DEV.orgId}::uuid), 0), ${category}::text, ${name}::text,
            ${maker}::text, ${sku}::text, ${hsn}::text, ${quantity}::numeric, ${unit}::text, ${sizes}::text, ${color}::text, ${maker}::text, ${location}::text,
            ${moq}::numeric, ${rateMinor}::bigint, 'INR', ${gst}::numeric, ${DEV.userId}::uuid
          on conflict (org_id, lower(sku)) where sku is not null do nothing returning id`;
        add('catalogue_products', p.length);
      }
    }

    /* ── Marketplace ── */
    for (const [title, wasMinor, dayRate, deposit] of RENTABLE) {
      // Only a listing as tier N left it: a price somebody changed since is theirs.
      const changed = await tx<{ id: string }[]>`
        update market_listings set offer = 'both', price_minor = ${dayRate}, sale_price_minor = ${wasMinor}, deposit_minor = ${deposit}, condition = 'good', updated_at = now()
        where org_id = ${DEV.orgId}::uuid and title = ${title} and offer = 'sell' and price_minor = ${wasMinor} and deposit_minor is null returning id::text`;
      rentable += changed.length;
      for (const c of changed) {
        const [pub] = await tx<{ id: string }[]>`select id::text from public_listings where listing_id = ${c.id}::uuid`;
        if (pub === undefined) continue;
        await as(DEV.orgId, DEV.userId);
        await tx`select app.publish_listing(${c.id}::uuid)`;
      }
    }
    const [first] = RENTABLE;
    const sol = person('sol');
    const [listing] = first === undefined ? [] : await tx<{ id: string; created_by: string; deposit: string | null }[]>`
      select id::text, created_by::text, deposit_minor::text as deposit from market_listings where org_id = ${DEV.orgId}::uuid and title = ${first[0]} and status = 'listed'`;
    if (listing === undefined || sol === undefined) missing.push('a listed, rentable piece and a second member to book it');
    else if (listing.deposit === null) missing.push(`a deposit on ${first?.[0] ?? 'the listing'} (somebody changed it, so it is not rentable)`);
    else {
      const [asked] = await tx<{ n: number }[]>`select count(*)::int as n from listing_bookings where listing_id = ${listing.id}::uuid and booker_user_id = ${sol.id}::uuid`;
      if ((asked?.n ?? 0) === 0) {
        for (const [from, to, message, accept] of BOOKINGS) {
          await as(DEV.orgId, sol.id);
          const [b] = await tx<{ id: string }[]>`
            select app.market_request_booking(${listing.id}::uuid, app.cms_today() + ${from}::int, app.cms_today() + ${to}::int, false, ${message})::text as id`;
          if (b === undefined) throw new Error('impossible: app.market_request_booking returned no row');
          add('listing_bookings', 1);
          if (accept) {
            await as(DEV.orgId, listing.created_by);
            await tx`select app.market_decide_booking(${b.id}::uuid, true)`;
          }
        }
      }
    }

    /* ── Tailor Requests: five more workshops in the directory, rated only by stored reviews ── */
    for (const [i, [name, city, speciality, tagline, reviews]] of WORKSHOPS.entries()) {
      const w = await tx`insert into vendors (id, org_id, name, kind, city, speciality, tagline, notes, created_by)
        values (${U.workshops[i] ?? ''}::uuid, ${DEV.orgId}::uuid, ${name}, 'tailor', ${city}, ${speciality}, ${tagline}, 'Seeded demo workshop.', ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('vendors', w.length);
      if (w.length === 0) continue; // already seeded, with its reviews
      for (const [who, rating, comment] of reviews) {
        const p = person(who);
        if (p === undefined) continue;
        const r = await tx`insert into reviews (org_id, vendor_id, rating, comment, created_by)
          values (${DEV.orgId}::uuid, ${U.workshops[i] ?? ''}::uuid, ${rating}, ${comment}, ${p.id}::uuid) on conflict do nothing returning id`;
        add('reviews', r.length);
      }
    }

    /* ── My Library: [folder, kind, the thing] — the words are read from the thing, as POST /library/saves reads them ── */
    type Saved = readonly [string, 'listing' | 'collection_look' | 'collection_version', string];
    const wanted: Saved[] = [['The Long Winter', 'collection_look', U.looks[0]], ['The Long Winter', 'collection_version', U.version]];
    // Tier N's two listings by the studio's other member: a designer keeps a colleague's piece in a wishlist, not her own.
    for (const title of ['Ikat jacket', 'Chikankari kurta']) {
      const [l] = await tx<{ id: string }[]>`select id::text from market_listings where org_id = ${DEV.orgId}::uuid and title = ${title}`;
      if (l === undefined) missing.push(`the listing ${title}`);
      else wanted.unshift(['Wishlist', 'listing', l.id]);
    }
    for (const [folder, kind, ref] of wanted) {
      const words = kind === 'listing'
        ? await tx<{ title: string; subtitle: string; price: string | null }[]>`
            select title, case when city is null then 'Marketplace' else 'Marketplace · ' || city end as subtitle, price_minor::text as price
            from market_listings where id = ${ref}::uuid`
        : kind === 'collection_look'
          ? await tx<{ title: string; subtitle: string; price: string | null }[]>`
              select coalesce(c.canonical_name, 'Ensemble') || ' · ' || coalesce(l.description, 'Untitled look') as title, p.title as subtitle, l.cost_minor::text as price
              from collection_looks l join projects p on p.id = l.project_id left join characters c on c.id = l.character_id where l.id = ${ref}::uuid`
          : await tx<{ title: string; subtitle: string; price: string | null }[]>`
              select v.name as title, p.title as subtitle, null::text as price from collection_plan_versions v join projects p on p.id = v.project_id where v.id = ${ref}::uuid`;
      const [w] = words;
      if (w === undefined) { missing.push(`the ${kind.replace('_', ' ')} to save`); continue; }
      const s = await tx`insert into library_saves (org_id, area, folder, kind, ref_id, title, subtitle, price_minor, saved_by)
        values (${DEV.orgId}::uuid, ${kind === 'listing' ? 'products' : 'plan'}, ${folder}, ${kind}, ${ref}::uuid, ${w.title.slice(0, 200)}, ${w.subtitle.slice(0, 200)},
          ${w.price === null ? null : Number(w.price)}, ${DEV.userId}::uuid)
        on conflict (org_id, kind, ref_id) do nothing returning id`;
      add('library_saves', s.length);
    }
  });

  const total = Object.values(made).reduce((a, b) => a + b, 0);
  const tail = `${rentable > 0 ? ` · ${rentable} of tier N's listings made rentable` : ''}${missing.length > 0 ? ` · not found: ${missing.join('; ')}` : ''}`;
  if (total + rentable === 0) { log(`  tier U  already in place — nothing changed${tail}`); return; }
  log(`  tier U  ${total} rows for sir's 7 December pages — ${Object.entries(made).map(([t, n]) => `${t} ${n}`).join(' · ')}${tail}`);
}
