/**
 * Documents family: what arrives on a costume designer's desk around and
 * instead of a feature screenplay.
 *
 *   za-fashion-film      a fashion film in screenplay format (Fountain source, render-a-h layout)
 *   zb-front-matter      five pages of front matter before FADE IN, then six scenes
 *   v-reel-and-youtube   a creator's reel and YouTube plan (NOT a screenplay)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { a, paginate as paginateRows, pagesToText, toFdx as blocksToFdx, toFountain, type Block } from '../gen-i-o/layout.js';
import {
  paginate, plainToPdf, readFountain, sceneSkeleton, toBlocks, toFdx, toText, type PlainOptions, type Row, type TitlePage,
} from '../render-a-h/render.js';
import { FONT_COURIER_NEW, LETTER, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile, type TruthScene } from './lib/truth.js';
import { ZA_FOUNTAIN, ZA_TRUTH } from './script-za.js';
import { ZB_FRONT, ZB_SCENES, ZB_TITLE } from './script-zb.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['za-fashion-film', 'zb-front-matter', 'v-reel-and-youtube'];

// ---------------------------------------------------------------------------
// za
// ---------------------------------------------------------------------------

/** render-a-h's geometry: column N at 1.5in + N * 7.2pt, row R at 1in + R * 12pt, 60 columns. */
const at = (col: number, row: number): { x: number; y: number } => ({ x: 108 + col * 7.2, y: 72 + row * 12 });

/** The title page render-a-h prints (render.ts titleRows), drawn here in an embedded face. */
function titleRuns(t: TitlePage, font: string): TextRun[] {
  const centre = (s: string): number => Math.max(0, Math.floor((60 - s.length) / 2));
  const lines: [number, number, string][] = [
    [18, centre(t.title.toUpperCase()), t.title.toUpperCase()],
    [21, centre(t.credit), t.credit],
    [23, centre(t.author), t.author],
    [46, 0, t.contact],
  ];
  return lines.filter(([, , s]) => s !== '').map(([row, col, text]) => ({ ...at(col, row), text, font }));
}

/** render-a-h pages as PDF pages in one embedded face, page numbers top right from page 2. */
function rowPages(pages: Row[][], title: TitlePage | null, font: string): PdfPage[] {
  const out: PdfPage[] = [];
  if (title !== null) out.push({ size: LETTER, runs: titleRuns(title, font) });
  pages.forEach((rows, i) => {
    const runs: TextRun[] = [];
    if (i > 0) {
      const s = `${i + 1}.`;
      runs.push({ ...at(60 - s.length, -2), text: s, font });
    }
    rows.forEach((row, r) => {
      for (const run of row) runs.push({ ...at(run.col, r), text: run.text, font });
    });
    out.push({ size: LETTER, runs });
  });
  return out;
}

/** The authoring cross-check render-a-h/build.mts runs: the hand-written truth against this renderer's own reading. */
function crossCheck(truth: TruthScene[], skeleton: ReturnType<typeof sceneSkeleton>): string[] {
  const out: string[] = [];
  if (truth.length !== skeleton.length) out.push(`scene count: truth ${truth.length}, source ${skeleton.length}`);
  for (let i = 0; i < Math.min(truth.length, skeleton.length); i += 1) {
    const t = truth[i];
    const s = skeleton[i];
    if (t === undefined || s === undefined) continue;
    if (t.heading !== s.heading) out.push(`#${i + 1} heading: truth "${t.heading ?? 'null'}" source "${s.heading}"`);
    if (t.number !== s.number) out.push(`#${i + 1} number: truth ${t.number ?? 'null'} source ${s.number ?? 'null'}`);
    if (t.speakers.join('|') !== s.speakers.join('|')) out.push(`#${i + 1} speakers: truth [${t.speakers.join(', ')}] source [${s.speakers.join(', ')}]`);
  }
  return out;
}

async function buildZa(): Promise<void> {
  const id = 'za-fashion-film';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const script = readFountain(ZA_FOUNTAIN);
  const title: TitlePage = {
    title: script.title['title'] ?? '', credit: script.title['credit'] ?? '', author: script.title['author'] ?? '',
    contact: script.title['draft date'] ?? '',
  };
  const pages = paginate(toBlocks(script), { rows: 55, shooting: false });
  const text = toText(pages, { title, numbered: false });
  await writeFile(path.join(dir, 'script.fountain'), ZA_FOUNTAIN);
  await writeFile(path.join(dir, 'script.txt'), text);
  await writeFile(path.join(dir, 'script.fdx'), toFdx(script, title));
  await writePdf(rowPages(pages, title, 'cn'), { fonts: { cn: FONT_COURIER_NEW } }, path.join(dir, 'script.pdf'));
  const truth: TruthFile = {
    id, kind: 'fashion film (three minutes), screenplay format', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes: 'THREAD, a three-minute fashion film for an invented label, MAISON KIRMIZ, written in Fountain (source kept in ' +
      'gen-round2/script-za.ts) and laid out by render-a-h. Five scenes. Traps: (1) fashion-film times: GOLDEN HOUR, ' +
      'BLUE HOUR, MAGIC HOUR and CONTINUOUS. (2) studio places: WHITE CYC STUDIO, INFINITY COVE. (3) `INT./EXT. VINTAGE ' +
      'CAR (MOVING) - MAGIC HOUR`. (4) centred chapter cards `CHAPTER I – WARP` (en dash) inside scenes and two centred ' +
      'end cards; not headings, not cues. (5) six all-caps `LOOK 0n — ...` callouts at the action margin (forced with ! ' +
      'in the Fountain), the wardrobe list of the film. (6) two voice-over-only speakers: AMMA (V.O.) is never seen, ' +
      'RENÉE (V.O.) is. (7) six MODELS, MODEL 1 to MODEL 6, of whom only MODEL 3 speaks. (8) the muse RENÉE is cued ' +
      'with a PRECOMPOSED É (U+00C9) in scenes 1 and 4 and a DECOMPOSED one (E + U+0301) in scene 3, as the truth writes ' +
      'it: one printed name, one person, so the roster must hold one RENÉE. (9) the last scene has no speaker. The PDF ' +
      'is set in Courier New (embedded, macOS) because the standard Courier face cannot draw a combining accent.',
    scenes: ZA_TRUTH,
  };
  await writeTruth(ROOT, truth);
  report(id, [...checkPrinted(truth, text), ...crossCheck(truth.scenes, sceneSkeleton(script))], `${truth.scenes.length} scenes, ${pages.length} pages + title`);
}

// ---------------------------------------------------------------------------
// zb
// ---------------------------------------------------------------------------

async function buildZb(): Promise<void> {
  const id = 'zb-front-matter';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const scriptBlocks: Block[] = [a('FADE IN:'), ...ZB_SCENES.flatMap((s) => s.blocks)];
  const scriptPages = paginateRows(scriptBlocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText([...ZB_FRONT, ...scriptPages]);
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  // Fountain and Final Draft carry the front matter (after the title page) as
  // action: one paragraph per printed line, capitals forced with `!`.
  const front: Block[] = ZB_FRONT.slice(1).map((rows) => a(rows.map((r) => r.trim()).filter((r) => r !== '').join('\n')));
  await writeFile(path.join(dir, 'script.fountain'), toFountain(ZB_TITLE, [...front, ...scriptBlocks]));
  await writeFile(path.join(dir, 'script.fdx'), blocksToFdx([...front, ...scriptBlocks]));
  const truth: TruthFile = {
    id, kind: 'period drama with five pages of front matter', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes: 'THE LAST MONSOON: six scenes in an invented Rajput haveli, preceded by FIVE pages of front matter as a ' +
      'script arrives for a costume budget: (1) a title page with a draft date and a registration line; (2) CAST OF ' +
      'CHARACTERS — capitalised names with ages and wardrobe notes at the action margin, three of whom (RAO JASWANT, ' +
      'MUNSHI GIRDHARI, THE POLITICAL AGENT) never appear or speak; (3) a LOCATIONS index in which EVERY LINE IS A ' +
      'SLUGLINE (`INT. SIVAVIV HAVELI - DARBAR HALL`), six lines with nothing between them; (4) a WRITER\'S NOTE with ' +
      'all-caps sentences and a `SETTING:` line; (5) a SYNOPSIS. Then `FADE IN:` and the six scenes, whose headings ' +
      'repeat the index entries with a time added. Truth: the front matter belongs to no scene (README: content before ' +
      'the first heading belongs to no scene), so an index line read as a scene is an extra scene. The Fountain and fdx ' +
      'carry the front matter as action (capitals forced with !), so they test only the scenes.',
    scenes: ZB_SCENES.map(sceneTruth),
  };
  await writeTruth(ROOT, truth);
  report(id, checkPrinted(truth, text), `${truth.scenes.length} scenes, ${ZB_FRONT.length} front pages + ${scriptPages.length} script pages`);
}

// ---------------------------------------------------------------------------
// v
// ---------------------------------------------------------------------------

/** A word-processor page (render-a-h/build.mts WORD_PAGE): Helvetica 11 on 14pt, 1in margins, footer page numbers. */
const WORD_PAGE: PlainOptions = {
  font: 'Helvetica', size: 11, leading: 14, left: 72, top: 72, rowsPerPage: 46, colWidth: 6.1, footerNumbers: true,
};

/** Emoji, with any variation selector. The standard PDF faces cannot draw them; the PDF is printed without. */
const stripEmoji = (s: string): string => s.replace(/\s?\p{Extended_Pictographic}️?/gu, '');

const V_TRUTH: TruthScene[] = [
  { heading: '(0-3s) — HOOK', number: '1', speakers: ['TARA'], omitted: false },
  { heading: '(3-10s) — LOOK 1: CLASSIC NIVI', number: '2', speakers: ['TARA'], omitted: false },
  { heading: '(10-18s) — LOOK 2: DHOTI DRAPE', number: '3', speakers: ['TARA', 'NANI'], omitted: false },
  { heading: '(18-27s) — LOOK 3: PALLU CAPE', number: '4', speakers: ['TARA'], omitted: false },
  { heading: '(27-30s) — END CARD', number: '5', speakers: ['TARA', 'NANI'], omitted: false },
  { heading: '[00:00] INTRO', number: null, speakers: ['TARA', 'NANI'], omitted: false },
  { heading: "[00:45] B-ROLL — NANI'S CUPBOARD", number: null, speakers: ['NANI'], omitted: false },
  { heading: '[01:30] DAY 1 — THE KANJIVARAM', number: null, speakers: ['TARA', 'NANI'], omitted: false },
  { heading: '[03:10] GUEST — THE TAILOR', number: null, speakers: ['TARA', 'MASTER FEBUP'], omitted: false },
  { heading: '[05:20] OUTRO', number: null, speakers: ['TARA', 'NANI'], omitted: false },
];

async function buildV(): Promise<void> {
  const id = 'v-reel-and-youtube';
  const dir = path.join(ROOT, id);
  const source = await readFile(path.join(dir, 'script.txt'), 'utf8');
  await plainToPdf(stripEmoji(source), WORD_PAGE, path.join(dir, 'script.pdf'));
  const truth: TruthFile = {
    id, kind: "creator's content plan: an Instagram reel and a YouTube video", screenplay: false, formats: ['txt', 'pdf'],
    notes: 'NOT A SCREENPLAY. A fashion creator\'s weekly content plan, typed in a notes app and exported: a 30-second ' +
      'vertical REEL in five shots, `SHOT n (a-bs) — LABEL`, then a six-minute YOUTUBE video in five timestamped ' +
      'sections, `[mm:ss] LABEL`. Segments are the shots and the sections: a shot\'s number is printed, a section has ' +
      'none (a timestamp is not a scene number); the heading is the label with `SHOT n` removed, as g does with ' +
      '`SEGMENT n`. speakers = the people each `On screen:` line names. Voices are labelled `TARA (to camera):`, ' +
      '`VO (TARA):`, `NANI (laughing):`, `MASTER FEBUP (guest):`; `Outfit:` lines carry the wardrobe. TRAPS FOR THE ' +
      'SNIFFER: an `@tara.drapes` handle and `#hashtag` lines at the START of a line — the parser\'s sniffFormat calls ' +
      'a file Fountain when ANY line starts with @ # . > ~ = and a non-space, and in Fountain `@` forces a character ' +
      'cue and `#` opens a section. Emoji appear in the text file only; the PDF (render-a-h plainToPdf, Helvetica 11) ' +
      'is printed without them because the standard PDF faces cannot draw them.',
    scenes: V_TRUTH,
  };
  await writeTruth(ROOT, truth);
  report(id, checkPrinted(truth, source), `${V_TRUTH.length} segments`);
}

export async function build(only: Set<string> | null): Promise<void> {
  const want = (id: string): boolean => only === null || only.has(id);
  if (want('za-fashion-film')) await buildZa();
  if (want('zb-front-matter')) await buildZb();
  if (want('v-reel-and-youtube')) await buildV();
}
