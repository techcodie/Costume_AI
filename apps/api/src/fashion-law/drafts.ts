/**
 * What a person keeps in the Fashion Law Library (sir, 16 December 2026): the dossier with its matter, the notice
 * letter and the "If someone copies you" checklist, in the shapes apps/web/lib/fashion-law/contract.ts names.
 *
 * The API cannot import the page's code, so the blanks and the fixed lists below are copies of contract.ts and
 * design-data.ts. Everything a client sends is NORMALISED to those shapes before it is kept: unknown keys are
 * dropped, words cut to a length, lists to a count, dates to '' or YYYY-MM-DD. Pictures are the one thing refused
 * rather than repaired — a picture must be one the person uploaded here (routes/fashion-law.ts checks the rows).
 */
import { chapterOf } from './library.js';

export const HOUR_PHASES = ['Research', 'Sketching', 'Patternmaking', 'Sampling', 'Print or embroidery', 'Finishing'] as const;
export type HourPhase = (typeof HOUR_PHASES)[number];
export const LETTER_RIGHTS = ['cp', 'rd', 'tm', 'un'] as const;
export type LetterRight = (typeof LETTER_RIGHTS)[number];
/** design-data.ts DOSSIER_VIEW_LABELS. */
export const VIEW_LABELS: readonly string[] = ['Front', 'Back', 'Left side', 'Right side', 'Detail', 'Technical flat', 'Print repeat', 'Reference'];
/** design-data.ts LAW_ARTICLES' names. */
export const ARTICLES: readonly string[] = ["Women's garment", "Men's garment", "Children's garment", 'Footwear', 'Headwear',
  'Printed or woven fabric', 'Bag or travel good', 'Jewellery or ornament', 'Other'];

export const MAX_VIEWS = 12;
export const MAX_FILES = 20;
export const MAX_MATS = 60;
export const MAX_LOG = 120;

/**
 * The most characters kept of each piece of words (by code point; `words` cuts the rest). The page gives each field
 * the same maxLength from its own copy, contract.ts LAW_TEXT_MAX, which a unit test holds to this one: a field
 * that took more than is kept would say "Saved" and lose its tail on the next read. Every `words` call below names
 * its limit from here, never a bare number.
 */
export const TEXT_MAX = {
  matter: { name: 200, event: 200, notes: 4000 },
  file: { name: 200, type: 100 },
  dossier: { title: 200, applicant: 200, creators: 400, venue: 200, volume: 40, story: 4000, novel: 4000, wearer: 400, tools: 1000, team: 1000 },
  hours: 12,
  caption: 300,
  material: { m: 200, s: 200, q: 60, c: 60 },
  logLine: 1000,
  letter: { me: 200, them: 200, product: 300, url: 500, regno: 100, days: 4 },
} as const;

export interface MatterFile { n: string; type: string; size: number; sha: string | null; w: number | null; h: number | null }
export interface Matter { id: string; name: string; date: string; event: string; notes: string; files: MatterFile[] }
export interface DossierView { sha: string; w: number; h: number; label: string; cap: string }
export interface Material { m: string; s: string; q: string; c: string }
export interface LogLine { d: string; t: string }
export interface Dossier {
  matter: Matter;
  title: string; applicant: string; creators: string; article: string; cls: string;
  started: string; completed: string; disclosed: string; venue: string; volume: string; logo: boolean;
  views: DossierView[]; story: string; novel: string; wearer: string;
  hours: Record<HourPhase, string>;
  mats: Material[]; tools: string; team: string; log: LogLine[];
}
export interface Letter {
  me: string; them: string; product: string; url: string; right: LetterRight; regno: string; created: string; first: string; days: string;
}
export type Checks = Record<string, boolean>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SHA256 = /^[0-9a-f]{64}$/;

/* ── blanks, as sir's page starts them (contract.ts) ─────────────────────── */

export function blankMatter(id: string): Matter {
  return { id, name: '', date: '', event: '', notes: '', files: [] };
}

export function blankDossier(matterId: string): Dossier {
  return {
    matter: blankMatter(matterId), title: '', applicant: '', creators: '', article: "Women's garment", cls: '02',
    started: '', completed: '', disclosed: '', venue: '', volume: '', logo: false, views: [], story: '', novel: '', wearer: '',
    hours: { Research: '', Sketching: '', Patternmaking: '', Sampling: '', 'Print or embroidery': '', Finishing: '' },
    mats: [{ m: '', s: '', q: '', c: '' }], tools: '', team: '', log: [{ d: '', t: '' }],
  };
}

export function blankLetter(): Letter {
  return { me: '', them: '', product: '', url: '', right: 'cp', regno: '', created: '', first: '', days: '' };
}

/* ── reading what a client sent ──────────────────────────────────────────── */

const record = (v: unknown): Record<string, unknown> =>
  (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});
const items = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

/** Words, cut to `max` characters (by code point, so a cut never splits one); anything not a string is ''. */
function words(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  const points = Array.from(v);
  return points.length <= max ? v : points.slice(0, max).join('');
}

/** '' or a real calendar day as YYYY-MM-DD, which is what a date field holds. */
export function day(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : '';
}

/** A picture's side in pixels as kept (1 to 4,000), or null. On a write, withSizes replaces it with the uploaded one. */
function side(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 4000 ? v : null;
}

/** A picture's sha: null when there is none, a sha256, or `false` when it is something that cannot be one. */
function shaOf(v: unknown): string | null | false {
  if (v === null || v === undefined || v === '') return null;
  return typeof v === 'string' && SHA256.test(v) ? v : false;
}

/** The dossier as kept, and the pictures it names (each must be one the person uploaded). */
export type ReadDossier = { dossier: Dossier; shas: string[] } | { error: string };

export const PICTURE_NOT_HERE = 'That picture was not uploaded here. Add it again.';

export function readMatter(raw: unknown): { matter: Matter; shas: string[] } | { error: string } {
  const m = record(raw);
  const id = typeof m['id'] === 'string' && UUID.test(m['id']) ? m['id'].toLowerCase() : null;
  if (id === null) return { error: 'The matter has no id. Reload the page and try again.' };
  const shas: string[] = [];
  const files: MatterFile[] = [];
  for (const f of items(m['files'], MAX_FILES)) {
    const r = record(f);
    const sha = shaOf(r['sha']);
    if (sha === false) return { error: PICTURE_NOT_HERE };
    if (sha !== null) shas.push(sha);
    const size = typeof r['size'] === 'number' && Number.isSafeInteger(r['size']) && r['size'] >= 0 ? r['size'] : 0;
    files.push({
      n: words(r['n'], TEXT_MAX.file.name), type: words(r['type'], TEXT_MAX.file.type), size, sha,
      w: sha === null ? null : side(r['w']), h: sha === null ? null : side(r['h']),
    });
  }
  return {
    matter: {
      id, name: words(m['name'], TEXT_MAX.matter.name), date: day(m['date']), event: words(m['event'], TEXT_MAX.matter.event),
      notes: words(m['notes'], TEXT_MAX.matter.notes), files,
    },
    shas,
  };
}

export function readDossier(raw: unknown): ReadDossier {
  const d = record(raw);
  const matter = readMatter(d['matter']);
  if ('error' in matter) return matter;
  const shas = [...matter.shas];
  const views: DossierView[] = [];
  for (const v of items(d['views'], MAX_VIEWS)) {
    const r = record(v);
    const sha = shaOf(r['sha']);
    // A view IS a picture: one without a sha, or with something that cannot be one, was not uploaded here.
    if (sha === false || sha === null) return { error: PICTURE_NOT_HERE };
    shas.push(sha);
    const label = typeof r['label'] === 'string' && VIEW_LABELS.includes(r['label']) ? r['label'] : 'Reference';
    views.push({ sha, w: side(r['w']) ?? 0, h: side(r['h']) ?? 0, label, cap: words(r['cap'], TEXT_MAX.caption) });
  }
  const hoursIn = record(d['hours']);
  const hours = Object.fromEntries(HOUR_PHASES.map((p) => [p, words(hoursIn[p], TEXT_MAX.hours)])) as Record<HourPhase, string>;
  const mats = items(d['mats'], MAX_MATS).map((x) => {
    const r = record(x);
    return {
      m: words(r['m'], TEXT_MAX.material.m), s: words(r['s'], TEXT_MAX.material.s),
      q: words(r['q'], TEXT_MAX.material.q), c: words(r['c'], TEXT_MAX.material.c),
    };
  });
  const log = items(d['log'], MAX_LOG).map((x) => {
    const r = record(x);
    return { d: day(r['d']), t: words(r['t'], TEXT_MAX.logLine) };
  });
  const article = typeof d['article'] === 'string' && ARTICLES.includes(d['article']) ? d['article'] : "Women's garment";
  const cls = typeof d['cls'] === 'string' && /^\d{2}$/.test(d['cls']) ? d['cls'] : '02';
  return {
    dossier: {
      matter: matter.matter,
      title: words(d['title'], TEXT_MAX.dossier.title),
      applicant: words(d['applicant'], TEXT_MAX.dossier.applicant),
      creators: words(d['creators'], TEXT_MAX.dossier.creators),
      article, cls, started: day(d['started']), completed: day(d['completed']), disclosed: day(d['disclosed']),
      venue: words(d['venue'], TEXT_MAX.dossier.venue), volume: words(d['volume'], TEXT_MAX.dossier.volume), logo: d['logo'] === true,
      views,
      story: words(d['story'], TEXT_MAX.dossier.story),
      novel: words(d['novel'], TEXT_MAX.dossier.novel),
      wearer: words(d['wearer'], TEXT_MAX.dossier.wearer),
      hours,
      // Sir's page keeps one row to type into: removing the last material or log line leaves a blank one.
      mats: mats.length > 0 ? mats : [{ m: '', s: '', q: '', c: '' }],
      tools: words(d['tools'], TEXT_MAX.dossier.tools), team: words(d['team'], TEXT_MAX.dossier.team),
      log: log.length > 0 ? log : [{ d: '', t: '' }],
    },
    shas,
  };
}

/** Each picture's width and height as uploaded, never as a client says: the PDF a dossier exports to sizes them by these. */
export function withSizes(dossier: Dossier, sizes: ReadonlyMap<string, { w: number; h: number }>): Dossier {
  return {
    ...dossier,
    views: dossier.views.map((v) => ({ ...v, w: sizes.get(v.sha)?.w ?? v.w, h: sizes.get(v.sha)?.h ?? v.h })),
    matter: {
      ...dossier.matter,
      files: dossier.matter.files.map((f) => (f.sha === null ? f : { ...f, w: sizes.get(f.sha)?.w ?? null, h: sizes.get(f.sha)?.h ?? null })),
    },
  };
}

export function readLetter(raw: unknown): Letter {
  const l = record(raw);
  const right = typeof l['right'] === 'string' && (LETTER_RIGHTS as readonly string[]).includes(l['right']) ? l['right'] as LetterRight : 'cp';
  return {
    me: words(l['me'], TEXT_MAX.letter.me), them: words(l['them'], TEXT_MAX.letter.them),
    product: words(l['product'], TEXT_MAX.letter.product), url: words(l['url'], TEXT_MAX.letter.url), right,
    regno: words(l['regno'], TEXT_MAX.letter.regno), created: day(l['created']), first: day(l['first']),
    days: words(l['days'], TEXT_MAX.letter.days),
  };
}

/** Done or not, keyed by a step's chapter code (EN-1 … EN-6) — never by position. Any other key is dropped. */
export function readChecks(raw: unknown): Checks {
  const out: Checks = {};
  for (const [k, v] of Object.entries(record(raw))) {
    if (typeof v === 'boolean' && chapterOf(k) !== null) out[k] = v;
  }
  return out;
}

/** True when a matter has a name to show: a matter without one is never put aside, sent or asked about by name. */
export const named = (m: Matter): boolean => m.name.trim() !== '';
