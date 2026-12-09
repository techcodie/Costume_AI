/**
 * TIER V OF THE DEMO SEED — the pages the demo studio still opened empty.
 *
 * A crawl of the demo after the 8 December deployment found more than half of
 * the designer's pages opening on "No pictures yet", "No team yet", "None yet",
 * where sir's design shows sample content. This tier writes the rows those
 * pages read, for the demo studio and its three productions, the way the app's
 * own flows write them:
 *
 *  - COMPONENTS: a drawn picture for every type on the first tab of each of
 *    the ten subjects — garments, embroideries, prints, bags, cotton, shoes,
 *    jewellery, dyes, buttons, period dress. The type names are the API's own
 *    taxonomy, passed in, never typed here. Each picture is an illustration,
 *    and its caption says so.
 *  - THE PRODUCTION'S RECORDS, for The Long Winter: its team (and a team for
 *    the other two productions, so every hierarchy card has one), locations
 *    READ FROM THE PARSED SCENES, two songs, two brand deals, a merchandise
 *    plan, a glossary, and an actor linked to every parsed character that had
 *    none.
 *  - PROPOSALS: The Long Winter's marked sent on a date, as the records tab
 *    marks a proposal sent by hand — no mail is claimed and no house is named
 *    as its recipient — with the version kept at sending; a draft for Monsoon
 *    Diaries.
 *  - LOOK REVIEWS on the three costumes, each on a drawn picture: one with the
 *    designer's notes and markers, one approved, one waiting.
 *  - SCHEDULES: fittings for the three costumes, a market run, and three shoot
 *    days whose scenes are the current draft's, by key, labelled as the
 *    schedule route labels them.
 *  - MERCHANDISE, DESIGN REQUESTS, BUDGET LEVERS, the other productions'
 *    targets and planned scene counts (the grid says "estimated").
 *  - KNOWLEDGE: three folders of articles (two tagged to The Long Winter),
 *    drawn reference pictures.
 *  - BILLING: cash vouchers, expenses, two bank statements (last four digits
 *    only) and paper bills, each bill a drawn sheet with no words on it.
 *  - DIRECTORY: a profile for every production house, a stock list with no
 *    workshop, measurements for the five characters with none (marked as
 *    sample figures, as tier D marks its own), two families of actors, and a
 *    women's tops chart in the Size Universe started from sir's starting
 *    values — stored as starting values, exactly as "Start from these" stores
 *    them.
 *  - CHARACTER PAGES: drawn gallery pictures and hair & makeup looks for the
 *    three leads.
 *  - THE ROLE STUDIOS: the freelancer's and the tailor's own studios get the
 *    studio-level part of the same shelf (`ownStudioShelf`, called from
 *    demo-roles.mts, which makes those studios) — nothing that needs a script.
 *
 * NOT WRITTEN, ON PURPOSE: a transcript, a video or a recording (no honest
 * media to attach), an inspiration link (it would be an invented URL), a mood
 * (a model's job), a scene on a collection look (the spec script prints no
 * numbers), any platform-wide catalogue row, and any message that claims mail
 * went.
 *
 * Idempotent: rows with a natural key are found by it (`client_id`, a
 * picture's path and hash, a character, a project); rows with none carry fixed
 * `dec0de01-…` ids in 1401–1999; anything that hangs off a row is written only
 * when that row was. Pictures are drawn by `demo-art.mts`, so the same call
 * gives the same bytes and the same key. A second run adds nothing.
 */
import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import {
  bagCard, billCard, fabricCard, footwearCard, garmentCard, hex, jewelleryCard, moodTile, patternCard, swatchTile,
  type Bag, type Look, type Motif, type Necklace, type RGB, type Shoe, type Weave,
} from './demo-art.mts';
import { DEV } from './seed.mts';

type Log = (s: string) => void;
interface Storage { put(key: string, bytes: Uint8Array, type: string): Promise<void> }
interface Core { storageKeyFor(orgId: string, projectId: string, sha256: string): string }

/** A scene of the current draft: its derived key and the label the schedule route gives it. */
export interface DraftScene { key: string; label: string }
/** The components taxonomy as the API sends it (apps/api/src/component-taxonomy.ts). */
export interface Subject { slug: string; categories: readonly { name: string; tabs: readonly { name: string; types: readonly string[] }[] }[] }

/** What this tier reads from the API's own build, passed in by seed-demo.mts. */
export interface FillDeps {
  /** `draftScenesOf` (routes/schedules.ts), run in the studio's org context. */
  draftScenes(projectId: string): Promise<DraftScene[]>;
  /** The proposal as `readProposalRow` reads it — the snapshot the records tab keeps when a proposal is sent. */
  proposalSnapshot(projectId: string): Promise<Record<string, unknown> | null>;
  subjects: readonly Subject[];
  /** sir's starting value for a cell of the women's chart for India (size-universe/template.ts `startingValue`). */
  startingValue(measure: string, size: number): number | null;
  /** The measures his template gives a category (size-universe/template.ts `categoryOf`). */
  measuresOf(gender: 'women', category: string): readonly string[] | null;
}

const uid = (n: number): string => `dec0de01-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = (h: string): RGB => hex(h);

/** Tier V's fixed ids: 1401–1999. */
const V = {
  performers: (k: number): string => uid(1401 + k),
  kbFolders: (k: number): string => uid(1410 + k),
  kbArticles: (k: number): string => uid(1420 + k),
  refs: (k: number): string => uid(1455 + k),
  refFiles: (k: number): string => uid(1470 + k),
  team: (k: number): string => uid(1600 + k),
  locations: (k: number): string => uid(1620 + k),
  songs: (k: number): string => uid(1640 + k),
  deals: (k: number): string => uid(1645 + k),
  merchPlan: (k: number): string => uid(1650 + k),
  terms: (k: number): string => uid(1655 + k),
  collection: uid(1661),
  products: (k: number): string => uid(1662 + k),
  designs: (k: number): string => uid(1667 + k),
  requests: (k: number): string => uid(1672 + k),
  events: (k: number): string => uid(1680 + k),
  vouchers: (k: number): string => uid(1700 + k),
  expenses: (k: number): string => uid(1710 + k),
  statements: (k: number): string => uid(1720 + k),
  bills: (k: number): string => uid(1725 + k),
  billFiles: (k: number): string => uid(1735 + k),
  levers: (k: number): string => uid(1745 + k),
  steps: (k: number): string => uid(1753 + k),
  reviewFiles: (k: number): string => uid(1780 + k),
  gallery: (k: number): string => uid(1790 + k),
  looks: (k: number): string => uid(1800 + k),
  stock: (k: number): string => uid(1820 + k),
  families: (k: number): string => uid(1830 + k),
  pipeline: (k: number): string => uid(1900 + k),
  mou: uid(1920),
  mouClauses: (k: number): string => uid(1921 + k),
} as const;

const PROJECT = { winter: DEV.projectId, monsoon: uid(1001), brave: uid(1002) } as const;
const HOUSE = { pravah: uid(101), vesna: uid(102), milosavljevic: uid(103), yash: uid(104), pravahAds: uid(105) } as const;
const VENDOR = { tailoring: uid(301), fabrics: uid(302), embroidery: uid(303), rentals: uid(304) } as const;
const COSTUME = { alexei: uid(401), maria: uid(402), dubrov: uid(403) } as const;
const BOARD = { lead: uid(601), dayWear: uid(602) } as const;

/* ── the components encyclopedia: one drawing per type on each subject's first tab ── */

const garment = (g: Look['garment'], cloth: string, weave: Weave = 'plain', trim?: string): (() => Buffer) =>
  () => garmentCard({ garment: g, cloth: C(cloth), weave, ...(trim === undefined ? {} : { trim: C(trim) }) });
const pattern = (ground: string, ink: string, m: Motif): (() => Buffer) => () => patternCard(C(ground), C(ink), m);
const cloth = (c: string, w: Weave): (() => Buffer) => () => fabricCard(C(c), w);
const bag = (b: Bag, c: string): (() => Buffer) => () => bagCard(b, C(c));
const shoe = (s: Shoe, c: string): (() => Buffer) => () => footwearCard(s, C(c));
const necklace = (n: Necklace): (() => Buffer) => () => jewelleryCard(n);
const buttons = (c: string, accent: string, w: Weave): (() => Buffer) => () => swatchTile(C(c), w, C(accent), true);

/** [subject slug, type, the drawing, its caption]. A type the taxonomy no longer has is skipped and counted. */
const COMPONENTS: readonly (readonly [string, string, () => Buffer, string])[] = [
  ['garments', 'T-Shirts', garment('tee', '#2f4f6a', 'knit'), 'Crew-neck tee in navy jersey, drawn'],
  ['garments', 'Casual Shirts', garment('shirt', '#6f8fb0', 'linen'), 'Chambray shirt with a patch pocket, drawn'],
  ['garments', 'Formal Shirts', garment('shirt', '#eef0f2', 'plain', '#9aa4ae'), 'White poplin shirt, drawn'],
  ['garments', 'Sweatshirts', garment('sweater', '#8a8f96'), 'Grey marl sweatshirt, drawn'],
  ['garments', 'Sweaters', garment('sweater', '#7a3b2e', 'knit'), 'Rust cable sweater, drawn'],
  ['garments', 'Jackets', garment('jacket', '#5a6b3a', 'twill'), 'Olive field jacket, drawn'],
  ['garments', 'Blazers', garment('jacket', '#1f2a44', 'twill', '#c8a14a'), 'Navy blazer, drawn'],
  ['garments', 'Suits', garment('suit', '#3a3f4a', 'twill'), 'Charcoal two-piece suit, drawn'],
  ['garments', 'Jeans', garment('trousers', '#3b5a85', 'twill'), 'Indigo denim jeans, drawn'],
  ['garments', 'Trousers', garment('trousers', '#a08c6a'), 'Khaki chinos, drawn'],
  ['embroideries', 'Zardozi', pattern('#5a1a24', '#d4ab52', 'butti'), 'Gold zardozi buttis on maroon velvet, drawn'],
  ['embroideries', 'Zari', pattern('#1f2a5a', '#d4ab52', 'stripe'), 'Zari stripes on indigo silk, drawn'],
  ['embroideries', 'Gota patti', pattern('#c2557a', '#e8c66a', 'border'), 'Gota patti border on pink, drawn'],
  ['embroideries', 'Badla', pattern('#1d1d24', '#c9ccd4', 'dots'), 'Silver badla dots on black net, drawn'],
  ['embroideries', 'Tilla', pattern('#1f4a3a', '#d4ab52', 'vine'), 'Tilla vine on bottle green, drawn'],
  ['prints', 'Bagru', pattern('#c9a35a', '#3a2a1e', 'butti'), 'Bagru buttis, black on ochre, drawn'],
  ['prints', 'Sanganeri', pattern('#f3ecdc', '#b23a2e', 'butti'), 'Sanganeri florals, red on cream, drawn'],
  ['prints', 'Ajrakh', pattern('#1f2a5a', '#b23a2e', 'lattice'), 'Ajrakh lattice, madder on indigo, drawn'],
  ['prints', 'Dabu', pattern('#2a3a66', '#d9d2bf', 'vine'), 'Dabu resist vine on indigo, drawn'],
  ['prints', 'Kalamkari', pattern('#e9dcc0', '#5a3a22', 'vine'), 'Kalamkari tendrils on cream, drawn'],
  ['accessories', 'Clutch', bag('clutch', '#7a1f2b'), 'Silk clutch with a flap and clasp, drawn'],
  ['accessories', 'Potli', bag('potli', '#2f5a4a'), 'Velvet potli with a drawstring, drawn'],
  ['accessories', 'Tote', bag('tote', '#c9b38a'), 'Canvas tote, drawn'],
  ['accessories', 'Backpack', bag('backpack', '#3a4a5a'), 'Twill backpack with a front pocket, drawn'],
  ['accessories', 'Sling', bag('sling', '#6b4a2e'), 'Leather sling bag, drawn'],
  ['fabrics', 'Mulmul', cloth('#f3efe6', 'linen'), 'Mulmul, soft open weave, drawn'],
  ['fabrics', 'Khadi', cloth('#e6d8b8', 'linen'), 'Handspun khadi, drawn'],
  ['fabrics', 'Poplin', cloth('#dfe7ef', 'plain'), 'Pale blue poplin, drawn'],
  ['fabrics', 'Denim', cloth('#34507a', 'twill'), 'Indigo denim twill, drawn'],
  ['fabrics', 'Voile', cloth('#f1e4ea', 'silk'), 'Rose voile, drawn'],
  ['footwear', 'Jutti', shoe('jutti', '#8a1f3a'), 'Embroidered jutti, drawn'],
  ['footwear', 'Mojari', shoe('mojari', '#2f3a5a'), 'Mojari with a curled toe, drawn'],
  ['footwear', 'Kolhapuri', shoe('kolhapuri', '#7a4a22'), 'Kolhapuri sandal, drawn'],
  ['footwear', 'Paduka', shoe('paduka', '#5a3a22'), 'Wooden paduka, drawn'],
  ['jewellery', 'Temple', necklace('temple'), 'Temple necklace in gold, drawn'],
  ['jewellery', 'Kundan', necklace('kundan'), 'Kundan necklace, drawn'],
  ['jewellery', 'Polki', necklace('polki'), 'Polki necklace with green drops, drawn'],
  ['jewellery', 'Meenakari', necklace('meenakari'), 'Meenakari enamel necklace, drawn'],
  ['colours', 'Indigo', cloth('#25335e', 'linen'), 'Indigo-dyed cotton, drawn'],
  ['colours', 'Madder', cloth('#9b2d24', 'linen'), 'Madder red on cotton, drawn'],
  ['colours', 'Turmeric', cloth('#d9a521', 'linen'), 'Turmeric yellow on cotton, drawn'],
  ['colours', 'Pomegranate', cloth('#a8823a', 'linen'), 'Pomegranate-rind khaki, drawn'],
  ['colours', 'Henna', cloth('#9a6a2f', 'linen'), 'Henna brown on cotton, drawn'],
  ['trims', 'Shank', buttons('#2b2f3a', '#c8a14a', 'twill'), 'Gilt shank buttons, drawn'],
  ['trims', 'Fabric', buttons('#6a2f3a', '#8a4a56', 'velvet'), 'Self-fabric covered buttons, drawn'],
  ['trims', 'Coconut', buttons('#e9dfcb', '#6b4a2e', 'linen'), 'Coconut shell buttons, drawn'],
  ['trims', 'Pearl', buttons('#2a3a4a', '#efe9da', 'silk'), 'Pearl buttons, drawn'],
  ['trims', 'Metal', buttons('#4a2a2a', '#b8bcc4', 'twill'), 'Pewter metal buttons, drawn'],
  ['period', 'Vedic', garment('cape', '#efe4cc', 'linen', '#c8a14a'), 'A draped wrap, drawn as a starting sketch'],
  ['period', 'Gupta', garment('dress', '#b5652e', 'silk', '#c8a14a'), 'A pleated draped silhouette, drawn as a starting sketch'],
  ['period', 'Rajput', garment('sherwani', '#a3262e', 'zari'), 'An angarkha-style long coat, drawn as a starting sketch'],
  ['period', 'Chola', garment('tunic', '#2f5a4a', 'silk', '#c8a14a'), 'A bordered tunic, drawn as a starting sketch'],
];

/* ── people ── */

/** Actors for the parsed characters who have none, by the character's parsed name. Invented names. */
const ACTORS: readonly (readonly [string, string])[] = [
  ['VIKTORIA', 'Ilse Marrow'], ['SERGEI', 'Oskar Lenn'], ['DUBROV', 'Bram Tollef'],
  ['YEVGENI', 'Kasimir Dole'], ['OSIPOV', 'Anton Rusk'], ['PETYA', 'Pip Arlo'],
];

/** Sample measurements for the characters with none — the same order of magnitude as tier D's, and marked the same way. */
const MEASURED: readonly (readonly [string, number, number, string, number, number, number, number, number, number, number, number, number, string])[] = [
  // name, height, weight, body type, chest, waist, hips, shoulder, sleeve, inseam, neck, arm, thigh, shoe
  ['VIKTORIA', 165, 56, 'slim', 86, 66, 92, 38, 57, 77, 33, 55, 51, '37 EU'],
  ['SERGEI', 180, 84, 'athletic', 104, 88, 100, 48, 65, 83, 41, 63, 59, '44 EU'],
  ['YEVGENI', 174, 78, 'average', 100, 90, 99, 46, 62, 79, 40, 60, 57, '42 EU'],
  ['OSIPOV', 178, 92, 'broad', 112, 102, 106, 50, 63, 80, 44, 61, 63, '43 EU'],
  ['PETYA', 170, 64, 'slim', 92, 76, 92, 43, 60, 78, 37, 58, 53, '41 EU'],
];

/** Stands for the production's own director, as its details name them; the row is left out where they name none. */
const DIRECTOR = '';
/** [project, name, role, department, reports to (index within the production's rows) or null, city]. */
type Member = readonly [string, string, string, string, number | null, string];
const TEAM: readonly Member[] = [
  [PROJECT.winter, 'Ananya Iyer', 'Costume designer', 'Costume', null, 'Mumbai'],
  [PROJECT.winter, 'Mira Sethi', 'Associate costume designer', 'Costume', 0, 'Mumbai'],
  [PROJECT.winter, 'Rhea Menon', 'Fabric buyer', 'Costume', 1, 'Mumbai'],
  [PROJECT.winter, 'Neha Joshi', 'Wardrobe supervisor', 'Costume', 1, 'Mumbai'],
  [PROJECT.winter, 'Sol Reyes', 'Cutter and fitter', 'Costume', 3, 'Mumbai'],
  [PROJECT.winter, DIRECTOR, 'Director', 'Direction', null, 'Mumbai'],
  [PROJECT.winter, 'Tara Nair', 'Line producer', 'Production', null, 'Mumbai'],
  [PROJECT.winter, 'Ira Bose', 'Hair and makeup head', 'Hair & Makeup', null, 'Mumbai'],
  [PROJECT.monsoon, 'Ananya Iyer', 'Costume designer', 'Costume', null, 'Mumbai'],
  [PROJECT.monsoon, 'Neha Joshi', 'Wardrobe supervisor', 'Costume', 0, 'Mumbai'],
  [PROJECT.monsoon, 'Rhea Menon', 'Fabric buyer', 'Costume', 0, 'Mumbai'],
  [PROJECT.monsoon, DIRECTOR, 'Director', 'Direction', null, 'Mumbai'],
  [PROJECT.brave, 'Ananya Iyer', 'Costume stylist', 'Costume', null, 'Mumbai'],
  [PROJECT.brave, 'Sol Reyes', 'Styling assistant', 'Costume', 0, 'Mumbai'],
  [PROJECT.brave, DIRECTOR, 'Director', 'Direction', null, 'Mumbai'],
  [PROJECT.brave, 'Nikhil Shah', 'Agency producer', 'Production', null, 'Mumbai'],
];

/* ── knowledge ── */

const FOLDERS: readonly (readonly [string, string])[] = [
  ['Fabric and care', 'Materials'], ['Fitting room', 'Process'], ['Period research', 'Research'],
];
/** [folder index, title, tags, body, tagged to The Long Winter]. */
const ARTICLES: readonly (readonly [number, string, readonly string[], string, boolean])[] = [
  [0, 'Caring for heavy melton on location', ['wool', 'care', 'location'],
    'Brush with the nap after every wear and hang on a shaped hanger overnight. Steam from the inside; never press the face of the cloth. On wet exterior days keep two coats per lead in rotation so one can dry, and pack cedar blocks rather than mothballs in the trunks.', true],
  [0, 'Dry-cleaning schedule for principal cast', ['care', 'schedule'],
    'Principals: shirts laundered daily, outer layers spot-cleaned daily and dry-cleaned weekly. Keep a continuity photo before every clean. Doubles are cleaned on the same day as the hero so they age together.', false],
  [1, 'Fitting checklist for principal cast', ['fitting', 'checklist'],
    'Before: toile pressed, pins, chalk, tape, the measurement card printed. During: photograph front, side and back in every layer, note the actor\'s comfort, mark alterations on the garment and on the card. After: update the fitting card the same day and send the notes to the cutter.', true],
  [1, 'Booking fittings around the shoot', ['fitting', 'schedule'],
    'Book first fittings three weeks before the shoot day, a second fitting a week later, and leave the last week for finishing. Group fittings by actor, not by garment, so nobody is called twice in a day.', false],
  [2, 'Reading a costume plot', ['breakdown', 'continuity'],
    'The costume plot lists every change per character in story order. Read it against the scene breakdown: a change happens only where the story time or place moves, and every change needs its own number on the rail.', false],
  [2, 'Ageing and breakdown, in short', ['ageing', 'technique'],
    'Work from the body outwards: wear first shows at elbows, knees, cuffs and the hem. Sand and grate before you dye; tea and coffee give warm age, fuller\'s earth gives dust. Always break down the double with the hero.', false],
];

/** Reference pictures: [title, note, the drawing]. */
const REFERENCES: readonly (readonly [string, string, () => Buffer])[] = [
  ['Greatcoat silhouette', 'Long, double-breasted, heavy collar — for the leads\' exteriors.', () => garmentCard({ garment: 'greatcoat', cloth: C('#2f3a4a'), weave: 'twill' })],
  ['Day dress in grey wool', 'Plain bodice, full skirt, darker belt.', () => garmentCard({ garment: 'dress', cloth: C('#6a6f78'), weave: 'linen', trim: C('#3a3f48') })],
  ['Winter palette', 'Slate, oxblood, bone and brass.', () => moodTile([C('#3a4656'), C('#6e1f2a'), C('#e6dcc6'), C('#b08a3e')], { garment: 'coat', cloth: C('#3a4656'), weave: 'twill' })],
  ['Melton swatch', 'The 560 gsm charcoal, as ordered.', () => fabricCard(C('#3b3d42'), 'twill')],
  ['Knit for the night watch', 'Rib knit, high neck.', () => garmentCard({ garment: 'sweater', cloth: C('#4a4f45'), weave: 'knit' })],
  ['Braid and buttons', 'Gilt buttons on navy for the uniform coats.', () => swatchTile(C('#1f2a44'), 'twill', C('#c8a14a'), true)],
];

/** Studio stock with no workshop: [name, category, unit, on hand, reorder at, where]. */
const STOCK: readonly (readonly [string, string, string, number, number | null, string])[] = [
  ['Charcoal melton (studio stock)', 'fabric', 'm', 18, 6, 'Rack B, bolt 3'],
  ['Horn buttons, 24 mm', 'button', 'pc', 120, 40, 'Drawer 12'],
  ['Brass hooks and bars', 'trim', 'pk', 6, 2, 'Drawer 7'],
  ['Knitted shawls, bone', 'accessory', 'pc', 9, null, 'Rail 4'],
];

/* ── the shelf every studio keeps, whatever its productions: written for the demo studio and the role studios ── */

interface Pic { key: string; sha: string; size: number }
interface Shelf { components: Pic[]; refs: Pic[]; bills: Pic[] }
/** One studio's writes: its org and the person writing, the counters, and the fixed ids of its rows. */
interface Ctx {
  tx: postgres.TransactionSql; orgId: string; userId: string;
  add(table: string, n: number): void; missing: string[];
  ids: { kbFolder(k: number): string; kbArticle(k: number): string; ref(k: number): string; refFile(k: number): string; stock(k: number): string };
}
type SizeDeps = Pick<FillDeps, 'measuresOf' | 'startingValue'>;

/** Pictures are stored before any transaction: a PUT is not something a rollback undoes. Same drawing, same key. */
async function storer(storage: Storage, core: Core, orgId: string): Promise<(bytes: Buffer, project: string) => Promise<Pic>> {
  return async (bytes, project) => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(orgId, project, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    return { key, sha, size: bytes.length };
  };
}

async function storeShelf(store: (bytes: Buffer, project: string) => Promise<Pic>, projectId: string): Promise<Shelf> {
  const shelf: Shelf = { components: [], refs: [], bills: [] };
  // A component picture is attached to a production, as the components route attaches it.
  for (const [, , draw] of COMPONENTS) shelf.components.push(await store(draw(), projectId));
  for (const [, , draw] of REFERENCES) shelf.refs.push(await store(draw(), 'org'));
  for (let k = 0; k < 3; k += 1) shelf.bills.push(await store(billCard(C(['#f7f3ea', '#fbf7ee', '#f2efe6'][k] ?? '#f7f3ea'), C('#2a2a2a'), 4 + k * 2), 'org'));
  return shelf;
}

async function writeComponents(c: Ctx, subjects: readonly Subject[], pics: readonly Pic[]): Promise<void> {
  const { tx } = c;
  for (const [i, [slug, type, , caption]] of COMPONENTS.entries()) {
    const subject = subjects.find((s) => s.slug === slug);
    const category = subject?.categories[0];
    const tab = category?.tabs[0];
    const pic = pics[i];
    if (subject === undefined || category === undefined || tab === undefined || !tab.types.includes(type) || pic === undefined) {
      c.missing.push(`the component type ${slug} › ${type}`);
      continue;
    }
    const r = await tx`
      insert into component_pictures (org_id, subject, category, tab, type, caption, tags, storage_key, sha256, media_type, byte_size, created_by)
      values (${c.orgId}::uuid, ${slug}, ${category.name}, ${tab.name}, ${type}, ${caption}, ${['drawn']}::text[],
              ${pic.key}, ${pic.sha}, 'image/png', ${pic.size}, ${c.userId}::uuid)
      on conflict (org_id, subject, category, tab, type, sha256) do nothing returning id`;
    c.add('component_pictures', r.length);
  }
}

/** The knowledge folders and articles; returns the articles written in this run, by their place in ARTICLES. */
async function writeKnowledge(c: Ctx): Promise<Set<number>> {
  const { tx } = c;
  const fresh = new Set<number>();
  for (const [k, [name, category]] of FOLDERS.entries()) {
    const r = await tx`insert into kb_folders (id, org_id, client_id, position, name, category, created_by)
      values (${c.ids.kbFolder(k)}::uuid, ${c.orgId}::uuid, ${c.ids.kbFolder(k)}, ${k}, ${name}, ${category}, ${c.userId}::uuid)
      on conflict (org_id, client_id) do nothing returning id`;
    c.add('kb_folders', r.length);
  }
  for (const [k, [folder, title, tags, body]] of ARTICLES.entries()) {
    const [f] = await tx<{ id: string }[]>`select id::text from kb_folders where org_id = ${c.orgId}::uuid and client_id = ${c.ids.kbFolder(folder)}`;
    if (f === undefined) { c.missing.push(`the knowledge folder ${folder}`); continue; }
    const r = await tx<{ id: string }[]>`insert into kb_articles (id, org_id, folder_id, client_id, position, title, body, tags, created_by)
      values (${c.ids.kbArticle(k)}::uuid, ${c.orgId}::uuid, ${f.id}::uuid, ${c.ids.kbArticle(k)}, ${k}, ${title}, ${body}, ${[...tags]}::text[], ${c.userId}::uuid)
      on conflict (org_id, client_id) do nothing returning id::text`;
    c.add('kb_articles', r.length);
    if (r.length > 0) fresh.add(k);
  }
  return fresh;
}

async function writeReferences(c: Ctx, pics: readonly Pic[]): Promise<void> {
  const { tx } = c;
  for (const [k, [title, refNote]] of REFERENCES.entries()) {
    const pic = pics[k];
    if (pic === undefined) continue;
    const f = await tx`insert into org_files (id, org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${c.ids.refFile(k)}::uuid, ${c.orgId}::uuid, 'picture', ${pic.key}, ${pic.sha}, ${pic.size}, 'image/png',
              ${`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`}, ${c.userId}::uuid)
      on conflict (id) do nothing returning id`;
    c.add('org_files', f.length);
    const r = await tx`insert into reference_pictures (org_id, client_id, position, title, note, file_id, created_by)
      values (${c.orgId}::uuid, ${c.ids.ref(k)}, ${k}, ${title}, ${refNote}, ${c.ids.refFile(k)}::uuid, ${c.userId}::uuid)
      on conflict (org_id, client_id) do nothing returning id`;
    c.add('reference_pictures', r.length);
  }
}

async function writeStock(c: Ctx): Promise<void> {
  for (const [k, [name, category, unit, onHand, reorder, place]] of STOCK.entries()) {
    const r = await c.tx`insert into inventory_items (id, org_id, name, category, unit, on_hand, received, reorder_level, location_note, created_by)
      values (${c.ids.stock(k)}::uuid, ${c.orgId}::uuid, ${name}, ${category}, ${unit}, ${onHand}, ${onHand}, ${reorder}, ${place}, ${c.userId}::uuid)
      on conflict (id) do nothing returning id`;
    c.add('inventory_items', r.length);
  }
}

/** Women's tops for India in the Size Universe, filled as "Start from these" fills a chart: starting values, marked as such. */
async function writeSizeChart(c: Ctx, deps: SizeDeps): Promise<void> {
  const measures = deps.measuresOf('women', 'Tops');
  if (measures === null) { c.missing.push('the Size Universe category Tops'); return; }
  const [chart] = await c.tx<{ id: string }[]>`insert into size_universe_charts (org_id, country, gender, category, created_by)
    values (${c.orgId}::uuid, 'IN', 'women', 'Tops', ${c.userId}::uuid)
    on conflict (org_id, country, gender, category) do nothing returning id::text`;
  if (chart === undefined) return; // a chart somebody already started is left as it is
  c.add('size_universe_charts', 1);
  for (const m of measures) {
    for (let size = 0; size < 8; size += 1) {
      const v = deps.startingValue(m, size);
      if (v === null) continue;
      await c.tx`insert into size_universe_values (chart_id, org_id, measure, size_index, value_cm, source, updated_by)
        values (${chart.id}::uuid, ${c.orgId}::uuid, ${m}, ${size}, ${v}, 'start', ${c.userId}::uuid)`;
      c.add('size_universe_values', 1);
    }
  }
}

/* ── the run ── */

export async function tierV(sql: postgres.Sql, storage: Storage, core: Core, deps: FillDeps, log: Log): Promise<void> {
  const made: Record<string, number> = {};
  const add = (table: string, n: number): void => { if (n > 0) made[table] = (made[table] ?? 0) + n; };
  const missing: string[] = [];

  const store = await storer(storage, core, DEV.orgId);
  const shelf = await storeShelf(store, DEV.projectId);
  const reviewPics = [
    await store(garmentCard({ garment: 'greatcoat', cloth: C('#2f3a4a'), weave: 'twill' }), PROJECT.winter),
    await store(garmentCard({ garment: 'dress', cloth: C('#5a6b7a'), weave: 'linen', trim: C('#b93c26') }), PROJECT.winter),
    await store(garmentCard({ garment: 'suit', cloth: C('#3f3a36'), weave: 'twill' }), PROJECT.winter),
  ];
  /** Gallery pictures per lead: [costume picture, a fabric, a palette]. */
  const galleryPics = new Map<string, Pic[]>([
    ['ALEXEI', [reviewPics[0] as Pic, await store(fabricCard(C('#2f3a4a'), 'twill'), PROJECT.winter),
      await store(moodTile([C('#2f3a4a'), C('#8a7a5a'), C('#c8a14a'), C('#1c2a3a')], { garment: 'greatcoat', cloth: C('#2f3a4a'), weave: 'twill' }), PROJECT.winter)]],
    ['MARIA', [reviewPics[1] as Pic, await store(fabricCard(C('#5a6b7a'), 'linen'), PROJECT.winter),
      await store(moodTile([C('#5a6b7a'), C('#d8ccb4'), C('#b93c26'), C('#3a3f48')], { garment: 'dress', cloth: C('#5a6b7a'), weave: 'linen' }), PROJECT.winter)]],
    ['DUBROV', [reviewPics[2] as Pic, await store(fabricCard(C('#3f3a36'), 'twill'), PROJECT.winter)]],
  ]);

  // Read through the API's own code, outside the write transaction.
  const scenes = await deps.draftScenes(PROJECT.winter);
  if (scenes.length === 0) missing.push('the current draft of The Long Winter (no shoot days written)');

  await sql.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
    await tx`select set_config('app.current_user', ${DEV.userId}, true)`;
    const day = (days: number) => tx`(app.cms_today() + ${days}::int)`;
    const characters = new Map((await tx<{ id: string; name: string }[]>`
      select id::text, canonical_name as name from characters where project_id = ${PROJECT.winter}::uuid`).map((c) => [c.name, c.id]));
    const character = (name: string): string | null => {
      const id = characters.get(name);
      if (id === undefined) missing.push(`the character ${name}`);
      return id ?? null;
    };
    const directors = new Map((await tx<{ id: string; director: string | null }[]>`
      select id::text, director from projects where id = any(${Object.values(PROJECT)}::uuid[]) and archived_at is null`).map((p) => [p.id, p.director]));
    const projects = new Set(directors.keys());
    for (const [name, p] of Object.entries(PROJECT)) if (!projects.has(p)) missing.push(`the production ${name}`);
    const ctx: Ctx = {
      tx, orgId: DEV.orgId, userId: DEV.userId, add, missing,
      ids: { kbFolder: V.kbFolders, kbArticle: V.kbArticles, ref: V.refs, refFile: V.refFiles, stock: V.stock },
    };

    /* ── the components encyclopedia ── */
    await writeComponents(ctx, deps.subjects, shelf.components);

    /* ── actors for the characters with none, and their families ── */
    for (const [k, [name, actor]] of ACTORS.entries()) {
      const cid = character(name);
      if (cid === null) continue;
      const [cast] = await tx`select 1 from character_performers where character_id = ${cid}::uuid`;
      if (cast !== undefined) continue; // somebody already cast this character: no second actor
      const p = await tx`insert into performers (id, org_id, name, notes, created_by)
        values (${V.performers(k)}::uuid, ${DEV.orgId}::uuid, ${actor}, 'Sample actor — an invented name in the demo studio.', ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('performers', p.length);
      const l = await tx`insert into character_performers (character_id, performer_id, org_id, linked_by)
        values (${cid}::uuid, ${V.performers(k)}::uuid, ${DEV.orgId}::uuid, ${DEV.userId}::uuid)
        on conflict (character_id) do nothing returning character_id`;
      add('character_performers', l.length);
    }
    const actorIds = (await tx<{ id: string }[]>`
      select id::text from performers where id = any(${ACTORS.map((_, k) => V.performers(k))}::uuid[]) order by id`).map((r) => r.id);
    const everyActor = (await tx<{ id: string }[]>`
      select distinct cp.performer_id::text as id from character_performers cp join characters c on c.id = cp.character_id
      where c.project_id = ${PROJECT.winter}::uuid`).map((r) => r.id);
    const groups: readonly (readonly [string, string, readonly string[]])[] = [
      ['The Long Winter — principal cast', 'Everyone cast in The Long Winter, so their sizes carry to the next production.', everyActor],
      ['Regular ensemble', 'Actors this studio books again and again.', actorIds.slice(0, 3)],
    ];
    for (const [k, [name, description, members]] of groups.entries()) {
      const g = await tx`insert into performer_groups (id, org_id, name, description, created_by)
        values (${V.families(k)}::uuid, ${DEV.orgId}::uuid, ${name}, ${description}, ${DEV.userId}::uuid)
        on conflict do nothing returning id`;
      add('performer_groups', g.length);
      if (g.length === 0) continue;
      for (const performer of members) {
        const m = await tx`insert into performer_group_members (group_id, performer_id, org_id, added_by)
          values (${V.families(k)}::uuid, ${performer}::uuid, ${DEV.orgId}::uuid, ${DEV.userId}::uuid) on conflict do nothing returning group_id`;
        add('performer_group_members', m.length);
      }
    }

    /* ── measurements for the characters with none, marked as tier D marks its own ── */
    const note = 'Sample measurements — seeded demo data, not a real fitting.';
    for (const [name, height, weight, body, chest, waist, hips, shoulder, sleeve, inseam, neck, arm, thigh, shoe] of MEASURED) {
      const cid = character(name);
      if (cid === null) continue;
      const m = await tx`
        insert into character_measurements (
          org_id, project_id, character_id, height_cm, weight_kg, body_type,
          chest_cm, waist_cm, hips_cm, shoulder_width_cm, sleeve_length_cm, inseam_cm,
          neck_cm, arm_length_cm, thigh_cm, shoe_size, preferred_unit, notes)
        values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${cid}::uuid, ${height}, ${weight}, ${body},
          ${chest}, ${waist}, ${hips}, ${shoulder}, ${sleeve}, ${inseam}, ${neck}, ${arm}, ${thigh}, ${shoe}, 'cm', ${note})
        on conflict (character_id) do nothing returning id`;
      add('character_measurements', m.length);
    }

    /* ── the productions' teams ── */
    for (const [k, [project, named, role, department, boss, city]] of TEAM.entries()) {
      if (!projects.has(project)) continue;
      const name = named === DIRECTOR ? directors.get(project)?.trim() ?? '' : named;
      if (name === '') continue;
      // `boss` counts within the production's own rows, which sit together and come before the rows reporting to them.
      const bossId = boss === null ? null : V.team(TEAM.findIndex((x) => x[0] === project) + boss);
      const r = await tx`insert into project_team_members (id, org_id, project_id, client_id, position, name, role, department, city, reports_to, created_by)
        values (${V.team(k)}::uuid, ${DEV.orgId}::uuid, ${project}::uuid, ${V.team(k)}, ${k}, ${name}, ${role}, ${department}, ${city},
                ${bossId}::uuid, ${DEV.userId}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('project_team_members', r.length);
    }

    /* ── The Long Winter's records: locations read from the parsed scenes ── */
    const places = await tx<{ location: string; int_ext: string[]; times: string[] }[]>`
      select s.location, array_agg(distinct s.int_ext) filter (where s.int_ext is not null) as int_ext,
             array_agg(distinct lower(s.time_of_day)) filter (where s.time_of_day is not null) as times
      from scenes s
      where s.script_id = (select id from scripts where project_id = ${PROJECT.winter}::uuid order by created_at desc, id desc limit 1)
        and s.location is not null
      group by s.location order by min(s.scene_index)`;
    const titled = (s: string): string => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
    for (const [k, p] of places.slice(0, 12).entries()) {
      const ie = (p.int_ext ?? []).filter((x) => x === 'INT' || x === 'EXT');
      const intExt = ie.length === 2 ? 'INT/EXT' : ie[0] ?? null;
      const times = (p.times ?? []).filter((t) => /^[a-z ]{1,20}$/.test(t));
      const r = await tx`insert into project_locations (org_id, project_id, client_id, position, name, int_ext, scenes_note, created_by)
        values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${V.locations(k)}, ${k}, ${titled(p.location).slice(0, 200)}, ${intExt},
                ${times.length === 0 ? null : `In the script at: ${times.join(', ')}`}, ${DEV.userId}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('project_locations', r.length);
    }

    const songs: readonly (readonly [string, string, string, string])[] = [
      ['Snowfall lullaby', 'Meher Lal', 'Kiran Das', 'MARIA in the grey wool day dress; a knitted shawl for the second verse.'],
      ['Harbour waltz', 'Arvind Rao', 'Kiran Das', 'Ensemble in greatcoats; ALEXEI\'s collar up, no cap.'],
    ];
    for (const [k, [title, singer, choreographer, looks]] of songs.entries()) {
      const r = await tx`insert into project_songs (org_id, project_id, client_id, position, title, singer, choreographer, looks_note, created_by)
        values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${V.songs(k)}, ${k}, ${title}, ${singer}, ${choreographer}, ${looks}, ${DEV.userId}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('project_songs', r.length);
    }

    const deals: readonly (readonly [string, string, string, string, number | null, string, string])[] = [
      ['Northbrook Knitwear', 'Cable-knit scarves', 'ALEXEI', 'Product placement', 25_000_000, 'Signed', 'Lena Varga'],
      ['Kestrel Watches', 'Steel field watch', 'DUBROV', 'Wardrobe credit', null, 'In talks', 'Omar Haddad'],
    ];
    for (const [k, [brand, product, who, type, value, status, contact]] of deals.entries()) {
      const r = await tx`insert into brand_deals (org_id, project_id, client_id, position, brand, product, character_id, deal_type, value_minor, currency, contact_name, email, status, created_by)
        values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${V.deals(k)}, ${k}, ${brand}, ${product}, ${character(who)}::uuid, ${type}, ${value}, 'INR',
                ${contact}, ${`${contact.split(' ')[0]?.toLowerCase() ?? 'contact'}@demo.example`}, ${status}, ${DEV.userId}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('brand_deals', r.length);
    }

    const plan: readonly (readonly [string, string, string, string, string, Record<string, number>, number, string])[] = [
      ['T-shirt', 'Crew', 'Crew tee', 'Charcoal', 'Title lettering across the back', { S: 20, M: 40, L: 40, XL: 20 }, 45_000, 'Approved'],
      ['Hoodie', 'Cast and heads of department', 'Wrap hoodie', 'Navy', 'Small crest on the chest, date on the sleeve', { S: 6, M: 10, L: 10, XL: 4 }, 120_000, 'Finalized'],
      ['Poster', 'Premiere guests', 'Teaser poster', 'Slate and bone', 'The greatcoat silhouette in snow', {}, 18_000, 'Pending'],
    ];
    for (const [k, [category, forWhom, name, colour, graphics, sizes, budget, review]] of plan.entries()) {
      const r = await tx`insert into merch_plan_items (org_id, project_id, client_id, position, category, for_whom, name, colour, graphics, sizes, unit_budget_minor, currency, review, created_by)
        values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${V.merchPlan(k)}, ${k}, ${category}, ${forWhom}, ${name}, ${colour}, ${graphics},
                ${tx.json(sizes)}, ${budget}, 'INR', ${review}, ${DEV.userId}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('merch_plan_items', r.length);
    }

    const terms: readonly (readonly [string, string])[] = [
      ['Melton', 'A dense, felted wool cloth with no visible weave — the coats are cut from it.'],
      ['Toile', 'A trial version of a garment in cheap cloth, fitted before the real fabric is cut.'],
      ['Hero and double', 'The hero is the costume the actor wears on camera; the double is its copy for stunts or a second unit.'],
      ['Breakdown', 'Ageing a costume — sanding, dyeing, staining — so it looks lived in.'],
      ['Costume plot', 'The list of every costume change per character, in story order.'],
    ];
    for (const [k, [word, meaning]] of terms.entries()) {
      const r = await tx`insert into project_terms (org_id, project_id, client_id, position, word, meaning, created_by)
        values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${V.terms(k)}, ${k}, ${word}, ${meaning}, ${DEV.userId}::uuid)
        on conflict do nothing returning id`;
      add('project_terms', r.length);
    }

    /* ── knowledge: folders, articles, research tagged to the production ── */
    const fresh = await writeKnowledge(ctx);
    for (const [k, [, , , , tagged]] of ARTICLES.entries()) {
      if (!fresh.has(k) || !tagged) continue;
      const t = await tx`insert into research_tags (org_id, article_id, tag_kind, tag_ref, project_id, created_by)
        values (${DEV.orgId}::uuid, ${V.kbArticles(k)}::uuid, 'project', ${PROJECT.winter}, ${PROJECT.winter}::uuid, ${DEV.userId}::uuid)
        on conflict do nothing returning id`;
      add('research_tags', t.length);
    }
    await writeReferences(ctx, shelf.refs);

    /* ── proposals: The Long Winter's sent on a date, Monsoon Diaries' a draft ── */
    const intro = 'A costume plan for The Long Winter: a winter palette of slate, oxblood and bone, heavy wool for the exteriors, and a build-and-rent mix that keeps the leads in made-to-measure coats.';
    const [winterProposal] = await tx<{ id: string }[]>`
      insert into proposals (org_id, project_id, intro, sections_off, status, sent_at, title, template_key, created_by)
      select ${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${intro}, '{}'::text[], 'sent', ${day(-6)}::timestamptz,
             'The Long Winter — costume proposal', 'film', ${DEV.userId}::uuid
      where not exists (select 1 from proposals where project_id = ${PROJECT.winter}::uuid)
      returning id::text`;
    if (winterProposal !== undefined) {
      add('proposals', 1);
      const steps: readonly (readonly [string, string, string])[] = [
        ['Week 1', 'Research and mood boards', 'Period references, the winter palette, a board per lead.'],
        ['Weeks 2–3', 'Toiles and first fittings', 'Toiles for the coats and the day dress; first fittings for the leads.'],
        ['Weeks 4–5', 'Build and source', 'Coats built in melton; rentals for the ensemble from the rental house.'],
        ['Week 6', 'Final fittings and breakdown', 'Second fittings, ageing, doubles matched to heroes.'],
      ];
      for (const [k, [when, what, detail]] of steps.entries()) {
        await tx`insert into proposal_timeline_steps (org_id, proposal_id, client_id, position, when_text, what, detail, created_by)
          values (${DEV.orgId}::uuid, ${winterProposal.id}::uuid, ${V.steps(k)}, ${k}, ${when}, ${what}, ${detail}, ${DEV.userId}::uuid)`;
        add('proposal_timeline_steps', 1);
      }
      const images = await tx<{ id: string }[]>`
        select i.id::text from moodboard_images i join moodboards b on b.id = i.moodboard_id
        where b.project_id = ${PROJECT.winter}::uuid order by b.id = ${BOARD.lead}::uuid desc, i.created_at, i.id limit 2`;
      for (const [k, img] of images.entries()) {
        await tx`insert into proposal_refs (org_id, proposal_id, moodboard_image_id, position, created_by)
          values (${DEV.orgId}::uuid, ${winterProposal.id}::uuid, ${img.id}::uuid, ${k}, ${DEV.userId}::uuid)`;
        add('proposal_refs', 1);
      }
    }
    const draft = await tx`
      insert into proposals (org_id, project_id, intro, status, title, template_key, created_by)
      select ${DEV.orgId}::uuid, ${PROJECT.monsoon}::uuid,
             'Monsoon Diaries across eight episodes: cotton and mulmul for the heat, a rain-ready rail for every lead, and a shared stock of saris for the ensemble.',
             'draft', 'Monsoon Diaries — season one costumes', 'ott', ${DEV.userId}::uuid
      where exists (select 1 from projects where id = ${PROJECT.monsoon}::uuid and archived_at is null)
        and not exists (select 1 from proposals where project_id = ${PROJECT.monsoon}::uuid)
      returning id`;
    add('proposals', draft.length);

    /* ── look reviews on the three costumes, each on a drawn picture ── */
    const costumes: readonly (readonly [string, number])[] = [[COSTUME.alexei, 0], [COSTUME.maria, 1], [COSTUME.dubrov, 2]];
    for (const [costume, k] of costumes) {
      const [there] = await tx<{ id: string }[]>`select id::text from costumes where id = ${costume}::uuid`;
      const [reviewed] = await tx<{ id: string }[]>`select id::text from look_reviews where costume_id = ${costume}::uuid`;
      const pic = reviewPics[k];
      if (there === undefined || pic === undefined) { missing.push(`the costume ${costume}`); continue; }
      if (reviewed !== undefined) continue; // somebody already began this review: left as it is
      const f = await tx`insert into org_files (id, org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${V.reviewFiles(k)}::uuid, ${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, 'picture', ${pic.key}, ${pic.sha}, ${pic.size}, 'image/png',
                ${`look-${k + 1}.png`}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('org_files', f.length);
      const [review] = await tx<{ id: string }[]>`insert into look_reviews (org_id, costume_id, picture_file_id, created_by)
        values (${DEV.orgId}::uuid, ${costume}::uuid, ${V.reviewFiles(k)}::uuid, ${DEV.userId}::uuid) returning id::text`;
      if (review === undefined) throw new Error('impossible: the look review insert returned no row');
      add('look_reviews', 1);
      if (k === 0) {
        const [round] = await tx<{ id: string }[]>`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, to_roles, note)
          values (${DEV.orgId}::uuid, ${review.id}::uuid, 'notes', ${DEV.userId}::uuid, 'designer', ${['director', 'assistant']}::text[],
                  'Second fitting done. Two changes before the camera test — see the markers.') returning id::text`;
        if (round === undefined) throw new Error('impossible: the review round insert returned no row');
        add('look_review_rounds', 1);
        const marks: readonly (readonly [number, number, number, string])[] = [
          [1, 50, 14, 'Collar sits high on the neck — lower it 1 cm.'],
          [2, 30, 62, 'Pocket flap catches the light; swap for the matt button.'],
        ];
        for (const [n, x, y, text] of marks) {
          await tx`insert into look_review_markers (org_id, round_id, review_id, n, x, y, note)
            values (${DEV.orgId}::uuid, ${round.id}::uuid, ${review.id}::uuid, ${n}, ${x}, ${y}, ${text})`;
          add('look_review_markers', 1);
        }
        await tx`update look_reviews set highest_marker = ${marks.length} where id = ${review.id}::uuid`;
      } else if (k === 1) {
        await tx`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, to_roles, note)
          values (${DEV.orgId}::uuid, ${review.id}::uuid, 'approved', ${DEV.userId}::uuid, 'designer', '{}'::text[], 'Approved for the first block.')`;
        add('look_review_rounds', 1);
      }
    }

    /* ── schedules: fittings, a market run, three shoot days of the current draft ── */
    const events: readonly (readonly [string, 'fitting' | 'shoot' | 'other', number, string, string, string | null, string | null, string, 'planned' | 'done'])[] = [
      // [id, kind, days from today, starts, ends, title, character, place, status]
      [V.events(0), 'fitting', -3, '11:00', '12:00', null, 'ALEXEI', 'Fitting room, studio', 'done'],
      [V.events(1), 'other', 1, '10:00', '13:00', 'Fabric market run', null, 'Wholesale cloth market', 'planned'],
      [V.events(2), 'fitting', 2, '11:00', '12:00', null, 'ALEXEI', 'Fitting room, studio', 'planned'],
      [V.events(3), 'fitting', 2, '15:00', '16:00', null, 'MARIA', 'Fitting room, studio', 'planned'],
      [V.events(4), 'fitting', 3, '11:30', '12:30', null, 'DUBROV', 'Fitting room, studio', 'planned'],
      [V.events(5), 'shoot', 7, '07:00', '19:00', 'Shoot day 1', null, 'Stage 2 and the backlot', 'planned'],
      [V.events(6), 'shoot', 8, '07:00', '19:00', 'Shoot day 2', null, 'Stage 2 and the backlot', 'planned'],
      [V.events(7), 'shoot', 10, '07:00', '19:00', 'Shoot day 3', null, 'Stage 2 and the backlot', 'planned'],
    ];
    const costumeOf: Record<string, string> = { ALEXEI: COSTUME.alexei, MARIA: COSTUME.maria, DUBROV: COSTUME.dubrov };
    const perDay = Math.max(1, Math.ceil(scenes.length / 3));
    let shootDay = 0;
    for (const [id, kind, days, starts, ends, title, who, place, status] of events) {
      if (kind === 'shoot' && scenes.length === 0) continue;
      const cid = who === null ? null : character(who);
      if (who !== null && cid === null) continue;
      const e = await tx`insert into schedule_events (id, org_id, project_id, kind, title, on_date, starts_at, ends_at, place, character_id, status, created_by)
        values (${id}::uuid, ${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${kind}, ${title}, ${day(days)}, ${starts}::time, ${ends}::time, ${place},
                ${cid}::uuid, ${status}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('schedule_events', e.length);
      if (kind === 'shoot') {
        const these = scenes.slice(shootDay * perDay, (shootDay + 1) * perDay);
        shootDay += 1;
        if (e.length === 0) continue;
        for (const [sort, s] of these.entries()) {
          await tx`insert into schedule_event_scenes (org_id, project_id, event_id, scene_key, scene_label, sort)
            values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${id}::uuid, ${s.key}, ${s.label.slice(0, 200)}, ${sort})`;
          add('schedule_event_scenes', 1);
        }
      }
      if (kind === 'fitting' && e.length > 0 && who !== null && cid !== null) {
        const costume = costumeOf[who];
        const [owned] = costume === undefined ? [] : await tx<{ id: string }[]>`select id::text from costumes where id = ${costume}::uuid and character_id = ${cid}::uuid`;
        if (owned === undefined) continue;
        await tx`insert into schedule_event_costumes (org_id, project_id, event_id, character_id, costume_id)
          values (${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${id}::uuid, ${cid}::uuid, ${owned.id}::uuid)`;
        add('schedule_event_costumes', 1);
      }
    }

    /* ── merchandise for The Long Winter ── */
    const collection = await tx`insert into merchandise_collections (id, org_id, project_id, name, description, created_by)
      values (${V.collection}::uuid, ${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, 'The Long Winter — crew and premiere',
              'Gifts for the crew at wrap and pieces for the premiere guests.', ${DEV.userId}::uuid)
      on conflict (id) do nothing returning id`;
    add('merchandise_collections', collection.length);
    if (collection.length > 0) {
      const products: readonly (readonly [string, string, number])[] = [['tshirt', 'Crew tee', 1], ['hoodie', 'Wrap hoodie', 1], ['poster', 'Teaser poster', 1], ['mug', 'Night-shoot mug', 2]];
      for (const [k, [type, name, pack]] of products.entries()) {
        await tx`insert into merchandise_products (id, org_id, collection_id, product_type, name, pack_size, created_by)
          values (${V.products(k)}::uuid, ${DEV.orgId}::uuid, ${V.collection}::uuid, ${type}, ${name}, ${pack}, ${DEV.userId}::uuid)`;
        add('merchandise_products', 1);
      }
      const designs: readonly (readonly [number, string, string])[] = [[0, 'Charcoal, title on the back', '#3a3d42'], [0, 'Bone, small crest', '#ece4d4'], [1, 'Navy wrap hoodie', '#1f2a44']];
      for (const [k, [product, name, colour]] of designs.entries()) {
        await tx`insert into merchandise_designs (id, org_id, product_id, name, garment_color_hex, config, created_by)
          values (${V.designs(k)}::uuid, ${DEV.orgId}::uuid, ${V.products(product)}::uuid, ${name}, ${colour}, '{}'::jsonb, ${DEV.userId}::uuid)`;
        add('merchandise_designs', 1);
      }
    }

    /* ── design requests on the production's mood board pictures ── */
    const boardImages = await tx<{ id: string }[]>`
      select i.id::text from moodboard_images i join moodboards b on b.id = i.moodboard_id
      where b.project_id = ${PROJECT.winter}::uuid order by b.id, i.created_at, i.id limit 2`;
    const requests: readonly (readonly [string, 'unset' | 'merchandise'])[] = [
      ['Take the palette from this board for the premiere poster: slate ground, the oxblood only in the title.', 'merchandise'],
      ['Draw the greatcoat lining as a print — small repeat, brass on slate — for the crew tee.', 'unset'],
    ];
    for (const [k, [text, target]] of requests.entries()) {
      const img = boardImages[k];
      const product = target === 'merchandise' ? V.products(2) : null;
      const r = await tx`insert into design_requests (id, org_id, project_id, moodboard_image_id, requested_changes, target_kind, target_merchandise_product_id, created_by)
        select ${V.requests(k)}::uuid, ${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${img?.id ?? null}::uuid, ${text}, ${target}, ${product}::uuid, ${DEV.userId}::uuid
        where ${product}::uuid is null or exists (select 1 from merchandise_products where id = ${product}::uuid)
        on conflict (id) do nothing returning id`;
      add('design_requests', r.length);
    }

    /* ── budget: levers for The Long Winter, targets and planned scenes for the other two ── */
    const levers: readonly (readonly [string, string, number, boolean])[] = [
      ['Rent the ensemble coats instead of building', 'sourcing', 1200, true],
      ['Reuse trims from stock', 'material', 500, true],
      ['Batch fittings by actor', 'team', 300, false],
      ['Bulk rate for dry-cleaning', 'misc', 200, false],
    ];
    for (const [k, [name, applies, bps, enabled]] of levers.entries()) {
      const r = await tx`insert into budget_levers (id, org_id, project_id, name, applies_to, saving_bps, enabled, position, created_by)
        values (${V.levers(k)}::uuid, ${DEV.orgId}::uuid, ${PROJECT.winter}::uuid, ${name}, ${applies}, ${bps}, ${enabled}, ${k}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('budget_levers', r.length);
    }
    for (const [project, target, planned] of [[PROJECT.monsoon, 4_800_000_00, 96], [PROJECT.brave, 650_000_00, 6]] as const) {
      if (!projects.has(project)) continue;
      const s = await tx`insert into budget_settings (project_id, org_id, currency, target_minor, updated_by)
        values (${project}::uuid, ${DEV.orgId}::uuid, 'INR', ${target}, ${DEV.userId}::uuid) on conflict (project_id) do nothing returning project_id`;
      add('budget_settings', s.length);
      const d = await tx`insert into project_details (org_id, project_id, planned_scenes, created_by)
        values (${DEV.orgId}::uuid, ${project}::uuid, ${planned}, ${DEV.userId}::uuid)
        on conflict (project_id) do nothing returning project_id`;
      add('project_details', d.length);
    }

    /* ── billing: vouchers, expenses, statements, paper bills ── */
    const vouchers: readonly (readonly [number, string, number, string, string, string | null])[] = [
      [-9, 'Dhobi, wash and press', 1_800_00, 'Cash', 'Washing the ensemble shirts after the camera test', 'Neha Joshi'],
      [-6, 'Auto fare, fabric run', 450_00, 'UPI', 'Two trips to the cloth market for swatches', null],
      [-2, 'Tea and snacks, fitting day', 960_00, 'Cash', 'Fitting day for the leads', 'Mira Sethi'],
    ];
    for (const [k, [days, paidTo, amount, mode, purpose, approved]] of vouchers.entries()) {
      const r = await tx`insert into cash_vouchers (id, org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, approved_by, project_id, created_by)
        values (${V.vouchers(k)}::uuid, ${DEV.orgId}::uuid, ${day(days)}, ${paidTo}, ${amount}, 'INR', ${mode}, ${purpose}, ${approved}, ${PROJECT.winter}::uuid, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('cash_vouchers', r.length);
    }
    const expenses: readonly (readonly [number, string, string | null, string, number, string, string])[] = [
      [-12, 'Dragutin Fabrics', VENDOR.fabrics, 'Fabric', 86_400_00, 'Company account', '24 m charcoal melton for the leads\' coats'],
      [-8, 'Harbour Costume Rentals', VENDOR.rentals, 'Costume hire', 32_000_00, 'Bank Transfer', 'Ensemble greatcoats, four weeks'],
      [-5, 'Button and trim stall', null, 'Trims', 2_350_00, 'UPI', 'Horn buttons and hooks'],
      [-3, 'Studio courier', null, 'Shipping', 1_200_00, 'Card', 'Toiles to the workshop and back'],
    ];
    for (const [k, [days, vendorName, vendor, category, amount, paidBy, purpose]] of expenses.entries()) {
      const r = await tx`insert into cash_expenses (id, org_id, spent_on, vendor_name, vendor_id, category, amount_minor, currency, paid_by, purpose, project_id, created_by)
        values (${V.expenses(k)}::uuid, ${DEV.orgId}::uuid, ${day(days)}, ${vendorName}, ${vendor}::uuid, ${category}, ${amount}, 'INR', ${paidBy}, ${purpose},
                ${PROJECT.winter}::uuid, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('cash_expenses', r.length);
    }
    for (const [k, [bank, last4, from, to]] of ([['Studio current account', '4821', -61, -31], ['Studio current account', '4821', -30, -1]] as const).entries()) {
      const r = await tx`insert into bank_statements (org_id, client_id, position, bank, last4, from_on, to_on, created_by)
        values (${DEV.orgId}::uuid, ${V.statements(k)}, ${k}, ${bank}, ${last4}, ${day(from)}, ${day(to)}, ${DEV.userId}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('bank_statements', r.length);
    }
    const bills: readonly (readonly ['purchase' | 'sales', string, string, number, number, string, string])[] = [
      ['purchase', 'Dragutin Fabrics', 'DF-2611-014', -12, 86_400_00, 'Fabric', 'Company account'],
      ['purchase', 'Button and trim stall', 'Counter bill 0381', -5, 2_350_00, 'Trims', 'UPI'],
      ['sales', 'Studio Pravah', 'Advance received', -20, 300_000_00, 'Other', 'Bank transfer'],
    ];
    for (const [k, [kind, party, reference, days, amount, category, mode]] of bills.entries()) {
      const pic = shelf.bills[k];
      if (pic === undefined) continue;
      const name = `${kind}-bill-${k + 1}.png`;
      const [exists] = await tx<{ id: string }[]>`select id::text from paper_bills where org_id = ${DEV.orgId}::uuid and client_id = ${V.bills(k)}`;
      if (exists !== undefined) continue;
      const f = await tx`insert into org_files (id, org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${V.billFiles(k)}::uuid, ${DEV.orgId}::uuid, 'picture', ${pic.key}, ${pic.sha}, ${pic.size}, 'image/png', ${name}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('org_files', f.length);
      await tx`insert into paper_bills (org_id, client_id, position, kind, party, reference, bill_on, amount_minor, currency, category, pay_mode, project_id, file_id, file_name, created_by)
        values (${DEV.orgId}::uuid, ${V.bills(k)}, ${k}, ${kind}, ${party}, ${reference}, ${day(days)}, ${amount}, 'INR', ${category}, ${mode},
                ${PROJECT.winter}::uuid, ${V.billFiles(k)}::uuid, ${name}, ${DEV.userId}::uuid)`;
      add('paper_bills', 1);
    }

    /* ── the production-house directory ── */
    const profiles: readonly (readonly [string, string, string, string, readonly string[], string, number | null, readonly string[]])[] = [
      // [house, about, contact, role, formats, tier, pay days, tags]
      [HOUSE.pravah, 'A feature and series house known for period drama. Long shoots, careful budgets, and a standing relationship with this studio.',
        'Tara Nair', 'Line producer', ['Feature Film', 'Series / OTT'], 'studio', 45, ['period drama', 'features']],
      [HOUSE.vesna, 'An independent house making two features a year, mostly literary adaptations.',
        'Petra Lind', 'Producer', ['Feature Film'], 'indie', 60, ['adaptations']],
      [HOUSE.milosavljevic, 'A family-run house for documentaries and short films.',
        'Mila Novak', 'Head of production', ['Documentary'], 'boutique', 30, ['documentary', 'shorts']],
      [HOUSE.yash, 'Streaming series and music videos, quick turnarounds.',
        'Farah Qureshi', 'Head of production', ['Series / OTT', 'Music Video'], 'studio', 60, ['streaming']],
      [HOUSE.pravahAds, 'The advertising arm of Studio Pravah: brand films and spots.',
        'Nikhil Shah', 'Agency producer', ['Ad Film'], 'agency', 30, ['brand films']],
    ];
    for (const [house, about, contact, role, formats, tier, payDays, tags] of profiles) {
      const [h] = await tx<{ id: string }[]>`select id::text from production_houses where id = ${house}::uuid and org_id = ${DEV.orgId}::uuid`;
      if (h === undefined) { missing.push(`the production house ${house}`); continue; }
      const p = await tx`insert into house_profiles (org_id, client_id, house_id, about, contact_name, contact_role, email, formats, created_by)
        values (${DEV.orgId}::uuid, ${house}, ${house}::uuid, ${about}, ${contact}, ${role},
                ${`${contact.split(' ')[0]?.toLowerCase() ?? 'office'}@demo.example`}, ${[...formats]}::text[], ${DEV.userId}::uuid)
        on conflict do nothing returning id`;
      add('house_profiles', p.length);
      if (p.length === 0) continue;
      // Only what is unset: a tier, payment days or tags somebody already gave the house are left alone.
      const u = await tx`update production_houses set tier = coalesce(tier, ${tier}), pay_days = coalesce(pay_days, ${payDays}),
          tags = case when cardinality(tags) = 0 then ${[...tags]}::text[] else tags end
        where id = ${house}::uuid and (tier is null or pay_days is null or cardinality(tags) = 0) returning id`;
      add('production_houses (filled in)', u.length);
    }

    /* ── stock the studio keeps itself, with no workshop ── */
    await writeStock(ctx);

    /* ── the Size Universe: women's tops for India, started from sir's starting values ── */
    await writeSizeChart(ctx, deps);

    /* ── character pages: gallery pictures and hair & makeup looks for the leads ── */
    const looks: readonly (readonly [string, string, string, string, string, string, string, string])[] = [
      // [character, look, story, hair style, hair colour, base, eyes, continuity]
      ['ALEXEI', 'War Room, night', 'Act one, the first night', 'Short back and sides, side parting', 'Natural dark brown', 'Matt, a little grey under the eyes',
        'None', 'Stubble grows a day between the war room scenes'],
      ['ALEXEI', 'Harbour, dawn', 'Act two', 'Wind-blown, no product', 'Natural dark brown', 'Cold flush on cheeks and nose', 'None', 'Wet hair after the boat scene'],
      ['MARIA', 'Analysis Bay, day', 'Act one', 'Low bun, centre parting', 'Dark auburn', 'Natural, even', 'Soft brown liner', 'Bun pins hidden on the left side'],
      ['MARIA', 'Rooftop, dusk', 'Act two', 'Hair down under a knitted hat', 'Dark auburn', 'Cold flush', 'Smudged liner', 'Hat on in every shot'],
      ['DUBROV', 'Office, day', 'Throughout', 'Slicked back', 'Salt and pepper', 'Matt, sallow', 'None', 'Moustache trimmed the same every day'],
    ];
    for (const [name, pics] of galleryPics) {
      const cid = character(name);
      if (cid === null) continue;
      const [has] = await tx<{ n: number }[]>`select count(*)::int as n from character_gallery where character_id = ${cid}::uuid`;
      if ((has?.n ?? 0) > 0) continue; // a gallery somebody already started is left as it is
      const captions = ['The costume on the form, after the second fitting', 'The cloth', 'Palette for the character'];
      for (const [k, pic] of pics.entries()) {
        await tx`insert into character_gallery (id, org_id, character_id, caption, storage_key, sha256, media_type, byte_size, position, created_by)
          values (${V.gallery(name === 'ALEXEI' ? k : name === 'MARIA' ? 3 + k : 6 + k)}::uuid, ${DEV.orgId}::uuid, ${cid}::uuid, ${captions[k] ?? null},
                  ${pic.key}, ${pic.sha}, 'image/png', ${pic.size}, ${k}, ${DEV.userId}::uuid)
          on conflict (id) do nothing`;
        add('character_gallery', 1);
      }
    }
    for (const [k, [name, look, when, style, colour, base, eyes, continuity]] of looks.entries()) {
      const cid = character(name);
      if (cid === null) continue;
      const r = await tx`insert into character_looks (id, org_id, character_id, name, story_when, hair_style, hair_colour, makeup_base, makeup_eyes, continuity, position, created_by)
        values (${V.looks(k)}::uuid, ${DEV.orgId}::uuid, ${cid}::uuid, ${look}, ${when}, ${style}, ${colour}, ${base}, ${eyes}, ${continuity}, ${k}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('character_looks', r.length);
    }
  });

  // The sent proposal keeps the version it was sent as — read through the API's own code, once.
  const [winter] = await sql<{ id: string; versions: number }[]>`
    select p.id::text, (select count(*)::int from proposal_versions v where v.proposal_id = p.id) as versions
    from proposals p where p.project_id = ${PROJECT.winter}::uuid and p.status = 'sent'`;
  if (winter !== undefined && winter.versions === 0) {
    const snapshot = await deps.proposalSnapshot(PROJECT.winter);
    if (snapshot === null) missing.push('the sent proposal to keep a version of');
    else {
      await sql`insert into proposal_versions (org_id, proposal_id, snapshot, sent_at, created_by)
        select org_id, id, ${JSON.stringify(snapshot)}::text::jsonb, sent_at, ${DEV.userId}::uuid from proposals where id = ${winter.id}::uuid`;
      add('proposal_versions', 1);
    }
  }

  // Sir's Leads board (0185). Invented leads, one in each of his columns, one with no value yet (counted, never added
  // as zero) and one lost; the won one moves on the day this runs, so "Won this month" has it. The board is the
  // studio's, so the studio's owner adds them. The MOU draft is `demoMou` below: it needs the demo sign-in's own id.
  await sql.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
    await tx`select set_config('app.current_user', ${DEV.userId}, true)`;
    const leads: [string, string, number | null, string, number, string | null, string | null][] = [
      ['Period feature · 1940s wardrobe', 'Riverbank Pictures', 6_50_000_00, 'new', 1, null, null],
      ['Theatre revival · ensemble of twelve', 'Old Fort Players', null, 'new', 2, 'Waiting on the cast list before pricing', null],
      ['Music video · two looks', 'Bluebird Records', 1_20_000_00, 'contacted', 6, null, 'Neha Kapoor'],
      ['Web series season two · lead cast', 'Kite Street Studios', 9_80_000_00, 'quoted', 4, 'Quote sent with two options', 'Arjun Mehta'],
      ['Wedding film · bridal party', 'Marigold Events', 2_40_000_00, 'won', 0, null, null],
      ['Ad film · three looks', 'Saffron Lane Ads', 85_000_00, 'lost', 20, 'Went with an in-house stylist', null],
    ];
    for (const [k, [title, client, value, stage, daysAgo, note, contact]] of leads.entries()) {
      const r = await tx`insert into pipeline_leads (id, org_id, title, client, value_minor, currency, stage, stage_changed_at, note, contact_name, created_by)
        values (${V.pipeline(k)}::uuid, ${DEV.orgId}::uuid, ${title}, ${client}, ${value}, ${value === null ? null : 'INR'}, ${stage},
                now() - make_interval(days => ${daysAgo}), ${note}, ${contact}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      add('pipeline_leads', r.length);
    }
  });

  const total = Object.values(made).reduce((a, b) => a + b, 0);
  const tail = missing.length > 0 ? ` · not found: ${[...new Set(missing)].join('; ')}` : '';
  if (total === 0) { log(`  tier V  already in place — nothing changed${tail}`); return; }
  log(`  tier V  ${total} rows for the pages that opened empty — ${Object.entries(made).map(([t, n]) => `${t} ${n}`).join(' · ')}${tail}`);
}

/**
 * Sir's MOU drafter (0187): one draft, authored by the DEMO SIGN-IN itself. A draft is read only by its author and the
 * people it is shared with, so a draft by the studio's owner would be invisible to the person who signs in. Called by
 * `demo-login` once that account exists. The clauses come from the API's own drafter — the same words the page drafts —
 * and the confidentiality term is left open, so the page shows what an open term looks like. A second run adds nothing.
 */
export async function demoMou(sql: postgres.Sql, authorId: string, log: Log): Promise<void> {
  const { draftClauses } = await import('@costume/api/dist/mou/draft.js');
  const made = await sql.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
    await tx`select set_config('app.current_user', ${authorId}, true)`;
    const [names] = await tx<{ studio: string; production: string; house: string | null }[]>`
      select o.name as studio, p.title as production, coalesce(h.name, p.production_house) as house
      from projects p join orgs o on o.id = p.org_id left join production_houses h on h.id = p.production_house_id
      where p.id = ${PROJECT.winter}::uuid`;
    if (names === undefined) return 'not found: The Long Winter';
    const iso = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const terms = {
      partyA: names.studio, partyB: names.house, production: names.production,
      work: 'costume design for the principal cast, from first fitting to the last day of the shoot',
      deliverables: 'design boards, fitting notes and the finished costumes for every principal character',
      feeMinor: 12_00_000_00, currency: 'INR', advancePct: 40, paymentDays: 30,
      startOn: iso(14), deliverOn: iso(75), deliveryPlace: "the production's wardrobe store",
      graceDays: 7, latePctPerDay: null, lateCapPct: null,
      confidentialityYears: null,
    };
    const d = await tx`insert into mou_drafts (id, org_id, kind, title, terms, created_by)
      values (${V.mou}::uuid, ${DEV.orgId}::uuid, 'designer_house', ${`${names.production} · costume design`}, ${tx.json(terms)}, ${authorId}::uuid)
      on conflict (id) do nothing returning id`;
    if (d.length === 0) return 'already in place — nothing changed';
    let clauses = 0;
    for (const c of draftClauses('designer_house', terms)) {
      const r = await tx`insert into mou_clauses (id, org_id, draft_id, key, position, heading, body, edited, edited_by, edited_at)
        values (${V.mouClauses(c.position)}::uuid, ${DEV.orgId}::uuid, ${V.mou}::uuid, ${c.key}, ${c.position}, ${c.heading}, ${c.body}, false, null, null)
        on conflict (id) do nothing returning id`;
      clauses += r.length;
    }
    return `1 draft · ${clauses} clauses, authored by the demo sign-in`;
  });
  log(`  tier V  MOU drafter: ${made}`);
}

/* ── the role studios: the same shelf for the freelancer's and the tailor's own studios ── */

/** The taxonomy and the Size Universe template, read from the API's build — the one copy of each. */
export async function shelfDeps(): Promise<Pick<FillDeps, 'subjects' | 'measuresOf' | 'startingValue'>> {
  const [taxonomy, sizes] = await Promise.all([
    import('@costume/api/dist/component-taxonomy.js'),
    import('@costume/api/dist/size-universe/template.js'),
  ]);
  return {
    subjects: taxonomy.COMPONENT_SUBJECTS,
    startingValue: (measure, size) => (sizes.isMeasure(measure) ? sizes.startingValue('IN', 'women', measure, size) : null),
    measuresOf: (gender, category) => sizes.categoryOf(gender, category)?.[3] ?? null,
  };
}

/** A role's own studio as demo-roles.mts makes it, and what its shelf says about the work it does. */
export interface OwnStudio {
  orgId: string; projectId: string; label: string;
  /** The first of the 45 fixed ids this studio's rows take, in 1850–1999. */
  base: number;
  /** The house it works for: [name, about, contact, contact's role, formats]. */
  house: readonly [string, string, string, string, readonly string[]];
  /** Who works with the studio's owner on its production: [name, role, department]. */
  crew: readonly (readonly [string, string, string])[];
  /** Its merchandise: [collection, description, [product type, name][]]. */
  merch: readonly [string, string, readonly (readonly [string, string])[]];
}

/**
 * The studio-level shelf for a role's own studio: component pictures, knowledge
 * articles, reference pictures, stock, a Size Universe chart, a little billing,
 * the house it works for (with its production linked to it when unlinked), a
 * team and a merchandise collection for its one production, and a design
 * request. Nothing that needs a script: the studio's production has none, and
 * its pages say so honestly.
 */
export async function ownStudioShelf(
  sql: postgres.Sql, storage: Storage, core: Core, studio: OwnStudio,
  deps: Pick<FillDeps, 'subjects' | 'measuresOf' | 'startingValue'>, log: Log,
): Promise<void> {
  const made: Record<string, number> = {};
  const add = (table: string, n: number): void => { if (n > 0) made[table] = (made[table] ?? 0) + n; };
  const missing: string[] = [];
  const id = (k: number): string => uid(studio.base + k);
  if (studio.base < 1850 || studio.base + 44 > 1999) throw new Error(`impossible: ${studio.label}'s ids ${studio.base}+44 leave tier V's range`);

  // The studio's owner: the one admin demo-roles.mts gives it.
  const [owner] = await sql<{ id: string; name: string | null }[]>`
    select m.user_id::text as id, u.display_name as name from memberships m join users u on u.id = m.user_id
    join projects p on p.org_id = m.org_id and p.id = ${studio.projectId}::uuid
    where m.org_id = ${studio.orgId}::uuid and m.role = 'admin'`;
  if (owner === undefined) { log(`  tier V  ${studio.label}: no such studio yet — run demo-roles first; nothing written`); return; }

  const shelf = await storeShelf(await storer(storage, core, studio.orgId), studio.projectId);

  await sql.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${studio.orgId}, true)`;
    await tx`select set_config('app.current_user', ${owner.id}, true)`;
    const day = (days: number) => tx`(app.cms_today() + ${days}::int)`;
    const ctx: Ctx = {
      tx, orgId: studio.orgId, userId: owner.id, add, missing,
      ids: { kbFolder: (k) => id(k), kbArticle: (k) => id(3 + k), ref: (k) => id(9 + k), refFile: (k) => id(15 + k), stock: (k) => id(21 + k) },
    };
    await writeComponents(ctx, deps.subjects, shelf.components);
    await writeKnowledge(ctx);
    await writeReferences(ctx, shelf.refs);
    await writeStock(ctx);
    await writeSizeChart(ctx, deps);

    /* ── billing ── */
    const vouchers: readonly (readonly [number, string, number, string, string])[] = [
      [-7, 'Auto fare, market run', 380_00, 'UPI', 'Swatches and trims for the first fitting'],
      [-2, 'Tea and snacks, fitting day', 640_00, 'Cash', 'Fitting day'],
    ];
    for (const [k, [days, paidTo, amount, mode, purpose]] of vouchers.entries()) {
      const r = await tx`insert into cash_vouchers (id, org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, project_id, created_by)
        values (${id(25 + k)}::uuid, ${studio.orgId}::uuid, ${day(days)}, ${paidTo}, ${amount}, 'INR', ${mode}, ${purpose}, ${studio.projectId}::uuid, ${owner.id}::uuid)
        on conflict (id) do nothing returning id`;
      add('cash_vouchers', r.length);
    }
    const expenses: readonly (readonly [number, string, string, number, string, string])[] = [
      [-10, 'Cloth market stall', 'Fabric', 12_600_00, 'UPI', 'Cotton and mulmul for samples'],
      [-6, 'Button and trim stall', 'Trims', 1_450_00, 'Cash', 'Buttons, hooks and lace'],
      [-3, 'Studio courier', 'Shipping', 900_00, 'Card', 'Samples to the client and back'],
    ];
    for (const [k, [days, vendorName, category, amount, paidBy, purpose]] of expenses.entries()) {
      const r = await tx`insert into cash_expenses (id, org_id, spent_on, vendor_name, category, amount_minor, currency, paid_by, purpose, project_id, created_by)
        values (${id(27 + k)}::uuid, ${studio.orgId}::uuid, ${day(days)}, ${vendorName}, ${category}, ${amount}, 'INR', ${paidBy}, ${purpose},
                ${studio.projectId}::uuid, ${owner.id}::uuid)
        on conflict (id) do nothing returning id`;
      add('cash_expenses', r.length);
    }
    const statement = await tx`insert into bank_statements (org_id, client_id, position, bank, last4, from_on, to_on, created_by)
      values (${studio.orgId}::uuid, ${id(30)}, 0, 'Current account', '3307', ${day(-30)}, ${day(-1)}, ${owner.id}::uuid)
      on conflict (org_id, client_id) do nothing returning id`;
    add('bank_statements', statement.length);
    const bills: readonly (readonly ['purchase' | 'sales', string, string, number, number, string, string])[] = [
      ['purchase', 'Cloth market stall', 'Counter bill 1142', -10, 12_600_00, 'Fabric', 'UPI'],
      ['sales', studio.house[0], 'Advance received', -14, 45_000_00, 'Other', 'Bank transfer'],
    ];
    for (const [k, [kind, party, reference, days, amount, category, mode]] of bills.entries()) {
      const pic = shelf.bills[k];
      if (pic === undefined) continue;
      const [exists] = await tx<{ id: string }[]>`select id::text from paper_bills where org_id = ${studio.orgId}::uuid and client_id = ${id(31 + k)}`;
      if (exists !== undefined) continue;
      const name = `${kind}-bill-${k + 1}.png`;
      const f = await tx`insert into org_files (id, org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${id(33 + k)}::uuid, ${studio.orgId}::uuid, 'picture', ${pic.key}, ${pic.sha}, ${pic.size}, 'image/png', ${name}, ${owner.id}::uuid)
        on conflict (id) do nothing returning id`;
      add('org_files', f.length);
      await tx`insert into paper_bills (org_id, client_id, position, kind, party, reference, bill_on, amount_minor, currency, category, pay_mode, project_id, file_id, file_name, created_by)
        values (${studio.orgId}::uuid, ${id(31 + k)}, ${k}, ${kind}, ${party}, ${reference}, ${day(days)}, ${amount}, 'INR', ${category}, ${mode},
                ${studio.projectId}::uuid, ${id(33 + k)}::uuid, ${name}, ${owner.id}::uuid)`;
      add('paper_bills', 1);
    }

    /* ── the house it works for, and its production linked to it where unlinked ── */
    const [houseName, about, contact, contactRole, formats] = studio.house;
    const house = await tx`insert into production_houses (id, org_id, name, city, tier, pay_days, created_by)
      values (${id(35)}::uuid, ${studio.orgId}::uuid, ${houseName}, 'Mumbai', 'boutique', 30, ${owner.id}::uuid)
      on conflict do nothing returning id`;
    add('production_houses', house.length);
    if (house.length > 0) {
      const p = await tx`insert into house_profiles (org_id, client_id, house_id, about, contact_name, contact_role, email, formats, created_by)
        values (${studio.orgId}::uuid, ${id(35)}, ${id(35)}::uuid, ${about}, ${contact}, ${contactRole},
                ${`${contact.split(' ')[0]?.toLowerCase() ?? 'office'}@demo.example`}, ${[...formats]}::text[], ${owner.id}::uuid)
        on conflict do nothing returning id`;
      add('house_profiles', p.length);
      const linked = await tx`update projects set production_house_id = ${id(35)}::uuid, production_house = ${houseName}
        where id = ${studio.projectId}::uuid and production_house_id is null and production_house is null returning id`;
      add('projects (linked to the house)', linked.length);
    }

    /* ── its production's team: the owner first, the others reporting to them ── */
    const team: readonly (readonly [string, string, string])[] = [[owner.name ?? studio.label, 'Lead', 'Costume'], ...studio.crew];
    for (const [k, [name, role, department]] of team.entries()) {
      const r = await tx`insert into project_team_members (id, org_id, project_id, client_id, position, name, role, department, city, reports_to, created_by)
        values (${id(36 + k)}::uuid, ${studio.orgId}::uuid, ${studio.projectId}::uuid, ${id(36 + k)}, ${k}, ${name}, ${role}, ${department}, 'Mumbai',
                ${k === 0 ? null : id(36)}::uuid, ${owner.id}::uuid)
        on conflict (org_id, client_id) do nothing returning id`;
      add('project_team_members', r.length);
    }

    /* ── merchandise and a design request for its production ── */
    const [collectionName, description, products] = studio.merch;
    const collection = await tx`insert into merchandise_collections (id, org_id, project_id, name, description, created_by)
      values (${id(39)}::uuid, ${studio.orgId}::uuid, ${studio.projectId}::uuid, ${collectionName}, ${description}, ${owner.id}::uuid)
      on conflict (id) do nothing returning id`;
    add('merchandise_collections', collection.length);
    if (collection.length > 0) {
      for (const [k, [type, name]] of products.slice(0, 2).entries()) {
        await tx`insert into merchandise_products (id, org_id, collection_id, product_type, name, created_by)
          values (${id(40 + k)}::uuid, ${studio.orgId}::uuid, ${id(39)}::uuid, ${type}, ${name}, ${owner.id}::uuid)`;
        add('merchandise_products', 1);
        await tx`insert into merchandise_designs (id, org_id, product_id, name, garment_color_hex, config, created_by)
          values (${id(42 + k)}::uuid, ${studio.orgId}::uuid, ${id(40 + k)}::uuid, ${`${name}, first draft`}, ${k === 0 ? '#ece4d4' : '#2f3a4a'}, '{}'::jsonb, ${owner.id}::uuid)`;
        add('merchandise_designs', 1);
      }
    }
    const request = await tx`insert into design_requests (id, org_id, project_id, requested_changes, created_by)
      values (${id(44)}::uuid, ${studio.orgId}::uuid, ${studio.projectId}::uuid,
              'Try the palette from the reference pictures — bone ground, slate type — and send two versions.', ${owner.id}::uuid)
      on conflict (id) do nothing returning id`;
    add('design_requests', request.length);
  });

  const total = Object.values(made).reduce((a, b) => a + b, 0);
  const tail = missing.length > 0 ? ` · not found: ${[...new Set(missing)].join('; ')}` : '';
  if (total === 0) { log(`  tier V  ${studio.label}: already in place — nothing changed${tail}`); return; }
  log(`  tier V  ${studio.label}: ${total} rows — ${Object.entries(made).map(([t, n]) => `${t} ${n}`).join(' · ')}${tail}`);
}

/** What the freelancer's and the tailor's own studios keep. Invented names; ids 1850–1894 and 1925–1969. */
export const ROLE_SHELVES = {
  freelancer: {
    base: 1850,
    house: ['Bluebell Pictures', 'An independent house making period shorts and one feature a year; it books the studio for posters and title cards.',
      'Meera Pillai', 'Producer', ['Feature Film', 'Ad Film']],
    crew: [['Kiran Mehta', 'Lettering artist', 'Art'], ['Zoya Khan', 'Print production', 'Art']],
    merch: ['Title cards and posters', 'Hand-lettered title cards and a poster set for the premiere.', [['poster', 'Premiere poster'], ['tshirt', 'Crew tee']]],
  },
  tailor: {
    base: 1925,
    house: ['Marigold Weddings', 'A wedding and events house that books the workshop for bridal and family outfits.',
      'Anita Malhotra', 'Wedding planner', ['Wedding', 'Live & Events']],
    crew: [['Ravi Kumar', 'Cutter', 'Costume'], ['Salma Begum', 'Finisher', 'Costume']],
    merch: ['Workshop gifts', 'Totes and mugs for regular clients.', [['bag', 'Workshop tote'], ['mug', 'Workshop mug']]],
  },
} as const satisfies Record<string, Omit<OwnStudio, 'orgId' | 'projectId' | 'label'>>;
