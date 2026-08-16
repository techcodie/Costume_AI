/**
 * THE BLIND LABELLER, pointed at the scenes the model DECLINED.
 *
 *   pnpm label-moods                    20 declined scenes, random order
 *   pnpm label-moods --count 30
 *   pnpm label-moods --script SCRIPT-A
 *   pnpm label-moods --assigned         the other subset, as a control
 *   pnpm label-moods --report           re-print the analysis, ask nothing
 *
 * ── THE QUESTION THIS ANSWERS, AND WHY A RANDOM SAMPLE CANNOT ──
 *
 * The model declined a mood on 27% and 25% of two real scripts. Two
 * explanations, opposite fixes:
 *
 *   the seven-value taxonomy has GAPS      -> add or redraw a mood
 *   screenplays really are like that       -> nothing to fix; 27% is the answer
 *
 * A random sample cannot separate them, because it is dominated by scenes the
 * model DID label and those tell you nothing about the declines. So the sample
 * is the declined subset itself: on exactly these scenes, would a human assign
 * a mood?
 *
 * ── AND A SEVEN-WAY CHOICE CANNOT SEPARATE THEM EITHER ──
 *
 * This is the part that matters and it is not obvious. If a reviewer is offered
 * only the seven tags plus "no mood", every answer is forced into the existing
 * taxonomy — which is the thing under test. A reviewer who feels none of the
 * seven fits will pick the nearest one, and the result reads as "the model was
 * wrong" when it is really "the vocabulary is short a word".
 *
 * So there is an eighth option: NONE OF THESE FIT, followed by a free-text
 * prompt for the word they actually wanted. Those answers are the gap
 * evidence. Everything else is a disagreement about a scene.
 *
 * ── BLIND MEANS BLIND ──
 *
 * The model's answer for a scene is never fetched into the prompting path and
 * never printed before an answer is recorded. Seeing "the model declined"
 * before choosing is an anchor, and an anchored review is worth less than no
 * review because it looks like evidence. Model answers are joined back in only
 * when the report is computed, after every answer is on disk.
 *
 * Answers are appended to scripts/.mood-review.jsonl (gitignored) so an
 * interrupted session is not lost and a second session adds to the first.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import postgres from 'postgres';
import { MOOD_TAGS, type MoodTag } from '@costume/llm';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ANSWERS = path.join(HERE, '.mood-review.jsonl');
const PORT = process.env['POSTGRES_PORT'] ?? '5432';
const URL = process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;

/**
 * The glosses shown to the reviewer, VERBATIM from the prompt the MODEL was
 * given — so the human and the model answer the same question. A reviewer
 * working from a different definition of `peaceful` produces a disagreement
 * about vocabulary dressed as a disagreement about the scene.
 */
const GLOSS: Record<MoodTag, string> = {
  intense: 'the real thing has been said out loud',
  tense: 'the real thing is still under the table',
  action: 'physical urgency',
  romantic: 'intimacy, attraction, longing',
  peaceful: 'genuinely settled — NOT merely uneventful',
  melancholic: 'grief, loss, resignation, aftermath',
  laughter: 'comedy, warmth, levity',
};

/**
 * Derived from MOOD_TAGS, never re-typed.
 *
 * The set is closed and defined once, in packages/llm/src/eval-types.ts. A
 * hand-copied list here would silently stop offering a tag the moment one was
 * added — and this tool exists to find out whether the set needs changing, so
 * it must not be able to disagree with the set about what the set is. GLOSS is
 * exhaustive by type, so adding a tag is a compile error until it has a gloss.
 */
const MOODS = MOOD_TAGS.map((tag, i) => [String(i + 1), tag, GLOSS[tag]] as const);

interface Answer {
  sceneId: string;
  script: string;
  slug: string;
  /** One of the seven, or 'none' (no mood here), or 'gap'. */
  choice: string;
  /** Only when choice is 'gap': the word the reviewer actually wanted. */
  wantedWord: string | null;
  at: string;
}

function readAnswers(): Answer[] {
  if (!existsSync(ANSWERS)) return [];
  return readFileSync(ANSWERS, 'utf8').split('\n')
    .filter((l) => l.trim() !== '')
    .flatMap((l) => { try { return [JSON.parse(l) as Answer]; } catch { return []; } });
}

function parseArgs(argv: string[]) {
  const o = { count: 20, script: null as string | null, assigned: false, report: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--count') o.count = Number(argv[++i] ?? '20');
    else if (a === '--script') o.script = argv[++i] ?? null;
    else if (a === '--assigned') o.assigned = true;
    else if (a === '--report') o.report = true;
    else if (a === '-h' || a === '--help') o.help = true;
  }
  return o;
}

const USAGE = `pnpm label-moods [options]

  --count <n>     how many scenes to review (default 20)
  --script <s>    filter by filename or id (substring)
  --assigned      review scenes the model DID label, as a control
  --report        re-print the analysis over existing answers, ask nothing

Answers append to scripts/.mood-review.jsonl. Re-running skips scenes you
have already answered.`;

interface SceneRow {
  scene_id: string; filename: string | null; slug: string; time_of_day: string | null;
  body: string; page_start: number | null;
}

/**
 * Compute the finding.
 *
 * Model answers are joined in HERE and nowhere earlier — see the header. The
 * headline is not an agreement rate: it is whether a human, unprompted, finds
 * a mood in the scenes the model said had none.
 */
async function report(sql: postgres.Sql): Promise<void> {
  const answers = readAnswers();
  if (answers.length === 0) {
    process.stdout.write('\nNo answers recorded yet.\n\n');
    return;
  }
  const ids = answers.map((a) => a.sceneId);
  const model = await sql<{ scene_id: string; mood_tag: string | null; mood_declined: boolean }[]>`
    select scene_id, mood_tag, mood_declined from scene_analyses
    where is_current and scene_id in ${sql(ids)}`;
  const byId = new Map(model.map((m) => [m.scene_id, m]));

  const onDeclined = answers.filter((a) => byId.get(a.sceneId)?.mood_declined === true);
  const humanFound = onDeclined.filter((a) => a.choice !== 'none');
  const gaps = answers.filter((a) => a.choice === 'gap');

  process.stdout.write(`\n${'='.repeat(66)}\nMOOD REVIEW — ${answers.length} scene(s) answered\n${'='.repeat(66)}\n\n`);

  process.stdout.write(`ON SCENES THE MODEL DECLINED  (${onDeclined.length} reviewed)\n`);
  if (onDeclined.length === 0) {
    process.stdout.write('  none reviewed yet\n');
  } else {
    const pct = Math.round((100 * humanFound.length) / onDeclined.length);
    process.stdout.write(`  human ALSO found no mood   ${onDeclined.length - humanFound.length}\n`);
    process.stdout.write(`  human DID assign a mood    ${humanFound.length}  (${pct}%)\n\n`);
    // The interpretation, stated rather than left to the reader — the whole
    // point of the exercise is that these two readings have different fixes.
    if (pct >= 60) {
      process.stdout.write('  READING: the model is declining on scenes that DO carry a mood.\n' +
                           '  That is a model or prompt problem, not a taxonomy one.\n');
    } else if (pct <= 25) {
      process.stdout.write('  READING: the human agrees with most declines. A quarter of scenes\n' +
                           '  genuinely having no mood is a fact about screenplays, not a defect.\n');
    } else {
      process.stdout.write('  READING: mixed, and the sample is small. Not conclusive either way.\n');
    }
    const spread = new Map<string, number>();
    for (const a of humanFound) spread.set(a.choice, (spread.get(a.choice) ?? 0) + 1);
    if (spread.size > 0) {
      process.stdout.write(`\n  where the human did assign one: ` +
        `${[...spread].sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', ')}\n`);
    }
  }

  /**
   * THE TAXONOMY-GAP EVIDENCE, and it is separate from the number above.
   *
   * A human assigning `tense` to a declined scene says the model was wrong. A
   * human saying "none of these fit, I wanted BUREAUCRATIC" says the
   * vocabulary is short a word. Only the second is an argument for changing
   * the seven.
   */
  process.stdout.write(`\nTAXONOMY GAPS — "none of these fit"  (${gaps.length} of ${answers.length})\n`);
  if (gaps.length === 0) {
    process.stdout.write('  none. Every answer fitted one of the seven, or was "no mood".\n');
  } else {
    for (const g of gaps) {
      process.stdout.write(`  "${g.wantedWord ?? '(no word given)'}"  — ${g.slug}\n`);
    }
    process.stdout.write('\n  These are the argument for changing the taxonomy. A repeated word\n' +
                         '  here is a missing mood; scattered one-offs are not.\n');
  }
  process.stdout.write('\n');
}

async function main(): Promise<number> {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { process.stdout.write(`${USAGE}\n`); return 0; }

  const sql = postgres(URL, { max: 2, onnotice: () => {} });
  try {
    if (o.report) { await report(sql); return 0; }

    const done = new Set(readAnswers().map((a) => a.sceneId));
    const pool = await sql<SceneRow[]>`
      select s.id as scene_id, sc.filename, s.slug, s.time_of_day, s.body, s.page_start
      from scenes s
      join scripts sc on sc.id = s.script_id
      join scene_analyses a on a.scene_id = s.id and a.is_current
      where ${o.assigned ? sql`a.mood_tag is not null` : sql`a.mood_declined`}
        and ${o.script === null
          ? sql`true`
          : sql`(sc.filename ilike ${`%${o.script}%`} or sc.id::text like ${`%${o.script}%`})`}
        and length(trim(s.body)) > 40
      order by random()`;

    const queue = pool.filter((r) => !done.has(r.scene_id)).slice(0, o.count);
    if (queue.length === 0) {
      process.stdout.write('\nNothing left to review in that subset.\n');
      await report(sql);
      return 0;
    }

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    process.stdout.write(
      `\n${'='.repeat(66)}\n` +
      `BLIND MOOD REVIEW — ${queue.length} scene(s)\n` +
      `${'='.repeat(66)}\n\n` +
      `You are reading scenes the extractor ${o.assigned ? 'DID label' : 'declined to label'}.\n` +
      `ITS ANSWER IS NOT SHOWN and will not be, until you have finished.\n\n` +
      `For each scene, pick the mood a costume director would work from.\n` +
      `  0  no mood — this scene has no content to carry one\n` +
      `  8  NONE OF THESE FIT — you will be asked which word you wanted\n` +
      `  q  stop; answers so far are saved\n\n`,
    );

    let answered = 0;
    for (const [i, scene] of queue.entries()) {
      process.stdout.write(
        `\n${'─'.repeat(66)}\n` +
        `[${i + 1}/${queue.length}]  ${scene.filename ?? '(untitled)'}  p${scene.page_start ?? '?'}\n` +
        `${scene.slug}${scene.time_of_day === null ? '' : `   (${scene.time_of_day})`}\n` +
        `${'─'.repeat(66)}\n${scene.body.trim()}\n\n`,
      );
      for (const [key, tag, gloss] of MOODS) {
        process.stdout.write(`  ${key}  ${tag.padEnd(12)} ${gloss}\n`);
      }
      process.stdout.write(`  0  no mood      this scene has none\n  8  none of these fit\n\n`);

      const raw = (await rl.question('  your choice: ')).trim().toLowerCase();
      if (raw === 'q') break;

      let choice: string | null = null;
      let wanted: string | null = null;
      if (raw === '0') choice = 'none';
      else if (raw === '8') {
        choice = 'gap';
        wanted = (await rl.question('  the word you wanted: ')).trim();
      } else {
        const hit = MOODS.find(([k]) => k === raw);
        if (hit === undefined) { process.stdout.write('  not a choice — skipping\n'); continue; }
        choice = hit[1];
      }

      appendFileSync(ANSWERS, `${JSON.stringify({
        sceneId: scene.scene_id, script: scene.filename ?? '', slug: scene.slug,
        choice, wantedWord: wanted, at: new Date().toISOString(),
      } satisfies Answer)}\n`, 'utf8');
      answered += 1;
    }
    rl.close();

    process.stdout.write(`\n${answered} answer(s) recorded to scripts/.mood-review.jsonl\n`);
    await report(sql);
    return 0;
  } finally {
    await sql.end();
  }
}

process.exit(await main());
