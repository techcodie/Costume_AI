/**
 * IS `costume.split.time_break.v1` THE SAME SIGNAL A STORY DAY WOULD USE?
 *
 * The costume derivation already splits a span on "a night, or a stated jump".
 * A story day would be derived from the same slugline times. Either they are
 * one signal seen twice — in which case story day adds a name and a correction
 * path to something that already exists — or they are two, and the difference
 * is where the design lives.
 *
 * This answers it by counting, on the parsed script in the development
 * database:
 *
 *   - how many costume spans each rule started
 *   - how many of the time_break splits sit on a transition this measurement
 *     would call a night-flip, versus a stated jump, versus neither
 *
 * REDACTED BY DEFAULT. Character names and slugs are real script material and
 * CLAUDE.md forbids them in a persisted report; only counts and normalised
 * time pairs are printed.
 *
 * Usage:  POSTGRES_PORT=5433 npx tsx scripts/story-day-vs-timebreak.mts
 */
import postgres from 'postgres';
import process from 'node:process';

import { loadBreakdown } from '../apps/api/src/scene-dto.js';
import { deriveCostumes } from '../apps/api/src/budget/costumes.js';
import { withOrgContext } from '../apps/api/src/org-context.js';

const PORT = process.env['POSTGRES_PORT'] ?? '5432';
const owner = postgres(`postgres://costume:costume@localhost:${PORT}/costume`, {
  max: 1, onnotice: () => {},
});

const scripts = await owner<{ id: string; org_id: string; n: number }[]>`
  select s.id::text, s.org_id::text,
         (select count(*)::int from scenes where script_id = s.id) as n
  from scripts s
  where (select count(*) from scenes where script_id = s.id) > 0
  order by n desc`;
if (scripts.length === 0) throw new Error('no parsed script in the development database');

/*
 * EVERY SCRIPT, not the largest. "The largest" is a positional read of a list
 * somebody else sorts — the exact habit this repo bans everywhere else — and it
 * silently answered for a different document than the one being measured.
 */
for (const script of scripts) {
  const [user] = await owner<{ id: string }[]>`
    select user_id::text as id from memberships where org_id = ${script.org_id}::uuid limit 1`;

  process.stdout.write(`\n── script ${script.id.slice(0, 8)} · ${script.n} scenes ──\n`);

  await withOrgContext(owner, user?.id ?? '', script.org_id, async (tx) => {
    const { scenes } = await loadBreakdown(tx, script.id);
    const costumes = deriveCostumes(scenes);

    /*
     * RESOLVED vs PRINTED. "The parser could not resolve it" and "the writer
     * did not write one" are different facts about a document, and only the
     * second is a reason story day cannot be derived there.
     */
    const withTime = scenes.filter((s) => s.timeOfDay !== null).length;
    const withRaw = scenes.filter((s) => (s.timeOfDayRaw ?? '') !== '').length;
    process.stdout.write(
      `scenes with a resolved time ${withTime} of ${scenes.length}`
      + ` (printed but unresolved: ${withRaw - withTime})\n`,
    );

    const byRule = new Map<string, number>();
    for (const c of costumes) byRule.set(c.startedBy, (byRule.get(c.startedBy) ?? 0) + 1);

    process.stdout.write(`costume spans ${costumes.length}\n`);
    for (const [rule, n] of [...byRule].sort((a, b) => b[1] - a[1])) {
      process.stdout.write(`  ${rule.padEnd(34)} ${String(n).padStart(3)}\n`);
    }

    /*
     * ── THE PAIR A COSTUME SPLIT IS ABOUT IS PER CHARACTER ──
     *
     * A span starts when THIS CHARACTER's costume changes, so the scene to
     * compare against is their PREVIOUS APPEARANCE — which may be many scenes
     * earlier. Comparing against the document-order predecessor answers a
     * different question and gets it wrong: it reported 21 of 24 splits as
     * "not a night-flip" by looking at a scene the character was not in.
     *
     * This is the structural difference between the two ideas, and the reason
     * the numbers below matter: a STORY DAY is a property of the document, one
     * value per scene; a COSTUME SPLIT is a property of a character's own
     * sequence.
     */
    const byKey = new Map(scenes.map((s, i) => [s.id, i]));
    const shapes = new Map<string, number>();
    let timeBreaks = 0;
    const lastSceneOf = new Map<string, string>();
    const ordered = [...costumes].sort((a, b) => {
      const ai = byKey.get(a.sceneRowIds[0] ?? '') ?? 0;
      const bi = byKey.get(b.sceneRowIds[0] ?? '') ?? 0;
      return ai - bi;
    });
    for (const c of ordered) {
      const first = c.sceneRowIds[0];
      const previousSceneId = lastSceneOf.get(c.character);
      lastSceneOf.set(c.character, c.sceneRowIds[c.sceneRowIds.length - 1] ?? first ?? '');
      if (c.startedBy !== 'costume.split.time_break.v1') continue;
      timeBreaks += 1;
      const at = first === undefined ? undefined : byKey.get(first);
      const before = previousSceneId === undefined ? undefined : byKey.get(previousSceneId);
      if (at === undefined || before === undefined) {
        shapes.set('(no previous appearance)', (shapes.get('(no previous appearance)') ?? 0) + 1);
        continue;
      }
      const from = scenes[before]?.timeOfDay ?? null;
      const to = scenes[at]?.timeOfDay ?? null;
      const flip = from !== null && to !== null && from !== to && (from === 'NIGHT' || to === 'NIGHT');
      /*
       * IMPOSSIBILITY. `splitRule` emits time_break only on a NIGHT flip or a
       * stated DAY_MARKER. So a non-flip here MUST carry the marker — and if it
       * does not, this file is comparing the wrong pair of scenes, which is the
       * mistake its own first version made (21 of 24 "not night-flip", from the
       * document predecessor instead of the character's previous appearance).
       */
      const marker = /\b(the next (?:day|morning)|next morning|days? later|weeks? later|months? later|years? later)\b/i;
      const current = scenes[at];
      const stated = current !== undefined
        && marker.test(`${current.slug} ${current.timeOfDayRaw ?? ''}`);
      if (!flip && !stated) {
        throw new Error(
          `impossible: time_break span at scene ${at} reports ${from} -> ${to}, which is `
          + 'neither a night flip nor a stated day marker. splitRule cannot produce it, so '
          + 'this measurement is comparing the wrong pair of scenes. See CLAUDE.md.',
        );
      }
      const key = flip ? `night-flip ${from} -> ${to}` : `stated day marker (${from} -> ${to})`;
      shapes.set(key, (shapes.get(key) ?? 0) + 1);
    }

    if (timeBreaks > 0) {
      process.stdout.write(`time_break splits ${timeBreaks}, by what the page said:\n`);
      for (const [shape, n] of [...shapes].sort((a, b) => b[1] - a[1])) {
        process.stdout.write(`  ${String(n).padStart(3)}  ${shape}\n`);
      }
    }

    let flips = 0;
    for (let i = 1; i < scenes.length; i += 1) {
      const from = scenes[i - 1]?.timeOfDay ?? null;
      const to = scenes[i]?.timeOfDay ?? null;
      if (from !== null && to !== null && from !== to && (from === 'NIGHT' || to === 'NIGHT')) flips += 1;
    }
    process.stdout.write(`night-flip transitions ${flips}, time_break spans ${timeBreaks}\n`);
  });
}

await owner.end({ timeout: 5 });
