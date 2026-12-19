#!/usr/bin/env node
/**
 * screenplay-parser — the diagnostic CLI.
 *
 * This is the tool we live in when a real script comes back wrong, so it is
 * built for someone at 1am who did not write the parser. Two rules follow from
 * that and shape everything below:
 *
 *   1. PRINT THE REASON, NEVER MAKE IT INFERABLE. Every decline comes from the
 *      guard that made it. "declined" on its own is worthless.
 *   2. SHOW THE NEIGHBOURHOOD. Boundary decisions are contextual — blankBefore,
 *      the column the line before sits in, whether anything follows — and the
 *      answer is usually two lines above the one you asked about.
 */

import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { parseScreenplay } from './parse.js';
import { ParseError } from './errors.js';
import { RULES } from './rules/registry.js';
import { explainLine, marginBucket, neighbourhood, sceneAtLine } from './explain.js';
import { buildRedactor, noRedaction, type Redactor } from './redact.js';
import type { ClassifiedLine, ElementType, HeaderStyle, ParseResult, Scene } from './types.js';

const STYLES: HeaderStyle[] = ['intext', 'numbered', 'scene_keyword', 'custom', 'none'];

interface Options {
  files: string[];
  stats: boolean;
  scenes: boolean;
  json: boolean;
  profile: boolean;
  classify: boolean;
  dumpLines: boolean;
  warningsOnly: boolean;
  explain: number | null;
  why: number | null;
  report: number | null;
  forceStyle: HeaderStyle | null;
  password: string | null;
  redact: boolean;
  batch: string | null;
  help: boolean;
}

const USAGE = `screenplay-parser <file...> [options]

  Deterministic screenplay breakdown. Reads .fdx, .fountain, .pdf and .txt.

OUTPUT
  --stats              format, style, confidence, counts, warnings, parse time
  --scenes             one line per scene: number, slug, pages, eighths, cast
  --profile            the header-style decision: candidate counts, gates run,
                       gates that rejected, margin profile
  --json               the whole ParseResult

DIAGNOSTICS
  --explain <n>        everything behind scene n: the rule that fired, the raw
                       heading line, its geometry, and the classification
                       reason for every line in the scene
  --why <line>         why line <line> did NOT become a boundary. Every rule in
                       priority order with its decline reason, the gate that
                       may have stopped it reaching them, and non-splitters
  --report <n>         the --explain / --why view wrapped as a self-contained
                       block for pasting into a bug report: parser version,
                       source hash, profile and warnings included, so the
                       reader needs no access to the file. Pair it with --why
                       to report a line; alone it reports a scene
  --classify           every line with its type, confidence and signals
  --dump-lines         every line with its raw geometry
  --redact             destroy content, keep structure. Every token a rule
                       inspects and all geometry survive; everything else
                       becomes X/x of the same length and character cues
                       become CHARACTER_1..n. Use it on anything under NDA.
                       Holds for every output, --json included, and for the
                       file's name, which is printed as (redacted)
  --batch <dir>        parse every script in a directory, one row each

BEHAVIOUR
  --force-style <s>    override the header style: ${STYLES.join(' | ')}
  --password <p>       password for an encrypted PDF
  --warnings-only      print warnings only; exit 2 if there were any

  Default with no output flag is --stats.

EXIT CODES
  0  parsed
  1  parse error, or a file could not be read
  2  --warnings-only, and the document produced warnings`;

export function parseArgs(argv: string[]): Options {
  const o: Options = {
    files: [], stats: false, scenes: false, json: false, profile: false,
    classify: false, dumpLines: false, warningsOnly: false, explain: null,
    why: null, report: null, forceStyle: null, password: null, redact: false,
    batch: null, help: false,
  };
  const number = (flag: string, raw: string | undefined): number => {
    const n = Number(raw);
    if (raw === undefined || !Number.isInteger(n) || n < 0) {
      throw new Error(`${flag} needs a non-negative integer, got ${raw ?? '(nothing)'}`);
    }
    return n;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) continue;
    switch (arg) {
      case '-h': case '--help': o.help = true; break;
      case '--stats': o.stats = true; break;
      case '--scenes': o.scenes = true; break;
      case '--json': o.json = true; break;
      case '--profile': o.profile = true; break;
      case '--classify': o.classify = true; break;
      case '--dump-lines': o.dumpLines = true; break;
      case '--warnings-only': o.warningsOnly = true; break;
      case '--redact': o.redact = true; break;
      case '--batch': o.batch = argv[++i] ?? null; break;
      case '--explain': o.explain = number(arg, argv[++i]); break;
      case '--why': o.why = number(arg, argv[++i]); break;
      case '--report': o.report = number(arg, argv[++i]); break;
      case '--password': o.password = argv[++i] ?? null; break;
      case '--force-style': {
        const value = argv[++i];
        if (!STYLES.includes(value as HeaderStyle)) {
          throw new Error(`--force-style must be one of ${STYLES.join(', ')}, got ${value ?? '(nothing)'}`);
        }
        o.forceStyle = value as HeaderStyle;
        break;
      }
      default:
        if (arg.startsWith('-')) throw new Error(`unknown option ${arg}`);
        o.files.push(arg);
    }
  }
  const anyOutput =
    o.scenes || o.json || o.profile || o.classify || o.dumpLines || o.warningsOnly ||
    o.explain !== null || o.why !== null || o.report !== null || o.batch !== null;
  if (!anyOutput) o.stats = true;
  return o;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

const rule = (label = ''): string =>
  label === '' ? '─'.repeat(78) : `── ${label} ${'─'.repeat(Math.max(0, 74 - label.length))}`;

function table(rows: string[][], gap = 2): string {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, cell.length);
    });
  }
  return rows
    .map((row) => row.map((c, i) => (i === row.length - 1 ? c : c.padEnd(widths[i] ?? 0))).join(' '.repeat(gap)).trimEnd())
    .join('\n');
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

const pageRange = (s: Scene): string =>
  s.pageStart === s.pageEnd ? `${s.pageStart}` : `${s.pageStart}-${s.pageEnd}`;

/** `3 2/8` — the way a strip board prints it. */
function eighths(s: Scene): string {
  const whole = Math.floor(s.eighths / 8);
  const part = s.eighths % 8;
  const text = whole === 0 ? `${part}/8` : part === 0 ? `${whole}` : `${whole} ${part}/8`;
  return s.eighthsSource === 'measured' ? text : `${text}~`;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/**
 * The name a file is printed under. Under --redact it is not printed at all:
 * a script's file name is usually its title, which is as much the script as
 * any line in it.
 */
function fileLabel(file: string, redacted: boolean): string {
  return redacted ? `(redacted) ${path.extname(file)}` : path.basename(file);
}

/**
 * An error that is not the parser's, as the CLI prints it. A file system
 * error's message names the path it failed on, and a path ends in the file's
 * name, so under --redact only its code is printed (ENOENT, EACCES). A
 * ParseError's message is the parser's own and carries counts, not content.
 */
function errorText(error: unknown, redacted: boolean): string {
  if (error instanceof ParseError) return `${error.code}: ${error.message}`;
  if (!redacted) return error instanceof Error ? error.message : String(error);
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'error';
  return `${code} (the message is withheld under --redact: it names the path)`;
}

function renderStats(r: ParseResult, file: string, red: Redactor, redacted: boolean): string {
  const counts = r.stats.classifiedCounts as Record<string, number>;
  const byType = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${t} ${n}`)
    .join(', ');
  const out = [
    rule(fileLabel(file, redacted)),
    table([
      ['format', r.sourceFormat],
      ['header style', `${r.profile.style}  (confidence ${r.profile.confidence.toFixed(2)})`],
      ['scenes', String(r.scenes.length)],
      ['pages', `${r.pageCount}${r.truncated ? ' (TRUNCATED)' : ''}`],
      ['characters', String(r.characters.length)],
      // A count, so it survives --redact: a silent scene, or a cast lost.
      ['scenes with no speaker', String(r.scenes.filter((s) => !s.characters.some((c) => c.speaking)).length)],
      ['lines', `${r.stats.lineCount}  (${byType})`],
      ['scene numbers', r.profile.hasSceneNumbers ? 'yes' : 'no'],
      ['shooting script', r.profile.isShootingScript ? 'yes' : 'no'],
      ['scripts', r.profile.detectedLanguageHints.join(', ') || '(none detected)'],
      ['parse time', `${r.stats.parseMs.toFixed(1)} ms`],
    ]),
  ];
  if (r.warnings.length > 0) {
    out.push('', `warnings (${r.warnings.length}):`, renderWarnings(r, red));
  }
  return out.join('\n');
}

/**
 * A warning quotes what it is about — `Scene "<heading>" is marked LATER ...` —
 * and quotes are where generated text carries content (see Redactor.quoted),
 * so the message goes through the redactor like every other view's text.
 */
function renderWarnings(r: ParseResult, red: Redactor): string {
  if (r.warnings.length === 0) return '  (none)';
  return r.warnings
    .map((w) => {
      const where = w.lineIndex === undefined ? '' : ` [line ${w.lineIndex}]`;
      return `  ${w.severity.toUpperCase().padEnd(5)} ${w.code}${where}\n        ${red.quoted(w.message)}`;
    })
    .join('\n');
}

/**
 * Keys whose string values the PARSER writes from its own closed vocabulary —
 * an element type, a format, a warning code, a rule id — and never from the
 * document. Under --redact --json these are the ONLY strings kept as they are.
 */
const JSON_VOCABULARY_KEYS = new Set([
  'type', 'declaredType', 'sourceFormat', 'severity', 'code', 'style', 'by', 'run',
  'column', 'dualGroupId', 'eighthsSource', 'parserVersion', 'sourceHash',
  'detectedLanguageHints', 'ruleId', 'declaredRuleId', 'kind',
]);

/**
 * `label` is two fields with one name. A margin bucket's label is one of these
 * and is kept; a revision's label is its header text as printed (in a Final
 * Draft file, the Name the writer gave the revision set) and is content. So
 * the VALUE decides, against the closed set, not the key.
 */
const MARGIN_LABELS: ReadonlySet<string> = new Set<ElementType | 'mixed' | 'heading'>([
  'slugline', 'action', 'character', 'super', 'dialogue', 'parenthetical', 'transition',
  'shot', 'page_furniture', 'title_page', 'unknown', 'mixed', 'heading',
]);

/**
 * Keys whose values are text the parser GENERATES about the document. They
 * carry document content only inside double quotes — the convention
 * Redactor.quoted relies on for every other view — so only the quoted spans
 * are redacted and the explanation around them survives.
 */
const JSON_GENERATED_KEYS = new Set(['reason', 'message']);

/** A key the schema could have written: `normalizedText`, `scene_heading`. */
const RE_SCHEMA_KEY = /^[a-z][A-Za-z0-9_]*$/;

/**
 * --json under --redact. DENY BY DEFAULT: every string anywhere in the result
 * is content and goes through the redactor, unless its key is one of the two
 * short lists above. So a field added to ParseResult later is redacted
 * without anybody remembering to list it; forgetting costs a readable value,
 * never a leak. Numbers and booleans are geometry and structure and are kept,
 * as every other redacted view keeps them. A key that is not shaped like a
 * schema key is redacted too, in case a record is ever keyed by content.
 *
 * Why redact rather than refuse the combination: the redactor works on any
 * string (it is how --classify and --dump-lines print every line), and with
 * deny-by-default the soundness argument does not depend on knowing every
 * field — which is exactly the knowledge that went stale when --json was
 * written without it.
 */
export function redactJson(value: unknown, red: Redactor, key: string | null = null): unknown {
  if (typeof value === 'string') {
    if (key === 'label') return MARGIN_LABELS.has(value) ? value : red.text(value);
    if (key !== null && JSON_VOCABULARY_KEYS.has(key)) return value;
    if (key !== null && JSON_GENERATED_KEYS.has(key)) return red.quoted(value);
    return red.text(value);
  }
  // An array's elements are values OF its key: `cues`, `extensions`, `run`.
  if (Array.isArray(value)) return value.map((item: unknown) => redactJson(item, red, key));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[RE_SCHEMA_KEY.test(k) ? k : red.text(k)] = redactJson(v, red, k);
    }
    return out;
  }
  return value;
}

function renderScenes(r: ParseResult, red: Redactor): string {
  if (r.scenes.length === 0) return '(no scenes)';
  const rows = [['#', 'NUM', 'SLUG', 'PAGES', 'PRINTED', '8THS', 'CAST']];
  for (const s of r.scenes) {
    const printed =
      s.printedPageStart === null && s.printedPageEnd === null
        ? '-'
        : s.printedPageStart === s.printedPageEnd
          ? String(s.printedPageStart)
          : `${s.printedPageStart ?? '?'}-${s.printedPageEnd ?? '?'}`;
    rows.push([
      String(s.index),
      // A printed scene number is usually a number, which --redact keeps; one
      // that is not (a word, a code) is document text like any other.
      s.displayNumber === null ? '-' : red.text(s.displayNumber),
      truncate(red.text(s.slug), 44) + (s.revisionMarked ? ' *' : ''),
      pageRange(s),
      printed,
      eighths(s),
      s.characters.map((c) => red.text(c.cue) + (c.physicallyPresent ? '' : ' (V.O.)')).join(', ') || '-',
    ]);
  }
  return `${table(rows)}\n\n  ~ = eighths estimated, not measured    * = revision-marked`;
}

function renderProfile(r: ParseResult): string {
  const p = r.profile;
  const out = [
    rule('header style'),
    table([
      ['chosen', `${p.style}  (confidence ${p.confidence.toFixed(2)})`],
      ['candidates', Object.entries(p.candidateCounts).map(([s, n]) => `${s} ${n}`).join('   ')],
      ['gates run', p.gates.run.join(', ') || '(none were eligible)'],
      [
        'gates rejected',
        p.gates.rejections.length === 0
          ? '(nothing rejected)'
          : p.gates.rejections.map((x) => `${x.style} by ${x.by}`).join(', '),
      ],
    ]),
    '',
    rule('rules'),
    table([
      ['RULE', 'PRIO', 'STYLE', 'DESCRIPTION'],
      ...[...RULES]
        .sort((a, b) => b.priority - a.priority)
        .map((x) => [
          x.id,
          String(x.priority),
          x.alwaysRuns === true ? 'ANY' : x.runsUnder !== undefined ? x.runsUnder.join('+') : x.style,
          truncate(x.description, 60),
        ]),
    ]),
  ];
  const m = p.margins;
  out.push('', rule('margins'));
  if (m === null) {
    out.push('  none — this format carries no geometry (fdx/fountain declare their elements)');
  } else {
    out.push(
      table([
        ['confidence', m.confidence.toFixed(2)],
        ['page width', `${m.pageWidth}pt`],
        ['heading', fmtMargin(m.heading)],
        ['action', fmtMargin(m.action)],
        ['dialogue', fmtMargin(m.dialogue)],
        ['character', fmtMargin(m.character)],
        ['parenthetical', fmtMargin(m.parenthetical)],
        ['transition right', fmtMargin(m.transitionRight)],
        ['dual dialogue', m.isDualDialoguePresent ? 'present' : 'none'],
      ]),
      '',
      '  peaks:',
      // The REASON is printed beside every unassigned peak. A peak the
      // histogram found and did not use is the single most useful thing on this
      // screen when a document comes out wrong — it is where both of the
      // expensive layout bugs were visible all along, unread.
      table(m.buckets.map((b) => [
        '   ',
        `col ${Math.round(b.x / 7.2)}`,
        `x ${b.x.toFixed(1)}`,
        `${b.count} lines`,
        `${(b.share * 100).toFixed(0)}%`,
        b.label,
        b.reason === null ? '' : `— ${b.reason}`,
      ])),
    );
  }
  return out.join('\n');
}

const fmtMargin = (x: number | null): string =>
  x === null ? '(not resolved)' : `col ${Math.round(x / 7.2)}  (x ${x.toFixed(1)})`;

function lineRow(l: ClassifiedLine, marker: string, red: Redactor): string[] {
  return [
    marker,
    String(l.index),
    `p${l.page}`,
    l.x === null ? 'col ?' : `col ${Math.round(l.x / 7.2)}`,
    `bb${l.blankBefore}`,
    l.type,
    truncate(red.text(l.text), 52),
  ];
}

function renderNeighbourhood(r: ParseResult, index: number, red: Redactor, radius = 4): string {
  const n = neighbourhood(r, index, radius);
  return table([
    ['', '#', 'PG', 'COL', 'BB', 'TYPE', 'TEXT'],
    ...n.lines.map((l) => lineRow(l, l.index === index ? '>>' : '  ', red)),
  ]);
}

function renderClassify(r: ParseResult, red: Redactor): string {
  return table([
    ['#', 'PG', 'COL', 'X', 'BB', 'TYPE', 'CONF', 'REASON', 'TEXT'],
    ...r.lines.map((l) => [
      String(l.index),
      `p${l.page}`,
      l.x === null ? '?' : String(Math.round(l.x / 7.2)),
      l.x === null ? '-' : l.x.toFixed(1),
      String(l.blankBefore),
      l.type,
      l.confidence.toFixed(2),
      truncate(l.reason, 46),
      truncate(red.text(l.text), 40),
    ]),
  ]);
}

function renderDumpLines(r: ParseResult, red: Redactor): string {
  return table([
    ['#', 'PG', 'Y', 'X', 'XEND', 'SIZE', 'CAPS', 'BB', 'TEXT'],
    ...r.lines.map((l) => [
      String(l.index),
      `p${l.page}`,
      l.y.toFixed(1),
      l.x === null ? '-' : l.x.toFixed(1),
      l.xEnd === null ? '-' : l.xEnd.toFixed(1),
      l.fontSize === null ? '-' : l.fontSize.toFixed(1),
      l.isCaseless ? 'caseless' : l.isAllCaps ? 'ALLCAPS' : 'mixed',
      String(l.blankBefore),
      truncate(red.text(l.text), 46),
    ]),
  ]);
}

function renderExplain(r: ParseResult, n: number, red: Redactor): string {
  const scene = r.scenes[n];
  if (!scene) {
    return `no scene ${n}. The document has ${r.scenes.length} scene(s), numbered 0..${Math.max(0, r.scenes.length - 1)}.\nIf you are chasing a scene that is MISSING, --explain cannot help: use --why <line> on the line that should have started it.`;
  }
  const head = r.lines[scene.lineStart];
  const out = [
    rule(`scene ${n}`),
    table([
      ['slug', red.text(scene.slug)],
      ['boundary rule', scene.boundaryRuleId],
      ['scene number', scene.displayNumber === null ? '(none printed)' : red.text(scene.displayNumber)],
      ['int/ext', scene.intExt ?? '-'],
      ['location', red.text(scene.locationParts.join(' - ')) || '-'],
      ['time of day', `${scene.timeOfDay ?? '-'}${scene.timeOfDayInherited ? `  (inherited; printed "${red.text(scene.timeOfDayRaw ?? '?')}")` : ''}`],
      ['kind', scene.sceneKind],
      ['pages', `${pageRange(scene)}   printed ${scene.printedPageStart ?? '-'}..${scene.printedPageEnd ?? '-'}`],
      ['length', `${eighths(scene)}   (${scene.eighthsSource})`],
      ['lines', `${scene.lineStart}..${scene.lineEnd}`],
      ['cast', scene.characters.map((c) => `${red.text(c.cue)}${c.physicallyPresent ? '' : ' (not present)'}`).join(', ') || '(none)'],
      ...(scene.intercutWith.length > 0 ? [['intercut with', red.text(scene.intercutWith.join(' / '))]] : []),
      ['revision mark', scene.revisionMarked ? 'yes' : 'no'],
    ]),
  ];

  if (head) {
    out.push('', rule('the heading line'), renderHeadingGeometry(r, scene.lineStart, red));
    const why = explainLine(r, scene.lineStart);
    if (why) out.push('', rule('rule decisions'), renderVerdicts(why, red));
  }

  out.push('', rule('every line in the scene'));
  out.push(
    table([
      ['#', 'PG', 'COL', 'BB', 'TYPE', 'CONF', 'REASON', 'TEXT'],
      ...r.lines.slice(scene.lineStart, scene.lineEnd + 1).map((l) => [
        String(l.index),
        `p${l.page}`,
        l.x === null ? '?' : String(Math.round(l.x / 7.2)),
        String(l.blankBefore),
        l.type,
        l.confidence.toFixed(2),
        truncate(l.reason, 40),
        truncate(red.text(l.text), 44),
      ]),
    ]),
  );
  return out.join('\n');
}

function renderHeadingGeometry(r: ParseResult, index: number, red: Redactor): string {
  const l = r.lines[index];
  if (!l) return '(no such line)';
  return table([
    ['raw text', JSON.stringify(red.text(l.text))],
    ['line index', String(index)],
    ['page', String(l.page)],
    ['x / xEnd', l.x === null ? 'no geometry' : `${l.x.toFixed(1)} .. ${(l.xEnd ?? 0).toFixed(1)}  (col ${Math.round(l.x / 7.2)})`],
    ['margin bucket', marginBucket(l, r.profile.margins)],
    ['blankBefore', String(l.blankBefore)],
    ['case', l.isCaseless ? 'caseless (no cased letters)' : l.isAllCaps ? 'ALL CAPS' : 'mixed case'],
    ['classified as', `${l.type}  (confidence ${l.confidence.toFixed(2)})`],
    ['signals', l.reason || '(none recorded)'],
  ]);
}

function renderVerdicts(why: NonNullable<ReturnType<typeof explainLine>>, red: Redactor): string {
  const rows: string[][] = [['', 'RULE', 'PRIO', 'VERDICT']];
  for (const v of why.verdicts) {
    rows.push([
      v.fired ? '>>' : v.eligible ? '  ' : ' -',
      v.ruleId,
      String(v.priority),
      red.quoted(v.fired ? v.detail : v.eligible ? `declined, ${v.detail}` : v.detail),
    ]);
  }
  return table(rows);
}

function renderWhy(r: ParseResult, index: number, red: Redactor): string {
  const why = explainLine(r, index);
  if (!why) {
    const removed = r.warnings.find((w) => w.code === 'watermark_detected');
    return [
      `no line ${index}. The document has ${r.lines.length} line(s), numbered 0..${r.lines.length - 1}.`,
      removed
        ? `\nNOTE: ${red.quoted(removed.message)}\nText removed before line reconstruction never becomes a line, so it has no index here.`
        : '',
    ].join('');
  }
  const l = why.line;
  const scene = sceneAtLine(r, index);
  const out = [
    rule(`why line ${index}`),
    renderHeadingGeometry(r, index, red),
    '',
    rule('verdict'),
  ];

  if (why.decision !== null) {
    out.push(`  THIS LINE IS A BOUNDARY, by ${why.decision.ruleId}.`);
  } else if (why.nonSplitter !== null) {
    out.push(
      `  NOT a boundary. A non-splitter matched first: "${why.nonSplitter.token}".`,
      '  Non-splitters are checked BEFORE any rule and win outright — they look',
      '  exactly like headings and are not.',
      why.nonSplitter.trailingHeading === null
        ? ''
        : `  A heading trailing it was captured into Scene.intercutWith: "${red.text(why.nonSplitter.trailingHeading)}"`,
    );
  } else if (!why.offeredToRules) {
    out.push(`  NOT a boundary, and the rules never saw it.`, `  ${why.gate ?? ''}`);
  } else {
    out.push('  NOT a boundary. Every eligible rule declined — reasons below.');
  }
  if (scene) {
    out.push(
      '',
      `  This line sits inside scene ${scene.index}, "${truncate(red.text(scene.slug), 50)}"` +
        `${scene.lineStart === index ? ' — it IS that scene\'s heading.' : `, which starts at line ${scene.lineStart}.`}`,
    );
  }

  out.push(
    '',
    rule('rules considered, strongest first'),
    renderVerdicts(why, red),
    '',
    `  document style is "${why.style}" — rules marked "-" belong to another style and never ran.`,
    why.offeredToRules
      ? ''
      : '  NOTE: verdicts above are HYPOTHETICAL. The line was stopped by the gate before the rules ran.',
    '',
    rule('margin profile the decision was made against'),
    why.margins === null
      ? '  none — this format carries no geometry'
      : table([
          ['confidence', why.margins.confidence.toFixed(2)],
          ['action', fmtMargin(why.margins.action)],
          ['dialogue', fmtMargin(why.margins.dialogue)],
          ['character', fmtMargin(why.margins.character)],
          ['parenthetical', fmtMargin(why.margins.parenthetical)],
        ]),
    '',
    rule('neighbourhood'),
    renderNeighbourhood(r, index, red),
  );
  return out.filter((s) => s !== '').join('\n');
}

/**
 * A self-contained block for a bug report.
 *
 * The reader will not have the file. Everything needed to argue about the
 * decision has to be in here: parser version, source hash, format, profile,
 * the lines, the verdicts.
 */
export function renderReport(
  r: ParseResult,
  file: string,
  n: number,
  mode: 'explain' | 'why',
  red: Redactor,
  redacted: boolean,
): string {
  const body = mode === 'explain' ? renderExplain(r, n, red) : renderWhy(r, n, red);
  return [
    '```',
    '=== screenplay-parser diagnostic report ===',
    table([
      ['parser', r.parserVersion],
      ['file', redacted ? `(redacted) ${path.extname(file)}` : path.basename(file)],
      ['source hash', r.sourceHash],
      ['format', r.sourceFormat],
      ['style', `${r.profile.style} (confidence ${r.profile.confidence.toFixed(2)})`],
      ['margins', r.profile.margins === null ? 'none' : `confidence ${r.profile.margins.confidence.toFixed(2)}`],
      ['pages / scenes', `${r.pageCount} / ${r.scenes.length}`],
      ['command', `${mode === 'explain' ? `--explain ${n}` : `--why ${n}`}${redacted ? ' --redact' : ''}`],
      ...(redacted
        ? [['REDACTED', 'content destroyed; structural tokens, geometry and cue identity kept']]
        : []),
    ]),
    '',
    body,
    '',
    rule('warnings'),
    renderWarnings(r, red),
    '=== end report ===',
    '```',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Batch
// ---------------------------------------------------------------------------

const SCRIPT_EXTENSIONS = new Set(['.pdf', '.fdx', '.fountain', '.txt']);

interface BatchRow {
  file: string;
  format: string;
  style: string;
  styleConfidence: string;
  marginConfidence: string;
  scenes: number;
  pages: number;
  characters: number;
  warnings: string;
  ms: string;
}

/**
 * Parse every script in a directory, one row each.
 *
 * The point is the SHAPE of the failure across a folder, so a file that throws
 * is listed rather than aborting the run — on a real corpus the throwers are
 * usually the interesting ones, and a batch that stops at the first bad file
 * tells you about one file.
 */
async function runBatch(dir: string, options: Options): Promise<number> {
  let entries: string[];
  try {
    entries = (await readdir(dir)).sort();
  } catch (error) {
    const where = options.redact ? '(redacted directory)' : dir;
    process.stderr.write(`cannot read ${where}: ${errorText(error, options.redact)}\n`);
    return 1;
  }
  const files = entries.filter((f) => SCRIPT_EXTENSIONS.has(path.extname(f).toLowerCase()));
  if (files.length === 0) {
    process.stdout.write(`${options.redact ? '(redacted directory)' : dir}: no .pdf / .fdx / .fountain / .txt files\n`);
    return 0;
  }

  const rows: BatchRow[] = [];
  const failures: [string, string][] = [];
  let totalScenes = 0;
  let totalPages = 0;
  let totalMs = 0;

  for (const name of files) {
    const full = path.join(dir, name);
    // Under --redact a row is named by its bytes, never by its file name: the
    // name is usually the title. A hash is an identity that survives sorting
    // and says nothing about the script.
    let file = options.redact ? `(redacted) ${path.extname(name)}` : name;
    try {
      const bytes = await readFile(full);
      if (options.redact) {
        file = `(redacted ${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}) ${path.extname(name)}`;
      }
      const r = await parseScreenplay(new Uint8Array(bytes), {
        ...(options.forceStyle === null ? {} : { forceHeaderStyle: options.forceStyle }),
        ...(options.password === null ? {} : { password: options.password }),
      });
      const codes = [...new Set(r.warnings.map((w) => w.code))];
      rows.push({
        file,
        format: r.sourceFormat,
        style: r.profile.style,
        styleConfidence: r.profile.confidence.toFixed(2),
        marginConfidence: r.profile.margins === null ? '-' : r.profile.margins.confidence.toFixed(2),
        scenes: r.scenes.length,
        pages: r.pageCount,
        characters: r.characters.length,
        warnings: codes.join(',') || '-',
        ms: r.stats.parseMs.toFixed(0),
      });
      totalScenes += r.scenes.length;
      totalPages += r.pageCount;
      totalMs += r.stats.parseMs;
    } catch (error) {
      failures.push([file, errorText(error, options.redact)]);
    }
  }

  const out = [
    table([
      ['FILE', 'FMT', 'STYLE', 'S-CONF', 'M-CONF', 'SCENES', 'PAGES', 'CAST', 'WARNINGS', 'MS'],
      ...rows.map((r) => [
        truncate(r.file, 44),
        r.format,
        r.style,
        r.styleConfidence,
        r.marginConfidence,
        String(r.scenes),
        String(r.pages),
        String(r.characters),
        truncate(r.warnings, 42),
        r.ms,
      ]),
    ]),
    '',
    table([
      ['files parsed', `${rows.length} of ${files.length}`],
      ['scenes', String(totalScenes)],
      ['pages', String(totalPages)],
      ['scenes per page', totalPages === 0 ? '-' : (totalScenes / totalPages).toFixed(2)],
      ['total parse time', `${totalMs.toFixed(0)} ms`],
    ]),
  ];
  if (failures.length > 0) {
    out.push('', rule(`threw (${failures.length})`));
    for (const [file, message] of failures) out.push(`  ${file}\n      ${message}`);
  }
  process.stdout.write(`${out.join('\n')}\n`);
  return failures.length > 0 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function main(argv: string[]): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}\n`);
    return 1;
  }
  if (options.batch !== null && !options.help) return runBatch(options.batch, options);
  if (options.help || options.files.length === 0) {
    process.stdout.write(`${USAGE}\n`);
    return options.help ? 0 : 1;
  }

  let exit = 0;
  let sawWarning = false;

  for (const file of options.files) {
    if (options.files.length > 1 && !options.json) process.stdout.write(`\n`);
    let result: ParseResult;
    try {
      const bytes = await readFile(file);
      result = await parseScreenplay(new Uint8Array(bytes), {
        // Diagnostics on whenever a diagnostic view is asked for: without the
        // margin-number map, --why reports "no scene number was harvested" for
        // every line that had one.
        diagnostics: options.why !== null || options.explain !== null || options.report !== null,
        ...(options.forceStyle === null ? {} : { forceHeaderStyle: options.forceStyle }),
        ...(options.password === null ? {} : { password: options.password }),
      });
    } catch (error) {
      const label = fileLabel(file, options.redact);
      if (error instanceof ParseError) {
        process.stderr.write(`${label}: ${error.code}\n  ${error.message}\n`);
      } else {
        process.stderr.write(`${label}: ${errorText(error, options.redact)}\n`);
      }
      exit = 1;
      continue;
    }

    if (result.warnings.length > 0) sawWarning = true;

    // Built before ANY output is written. --json used to return above this
    // line and so printed the whole result in clear under --redact.
    const red = options.redact ? buildRedactor(result) : noRedaction();

    if (options.warningsOnly) {
      process.stdout.write(`${fileLabel(file, options.redact)}\n${renderWarnings(result, red)}\n`);
      continue;
    }
    if (options.json) {
      // diagnostics holds a Map, which JSON.stringify silently renders as {}.
      // Drop it rather than emit a field that looks empty but is not.
      const { diagnostics: _drop, ...rest } = result;
      const out = options.redact ? redactJson(rest, red) : rest;
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
      continue;
    }
    const parts: string[] = [];
    if (options.stats) parts.push(renderStats(result, file, red, options.redact));
    if (options.profile) parts.push(renderProfile(result));
    if (options.scenes) parts.push(renderScenes(result, red));
    if (options.classify) parts.push(renderClassify(result, red));
    if (options.dumpLines) parts.push(renderDumpLines(result, red));
    // --report wraps the same view, so printing both duplicates it. The
    // wrapped one wins: someone who asked for a pasteable block wants exactly
    // one thing to select.
    if (options.report !== null) {
      parts.push(
        renderReport(
          result, file, options.report, options.why !== null ? 'why' : 'explain', red,
          options.redact,
        ),
      );
    } else {
      if (options.explain !== null) parts.push(renderExplain(result, options.explain, red));
      if (options.why !== null) parts.push(renderWhy(result, options.why, red));
    }
    process.stdout.write(`${parts.join('\n\n')}\n`);
  }

  if (options.warningsOnly && sawWarning && exit === 0) return 2;
  return exit;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  /cli\.(ts|js|mts|mjs)$/.test(process.argv[1]);

if (invokedDirectly) {
  process.exitCode = await main(process.argv.slice(2));
}
