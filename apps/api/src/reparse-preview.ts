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
import { readLog } from './breakdown/store.js';
import type { MergeableScene } from './breakdown/types.js';
import type { OrgTx } from './org-context.js';
import { parseWithinCeiling, storedHeadingHints } from './persist.js';
import { matchScenes } from './reparse.js';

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
function asMergeable(scene: Scene): MergeableScene {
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
   * Analyses whose scene would be DROPPED. They survive as rows — nothing
   * deletes them since 0021 — but they stop matching anything and become
   * invisible, which is worth saying before rather than after.
   */
  analysesLosingTheirScene: number;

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
   * These are not conflicts. `merge`, `add` and `approve` already report
   * `scene_not_found` on the breakdown; these are the four kinds — plus story
   * day — whose replay declines an unresolvable scene in silence. Nothing here
   * is deleted by a re-parse: the log is append-only and every entry survives,
   * pointing at an identity no current scene has.
   */
  operationsLosingTheirScene: OrphanedOperation[];

  /** Stated in the response so a renderer cannot present this as a dry run of the write. */
  writes: 'nothing';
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
   * Analyses attached to a scene that would be dropped. Keyed `p:<fingerprint>`
   * since 0021, so this is a fingerprint lookup and not a row-id one — the same
   * key the read path uses, or this would count the wrong thing.
   */
  /*
   * WHICH OPERATIONS WOULD STOP APPLYING — against the breakdown the re-parse
   * WOULD produce, which is parse + replayed log and not the bare parse.
   *
   * Enumerated, never counted: "3 operations would be orphaned" is a number a
   * designer cannot act on, and the decision it feeds — accept this re-parse or
   * not — turns entirely on which three.
   */
  const log = await readLog(tx, input.scriptId);
  const wouldBe = applyOperations(result.scenes.map(asMergeable), log);
  const orphanedOps = orphanedOperations(log, wouldBe.scenes);

  const droppedKeys = droppedScenes.map((s) => `p:${s.fingerprint}`);
  const [orphaned] = droppedKeys.length === 0
    ? [{ n: '0' }]
    : await tx<{ n: string }[]>`
        select count(*)::text as n from scene_analyses
        where script_id = ${input.scriptId}::uuid and is_current
          and breakdown_key = any(${droppedKeys})`;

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
    analysesLosingTheirScene: Number(orphaned?.n ?? 0),
    operationsLosingTheirScene: orphanedOps,
    writes: 'nothing',
  };
}
