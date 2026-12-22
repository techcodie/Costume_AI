/**
 * THE CMS'S SMALL HELPERS — the teacher's own (design/uploads/costume-cms-7dec.html),
 * typed. His class names carry the `cms-` prefix in app/cms.css, so `cx` adds it.
 * Numbers print the way his file prints them: Indian grouping, ₹, and dates as
 * "7 Dec 2026". A date is a value the server sent, never `Date.now()` dressed up.
 */

const PREFIXED = new Map<string, string>();

/** His class list, prefixed: cx('btn g sm') → 'cms-btn cms-g cms-sm'. */
export function cx(names: string): string {
  const hit = PREFIXED.get(names);
  if (hit !== undefined) return hit;
  const out = names.split(/\s+/).filter(Boolean).map((n) => `cms-${n}`).join(' ');
  PREFIXED.set(names, out);
  return out;
}

export const fmt = (n: number | null | undefined): string => Number(n ?? 0).toLocaleString('en-IN');
export const inr = (n: number | null | undefined): string => `₹${fmt(Math.round(Number(n ?? 0)))}`;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST = 330 * 60_000;

/** The calendar in India, where the company keeps its hours. */
function ist(t: string | number): Date {
  const ms = typeof t === 'number' ? t : Date.parse(t);
  return new Date(ms + IST);
}

/** "7 Dec 2026". */
export function dS(t: string | number | null | undefined): string {
  if (t === null || t === undefined) return '-';
  const d = ist(t);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()] ?? ''} ${d.getUTCFullYear()}`;
}

/** "7 Dec, 16:09". */
export function tS(t: string | number | null | undefined): string {
  if (t === null || t === undefined) return '-';
  const d = ist(t);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()] ?? ''}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** "just now", "12 min ago", "3 h ago", "9 d ago" — against `now`, which the caller supplies. */
export function ago(t: string | number | null | undefined, now: number): string {
  if (t === null || t === undefined) return 'never';
  const ms = typeof t === 'number' ? t : Date.parse(t);
  if (Number.isNaN(ms)) return 'never';
  const s = (now - ms) / 1e3;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** Megabytes as he prints them: "740 MB", "1.4 GB". */
export const gb = (mb: number): string => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);

/** Bytes to megabytes, for the `gb` above. */
export const mbOf = (bytes: number): number => bytes / (1024 * 1024);

/** His palette for avatars, series and bars. */
export const COL = ['#8b6cf0', '#e0527a', '#1f9a7b', '#d98a1d', '#3b7bdc', '#b24fc4', '#d2603a', '#2c9bb5'] as const;

export function colAt(i: number): string {
  return COL[((i % COL.length) + COL.length) % COL.length] ?? '#8b6cf0';
}

/**
 * His palette for the initials avatars, which print white letters on it. Every one of his eight is under the 4.5:1
 * that text needs under white (his amber 2.8:1, his violet 3.8:1), so each is his own hue, darkened only as far as
 * white initials pass (the picture tour, 21 December). Same order as COL, so a name keeps its colour; his charts and
 * bars, which carry no text, keep COL.
 */
export const AV_COL = ['#7c59ee', '#da2f5f', '#1b8469', '#a36816', '#2e72da', '#af49c2', '#c2522c', '#247f94'] as const;

export function avAt(i: number): string {
  return AV_COL[((i % AV_COL.length) + AV_COL.length) % AV_COL.length] ?? '#7c59ee';
}

/** His string hash, for a stable avatar colour per name. */
export function hue(s: string): number {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export const initials = (n: string): string => n.split(/\s+/).filter(Boolean).map((w) => w[0] ?? '').slice(0, 2).join('').toUpperCase();

/*
 * His status chip picks its colour from the WORDS, in this order. A status the
 * lists do not name stays grey, as in his file.
 */
const CH: [string, RegExp][] = [
  ['g', /^(active|verified|live|published|delivered|won|open|connected|ok|paid|done|approved|healthy|granted|on|sent|in stock|completed|resolved|cleared|enabled)/i],
  ['a', /^(pending|draft|review|new|requested|quoted|contacted|under review|scheduled|queued|low stock|warning|trial|in review|open requirement|proposal)/i],
  ['r', /^(suspended|rejected|failed|lost|flagged|error|hidden|cancelled|refunded|blocked|out of stock|critical|overdue|expired|closed)/i],
  ['b', /^(in stitching|negotiation|rent|processing|fitting|studio|info|shipped|filled|pro|in progress|running)/i],
  ['v', /^(sell|studio|brand|premium)/i],
];

export function chipClass(t: string): string {
  for (const [k, re] of CH) if (re.test(t)) return `chip ch-${k}`;
  return 'chip';
}

export const sum = <T,>(a: readonly T[], f: (x: T) => number): number => a.reduce((x, y) => x + f(y), 0);

export function by<T>(a: readonly T[], f: (x: T) => string): Record<string, number> {
  const m: Record<string, number> = {};
  for (const x of a) {
    const k = f(x);
    m[k] = (m[k] ?? 0) + 1;
  }
  return m;
}

/** The percentage he prints, guarded: a share of nothing is 0, never NaN. */
export const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);
/** A share as words for a figure: a dash when there is nothing to take a share of, never a "0%" that was never measured. */
export const pctText = (part: number, whole: number): string => (whole > 0 ? `${pct(part, whole)}%` : '—');
