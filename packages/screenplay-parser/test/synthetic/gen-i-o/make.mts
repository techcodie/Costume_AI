/**
 * Build synthetic scripts i-o: sources, rendered files and truth.json.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/gen-i-o/make.mts
 *   ... make.mts --docx     also write j's and j2's script.docx through macOS textutil
 *
 * Deterministic: pinned PDF metadata (test/tools/render-pdf.ts), an LCG for the
 * long script's filler, no clock. A rebuild is byte-identical except the
 * optional .docx, which textutil stamps.
 *
 * The truth for each scene comes from the AUTHORED structure in script-*.ts —
 * the cues the author wrote, scene by scene. Nothing here reads a rendered
 * file back, and nothing here calls the parser.
 */
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import PDFDocument from 'pdfkit';

import { baseDocOptions, CHAR_WIDTH, LINE_HEIGHT, renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, raw, toFdx, toFountain, wrap, type Block } from './layout.js';
import { sceneTruth, type AuthoredScene, type SceneTruth } from './model.js';
import { I_AV_HEADER, I_AV_SHOTS, I_AV_TRUTH, I_SCENES, I_TITLE } from './script-i.js';
import { J2_SCENES, J_FOOTER, J_SCENES, J_TITLE_LINES } from './script-j.js';
import { K_TEXT_LINES, K_TRUTH } from './script-k.js';
import { L_HEADER, L_SEQUENCES, L_TRUTH } from './script-l.js';
import { M_SCENES, M_TITLE } from './script-m.js';
import { N_SCENES, N_TITLE } from './script-n.js';
import { O_SCENES, O_TITLE } from './script-o.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

type Format = 'fountain' | 'fdx' | 'pdf' | 'txt';

interface TruthFile {
  id: string;
  kind: string;
  screenplay: boolean;
  formats: Format[];
  notes: string;
  scenes: SceneTruth[];
  characters: string[];
}

/** The checker's name form (grade.mts `norm`), so the roster dedupes the way it compares. */
const norm = (s: string): string =>
  s.replace(/[‘’]/g, "'").toUpperCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

function roster(scenes: SceneTruth[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of scenes) {
    for (const c of s.speakers) {
      if (seen.has(norm(c))) continue;
      seen.add(norm(c));
      out.push(c);
    }
  }
  return out;
}

/** One scene per line, like the hand-written truths beside these. */
function truthJson(t: TruthFile): string {
  const scenes = t.scenes.map((s) => `    ${JSON.stringify(s)}`).join(',\n');
  return [
    '{',
    `  "id": ${JSON.stringify(t.id)},`,
    `  "kind": ${JSON.stringify(t.kind)},`,
    `  "screenplay": ${String(t.screenplay)},`,
    `  "formats": ${JSON.stringify(t.formats)},`,
    `  "notes": ${JSON.stringify(t.notes)},`,
    '  "scenes": [',
    scenes,
    '  ],',
    `  "characters": ${JSON.stringify(t.characters)}`,
    '}',
    '',
  ].join('\n');
}

async function writeTruth(t: Omit<TruthFile, 'characters'>): Promise<void> {
  const full: TruthFile = { ...t, characters: roster(t.scenes) };
  await writeFile(path.join(ROOT, t.id, 'truth.json'), truthJson(full));
}

const blocksOf = (scenes: AuthoredScene[]): Block[] => scenes.flatMap((s) => s.blocks);

// ---------------------------------------------------------------------------
// A positioned-run PDF writer, for layouts render-pdf.ts does not draw:
// A4, a proportional font, and two-column tables whose cells are separate runs.
// ---------------------------------------------------------------------------

interface Run {
  x: number;
  row: number;
  text: string;
}

interface PageSetup {
  size: [number, number];
  font: 'Courier' | 'Times-Roman';
  fontSize: number;
  top: number;
  leading: number;
}

const LETTER: [number, number] = [612, 792];
const A4: [number, number] = [595.92, 842.88];

async function renderRuns(pages: Run[][], setup: PageSetup, out: string): Promise<void> {
  const doc = new PDFDocument({ ...baseDocOptions(), size: setup.size });
  const stream = createWriteStream(out);
  doc.pipe(stream);
  for (const runs of pages) {
    doc.addPage({ size: setup.size, margin: 0 });
    doc.font(setup.font).fontSize(setup.fontSize);
    for (const r of runs) {
      if (r.text.trim() === '') continue;
      doc.text(r.text, r.x, setup.top + r.row * setup.leading, { lineBreak: false });
    }
  }
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/** Monospace text rows to runs: leading spaces become an x offset. */
function rowsToRuns(rows: string[], left: number): Run[] {
  return rows.flatMap((line, row) => {
    const trimmed = line.replace(/\s+$/, '');
    if (trimmed.trim() === '') return [];
    const col = trimmed.length - trimmed.trimStart().length;
    return [{ x: left + col * CHAR_WIDTH, row, text: trimmed.trimStart() }];
  });
}

// ---------------------------------------------------------------------------
// Two-column AV layout (i-av, l)
// ---------------------------------------------------------------------------

const AV = { leftWidth: 34, gap: 4, rightWidth: 32, rowsPerPage: 52 } as const;

type AvLine = { left: string; right: string } | { full: string };

function avCell(text: string, width: number): string[] {
  return text.split('\n').flatMap((para) => wrap(para, width));
}

function avRows(rows: { video: string; audio: string }[]): AvLine[] {
  const out: AvLine[] = [];
  for (const r of rows) {
    const left = avCell(r.video, AV.leftWidth);
    const right = r.audio.split('\n').flatMap((para, i) => [...(i > 0 ? [''] : []), ...wrap(para, AV.rightWidth)]);
    const n = Math.max(left.length, right.length);
    for (let i = 0; i < n; i += 1) out.push({ left: left[i] ?? '', right: right[i] ?? '' });
    out.push({ full: '' });
  }
  return out;
}

function avPaginate(lines: AvLine[]): AvLine[][] {
  const pages: AvLine[][] = [];
  let cur: AvLine[] = [];
  for (const l of lines) {
    if (cur.length >= AV.rowsPerPage) {
      pages.push(cur);
      cur = [];
    }
    if (cur.length === 0 && 'full' in l && l.full === '') continue;
    cur.push(l);
  }
  if (cur.length > 0) pages.push(cur);
  return pages;
}

function avText(pages: AvLine[][]): string {
  return `${pages
    .map((page, i) => {
      const body = page.map((l) => ('full' in l ? l.full : `${l.left.padEnd(AV.leftWidth + AV.gap)}${l.right}`.replace(/\s+$/, '')));
      return [i === 0 ? '' : `${' '.repeat(66)}${i + 1}.`, '', ...body].join('\n');
    })
    .join('\n\f')}\n`;
}

async function avPdf(pages: AvLine[][], out: string): Promise<void> {
  const left = 72;
  const right = left + (AV.leftWidth + AV.gap) * CHAR_WIDTH;
  const runs = pages.map((page, i) => {
    const rs: Run[] = [];
    if (i > 0) rs.push({ x: left + 66 * CHAR_WIDTH, row: 0, text: `${i + 1}.` });
    page.forEach((l, k) => {
      const row = k + 2;
      if ('full' in l) rs.push({ x: left, row, text: l.full });
      else {
        // Each cell is its own text run, as a word processor's table draws it.
        rs.push({ x: left, row, text: l.left });
        rs.push({ x: right, row, text: l.right });
      }
    });
    return rs;
  });
  await renderRuns(runs, { size: LETTER, font: 'Courier', fontSize: 12, top: 54, leading: LINE_HEIGHT }, out);
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

async function screenplay(
  id: string,
  title: Record<string, string>,
  scenes: AuthoredScene[],
  meta: { kind: string; notes: string },
): Promise<void> {
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const blocks = blocksOf(scenes);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  await writeFile(path.join(dir, 'script.fountain'), toFountain(title, blocks));
  await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
  await writeTruth({
    id, kind: meta.kind, screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'], notes: meta.notes,
    scenes: scenes.map(sceneTruth),
  });
  process.stdout.write(`${id}: ${scenes.length} scenes, ${pages.length} pages\n`);
}

async function buildI(): Promise<void> {
  await screenplay('i-ad-screenplay', I_TITLE, I_SCENES, {
    kind: '45-second commercial (TVC), screenplay format',
    notes:
      'A 45-second ad in screenplay format, the same film as i-ad-av. Five short scenes, no scene numbers. Traps: ' +
      '(1) NANI (V.O.) in scene 1 is on screen while her voice-over plays — a cued speaker. (2) Scene 2 is a ' +
      'FLASHBACK (1971) with no dialogue: YOUNG NANA and YOUNG NANI are seen in period wedding clothes and are not ' +
      'speakers. (3) The last scene has an end card NOORBAGH LOOMS centred at the cue margin with nothing spoken ' +
      'under it (on-screen text, not a person) and ANNOUNCER (V.O.), a voice that is never seen. (4) Hinglish ' +
      'dialogue. (5) VOBIM is seen in scene 5 and never speaks.',
  });

  const id = 'i-ad-av';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const lines: AvLine[] = [
    ...I_AV_HEADER.map((full) => ({ full })),
    { full: '' },
    { left: 'VIDEO', right: 'AUDIO' },
    { full: '' },
    ...avRows(I_AV_SHOTS),
  ];
  const pages = avPaginate(lines);
  await writeFile(path.join(dir, 'script.txt'), avText(pages));
  await avPdf(pages, path.join(dir, 'script.pdf'));
  await writeTruth({
    id, kind: '45-second commercial (TVC), two-column audio/visual format', screenplay: false, formats: ['pdf', 'txt'],
    notes:
      'The i-ad-screenplay film in the two-column VIDEO | AUDIO layout most agencies send. Six numbered shots; each ' +
      'shot is a segment. The video column opens each shot with `N. INT./EXT. PLACE - TIME`; the audio column labels ' +
      'voices `NAME:` or `NAME (V.O.):` and the announcer `MVO:`. In the PDF each table cell is its own text run, as ' +
      'a word processor draws a table, so a heading and the audio beside it share a baseline but not a run. ' +
      'speakers = voices labelled in the audio column; who is SEEN is in each scene\'s trap note (the schema grades ' +
      'cues only). Shot 2 (a flashback) and shot 5 (the wedding) have people on screen and nobody speaking.',
    scenes: I_AV_TRUTH,
  });
  process.stdout.write(`${id}: ${I_AV_TRUTH.length} segments, ${pages.length} pages\n`);
}

async function buildJ(docx: boolean): Promise<void> {
  await buildA4('j-indian-short-a4', J_SCENES, docx);
  await buildA4('j2-indian-short-a4-consistent', J2_SCENES, docx);
}

async function buildA4(id: string, scenes: AuthoredScene[], docx: boolean): Promise<void> {
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const blocks: Block[] = [raw(J_TITLE_LINES), ...blocksOf(scenes)];
  // A4 in Word: 1in margins, Courier 12 on 12pt leading — 58 rows, two kept
  // for the footer.
  const pages = paginate(blocks, { linesPerPage: 58, pageNumbers: J_FOOTER });
  await writeFile(path.join(dir, 'script.txt'), pagesToText(pages));
  await renderRuns(
    pages.map((rows) => rowsToRuns(rows, 72)),
    { size: A4, font: 'Courier', fontSize: 12, top: 60, leading: LINE_HEIGHT },
    path.join(dir, 'script.pdf'),
  );
  if (docx) writeDocx(pages, path.join(dir, 'script.docx'));
  const consistent = scenes === J2_SCENES;
  await writeTruth({
    id, kind: `short film, A4, typed in Word by an Indian writer${consistent ? ' (consistent numbering)' : ''}`,
    screenplay: true, formats: ['pdf', 'txt'],
    notes: (consistent
      ? 'The j-indian-short-a4 film, word for word, by a writer who numbers CONSISTENTLY: every heading is typed ' +
        '`SCENE n – INT./EXT. PLACE – TIME` on one line (the hybrid form). Same A4 page, same Word footer `Page N of M`, ' +
        'same en dashes (written in truth exactly as printed), same cues, same Hinglish. It exists to separate j\'s two ' +
        'questions: j asks whether mixed numbering habits survive; j2 asks whether the film is read once numbering is uniform. ' +
        'Pagination differs slightly from j because the `SCENE 1` line above scene 1 is gone.'
      : 'An eight-scene Hinglish short film on A4 (595.92 x 842.88pt) with 1in margins, a title block typed on the ' +
      'same page as scene 1, and a Word footer `Page N of M` on every page. Scene numbers are typed five ways in one ' +
      'document, as Indian scripts arrive: `SCENE 1` alone on the line ABOVE the heading (the number belongs to the ' +
      'heading below); `Sc. 2  EXT. ...`; `SCENE 3 – INT. ...`; `SC 4. INT. ...`; `SCENE 5: EXT. ...`; `Sc. 6 – ' +
      'INT. ...`; `SCENE 7 – ...`; `SCENE 8   EXT. ...`. Headings use EN DASHES (–) as separators and are written ' +
      'in truth exactly as printed. Times include DAY/NIGHT, EARLY MORNING and CONTINUOUS. Locations are Hinglish ' +
      '(MEENU KA KAMRA, CHAI KI TAPRI, OFFICE KE BAAHAR). Cue extensions lack full stops: BAUJI (O.S), BAUJI (CONTD), ' +
      'BAUJI (ON PHONE). AHUJA SIR and KAMLA MAUSI are titled cues. Scene 2 heading contains `NO. 4`. Silent but ' +
      'costumed: DOODHWALA (sc. 2), TRAINEES (sc. 4).') +
      (docx ? DOCX_NOTE : ''),
    scenes: scenes.map(sceneTruth),
  });
  process.stdout.write(`${id}: ${scenes.length} scenes, ${pages.length} A4 pages\n`);
}

/**
 * Said in truth.json wherever a script.docx is written. The parser itself does
 * not read Word: the API turns a .docx into plain text first, so the checker —
 * which calls the parser directly — has no .docx path to measure, and the
 * docx-versus-txt comparison lives with the conversion, in the API's tests.
 */
const DOCX_NOTE =
  ' A script.docx is also present: the same rows and page breaks as script.txt, written by textutil from RTF. ' +
  'The parser does not read .docx: the API converts a ' +
  'Word file to plain text before parsing (apps/api/src/docx-script.ts), so the checker, which calls the parser ' +
  'directly, does not list it; apps/api/test/docx-script.test.ts compares its parse with script.txt\'s.';

/**
 * A .docx the way Word holds a script, and THE SAME DOCUMENT as script.txt:
 * one paragraph per printed row, its indent a paragraph margin (not spaces),
 * 12pt Courier New on the A4 page with the PDF's 1in left margin, and a hard
 * page break where each page of script.txt ends. apps/api/test/docx-script.test.ts
 * holds the two to the same parse, which is only a fair demand of the same
 * document.
 *
 * The right margin is narrowed just enough to hold the widest row of the
 * script (a 65-column heading here, where a 1in margin holds 62). Word wraps a
 * row that does not fit; a text file need not, and a wrapped heading would be
 * a different document from the one beside it.
 *
 * Through RTF and macOS textutil: the one converter on this machine that writes
 * .docx without a new dependency, and a writer that is not the reader under
 * test. NOT through HTML, which this used to do: textutil's HTML reader drops
 * page breaks, and takes a CSS inch as 96 units it then writes as points, so
 * 12pt came out as 16pt and every indent 4/3 too wide.
 */
function writeDocx(pages: string[][], out: string): void {
  const rtfText = (s: string): string => Array.from(s, (ch) => {
    if (ch === '\\' || ch === '{' || ch === '}') return `\\${ch}`;
    if ((ch.codePointAt(0) ?? 0) < 0x80) return ch;
    // \uN takes a signed 16-bit code unit; a character beyond the BMP goes as its two surrogates.
    let units = '';
    for (let i = 0; i < ch.length; i += 1) {
      const u = ch.charCodeAt(i);
      units += `\\u${u > 0x7fff ? u - 0x10000 : u}?`;
    }
    return units;
  }).join('');
  const TWIPS_PER_COLUMN = 144; // 12pt Courier: ten columns to the inch, 1440 twips to the inch.
  const widest = Math.max(...pages.flat().map((line) => line.replace(/\s+$/, '').length));
  const paperW = Math.round(A4[0] * 20);
  const paperH = Math.round(A4[1] * 20);
  const marginL = 1440;
  const marginR = Math.min(1440, paperW - marginL - widest * TWIPS_PER_COLUMN);
  const paras = pages.flatMap((rows, p) => rows.map((line, r) => {
    const t = line.replace(/\s+$/, '');
    const col = t.length - t.trimStart().length;
    // The break opens the page's first paragraph, so that paragraph keeps its own indent.
    const brk = p > 0 && r === 0 ? '\\page ' : '';
    return `\\pard\\li${col * TWIPS_PER_COLUMN}\\sl240\\slmult0\\f0\\fs24 ${brk}${rtfText(t.trimStart())}\\par`;
  }));
  const rtf =
    '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fmodern Courier New;}}' +
    `\\paperw${paperW}\\paperh${paperH}\\margl${marginL}\\margr${marginR}\\margt1440\\margb1440\n` +
    `${paras.join('\n')}\n}\n`;
  const tmp = `${out}.rtf`;
  writeFileSync(tmp, rtf);
  execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', out, tmp]);
  unlinkSync(tmp);
}

async function buildK(): Promise<void> {
  const id = 'k-stage-play';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  // Word, Times 12 on 14pt leading, 1in margins: 46 rows, page number in the footer.
  const ROWS = 44;
  const pages: string[][] = [];
  for (let i = 0; i < K_TEXT_LINES.length; i += ROWS) pages.push(K_TEXT_LINES.slice(i, i + ROWS));
  const total = pages.length;
  const withFooter = pages.map((rows, i) => [...rows, ...new Array<string>(ROWS - rows.length + 1).fill(''), `${' '.repeat(31)}${i + 1}`]);
  await writeFile(path.join(dir, 'script.txt'), `${withFooter.map((p) => p.join('\n').replace(/\n+$/, '')).join('\n\f')}\n`);
  // Times is proportional: a centred line is centred by its measured width,
  // as Word centres it, and everything else sits at the 1in margin.
  const doc = new PDFDocument({ ...baseDocOptions(), size: LETTER });
  const stream = createWriteStream(path.join(dir, 'script.pdf'));
  doc.pipe(stream);
  for (const rows of withFooter) {
    doc.addPage({ size: LETTER, margin: 0 });
    doc.font('Times-Roman').fontSize(12);
    rows.forEach((line, row) => {
      const text = line.trim();
      if (text === '') return;
      const lead = line.length - line.trimStart().length;
      const x = lead > 0 ? (612 - doc.widthOfString(text)) / 2 : 72;
      doc.text(text, x, 72 + row * 14, { lineBreak: false });
    });
  }
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
  await writeTruth({
    id, kind: 'stage play in two acts, typed in Word (Times 12)', screenplay: false, formats: ['pdf', 'txt'],
    notes:
      'A stage play: ACT ONE / SCENE 1-3, ACT TWO / SCENE 1-2, headers centred, scene numbers restarting in each act ' +
      '(so the number "1" is printed twice and "2" twice). Speakers are in capitals at the LEFT MARGIN with the ' +
      'speech on the same line: Act One with a full stop (`MOHINI. You are late.`), Act Two with a colon ' +
      '(`MOHINI: ...`), a second typist. Stage directions in round brackets (Act One) and square brackets (Act Two). ' +
      'A CHARACTERS list before Act One names every person in capitals at the left margin. The PDF is set in ' +
      'Times-Roman, a proportional font, with centred lines centred by measured width. SETH GOVARDHAN is cued ' +
      'GOVARDHAN once (Act Two, Scene 2). A BOY appears in Act One Scene 1 and Act Two Scene 2 and never speaks. ' +
      'heading is null (a stage scene has no slug; the printed header is the keyword and number only).',
    scenes: K_TRUTH,
  });
  process.stdout.write(`${id}: ${K_TRUTH.length} scenes, ${total} pages\n`);
}

async function buildL(): Promise<void> {
  const id = 'l-documentary-av';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const lines: AvLine[] = [...L_HEADER.map((full) => ({ full })), { full: '' }];
  for (const s of L_SEQUENCES) {
    lines.push({ full: `SEQUENCE ${s.number} - ${s.title}`.padEnd(AV.leftWidth + AV.gap + AV.rightWidth - s.time.length - 2) + `[${s.time}]` });
    lines.push({ full: '' }, { left: 'VISUAL', right: 'AUDIO' }, { full: '' }, ...avRows(s.rows), { full: '' });
  }
  const pages = avPaginate(lines);
  await writeFile(path.join(dir, 'script.txt'), avText(pages));
  await avPdf(pages, path.join(dir, 'script.pdf'));
  await writeTruth({
    id, kind: 'documentary shooting script, two-column audio/visual', screenplay: false, formats: ['pdf', 'txt'],
    notes:
      'A documentary in five SEQUENCES, each headed `SEQUENCE N - TITLE [running time]` across both columns, then a ' +
      'VISUAL | AUDIO table. Places are `LOCATION:` lines in the visual column, never sluglines. Interview subjects ' +
      'speak as `NAME (SYNC):`, the narrator as `NARRATOR (V.O.):`, archival footage as `NEWSREEL VOICE (ARCHIVAL):`; ' +
      'lower thirds are `SUPER: NAME, ROLE` in the visual column (on-screen text, not speakers). DR. LATA KAPUFASOM ' +
      'is a titled name. Sequence 5 has people on screen (models, RUKHSANA in the front row) and only the narrator ' +
      'heard. Each PDF table cell is its own text run. heading is null: a sequence title is not a slug. ' +
      'speakers = voices labelled in the audio column; who is SEEN is in each scene\'s trap note.',
    scenes: L_TRUTH,
  });
  process.stdout.write(`${id}: ${L_TRUTH.length} sequences, ${pages.length} pages\n`);
}

async function main(): Promise<void> {
  const docx = process.argv.includes('--docx');
  if (docx && !existsSync('/usr/bin/textutil')) throw new Error('--docx needs macOS /usr/bin/textutil');
  await buildI();
  await buildJ(docx);
  await buildK();
  await buildL();
  await screenplay('m-reality-fashion-show', M_TITLE, M_SCENES, {
    kind: 'reality competition show episode (fashion), segmented shooting script',
    notes:
      'One episode of a fashion-competition show in eight SEGMENTS. Each segment is headed by an all-caps line at the ' +
      'action margin, `SEGMENT N - TITLE (mm:ss - mm:ss)`, directly followed by a screenplay slugline; the segment ' +
      'line is a label, not a scene and not a cue. Traps: (1) hosts cued with their role in brackets, `SABI (HOST)` — ' +
      'the person is SABI. (2) confessionals cued `NAME (ITC)`. (3) titled cues JUDGE NAVROZE, JUDGE ANAHITA, and a ' +
      'two-word name VUKUP SETHNA. (4) a group cue CONTESTANTS. (5) `INT. WORKROOM - DAY` three times, twice back to ' +
      'back; `INT. MAIN STAGE - RAMP - NIGHT` twice. (6) LOWER THIRD:, GFX:, SFX:, MUSIC: lines in the action. ' +
      '(7) THE RAMP WALK (segment 6): six LOOK lines in capitals (`LOOK 1 - VEVOSE.`) each immediately followed by a ' +
      'description with no blank line between — the most costume-dense minute of the episode, six MODELS in six ' +
      'outfits, and only the host speaks. Silent but costumed throughout: contestants who do not speak in a scene, ' +
      'the BRIDE-TO-BE, the MODELS, the JUDGES on the ramp.',
  });
  await screenplay('n-animation-episode', N_TITLE, N_SCENES, {
    kind: 'animated series episode, screenplay format',
    notes:
      'An animated episode: eight scenes, action-heavy, sound effects in capitals on lines of their own ' +
      '(WHEEEEEEEE!, KRA-KOOOOM!, WHOOOOOSH!, SPLAT.), sometimes immediately followed by more action with no blank ' +
      'line. Two talking OBJECTS are full characters: KETLI (a kettle) and CHHATRI (an umbrella); their model ' +
      'sheets are their costume. Traps: (1) CHHATRI (O.S.) speaks from inside the umbrella stand before he is seen. ' +
      '(2) a joint cue `CHHOTU AND CHHATRI` — two people speak one line; the truth lists the cue as printed, per ' +
      'the README, but it is not a person and a costume list built on it would invent one. (3) a crowd cue KIDS and ' +
      'an unseen PARADE ANNOUNCER (V.O.). (4) the villain BADAL-BHOOT has a hyphenated name. (5) KETLI has one ' +
      'speech that is a parenthetical plus a sound. (6) `EXT. GALI - LATER` is a real heading with LATER as its ' +
      'time — a new scene. (7) IRIS OUT. as the final transition.',
  });
  await screenplay('o-stress-feature', O_TITLE, O_SCENES, {
    kind: 'feature-length spec, stress script for names and repetition',
    notes:
      'A 40+ page feature built to concentrate naming and repetition hazards. (1) The SAME heading many times: ' +
      "`INT. RAJAN'S TAILORING SHOP - DAY` repeatedly, twice back to back (a time jump), plus the shop at NIGHT, " +
      "the flat's kitchen, the mill gate, Dhanraj's godown and the clinic, each several times. (2) Nesting names " +
      'RAJ, RAJA and RAJAN, often in one scene, plus YOUNG RAJAN and YOUNG ARJUN in two flashback scenes. (3) THE ' +
      'STRANGER is revealed as ARJUN mid-film and cued ARJUN from then on; both are cues as printed (alias ' +
      'resolution is the LLM\'s job, parser-design §7). (4) Titled cues: DR. MEHTA, MRS. KAPOOR, INSPECTOR SAWANT, ' +
      'SETH DHANRAJ; the same people cued once each as DR MEHTA, MRS KAPOOR (O.S) (no full stops, same mechanical ' +
      'name) and SAWANT (a different cue for the same man). (5) GUARD 1 / GUARD 2 and GUARD 2 (CONT\'D). (6) ' +
      'All-caps action lines at the action margin: HEADLIGHTS SWEEP THE GATE., RAJA KILLS THE ENGINE. (followed ' +
      'with no blank line by more action), SILENCE., BLACKOUT., BANG. BANG., THE TORCH FINDS ARJUN., THE LIGHTS ' +
      'COME UP. (7) THE HARD SUPER, three times: `SUPER` typed at the cue margin with the card text at the dialogue ' +
      'margin, exactly the shape of a cue and a speech (how Final Draft users centre a card); not a person, not a ' +
      'speaker. Also a conventional `SUPER: SAPTAPUR, 1998` in the action, and a date MARCH 9, 1998 set at the cue ' +
      'margin with nothing under it. (8) `LATER` alone on a line inside scene 2: not a new scene. (9) Long speeches ' +
      'break across pages with (MORE) and `NAME (CONT\'D)`. Scenes without a trap note are assembled from a fixed ' +
      'line pool by a seeded generator (gen-i-o/script-o.ts); their speakers are named in the running order there.',
  });
}

await main();
