/**
 * Generate test/eval/scenes/ from the parser's own output.
 *
 * The INPUT side of the eval is mechanical on purpose: it must be byte-for-byte
 * what the pipeline will hand a model in production, so it is taken from the
 * parser rather than transcribed. The LABEL side is hand-written and is never
 * generated — see the README for why that asymmetry is the whole design.
 *
 * ONLY REWRITES THE FIXTURE-DERIVED SCENES. The six authored scenes in
 * scenes/ are hand-written source of their own and this must never delete or
 * regenerate them — the same asymmetry as the labels, for the same reason.
 *
 *   pnpm --filter @costume/llm eval:build
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseScreenplay } from '@costume/screenplay-parser';
import type { ParseResult } from '@costume/screenplay-parser';

import { SELECTION } from './selection.js';
import type { EvalScene } from '../../src/eval-types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, '..', '..', '..', 'screenplay-parser', 'test', 'corpus', 'scripts');
const SCENES = path.join(HERE, 'scenes');

async function main(): Promise<void> {
  await mkdir(SCENES, { recursive: true });
  const cache = new Map<string, ParseResult>();
  for (const sel of SELECTION) {
    if (!cache.has(sel.file)) {
      const bytes = await readFile(path.join(SCRIPTS, sel.file));
      cache.set(sel.file, await parseScreenplay(new Uint8Array(bytes), {}));
    }
    const result = cache.get(sel.file);
    const scene = result?.scenes[sel.index];
    if (!result || !scene) throw new Error(`${sel.file} has no scene ${sel.index}`);

    const out: EvalScene = {
      id: sel.id,
      input: {
        slug: scene.slug,
        body: result.normalizedText.slice(scene.charStart, scene.charEnd).trim(),
        speakingCharacters: scene.characters.map((c) => ({
          cue: c.cue,
          physicallyPresent: c.physicallyPresent,
        })),
        timeOfDay: scene.timeOfDay,
        pageCount: scene.pageEnd - scene.pageStart + 1,
      },
      source: { kind: 'fixture', fixture: sel.file, sceneIndex: sel.index, why: sel.why },
    };
    await writeFile(path.join(SCENES, `${sel.id}.json`), `${JSON.stringify(out, null, 2)}\n`);
  }
  process.stdout.write(`Wrote ${SELECTION.length} scenes to test/eval/scenes/\n`);
}

await main();
