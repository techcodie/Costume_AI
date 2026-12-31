import { NO_NUMBER } from './format';
import { headingLabel, type HeadingCorrection } from './heading-correction';

/**
 * The Tailor Network on the web: the shapes the API returns, and the few
 * sentences every surface must say the same way — so the library tile, the
 * profile hero and an order row never phrase a figure differently.
 *
 * No number here is made up. Each helper turns a stored figure into words, and
 * says nothing when there is nothing stored (`null` in, `null` out).
 */

export interface VendorStats {
  activeOrders: number;
  deliveredOrders: number;
  avgTurnaroundDays: number | null;
  turnaroundFrom: number;
  onTime: { n: number; of: number } | null;
  reviewAverage: number | null;
  reviewCount: number;
  lastActivityAt: string;
}

export interface TailorVendor {
  id: string;
  name: string;
  kind: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  standing: string;
  standingNote: string | null;
  standingSetBy: string | null;
  standingSetAt: string | null;
  retiredAt: string | null;
  retiredReason: string | null;
  assignmentCount: number;
  createdAt: string;
  tagline: string | null;
  /** What the workshop wrote about itself on its desk (Prompt 4b); read-only here. */
  about: string | null;
  speciality: string | null;
  masterTailor: string | null;
  teamSize: number | null;
  foundedYear: number | null;
  address: string | null;
  website: string | null;
  videoUrl: string | null;
  hasCover: boolean;
  /** The workshop's categories — what it makes. */
  tags: string[];
  /** The workshop's services — what it does. */
  services: string[];
  stats: VendorStats;
}

export interface TailorProfile {
  coverUrl: string | null;
  videoUrl: string | null;
  videoSetBy: string | null;
  videoSetAt: string | null;
}

/** The library's category chips: label and the kinds each one counts. */
export const CATEGORIES: readonly { key: string; label: string; kinds: readonly string[] }[] = [
  { key: 'all', label: 'All', kinds: [] },
  { key: 'tailor', label: 'Tailors', kinds: ['tailor'] },
  { key: 'fabric', label: 'Fabric', kinds: ['fabric'] },
  { key: 'rental', label: 'Rental', kinds: ['rental'] },
  { key: 'embroidery', label: 'Embroidery', kinds: ['embroidery'] },
  { key: 'print', label: 'Printing', kinds: ['print'] },
  { key: 'raw_material', label: 'Raw materials', kinds: ['raw_material'] },
  { key: 'factory', label: 'Factories', kinds: ['factory'] },
  { key: 'dyer', label: 'Dyers', kinds: ['dyer'] },
];

export const KIND_LABEL: Record<string, string> = {
  tailor: 'Tailor', fabric: 'Fabric', rental: 'Rental', embroidery: 'Embroidery',
  dyer: 'Dyer', print: 'Printing', other: 'Other', raw_material: 'Raw materials', factory: 'Factory',
};

/**
 * "4.5 of 5 · 6 reviews by your team", or null — the tile then says "No reviews yet".
 *
 * No star glyphs (Update 3: star ratings appear nowhere). The figure is your own
 * team's average over stored reviews, and it says so in words.
 */
export function teamRating(stats: VendorStats): string | null {
  if (stats.reviewAverage === null || stats.reviewCount === 0) return null;
  return `${stats.reviewAverage.toFixed(1)} of 5 · ${stats.reviewCount} review${stats.reviewCount === 1 ? '' : 's'} by your team`;
}

/** "Due in 3 days" / "Due today" / "Overdue 2 days", from the API's own day count. */
export function dueText(dueInDays: number | null): string | null {
  if (dueInDays === null) return null;
  if (dueInDays === 0) return 'Due today';
  if (dueInDays > 0) return `Due in ${dueInDays} day${dueInDays === 1 ? '' : 's'}`;
  const late = -dueInDays;
  return `Overdue ${late} day${late === 1 ? '' : 's'}`;
}

/** A short "who and when" line: "Rana Osei · 4 Nov 2026". */
export function addedBy(who: string, iso: string | null): string {
  if (iso === null) return who;
  const d = new Date(iso);
  return `${who} · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export const PO_STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', sent: 'Sent', accepted: 'Accepted', in_progress: 'In progress',
  ready: 'Ready', delivered: 'Delivered', cancelled: 'Cancelled',
};

/**
 * The nine tabs of a workshop's profile, in preview25's order and at its URLs
 * (`TP_TABS`, design line 16357; Update 3, Prompt 3b). Each is a way of SENDING
 * work to the workshop. Icons are the product's own line icons, never emoji.
 * `/clientele` and `/requests` redirect: clientele moved to the workshop's side,
 * and material requests became the Raw Material tab.
 */
export const TAILOR_TABS: readonly { key: string; label: string; path: string; icon: string }[] = [
  { key: 'catalogue', label: 'Catalogue', path: '', icon: 'library' },
  { key: 'guide', label: 'Measurement Guide', path: '/guide', icon: 'sizes' },
  { key: 'glossary', label: 'Measurement Glossary', path: '/glossary', icon: 'reports' },
  { key: 'moodboard', label: 'Moodboard', path: '/moodboard', icon: 'moodboard' },
  { key: 'patterns', label: 'Patterns Library', path: '/patterns', icon: 'patterns' },
  { key: 'raw-material', label: 'Raw Material', path: '/raw-material', icon: 'embroidery' },
  { key: 'inventory', label: 'Inventory', path: '/inventory', icon: 'inventory' },
  { key: 'budgeting', label: 'Budgeting', path: '/budgeting', icon: 'budget' },
  { key: 'shipping', label: 'Shipping', path: '/shipping', icon: 'couriers' },
];

/**
 * THE WORKSHOP'S OWN DESK (Update 3, Prompt 4b): preview25's `TD_TABS_T`
 * (design line 16428), in its order, each a URL under /tailor. `count` names
 * the figure /v1/tailor/me returns for the tab, where it has one.
 */
export const DESK_TABS: readonly { key: string; label: string; path: string; icon: string; count?: string }[] = [
  { key: 'inbox', label: 'Inbox', path: '', icon: 'tailor-requests', count: 'inbox' },
  { key: 'gallery', label: 'My Gallery', path: '/gallery', icon: 'library', count: 'gallery' },
  { key: 'orders', label: 'Orders board', path: '/orders', icon: 'projects' },
  { key: 'clientele', label: 'Clientele', path: '/clientele', icon: 'dh-clients', count: 'clientele' },
  { key: 'vendors', label: 'Vendors', path: '/vendors', icon: 'dh-vendors', count: 'vendors' },
  { key: 'team', label: 'Team', path: '/team', icon: 'people', count: 'team' },
  { key: 'notes', label: 'Notepad', path: '/notes', icon: 'history', count: 'notes' },
  { key: 'proposals', label: 'Proposals', path: '/proposals', icon: 'reports', count: 'proposals' },
  { key: 'costing', label: 'Cost breakup', path: '/costing', icon: 'budget' },
  { key: 'services', label: 'Services & categories', path: '/services', icon: 'settings' },
];

/**
 * A workshop's product categories and services, as preview25 offers them
 * (`CAT_COLORS` and `TAILOR_SERVICES`, design lines 15504–15505). The design's
 * colours are not carried: a chip's colour is a token chosen by its place in
 * this list.
 */
export const WORKSHOP_CATEGORIES = [
  'Period wear', 'Uniforms', 'Bridal', 'Ethnic wear', 'Menswear', 'Womenswear', 'Embroidery', 'Leather', 'Kidswear', 'Rentals',
] as const;
export const WORKSHOP_SERVICES = [
  'Stitching', 'Pattern making', 'Embroidery', 'Alterations', 'Ageing & distressing', 'Dyeing', 'Rentals', 'On-set fittings', 'Sourcing',
] as const;

/** One catalogue piece as `GET /v1/vendors/:id/catalogue` returns it. */
export interface CataloguePiece {
  id: string;
  title: string;
  category: string | null;
  year: number | null;
  note: string | null;
  madeFor: string | null;
  madeForName: string | null;
  consumption: string | null;
  costMinor: number | null;
  priceMinor: number | null;
  currency: string | null;
  imageUrl: string | null;
  mediaType: string | null;
  createdAt: string;
  /** The member who added it; null when the workshop added it on its desk. */
  createdBy: string | null;
  /** The workshop added it itself (Prompt 4b) — read from the row, not guessed from a missing name. */
  byWorkshop: boolean;
}

/** "Added by Rana Osei" / "Added by the workshop" — who put a piece in the catalogue. */
export function pieceAuthor(p: Pick<CataloguePiece, 'createdBy' | 'byWorkshop'>): string {
  if (p.byWorkshop) return 'Added by the workshop';
  // A member's row always names its author (users.email is NOT NULL); never credit it to the workshop.
  return p.createdBy === null ? 'Added by a member' : `Added by ${p.createdBy}`;
}

export interface Catalogue {
  vendor: { id: string; name: string; city: string | null; address: string | null; phone: string | null; email: string | null };
  products: CataloguePiece[];
  productCount: number;
  categories: { tag: string; count: number }[];
  services: string[];
}

/** The Working-on production's breakdown, as the tabs read it (`GET /v1/projects/:id/tailor-breakdown`). */
export interface TailorBreakdown {
  script: { id: string; filename: string | null } | null;
  scriptCount: number;
  /** `slug` is the script's heading; `headingCorrection` a person's correction beside it (✎ Edit scene). */
  scenes: { key: string; number: string; numberIsPrinted: boolean; slug: string; headingCorrection?: HeadingCorrection | null; characterIds: string[] }[];
  characters: { id: string; name: string; normalized: string; performer: string | null }[];
  costumes: { changeKey: string; characterId: string | null; characterName: string; label: string;
    sceneKeys: string[]; garments: string[]; described: boolean }[];
}

/**
 * "12 · INT. DOCK - DAY", "#3 · INT. DOCK - DAY" or "no number · INT. DOCK - DAY":
 * the frame's scheme (lib/scene-frame.ts `frameLabel`). The API's `number` is
 * `#N` for every unprinted scene; in a script that numbers its scenes that reads
 * as a printed number and can equal one, so there it says NO_NUMBER.
 * `scriptNumbersScenes` is the WHOLE script's fact: `breakdownNumbersScenes`.
 */
export function sceneLabel(
  scene: { number: string; numberIsPrinted: boolean; slug: string; headingCorrection?: HeadingCorrection | null },
  scriptNumbersScenes: boolean,
): string {
  const number = scene.numberIsPrinted || !scriptNumbersScenes ? scene.number : NO_NUMBER;
  // A heading a person corrected says so (`headingLabel`): a label has no room for the mark's words.
  return `${number} · ${headingLabel(scene)}`;
}

/** Does the breakdown's script print a number for any scene? Its `scenes` are the whole newest script. */
export function breakdownNumbersScenes(breakdown: Pick<TailorBreakdown, 'scenes'> | null): boolean {
  return (breakdown?.scenes ?? []).some((s) => s.numberIsPrinted);
}

/**
 * A category's colour, from the token palette, by its NAME — so one category
 * is one colour on every card and every page. Deterministic; nothing stored.
 */
const CATEGORY_TONES = ['--monogram-1', '--monogram-2', '--monogram-3', '--monogram-4', '--monogram-5', '--monogram-6'] as const;
export function categoryTone(tag: string): string {
  let h = 0;
  for (const ch of tag.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `var(${CATEGORY_TONES[h % CATEGORY_TONES.length] ?? '--monogram-1'})`;
}

/** Export exactly the rows on screen as CSV, quoting every cell. */
export function downloadCsv(filename: string, header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): void {
  const cell = (v: string | number | null): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = [header, ...rows].map((r) => r.map(cell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
