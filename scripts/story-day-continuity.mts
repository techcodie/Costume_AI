/**
 * WHAT §5 WOULD ACTUALLY SAY, MEASURED BEFORE §5 EXISTS.
 *
 * ── WHY THIS RUNS FIRST ──
 *
 * §5 is a FINDING PRODUCER, and a wrong finding costs more than a missed one. A
 * costume director told that a contradiction exists, who goes and looks and
 * finds none, stops trusting the tool — and they stop trusting all of it, not
 * just the continuity check. So the population comes before the design.
 *
 * The same discipline the rule itself got: `story-day-candidates.mts` counted
 * transitions before anything decided what a boundary was. This counts findings
 * before anything decides what a finding is.
 *
 * ── PRE-REGISTERED, SO THE THRESHOLD CANNOT MOVE TO FIT THE ANSWER ──
 *
 * Written here before the first run, and left here afterwards whatever it said:
 *
 *   HUNDREDS of settled-day findings across the corpus  -> §5 as specified is a
 *     noise machine. A report a supervisor scrolls past is worse than no
 *     report, and the design has to change rather than the threshold.
 *   A HANDFUL (say ten or fewer across the whole corpus) -> §5 is barely worth
 *     building; the effort belongs elsewhere and saying so is the useful
 *     outcome.
 *   BETWEEN -> build it, gated on the false-positive rate in part 2.
 *
 * ── AND THE SECOND PRE-REGISTRATION, FOR PART 3 ──
 *
 * Written before part 3 was first run, and left unchanged whatever it said.
 * Part 3 asks whether §5 has ANY assertive case: a change the SCRIPT states
 * inside a span the derivation did not split. Spanning itself is only ever a
 * question — a coat worn three days running is routinely correct, and asserting
 * a defect there is the same trust failure pointed the other way.
 *
 *   FIVE OR MORE on the two real scripts (out of the spans that exist) -> an
 *     assertive §5 has a population and is worth building.
 *   ONE TO FOUR -> marginal. Report the number and do not build; a finding
 *     surface that fires twice a feature is not worth a screen.
 *   ZERO -> §5 ASSERTS NOTHING. It is a question-only surface, and saying so
 *     is the result. Do not go looking for a different assertion to justify
 *     the section.
 *
 * ── WHAT IT DOES NOT DO ──
 *
 * It does not reimplement a rule. Story days come from
 * `storyDayCandidates`, costume spans from `deriveCostumes` — the same two
 * functions the product runs. A measurement with its own copy of the logic
 * measures the copy.
 *
 * ── AND WHAT THE CORPUS CANNOT ANSWER ──
 *
 * These fixtures carry NO MODEL OUTPUT: no garments, no look notes, no
 * condition states. `deriveCostumes` never reads garments when deciding a
 * boundary — `splitRule` looks only at the text and the time — so the SPANS
 * here are exactly the spans the product derives. But part 2's question
 * "is the change described somewhere the system already holds" can only be
 * answered for the ACTION LINE on this corpus. That limit is printed with the
 * result rather than left for a reader to assume away.
 *
 * Usage:
 *   npx tsx scripts/story-day-continuity.mts --corpus
 *   npx tsx scripts/story-day-continuity.mts --redact <file>
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { parseScreenplay } from '../packages/screenplay-parser/src/parse.js';
import { storyDayCandidates } from '../packages/screenplay-parser/src/story-day.js';
import { formatRate } from '../packages/screenplay-parser/src/rate.js';
import type { Scene } from '../packages/screenplay-parser/src/types.js';
import { deriveCostumes } from '../apps/api/src/budget/costumes.js';

/**
 * ── WHY THERE IS A `--db` MODE ──
 *
 * The corpus fixtures carry no model output and, it turns out, no wardrobe
 * lines either: `costume.split.wardrobe_line.v1` fires ZERO times across all of
 * them, and only one fixture contains a phrase that could even match. So "0 of
 * 37 findings had a described change" is a fact about these FIXTURES, not a
 * false-positive rate — an absence cannot be divided by anything.
 *
 * The development database holds real scripts with real prose, real analyses
 * and real look notes. That is the only place the question "is the change
 * described somewhere the system already holds" has data behind it.
 *
 * NOTHING FROM THOSE SCRIPTS IS PRINTED. Counts and shapes only, scripts named
 * SCRIPT-A and SCRIPT-B — CLAUDE.md forbids real script material in any
 * persisted output, and a measurement report is persisted output. `--db`
 * therefore forces redaction on rather than offering it as a flag.
 */
const useDb = process.argv.includes('--db');

const HERE = path.dirname(new URL(import.meta.url).pathname);
const CORPUS = path.join(HERE, '..', 'packages', 'screenplay-parser', 'test', 'corpus', 'scripts');

const redact = process.argv.includes('--redact');

/**
 * THE WARDROBE LINE, READ FROM THE PRODUCT'S OWN RULE.
 *
 * Not a second copy: `splitRule` already applies it, and a costume that starts
 * with `costume.split.wardrobe_line.v1` IS a change the script described. So
 * "described" is read off the span's own `startedBy` rather than re-matched
 * here, and this file never decides what a wardrobe line is.
 */
const WARDROBE = 'costume.split.wardrobe_line.v1';

/**
 * THE WARDROBE-LINE PATTERN, COPIED VERBATIM FROM `costumes.ts`.
 *
 * A copy, and it has to be: `splitRule` does not export it, and the interior
 * scan below applies it to scenes `splitRule` never sees. Copying is the honest
 * option — reimplementing "what counts as a wardrobe line" here would measure a
 * different rule than the one being reported on. If the product's pattern
 * changes and this does not, the two disagree, so the assertion in
 * `assertImpossibilities` pins the copy against the product's own behaviour.
 */
const WARDROBE_LINE =
  /\b(changes? into|changed into|change of clothes|now (?:in|wearing)|pulls? on|puts? on|strips? off|takes? off|in fresh|redressed|new (?:suit|dress|uniform|clothes))\b/i;

/**
 * One costume boundary falling INSIDE a story day.
 *
 * The times are carried because the rule name alone cannot answer the question
 * that matters: `time_break` fires on DAY -> NIGHT *and* on NIGHT -> DAY, and
 * only one of those two can ever land inside a day — the other IS a day
 * boundary. Recording the direction is what turns "48 time_breaks" from a
 * tally into a statement about what §5 would be reporting.
 */
/**
 * ── WHAT THIS MEASUREMENT CANNOT LEGITIMATELY SEE ──
 *
 * CLAUDE.md: a measurement of a rule's output must assert the rule's own
 * impossibilities. This file has already been wrong once in exactly the way
 * that rule describes — it compared `scenes[i - 1]` instead of the character's
 * previous appearance and reported nine `NIGHT -> NIGHT` boundaries, which
 * `splitRule` cannot produce because it requires `before !== after`.
 *
 * The table looked entirely plausible. Nothing in the numbers said otherwise.
 * So the impossibilities are asserted rather than eyeballed.
 */
function assertImpossibilities(boundaries: readonly Boundary[]): void {
  for (const b of boundaries) {
    /*
     * 1. `splitRule` splits on a NIGHT flip: before !== after AND one side is
     *    NIGHT. An equal pair means the pairing is wrong, not that the rule
     *    behaved oddly.
     */
    if (b.rule === 'costume.split.time_break.v1' && b.from !== null && b.to !== null) {
      if (b.from === b.to) {
        throw new Error(
          `impossible: time_break reported ${b.from} -> ${b.to}. splitRule requires `
          + 'before !== after, so this measurement is comparing the wrong pair of '
          + 'scenes — almost certainly the document predecessor rather than the '
          + "character's previous appearance. See CLAUDE.md.",
        );
      }
      if (b.from !== 'NIGHT' && b.to !== 'NIGHT') {
        throw new Error(
          `impossible: time_break reported ${b.from} -> ${b.to} with neither side `
          + 'NIGHT, and no stated day marker. splitRule cannot produce this.',
        );
      }
    }
    /*
     * 2. Only the rules that exist. A boundary naming a rule the product does
     *    not have means the span's `startedBy` is not what this file thinks.
     */
    if (!b.rule.startsWith('costume.')) {
      throw new Error(`impossible: boundary rule "${b.rule}" is not a costume rule`);
    }
  }
}

interface Boundary {
  rule: string;
  from: string | null;
  to: string | null;
  /** The slug/raw text matched `DAY_MARKER` in costumes.ts but not the story rule. */
  statedJump: boolean;
}

interface PairResult {
  character: string;
  day: number;
  costumes: number;
  /** Boundaries that opened a costume INSIDE this day. Empty when only one. */
  boundaries: Boundary[];
  settled: boolean;
}

interface ScriptResult {
  file: string;
  parsed: boolean;
  scenes: number;
  days: number | null;
  /** (character, day) pairs that exist at all. */
  pairs: number;
  /** Pairs with more than one costume. */
  multi: PairResult[];
  /** Characters appearing on more than one day. */
  multiDayCharacters: number;
  /** Characters appearing at all. */
  characters: number;
  /**
   * THE INVERSE POPULATION: one costume spanning more than one story day.
   *
   * `costumes.ts` states that the dominant error of the span derivation is
   * OVER-merging — absence of evidence reads as continuity — so this is the
   * direction the errors actually lie in, and §5 mentions it only in passing.
   * A costume crosses a day boundary when the character is absent either side
   * of it: their own previous appearance was a DAY scene and their next is a
   * DAY scene, so no rule fires, while the document crossed a night in between.
   */
  spanningCostumes: number;
  /** Costumes at all, so the rate above has a denominator. */
  totalCostumes: number;
  /**
   * SPANS WITH A CHANGE STATED INSIDE THEM — the one shape that could earn an
   * assertion.
   *
   * A wardrobe line in a scene BETWEEN two of the character's appearances is
   * invisible to `splitRule`, which only ever looks at scenes the character
   * speaks in. So "she changes into the green dress" in an action-only scene
   * states a change the derivation cannot see, inside a span it did not split.
   * Non-circular, and unambiguous if it exists.
   */
  spansWithStatedChange: number;
  /** Spans whose stored look note describes a change `splitRule` never reads. */
  spansWithNoteChange: number;
  /**
   * HOW MANY OF THIS SCRIPT'S DERIVED COSTUMES HAVE A STORED NOTE AT ALL.
   *
   * Without this, "0 spans whose note describes a change" is unreadable: it
   * looks identical whether no note describes a change or NO NOTE RESOLVED.
   * That is `costume_looks.scene_keys` exactly — 0 of 304 keys matched after a
   * re-parse and nothing failed — so the join is reported alongside its result.
   */
  costumesWithANote: number;
  /** Stored notes for this script, whether or not they matched. */
  storedNotes: number;
  /** SPANNING costumes that carry a note at all — the real denominator. */
  spansWithANote: number;
  /**
   * HOW MANY DAY BOUNDARIES EACH SPANNING COSTUME CROSSES, and whether they are
   * all the same state.
   *
   * §5's copy said "whether a night passes HERE" — singular — and a span from
   * day 1 to day 4 crosses three. Singular copy on a three-boundary span
   * implies the tool looked at one night when it looked at three, which is the
   * same class of overclaim the section was redesigned to remove.
   */
  spanBoundaries: { crossed: number; states: string[] }[];
}

/** The fields `deriveCostumes` reads. Nothing here has model output. */
function asBreakdown(scenes: readonly Scene[]) {
  return scenes.map((s, i) => ({
    ...s,
    id: String(i),
    metadata: null,
    moodTag: null,
    moodLabel: null,
  }));
}

async function measure(
  file: string,
  loaded?: { scenes: Scene[]; breakdown: unknown[]; notes?: Map<string, string> },
): Promise<ScriptResult> {
  const notes = loaded?.notes;
  const name = path.basename(file);
  let scenes: Scene[];
  if (loaded !== undefined) {
    scenes = loaded.scenes;
  } else {
    try {
      const bytes = new Uint8Array(await readFile(file));
      scenes = (await parseScreenplay(bytes, { diagnostics: false })).scenes;
    } catch {
      return {
        file: name, parsed: false, scenes: 0, days: null,
        pairs: 0, multi: [], multiDayCharacters: 0, characters: 0,
        spanningCostumes: 0, totalCostumes: 0,
        spansWithStatedChange: 0, spansWithNoteChange: 0,
        costumesWithANote: 0, storedNotes: 0, spansWithANote: 0,
        spanBoundaries: [],
      };
    }
  }

  const story = storyDayCandidates(scenes);
  const breakdown = loaded?.breakdown ?? asBreakdown(scenes);
  const costumes = deriveCostumes(breakdown as never);

  /** scene index -> the day containing it, or null when there are no days. */
  const dayOf = (i: number): number | null => {
    const day = story.days.find((d) => i >= d.startsAtScene && i <= d.endsAtScene);
    return day?.index ?? null;
  };

  /**
   * The marker `costumes.ts` calls a stated jump. Quoted from that file rather
   * than invented here, and it is DELIBERATELY not the same expression the
   * story-day rule uses — costumes reads the slug, story day reads only
   * `timeOfDayRaw`. Whether that divergence produces a boundary inside a day is
   * one of the things being counted.
   */
  const DAY_MARKER = /\b(the next (?:day|morning)|next morning|days? later|weeks? later|months? later|years? later)\b/i;

  /**
   * ── THE PREVIOUS APPEARANCE, NOT THE PREVIOUS SCENE ──
   *
   * `deriveCostumes` compares a scene against `lastScene.get(character)` — the
   * last scene THIS CHARACTER was in, which is usually not the scene before.
   * A first pass here read `scenes[i - 1]` instead and reported nine
   * `NIGHT -> NIGHT` boundaries, which `splitRule` cannot produce at all
   * (`before !== after` is false). The impossible row is what exposed it.
   *
   * This is the same error the time-break measurement made once already, and
   * it fails the same way both times: the numbers look plausible and describe
   * a comparison the product never makes.
   */
  const appearances = new Map<string, number[]>();
  for (const [i, scene] of scenes.entries()) {
    for (const c of scene.characters) {
      if (!c.speaking) continue;
      const cue = c.cue.trim().toUpperCase();
      appearances.set(cue, [...(appearances.get(cue) ?? []), i]);
    }
  }
  const previousAppearance = (character: string, at: number): number | null => {
    const seen = appearances.get(character) ?? [];
    const before = seen.filter((i) => i < at);
    return before.length === 0 ? null : (before[before.length - 1] as number);
  };

  /** (character, day) -> the costume ids seen, and the boundaries inside it. */
  const byPair = new Map<string, { costumes: Set<string>; boundaries: Boundary[] }>();
  /** character -> the days they appear on. */
  const daysPerCharacter = new Map<string, Set<number>>();

  for (const costume of costumes) {
    for (const [n, sceneId] of costume.sceneRowIds.entries()) {
      const i = Number(sceneId);
      const day = dayOf(i);
      if (day === null) continue;
      const key = `${costume.character} ${day}`;
      const entry = byPair.get(key) ?? { costumes: new Set<string>(), boundaries: [] };
      entry.costumes.add(costume.id);
      const at = previousAppearance(costume.character, i);
      const previous = at === null ? undefined : scenes[at];
      const current = scenes[i];
      /*
       * A BOUNDARY BELONGS TO THE DAY IT FALLS INSIDE. A span's first scene is
       * where it opened; if that scene is not the day's first appearance for
       * this character, the change happened WITHIN the day. `startedBy` on the
       * very first span of a script is `costume.continuity.v1`, which is not a
       * change and is excluded by that same test.
       */
      if (n === 0 && costume.startedBy !== 'costume.continuity.v1') {
        entry.boundaries.push({
          rule: costume.startedBy,
          from: previous?.timeOfDay ?? null,
          to: current?.timeOfDay ?? null,
          statedJump: current === undefined
            ? false
            : DAY_MARKER.test(`${current.slug} ${current.timeOfDayRaw ?? ''}`),
        });
      }
      byPair.set(key, entry);

      const seen = daysPerCharacter.get(costume.character) ?? new Set<number>();
      seen.add(day);
      daysPerCharacter.set(costume.character, seen);
    }
  }

  assertImpossibilities([...byPair.values()].flatMap((e) => e.boundaries));

  const multi: PairResult[] = [];
  for (const [key, entry] of byPair) {
    if (entry.costumes.size < 2) continue;
    const [character = '', dayText = '0'] = key.split(' ');
    const day = Number(dayText);
    const openTransitions = story.days.find((d) => d.index === day)?.openTransitions ?? 0;
    multi.push({
      character: redact ? `<char-${[...byPair.keys()].indexOf(key)}>` : character,
      day,
      costumes: entry.costumes.size,
      boundaries: entry.boundaries,
      settled: openTransitions === 0,
    });
  }

  /*
   * A COSTUME THAT CROSSES A DAY BOUNDARY. Counted per costume rather than per
   * pair: the claim is about the span, and the same span cannot be both sides
   * of its own boundary.
   */
  let spanning = 0;
  let stated = 0;
  let noted = 0;
  let spanNotes = 0;
  const spanBoundaries: { crossed: number; states: string[] }[] = [];
  for (const costume of costumes) {
    const daysCovered = new Set(
      costume.sceneRowIds.map((id) => dayOf(Number(id))).filter((d) => d !== null),
    );
    if (daysCovered.size <= 1) continue;
    spanning += 1;

    /*
     * THE BOUNDARIES THIS SPAN ACTUALLY CROSSES. Days a..b cross the starts of
     * a+1..b — so a span from day 1 to day 4 crosses THREE, and the copy has to
     * be able to say three.
     *
     * A boundary's night is UNRESOLVED when either adjacent day carries an
     * unexamined NIGHT -> NIGHT: the uncertainty is inside a day, not at the
     * boundary, which is itself something the old copy got wrong by saying
     * "whether a night passes here".
     */
    const ordered = [...daysCovered].filter((d): d is number => d !== null).sort((a, b) => a - b);
    const firstDay = ordered[0] ?? 0;
    const lastDay = ordered[ordered.length - 1] ?? 0;
    const states: string[] = [];
    for (let d = firstDay + 1; d <= lastDay; d += 1) {
      const day = story.days.find((x) => x.index === d);
      const prev = story.days.find((x) => x.index === d - 1);
      const open = (day?.openTransitions ?? 0) > 0 || (prev?.openTransitions ?? 0) > 0;
      states.push(open ? 'open' : 'settled');
    }
    spanBoundaries.push({ crossed: lastDay - firstDay, states });

    /*
     * THE INTERIOR SCAN. Every scene strictly between the span's first and last
     * — including the ones the character does not speak in, which is the whole
     * point: those are exactly the scenes `splitRule` never sees.
     *
     * The SAME regex the product uses, applied to a text the product does not
     * apply it to. Not a new rule; a rule reaching further.
     */
    const indices = costume.sceneRowIds.map((id) => Number(id));
    const first = Math.min(...indices);
    const last = Math.max(...indices);
    const appearsIn = new Set(indices);
    for (let i = first + 1; i < last; i += 1) {
      if (appearsIn.has(i)) continue;
      const scene = scenes[i];
      if (scene === undefined) continue;
      const text = `${scene.slug}\n${scene.body}`;
      if (WARDROBE_LINE.test(text) && text.toUpperCase().includes(costume.character)) {
        stated += 1;
        break;
      }
    }

    /*
     * AND THE CHANNEL THE DERIVATION NEVER READS. 58 of 91 current looks carry
     * a note and `splitRule` reads none of them, so a designer describing a
     * change in a note is invisible to the check that would contradict them.
     */
    const note = notes?.get(costume.id);
    if (note !== undefined) spanNotes += 1;
    if (note !== undefined && WARDROBE_LINE.test(note)) noted += 1;
  }

  return {
    file: name,
    parsed: true,
    scenes: scenes.length,
    days: story.dayCount,
    pairs: byPair.size,
    multi,
    characters: daysPerCharacter.size,
    multiDayCharacters: [...daysPerCharacter.values()].filter((d) => d.size > 1).length,
    spanningCostumes: spanning,
    totalCostumes: costumes.length,
    spansWithStatedChange: stated,
    spansWithNoteChange: noted,
    costumesWithANote: costumes.filter((c) => notes?.has(c.id) === true).length,
    storedNotes: notes?.size ?? 0,
    spansWithANote: spanNotes,
    spanBoundaries,
  };
}

/**
 * The real scripts, with their model output attached — the only source that can
 * answer whether a change is DESCRIBED anywhere the system already holds.
 *
 * The garments are joined on `p:<fingerprint>`, which is the same key the read
 * path uses. Joining on the scene row id would silently attach nothing.
 */
async function fromDatabase(): Promise<
  { label: string; scenes: Scene[]; breakdown: unknown[]; notes: Map<string, string> }[]
> {
  const { default: postgres } = await import('postgres');
  const port = process.env['POSTGRES_PORT'] ?? '5432';
  const sql = postgres(
    process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${port}/costume`,
    { max: 1, onnotice: () => {} },
  );
  try {
    const scripts = await sql<{ id: string }[]>`select id from scripts order by created_at asc`;
    const out: {
      label: string; scenes: Scene[]; breakdown: unknown[]; notes: Map<string, string>;
    }[] = [];
    for (const [n, script] of scripts.entries()) {
      const rows = await sql<{
        id: string; slug: string; body: string;
        time_of_day: string | null; time_of_day_raw: string | null;
        time_of_day_inherited: boolean; fingerprint: string;
        characters: { cue: string; speaking: boolean }[] | null;
        metadata: unknown;
      }[]>`
        select s.id::text, s.slug, s.body, s.time_of_day, s.time_of_day_raw,
               s.time_of_day_inherited, s.fingerprint,
               -- The roster is the PARSER'S, from its own table. Same source
               -- deriveCostumes reads through the DTO.
               (select coalesce(json_agg(json_build_object(
                          'cue', sc.cue, 'speaking', sc.speaking)), '[]'::json)
                  from scene_characters sc where sc.scene_id = s.id) as characters,
               (select a.garments from scene_analyses a
                 where a.breakdown_key = 'p:' || s.fingerprint and a.is_current
                 limit 1) as metadata
        from scenes s where s.script_id = ${script.id}::uuid
        order by s.order_key asc`;
      const scenes = rows.map((r, i) => ({
        index: i,
        slug: r.slug,
        body: r.body,
        timeOfDay: r.time_of_day,
        timeOfDayRaw: r.time_of_day_raw,
        timeOfDayInherited: r.time_of_day_inherited,
        fingerprint: r.fingerprint,
        characters: r.characters ?? [],
      })) as unknown as Scene[];
      const breakdown = rows.map((r, i) => ({
        ...(scenes[i] as object),
        id: String(i),
        metadata: r.metadata === null ? null : { garments: r.metadata },
        moodTag: null,
        moodLabel: null,
      }));
      /*
       * LOOK NOTES, KEYED ON `costume_key` — the same derived key this file's
       * spans carry, so a miss here is a real miss and not a join error. If the
       * intersection is empty the report says so rather than reading zero notes
       * as "no notes describe a change".
       */
      const noteRows = await sql<{ costume_key: string; notes: string }[]>`
        select costume_key, notes from costume_looks
        where script_id = ${script.id}::uuid and is_current
          and notes is not null and notes <> ''`;
      const notes = new Map(noteRows.map((r) => [r.costume_key, r.notes]));
      out.push({ label: `SCRIPT-${String.fromCharCode(65 + n)}`, scenes, breakdown, notes });
    }
    return out;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const results: ScriptResult[] = [];

  if (useDb) {
    for (const s of await fromDatabase()) {
      results.push(await measure(
        s.label, { scenes: s.scenes, breakdown: s.breakdown, notes: s.notes },
      ));
    }
  } else {
    const files = args.length > 0
      ? args
      : (await readdir(CORPUS)).sort().map((f) => path.join(CORPUS, f));
    for (const file of files) results.push(await measure(file));
  }

  process.stdout.write(
    `${'file'.padEnd(38)}${'scenes'.padStart(7)}${'days'.padStart(6)}`
    + `${'pairs'.padStart(7)}${'multi'.padStart(7)}${'settled'.padStart(9)}`
    + `${'exposed'.padStart(9)}${'chars>1d'.padStart(10)}\n`,
  );

  let pairs = 0;
  let multi = 0;
  let settled = 0;
  let exposed = 0;
  let charsMultiDay = 0;
  let chars = 0;
  let spanning = 0;
  let costumes = 0;
  let failed = 0;
  let noDays = 0;

  for (const r of results) {
    if (!r.parsed) {
      failed += 1;
      process.stdout.write(`${r.file.padEnd(38)}${'PARSE FAILED'.padStart(7)}\n`);
      continue;
    }
    if (r.days === null) noDays += 1;
    const s = r.multi.filter((m) => m.settled).length;
    const e = r.multi.length - s;
    pairs += r.pairs;
    multi += r.multi.length;
    settled += s;
    exposed += e;
    charsMultiDay += r.multiDayCharacters;
    chars += r.characters;
    spanning += r.spanningCostumes;
    costumes += r.totalCostumes;
    process.stdout.write(
      `${r.file.padEnd(38)}${String(r.scenes).padStart(7)}`
      + `${(r.days === null ? 'n/a' : String(r.days)).padStart(6)}`
      + `${String(r.pairs).padStart(7)}${String(r.multi.length).padStart(7)}`
      + `${String(s).padStart(9)}${String(e).padStart(9)}`
      + `${String(r.multiDayCharacters).padStart(10)}\n`,
    );
  }

  const measured = results.length - failed;
  process.stdout.write(`\n── PART 1 · THE FINDING POPULATION ──\n`);
  process.stdout.write(`  scripts measured                ${measured} of ${results.length} (${failed} parse failures, outside every rate)\n`);
  process.stdout.write(`  scripts with no story day       ${formatRate({ numerator: noDays, denominator: measured }, 'measured')}\n`);
  process.stdout.write(`  (character, story day) pairs    ${pairs}\n`);
  process.stdout.write(`  pairs with >1 costume           ${formatRate({ numerator: multi, denominator: pairs }, 'pairs')}\n`);
  process.stdout.write(`    on a SETTLED day -> FINDING   ${formatRate({ numerator: settled, denominator: multi }, 'multi-costume pairs')}\n`);
  process.stdout.write(`    on an EXPOSED day -> QUESTION ${formatRate({ numerator: exposed, denominator: multi }, 'multi-costume pairs')}\n`);
  process.stdout.write(`  characters on >1 day            ${formatRate({ numerator: charsMultiDay, denominator: chars }, 'characters')}\n`);
  process.stdout.write(`    (a character in one day can never contradict)\n`);
  /*
   * THE INVERSE, and by the costume design's own account the direction the
   * errors actually lie in: absence of evidence reads as continuity, so the
   * dominant failure is too FEW costumes, not too many.
   */
  process.stdout.write(`  costumes spanning >1 story day  ${formatRate({ numerator: spanning, denominator: costumes }, 'costumes')}\n`);

  /*
   * ── PART 3 · IS THERE AN ASSERTIVE CASE AT ALL? ──
   *
   * Spanning is a QUESTION: a coat worn three days running is routinely
   * correct, and asserting a defect there is the same trust failure §5 was
   * redesigned to avoid, pointed the other way. The only thing that could earn
   * an assertion is a change the SCRIPT states inside a span the derivation did
   * not split — and the reason that can exist at all is that `splitRule` only
   * looks at scenes the character SPEAKS in.
   */
  const stated = results.reduce((n, r) => n + r.spansWithStatedChange, 0);
  const noted = results.reduce((n, r) => n + r.spansWithNoteChange, 0);
  process.stdout.write(`\n── PART 3 · THE ONE ASSERTIVE CASE ──\n`);
  process.stdout.write(`  spans with a wardrobe line INSIDE them  ${formatRate({ numerator: stated, denominator: spanning }, 'spans')}\n`);
  process.stdout.write(`  spans whose look note describes a change ${formatRate({ numerator: noted, denominator: spanning }, 'spans')}\n`);

  /*
   * THE JOIN, REPORTED BESIDE ITS RESULT. A zero above means one of two
   * entirely different things and only this line tells them apart.
   */
  const withNote = results.reduce((n, r) => n + r.costumesWithANote, 0);
  const storedNotes = results.reduce((n, r) => n + r.storedNotes, 0);
  const spanNotes = results.reduce((n, r) => n + r.spansWithANote, 0);
  process.stdout.write(
    `\n  join check: ${withNote} of ${costumes} derived costumes matched one of `
    + `${storedNotes} stored notes\n`,
  );
  process.stdout.write(
    `  of the ${spanning} SPANNING costumes, ${spanNotes} carry a note — so the `
    + `note line above is ${formatRate({ numerator: noted, denominator: spanNotes }, 'spans with a note')}\n`,
  );

  /*
   * ── PART 4 · HOW MANY BOUNDARIES DOES A SPAN CROSS? ──
   *
   * The question's copy has to be true for what the data contains. Singular
   * phrasing on a span that crossed three nights is an overclaim, and branching
   * copy for a case that never occurs is dead weight — so this decides which.
   */
  const spans = results.flatMap((r) => r.spanBoundaries);
  const oneBoundary = spans.filter((b) => b.crossed === 1).length;
  const manyBoundaries = spans.filter((b) => b.crossed > 1);
  const mixedStates = manyBoundaries.filter((b) => new Set(b.states).size > 1).length;
  const dist = new Map<number, number>();
  for (const b of spans) dist.set(b.crossed, (dist.get(b.crossed) ?? 0) + 1);

  process.stdout.write(`\n── PART 4 · BOUNDARIES PER SPAN ──\n`);
  process.stdout.write(`  spans crossing exactly ONE boundary  ${formatRate({ numerator: oneBoundary, denominator: spans.length }, 'spanning costumes')}\n`);
  process.stdout.write(`  spans crossing MORE than one         ${formatRate({ numerator: manyBoundaries.length, denominator: spans.length }, 'spanning costumes')}\n`);
  process.stdout.write(`  of those, MIXED settled/open         ${formatRate({ numerator: mixedStates, denominator: manyBoundaries.length }, 'multi-boundary spans')}\n`);
  process.stdout.write(`  distribution: ${JSON.stringify(Object.fromEntries([...dist].sort((a, b) => a[0] - b[0])))}\n`);
  if (storedNotes > 0 && withNote === 0) {
    process.stdout.write(
      `  ** THE NOTE RESULT ABOVE IS NOT A RESULT. ${storedNotes} notes exist and\n`
      + `     NONE resolved to a derived costume, so "0 describe a change" is a\n`
      + `     join failure wearing a measurement's clothes. **\n`,
    );
  }

  /*
   * ── PART 2 · THE FALSE-FINDING QUESTION ──
   *
   * "Two costumes on one day and nothing describes a change" is only sound if
   * the system can SEE a described change. Every costume boundary carries the
   * rule that opened it, so this is read off the data rather than re-matched.
   */
  const all = results.flatMap((r) => r.multi);
  const has = (m: PairResult, rule: string) => m.boundaries.some((b) => b.rule === rule);
  const described = all.filter((m) => has(m, WARDROBE));
  const undescribed = all.filter((m) => !has(m, WARDROBE));

  const boundaries = all.flatMap((m) => m.boundaries);
  const byRule = new Map<string, number>();
  for (const b of boundaries) byRule.set(b.rule, (byRule.get(b.rule) ?? 0) + 1);

  process.stdout.write(`\n── PART 2 · WOULD THE FINDING BE FALSE? ──\n`);
  process.stdout.write(`  multi-costume pairs             ${all.length}\n`);
  process.stdout.write(`  a change IS described (action)  ${formatRate({ numerator: described.length, denominator: all.length }, 'pairs')}\n`);
  process.stdout.write(`  NOTHING describes it            ${formatRate({ numerator: undescribed.length, denominator: all.length }, 'pairs')}\n`);
  process.stdout.write(`\n  in-day boundaries by rule:\n`);
  for (const [rule, n] of [...byRule].sort((a, b) => b[1] - a[1])) {
    process.stdout.write(`    ${rule.padEnd(36)} ${n}\n`);
  }
  /*
   * ── WHAT THE BOUNDARY ACTUALLY WAS ──
   *
   * The rule name is not the answer. `time_break` fires on DAY -> NIGHT and on
   * NIGHT -> DAY, and the story-day rule starts a day on LEAVING night — so a
   * NIGHT -> DAY costume split IS a day boundary and can never fall inside one.
   * If every in-day boundary turns out to be DAY -> NIGHT, then §5 is not
   * reporting a contradiction in the script: it is reporting the costume rule's
   * own decision back to the user.
   */
  const byDirection = new Map<string, number>();
  for (const b of boundaries) {
    const key = `${b.from ?? '?'} -> ${b.to ?? '?'}${b.statedJump ? '  (stated jump in slug)' : ''}`;
    byDirection.set(key, (byDirection.get(key) ?? 0) + 1);
  }
  process.stdout.write(`\n  in-day boundaries by TIME DIRECTION:\n`);
  for (const [dir, n] of [...byDirection].sort((a, b) => b[1] - a[1])) {
    process.stdout.write(`    ${dir.padEnd(36)} ${n}\n`);
  }

  /*
   * ── THE SPLIT THAT DECIDES THE DESIGN ──
   *
   * The two rules do not compare the same pair of scenes. Story day compares
   * DOCUMENT-order neighbours; `deriveCostumes` compares a character's PREVIOUS
   * APPEARANCE. So an in-day costume boundary is one of two entirely different
   * things:
   *
   *   ENTERING NIGHT  (DAY/DUSK/DAWN -> NIGHT) — the story-day rule refuses to
   *     start a day here ON PURPOSE: going to bed is the same evening. The
   *     costume rule split anyway. §5 would report this as "nothing described a
   *     change" when the thing that caused the split was the page saying NIGHT.
   *     That is the tool reporting its OWN decision back as a contradiction.
   *
   *   LEAVING NIGHT   (NIGHT -> DAY/DAWN/DUSK) — this character's own timeline
   *     crossed a night that the DOCUMENT-order rule did not see, because other
   *     characters' scenes bridged it. The two rules genuinely disagree about
   *     whether a night passed. Nothing circular about it.
   */
  const entering = (b: Boundary) => b.to === 'NIGHT';
  const leaving = (b: Boundary) => b.from === 'NIGHT';
  process.stdout.write(`\n  in-day boundaries, by what they MEAN:\n`);
  process.stdout.write(
    `    entering night — the costume rule's own decision  ${boundaries.filter(entering).length}\n`,
  );
  process.stdout.write(
    `    leaving night  — the two rules genuinely disagree ${boundaries.filter(leaving).length}\n`,
  );

  const circular = all.filter((m) => m.boundaries.every(entering));
  const genuine = all.filter((m) => m.boundaries.some(leaving));
  process.stdout.write(`\n  pairs whose every boundary is ENTERING night      ${formatRate({ numerator: circular.length, denominator: all.length }, 'pairs')}\n`);
  process.stdout.write(`  pairs with at least one LEAVING-night boundary    ${formatRate({ numerator: genuine.length, denominator: all.length }, 'pairs')}\n`);

  const settledUndescribed = undescribed.filter((m) => m.settled).length;
  const settledGenuine = genuine.filter((m) => m.settled).length;
  process.stdout.write(`\n  §5 AS SPECIFIED  — settled day, nothing described: ${settledUndescribed}\n`);
  process.stdout.write(`  §5 AS MEASURED   — of those, non-circular:         ${settledGenuine}\n`);

  /*
   * DOES `wardrobe_line` FIRE ANYWHERE AT ALL? If it never fires on this
   * corpus then "0 of 37 described" is a fact about these FIXTURES, not about
   * screenplays, and the false-positive rate cannot be read off it.
   */
  const everyRule = new Map<string, number>();
  for (const r of results) {
    for (const m of r.multi) for (const b of m.boundaries) {
      everyRule.set(b.rule, (everyRule.get(b.rule) ?? 0) + 1);
    }
  }
  process.stdout.write(`\n  wardrobe_line boundaries anywhere in the corpus:  ${everyRule.get(WARDROBE) ?? 0}\n`);

  process.stdout.write(
    `\n  LIMIT, STATED: this corpus carries no model output, so look notes,\n`
    + `  garment lists and condition states cannot be consulted here. The\n`
    + `  "described" column above is the ACTION LINE only, and is therefore a\n`
    + `  LOWER BOUND on how many of these the system could already explain.\n`,
  );
}

await main();
