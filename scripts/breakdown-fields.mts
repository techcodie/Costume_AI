/**
 * WHAT A COSTUME BREAKDOWN COLUMN CAN ACTUALLY BE FILLED WITH.
 *
 * ── WHY THIS RUNS BEFORE THE DOCUMENT EXISTS ──
 *
 * An industry breakdown has a settled set of columns, and the temptation is to
 * draw that grid and then go looking for data to put in it. That produces a
 * printed page with empty headers, and an empty header is a claim: it says the
 * product HAS this field and this scene happens not to. A costume director
 * reading `Extras` blank down eighty rows concludes the script has no extras,
 * not that nobody ever asked.
 *
 * So the columns are chosen from the fill rate, and a field with no source is
 * named in the report as a gap rather than printed as a blank.
 *
 * ── PRE-REGISTERED, BEFORE THE FIRST RUN, AND LEFT UNCHANGED AFTERWARDS ──
 *
 * The bands below were written before any fill rate was computed. Some
 * aggregate row counts were known when they were written — that both scripts
 * parse, that 91 current looks and 196 current analyses exist — but no
 * PER-FIELD rate was. That is the number these bands govern.
 *
 * The denominator is SCENES, because the master breakdown is one row per scene.
 * A field scoped to something else (a character, a costume) is measured over
 * its own denominator and that denominator is printed beside it — a rate whose
 * denominator is not stated is not a measurement.
 *
 *   >= 90% ON BOTH SCRIPTS   -> COLUMN. A blank is the exception and reads as
 *                               one.
 *   20-90% ON BOTH, or >= 90% ON ONE AND >= 20% ON THE OTHER
 *                            -> COLUMN, but every blank must print an explicit
 *                               "no source said" mark rather than whitespace.
 *                               A grid where absence and unasked look identical
 *                               is the prototype's failure in a new place.
 *   > 0% BUT < 20% ON BOTH   -> NOT A COLUMN. Paper is the constraint: a
 *                               landscape row holds eight or nine columns
 *                               before it stops being readable, and spending
 *                               one on a field blank four rows in five is a bad
 *                               trade. Such a field belongs in a per-scene note
 *                               line where it exists, or nowhere.
 *   0% ON BOTH               -> NOT A COLUMN, and NAMED in the report as having
 *                               no source. This is the gap list, and it is an
 *                               output of this measurement rather than a
 *                               footnote to it.
 *
 * A field that is 0% on one script and high on the other is NOT averaged. It is
 * reported as what it is — conditional on the script — and treated by the worse
 * of the two bands, because a column that vanishes per-production is worse than
 * one that is honestly sparse.
 *
 * ── A SECOND CRITERION WAS ADDED AFTER THE FIRST RUN: DISTINCTNESS ──
 *
 * The first run put `extras / background count` at 97.3% and 98.8% — a column
 * by any band above. Then the values were looked at: ALL 194 of them are 0,
 * max 0, on both scripts. The field is FILLED and carries NO INFORMATION.
 *
 * Printing it would be worse than leaving it out. A column reading 0 down 196
 * rows does not say "nobody asked"; it says "there are no background artists in
 * any scene of this film", which is a confident falsehood about a production a
 * costume supervisor is about to staff.
 *
 * Fill rate cannot see this, so fill rate is not sufficient on its own. Every
 * field now also reports how many DISTINCT values it takes, and a field with
 * one distinct value is `constant` regardless of how full it is.
 *
 * THIS IS NOT THE THRESHOLD MOVING. The bands are unchanged and every rate
 * above is what it was. This is a second, independent question — "does the
 * column vary?" — that the first run proved has to be asked.
 *
 * ── ONE FIELD WAS ADDED AFTER THE FIRST RUN, AND THIS SAYS SO ──
 *
 * `scene identifier (number or index)` is not in the original list. The first
 * run measured `scene number` and got 100% / 0% — SCRIPT-B is a spec script and
 * prints none — which under the bands above is not a column. That answer is
 * correct for the question asked, and the question was the wrong one: a
 * breakdown row still has to be identifiable on a script that prints no
 * numbers, so what the document needs is an IDENTIFIER, of which the printed
 * number is one source and the document-order index is the other.
 *
 * So a second field was added asking that. THE BANDS DID NOT MOVE and
 * `scene number` stays in the table at its measured 100% / 0%. Adding a
 * question is not the same act as loosening a threshold to admit an answer,
 * and the difference is only auditable if the addition is written down.
 *
 * ── WHAT THIS MEASURES WITH, AND WHAT IT REFUSES TO REIMPLEMENT ──
 *
 * Scenes come from `parseScreenplay`, story days from `storyDayCandidates` with
 * the operation log applied through `storyDayState` — the same three functions
 * the product runs. A measurement with its own copy of a rule measures the
 * copy. The DB side is read by DERIVED KEY (`p:`/`m:`/`a:`), never by row uuid
 * and never by array position; the two scripts are matched to their database
 * rows by SHA-256, not by filename and not by list order.
 *
 * ── REDACTION ──
 *
 * Every figure here is a COUNT. No slug, character cue, garment word, location
 * or line of dialogue is printed, at any verbosity. The scripts are referred to
 * as SCRIPT-A and SCRIPT-B, assigned by sha256 sort order so the labels are
 * stable across runs and carry no information about which film is which.
 *
 * Usage:
 *   npx tsx scripts/breakdown-fields.mts
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import postgres from 'postgres';

import { aggregationKey } from '@costume/llm';

import { parseScreenplay } from '../packages/screenplay-parser/src/parse.js';
import { storyDayCandidates } from '../packages/screenplay-parser/src/story-day.js';
import type { Scene } from '../packages/screenplay-parser/src/types.js';

const HOME = process.env['HOME'] ?? '';
const SCRIPT_FILES = [
  path.join(HOME, 'costume-scripts', 'b6e79db9.pdf'),
  path.join(HOME, 'costume-scripts', '7c6e7a09-72bb-4a54-b922-5244c198865a.pdf'),
];

const sql = postgres(
  `postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5433'}/costume`,
  { max: 1, onnotice: () => {} },
);

/** `p:<fingerprint>` — the same derivation `apps/api/src/breakdown/keys.ts` makes. */
function breakdownKeyOf(scene: Scene): string {
  return `p:${scene.fingerprint}`;
}

interface Loaded {
  label: string;
  sha: string;
  scriptId: string;
  scenes: Scene[];
  /** Story day index per scene, or null where the document carries no signal. */
  storyDay: (number | null)[];
  /** Provenance of the day each scene belongs to. */
  dayProvenance: (string | null)[];
  /** Open NIGHT->NIGHT transitions in the day each scene belongs to. */
  dayOpen: (number | null)[];
  scenesWithTime: number;
  dayCount: number | null;
}

/** One measured field. `n` over `d`, with the scope its denominator names. */
interface Field {
  group: string;
  name: string;
  scope: 'scene' | 'scene-character' | 'costume' | 'garment' | 'character';
  /** Non-empty count. */
  n: number;
  /** Denominator. */
  d: number;
  /** Where the value comes from, for the report. */
  source: string;
  /**
   * How many DISTINCT values the field takes across the filled rows. `null`
   * where the field is a pure presence flag and distinctness is meaningless.
   *
   * One distinct value means the column is constant: full, and empty of
   * information. See the header.
   */
  distinct: number | null;
}

function pct(n: number, d: number): number {
  return d === 0 ? 0 : (n / d) * 100;
}

function band(
  a: Field, b: Field,
): 'column' | 'column-marked' | 'note' | 'absent' | 'constant' {
  const pa = pct(a.n, a.d);
  const pb = pct(b.n, b.d);
  if (pa === 0 && pb === 0) return 'absent';
  // Distinctness is checked BEFORE the bands: a constant column is not a
  // sparse column, and calling it one would hide the more serious defect.
  if (a.distinct !== null && b.distinct !== null
      && a.distinct <= 1 && b.distinct <= 1) return 'constant';
  const lo = Math.min(pa, pb);
  const hi = Math.max(pa, pb);
  if (lo >= 90) return 'column';
  if (lo >= 20 || (hi >= 90 && lo >= 20)) return 'column-marked';
  return 'note';
}

async function load(file: string): Promise<Loaded> {
  const bytes = await readFile(file);
  const sha = createHash('sha256').update(bytes).digest('hex');

  /*
   * MATCHED BY CONTENT HASH, NOT BY FILENAME.
   *
   * The database's own id for one of these scripts happens to share a prefix
   * with its filename and the other's does not, which is exactly the kind of
   * coincidence that turns into a positional read. sha256 is the identity both
   * sides independently agree on.
   */
  const rows = await sql<{ id: string }[]>`
    select id from scripts where sha256 = ${sha}`;
  if (rows.length !== 1) {
    throw new Error(
      `expected exactly one scripts row for this file's sha256, got ${rows.length}. ` +
      'The database has not been given this script, or has it twice.',
    );
  }
  const scriptId = rows[0]?.id ?? '';

  // No `format` override: sniffing is what the product does, and pinning 'pdf'
  // here would measure a path no upload ever takes.
  const parsed = await parseScreenplay(bytes);
  const scenes = parsed.scenes;

  /*
   * The operation log, applied exactly as `storyDayState` applies it. Read
   * even though both scripts currently carry no story-day corrections: a
   * measurement that skips the correction path is not measuring the product's
   * path, and the day it stops being true nothing would say so.
   */
  const ops = await sql<{ seq: number; kind: string; body: unknown }[]>`
    select seq, kind, body from breakdown_operations
     where script_id = ${scriptId} order by seq`;
  const keyToIndex = new Map<string, number>();
  scenes.forEach((s, i) => keyToIndex.set(breakdownKeyOf(s), i));

  const corrections = ops.flatMap((o) => {
    if (!o.kind.startsWith('story_day_')) return [];
    const body = o.body as { sceneKey?: string } | null;
    const key = body?.sceneKey;
    if (key === undefined) return [];
    const idx = keyToIndex.get(key);
    if (idx === undefined) return [];
    return [{ sceneIndex: idx, kind: o.kind as never, seq: o.seq }];
  });

  const days = storyDayCandidates(scenes, corrections);

  const storyDay: (number | null)[] = scenes.map(() => null);
  const dayProvenance: (string | null)[] = scenes.map(() => null);
  const dayOpen: (number | null)[] = scenes.map(() => null);
  for (const d of days.days) {
    for (let i = d.startsAtScene; i <= d.endsAtScene && i < scenes.length; i += 1) {
      storyDay[i] = d.index;
      dayProvenance[i] = d.provenance;
      dayOpen[i] = d.openTransitions;
    }
  }

  return {
    label: '', sha, scriptId, scenes, storyDay, dayProvenance, dayOpen,
    scenesWithTime: days.scenesWithTime,
    dayCount: days.dayCount,
  };
}

/**
 * THE ROW THE RULE CANNOT PRODUCE.
 *
 * Every derivation here has one. `storyDayCandidates` assigns each scene to at
 * most one day and days are contiguous and ordered, so a scene carrying a day
 * index that is not monotonic across document order is impossible — and it is
 * precisely what an off-by-one in the expansion loop above would produce. The
 * table is not read until this has run.
 */
function assertImpossibilities(l: Loaded): void {
  let last = 0;
  l.storyDay.forEach((d, i) => {
    if (d === null) return;
    if (d < last) {
      throw new Error(
        `impossible: scene ${i} is in day ${d} after day ${last}; ` +
        'storyDayCandidates emits contiguous ordered days, so this is the expansion, not the rule',
      );
    }
    last = d;
  });
  const withTime = l.scenes.filter((s) => s.timeOfDay !== null).length;
  if (withTime !== l.scenesWithTime) {
    throw new Error(
      `impossible: counted ${withTime} scenes with a resolved time, the rule reported ` +
      `${l.scenesWithTime}. One of the two is reading a different scene list.`,
    );
  }
}

interface DbSide {
  /** breakdown_key -> analysis row, current and ok only. */
  analyses: Map<string, AnalysisRow>;
  /** scene key -> the current looks whose span covers it. */
  looksByScene: Map<string, { notes: string | null; items: unknown; character: string }[]>;
  looks: { costume_key: string; notes: string | null; items: unknown; character: string }[];
  /** Span keys on CURRENT looks that resolve to no scene in this parse. */
  unresolvableSpanKeys: number;
  totalSpanKeys: number;
  imagesByCostume: Map<string, number>;
  statesByCostume: Map<string, number>;
  choicesByCostume: Map<string, number>;
  /** Garment-level: how many garment rows carry a chosen attribute. */
  garmentTotal: number;
  garmentChosen: number;
  garmentSpecified: number;
  /** Garments carrying BOTH a script colour and a chosen colour. Must be empty. */
  bothSpecifiedAndChosen: string[];
  /** Non-vacuity witnesses for the check above — see `assertDisjoint`. */
  chosenColourGarments: number;
  specifiedColourGarments: number;
}

type AnalysisRow = {
  breakdown_key: string;
  costume_brief: string | null;
  mood_tag: string | null;
  mood_declined: boolean | null;
  mood_applicable: boolean | null;
  background_count: number | null;
  setting_type: string | null;
  weather: string | null;
  continuity_notes: string[] | null;
  present_characters: string[] | null;
  garments: unknown;
};
type LookRow = {
  costume_key: string; character: string; scene_keys: string[] | null;
  notes: string | null; items: unknown;
};

async function loadDb(scriptId: string, sceneKeys: ReadonlySet<string>): Promise<DbSide> {
  const analyses = new Map<string, AnalysisRow>();
  const a = await sql<AnalysisRow[]>`
    select breakdown_key, costume_brief, mood_tag, mood_declined, mood_applicable,
           background_count, setting_type, weather, continuity_notes,
           present_characters, garments
      from scene_analyses
     where script_id = ${scriptId} and is_current and status = 'ok'`;
  for (const r of a) analyses.set(r.breakdown_key, r);

  const l = await sql<LookRow[]>`
    select costume_key, character, scene_keys, notes, items
      from costume_looks where script_id = ${scriptId} and is_current and status = 'ok'`;
  const looksByScene = new Map<string, { notes: string | null; items: unknown; character: string }[]>();
  for (const r of l) {
    for (const k of (r.scene_keys as string[] | null) ?? []) {
      const list = looksByScene.get(k) ?? [];
      list.push({ notes: r.notes, items: r.items, character: r.character });
      looksByScene.set(k, list);
    }
  }

  const countBy = async (
    rowsP: Promise<{ costume_key: string; n: number }[]>,
  ): Promise<Map<string, number>> =>
    new Map((await rowsP).map((r) => [r.costume_key, r.n]));

  /*
   * GARMENT-LEVEL PROVENANCE, which is the whole point of item 2's obligation.
   * A garment is `specified` when the script's own item text names an
   * attribute, and `chosen` when a designer picked one. The two are disjoint by
   * construction — see `pathForGarment` — so counting both tells us how many
   * garments have ANY provenance to print.
   */
  const ch = await sql<{ n: number }[]>`
    select count(*)::int as n from garment_choices
     where script_id = ${scriptId} and chosen is not null`;

  let garmentTotal = 0;
  let garmentSpecified = 0;
  const { specifiedAttributes } = await import('../apps/api/src/images/attributes.js');

  /*
   * THE ROW `pathForGarment` SAYS CANNOT EXIST.
   *
   * That function's contract is that `chosen` and `specified` are disjoint by
   * construction: the proposer skips a garment the script already describes, so
   * a garment with a script-stated colour has no chosen colour. The whole
   * printed provenance mark rests on it — if one garment could be both, "the
   * script said this" and "the designer decided this" would have to appear on
   * the same line and the mark would mean nothing.
   *
   * A measurement of a rule asserts the rule's own impossibilities. This
   * collects the violations and the caller throws on them, BEFORE any table is
   * read. If it ever fires, item 2 cannot be built as specified and that is the
   * finding, not a number to average away.
   */
  const chosenColourAt = new Map<string, true>();
  /*
     * 0064 MOVED THIS TABLE OFF THE SPAN HASH. A choice is keyed on
     * `change_key` — where the costume change begins — so it is joined back to
     * the span here, in SQL, by the same derivation the migration's backfill
     * used. Everything downstream keeps seeing `costume_key` and is unchanged.
     * LEFT JOIN so a choice whose anchor resolves to nothing still appears,
     * rather than silently leaving the row count.
     */
  const chRows = await sql<{ costume_key: string; aggregation_key: string; chosen: unknown }[]>`
    select cl.costume_key, gc.aggregation_key, gc.chosen
      from garment_choices gc
      left join costume_looks cl
        on cl.is_current and cl.script_id = gc.script_id
       and 'c:' || cl."character" || ':' || cl.scene_keys[1] = gc.change_key
     where gc.script_id = ${scriptId} and gc.chosen is not null`;
  for (const c of chRows) {
    const list = (c.chosen as { kind?: string }[] | null) ?? [];
    if (list.some((x) => x?.kind === 'colour')) {
      chosenColourAt.set(`${c.costume_key}\u0000${c.aggregation_key}`, true);
    }
  }

  const bothSpecifiedAndChosen: string[] = [];
  let specifiedColourGarments = 0;
  for (const r of l) {
    const items = (r.items as { item?: string }[] | null) ?? [];
    for (const it of items) {
      if (typeof it?.item !== 'string') continue;
      garmentTotal += 1;
      const spec = specifiedAttributes(it.item);
      if (spec.length > 0) garmentSpecified += 1;
      if (spec.some((x) => x.kind === 'colour')) specifiedColourGarments += 1;
      if (
        spec.some((x) => x.kind === 'colour')
        && chosenColourAt.has(`${r.costume_key}\u0000${aggregationKey(it.item)}`)
      ) {
        // The costume key only — never the item text, which is script material.
        bothSpecifiedAndChosen.push(r.costume_key);
      }
    }
  }

  /*
   * SPAN KEYS THAT RESOLVE TO NOTHING — COUNTED, NOT ASSUMED AWAY.
   *
   * Every consumer of `scene_keys` is written `keys.map(get).filter(defined)`,
   * so a stale key is an ABSENCE rather than a failure: the coverage figures
   * above would simply read low and nothing would say why. That is the defect
   * that cost 0-of-304 resolution after a re-parse without a single error. It
   * is counted here so the coverage rates come with the one number that says
   * whether they can be trusted.
   */
  let unresolvableSpanKeys = 0;
  let totalSpanKeys = 0;
  for (const r of l) {
    for (const k of r.scene_keys ?? []) {
      totalSpanKeys += 1;
      if (!sceneKeys.has(k)) unresolvableSpanKeys += 1;
    }
  }

  return {
    analyses,
    looksByScene,
    unresolvableSpanKeys,
    totalSpanKeys,
    looks: l.map((r) => ({
      costume_key: r.costume_key, notes: r.notes, items: r.items, character: r.character,
    })),
    imagesByCostume: await countBy(sql`
      select costume_key, count(*)::int as n from costume_images
       where script_id = ${scriptId} group by 1` as unknown as Promise<{ costume_key: string; n: number }[]>),
    statesByCostume: await countBy(sql`
      select costume_key, count(*)::int as n from garment_states
       where script_id = ${scriptId} group by 1` as unknown as Promise<{ costume_key: string; n: number }[]>),
    // Joined back to the span for the same reason as chRows above (0064).
    choicesByCostume: await countBy(sql`
      select cl.costume_key, count(*)::int as n
        from garment_choices gc
        left join costume_looks cl
          on cl.is_current and cl.script_id = gc.script_id
         and 'c:' || cl."character" || ':' || cl.scene_keys[1] = gc.change_key
       where gc.script_id = ${scriptId}
       group by 1` as unknown as Promise<{ costume_key: string; n: number }[]>),
    garmentTotal,
    garmentSpecified,
    garmentChosen: ch[0]?.n ?? 0,
    bothSpecifiedAndChosen,
    chosenColourGarments: chosenColourAt.size,
    specifiedColourGarments,
  };
}

function fieldsFor(l: Loaded, db: DbSide): Field[] {
  const S = l.scenes;
  const d = S.length;
  const keys = S.map(breakdownKeyOf);
  const analysisFor = (i: number) => db.analyses.get(keys[i] ?? '');
  const looksFor = (i: number) => db.looksByScene.get(keys[i] ?? '') ?? [];

  const count = (p: (s: Scene, i: number) => boolean): number =>
    S.reduce((t, s, i) => t + (p(s, i) ? 1 : 0), 0);

  // (scene, physically-present character) pairs — the cast denominator.
  const castPairs = S.reduce(
    (t, s) => t + s.characters.filter((c) => c.physicallyPresent).length, 0,
  );
  const castPairsWithLook = S.reduce((t, s, i) => {
    const chars = new Set(looksFor(i).map((x) => x.character.toUpperCase()));
    return t + s.characters.filter(
      (c) => c.physicallyPresent && chars.has(c.cue.toUpperCase()),
    ).length;
  }, 0);

  const costumeKeys = new Set(db.looks.map((x) => x.costume_key));
  const nCostumes = costumeKeys.size;
  const withImage = [...costumeKeys].filter((k) => (db.imagesByCostume.get(k) ?? 0) > 0).length;
  const withState = [...costumeKeys].filter((k) => (db.statesByCostume.get(k) ?? 0) > 0).length;
  const withChoice = [...costumeKeys].filter((k) => (db.choicesByCostume.get(k) ?? 0) > 0).length;

  const f = (
    group: string, name: string, scope: Field['scope'],
    n: number, den: number, source: string, distinct: number | null = null,
  ): Field => ({ group, name, scope, n, d: den, source, distinct });

  /** Distinct non-empty values a per-scene accessor takes across the document. */
  const distinctOf = (get: (s: Scene, i: number) => unknown): number => {
    const seen = new Set<string>();
    S.forEach((s, i) => {
      const v = get(s, i);
      if (v === null || v === undefined || v === '') return;
      seen.add(JSON.stringify(v));
    });
    return seen.size;
  };

  return [
    // ── The heading, all deterministic ────────────────────────────────────
    /*
     * ADDED AFTER THE FIRST RUN — see the header. Every scene has an identity
     * for the row to be addressed by: the printed number where the production
     * locked one, the document-order index otherwise. `index` is positional and
     * this file bans positional IDENTITY elsewhere; it is admissible HERE only
     * because the printed artefact is a snapshot of one parse and says so, and
     * because the alternative is a row a costume supervisor cannot refer to.
     */
    f('heading', 'scene identifier (number or index)', 'scene',
      count((s) => s.displayNumber !== null || Number.isInteger(s.index)), d,
      'parser: displayNumber ?? index', distinctOf((s) => s.displayNumber ?? s.index)),
    f('heading', 'scene number', 'scene',
      count((s) => s.displayNumber !== null), d, 'parser: Scene.displayNumber',
      distinctOf((s) => s.displayNumber)),
    f('heading', 'INT/EXT', 'scene',
      count((s) => s.intExt !== null), d, 'parser: Scene.intExt',
      distinctOf((s) => s.intExt)),
    f('heading', 'location', 'scene',
      count((s) => s.location !== null), d, 'parser: Scene.location',
      distinctOf((s) => s.location)),
    f('heading', 'sub-location', 'scene',
      count((s) => s.subLocation !== null), d, 'parser: Scene.subLocation',
      distinctOf((s) => s.subLocation)),
    f('heading', 'time of day (resolved)', 'scene',
      count((s) => s.timeOfDay !== null), d, 'parser: Scene.timeOfDay',
      distinctOf((s) => s.timeOfDay)),
    f('heading', 'time of day (as printed)', 'scene',
      count((s) => s.timeOfDayRaw !== null), d, 'parser: Scene.timeOfDayRaw',
      distinctOf((s) => s.timeOfDayRaw)),
    f('heading', 'printed page number', 'scene',
      count((s) => s.printedPageStart !== null), d, 'parser: Scene.printedPageStart',
      distinctOf((s) => s.printedPageStart)),
    f('heading', 'physical page', 'scene',
      count((s) => s.pageStart > 0), d, 'parser: Scene.pageStart',
      distinctOf((s) => s.pageStart)),
    f('heading', 'eighths', 'scene',
      count((s) => s.eighths > 0), d, 'parser: Scene.eighths',
      distinctOf((s) => s.eighths)),
    f('heading', 'eighths MEASURED (not estimated)', 'scene',
      count((s) => s.eighthsSource === 'measured'), d, 'parser: Scene.eighthsSource',
      distinctOf((s) => s.eighthsSource)),

    // ── Derived time ──────────────────────────────────────────────────────
    f('story day', 'story day assigned', 'scene',
      l.storyDay.filter((x) => x !== null).length, d, 'rule: storyDayCandidates',
      distinctOf((_s, i) => l.storyDay[i])),
    f('story day', '  ...of which OBSERVED', 'scene',
      l.dayProvenance.filter((x) => x === 'observed').length, d, 'rule: StoryDay.provenance',
      distinctOf((_s, i) => l.dayProvenance[i])),
    f('story day', '  ...of which ASSUMED', 'scene',
      l.dayProvenance.filter((x) => x === 'assumed').length, d, 'rule: StoryDay.provenance'),
    f('story day', '  ...of which CHOSEN by a person', 'scene',
      l.dayProvenance.filter((x) => x === 'chosen').length, d, 'log: story_day_start'),
    f('story day', 'in a day with an OPEN night->night', 'scene',
      l.dayOpen.filter((x) => x !== null && x > 0).length, d, 'rule: StoryDay.openTransitions'),

    // ── Cast ──────────────────────────────────────────────────────────────
    f('cast', 'scene has >=1 present character', 'scene',
      count((s) => s.characters.some((c) => c.physicallyPresent)), d, 'parser: Scene.characters'),
    /*
     * n === d BY CONSTRUCTION. Kept as the DENOMINATOR STATEMENT for the row
     * below it, never read as a 100% fill — a rate that cannot be anything but
     * 100% measures nothing, and printing it as a verdict would be exactly the
     * unfalsifiable assertion this repo has been bitten by.
     */
    f('cast', 'present (scene,character) pairs [denominator]', 'scene-character',
      castPairs, castPairs, 'parser: SceneCharacter.physicallyPresent'),
    f('cast', '  ...with a costume look covering', 'scene-character',
      castPairsWithLook, castPairs, 'db: costume_looks.scene_keys'),

    // ── Model output, per scene ───────────────────────────────────────────
    f('analysis', 'scene analysed at all', 'scene',
      count((_s, i) => analysisFor(i) !== undefined), d, 'db: scene_analyses'),
    f('analysis', 'costume brief', 'scene',
      count((_s, i) => {
        const x = analysisFor(i); return x !== undefined
          && typeof x.costume_brief === 'string' && x.costume_brief.trim() !== '';
      }), d, 'db: scene_analyses.costume_brief',
      distinctOf((_s, i) => analysisFor(i)?.costume_brief ?? null)),
    f('analysis', 'mood (applicable, not declined)', 'scene',
      count((_s, i) => {
        const x = analysisFor(i);
        return x !== undefined && x.mood_tag !== null && x.mood_declined !== true;
      }), d, 'db: scene_analyses.mood_tag',
      distinctOf((_s, i) => analysisFor(i)?.mood_tag ?? null)),
    f('analysis', 'extras / background count', 'scene',
      count((_s, i) => (analysisFor(i)?.background_count ?? null) !== null), d,
      'db: scene_analyses.background_count',
      distinctOf((_s, i) => analysisFor(i)?.background_count ?? null)),
    f('analysis', 'weather', 'scene',
      count((_s, i) => {
        const w = analysisFor(i)?.weather; return typeof w === 'string' && w.trim() !== '';
      }), d, 'db: scene_analyses.weather',
      distinctOf((_s, i) => analysisFor(i)?.weather ?? null)),
    f('analysis', 'setting type', 'scene',
      count((_s, i) => {
        const w = analysisFor(i)?.setting_type; return typeof w === 'string' && w.trim() !== '';
      }), d, 'db: scene_analyses.setting_type',
      distinctOf((_s, i) => analysisFor(i)?.setting_type ?? null)),
    f('analysis', 'continuity notes', 'scene',
      count((_s, i) => (analysisFor(i)?.continuity_notes ?? []).length > 0), d,
      'db: scene_analyses.continuity_notes'),

    // ── Costume, per scene and per costume ────────────────────────────────
    f('costume', 'scene covered by >=1 look', 'scene',
      count((_s, i) => looksFor(i).length > 0), d, 'db: costume_looks.scene_keys'),
    f('costume', 'scene with a look NOTE', 'scene',
      count((_s, i) => looksFor(i).some(
        (x) => typeof x.notes === 'string' && x.notes.trim() !== '')), d,
      'db: costume_looks.notes',
      distinctOf((_s, i) => looksFor(i).map((x) => x.notes).filter((x) => x) .join('|') || null)),
    f('costume', 'scene with >=1 garment item', 'scene',
      count((_s, i) => looksFor(i).some(
        (x) => Array.isArray(x.items) && x.items.length > 0)), d,
      'db: costume_looks.items'),
    f('costume', 'costumes with an image', 'costume',
      withImage, nCostumes, 'db: costume_images'),
    f('costume', 'costumes with a condition state', 'costume',
      withState, nCostumes, 'db: garment_states'),
    f('costume', 'costumes with a chosen attribute', 'costume',
      withChoice, nCostumes, 'db: garment_choices'),

    // ── Garment provenance — item 2's obligation ──────────────────────────
    f('provenance', 'garments the SCRIPT specifies an attribute for', 'garment',
      db.garmentSpecified, db.garmentTotal, 'attributes.specifiedAttributes(item)'),
    f('provenance', 'garment choice rows a DESIGNER made', 'garment',
      db.garmentChosen, db.garmentTotal, 'db: garment_choices.chosen'),
  ];
}

/** Fields an industry breakdown expects that this product holds NO source for. */
const NO_SOURCE: { field: string; why: string }[] = [
  { field: 'actor name', why: 'characters table holds canonical_name (the CHARACTER). No cast list is ever ingested.' },
  { field: 'shooting day / schedule', why: 'story day is a STORY fact. Nothing here models a shooting schedule.' },
  { field: 'costume change number', why: 'looks are derived spans; nobody numbers them for continuity yet.' },
  { field: 'props / vehicles / animals / stunts / SFX', why: 'other departments’ breakdown categories. Never extracted.' },
  { field: 'fitting date / fitting status', why: 'no production-calendar model exists.' },
  { field: 'costume budget per scene', why: 'rate_cards price MODEL spend, not garments.' },
];

async function main(): Promise<void> {
  const loaded: Loaded[] = [];
  for (const file of SCRIPT_FILES) loaded.push(await load(file));
  loaded.sort((a, b) => a.sha.localeCompare(b.sha));
  loaded.forEach((l, i) => { l.label = i === 0 ? 'SCRIPT-A' : 'SCRIPT-B'; });
  for (const l of loaded) assertImpossibilities(l);

  const sides = await Promise.all(loaded.map(
    (l) => loadDb(l.scriptId, new Set(l.scenes.map(breakdownKeyOf))),
  ));

  /*
   * NON-VACUITY FIRST. An intersection is empty when either side is, and
   * "0 garments are both" would then be a true sentence about nothing — the
   * unfalsifiable assertion this repo keeps finding on the far side of a read.
   * Both witnesses are asserted before the intersection is believed.
   */
  const chosenColours = sides.reduce((t, s2) => t + s2.chosenColourGarments, 0);
  const specColours = sides.reduce((t, s2) => t + s2.specifiedColourGarments, 0);
  if (chosenColours === 0 || specColours === 0) {
    throw new Error(
      `the disjointness check is VACUOUS: ${chosenColours} garments with a chosen ` +
      `colour, ${specColours} with a script-specified one. An empty intersection ` +
      'proves nothing when a side is empty.',
    );
  }

  sides.forEach((side, i) => {
    if (side.bothSpecifiedAndChosen.length > 0) {
      throw new Error(
        `impossible: ${side.bothSpecifiedAndChosen.length} garment(s) on ` +
        `${(loaded[i] as Loaded).label} carry BOTH a script-specified colour and a ` +
        'chosen one. pathForGarment treats these as disjoint, so either that is ' +
        'wrong or this join is. The printed provenance mark cannot be built until ' +
        `it is settled. Costume keys: ${side.bothSpecifiedAndChosen.slice(0, 5).join(', ')}`,
      );
    }
  });
  console.log(
    `impossibility check: 0 garments are both specified and chosen, on both scripts ` +
    `(non-vacuous: ${specColours} specified-colour garments vs ${chosenColours} chosen-colour garments)`,
  );
  const tables = loaded.map((l, i) => fieldsFor(l, sides[i] as DbSide));

  console.log('CANDIDATE BREAKDOWN FIELDS — FILL RATE ON BOTH REAL SCRIPTS');
  console.log('='.repeat(100));
  for (const l of loaded) {
    console.log(
      `${l.label}: ${l.scenes.length} scenes, ` +
      `${l.dayCount === null ? 'no story-day signal' : `${l.dayCount} candidate story days`}, ` +
      `${l.scenesWithTime} scenes with a resolved time`,
    );
  }
  loaded.forEach((l, i) => {
    const side = sides[i] as DbSide;
    console.log(
      `${l.label}: span keys on current looks ${side.totalSpanKeys}, ` +
      `of which UNRESOLVABLE against this parse ${side.unresolvableSpanKeys}` +
      (side.unresolvableSpanKeys > 0
        ? '  <- costume coverage below is UNDERSTATED by this much'
        : '  <- costume coverage below is not understated by stale keys'),
    );
  });
  console.log('='.repeat(100));
  console.log();

  const a0 = tables[0] as Field[];
  const b0 = tables[1] as Field[];

  const head = `${'field'.padEnd(40)} ${'scope'.padEnd(16)} ${'SCRIPT-A'.padStart(18)} ${'SCRIPT-B'.padStart(18)} ${'distinct A/B'.padStart(13)}  verdict`;
  console.log(head);
  console.log('-'.repeat(head.length + 8));

  let group = '';
  const verdicts: { f: Field; v: string }[] = [];
  a0.forEach((fa, i) => {
    const fb = b0[i] as Field;
    if (fa.group !== group) { group = fa.group; console.log(`\n[${group.toUpperCase()}]`); }
    const v = band(fa, fb);
    verdicts.push({ f: fa, v });
    const cell = (x: Field) => `${x.n}/${x.d} ${pct(x.n, x.d).toFixed(1).padStart(5)}%`;
    const dv = fa.distinct === null && fb.distinct === null
      ? '-' : `${fa.distinct ?? '-'}/${fb.distinct ?? '-'}`;
    console.log(
      `${fa.name.padEnd(40)} ${fa.scope.padEnd(16)} ${cell(fa).padStart(18)} ` +
      `${cell(fb).padStart(18)} ${dv.padStart(13)}  ${v}`,
    );
  });

  console.log();
  console.log('='.repeat(100));
  console.log('VERDICT BY PRE-REGISTERED BAND');
  console.log('='.repeat(100));
  for (const v of ['column', 'column-marked', 'note', 'constant', 'absent'] as const) {
    const hits = verdicts.filter((x) => x.v === v);
    console.log(`\n${v.toUpperCase()} (${hits.length}):`);
    for (const h of hits) console.log(`  - ${h.f.name}   [${h.f.source}]`);
  }

  console.log();
  console.log('='.repeat(100));
  console.log('NO SOURCE AT ALL — gaps to state, never to fabricate');
  console.log('='.repeat(100));
  for (const g of NO_SOURCE) console.log(`  - ${g.field}\n      ${g.why}`);

  await sql.end();
}

await main();
