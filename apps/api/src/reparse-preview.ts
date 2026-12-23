/**
 * WHAT A RE-PARSE WOULD DO, BEFORE IT DOES IT.
 *
 * ── WHY THIS EXISTS ──
 *
 * A re-parse deletes every scene row for a script and inserts a new breakdown.
 * It is the most destructive action in the product and it was the only one with
 * no preview: the user pressed a button and found out afterwards.
 *
 * It is also the action that ate ~500 scene analyses — 196 scenes of paid model
 * output — while reporting `conflicts: 0` beside it, correctly, because
 * conflicts are about operations and nothing was about the analyses. A number
 * that is right about its own subject and read as covering everything is this
 * project's most repeated failure, and a preview is the direct answer to it.
 *
 * ── IT SHARES `matchScenes` WITH THE REAL THING ──
 *
 * The preview and the re-parse compute the SAME match, from the same function.
 * A preview with its own matching logic is a second implementation free to
 * disagree with the one that runs — and it would disagree exactly when it
 * mattered, because the interesting cases are the unusual ones.
 *
 * ── AND IT PARSES FOR REAL ──
 *
 * There is no way to say what a re-parse would do without running the parser:
 * the whole question is what the CURRENT parser makes of these bytes. So this
 * parses, matches, counts — and writes nothing. Same bytes, same code path, no
 * transaction that changes anything.
 */
import { PARSER_VERSION, type Scene } from '@costume/screenplay-parser';

import { applyOperations } from './breakdown/apply.js';
import { orphanedOperations, type OrphanedOperation } from './breakdown/orphans.js';
import type { MergeableScene, Operation, SceneRef } from './breakdown/types.js';
import { deriveCostumes } from './budget/costumes.js';
import { userBoundaries } from './budget/service.js';
import type { OrgTx } from './org-context.js';
import { parseWithinCeiling, storedHeadingHints } from './persist.js';
import { matchScenes } from './reparse.js';
import { breakdownKeyOf, loadBreakdown } from './scene-dto.js';

/**
 * A PARSED SCENE AS THE REPLAY SEES IT, before anything is persisted.
 *
 * The preview has to answer "which operations would stop applying", and that
 * question is about the breakdown the re-parse would PRODUCE — parse plus
 * replayed log — not about the raw parse. A story-day correction keyed `m:…`
 * names a merged scene, and the merge is recreated by the replay; collecting
 * against the bare parse would report it lost when it is not.
 *
 * The fields the parse cannot supply are the ones a re-parse does not carry
 * anyway: a row id (there is no row yet), the three analysis fields, which are
 * joined on `breakdown_key` at read time, and `bodyElements`, which is built
 * from a column at read time and is not part of a parse result. None is read by
 * the replay.
 */
function asMergeable(scene: Scene): MergeableScene & Scene {
  return {
    ...scene,
    /*
     * NOT A ROW ID AND NOT PRETENDING TO BE ONE. `breakdownKeyOf` returns
     * `p:<fingerprint>` for anything not prefixed `m:` or `a:`, so this value
     * is never the identity anything matches on — it is a placeholder for a
     * column that does not exist until the write happens.
     */
    id: `p:${scene.fingerprint}`,
    // Built from `body_elements` at read time; a parse result has no such field.
    // Empty rather than absent, so the replay sees the shape it expects.
    bodyElements: [],
    metadata: null,
    moodTag: null,
    moodLabel: null,
  };
}

export interface ReparsePreview {
  scriptId: string;
  parserVersionNow: string;
  parserVersionAfter: string;
  sceneCountNow: number;
  sceneCountAfter: number;

  /** How the new scenes would attach to the old ones. */
  matched: { byFingerprint: number; bySlug: number; byPosition: number; unmatched: number };
  /** Scenes that exist now and would have no counterpart. */
  dropped: number;
  /** Approvals that would be carried onto the new parse. */
  approvalsCarried: number;

  /**
   * WHAT ELSE IS ATTACHED TO THESE SCENES AND SURVIVES, counted rather than
   * asserted. The re-parse that lost 500 analyses reported only operation
   * conflicts; these are the other things a user has paid for or done.
   */
  attached: {
    /** Edits in the log; they replay onto the new parse. */
    operations: number;
    /** Model output. Keyed on fingerprint since 0021, so it survives. */
    analyses: number;
    /** Tags a person applied. Operations, so they replay. */
    tags: number;
    /** Costume looks — keyed on the script, untouched by a re-parse. */
    looks: number;
  };

  /**
   * Analyses that have a scene now and would have none after. They survive as rows —
   * nothing deletes them since 0021 — but they stop matching anything and
   * become invisible, which is worth saying before rather than after.
   *
   * By KEY, not by `dropped`: a scene matched by its heading or its place keeps
   * its approval and not its fingerprint, and the analysis is on the fingerprint.
   */
  analysesLosingTheirScene: number;

  /**
   * EVERY saved row that would lose its scene or costume, per table, the
   * analyses above included: outfit looks, garment choices, costumes, budget
   * lines, scene palettes. Only tables with something to lose are listed.
   */
  recordsLosingTheirScene: { table: string; rows: number }[];

  /**
   * OPERATIONS THAT WOULD STOP APPLYING — ENUMERATED, NOT COUNTED.
   *
   * `attached.operations` above is a count and it is the wrong instrument for
   * this question. A designer deciding whether to accept a re-parse cannot act
   * on "3": they need to know WHICH corrections, at WHICH scenes, SAYING WHAT,
   * because the answer differs completely between three stale tags on a cut
   * scene and one story-day boundary somebody spent an afternoon establishing.
   *
   * A number is a claim; the list is the evidence. Same rule the failing-test
   * report follows, for the same reason.
   *
   * Every kind: the ones whose replay declines an unresolvable scene in
   * silence, the merges, additions and approvals that would turn into conflicts,
   * and the garment choices whose costume would be a different one. An edit that
   * already does not apply is not listed: this re-parse is not what loses it.
   * Nothing here is deleted by a re-parse: the log is append-only and every
   * entry survives, pointing at an identity no current scene has.
   */
  operationsLosingTheirScene: OrphanedOperation[];

  /** Stated in the response so a renderer cannot present this as a dry run of the write. */
  writes: 'nothing';
}

/**
 * Every key a saved row can hold for this breakdown: its scenes, the parsed
 * scenes a merge covers (undo it and their analyses are back), and its costumes
 * by extent and by where they begin.
 */
async function identities(
  tx: OrgTx, scriptId: string,
  scenes: Parameters<typeof deriveCostumes>[0] & Parameters<typeof userBoundaries>[2],
  parsed: readonly { fingerprint: string }[], log: readonly Operation[],
): Promise<Set<string>> {
  const costumes = deriveCostumes(scenes, await userBoundaries(tx, scriptId, scenes, log));
  return new Set([
    ...scenes.map(breakdownKeyOf), ...parsed.map((s) => `p:${s.fingerprint}`), ...costumes.flatMap((c) => [c.id, c.changeKey]),
  ]);
}

/**
 * Current rows holding any of these keys, per table.
 *
 * The tables are read from the catalogue and not listed here: some forty hold
 * such a key, and one added later and left off a list would be lost in silence.
 * A workshop's private rows are left out: a member may not read them (0115).
 *
 * ponytail: a row naming neither a script nor a project is counted for the whole
 * organisation, so the same script in a second production can count its rows too.
 * Join each such table to its parent if that ever misleads.
 */
async function recordsKeyedOn(
  tx: OrgTx, scriptId: string, keys: string[],
): Promise<{ table: string; rows: number }[]> {
  if (keys.length === 0) return [];
  const columns = await tx<{ table: string; column: string; many: boolean }[]>`
    select c.table_name as table, c.column_name as column, c.udt_name = '_text' as many
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.column_name ~ '_keys?$' and c.udt_name in ('text', '_text')
      and has_table_privilege(format('%I.%I', c.table_schema, c.table_name), 'SELECT')
      and not exists (select 1 from pg_policies p where p.tablename = c.table_name and p.qual like '%current_vendor()%')
    order by 1, 2`;
  const out: { table: string; rows: number }[] = [];
  for (const table of new Set(columns.map((c) => c.table))) {
    const holds = columns.filter((c) => c.table === table).map((c) => (c.many
      ? tx`r.${tx(c.column)} && ${tx.array(keys)}::text[]` : tx`r.${tx(c.column)} = any(${tx.array(keys)}::text[])`));
    const [found] = await tx<{ n: number }[]>`
      select count(*)::int as n from ${tx(table)} r join scripts s on s.id = ${scriptId}::uuid
      where (${holds.reduce((a, b) => tx`${a} or ${b}`)})
        and coalesce((to_jsonb(r) ->> 'is_current')::boolean, true)
        and coalesce(to_jsonb(r) ->> 'script_id', ${scriptId}) = ${scriptId}
        and coalesce(to_jsonb(r) ->> 'project_id', s.project_id::text) = s.project_id::text`;
    if (found !== undefined && found.n > 0) out.push({ table, rows: found.n });
  }
  return out;
}

type Replayed = Pick<ReturnType<typeof applyOperations<MergeableScene>>, 'scenes' | 'conflicts'>;

/** The live edits that apply to the breakdown now and would not after, in log order. */
function operationsLosing(
  now: Replayed & { log: readonly Operation[] }, after: Replayed, lostKeys: ReadonlySet<string>,
): OrphanedOperation[] {
  const { log } = now;
  const already = new Set([...orphanedOperations(log, now.scenes), ...now.conflicts].map((o) => o.seq));
  const undone = new Set(log.flatMap((o) => (o.body.kind === 'undo' ? [o.body.undoes] : [])));
  const conflicts = new Map(after.conflicts.map((c) => [c.seq, c]));
  const nameOf = (ref: SceneRef): string => (ref.displayNumber === null ? ref.slug : `${ref.displayNumber} ${ref.slug}`);

  const loud = log.flatMap((op): OrphanedOperation[] => {
    const base = { seq: op.seq, kind: op.body.kind, createdBy: op.createdBy, createdAt: op.createdAt };
    const conflict = conflicts.get(op.seq);
    if (conflict !== undefined) {
      return [{
        ...base, reference: 'scene-ref', says: conflict.message,
        pointsAt: conflict.targets.map((t) => t.fingerprint).join(' '), named: conflict.targets.map(nameOf).join(', '),
      }];
    }
    if (op.body.kind !== 'choose_garment' || undone.has(op.seq) || !lostKeys.has(op.body.costumeKey)) return [];
    return [{
      ...base, reference: 'costume-key', says: 'chooses a garment for this costume', pointsAt: op.body.costumeKey, named: op.body.item,
    }];
  });
  return [...orphanedOperations(log, after.scenes), ...loud]
    .filter((o) => !already.has(o.seq))
    .sort((a, b) => a.seq - b.seq);
}

export async function previewReparse(
  tx: OrgTx, input: { scriptId: string; bytes: Uint8Array; password?: string | undefined },
): Promise<ReparsePreview | null> {
  const [script] = await tx<{ parser_version: string; scene_count: number | null; heading_hints: unknown }[]>`
    select parser_version, scene_count, heading_hints from scripts where id = ${input.scriptId}::uuid`;
  if (script === undefined) return null;

  const existing = await tx<{
    id: string; scene_index: number; fingerprint: string;
    slug_fingerprint: string; slug_occurrence: number; status: string;
  }[]>`
    select id, scene_index, fingerprint, slug_fingerprint, slug_occurrence, status
    from scenes where script_id = ${input.scriptId}::uuid
    order by order_key asc`;

  // Through the same door and the same ceiling as the upload: a Word script re-parses as it first parsed, and past
  // MAX_PAGES it is refused, never cut to its first pages.
  const result = await parseWithinCeiling(input.bytes, { password: input.password, headingHints: storedHeadingHints(script.heading_hints) });

  const matches = matchScenes(existing, result.scenes);
  const tally = { byFingerprint: 0, bySlug: 0, byPosition: 0, unmatched: 0 };
  let approvalsCarried = 0;
  for (const m of matches) {
    if (m.how === 'fingerprint') tally.byFingerprint += 1;
    else if (m.how === 'slug') tally.bySlug += 1;
    else if (m.how === 'position') tally.byPosition += 1;
    else tally.unmatched += 1;
    if (m.old?.status === 'approved') approvalsCarried += 1;
  }

  const matchedIds = new Set(
    matches.map((m) => m.old?.id).filter((id): id is string => id !== undefined),
  );
  const droppedScenes = existing.filter((e) => !matchedIds.has(e.id));

  const [counts] = await tx<{
    operations: string; analyses: string; tags: string; looks: string;
  }[]>`
    select
      (select count(*) from breakdown_operations
        where script_id = ${input.scriptId}::uuid)::text as operations,
      (select count(*) from scene_analyses
        where script_id = ${input.scriptId}::uuid and is_current)::text as analyses,
      (select count(*) from breakdown_operations
        where script_id = ${input.scriptId}::uuid and kind = 'tag')::text as tags,
      (select count(*) from costume_looks
        where script_id = ${input.scriptId}::uuid)::text as looks`;

  /*
   * WHAT WOULD STOP MATCHING — both breakdowns as the read path sees them, the
   * stored one and the one the re-parse WOULD produce, each with the log
   * replayed. Everything saved is keyed on an identity derived from these.
   */
  const now = await loadBreakdown(tx, input.scriptId);
  const after = applyOperations(result.scenes.map(asMergeable), now.log);
  const keysAfter = await identities(tx, input.scriptId, after.scenes, result.scenes, now.log);
  const lost = [...await identities(tx, input.scriptId, now.scenes, existing, now.log)].filter((key) => !keysAfter.has(key));
  const recordsLosing = await recordsKeyedOn(tx, input.scriptId, lost);

  return {
    scriptId: input.scriptId,
    parserVersionNow: script.parser_version,
    parserVersionAfter: PARSER_VERSION,
    sceneCountNow: script.scene_count ?? existing.length,
    sceneCountAfter: result.scenes.length,
    matched: tally,
    dropped: droppedScenes.length,
    approvalsCarried,
    attached: {
      operations: Number(counts?.operations ?? 0),
      analyses: Number(counts?.analyses ?? 0),
      tags: Number(counts?.tags ?? 0),
      looks: Number(counts?.looks ?? 0),
    },
    analysesLosingTheirScene: recordsLosing.find((r) => r.table === 'scene_analyses')?.rows ?? 0,
    recordsLosingTheirScene: recordsLosing,
    operationsLosingTheirScene: operationsLosing(now, after, new Set(lost)),
    writes: 'nothing',
  };
}
