/**
 * HOW MANY STORY-DAY BOUNDARIES CAN BE DERIVED, AND HOW MANY CANNOT.
 *
 * ── WHY THIS RUNS BEFORE THE RULE IS WRITTEN ──
 *
 * Story day is a JUDGEMENT — "did they sleep between these two scenes" is not
 * a fact on the page. The design therefore has to know, before it commits to
 * anything, what proportion of transitions the page actually settles. A rule
 * designed from theory would present its guesses with the same confidence as
 * its certainties, which is the one thing a boundary must never do.
 *
 * So this classifies every scene-to-scene transition in a document into
 * exactly one bucket and counts them. No rule is applied; nothing is decided.
 *
 * ── THE BUCKETS ──
 *
 *   NEW-DAY     the page states a jump: "THE NEXT DAY", "TWO WEEKS LATER".
 *               Unambiguous — a new story day starts here.
 *   SAME        the marker means "no time has passed": CONTINUOUS, SAME,
 *               MOMENTS LATER. The parser has already resolved these and set
 *               `timeOfDayInherited`, so this is read, not inferred.
 *   NIGHT-FLIP  DAY -> NIGHT or NIGHT -> DAY with nothing else stated. This is
 *               the interesting one and it is NOT unambiguous: a DAY scene
 *               followed by a NIGHT scene is usually the same story day
 *               (morning to evening), and occasionally the next one.
 *   UNRESOLVED  bare LATER, or a missing time. The parser already refuses to
 *               guess these and warns `unresolved_relative_time`.
 *   NO-CHANGE   same resolved time, nothing stated. Says nothing either way.
 *
 * ── AND WHAT IS DELIBERATELY NOT HERE ──
 *
 * No proposal, no model, no scoring. Counting only. Whether the NIGHT-FLIP
 * bucket should start a story day is exactly the question this measurement
 * exists to inform, and answering it here would be assuming the conclusion.
 *
 * Usage:
 *   npx tsx scripts/story-day-candidates.mts <file|dir>...
 *   npx tsx scripts/story-day-candidates.mts --corpus
 *   npx tsx scripts/story-day-candidates.mts --redact <file>
 *
 * `--redact` prints counts and shapes only, never a slug or a line. Required
 * when the input is a client script: CLAUDE.md forbids real script material in
 * any persisted output, and a measurement report is persisted output.
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { parseScreenplay } from '../packages/screenplay-parser/src/parse.js';
import type { Scene } from '../packages/screenplay-parser/src/types.js';

/** The page stating a jump outright. The only unambiguous new-day signal. */
const NEW_DAY = /\b(?:the\s+)?next\s+(?:day|morning|night|evening|afternoon)\b|\b(?:day|days|week|weeks|month|months|year|years)\s+later\b|\bthat\s+(?:night|evening)\b|\blater\s+that\s+(?:day|night|evening)\b/i;

type Bucket = 'new-day' | 'same' | 'night-flip' | 'unresolved' | 'no-change';

interface Transition {
  index: number;
  bucket: Bucket;
  from: string | null;
  to: string | null;
  raw: string | null;
  inherited: boolean;
}

function classify(previous: Scene, current: Scene): Transition {
  const raw = current.timeOfDayRaw;
  const from = previous.timeOfDay;
  const to = current.timeOfDay;

  // 1. STATED. The writer wrote the jump down; nothing is being inferred.
  if (raw !== null && NEW_DAY.test(raw)) {
    return { index: 0, bucket: 'new-day', from, to, raw, inherited: false };
  }

  // 2. INHERITED. CONTINUOUS / SAME / MOMENTS LATER — the parser resolved it
  //    and said so. No time passed, so no story day can have started.
  if (current.timeOfDayInherited) {
    return { index: 0, bucket: 'same', from, to, raw, inherited: true };
  }

  // 3. UNRESOLVED. Bare LATER, or no time at all. The parser refuses to guess
  //    and this refuses with it.
  if (to === null || from === null) {
    return { index: 0, bucket: 'unresolved', from, to, raw, inherited: false };
  }

  // 4. A NIGHT BOUNDARY WAS CROSSED — which is a change of time, and only
  //    SOMETIMES a change of day.
  if (from !== to && (from === 'NIGHT' || to === 'NIGHT')) {
    return { index: 0, bucket: 'night-flip', from, to, raw, inherited: false };
  }

  return { index: 0, bucket: 'no-change', from, to, raw, inherited: false };
}

/**
 * WHAT `classify` CANNOT EMIT.
 *
 * CLAUDE.md: a measurement of a rule's output must assert the rule's own
 * impossibilities. Every branch below is the negation of a condition `classify`
 * tested before it returned — so a violation means the transitions being
 * classified are not the pairs this file thinks they are.
 *
 * This file has not been caught doing that. The two that HAVE were both
 * comparing a document predecessor where the rule compares something else, and
 * both produced tables that read perfectly well.
 */
function assertImpossibilities(transitions: readonly Transition[]): void {
  for (const t of transitions) {
    const at = `at transition ${t.index}`;
    if (t.bucket === 'night-flip') {
      if (t.from === t.to) {
        throw new Error(`impossible: night-flip ${t.from} -> ${t.to} ${at}; the branch requires from !== to`);
      }
      if (t.from !== 'NIGHT' && t.to !== 'NIGHT') {
        throw new Error(`impossible: night-flip ${t.from} -> ${t.to} ${at} with neither side NIGHT`);
      }
    }
    if (t.bucket === 'new-day' && t.raw === null) {
      throw new Error(`impossible: new-day ${at} with no raw text; the branch tests the raw marker`);
    }
    if (t.bucket === 'same' && !t.inherited) {
      throw new Error(`impossible: same ${at} without timeOfDayInherited`);
    }
    if (t.bucket === 'unresolved' && t.from !== null && t.to !== null) {
      throw new Error(`impossible: unresolved ${at} with both times resolved (${t.from} -> ${t.to})`);
    }
    if (t.bucket === 'no-change' && t.from !== t.to
        && (t.from === 'NIGHT' || t.to === 'NIGHT')) {
      throw new Error(`impossible: no-change ${at} for ${t.from} -> ${t.to}, which is a night-flip`);
    }
  }
}

async function measure(file: string, redact: boolean): Promise<void> {
  const bytes = await readFile(file);
  const parsed = await parseScreenplay(new Uint8Array(bytes));
  const scenes = parsed.scenes;

  const transitions: Transition[] = [];
  for (let i = 1; i < scenes.length; i += 1) {
    const previous = scenes[i - 1];
    const current = scenes[i];
    if (previous === undefined || current === undefined) continue;
    transitions.push({ ...classify(previous, current), index: i });
  }

  assertImpossibilities(transitions);

  const tally = new Map<Bucket, number>();
  for (const t of transitions) tally.set(t.bucket, (tally.get(t.bucket) ?? 0) + 1);

  const label = redact ? `<script ${parsed.scenes.length} scenes>` : path.basename(file);
  process.stdout.write(`\n${label}\n`);
  process.stdout.write(`  scenes ${scenes.length}, transitions ${transitions.length}\n`);
  for (const bucket of ['new-day', 'same', 'night-flip', 'unresolved', 'no-change'] as Bucket[]) {
    const n = tally.get(bucket) ?? 0;
    const pct = transitions.length === 0 ? 0 : Math.round((n / transitions.length) * 1000) / 10;
    process.stdout.write(`  ${bucket.padEnd(11)} ${String(n).padStart(4)}  ${pct}%\n`);
  }

  /*
   * THE SHAPES, because a count does not tell a designer what the ambiguous
   * cases LOOK like — and that is the whole question. Redaction prints the
   * normalised time pair only, never the writer's words.
   */
  const flips = transitions.filter((t) => t.bucket === 'night-flip');
  if (flips.length > 0) {
    const shapes = new Map<string, number>();
    for (const t of flips) {
      const key = redact ? `${t.from} -> ${t.to}` : `${t.from} -> ${t.to} (${t.raw ?? '—'})`;
      shapes.set(key, (shapes.get(key) ?? 0) + 1);
    }
    process.stdout.write('  night-flip shapes:\n');
    for (const [shape, n] of [...shapes].sort((a, b) => b[1] - a[1])) {
      process.stdout.write(`    ${String(n).padStart(3)}  ${shape}\n`);
    }
  }

  /*
   * THE BLIND SPOT, COUNTED. A rule keyed on crossing a night boundary cannot
   * see NIGHT -> NIGHT: two consecutive night scenes are either the same night
   * or two different ones, and the page says nothing either way. Reporting the
   * size of what the rule CANNOT decide is the point of measuring first.
   */
  const same = transitions.filter((t) => t.bucket === 'no-change');
  const nightRuns = same.filter((t) => t.from === 'NIGHT' && t.to === 'NIGHT').length;
  const outOfNight = transitions.filter(
    (t) => t.bucket === 'night-flip' && t.from === 'NIGHT',
  ).length;
  const intoNight = transitions.filter(
    (t) => t.bucket === 'night-flip' && t.to === 'NIGHT',
  ).length;
  process.stdout.write(
    `  out of NIGHT ${outOfNight}  into NIGHT ${intoNight}`
    + `  NIGHT->NIGHT (undecidable) ${nightRuns}\n`,
  );

  const unresolved = transitions.filter((t) => t.bucket === 'unresolved');
  if (unresolved.length > 0) {
    const shapes = new Map<string, number>();
    for (const t of unresolved) {
      shapes.set(t.raw ?? '(no time on the heading)', (shapes.get(t.raw ?? '(no time on the heading)') ?? 0) + 1);
    }
    process.stdout.write('  unresolved shapes:\n');
    for (const [shape, n] of [...shapes].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
      process.stdout.write(`    ${String(n).padStart(3)}  ${redact ? '<marker>' : shape}\n`);
    }
  }
}

const args = process.argv.slice(2);
const redact = args.includes('--redact');
const targets = args.filter((a) => !a.startsWith('--'));

if (args.includes('--corpus')) {
  const dir = path.join(
    path.dirname(new URL(import.meta.url).pathname), '..',
    'packages', 'screenplay-parser', 'test', 'corpus', 'scripts',
  );
  for (const name of (await readdir(dir)).sort()) {
    if (!/\.(txt|fountain|pdf)$/.test(name)) continue;
    try {
      await measure(path.join(dir, name), false);
    } catch (error) {
      process.stdout.write(`\n${name}\n  PARSE FAILED: ${String(error).slice(0, 120)}\n`);
    }
  }
} else if (targets.length === 0) {
  process.stdout.write('usage: story-day-candidates.mts [--redact] <file|dir>... | --corpus\n');
  process.exit(1);
} else {
  for (const target of targets) {
    const s = await stat(target);
    if (s.isDirectory()) {
      for (const name of (await readdir(target)).sort()) {
        if (!/\.(txt|fountain|pdf)$/.test(name)) continue;
        await measure(path.join(target, name), redact);
      }
    } else {
      await measure(target, redact);
    }
  }
}
