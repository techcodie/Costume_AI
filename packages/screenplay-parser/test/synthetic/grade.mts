/**
 * SYNTHETIC-SCRIPT CHECKER — the parser against scripts whose truth we wrote.
 *
 * Every directory under test/synthetic/ holds one invented script in one or
 * more formats (script.fountain / script.fdx / script.pdf / script.txt) and a
 * hand-written truth.json saying what is on the page. This parses every format
 * the way Scene Studio does — bytes only, format SNIFFED, no hint from the file
 * name — and prints where the parser's answer differs from the truth.
 *
 * This file holds the checker's functions and runs nothing on import, so
 * check.test.ts and the generators can import it. The command is check.mts,
 * which calls `main` below unconditionally; its usage and exit codes are there.
 *
 * It REPORTS. It never fixes, never writes a truth file, and never writes
 * anywhere at all: a truth derived from parser output would assert only that
 * the parser agrees with itself.
 *
 * IDENTITY. Scenes are matched by ORDER within one script — that is the
 * identity here — using an order-preserving alignment, so one missing scene
 * reports as one missing scene rather than shifting every scene after it.
 * Heading text is a SCORE inside the alignment and never a lookup key:
 * headings legitimately repeat (a soap returns to one set twenty times), and a
 * match on heading text alone can land on the wrong scene and pass.
 */
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ParseError, type ParseErrorCode } from '../../src/errors.js';
import { explainLine } from '../../src/explain.js';
import { declaresSceneHeadings, parseScreenplay } from '../../src/parse.js';
import type { ParseResult, Scene } from '../../src/types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Truth shape — see README.md in this directory
// ---------------------------------------------------------------------------

const FILE_FORMATS = ['fountain', 'fdx', 'pdf', 'txt'] as const;
type FileFormat = (typeof FILE_FORMATS)[number];

/** What the parser calls each file format, for spotting a mis-sniff. */
const PARSER_FORMAT: Record<FileFormat, ParseResult['sourceFormat']> = {
  fountain: 'fountain',
  fdx: 'fdx',
  pdf: 'pdf',
  txt: 'text',
};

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
  formats: FileFormat[];
  notes: string;
  scenes: TruthScene[];
  characters: string[];
  /**
   * The ParseError code an upload of these bytes must be refused with (a scan
   * with no text layer, a PDF locked by a password). Refusing with exactly
   * this code is the right answer; parsing anyway, or refusing with another
   * code, is a difference. `scenes` still say what is printed on the page.
   */
  refusal: ParseErrorCode | null;
  /** Password for script.pdf. The PDF is parsed a second time with it and compared as usual. */
  password: string | null;
}

/** Every code src/errors.ts defines. A truth naming any other code is malformed. */
const PARSE_ERROR_CODES: readonly ParseErrorCode[] = [
  'UNSUPPORTED_FORMAT', 'SCANNED_PDF_NO_TEXT_LAYER', 'EMPTY_DOCUMENT', 'CORRUPT_FILE', 'TOO_MANY_PAGES',
  'PDF_PASSWORD_REQUIRED', 'PDF_PASSWORD_INCORRECT',
];

const isParseErrorCode = (v: unknown): v is ParseErrorCode =>
  typeof v === 'string' && (PARSE_ERROR_CODES as readonly string[]).includes(v);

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

/** Validate strictly. A truth file that is quietly half-read asserts half. */
export function readTruth(raw: unknown, dir: string): Truth {
  if (!isRecord(raw)) throw new TruthError(`${dir}/truth.json is not an object`);
  const id = raw['id'];
  if (typeof id !== 'string' || id !== dir) {
    throw new TruthError(`${dir}/truth.json: id must equal the directory name "${dir}"`);
  }
  const kind = raw['kind'];
  if (typeof kind !== 'string' || kind === '') throw new TruthError(`${dir}: kind must be a non-empty string`);
  const notes = raw['notes'];
  if (typeof notes !== 'string') throw new TruthError(`${dir}: notes must be a string`);
  const screenplay = raw['screenplay'] ?? true;
  if (typeof screenplay !== 'boolean') throw new TruthError(`${dir}: screenplay must be a boolean`);
  const formats = stringArray(raw['formats'], `${dir}: formats`);
  for (const f of formats) {
    if (!(FILE_FORMATS as readonly string[]).includes(f)) {
      throw new TruthError(`${dir}: unknown format "${f}" (allowed: ${FILE_FORMATS.join(', ')})`);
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

  // The roster must be exactly the union of the scenes' speakers. Two lists
  // that can disagree are two spellings of one fact, and the checker would
  // then be grading the parser against whichever one it happened to read.
  const union = new Set(scenes.flatMap((s) => s.speakers.map(norm)));
  const roster = new Set(characters.map(norm));
  const onlyRoster = [...roster].filter((c) => !union.has(c));
  const onlyScenes = [...union].filter((c) => !roster.has(c));
  if (onlyRoster.length > 0 || onlyScenes.length > 0) {
    throw new TruthError(
      `${dir}: characters must equal the union of scene speakers — ` +
        `only in characters: [${onlyRoster.join(', ')}], only in scenes: [${onlyScenes.join(', ')}]`,
    );
  }

  const refusalRaw = raw['refusal'] ?? null;
  if (refusalRaw !== null && !isParseErrorCode(refusalRaw)) {
    throw new TruthError(`${dir}: refusal must be one of ${PARSE_ERROR_CODES.join(', ')} (got ${JSON.stringify(refusalRaw)})`);
  }
  const passwordRaw = raw['password'] ?? null;
  if (passwordRaw !== null && (typeof passwordRaw !== 'string' || passwordRaw === '')) {
    throw new TruthError(`${dir}: password must be a non-empty string`);
  }
  if (passwordRaw !== null && !formats.includes('pdf')) {
    throw new TruthError(`${dir}: password is only meaningful for script.pdf, and pdf is not in formats`);
  }
  return {
    id, kind, screenplay, notes, formats: formats as FileFormat[], scenes, characters,
    refusal: refusalRaw, password: passwordRaw,
  };
}

// ---------------------------------------------------------------------------
// Comparison helpers
// ---------------------------------------------------------------------------

const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * Mechanical name form: canonical Unicode (NFC), uppercase, punctuation out,
 * whitespace collapsed. Written here rather than imported from the parser so a
 * defect in the parser's own normaliser cannot hide behind the checker using
 * it too.
 *
 * COMBINING MARKS ARE KEPT (\p{M}). They are part of the name, not
 * punctuation: in Devanagari the vowel sign is the only difference between
 * मीना and मोना, two different people, and an accent written as a separate
 * mark (E + U+0301) is the same letter as a precomposed É. Stripping marks
 * would make this checker blind to exactly the merge it exists to catch.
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

/** Canonically equivalent strings are the same printed text. */
const nfc = (s: string): string => s.normalize('NFC');

const tokens = (s: string): Set<string> => new Set(norm(s).split(' ').filter((t) => t !== ''));

function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
}

const cues = (s: Scene): string[] => s.characters.map((c) => c.cue);

/** Similarity of a truth scene and a parsed one. Used ONLY to align. */
function similarity(t: TruthScene, p: Scene): number {
  let score = 0;
  if (t.heading !== null) score += 3 * jaccard(tokens(t.heading), tokens(p.slug));
  if (t.number !== null && t.number === p.displayNumber) score += 1;
  if (t.omitted && p.omitted) score += 1;
  score += jaccard(new Set(t.speakers.map(norm)), new Set(cues(p).map(norm)));
  return score;
}

interface Pair {
  t: number | null;
  p: number | null;
}

/**
 * Order-preserving global alignment (Needleman-Wunsch), maximising summed
 * similarity. A gap costs 0.5, so two unrelated scenes in the same slot pair
 * up (and report their differences) rather than becoming a missing scene AND
 * an extra one; a gap is taken only when content says a scene is really absent.
 */
function align(truth: TruthScene[], parsed: Scene[]): Pair[] {
  const GAP = -0.5;
  const n = truth.length;
  const m = parsed.length;
  const score: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const at = (i: number, j: number): number => score[i]?.[j] ?? 0;
  const set = (i: number, j: number, v: number): void => {
    const row = score[i];
    if (row) row[j] = v;
  };
  for (let i = 1; i <= n; i += 1) set(i, 0, i * GAP);
  for (let j = 1; j <= m; j += 1) set(0, j, j * GAP);
  const sim = (i: number, j: number): number => {
    const t = truth[i - 1];
    const p = parsed[j - 1];
    return t && p ? similarity(t, p) : 0;
  };
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      set(i, j, Math.max(at(i - 1, j - 1) + sim(i, j), at(i - 1, j) + GAP, at(i, j - 1) + GAP));
    }
  }
  const pairs: Pair[] = [];
  let i = n;
  let j = m;
  const EPS = 1e-9;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(at(i, j) - (at(i - 1, j - 1) + sim(i, j))) < EPS) {
      pairs.push({ t: i - 1, p: j - 1 });
      i -= 1;
      j -= 1;
    } else if (i > 0 && Math.abs(at(i, j) - (at(i - 1, j) + GAP)) < EPS) {
      pairs.push({ t: i - 1, p: null });
      i -= 1;
    } else {
      pairs.push({ t: null, p: j - 1 });
      j -= 1;
    }
  }
  return pairs.reverse();
}

// ---------------------------------------------------------------------------
// Differences
// ---------------------------------------------------------------------------

export type DiffKind =
  | 'missing-scene' | 'extra-scene' | 'heading' | 'number' | 'omitted' | 'speakers' | 'roster'
  /** One parser roster entry holding two people the truth names separately. */
  | 'merged'
  /** One person the truth names, spread over two parser roster entries. */
  | 'split'
  /** The truth expects a refusal and the parser parsed, or refused with another code. */
  | 'refusal';

export interface Diff {
  kind: DiffKind;
  /** Parser line index (usable with the CLI's --why / --explain), when known. */
  line: number | null;
  page: number | null;
  text: string;
}

const PRINTABLE = 70;
const clip = (s: string, n = PRINTABLE): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

/** Why a line did not start a scene, in the parser's own words. */
function whyNot(r: ParseResult, index: number): string {
  // An fdx that declares no Scene Heading is read by the boundary rules like a
  // text file (declaresSceneHeadings), so the rules' own reasons apply to it.
  if (r.sourceFormat === 'fountain' || (r.sourceFormat === 'fdx' && declaresSceneHeadings(r.lines))) {
    // Declared formats run no boundary rules: the file names its own headings,
    // so a rule "firing" in explainLine here would be hypothetical.
    return `the ${r.sourceFormat} file declares this line as ${r.lines[index]?.type ?? '?'}; declared elements are trusted, no boundary rule runs`;
  }
  const why = explainLine(r, index);
  if (why === null) return 'no such line';
  if (why.decision !== null) return `rule ${why.decision.ruleId} fires here`;
  if (why.nonSplitter !== null) return `non-splitter "${why.nonSplitter.token}" matched first`;
  if (!why.offeredToRules) return clip(why.gate ?? 'never offered to the rules', 110);
  const declines = why.verdicts.filter((v) => v.eligible && !v.fired).map((v) => `${v.ruleId}: ${v.detail}`);
  return clip(declines.length === 0 ? `no rule eligible under style "${why.style}"` : declines.join(' | '), 160);
}

/** The first line at or after `from` carrying the heading text. */
function locate(r: ParseResult, heading: string, from: number): number | null {
  const want = norm(heading);
  if (want === '') return null;
  for (let i = Math.max(0, from); i < r.lines.length; i += 1) {
    const line = r.lines[i];
    if (line && norm(line.text).includes(want)) return i;
  }
  return null;
}

export type Counts = Record<DiffKind | 'matched', number>;

const zeroCounts = (): Counts => ({
  matched: 0, 'missing-scene': 0, 'extra-scene': 0, heading: 0, number: 0, omitted: 0, speakers: 0, roster: 0,
  merged: 0, split: 0, refusal: 0,
});

export function compare(truth: Truth, r: ParseResult): { diffs: Diff[]; counts: Counts } {
  const diffs: Diff[] = [];
  const counts = zeroCounts();
  const pairs = align(truth.scenes, r.scenes);
  let lastLine = 0;

  for (const { t, p } of pairs) {
    const ts = t === null ? undefined : truth.scenes[t];
    const ps = p === null ? undefined : r.scenes[p];
    if (ts && ps) {
      lastLine = ps.lineStart;
      const page = ps.pageStart;
      const label = `truth #${(t ?? 0) + 1} / parsed #${(p ?? 0) + 1}`;
      let clean = true;
      if (ts.heading !== null && collapse(ts.heading) !== collapse(ps.slug)) {
        clean = false;
        counts.heading += 1;
        diffs.push({ kind: 'heading', line: ps.lineStart, page, text: `${label}: want "${clip(ts.heading, 60)}" got "${clip(ps.slug, 60)}"` });
      }
      if (ts.number !== ps.displayNumber) {
        clean = false;
        counts.number += 1;
        diffs.push({ kind: 'number', line: ps.lineStart, page, text: `${label}: want ${ts.number ?? 'none'} got ${ps.displayNumber ?? 'none'}` });
      }
      if (ts.omitted !== ps.omitted) {
        clean = false;
        counts.omitted += 1;
        diffs.push({ kind: 'omitted', line: ps.lineStart, page, text: `${label}: want omitted=${String(ts.omitted)} got ${String(ps.omitted)}` });
      }
      // Compared as printed, under canonical equivalence only: É typed as one
      // code point and as E + combining acute is the same printed name.
      const got = cues(ps).map(nfc);
      const want = ts.speakers.map(nfc);
      const missing = want.filter((s) => !got.includes(s));
      const extra = got.filter((s) => !want.includes(s));
      const orderOnly = missing.length === 0 && extra.length === 0 && got.join('|') !== want.join('|');
      // A cue in the truth always has lines under it — that is what makes it a
      // cue. One read with speaking=false means the parser lost those lines
      // (they are stored, and the product reads the flag).
      const silent = ps.characters.filter((c) => !c.speaking && want.includes(nfc(c.cue))).map((c) => c.cue);
      const lost = furnitureCues(r.lines, ps.lineStart, ps.lineEnd, want);
      if (missing.length > 0 || extra.length > 0 || orderOnly || silent.length > 0 || lost.length > 0) {
        clean = false;
        counts.speakers += 1;
        const parts = [
          missing.length > 0 ? `missing [${missing.join(', ')}]` : '',
          extra.length > 0 ? `extra [${extra.join(', ')}]` : '',
          orderOnly ? `order: want ${ts.speakers.join(', ')} got ${got.join(', ')}` : '',
          silent.length > 0 ? `cued but no lines read (speaking=false) [${silent.join(', ')}]` : '',
          lost.length > 0 ? `cue removed as page furniture [${lost.join(', ')}]` : '',
        ].filter((x) => x !== '');
        diffs.push({ kind: 'speakers', line: ps.lineStart, page, text: `${label} "${clip(ps.slug, 40)}": ${parts.join('; ')}` });
      }
      if (clean) counts.matched += 1;
    } else if (ts) {
      counts['missing-scene'] += 1;
      const where = ts.heading === null ? null : locate(r, ts.heading, lastLine);
      const line = where === null ? undefined : r.lines[where];
      diffs.push({
        kind: 'missing-scene',
        line: where,
        page: line?.page ?? null,
        text:
          `truth #${(t ?? 0) + 1} ${ts.number === null ? '' : `[${ts.number}] `}"${clip(ts.heading ?? '(segment, no printed heading)', 60)}" not a scene` +
          (where === null
            ? ts.heading === null ? '' : ' — heading text not found among the parsed lines'
            : ` — line ${where} is ${line?.type ?? '?'}; ${whyNot(r, where)}`),
      });
    } else if (ps) {
      counts['extra-scene'] += 1;
      diffs.push({
        kind: 'extra-scene',
        line: ps.lineStart,
        page: ps.pageStart,
        text: `parsed #${(p ?? 0) + 1} "${clip(ps.slug, 60)}" is not a scene in the truth (rule ${ps.boundaryRuleId})`,
      });
    }
  }

  const roster = compareRoster(truth.characters, r.characters);
  if (roster.missing.length > 0) {
    counts.roster += roster.missing.length;
    diffs.push({ kind: 'roster', line: null, page: null, text: `roster missing [${roster.missing.join(', ')}]` });
  }
  if (roster.extra.length > 0) {
    counts.roster += roster.extra.length;
    diffs.push({ kind: 'roster', line: null, page: null, text: `roster extra [${roster.extra.join(', ')}]` });
  }
  for (const m of roster.merged) {
    counts.merged += 1;
    diffs.push({
      kind: 'merged', line: null, page: null,
      text: `roster entry "${m.entry}" holds ${m.names.length} people the truth names separately: [${m.names.join(', ')}]`,
    });
  }
  for (const s of roster.split) {
    counts.split += 1;
    diffs.push({
      kind: 'split', line: null, page: null,
      text: `one person [${s.name}] is ${s.entries.length} roster entries: ${s.entries.map((e) => `"${e}"`).join(', ')}`,
    });
  }
  return { diffs, counts };
}

/** The part of a parsed line the lost-cue check reads. */
export interface LineLike {
  index: number;
  type: string;
  text: string;
}

/**
 * Cues of a scene's truth speakers that the parser classified as page
 * furniture, as `NAME @line`. The speaker SETS compared above agree whenever
 * the same person speaks again in the scene, so this is the only place such a
 * loss shows — and the speech under the lost cue is then read as the previous
 * speaker's. A (CONT'D) cue is not reported: its speech continues the same
 * speaker's, so losing the cue line loses no one. Lines are matched on their
 * own `index` within the scene's inclusive range, not on array position.
 */
export function furnitureCues(lines: readonly LineLike[], from: number, to: number, speakers: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line.index < from || line.index > to || line.type !== 'page_furniture') continue;
    const extensions = [...line.text.matchAll(/\(([^)]*)\)/g)].map((m) => m[1] ?? '');
    if (extensions.some((e) => /CONT/i.test(e))) continue;
    const name = nfc(line.text.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(/:$/, '').trim());
    if (name !== '' && speakers.includes(name)) out.push(`${name} @${line.index}`);
  }
  return out;
}

/** The part of a parser roster entry the checker reads. */
export interface RosterEntryLike {
  normalized: string;
  cues: string[];
}

/**
 * Compare a truth roster with the parser's, keyed by THIS checker's `norm` of
 * every printed cue an entry holds — never by the parser's own `normalized`
 * field, which would make the comparison agree with the parser's normaliser
 * by construction.
 *
 * Four outcomes, and a correct roster has none of them:
 *  - missing: a truth name no entry printed
 *  - extra:   an entry none of whose cues is a truth name
 *  - merged:  one entry whose cues are two or more different truth names
 *  - split:   one truth name printed by two or more entries
 */
export function compareRoster(
  truthNames: string[],
  entries: RosterEntryLike[],
): { missing: string[]; extra: string[]; merged: { entry: string; names: string[] }[]; split: { name: string; entries: string[] }[] } {
  const want = new Map(truthNames.map((c) => [norm(c), c]));
  const keysOf = (e: RosterEntryLike): Set<string> =>
    new Set((e.cues.length > 0 ? e.cues : [e.normalized]).map(norm));
  const entryLabel = (e: RosterEntryLike): string => e.cues[0] ?? e.normalized;
  const holders = new Map<string, string[]>();
  const extra: string[] = [];
  const merged: { entry: string; names: string[] }[] = [];
  for (const e of entries) {
    const hit = [...keysOf(e)].filter((k) => want.has(k));
    if (hit.length === 0) extra.push(entryLabel(e));
    if (hit.length > 1) merged.push({ entry: e.normalized, names: hit.map((k) => want.get(k) ?? k) });
    for (const k of hit) holders.set(k, [...(holders.get(k) ?? []), e.normalized]);
  }
  const missing = [...want.keys()].filter((k) => !holders.has(k)).map((k) => want.get(k) ?? k);
  const split = [...holders]
    .filter(([, es]) => es.length > 1)
    .map(([k, es]) => ({ name: want.get(k) ?? k, entries: es }));
  return { missing, extra, merged, split };
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export interface Row {
  id: string;
  screenplay: boolean;
  file: string;
  readAs: string;
  misSniffed: boolean;
  style: string;
  pages: number;
  truthScenes: number;
  parsedScenes: number;
  counts: Counts | null;
  warnings: string[];
  threw: string | null;
  diffs: Diff[];
  /** The ParseError code the truth expects for this file, or null when it expects a parse. */
  expectRefusal: ParseErrorCode | null;
  /** The parser's own stats.parseMs; null when it threw. */
  parseMs: number | null;
}

interface Args {
  ids: string[];
  diffs: number;
  json: boolean;
  strict: boolean;
  time: boolean;
}

function parseArgs(argv: string[]): Args {
  const out: Args = { ids: [], diffs: 5, json: false, strict: false, time: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a === '--json') out.json = true;
    else if (a === '--strict') out.strict = true;
    else if (a === '--time') out.time = true;
    else if (a === '--diffs') {
      const n = Number(argv[i + 1]);
      if (!Number.isInteger(n) || n < 0) throw new Error(`--diffs needs a non-negative integer, got ${argv[i + 1] ?? '(nothing)'}`);
      out.diffs = n;
      i += 1;
    } else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else out.ids.push(a);
  }
  return out;
}

async function exists(p: string): Promise<boolean> {
  return access(p).then(() => true, () => false);
}

type RowBase = Pick<Row, 'id' | 'screenplay' | 'file' | 'truthScenes' | 'expectRefusal'>;

/**
 * One parse, graded. Pure apart from the parse itself, so the grading of a
 * refusal can be tested without a file on disk.
 */
export async function gradeParse(
  truth: Truth,
  base: RowBase,
  format: FileFormat,
  parse: () => Promise<ParseResult>,
): Promise<Row> {
  let r: ParseResult;
  try {
    r = await parse();
  } catch (error) {
    const code = error instanceof ParseError ? error.code : null;
    const message =
      error instanceof ParseError ? `${error.code}: ${error.message}` : error instanceof Error ? error.message : String(error);
    const refused: Row = {
      ...base, readAs: '-', misSniffed: false, style: '-', pages: 0, parsedScenes: 0, counts: null,
      warnings: [], threw: clip(message, 140), diffs: [], parseMs: null,
    };
    if (base.expectRefusal === null) return refused;
    if (code === base.expectRefusal) return refused;
    return {
      ...refused,
      diffs: [{
        kind: 'refusal', line: null, page: null,
        text: `refused with ${code ?? 'a non-ParseError'} where the truth expects ${base.expectRefusal}`,
      }],
    };
  }
  const codes = new Map<string, number>();
  for (const w of r.warnings) codes.set(w.code, (codes.get(w.code) ?? 0) + 1);
  const parsed: Omit<Row, 'counts' | 'diffs'> = {
    ...base,
    readAs: r.sourceFormat,
    misSniffed: r.sourceFormat !== PARSER_FORMAT[format],
    style: `${r.profile.style} ${r.profile.confidence.toFixed(2)}`,
    pages: r.pageCount,
    parsedScenes: r.scenes.length,
    warnings: [...codes].map(([c, n]) => (n > 1 ? `${c}×${n}` : c)),
    threw: null,
    parseMs: r.stats.parseMs,
  };
  if (base.expectRefusal !== null) {
    // Parsing a file that should have been refused is ONE finding. Grading the
    // scenes as well would bury it under every scene the parse did not find.
    const counts = zeroCounts();
    counts.refusal = 1;
    return {
      ...parsed,
      counts,
      diffs: [{
        kind: 'refusal', line: null, page: null,
        text: `parsed ${r.scenes.length} scene(s) where the truth expects a refusal with ${base.expectRefusal}`,
      }],
    };
  }
  const { diffs, counts } = compare(truth, r);
  return { ...parsed, counts, diffs };
}

/** A row differs when it carries a finding, or threw where nothing was expected. */
export const rowDiffers = (r: Row): boolean =>
  r.diffs.length > 0 || (r.threw !== null && r.expectRefusal === null);

async function checkOne(dir: string): Promise<Row[]> {
  const truthPath = path.join(HERE, dir, 'truth.json');
  if (!(await exists(truthPath))) throw new TruthError(`${dir}: no truth.json`);
  const truth = readTruth(JSON.parse(await readFile(truthPath, 'utf8')) as unknown, dir);
  const rows: Row[] = [];
  for (const format of truth.formats) {
    const file = path.join(HERE, dir, `script.${format}`);
    if (!(await exists(file))) {
      throw new TruthError(`${dir}: truth lists format "${format}" but script.${format} is not on disk`);
    }
    const bytes = new Uint8Array(await readFile(file));
    const base: RowBase = {
      id: truth.id,
      screenplay: truth.screenplay,
      file: `script.${format}`,
      truthScenes: truth.scenes.length,
      expectRefusal: truth.refusal,
    };
    // Exactly what the upload path does: bytes, no format hint. A fresh copy
    // per parse, because the PDF reader may take ownership of the buffer.
    rows.push(await gradeParse(truth, base, format, () => parseScreenplay(bytes.slice(), { diagnostics: true })));
    if (format === 'pdf' && truth.password !== null) {
      const password = truth.password;
      rows.push(await gradeParse(
        truth,
        { ...base, file: 'script.pdf +password', expectRefusal: null },
        format,
        () => parseScreenplay(bytes.slice(), { diagnostics: true, password }),
      ));
    }
  }
  return rows;
}

function table(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows) row.forEach((c, i) => { widths[i] = Math.max(widths[i] ?? 0, c.length); });
  return rows.map((row) => row.map((c, i) => (i === row.length - 1 ? c : c.padEnd(widths[i] ?? 0))).join('  ').trimEnd()).join('\n');
}

function render(rows: Row[], perRow: number, time: boolean): string {
  const head = ['SCRIPT', 'FILE', 'READ AS', 'STYLE', 'PG', ...(time ? ['MS'] : []), 'SCENES t/p', 'OK', 'MISS', 'EXTRA', 'HEAD', 'NUM', 'SPKR', 'ROSTER', 'RESULT'];
  const line = (r: Row): string[] => {
    const c = r.counts;
    const want = r.expectRefusal === null ? String(r.truthScenes) : 'refuse';
    return [
      r.id,
      r.file,
      r.readAs + (r.misSniffed ? ' (!)' : ''),
      r.style,
      String(r.pages),
      ...(time ? [r.parseMs === null ? '-' : String(Math.round(r.parseMs))] : []),
      `${want}/${r.threw === null ? r.parsedScenes : '-'}`,
      c === null ? '-' : String(c.matched),
      c === null ? '-' : String(c['missing-scene']),
      c === null ? '-' : String(c['extra-scene']),
      c === null ? '-' : String(c.heading),
      c === null ? '-' : String(c.number + c.omitted),
      c === null ? '-' : String(c.speakers),
      c === null ? '-' : String(c.roster + c.merged + c.split),
      r.threw !== null && r.expectRefusal === null ? 'THREW' : rowDiffers(r) ? 'DIFF' : 'exact',
    ];
  };
  const out: string[] = [];
  const groups: [string, Row[]][] = [
    ['SCREENPLAYS — formats the parser claims to read', rows.filter((r) => r.screenplay)],
    ['NOT SCREENPLAYS — formats the parser does not claim to read; a costume designer still expects segments with who is in them', rows.filter((r) => !r.screenplay)],
  ];
  for (const [title, group] of groups) {
    if (group.length === 0) continue;
    out.push(`── ${title}`, table([head, ...group.map(line)]), '');
  }
  out.push('  OK = scenes whose heading, number, omitted flag and speakers all match.  NUM counts number + omitted differences.');
  out.push('  READ AS (!) = the file was sniffed as a different format from its extension, exactly as an upload would be.');
  if (rows.some((r) => r.expectRefusal !== null)) {
    out.push('  SCENES refuse/- = the truth expects the upload to be REFUSED with a named error, and it was; refuse/N = it parsed N scenes instead.');
  }
  if (rows.some((r) => r.counts !== null && r.counts.merged + r.counts.split > 0)) {
    out.push('  ROSTER also counts merged entries (two people read as one) and split ones (one person read as two).');
  }
  if (time) out.push('  MS = the parser\'s own stats.parseMs for this file, on this machine, this run. A measurement, not a limit.');
  out.push('');
  for (const r of rows) {
    if (r.threw !== null && r.expectRefusal !== null && r.diffs.length === 0) {
      out.push(`${r.id} / ${r.file}: refused as the truth expects — ${r.threw}`);
      continue;
    }
    if (r.threw !== null && r.diffs.length === 0) {
      out.push(`${r.id} / ${r.file}: THREW ${r.threw}`);
      continue;
    }
    const shown = r.diffs.slice(0, perRow);
    out.push(r.threw !== null
      ? `${r.id} / ${r.file}: THREW ${r.threw}`
      : `${r.id} / ${r.file}  warnings: ${r.warnings.join(', ') || '(none)'}`);
    if (r.diffs.length === 0) {
      out.push('    no differences');
      continue;
    }
    for (const d of shown) {
      const where = d.line === null ? '' : ` line ${d.line}${d.page === null ? '' : ` p${d.page}`}`;
      out.push(`    ${d.kind}${where}: ${d.text}`);
    }
    if (r.diffs.length > shown.length) out.push(`    … ${r.diffs.length - shown.length} more (--diffs N)`);
  }
  return out.join('\n');
}

/** The whole command, as check.mts runs it. Resolves to the exit code. */
export async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const dirs = (await readdir(HERE, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  // A script directory is one holding truth.json. Anything else (a generator's
  // own folder) is NAMED below rather than passed over in silence, so a script
  // whose truth.json went missing shows up as a directory that was not checked.
  const all: string[] = [];
  const notScripts: string[] = [];
  for (const d of dirs) (await exists(path.join(HERE, d, 'truth.json')) ? all : notScripts).push(d);
  const ids = args.ids.length > 0 ? args.ids : all;
  for (const id of ids) if (!all.includes(id)) throw new TruthError(`no script directory with a truth.json named "${id}" under ${HERE}`);
  const rows: Row[] = [];
  for (const id of ids) rows.push(...(await checkOne(id)));
  if (args.json) process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
  else {
    process.stdout.write(`${render(rows, args.diffs, args.time)}\n`);
    process.stdout.write(
      `\n${ids.length} script(s), ${rows.length} file(s) checked.` +
        (args.ids.length === 0 && notScripts.length > 0
          ? ` Not checked, no truth.json: ${notScripts.join(', ')}\n`
          : '\n'),
    );
  }
  const differs = rows.some(rowDiffers);
  return args.strict && differs ? 1 : 0;
}
