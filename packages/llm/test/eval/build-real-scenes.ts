/**
 * Build the REAL cohort from a screenplay that lives OUTSIDE the repo.
 *
 *   pnpm --filter @costume/llm eval:build-real -- ~/costume-scripts/foo.pdf
 *
 * THE PATH IS A PARAMETER AND THE FILE IS NEVER COPIED IN. Real scripts are
 * under NDA and were deliberately moved out of the repo tree; reading them
 * where they live is the only arrangement where a stray `git add -A` cannot
 * commit one.
 *
 * What IS written is pseudonymised scene JSON into test/eval/real/, which is
 * gitignored. This script verifies that with git check-ignore before writing a
 * single byte, and refuses if the rule is missing — a check that runs after the
 * write is a check that has already lost.
 */
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { parseScreenplay } from '@costume/screenplay-parser';

import {
  applyPseudonyms,
  harvestNames,
  newPseudonymMap,
  pseudonymPerson,
  pseudonymPlace,
} from '../../src/pseudonymise.js';
import type { EvalScene } from '../../src/eval-types.js';

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REAL_DIR = path.join(HERE, 'real');
const REPO_ROOT = path.join(HERE, '..', '..', '..', '..');

/** How many scenes, and how they are spread. */
const TARGET = 25;

/**
 * Refuse to write unless git says the destination is ignored.
 *
 * Ordering is the whole point: verify, then write. Reversed, the first run of a
 * misconfigured checkout has already put an NDA extract in the working tree.
 */
async function assertIgnored(): Promise<void> {
  const probe = path.join(REAL_DIR, '.ignore-probe');
  await mkdir(REAL_DIR, { recursive: true });
  await writeFile(probe, 'probe\n');
  try {
    await execFileAsync('git', ['check-ignore', '-q', probe], { cwd: REPO_ROOT });
  } catch {
    throw new Error(
      `REFUSING TO WRITE: ${REAL_DIR} is not gitignored.\n` +
        'Add a rule for packages/llm/test/eval/real/* before running this.',
    );
  } finally {
    await execFileAsync('rm', ['-f', probe]);
  }
}

/**
 * Sample ACROSS the film, not from the front.
 *
 * Mood distribution shifts by act — setup is quieter than the third act — so
 * the first 25 scenes of a feature are a biased sample of its moods. Taking an
 * even stride across all 84 gives early, middle and late in proportion.
 */
function sampleAcross<T>(items: T[], count: number): { item: T; index: number }[] {
  if (items.length <= count) return items.map((item, index) => ({ item, index }));
  const stride = items.length / count;
  const out: { item: T; index: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const index = Math.min(items.length - 1, Math.floor(i * stride + stride / 2));
    const item = items[index];
    if (item !== undefined) out.push({ item, index });
  }
  return out;
}

async function main(): Promise<void> {
  const scriptPath = process.argv[2];
  if (scriptPath === undefined) {
    process.stderr.write(
      'usage: eval:build-real <path-to-script>\n' +
        '  The path is a parameter on purpose. Real scripts live outside the repo\n' +
        '  and are read where they are, never copied in.\n',
    );
    process.exitCode = 1;
    return;
  }

  await assertIgnored();

  const bytes = await readFile(scriptPath);
  const result = await parseScreenplay(new Uint8Array(bytes), {});
  process.stdout.write(
    `Parsed ${result.scenes.length} scenes from ${path.basename(scriptPath)} ` +
      `(${result.pageCount} pages, style ${result.profile.style})\n`,
  );

  // Build the pseudonym map from the WHOLE script, not from the sample, so a
  // character keeps one identity even across scenes that were not selected.
  const map = newPseudonymMap();
  for (const scene of result.scenes) {
    for (const character of scene.characters) pseudonymPerson(character.cue, map);
    for (const part of scene.locationParts) pseudonymPlace(part, map);
  }
  // Cues and locations are not enough: a surname that appears only in action
  // prose is invisible to a roster-driven map, and one leaked on the first run.
  harvestNames(result.normalizedText, map);

  const sampled = sampleAcross(result.scenes, TARGET);
  await mkdir(REAL_DIR, { recursive: true });

  for (const { item: scene, index } of sampled) {
    const body = result.normalizedText.slice(scene.charStart, scene.charEnd).trim();
    const third = index < result.scenes.length / 3
      ? 'early'
      : index < (result.scenes.length * 2) / 3
        ? 'middle'
        : 'late';
    const out: EvalScene = {
      id: `real-${String(index).padStart(3, '0')}`,
      input: {
        slug: applyPseudonyms(scene.slug, map),
        body: applyPseudonyms(body, map),
        speakingCharacters: scene.characters.map((c) => ({
          cue: applyPseudonyms(c.cue, map),
          physicallyPresent: c.physicallyPresent,
        })),
        timeOfDay: scene.timeOfDay,
        pageCount: scene.pageEnd - scene.pageStart + 1,
      },
      source: {
        kind: 'real',
        why: `Scene ${index + 1} of ${result.scenes.length} (${third} in the film). ` +
          'Pseudonymised; prose otherwise untouched.',
      },
    };
    await writeFile(path.join(REAL_DIR, `${out.id}.json`), `${JSON.stringify(out, null, 2)}\n`);
  }

  process.stdout.write(
    `Wrote ${sampled.length} pseudonymised scenes to test/eval/real/ (gitignored).\n` +
      `Distribution: ${['early', 'middle', 'late'].map((t) => {
        const n = sampled.filter(({ index }) =>
          (t === 'early' && index < result.scenes.length / 3) ||
          (t === 'middle' && index >= result.scenes.length / 3 && index < (result.scenes.length * 2) / 3) ||
          (t === 'late' && index >= (result.scenes.length * 2) / 3)).length;
        return `${t} ${n}`;
      }).join(', ')}\n` +
      'Labels are NOT generated. Draft them by hand into test/eval/real-labels/.\n',
  );
}

await main();
