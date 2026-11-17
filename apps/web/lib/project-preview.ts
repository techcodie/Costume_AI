/**
 * WHAT A PROJECT KEEPS IN THIS BROWSER until its tables exist (preview36
 * layers 27 and 28: the full-page Project Setup and the project profile).
 *
 * The parts of a project the app already stores — its title, type, production
 * house, genre, director, status, cover, scripts, characters and actors, budget
 * plan, purchase orders and tailor requests — are read and written through the
 * API as everywhere else. Only what has no table yet is here, in
 * `lib/preview-store.ts`, under `project:<projectId>:<collection>`.
 *
 * ── IDENTITIES ──
 *
 * Every row has an `id` minted when it is made. A team member's manager is the
 * manager's id (`reportsToId`), never their name, so renaming one person cannot
 * re-point another. A scene is its breakdown key (`p:` / `m:` / `a:`), which
 * survives a re-parse; a character is its id, which the parser keeps across
 * re-parses (`persist.ts` upserts on the project and the normalised cue).
 */

export const PROJECT_COLLECTIONS = {
  details: 'details',
  team: 'team',
  locations: 'locations',
  songs: 'songs',
  merch: 'merch-plan',
  brands: 'brand-deals',
  terms: 'glossary',
  proposal: 'proposal',
} as const;

/* ── The costume design proposal (preview36 layers 20 and 23) ─────────────── */

/** Its sections, in the design's order (`PROP_SECTIONS`). */
export const PROPOSAL_SECTIONS = [
  { key: 'cover', label: 'Cover' },
  { key: 'house', label: 'Production house' },
  { key: 'characters', label: 'Characters' },
  { key: 'team', label: 'Team' },
  { key: 'refs', label: 'Design references' },
  { key: 'tailors', label: 'Tailors' },
  { key: 'scenes', label: 'Scenes & script' },
  { key: 'budget', label: 'Budget' },
  { key: 'timeline', label: 'Timeline' },
] as const;
export type ProposalSection = (typeof PROPOSAL_SECTIONS)[number]['key'];

export interface TimelineStep { id: string; when: string; what: string; detail: string }

/**
 * A production's proposal as this browser keeps it: the designer's own words
 * and choices. Everything it shows about the production is read fresh from
 * the API each time; none of that is kept here.
 */
export interface ProposalDoc {
  /** The sections switched OFF, so a section added later starts on. */
  off: ProposalSection[];
  intro: string;
  /** Moodboard image ids, in the order they were picked. */
  refs: string[];
  timeline: TimelineStep[];
  /** YYYY-MM-DD when it was marked as sent; '' while it is a draft. */
  sentOn: string;
}

export const EMPTY_PROPOSAL: ProposalDoc = { off: [], intro: '', refs: [], timeline: [], sentOn: '' };

/** A kept YYYY-MM-DD as "16 Nov 2026"; anything else as it was kept. */
export function dayLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m === null) return iso;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * A costume department's usual phases, offered as a starting timeline when the
 * designer asks for it. Names only: the design's "Week 1", "Week 2–3" were a
 * schedule nobody set, so when each happens is left for the designer to fill.
 */
export const USUAL_PHASES: readonly { what: string; detail: string }[] = [
  { what: 'Concept & moodboards', detail: 'Character briefs, references, palette' },
  { what: 'Sketches & sourcing', detail: 'Fabric sourcing, tailor quotes' },
  { what: 'Fittings', detail: 'First and final fittings, director sign-off' },
  { what: 'On set', detail: 'Continuity, dressers, maintenance' },
  { what: 'Returns & archive', detail: 'Rentals returned, costumes archived' },
];

/** The project's own details that no column holds yet. All optional: an empty field is not shown. */
export interface ProjectDetails {
  season?: string;
  episodes?: string;
  runtime?: string;
  language?: string;
  setting?: string;
  release?: string;
  shootStart?: string;
  shootEnd?: string;
  logline?: string;
  producer?: string;
  /** The production house's banner behind the project's title, a file in this browser. */
  bannerFileId?: string;
  movieBudget?: string;
  designerFee?: string;
  designerFeeExclGst?: boolean;
  teamFee?: string;
  teamFeeExclGst?: boolean;
  gstPercent?: string;
  draft?: string;
}

export const DEPARTMENTS = ['Costume', 'Direction', 'Production', 'Hair & Makeup', 'Art', 'Camera', 'Other'] as const;

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  department: string;
  mobile: string;
  city: string;
  /** YYYY-MM-DD, or '' when not set. */
  from: string;
  to: string;
  /** Another member's id; '' for someone who reports to nobody here. */
  reportsToId: string;
}

export const INT_EXT = ['INT', 'EXT', 'INT/EXT'] as const;

export interface PinnedLocation {
  id: string;
  name: string;
  address: string;
  intExt: '' | (typeof INT_EXT)[number];
  /** Free text, as the team writes it ("Sc 12, Sc 14"): these are not linked to the parser's scenes. */
  scenes: string;
}

export interface Song {
  id: string;
  title: string;
  /** A breakdown scene key, or '' when not tied to a scene yet. */
  sceneKey: string;
  singer: string;
  choreographer: string;
  looks: string;
  youtube: string;
  audioFileId: string;
  audioName: string;
}

export const MERCH_CATEGORIES = ['T-shirt', 'Hoodie', 'Jacket', 'Cap', 'Poster', 'Mug', 'Tote bag', 'Keychain', 'Other'] as const;
export const MERCH_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export const MERCH_REVIEW = ['Pending', 'Finalized', 'Approved', 'Rejected'] as const;

export interface MerchPlanItem {
  id: string;
  imageFileId: string;
  category: string;
  forWhom: string;
  name: string;
  colour: string;
  graphics: string;
  embroidery: string;
  /** Pieces per size; '' for a size not wanted. */
  sizes: Record<(typeof MERCH_SIZES)[number], string>;
  unitBudget: string;
  review: (typeof MERCH_REVIEW)[number];
}

export const DEAL_STATUS = ['In talks', 'Signed', 'Delivered'] as const;

export interface BrandDeal {
  id: string;
  brand: string;
  product: string;
  /** A character id, or '' when no character is chosen. */
  characterId: string;
  sceneKey: string;
  /** The line that carries the brand, typed or picked from the scene's own lines. */
  dialogue: string;
  dealType: string;
  value: string;
  contact: string;
  phone: string;
  email: string;
  status: (typeof DEAL_STATUS)[number];
  imageFileId: string;
}

export interface ProjectTerm {
  id: string;
  word: string;
  meaning: string;
}

/** A member, and the members drawn under them. */
export interface TeamBranch { member: TeamMember; under: TeamBranch[] }

/**
 * The team as a tree, by the id each member reports to. A member whose manager
 * is not on this team, or who reports to themself, is at the top. Members in a
 * loop (A reports to B, B to A) are drawn from the first of them the list
 * reaches. Everyone appears exactly once: whether a member is already drawn is
 * checked as each one is drawn, not once for the whole list beforehand.
 */
export function teamTree(team: readonly TeamMember[]): TeamBranch[] {
  const byId = new Map(team.map((m) => [m.id, m]));
  const kids = new Map<string, TeamMember[]>();
  for (const m of team) {
    if (m.reportsToId !== '' && m.reportsToId !== m.id && byId.has(m.reportsToId)) {
      kids.set(m.reportsToId, [...(kids.get(m.reportsToId) ?? []), m]);
    }
  }
  const drawn = new Set<string>();
  const branch = (m: TeamMember): TeamBranch => {
    drawn.add(m.id);
    const under: TeamBranch[] = [];
    for (const k of kids.get(m.id) ?? []) if (!drawn.has(k.id)) under.push(branch(k));
    return { member: m, under };
  };
  const top: TeamBranch[] = [];
  for (const m of team) {
    const isTop = m.reportsToId === '' || m.reportsToId === m.id || !byId.has(m.reportsToId);
    if (isTop && !drawn.has(m.id)) top.push(branch(m));
  }
  for (const m of team) if (!drawn.has(m.id)) top.push(branch(m));
  return top;
}

/** Pieces across sizes, or 0 when none is filled in. */
export function merchPieces(item: MerchPlanItem): number {
  return MERCH_SIZES.reduce((n, s) => n + (Number.parseInt(item.sizes[s], 10) || 0), 0);
}

/** Pieces times the budget per piece; null when no budget per piece is entered. */
export function merchTotal(item: MerchPlanItem): number | null {
  const unit = Number.parseFloat(item.unitBudget);
  return Number.isFinite(unit) ? merchPieces(item) * unit : null;
}

/** A Google Maps search for an address: a link, not an embed (decision D11). */
export function mapsLink(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** The digits of a phone number for a WhatsApp link, or null when there are too few to call. */
export function whatsappLink(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

export function telLink(phone: string): string | null {
  const dial = phone.replace(/[^\d+]/g, '');
  return dial.replace(/\D/g, '').length >= 8 ? `tel:${dial}` : null;
}

/** A mail link only for something shaped like an address; anything else gets no link. */
export function mailtoLink(email: string): string | null {
  const e = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? `mailto:${e}` : null;
}

/** An amount the team typed, in rupees, or null when it is not a positive number. */
export function rupees(value: string | undefined): string | null {
  const n = Number.parseFloat(value ?? '');
  return Number.isFinite(n) && n > 0 ? `₹${n.toLocaleString('en-IN')}` : null;
}

/** A fee with GST added when the team marked it as before GST; null when no fee is typed. */
export function feeWithGst(fee: string | undefined, exclGst: boolean | undefined, gstPercent: string | undefined): { fee: string; gst: string | null; total: string | null } | null {
  const amount = Number.parseFloat(fee ?? '');
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const shown = `₹${amount.toLocaleString('en-IN')}`;
  if (exclGst !== true) return { fee: shown, gst: null, total: null };
  const pct = Number.parseFloat(gstPercent ?? '');
  if (!Number.isFinite(pct) || pct < 0) return { fee: shown, gst: null, total: null };
  const gst = Math.round(amount * pct) / 100;
  return { fee: shown, gst: `₹${gst.toLocaleString('en-IN')} GST at ${pct}%`, total: `₹${(amount + gst).toLocaleString('en-IN')}` };
}
