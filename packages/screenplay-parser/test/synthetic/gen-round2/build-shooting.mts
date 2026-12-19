/**
 * Production-format family: scripts as they look once a show is shooting.
 *
 *   r-revised-shooting-script        scenes 40-44 with revision colours, asterisks and page 22A    fountain, fdx, pdf, txt
 *   r2-shooting-script-left-numbers  the same pages unrevised, scene numbers in the LEFT margin only  pdf, txt
 *   u-multicam-sitcom                a multi-camera sitcom episode                                   fdx, pdf, txt
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { a, d, h, p, toFdx as blocksToFdx, wrap, type Block, type Part } from '../gen-i-o/layout.js';
import { paginate, readFountain, sceneSkeleton, toBlocks, toFdx, type Row, type Run } from '../render-a-h/render.js';
import { LETTER, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { checkPrinted, report, writeTruth, type TruthFile, type TruthScene } from './lib/truth.js';
import { R_FOUNTAIN, R_REVISED } from './script-r.js';
import { U_SCENES, U_TITLE, type UScene } from './script-u.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['r-revised-shooting-script', 'r2-shooting-script-left-numbers', 'u-multicam-sitcom'];

/** render-a-h geometry: column N at 1.5in + N * 7.2pt; scene numbers at columns -6 and 61. */
const X = (col: number): number => 108 + col * 7.2;
const Y = (row: number): number => 72 + row * 12;
const NUM_RIGHT = 61;
/** The revision asterisk column, right of the right-hand scene number. */
const STAR = 66;

/** A text row from runs; `shift` moves column -6 (the left number) to column 0. */
function line(row: Row, shift: number): string {
  let s = '';
  for (const run of [...row].sort((x, y) => x.col - y.col)) {
    const col = run.col + shift;
    if (s.length < col) s = s.padEnd(col);
    else if (s.length > 0) s += ' ';
    s += run.text;
  }
  return s;
}

const R_TRUTH: TruthScene[] = [
  { heading: 'INT. SHANTI MILL - WEAVING SHED - NIGHT', number: '40', speakers: ['ANNA', 'KAMALA'], omitted: false },
  { heading: 'EXT. SHANTI MILL - GATE - NIGHT', number: '41', speakers: ['DESAI', 'CHOWKIDAR'], omitted: false },
  { heading: 'EXT. SHANTI MILL - GATE - LATER', number: '41A', speakers: ['KAMALA', 'DESAI'], omitted: false },
  { heading: 'OMITTED', number: '42', speakers: [], omitted: true },
  { heading: 'INT. UNION OFFICE - NIGHT', number: '43', speakers: ['PINTO', 'DESAI'], omitted: false },
  { heading: 'INT. UNION OFFICE - BACK ROOM - NIGHT', number: '43A', speakers: ['VIMIB', 'DESAI'], omitted: false },
  { heading: 'EXT. UNION OFFICE - ALLEY - NIGHT', number: '43B', speakers: ['KAMALA', 'VIMIB'], omitted: false },
  { heading: "INT. CHAWL - DESAI'S ROOM - DAWN", number: '44', speakers: ['KAMALA', 'DESAI'], omitted: false },
];

const R_TITLE_ROWS: Row[] = (() => {
  const rows: Row[] = Array.from({ length: 50 }, () => []);
  const centre = (s: string): Run => ({ col: Math.max(0, Math.floor((60 - s.length) / 2)), text: s });
  rows[16] = [centre('LOOM STRIKE')];
  rows[18] = [centre('Shooting script')];
  rows[20] = [centre('Placeholder Writer')];
  rows[38] = [{ col: 0, text: 'REVISIONS' }];
  rows[39] = [{ col: 0, text: 'White      12/01/26   Full script' }];
  rows[40] = [{ col: 0, text: 'Blue       12/14/26   Pages 22, 22A, 24' }];
  rows[41] = [{ col: 0, text: 'Pink       12/18/26   Pages 22A, 23' }];
  return rows;
})();

interface RPage {
  label: string;
  header: string | null;
  rows: Row[];
}

/** Production pages: labels 21, 22, 22A, 23 ...; a colour header and asterisks where a revised phrase sits. */
function revise(pages: Row[][]): RPage[] {
  return pages.map((rows, i) => {
    const label = i < 2 ? String(21 + i) : i === 2 ? '22A' : String(21 + i - 1);
    let colour: 'BLUE' | 'PINK' | null = null;
    const marked = rows.map((row) => {
      const hit = R_REVISED.find((r) => row.some((run) => run.text.includes(r.snippet)));
      if (hit === undefined) return row;
      if (colour !== 'PINK') colour = hit.colour;
      return [...row, { col: STAR, text: '*' }];
    });
    const header = colour === null ? null : colour === 'PINK' ? 'PINK REVISION – 12/18/26' : 'BLUE REVISION – 12/14/26';
    return { label, header, rows: marked };
  });
}

function rText(title: Row[], pages: RPage[]): string {
  const out: string[] = [title.map((r) => line(r, 6)).join('\n').replace(/\n+$/, '')];
  for (const pg of pages) {
    const head: Row = [{ col: 60 - (pg.label.length + 1), text: `${pg.label}.` }];
    if (pg.header !== null) head.unshift({ col: 0, text: pg.header });
    out.push([line(head, 6), '', ...pg.rows.map((r) => line(r, 6))].join('\n'));
  }
  return `${out.join('\n\f\n')}\n`;
}

function rPdf(title: Row[], pages: RPage[]): PdfPage[] {
  const runs = (rows: Row[]): TextRun[] => rows.flatMap((row, r) => row.map((run) => ({ x: X(run.col), y: Y(r), text: run.text })));
  return [
    { size: LETTER, runs: runs(title) },
    ...pages.map((pg) => ({
      size: LETTER,
      runs: [
        ...(pg.header === null ? [] : [{ x: X(0), y: Y(-2), text: pg.header }]),
        { x: X(60 - (pg.label.length + 1)), y: Y(-2), text: `${pg.label}.` },
        ...runs(pg.rows),
      ],
    })),
  ];
}

function skeletonCheck(truth: TruthScene[], skeleton: ReturnType<typeof sceneSkeleton>): string[] {
  const out: string[] = [];
  if (truth.length !== skeleton.length) out.push(`scene count: truth ${truth.length}, source ${skeleton.length}`);
  truth.forEach((t, i) => {
    const s = skeleton[i];
    if (s === undefined) return;
    if (t.heading !== s.heading) out.push(`#${i + 1} heading: truth "${t.heading ?? 'null'}" source "${s.heading}"`);
    if (t.number !== s.number) out.push(`#${i + 1} number: truth ${t.number ?? 'null'} source ${s.number ?? 'null'}`);
    if (t.speakers.join('|') !== s.speakers.join('|')) out.push(`#${i + 1} speakers: truth [${t.speakers.join(', ')}] source [${s.speakers.join(', ')}]`);
  });
  return out;
}

async function buildR(only: Set<string> | null): Promise<void> {
  const script = readFountain(R_FOUNTAIN);
  const pages = paginate(toBlocks(script), { rows: 52, shooting: true });
  const problems = skeletonCheck(R_TRUTH, sceneSkeleton(script));
  const SHARED =
    'LOOM STRIKE: an excerpt of a locked shooting script, scenes 40 to 44 of an invented 1970s mill drama, starting at ' +
    'printed page 21. Locked numbers in BOTH margins on every heading, an inserted 41A, 42 OMITTED (a scene that holds ' +
    'its number), inserted 43A and 43B, shooting-script furniture across mid-scene page breaks ((CONTINUED) at the foot, ' +
    '`41    CONTINUED:    41` at the head) and a long speech broken with (MORE) / ANNA (CONT\'D). A title page with a ' +
    'REVISIONS list sits before scene 40 and belongs to no scene. Source: the white draft in Fountain, ' +
    'gen-round2/script-r.ts. ';

  if (only === null || only.has('r-revised-shooting-script')) {
    const id = 'r-revised-shooting-script';
    const dir = path.join(ROOT, id);
    await mkdir(dir, { recursive: true });
    const revised = revise(pages);
    const text = rText(R_TITLE_ROWS, revised);
    await writeFile(path.join(dir, 'script.fountain'), R_FOUNTAIN);
    await writeFile(path.join(dir, 'script.txt'), text);
    await writeFile(path.join(dir, 'script.fdx'), toFdx(script, { title: 'LOOM STRIKE', credit: 'Shooting script', author: 'Placeholder Writer', contact: '' }));
    await writePdf(rPdf(R_TITLE_ROWS, revised), {}, path.join(dir, 'script.pdf'));
    const truth: TruthFile = {
      id, kind: 'locked shooting script excerpt with blue and pink revisions', screenplay: true,
      formats: ['fountain', 'fdx', 'pdf', 'txt'],
      notes: SHARED + 'REVISED as the production office issues it (txt and pdf): page labels 21, 22, 22A, 23, 24 ... — an ' +
        'inserted PAGE 22A beside scene numbers 41A/43A/43B; a colour header `BLUE REVISION – 12/14/26` or `PINK REVISION ' +
        '– 12/18/26` at the top left of each revised page, on the same baseline as the page label; an asterisk `*` in the ' +
        'right margin, beyond the right-hand scene number, on every changed line. Header, label and asterisk are page ' +
        'furniture and revision marks: none is a heading, a cue or dialogue. The fountain and fdx are the white draft ' +
        '(the fdx carries Number= on each heading) and test the numbering alone.',
      scenes: R_TRUTH,
    };
    await writeTruth(ROOT, truth);
    report(id, [...problems, ...checkPrinted(truth, text)], `${R_TRUTH.length} scenes, ${revised.length} pages from 21`);
  }

  if (only === null || only.has('r2-shooting-script-left-numbers')) {
    const id = 'r2-shooting-script-left-numbers';
    const dir = path.join(ROOT, id);
    await mkdir(dir, { recursive: true });
    // Unrevised, and the right-hand numbers removed: the number is in the LEFT margin only.
    const plain: RPage[] = pages.map((rows, i) => ({
      label: String(21 + i), header: null, rows: rows.map((row) => row.filter((run) => run.col !== NUM_RIGHT)),
    }));
    const text = rText(R_TITLE_ROWS, plain);
    await writeFile(path.join(dir, 'script.txt'), text);
    await writePdf(rPdf(R_TITLE_ROWS, plain), {}, path.join(dir, 'script.pdf'));
    const truth: TruthFile = {
      id, kind: 'locked shooting script excerpt, scene numbers in the left margin only', screenplay: true, formats: ['pdf', 'txt'],
      notes: SHARED + 'UNREVISED, and printed with the scene number in the LEFT margin only — as many word-processor ' +
        'templates and some Indian production offices print it: no right-hand number on any heading or CONTINUED line, ' +
        'page labels 21, 22, 23 ... with no colour header and no asterisks. Same scenes, same numbers, same speakers as ' +
        'r-revised-shooting-script.',
      scenes: R_TRUTH,
    };
    await writeTruth(ROOT, truth);
    report(id, [...problems, ...checkPrinted(truth, text)], `${R_TRUTH.length} scenes, ${plain.length} pages from 21`);
  }
}

// ---------------------------------------------------------------------------
// u — multi-camera sitcom
// ---------------------------------------------------------------------------

type URow = { text: string; col: number; underline?: boolean };

const U_BODY_ROWS = 50;
const centreCol = (s: string): number => Math.max(0, Math.floor((60 - s.length) / 2));

/** One scene's pages: a fresh page per scene, double-spaced dialogue, (MORE) / (CONT'D) across a break. */
function uScenePages(sc: UScene): URow[][] {
  const pages: URow[][] = [];
  let page: URow[] = [];
  let speaking: string | null = null;
  const push = (r: URow | null): void => {
    if (page.length >= U_BODY_ROWS) {
      if (speaking !== null) page.push({ col: 22, text: '(MORE)' });
      pages.push(page);
      page = speaking !== null ? [{ col: 22, text: `${speaking} (CONT'D)` }] : [];
    }
    page.push(r ?? { col: 0, text: '' });
  };
  if (sc.section !== null) push({ col: centreCol(sc.section), text: sc.section, underline: true }), push(null);
  push({ col: centreCol(`SCENE ${sc.letter}`), text: `SCENE ${sc.letter}`, underline: true });
  push(null);
  push({ col: 0, text: sc.heading, underline: true });
  push({ col: 0, text: `(${sc.cast.join(', ')})` });
  push(null);
  for (const item of sc.items) {
    if ('action' in item) {
      for (const w of wrap(item.action, 60)) push({ col: 0, text: w });
      push(null);
      continue;
    }
    push({ col: 22, text: item.cue });
    speaking = item.cue;
    for (const l of item.lines) {
      if (typeof l === 'string') for (const w of wrap(l, 35)) push({ col: 10, text: w }), push(null);
      else for (const w of wrap(l.paren, 26)) push({ col: 15, text: w });
    }
    speaking = null;
    if ((page[page.length - 1]?.text ?? '') !== '') push(null);
  }
  if (sc.after !== undefined) push(null), push({ col: centreCol(sc.after), text: sc.after, underline: true });
  if (page.length > 0) pages.push(page);
  return pages;
}

async function buildU(): Promise<void> {
  const id = 'u-multicam-sitcom';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const scenePages: { letter: string; rows: URow[] }[] = U_SCENES.flatMap((sc) => uScenePages(sc).map((rows) => ({ letter: sc.letter, rows })));
  const titleRows: URow[] = [
    ...new Array<URow>(16).fill({ col: 0, text: '' }),
    ...U_TITLE.flatMap((t): URow[] => [{ col: centreCol(t), text: t }, { col: 0, text: '' }]),
  ];
  // Page furniture as a multi-camera script prints it: the page number top right, the scene letter under it.
  const furniture = (n: number, letter: string): URow[] => [
    { col: 60 - `${n}.`.length, text: `${n}.` },
    { col: 60 - `(${letter})`.length, text: `(${letter})` },
  ];
  const rowText = (r: URow): string => (r.text === '' ? '' : `${' '.repeat(r.col)}${r.text}`);
  const text = `${[
    titleRows.map(rowText).join('\n').replace(/\n+$/, ''),
    ...scenePages.map((pg, i) => [...furniture(i + 1, pg.letter).map(rowText), '', ...pg.rows.map(rowText)].join('\n')),
  ].join('\n\f\n')}\n`;
  await writeFile(path.join(dir, 'script.txt'), text);
  const toRuns = (rows: URow[], first: number): TextRun[] =>
    rows.flatMap((r, i) => (r.text === '' ? [] : [{ x: X(r.col), y: Y(first + i), text: r.text, ...(r.underline === true ? { underline: true } : {}) }]));
  await writePdf([
    { size: LETTER, runs: toRuns(titleRows, 0) },
    ...scenePages.map((pg, i) => ({ size: LETTER, runs: [...toRuns(furniture(i + 1, pg.letter), -2), ...toRuns(pg.rows, 1)] })),
  ], {}, path.join(dir, 'script.pdf'));
  // Final Draft: the same elements, declared.
  const blocks: Block[] = U_SCENES.flatMap((sc) => [
    ...(sc.section === null ? [] : [a(sc.section)]),
    a(`SCENE ${sc.letter}`),
    h(sc.heading),
    a(`(${sc.cast.join(', ')})`),
    ...sc.items.map((it): Block => ('action' in it ? a(it.action) : d(it.cue, ...it.lines.map((l): Part => (typeof l === 'string' ? l : p(l.paren)))))),
    ...(sc.after === undefined ? [] : [a(sc.after)]),
  ]);
  await writeFile(path.join(dir, 'script.fdx'), blocksToFdx(blocks));
  const scenes: TruthScene[] = U_SCENES.map((sc) => {
    const speakers: string[] = [];
    for (const it of sc.items) if (!('action' in it) && !speakers.includes(it.cue)) speakers.push(it.cue);
    return { heading: sc.heading, number: sc.letter, speakers, omitted: false };
  });
  const truth: TruthFile = {
    id, kind: 'multi-camera sitcom episode (US layout)', screenplay: true, formats: ['fdx', 'pdf', 'txt'],
    notes: 'ALTERATIONS, "The Lehenga Situation": one episode of an invented multi-camera sitcom in the US multi-camera ' +
      'layout (our reading of the common convention, not any one show\'s): COLD OPEN, ACT ONE, END OF ACT ONE, TAG, ' +
      'centred and underlined; every scene on a NEW PAGE under a centred, underlined `SCENE B` line — the letter is the ' +
      'scene\'s printed number (README: a `SCENE n` keyword line above the heading carries its number); the slugline ' +
      'underlined, with a day marker `(DAY 1)` / `(NIGHT 1)` that is part of the slug as printed; the scene\'s cast in ' +
      'brackets on the line under the heading, `(MEERA, RAVI, DADI)` — a list, not a parenthetical and not a cue; ALL ' +
      'ACTION IN CAPITALS, including character names; dialogue DOUBLE-SPACED (a blank line after every dialogue line); ' +
      'a page number top right with the scene letter `(B)` under it; (MORE) / (CONT\'D) where a speech crosses a page. ' +
      'DADI (from off) is cued with a parenthetical, not an extension. The fdx declares the same elements (act and ' +
      'scene lines and the cast line as Action).',
    scenes,
  };
  await writeTruth(ROOT, truth);
  report(id, checkPrinted(truth, text), `${scenes.length} scenes, ${scenePages.length} pages + title`);
}

export async function build(only: Set<string> | null): Promise<void> {
  if (only === null || only.has('r-revised-shooting-script') || only.has('r2-shooting-script-left-numbers')) await buildR(only);
  if (only === null || only.has('u-multicam-sitcom')) await buildU();
}
