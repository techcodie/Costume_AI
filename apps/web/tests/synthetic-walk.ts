/**
 * THE SYNTHETIC SCRIPTS, AS THE SCREEN WALK SEES THEM. Pure Node, no browser.
 *
 * `synthetic-scripts-ui.spec.ts` uploads every `script.<ext>` under
 * packages/screenplay-parser/test/synthetic/<id>/ through Scene Studio's own
 * picker and walks the result the way a person would. Everything that spec
 * needs that is not a browser lives here: which rows exist, what each truth
 * says, how a printed name is compared, what the screen is compared against,
 * and the gallery a person reads afterwards. Kept apart so vitest
 * (apps/web/unit/synthetic-walk.test.ts) can check it without a stack.
 *
 * ── COPIED FROM check.mts, NOT IMPORTED ──
 *
 * one-parse-path.spec.ts refuses any web test that reaches the parser, and
 * check.mts imports it. So `readTruth`'s validation and `norm` are copies of
 * the checker's. The unit test pins the behaviour the checker documents (the
 * Devanagari vowel sign, the combining accent, the roster being the union of
 * the speakers), so a drift between the two shows up as a red unit test rather
 * than as two programs quietly comparing names differently.
 *
 * ── WHAT IS A ROW ──
 *
 * One row per `script.<ext>` FILE ON DISK, found by listing the folder at run
 * time, so a new script or a new format is picked up without editing the
 * spec. A file the truth does not declare (j's `script.docx`) is still a row,
 * marked undeclared; a format the truth declares and the disk lacks is an
 * error, exactly as the checker treats it.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The synthetic set, beside the corpus (packages/screenplay-parser/test/synthetic). */
export const SYNTHETIC = path.join(
  HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'test', 'synthetic',
);

/**
 * Where the walk leaves its pictures, row records and gallery: `synthetic-walk/`
 * inside the RUN'S OWN output folder (Playwright's `--output`; by default
 * apps/web/test-results). Playwright empties that folder at the start of a run,
 * so a gallery holds this run's rows only. A fixed folder outside it kept every
 * earlier run's rows, and the gallery counted them as this run's.
 */
export const walkOut = (outputDir: string): string => path.join(outputDir, 'synthetic-walk');

/**
 * Sir's floor: "at least 15 kinds" of script before anything is called done.
 * A kind is a script directory with a truth.json.
 */
export const MIN_KINDS = 15;

// ---------------------------------------------------------------------------
// Truth — the checker's shape (test/synthetic/README.md), validated as strictly
// ---------------------------------------------------------------------------

/**
 * The formats a truth may declare. The checker's four, plus `docx`, so a truth
 * written after the Word upload lands is not refused here as malformed.
 */
const DECLARABLE = ['fountain', 'fdx', 'pdf', 'txt', 'docx'] as const;

/**
 * Every ParseError code the parser defines (src/errors.ts), as check.mts lists
 * them. Also the walk's test of a refusal: a 4xx carrying any other code is not
 * the parser refusing a document (a plan limit, a storage fault) and fails.
 */
export const PARSE_ERROR_CODES = [
  'UNSUPPORTED_FORMAT', 'SCANNED_PDF_NO_TEXT_LAYER', 'EMPTY_DOCUMENT', 'CORRUPT_FILE', 'TOO_MANY_PAGES',
  'PDF_PASSWORD_REQUIRED', 'PDF_PASSWORD_INCORRECT',
] as const;

export interface TruthScene {
  heading: string | null;
  number: string | null;
  speakers: string[];
  omitted: boolean;
}

export interface Truth {
  id: string;
  kind: string;
  screenplay: boolean;
  formats: string[];
  scenes: TruthScene[];
  characters: string[];
  refusal: string | null;
  password: string | null;
}

export class TruthError extends Error {}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function stringArray(v: unknown, where: string): string[] {
  if (!Array.isArray(v) || !v.every((x): x is string => typeof x === 'string')) {
    throw new TruthError(`${where} must be an array of strings`);
  }
  return v;
}

function nullableString(v: unknown, where: string): string | null {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  throw new TruthError(`${where} must be a string or null`);
}

/** Validate strictly, as the checker does. A truth that is quietly half-read asserts half. */
export function readTruth(raw: unknown, dir: string): Truth {
  if (!isRecord(raw)) throw new TruthError(`${dir}/truth.json is not an object`);
  const id = raw['id'];
  if (typeof id !== 'string' || id !== dir) {
    throw new TruthError(`${dir}/truth.json: id must equal the directory name "${dir}"`);
  }
  const kind = raw['kind'];
  if (typeof kind !== 'string' || kind === '') throw new TruthError(`${dir}: kind must be a non-empty string`);
  const screenplay = raw['screenplay'] ?? true;
  if (typeof screenplay !== 'boolean') throw new TruthError(`${dir}: screenplay must be a boolean`);
  const formats = stringArray(raw['formats'], `${dir}: formats`);
  for (const f of formats) {
    if (!(DECLARABLE as readonly string[]).includes(f)) {
      throw new TruthError(`${dir}: unknown format "${f}" (allowed: ${DECLARABLE.join(', ')})`);
    }
  }
  if (formats.length === 0) throw new TruthError(`${dir}: formats is empty`);
  const scenesRaw = raw['scenes'];
  if (!Array.isArray(scenesRaw)) throw new TruthError(`${dir}: scenes must be an array`);
  const scenes = scenesRaw.map((s, i): TruthScene => {
    const where = `${dir}: scenes[${i}]`;
    if (!isRecord(s)) throw new TruthError(`${where} is not an object`);
    const omitted = s['omitted'] ?? false;
    if (typeof omitted !== 'boolean') throw new TruthError(`${where}.omitted must be a boolean`);
    return {
      heading: nullableString(s['heading'], `${where}.heading`),
      number: nullableString(s['number'], `${where}.number`),
      speakers: stringArray(s['speakers'], `${where}.speakers`),
      omitted,
    };
  });
  const characters = stringArray(raw['characters'], `${dir}: characters`);
  // Two lists that can disagree are two spellings of one fact; the checker refuses them, so does this.
  const union = new Set(scenes.flatMap((s) => s.speakers.map(norm)));
  const roster = new Set(characters.map(norm));
  const onlyRoster = [...roster].filter((c) => !union.has(c));
  const onlyScenes = [...union].filter((c) => !roster.has(c));
  if (onlyRoster.length > 0 || onlyScenes.length > 0) {
    throw new TruthError(
      `${dir}: characters must equal the union of scene speakers — `
      + `only in characters: [${onlyRoster.join(', ')}], only in scenes: [${onlyScenes.join(', ')}]`,
    );
  }
  const refusal = raw['refusal'] ?? null;
  if (refusal !== null && !(typeof refusal === 'string' && (PARSE_ERROR_CODES as readonly string[]).includes(refusal))) {
    throw new TruthError(`${dir}: refusal must be one of ${PARSE_ERROR_CODES.join(', ')} (got ${JSON.stringify(refusal)})`);
  }
  const password = raw['password'] ?? null;
  if (password !== null && (typeof password !== 'string' || password === '')) {
    throw new TruthError(`${dir}: password must be a non-empty string`);
  }
  if (password !== null && !formats.includes('pdf')) {
    throw new TruthError(`${dir}: password is only meaningful for script.pdf, and pdf is not in formats`);
  }
  return { id, kind, screenplay, formats, scenes, characters, refusal, password };
}

/**
 * The checker's name form, copied: canonical Unicode (NFC), curly apostrophe
 * straightened, uppercase, punctuation out, whitespace collapsed. COMBINING
 * MARKS ARE KEPT — the Devanagari vowel sign is the only difference between
 * मीना and मोना, two people, and E + U+0301 is the same letter as É.
 */
export function norm(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’]/g, "'")
    .toUpperCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Rows — one per script.<ext> on disk
// ---------------------------------------------------------------------------

/** Document order for a directory's files: the checker's four, then Word, then anything else by name. */
const EXT_ORDER = ['fountain', 'fdx', 'pdf', 'txt', 'docx'];

export interface SyntheticRow {
  /** The directory, which is the truth's id. */
  id: string;
  /** The extension as on disk, lower-cased: `pdf`, `fountain`, `docx` … */
  ext: string;
  /** Absolute path of `script.<ext>`. */
  file: string;
  /** The truth lists this format. An undeclared file (j's .docx) is still a row. */
  declared: boolean;
  /** Null for a directory holding scripts and no truth.json yet: the screen is checked, the truth comparison is not made. */
  truth: Truth | null;
  /**
   * Why this row cannot be walked: its folder's truth.json is malformed, or
   * the truth declares this format and the file is not on disk. The row then
   * FAILS with this, so a `--grep "<id>"` run shows the folder red rather than
   * simply leaving it out.
   */
  problem: string | null;
}

export interface SyntheticSet {
  root: string;
  rows: SyntheticRow[];
  /** Directories with no script file at all — a generator's sources, a renderer. Named, never silently passed over. */
  notScripts: string[];
  /** A malformed truth, or a declared format missing on disk. Each one fails the set's own test, and the rows it names. */
  errors: string[];
  /** Script directories with a truth.json: the "kinds" sir counts. */
  kinds: string[];
}

const SCRIPT_FILE = /^script\.([A-Za-z0-9]+)$/;

export function rowTitle(row: Pick<SyntheticRow, 'id' | 'ext'>): string {
  return `${row.id} · script.${row.ext}`;
}

/** Every script.<ext> under `root`, one row each, with what its truth says. Never throws on one bad directory. */
export function enumerateSynthetic(root: string = SYNTHETIC): SyntheticSet {
  const set: SyntheticSet = { root, rows: [], notScripts: [], errors: [], kinds: [] };
  if (!existsSync(root)) {
    set.errors.push(`the synthetic set is not on disk at ${root}`);
    return set;
  }
  const dirs = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const dir of dirs) {
    const at = path.join(root, dir);
    const files = readdirSync(at).filter((f) => SCRIPT_FILE.test(f));
    const truthFile = path.join(at, 'truth.json');
    const hasTruth = existsSync(truthFile);
    if (files.length === 0 && !hasTruth) {
      set.notScripts.push(dir);
      continue;
    }
    let truth: Truth | null = null;
    let malformed: string | null = null;
    if (hasTruth) {
      try {
        truth = readTruth(JSON.parse(readFileSync(truthFile, 'utf8')), dir);
        set.kinds.push(dir);
      } catch (error) {
        malformed = error instanceof Error ? error.message : String(error);
        set.errors.push(malformed);
      }
    }
    const rank = (e: string): number => {
      const i = EXT_ORDER.indexOf(e);
      return i < 0 ? EXT_ORDER.length : i;
    };
    const onDisk = files.map((f) => ({ f, ext: (SCRIPT_FILE.exec(f)?.[1] ?? '').toLowerCase() }));
    // A declared format missing on disk is a row too, which fails: the folder is not passed over.
    const missing = (truth?.formats ?? []).filter((ext) => !onDisk.some((d) => d.ext === ext)).map((ext) => {
      const problem = `${dir}: truth.json lists ${ext}, and script.${ext} is not on disk`;
      set.errors.push(problem);
      return { f: `script.${ext}`, ext, problem };
    });
    const sorted = [...onDisk.map((d) => ({ ...d, problem: malformed })), ...missing]
      .sort((a, b) => rank(a.ext) - rank(b.ext) || a.ext.localeCompare(b.ext));
    for (const { f, ext, problem } of sorted) {
      set.rows.push({
        id: dir, ext, file: path.join(at, f), declared: truth?.formats.includes(ext) ?? false, truth, problem,
      });
    }
  }
  return set;
}

/** MIME types a picker may list instead of an extension. */
const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/**
 * Does an `<input accept>` offer this extension? An empty accept offers
 * everything (HTML's rule); otherwise a `.ext`, its MIME type or a `type/*`
 * covering it.
 */
export function offeredBy(accept: string, ext: string): boolean {
  const tokens = accept.split(',').map((t) => t.trim().toLowerCase()).filter((t) => t !== '');
  if (tokens.length === 0) return true;
  const e = ext.toLowerCase();
  const mime = MIME[e] ?? null;
  return tokens.some((t) => t === `.${e}`
    || (mime !== null && (t === mime || (t.endsWith('/*') && mime.startsWith(t.slice(0, -1))))));
}

// ---------------------------------------------------------------------------
// The screen against the truth — REPORTED, never failed
// ---------------------------------------------------------------------------

/** One scene as the walk read it off the screen. */
export interface SeenScene {
  /** The parser's heading, which the panel shows; blank where the panel says NO_HEADING, so a blank one is counted. */
  slug: string;
  /** The panel's label as rendered (lib/scene-frame.ts frameLabel): a printed number, `#n` (our count), or `no number`. */
  label: string;
  /** True when the label is the production's printed number, not our count. */
  printed: boolean;
  /** The panel's cast, each `data-cue`, in panel order. */
  cues: string[];
  omitted: boolean;
}

/** What `want` has that `got` lacks, and the reverse, counting repeats (a soap prints one heading twenty times). */
export function multisetDiff(want: string[], got: string[]): { missing: string[]; extra: string[] } {
  const left = new Map<string, number>();
  for (const w of want) left.set(w, (left.get(w) ?? 0) + 1);
  const extra: string[] = [];
  for (const g of got) {
    const n = left.get(g) ?? 0;
    if (n > 0) left.set(g, n - 1);
    else extra.push(g);
  }
  const missing: string[] = [];
  for (const [w, n] of left) for (let i = 0; i < n; i += 1) missing.push(w);
  return { missing, extra };
}

const listed = (xs: string[], n = 6): string =>
  `${xs.slice(0, n).map((x) => (x === '' ? '(blank)' : x)).join(' | ')}${xs.length > n ? ` … +${xs.length - n}` : ''}`;

/**
 * The screen against the truth, as sentences for the gallery. Order-free on
 * purpose: headings, numbers and names as multisets. The checker's aligned
 * view (`check.mts <id> --diffs 20`) is the authority on WHICH scene went
 * wrong; this only says the screen and the truth differ, and by how much.
 *
 * An empty screen against a real truth reports every truth scene as missing,
 * which is what keeps this from being vacuous.
 */
export function compareToTruth(truth: Truth, seen: SeenScene[]): string[] {
  const findings: string[] = [];
  if (seen.length !== truth.scenes.length) {
    findings.push(`scene count: the truth has ${truth.scenes.length}, the screen ${seen.length}`);
  }
  const truthHeadings = truth.scenes.map((s) => s.heading).filter((h): h is string => h !== null);
  const headings = multisetDiff(truthHeadings.map(norm), seen.map((s) => norm(s.slug)));
  if (headings.missing.length > 0) findings.push(`headings in the truth, not on screen: ${listed(headings.missing)}`);
  // Extra is only meaningful when the truth names every heading; a segment truth with null headings would make every slug "extra".
  if (truthHeadings.length === truth.scenes.length && headings.extra.length > 0) {
    findings.push(`headings on screen, not in the truth: ${listed(headings.extra)}`);
  }
  const blank = seen.filter((s) => !s.omitted && s.slug.trim() === '').length;
  if (blank > 0) findings.push(`${blank} card${blank === 1 ? '' : 's'} with a blank heading`);
  const numbers = multisetDiff(
    truth.scenes.map((s) => s.number).filter((n): n is string => n !== null),
    seen.filter((s) => s.printed).map((s) => s.label),
  );
  if (numbers.missing.length > 0) findings.push(`printed numbers not shown: ${listed(numbers.missing)}`);
  if (numbers.extra.length > 0) findings.push(`numbers shown that the script does not print: ${listed(numbers.extra)}`);
  const roster = multisetDiff(
    [...new Set(truth.characters.map(norm))],
    [...new Set(seen.flatMap((s) => s.cues).map(norm))],
  );
  if (roster.missing.length > 0) findings.push(`speakers in the truth, not on screen: ${listed(roster.missing)}`);
  if (roster.extra.length > 0) findings.push(`names on screen, not in the truth: ${listed(roster.extra)}`);
  return findings;
}

/**
 * Cast on screen that the document does not name — for a document that is not
 * a screenplay, where a column label or a line of prose read as a cue puts a
 * person who does not exist on a costume breakdown. A trailing bracket the
 * parser kept (`NANI (V.O.)`) is tried both ways.
 */
export function inventedCast(truthNames: string[], cues: string[]): string[] {
  const known = new Set(truthNames.map(norm));
  const out: string[] = [];
  for (const cue of new Set(cues)) {
    const bare = cue.replace(/\s*\([^)]*\)\s*$/, '');
    if (!known.has(norm(cue)) && !known.has(norm(bare))) out.push(cue);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Row records and the gallery
// ---------------------------------------------------------------------------

export interface Shot {
  /** What the picture shows, e.g. `1440 · contact sheet`. */
  label: string;
  /** Relative to the walk's folder, so the gallery's links work wherever the folder is copied. */
  file: string;
}

/** What one row found, written after the row whatever its result, read back for the gallery. */
export interface RowRecord {
  id: string;
  ext: string;
  kind: string | null;
  screenplay: boolean | null;
  declared: boolean;
  /** Playwright's own status (`passed`, `failed`, `timedOut` …), or `not offered` when the picker refused the format. */
  status: string;
  /** The first line of the failure, when there was one. */
  error: string | null;
  truth: number | null;
  /** The API's parsed scene count for this upload (the POST's own answer). */
  parser: number | null;
  /** Scenes the walk reached on screen, by identity. */
  screen: number | null;
  /** The refusal code the panel showed, when the upload was refused. */
  refusal: string | null;
  /** The profile strip as read, e.g. `pdf · 10 scenes · 6 pages`. */
  readAs: string | null;
  /** Warning codes the strip showed. */
  warnings: string[];
  /** Recorded, never failed: differences from the truth (the checker owns that comparison), and wording worth a look. */
  findings: string[];
  /** What this row did not check, and why. Said, never silent. */
  reductions: string[];
  /**
   * A document that is not a screenplay, shown as a confident breakdown: no
   * warning on screen, or cast the document never names. The page shows the
   * parser faithfully there; what is wrong is the product's claim. Each entry
   * is ALSO one soft failure of the row.
   */
  notScreenplay: string[];
  /** The row's failures other than those, counted when it ends; 0 means the page itself held up. */
  otherFailures: number | null;
  shots: Shot[];
  /** Upload click to a settled page, this run, this machine. A measurement, never a threshold. */
  uploadMs: number | null;
}

export function newRecord(row: SyntheticRow): RowRecord {
  return {
    id: row.id,
    ext: row.ext,
    kind: row.truth?.kind ?? null,
    screenplay: row.truth?.screenplay ?? null,
    declared: row.declared,
    status: 'running',
    error: null,
    truth: row.truth?.scenes.length ?? null,
    parser: null,
    screen: null,
    refusal: null,
    readAs: null,
    warnings: [],
    findings: [],
    reductions: [],
    notScreenplay: [],
    otherFailures: null,
    shots: [],
    uploadMs: null,
  };
}

const safe = (s: string): string => s.replace(/[^A-Za-z0-9._-]+/g, '_');

/** `<script>/<format>-<what>.png`, relative to the walk's folder. */
export function shotFile(id: string, ext: string, what: string): string {
  return path.join(safe(id), `${safe(ext)}-${safe(what)}.png`);
}

export function writeRecord(record: RowRecord, out: string): string {
  const dir = path.join(out, 'rows');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safe(record.id)}--${safe(record.ext)}.json`);
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  return file;
}

/** A record with every field the gallery reads, of the right type; null for anything else. */
function asRowRecord(raw: unknown): RowRecord | null {
  if (!isRecord(raw)) return null;
  const strings = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'string');
  const orNull = (v: unknown, type: 'string' | 'number' | 'boolean'): boolean => v === null || typeof v === type;
  const ok = typeof raw['id'] === 'string' && typeof raw['ext'] === 'string' && typeof raw['status'] === 'string'
    && typeof raw['declared'] === 'boolean' && orNull(raw['kind'], 'string') && orNull(raw['screenplay'], 'boolean')
    && orNull(raw['error'], 'string') && orNull(raw['refusal'], 'string') && orNull(raw['readAs'], 'string')
    && orNull(raw['truth'], 'number') && orNull(raw['parser'], 'number') && orNull(raw['screen'], 'number')
    && orNull(raw['uploadMs'], 'number') && strings(raw['warnings']) && strings(raw['findings']) && strings(raw['reductions'])
    && strings(raw['notScreenplay']) && orNull(raw['otherFailures'], 'number')
    && Array.isArray(raw['shots'])
    && raw['shots'].every((x) => isRecord(x) && typeof x['label'] === 'string' && typeof x['file'] === 'string');
  return ok ? raw as unknown as RowRecord : null;
}

/**
 * Every record on disk. One that is not a whole record (cut short, or written
 * by another version of the walk) is NAMED in `unreadable`, never drawn as a
 * row and never thrown: a throw here would leave no gallery at all, and the
 * gallery says how many it left out.
 */
export function readRecords(out: string): { records: RowRecord[]; unreadable: string[] } {
  const dir = path.join(out, 'rows');
  const records: RowRecord[] = [];
  const unreadable: string[] = [];
  if (!existsSync(dir)) return { records, unreadable };
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
    } catch {
      raw = null;
    }
    const record = asRowRecord(raw);
    if (record === null) unreadable.push(`rows/${f}`);
    else records.push(record);
  }
  return { records, unreadable };
}

const esc = (s: string): string => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const count = (n: number | null): string => (n === null ? '—' : String(n));

/**
 * The row's verdict as a person reads it. Red is the page breaking or
 * disagreeing with the parser: a UI defect. Purple is a document that is not a
 * screenplay shown as one, in a row where nothing else failed: the page showed
 * the parser faithfully, and the parser read prose as a screenplay. Both
 * failed; they send a person to different places, so they are never one colour.
 */
export function verdict(r: RowRecord): { css: 'ok' | 'off' | 'bad' | 'np'; text: string } {
  if (r.status === 'passed') return { css: 'ok', text: 'passed' };
  if (r.status === 'not offered') return { css: 'off', text: 'not offered by the picker' };
  if (r.status === 'running') return { css: 'bad', text: 'no result recorded (the run stopped inside this row)' };
  if (r.status === 'failed' && r.notScreenplay.length > 0 && r.otherFailures === 0) {
    return { css: 'np', text: 'not a screenplay, shown as one' };
  }
  return { css: 'bad', text: r.status };
}

/** The set as this run enumerated it: what it could not walk, and why. */
export interface SetSummary {
  /** Malformed truths and declared formats missing on disk. Each that names a file is also a failed row. */
  errors: string[];
  /** Folders with no script and no truth: a generator's sources, a renderer. */
  notScripts: string[];
  /** Files on disk that no truth.json declares, as `<id> · script.<ext>`. Walked all the same. */
  undeclared: string[];
}

export function setSummary(set: SyntheticSet): SetSummary {
  return {
    errors: set.errors,
    notScripts: set.notScripts,
    undeclared: set.rows.filter((r) => !r.declared && r.problem === null).map(rowTitle),
  };
}

/**
 * What the gallery says beside the rows: the records on disk it could not
 * read, and the set as enumerated — so a malformed truth.json is on the page a
 * person opens, whatever `--grep` the run used, not only in a terminal.
 */
export interface GalleryNotes {
  unreadable?: string[];
  set?: SetSummary;
}

/**
 * The run in numbers: rows that failed, rows the picker did not offer, rows where the parser and the
 * truth differ, and row records that could not be read (each one a row this page cannot show).
 */
export function totals(records: RowRecord[], notes: GalleryNotes = {}): {
  rows: number; red: number; shownAsScreenplay: number; notOffered: number; differs: number; unreadable: number; setErrors: number;
} {
  return {
    rows: records.length,
    red: records.filter((r) => verdict(r).css === 'bad').length,
    shownAsScreenplay: records.filter((r) => verdict(r).css === 'np').length,
    notOffered: records.filter((r) => r.status === 'not offered').length,
    differs: records.filter((r) => r.truth !== null && r.parser !== null && r.truth !== r.parser).length,
    unreadable: notes.unreadable?.length ?? 0,
    setErrors: notes.set?.errors.length ?? 0,
  };
}

/** The gallery: every row grouped by script, its three counts, what it found, and every picture. */
export function galleryHtml(records: RowRecord[], generatedAt: string, notes: GalleryNotes = {}): string {
  const byId = new Map<string, RowRecord[]>();
  for (const r of records) {
    const list = byId.get(r.id);
    if (list === undefined) byId.set(r.id, [r]);
    else list.push(r);
  }
  const rank = (e: string): number => {
    const i = EXT_ORDER.indexOf(e);
    return i < 0 ? EXT_ORDER.length : i;
  };
  const { red, shownAsScreenplay: np, notOffered: off, differs, unreadable, setErrors } = totals(records, notes);
  const set = notes.set;
  const setBlock = set === undefined ? '' : [
    setErrors === 0 ? '' : `<p class="bad"><b>The synthetic set is malformed in ${setErrors} place${setErrors === 1 ? '' : 's'}</b> (check.mts refuses the same). `
      + `Each that names a script file is also a failed row below; a folder with no script file is only here: ${esc(set.errors.join(' · '))}</p>`,
    `<p class="kind">Not script folders, not walked: ${esc(set.notScripts.join(', ') || 'none')} · `
      + `on disk but not in their truth.json formats, walked all the same: ${esc(set.undeclared.join(', ') || 'none')}</p>`,
  ].filter((x) => x !== '').join('\n');
  const unread = unreadable === 0 ? '' : `<p class="bad"><b>${unreadable} row record${unreadable === 1 ? '' : 's'} could not be read, and ${unreadable === 1 ? 'is' : 'are'} not on this page:</b> ${esc((notes.unreadable ?? []).join(', '))}. Cut short, or written by another version of the walk; the run's own output has each row's result.</p>`;

  /*
   * AT A GLANCE, in the checker's two tables: a miss on a screenplay is the
   * parser or the page being wrong; a miss on a document the parser does not
   * claim to read is "a format we do not read". One line per row, linked to its section.
   */
  const glance = (title: string, pick: (r: RowRecord) => boolean): string => {
    const rows = records.filter(pick)
      .sort((a, b) => a.id.localeCompare(b.id) || rank(a.ext) - rank(b.ext) || a.ext.localeCompare(b.ext));
    if (rows.length === 0) return '';
    const lines = rows.map((r) => {
      const v = verdict(r);
      const first = (v.css === 'np' ? r.notScreenplay[0] : r.error) ?? r.findings[0] ?? r.reductions[0] ?? '';
      const truthVsParser = r.truth !== null && r.parser !== null && r.truth !== r.parser;
      const parserVsScreen = r.parser !== null && r.screen !== null && r.parser !== r.screen;
      return `<tr><td><a href="#${esc(r.id)}">${esc(r.id)}</a> · ${esc(r.ext)}</td><td class="${v.css}">${esc(v.text)}</td>`
        + `<td>${count(r.truth)}</td><td class="${truthVsParser ? 'rec' : ''}">${count(r.parser)}</td>`
        + `<td class="${parserVsScreen ? 'bad' : ''}">${count(r.screen)}</td><td>${esc(first.slice(0, 160))}</td></tr>`;
    }).join('\n');
    return `<h2>${esc(title)}</h2><table><thead><tr><th>script · format</th><th>result</th><th>truth</th><th>parser</th><th>screen</th><th>first note</th></tr></thead><tbody>${lines}</tbody></table>`;
  };
  const atAGlance = [
    glance('Screenplays', (r) => r.screenplay === true),
    glance('Not screenplays — formats the parser does not claim to read', (r) => r.screenplay === false),
    glance('No truth.json — the screen was checked, nothing was compared with a truth', (r) => r.screenplay === null),
  ].join('\n');

  const sections = [...byId.keys()].sort().map((id) => {
    const rows = (byId.get(id) ?? []).sort((a, b) => rank(a.ext) - rank(b.ext) || a.ext.localeCompare(b.ext));
    const head = rows[0];
    const kind = head?.kind ?? 'no truth.json — the truth comparison was not made';
    const sp = head?.screenplay === null || head?.screenplay === undefined
      ? '' : head.screenplay ? ' · screenplay' : ' · NOT a screenplay (a format the parser does not claim to read)';
    const body = rows.map((r) => {
      const v = verdict(r);
      const parserVsScreen = r.parser !== null && r.screen !== null && r.parser !== r.screen;
      const truthVsParser = r.truth !== null && r.parser !== null && r.truth !== r.parser;
      const notes = [
        // A purple row's failures ARE its claims, listed below with the names; its raw error would say them twice.
        ...(r.error === null || v.css === 'np' ? [] : [`<li class="bad">${esc(r.error)}</li>`]),
        ...r.notScreenplay.map((f) => `<li class="np">not a screenplay, shown as one: ${esc(f)}</li>`),
        ...r.findings.map((f) => `<li class="rec">${esc(f)}</li>`),
        ...r.reductions.map((f) => `<li class="off">not checked: ${esc(f)}</li>`),
      ].join('');
      const shots = r.shots.map((s) => (
        `<figure><a href="${esc(s.file)}"><img loading="lazy" src="${esc(s.file)}" alt="${esc(`${r.id} ${r.ext} ${s.label}`)}"></a>`
        + `<figcaption>${esc(s.label)}</figcaption></figure>`
      )).join('');
      return `<tr>
  <td><b>script.${esc(r.ext)}</b>${r.declared ? '' : '<br><small>not in truth.json formats</small>'}</td>
  <td class="${v.css}">${esc(v.text)}</td>
  <td>${count(r.truth)}</td>
  <td class="${truthVsParser ? 'rec' : ''}">${count(r.parser)}</td>
  <td class="${parserVsScreen ? 'bad' : ''}">${count(r.screen)}</td>
  <td>${esc(r.refusal ?? r.readAs ?? '—')}</td>
  <td>${r.warnings.length === 0 ? '—' : esc(r.warnings.join(', '))}</td>
  <td>${r.uploadMs === null ? '—' : `${(r.uploadMs / 1000).toFixed(1)} s`}</td>
</tr>
<tr><td colspan="8"><ul>${notes === '' ? '<li>nothing to report</li>' : notes}</ul><div class="shots">${shots}</div></td></tr>`;
    }).join('\n');
    return `<section id="${esc(id)}"><h2>${esc(id)}</h2><p class="kind">${esc(kind)}${esc(sp)}</p>
<table><thead><tr><th>format</th><th>result</th><th>truth</th><th>parser</th><th>screen</th><th>read as / refused</th><th>warnings shown</th><th>upload</th></tr></thead>
<tbody>${body}</tbody></table></section>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Synthetic scripts on screen</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1d1d1f;max-width:1400px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 2px}.kind{margin:0 0 8px;color:#555}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:5px 8px;text-align:left;vertical-align:top}
th{background:#f4f4f6;font-weight:600}td.ok{color:#11733b;font-weight:600}td.bad,li.bad{color:#b3261e;font-weight:600}
td.rec,li.rec{color:#8a5a00}td.off,li.off{color:#666}td.np,li.np{color:#6b2fa3;font-weight:600}ul{margin:4px 0;padding-left:18px}
.shots{display:flex;flex-wrap:wrap;gap:10px;margin:6px 0}figure{margin:0;width:220px}
figure img{width:220px;height:150px;object-fit:cover;object-position:top;border:1px solid #ccc}
figcaption{font-size:12px;color:#555}.legend{background:#f7f7f9;padding:10px 14px;border-radius:6px}
</style></head><body>
<h1>Synthetic scripts, uploaded through Scene Studio's picker</h1>
<p>${records.length} row${records.length === 1 ? '' : 's'} · <b>${red}</b> red (the page) · <b>${np}</b> purple (not a screenplay, shown as one) · ${off} not offered by the picker · ${differs} where the parser's count differs from the truth (recorded)${unreadable === 0 ? '' : ` · <b>${unreadable}</b> unreadable`}${setErrors === 0 ? '' : ` · <b>${setErrors}</b> set error${setErrors === 1 ? '' : 's'}`} · written ${esc(generatedAt)}</p>
${setBlock}
${unread}
<div class="legend"><b>How to read this.</b> <b>truth</b> is the scene count in truth.json, which we wrote.
<b>parser</b> is what the API parsed from this upload. <b>screen</b> is how many scenes the walk reached on the page, one at a time, by identity.
A red <b>result</b> means the page broke (content cut off, an error, a crash) or showed something other than what the parser produced — a UI defect, and the row failed. A red <b>screen</b> is the page reaching a different number of scenes from the parser's.
A purple <b>result</b> is a document that is not a screenplay, shown as a confident breakdown: no warning on screen, or cast the document never names. The row failed, and nothing else in it did: the page showed the parser faithfully, and what is wrong is the product's claim, which starts in the parser.
An amber <b>parser</b> means the parser and the truth differ — recorded, not failed; run
<code>pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/check.mts &lt;id&gt; --diffs 20</code> for which scene.
Amber notes are recorded, never failed: differences from the truth, and things worth a person's look (a warning shown in the parser's raw words). Grey notes say what a row did not check and why. Click a picture for full size.</div>
${records.length === 0 ? '<p class="bad"><b>No rows were recorded.</b> The walk ran nothing, so this page shows nothing — that is a failure of the run, not a clean result.</p>' : `${atAGlance}\n<h2>Every row, with its pictures</h2>\n${sections}`}
</body></html>
`;
}

/**
 * Rebuild the gallery from every record on disk, so a restarted worker still
 * leaves a complete page — and summary.json beside it, the same records for a
 * program to read, so nobody has to scrape the page.
 */
export function writeGallery(out: string, set?: SetSummary): { file: string; rows: number; unreadable: number } {
  const { records, unreadable } = readRecords(out);
  const notes: GalleryNotes = set === undefined ? { unreadable } : { unreadable, set };
  mkdirSync(out, { recursive: true });
  const generatedAt = new Date().toISOString();
  const file = path.join(out, 'index.html');
  writeFileSync(file, galleryHtml(records, generatedAt, notes));
  writeFileSync(path.join(out, 'summary.json'), `${JSON.stringify({ generatedAt, ...totals(records, notes), unreadableFiles: unreadable, set: set ?? null, records }, null, 2)}\n`);
  return { file, rows: records.length, unreadable: unreadable.length };
}
