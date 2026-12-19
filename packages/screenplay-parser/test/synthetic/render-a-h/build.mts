/**
 * Render synthetic scripts a-h from their hand-written sources.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/render-a-h/build.mts [id...]
 *
 * A Fountain source becomes script.pdf, script.txt and script.fdx beside it. A
 * plain-document source (script.txt — a word-processor run-of-show, a song
 * sheet) becomes script.pdf only. Output is deterministic: pinned PDF metadata,
 * no clock, no randomness, so a re-render is byte-identical.
 *
 * It then cross-checks each hand-written truth.json against THIS renderer's own
 * reading of the source — headings, numbers and cues per scene. That is an
 * authoring check on the truth (a typo, a forgotten cue), never a comparison
 * with the parser, and it never writes the truth file.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  paginate, plainToPdf, readFountain, sceneSkeleton, toBlocks, toFdx, toPdf, toText,
  type PlainOptions, type TitlePage,
} from './render.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

type Spec =
  | { id: string; source: 'fountain'; shooting: boolean }
  | { id: string; source: 'txt'; plain: PlainOptions };

/** A word-processor page: Helvetica 11 on 14pt leading, 1in margins, page number in the footer. */
const WORD_PAGE: PlainOptions = {
  font: 'Helvetica', size: 11, leading: 14, left: 72, top: 72, rowsPerPage: 46, colWidth: 6.1, footerNumbers: true,
};

const SCRIPTS: Spec[] = [
  { id: 'a-action-thriller', source: 'fountain', shooting: false },
  { id: 'b-bollywood-hinglish', source: 'fountain', shooting: false },
  { id: 'c-web-series-episode', source: 'fountain', shooting: false },
  { id: 'd-shooting-script', source: 'fountain', shooting: true },
  { id: 'e-dual-intercut-montage', source: 'fountain', shooting: false },
  { id: 'f-daily-soap', source: 'txt', plain: WORD_PAGE },
  { id: 'g-music-video', source: 'txt', plain: WORD_PAGE },
  { id: 'h-concert-run-of-show', source: 'txt', plain: WORD_PAGE },
];

function titlePage(keys: Record<string, string>): TitlePage | null {
  const title = keys['title'];
  if (title === undefined) return null;
  return {
    title,
    credit: keys['credit'] ?? 'written by',
    author: keys['author'] ?? '',
    contact: (keys['contact'] ?? '').split('\n')[0] ?? '',
  };
}

interface TruthScene { heading: string | null; number: string | null; speakers: string[] }

async function crossCheck(id: string, skeleton: ReturnType<typeof sceneSkeleton>): Promise<string[]> {
  const raw = JSON.parse(await readFile(path.join(ROOT, id, 'truth.json'), 'utf8')) as { scenes: TruthScene[] };
  const out: string[] = [];
  if (raw.scenes.length !== skeleton.length) out.push(`scene count: truth ${raw.scenes.length}, source ${skeleton.length}`);
  for (let i = 0; i < Math.max(raw.scenes.length, skeleton.length); i += 1) {
    const t = raw.scenes[i];
    const s = skeleton[i];
    if (!t || !s) continue;
    if (t.heading !== s.heading) out.push(`#${i + 1} heading: truth "${t.heading ?? 'null'}" source "${s.heading}"`);
    if (t.number !== s.number) out.push(`#${i + 1} number: truth ${t.number ?? 'null'} source ${s.number ?? 'null'}`);
    if (t.speakers.join('|') !== s.speakers.join('|')) out.push(`#${i + 1} speakers: truth [${t.speakers.join(', ')}] source [${s.speakers.join(', ')}]`);
  }
  return out;
}

async function build(spec: Spec): Promise<void> {
  const dir = path.join(ROOT, spec.id);
  if (spec.source === 'txt') {
    const source = await readFile(path.join(dir, 'script.txt'), 'utf8');
    await plainToPdf(source, spec.plain, path.join(dir, 'script.pdf'));
    process.stdout.write(`${spec.id}: script.pdf (plain document)\n`);
    return;
  }
  const source = await readFile(path.join(dir, 'script.fountain'), 'utf8');
  const script = readFountain(source);
  const title = titlePage(script.title);
  const numbered = script.elements.some((e) => e.t === 'heading' && e.number !== null);
  const pages = paginate(toBlocks(script), { rows: 55, shooting: spec.shooting });
  await toPdf(pages, { title, numbered }, path.join(dir, 'script.pdf'));
  await writeFile(path.join(dir, 'script.txt'), toText(pages, { title, numbered }));
  await writeFile(path.join(dir, 'script.fdx'), toFdx(script, title));
  const problems = await crossCheck(spec.id, sceneSkeleton(script));
  process.stdout.write(
    `${spec.id}: ${pages.length} pages${title === null ? '' : ' + title page'}; truth vs source: ` +
      `${problems.length === 0 ? 'agree' : `${problems.length} DISAGREEMENT(S)`}\n`,
  );
  for (const p of problems) process.stdout.write(`    ${p}\n`);
}

const wanted = process.argv.slice(2);
for (const id of wanted) if (!SCRIPTS.some((s) => s.id === id)) throw new Error(`unknown script ${id}`);
for (const spec of SCRIPTS) {
  if (wanted.length > 0 && !wanted.includes(spec.id)) continue;
  await build(spec);
}
