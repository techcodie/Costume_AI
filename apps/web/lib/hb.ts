/**
 * THE TEACHER'S HOUSES, BUDGET & SIZE UNIVERSE (2 December 2026): the shared
 * helpers his three modules draw with.
 *
 * Money arrives from the API in MINOR UNITS with its currency. His file writes
 * rupees two ways — `short` (₹29.24 L, ₹3.5K) and `inr` (₹40,00,000) — and
 * those are copied exactly for INR. Any other currency is written by the
 * browser's own compact format, never with a rupee sign. Amounts in two
 * currencies are never added: a sum is per currency (`byCurrency`).
 */

/**
 * His colours that his stylesheet does not name as a variable: the badge and
 * chip tints his templates write inline, and the light greys of his charts.
 * Kept here, once, so no component carries a copy (unit/no-hardcoded-colour.test.ts).
 * His named ones (ink, muted, primary, bad, line…) are `var(--hb-*)` from his
 * copied stylesheet, app/studio-hb.css.
 */
export const HB = {
  okBg: '#dff1e9', okFg: '#1f6b4f', ochBg: '#f7ecd8', ochFg: '#8a5f14', badBg: '#fbe3e8', badFg: '#9b2a42',
  /** "Light bars use the rate card": an estimate's bar. */
  estimate: '#b7aee0',
  /** The buffers' bar, and the "team, misc & buffers" slice of his donut. */
  buffers: '#9a96ab', rest: '#c9c5d6', bufferBar: '#b6b1c8',
  track: '#e8e4f4',
  /** His Size Universe: the knowledge base's marking pink and paper, the figure's skin tones, the chosen size's red. */
  kbMark: '#e0147a', kbPaper: '#f3ece3', skin: '#e8d5c0', skinLight: '#f1e3d2', skinShade: '#dcc3a8', chosen: '#e0452b',
} as const;

/** His house profile's tabs, each its own address (`?tab=`). Here, not in the client component, so the server page can read them. */
export const PROFILE_TABS = [['about', 'About'], ['projects', 'Projects'], ['people', 'People'], ['stats', 'Costume stats'], ['payments', 'Payments']] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number][0];

/** His palette (`PAL`), in his order. */
export const PAL = ['#4a3a8a', '#b9822a', '#2a8f8a', '#c2557a', '#5f7fb0', '#6a9a4f', '#8a4f9e', '#d1773b', '#9a96ab'] as const;
/**
 * His palette for the initials squares, which print white letters on it. Seven of his nine are under the 4.5:1 that
 * text needs under white (his ochre 3.3:1, his grey 2.9:1), so each is his own hue, darkened only as far as white
 * initials pass (the picture tour, 21 December). Same order as PAL, so a house keeps its colour; his bars, lines and
 * dots, which carry no text, keep PAL.
 */
export const AV_PAL = ['#4a3a8a', '#9a6c23', '#26827d', '#bf4d74', '#5476aa', '#588042', '#8a4f9e', '#b15f29', '#77718d'] as const;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
/** His house categories (`CATS`). */
export const HOUSE_CATEGORIES = ['Feature Film', 'Series / OTT', 'Ad Film', 'Documentary', 'Music Video', 'Live & Events', 'Wedding'] as const;
export const HOUSE_TIERS = [['studio', 'Studio'], ['agency', 'Agency'], ['boutique', 'Boutique'], ['indie', 'Indie']] as const;
export const tierLabel = (t: string | null): string | null => HOUSE_TIERS.find(([k]) => k === t)?.[1] ?? null;

/** His `short`, for rupees; a compact form in any other currency. */
export function short(minor: number, currency: string | null): string {
  const n = Math.round(minor / 100);
  if (currency !== 'INR') {
    if (currency === null) return '—';
    return new Intl.NumberFormat('en', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 2 }).format(n);
  }
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, '')} L`;
  if (a >= 1e3) return `₹${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return `₹${n}`;
}

/** His `inr`: the whole amount, grouped the Indian way for rupees. */
export function inr(minor: number, currency: string | null): string {
  const n = Math.round(minor / 100);
  if (currency !== 'INR') {
    if (currency === null) return '—';
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  }
  return `₹${n.toLocaleString('en-IN')}`;
}

/** His `pc`: a whole percentage, 0 when there is nothing to be a percentage of. */
export const pc = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 100) : 0);

/** His `initials`: letters and ampersands of the first two words. */
export const initials = (name: string): string =>
  name.replace(/[^A-Za-z& ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

/** His `hcol`: a house's colour, from its name, in the shade its white initials can be read on. */
export const houseColour = (name: string): string => AV_PAL[(name.charCodeAt(0) + name.length) % 7] ?? AV_PAL[0];

/** Minor units summed per currency, in a stable order. Never one total across currencies. */
export function byCurrency(rows: readonly { currency: string | null; minor: number }[]): { currency: string; minor: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) if (r.currency !== null) m.set(r.currency, (m.get(r.currency) ?? 0) + r.minor);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ currency, minor }));
}

/** The one currency a set of figures is in, or null when there are none or they are mixed. */
export function oneCurrency(rows: readonly { currency: string | null }[]): string | null | 'mixed' {
  const set = new Set(rows.map((r) => r.currency).filter((c): c is string => c !== null));
  if (set.size === 0) return null;
  return set.size === 1 ? [...set][0] ?? null : 'mixed';
}

/** A month label in his form ("Jan '27") from `YYYY-MM`. */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1] ?? '?'} '${String(y).slice(2)}`;
}

/** One production's headline figures, from GET /v1/budget/workspaces. */
export interface ProductionFigures {
  projectId: string;
  readable: boolean;
  currency?: string | null;
  targetMinor?: number | null;
  totalMinor?: number;
  paidMinor?: number;
  costumesMinor?: number;
  teamMinor?: number;
  miscMinor?: number;
  costumes?: number;
  costumesUnpriced?: number;
  characters?: number;
  scenes?: number;
  invoices?: number;
  hasScript?: boolean;
  byGarmentKind?: { kind: string; minor: number }[];
}

/** One house, from GET /v1/production-houses/directory. */
export interface DirectoryHouse {
  id: string;
  name: string;
  city: string | null;
  foundedYear: number | null;
  tier: string | null;
  rating: number | null;
  payDays: number | null;
  tags: string[];
  formats: string[];
  about: string | null;
  contact: { person: string | null; role: string | null; email: string | null; phone: string | null; website: string | null };
  status: 'active' | 'prospect';
  since: number | null;
  /** Characters (the roster) and scenes (the script's parse; null with no script) as the Projects page counts them. */
  projects: { id: string; title: string; status: string | null; contentLabel: string | null; director: string | null; characters: number; scenes: number | null }[];
}

/** His `hStats`, from the API's figures: summed in the house's one currency, or unknown when it has two. */
export interface HouseStats {
  n: number;
  currency: string | null;
  mixed: boolean;
  /** A production whose budget could not be read makes every money figure unknown, never an undercount. */
  unreadable: number;
  /** The productions' rosters, summed. */
  chars: number;
  /** The scripts' scene counts, summed; `scriptless` productions have none to add. */
  scenes: number;
  scriptless: number;
  target: number;
  plan: number;
  paid: number;
  cost: number;
  team: number;
  misc: number;
  costumes: number;
  invoices: number;
  byGarmentKind: Map<string, number>;
}

export function houseStats(h: DirectoryHouse, figures: ReadonlyMap<string, ProductionFigures>): HouseStats {
  const own = h.projects.map((p) => figures.get(p.id)).filter((f): f is ProductionFigures => f !== undefined);
  const readable = own.filter((f) => f.readable);
  const cur = oneCurrency(readable.map((f) => ({ currency: f.currency ?? null })));
  const inCur = readable.filter((f) => cur !== 'mixed' && f.currency === cur);
  const s = (k: keyof ProductionFigures): number => inCur.reduce((n, f) => n + (typeof f[k] === 'number' ? (f[k] as number) : 0), 0);
  const kinds = new Map<string, number>();
  for (const f of inCur) for (const k of f.byGarmentKind ?? []) kinds.set(k.kind, (kinds.get(k.kind) ?? 0) + k.minor);
  return {
    n: h.projects.length,
    currency: cur === 'mixed' ? null : cur,
    mixed: cur === 'mixed',
    unreadable: h.projects.length - readable.length,
    chars: h.projects.reduce((n, p) => n + p.characters, 0),
    scenes: h.projects.reduce((n, p) => n + (p.scenes ?? 0), 0),
    scriptless: h.projects.filter((p) => p.scenes === null).length,
    target: s('targetMinor'), plan: s('totalMinor'), paid: s('paidMinor'), cost: s('costumesMinor'), team: s('teamMinor'), misc: s('miscMinor'),
    costumes: readable.reduce((n, f) => n + (f.costumes ?? 0), 0), invoices: s('invoices'), byGarmentKind: kinds,
  };
}
