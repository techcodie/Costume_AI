/**
 * WHAT THE CORPUS IS STRUCTURALLY EMPTY OF.
 *
 * ── WHY THIS EXISTS ──
 *
 * `costume.split.wardrobe_line.v1` fires ZERO times across all 57 fixtures.
 * That was found by accident, while measuring something else, and it
 * invalidated a conclusion on the spot: "0 of 37 findings had a described
 * change" reads as a false-positive rate of zero and is nothing of the kind —
 * an absence has no denominator.
 *
 * Conclusions have been resting on this corpus all session. So every signal the
 * parser or the derivations can emit is counted here, corpus beside real
 * scripts, and **every zero is listed explicitly**. A signal at zero in the
 * corpus is one the corpus CANNOT BE USED TO MEASURE, and any past conclusion
 * drawn from its absence is vacuous rather than negative.
 *
 * ── THE VOCABULARIES ARE EXHAUSTIVE BY CONSTRUCTION ──
 *
 * Where a union type exists, the counter is a `Record<Union, number>` object
 * literal. TypeScript rejects a missing key and rejects an extra one, so a
 * signal added to the product cannot silently fail to appear in this census —
 * which is the same failure this file exists to expose, one level up.
 *
 * Where the vocabulary is a runtime constant (`RULES`, `COSTUME_RULES`,
 * `OPERATION_KINDS`) it is read from that constant. Nothing here is a
 * hand-maintained third copy.
 *
 * ── AND ITS OWN IMPOSSIBILITIES ARE ASSERTED ──
 *
 * CLAUDE.md: a measurement of a rule's output must assert the rule's own
 * impossibilities. A census that silently drops an unrecognised value would
 * report a zero for a signal that IS present under a name it did not expect —
 * which is precisely the class of error it was written to catch.
 *
 * Usage:
 *   npx tsx scripts/corpus-signal-census.mts
 *   POSTGRES_PORT=5433 npx tsx scripts/corpus-signal-census.mts --db
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { parseScreenplay } from '../packages/screenplay-parser/src/parse.js';
import { RULES } from '../packages/screenplay-parser/src/rules/registry.js';
import { storyDayCandidates } from '../packages/screenplay-parser/src/story-day.js';
import type { ElementType, Scene, SceneKind } from '../packages/screenplay-parser/src/types.js';
import { COSTUME_RULES, deriveCostumes } from '../apps/api/src/budget/costumes.js';
import { OPERATION_KINDS } from '../apps/api/src/breakdown/types.js';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const CORPUS = path.join(HERE, '..', 'packages', 'screenplay-parser', 'test', 'corpus', 'scripts');

/**
 * SIGNALS A SOURCE CANNOT SEE AT ALL, as opposed to signals it saw zero of.
 *
 * The distinction is the whole subject of this file and it applies to the file
 * itself. `scenes.body_elements` drops sluglines and page furniture by design,
 * and stores no dual-dialogue column — so those are not measured zeros in the
 * real column, they are absences of instrumentation, and printing `0` would
 * make this census commit the error it exists to expose.
 */
const UNMEASURABLE_IN_DB = new Set([
  'element type::slugline',
  'element type::page_furniture',
  'element type::title_page',
  'scene flag::dual dialogue',
]);

/** name -> vocabulary -> count. One census, filled from either source. */
type Census = Map<string, Map<string, number>>;

function bump(census: Census, signal: string, value: string, by = 1): void {
  const inner = census.get(signal) ?? new Map<string, number>();
  inner.set(value, (inner.get(value) ?? 0) + by);
  census.set(signal, inner);
}

/**
 * Seed every value a vocabulary can take, at zero.
 *
 * WITHOUT THIS THE CENSUS CANNOT REPORT A ZERO AT ALL — an unseen value would
 * simply be absent from the map, and "absent" and "zero" would print the same
 * way, which is the exact confusion the file exists to end.
 */
function seed(census: Census, signal: string, values: readonly string[]): void {
  const inner = census.get(signal) ?? new Map<string, number>();
  for (const v of values) if (!inner.has(v)) inner.set(v, 0);
  census.set(signal, inner);
}

/*
 * ── THE UNION VOCABULARIES, EXHAUSTIVE BY THE TYPE CHECKER ──
 *
 * `Record<Union, 0>` is checked both ways: a missing member is an error and an
 * invented one is an error. Adding a member to `SceneKind` breaks this file
 * until somebody adds it here, which is the point.
 */
const SCENE_KINDS: Record<SceneKind, 0> = {
  standard: 0, montage: 0, series_of_shots: 0, intercut: 0,
};
const ELEMENT_TYPES: Record<ElementType, 0> = {
  slugline: 0, action: 0, character: 0, super: 0, dialogue: 0, parenthetical: 0,
  transition: 0, shot: 0, page_furniture: 0, title_page: 0, unknown: 0,
};
const INT_EXT: Record<'INT' | 'EXT' | 'INT/EXT' | 'EST' | 'none', 0> = {
  INT: 0, EXT: 0, 'INT/EXT': 0, EST: 0, none: 0,
};
const EIGHTHS_SOURCE: Record<'measured' | 'estimated', 0> = { measured: 0, estimated: 0 };
const STORY_DAY_REASON: Record<'left-night' | 'stated-jump', 0> = {
  'left-night': 0, 'stated-jump': 0,
};
const PROVENANCE: Record<'observed' | 'assumed' | 'chosen', 0> = {
  observed: 0, assumed: 0, chosen: 0,
};

/** `BoundaryRuleId` = the registry's ids plus three the registry does not hold. */
const BOUNDARY_RULES = [
  ...RULES.map((r) => r.id),
  'declared.fdx', 'declared.fountain', 'fallback.whole-document',
];

function seedAll(census: Census): void {
  seed(census, 'boundary rule', BOUNDARY_RULES);
  seed(census, 'scene kind', Object.keys(SCENE_KINDS));
  seed(census, 'element type', Object.keys(ELEMENT_TYPES));
  seed(census, 'int/ext', Object.keys(INT_EXT));
  seed(census, 'eighths source', Object.keys(EIGHTHS_SOURCE));
  seed(census, 'story-day reason', Object.keys(STORY_DAY_REASON));
  seed(census, 'story-day provenance', Object.keys(PROVENANCE));
  seed(census, 'costume rule', [...COSTUME_RULES]);
  seed(census, 'operation kind', [...OPERATION_KINDS]);
  seed(census, 'scene flag', [
    'omitted', 'revision marked', 'intercut with', 'numbered',
    'time inherited', 'time resolved', 'dual dialogue',
  ]);
}

/**
 * Count everything one parsed script emits.
 *
 * `lines` is the parser's own classified line stream. It is passed separately
 * because `Scene` DOES NOT CARRY ELEMENTS — `bodyElements` is a DTO field that
 * `persist.ts` builds — and reading `s.bodyElements` off a parser Scene yields
 * `undefined`, which this census would then have reported as ELEVEN ZEROS.
 *
 * That false zero was produced by the first run of this very file, which is
 * the strongest possible argument for the impossibility assertions below: a
 * census that cannot see a signal reports it as absent, and absent is exactly
 * what it was written to make legible.
 */
function countScript(
  census: Census, scenes: readonly Scene[], lines?: readonly { type: string }[],
): void {
  for (const s of scenes) {
    /*
     * IMPOSSIBILITY: every value below comes from a closed union. A value the
     * census does not know is a vocabulary that moved without this file
     * following, and silently dropping it would report a ZERO for a signal that
     * is present — the exact error this census exists to catch.
     */
    if (!BOUNDARY_RULES.includes(s.boundaryRuleId)) {
      throw new Error(`impossible: boundary rule "${s.boundaryRuleId}" is not in the registry`);
    }
    if (!(s.sceneKind in SCENE_KINDS)) {
      throw new Error(`impossible: scene kind "${s.sceneKind}" is not in SceneKind`);
    }
    bump(census, 'boundary rule', s.boundaryRuleId);
    bump(census, 'scene kind', s.sceneKind);
    bump(census, 'int/ext', s.intExt ?? 'none');
    bump(census, 'eighths source', s.eighthsSource);

    if (s.omitted) bump(census, 'scene flag', 'omitted');
    if (s.revisionMarked) bump(census, 'scene flag', 'revision marked');
    if (s.intercutWith.length > 0) bump(census, 'scene flag', 'intercut with');
    if (s.displayNumber !== null) bump(census, 'scene flag', 'numbered');
    if (s.timeOfDayInherited) bump(census, 'scene flag', 'time inherited');
    if (s.timeOfDay !== null) bump(census, 'scene flag', 'time resolved');

    for (const c of s.characters) {
      for (const e of c.extensions) bump(census, 'cue extension', e.toUpperCase());
      if (!c.speaking) bump(census, 'roster', 'non-speaking');
      else bump(census, 'roster', 'speaking');
    }
    for (const e of (s as unknown as { bodyElements?: { type: string }[] }).bodyElements ?? []) {
      if (!(e.type in ELEMENT_TYPES)) {
        throw new Error(`impossible: element type "${e.type}" is not in ElementType`);
      }
      bump(census, 'element type', e.type);
    }
    bump(census, 'time of day', s.timeOfDay ?? 'none');
  }

  for (const l of lines ?? []) {
    if (!(l.type in ELEMENT_TYPES)) {
      throw new Error(`impossible: element type "${l.type}" is not in ElementType`);
    }
    bump(census, 'element type', l.type);
    /*
     * DUAL DIALOGUE LIVES ON THE LINE, not on the scene. Seeded but never
     * incremented in the first version of this file, which printed it as a zero
     * on a corpus containing two fixtures named after it. Third false zero this
     * census produced about itself.
     */
    const column = (l as { column?: string | null }).column;
    if (column !== null && column !== undefined) bump(census, 'scene flag', 'dual dialogue');
  }

  const story = storyDayCandidates(scenes);
  for (const b of story.boundaries) bump(census, 'story-day reason', b.reason);
  for (const d of story.days) {
    bump(census, 'story-day provenance', d.provenance);
    bump(census, 'story-day exposure', d.openTransitions > 0 ? 'exposed' : 'settled');
    if (d.settledTransitions > 0) bump(census, 'story-day exposure', 'settled by a person');
  }
  if (story.dayCount === null) bump(census, 'story-day exposure', 'no signal');

  const costumes = deriveCostumes(
    scenes.map((s, i) => ({ ...s, id: String(i), metadata: null, moodTag: null, moodLabel: null })) as never,
  );
  for (const c of costumes) {
    if (!(COSTUME_RULES as readonly string[]).includes(c.startedBy)) {
      throw new Error(`impossible: costume rule "${c.startedBy}" is not in COSTUME_RULES`);
    }
    bump(census, 'costume rule', c.startedBy);
  }
}

async function corpusCensus(): Promise<Census> {
  const census: Census = new Map();
  seedAll(census);
  for (const file of (await readdir(CORPUS)).sort()) {
    try {
      const bytes = new Uint8Array(await readFile(path.join(CORPUS, file)));
      const result = await parseScreenplay(bytes, { diagnostics: false });
      countScript(census, result.scenes, result.lines);
    } catch (error) {
      // A parse failure is not a signal count; an IMPOSSIBILITY is, and must
      // not be swallowed as one.
      if (error instanceof Error && error.message.startsWith('impossible:')) throw error;
    }
  }
  return census;
}

async function databaseCensus(): Promise<Census> {
  const { default: postgres } = await import('postgres');
  const port = process.env['POSTGRES_PORT'] ?? '5432';
  const sql = postgres(
    process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${port}/costume`,
    { max: 1, onnotice: () => {} },
  );
  const census: Census = new Map();
  seedAll(census);
  try {
    const scripts = await sql<{ id: string }[]>`select id from scripts`;
    for (const script of scripts) {
      const rows = await sql<Record<string, unknown>[]>`
        select s.slug, s.body, s.time_of_day, s.time_of_day_raw, s.time_of_day_inherited,
               s.fingerprint, s.int_ext, s.eighths_source, s.omitted, s.scene_kind,
               s.intercut_with, s.revision_marked, s.boundary_rule_id, s.display_number,
               s.body_elements,
               (select coalesce(json_agg(json_build_object(
                  'cue', sc.cue, 'speaking', sc.speaking, 'extensions', sc.extensions)), '[]'::json)
                from scene_characters sc where sc.scene_id = s.id) as characters
        from scenes s where s.script_id = ${script.id}::uuid order by s.order_key asc`;
      const scenes = rows.map((r, i) => ({
        index: i,
        slug: r['slug'], body: r['body'],
        timeOfDay: r['time_of_day'], timeOfDayRaw: r['time_of_day_raw'],
        timeOfDayInherited: r['time_of_day_inherited'],
        fingerprint: r['fingerprint'],
        intExt: r['int_ext'], eighthsSource: r['eighths_source'],
        omitted: r['omitted'], sceneKind: r['scene_kind'],
        intercutWith: r['intercut_with'] ?? [],
        revisionMarked: r['revision_marked'],
        boundaryRuleId: r['boundary_rule_id'],
        displayNumber: r['display_number'],
        bodyElements: r['body_elements'] ?? [],
        characters: r['characters'] ?? [],
      })) as unknown as Scene[];
      countScript(census, scenes);
    }

    /*
     * SIGNALS THAT ONLY EXIST ONCE SOMETHING IS WRITTEN. The corpus cannot
     * carry any of these at all — they are operations, tags and model output —
     * so their corpus column is structurally zero rather than measured zero,
     * and the report says which.
     */
    const ops = await sql<{ kind: string; n: string }[]>`
      select kind, count(*)::text as n from breakdown_operations group by kind`;
    for (const o of ops) bump(census, 'operation kind', o.kind, Number(o.n));

    const cats = await sql<{ key: string; n: string }[]>`
      select ec.key, count(bo.*)::text as n from element_categories ec
      left join breakdown_operations bo
        on bo.kind = 'tag' and bo.body->>'category' = ec.key
      group by ec.key`;
    for (const c of cats) bump(census, 'element category (tagged)', c.key, Number(c.n));

    const states = await sql<{ n: string }[]>`select count(*)::text as n from garment_states`;
    bump(census, 'model output', 'condition state', Number(states[0]?.n ?? 0));
    const images = await sql<{ n: string }[]>`select count(*)::text as n from costume_images`;
    bump(census, 'model output', 'garment image', Number(images[0]?.n ?? 0));
    const choices = await sql<{ n: string }[]>`select count(*)::text as n from garment_choices`;
    bump(census, 'model output', 'garment choice row', Number(choices[0]?.n ?? 0));
    const looks = await sql<{ n: string; noted: string }[]>`
      select count(*)::text as n,
             count(*) filter (where notes is not null and notes <> '')::text as noted
      from costume_looks where is_current`;
    bump(census, 'model output', 'current look', Number(looks[0]?.n ?? 0));
    bump(census, 'model output', 'look with a note', Number(looks[0]?.noted ?? 0));
    const analyses = await sql<{ n: string; declined: string }[]>`
      select count(*)::text as n,
             count(*) filter (where mood_declined)::text as declined
      from scene_analyses where is_current`;
    bump(census, 'model output', 'current analysis', Number(analyses[0]?.n ?? 0));
    bump(census, 'model output', 'mood declined', Number(analyses[0]?.declined ?? 0));
  } finally {
    await sql.end({ timeout: 5 });
  }
  return census;
}

async function main(): Promise<void> {
  const corpus = await corpusCensus();
  const real = process.argv.includes('--db') ? await databaseCensus() : new Map();

  const signals = [...new Set([...corpus.keys(), ...real.keys()])];
  const zeros: string[] = [];

  process.stdout.write(`${'signal / value'.padEnd(46)}${'corpus'.padStart(9)}${'real'.padStart(9)}\n`);
  for (const signal of signals) {
    process.stdout.write(`\n${signal}\n`);
    const values = [...new Set([
      ...(corpus.get(signal)?.keys() ?? []),
      ...(real.get(signal)?.keys() ?? []),
    ])].sort();
    for (const value of values) {
      const c = corpus.get(signal)?.get(value) ?? 0;
      const blind = UNMEASURABLE_IN_DB.has(`${signal}::${value}`);
      const r = real.get(signal)?.get(value) ?? 0;
      const shown = blind ? 'n/a' : String(r);
      const mark = c === 0 ? '  <- ZERO IN CORPUS' : '';
      process.stdout.write(
        `  ${value.padEnd(44)}${String(c).padStart(9)}${shown.padStart(9)}${mark}\n`,
      );
      if (c === 0) zeros.push(`${signal}: ${value}${r > 0 && !blind ? `  (real: ${r})` : ''}`);
    }
  }

  process.stdout.write(
    `\n  NOTE ON \`element type\`: the corpus column counts the PARSER'S classified\n`
    + `  line stream; the real column counts \`scenes.body_elements\`, which\n`
    + `  persist.ts builds with slugline and page_furniture DROPPED by design. A\n`
    + `  zero for either of those in the real column is a property of the COLUMN,\n`
    + `  not of the script.\n`,
  );

  process.stdout.write(`\n── THE ZERO LIST ──\n`);
  process.stdout.write(
    `  ${zeros.length} signals are ABSENT from the corpus. Each one is a\n`
    + `  property the corpus cannot be used to measure, and any conclusion\n`
    + `  drawn from its absence is vacuous rather than negative.\n\n`,
  );
  for (const z of zeros) process.stdout.write(`  ${z}\n`);
}

await main();
