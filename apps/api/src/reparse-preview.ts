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
import { parseScreenplay, PARSER_VERSION } from '@costume/screenplay-parser';

import type { OrgTx } from './org-context.js';
import { MAX_PAGES } from './persist.js';
import { matchScenes } from './reparse.js';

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

  /** Stated in the response so a renderer cannot present this as a dry run of the write. */
  writes: 'nothing';
}

export async function previewReparse(
  tx: OrgTx, input: { scriptId: string; bytes: Uint8Array; password?: string | undefined },
): Promise<ReparsePreview | null> {
  const [script] = await tx<{ parser_version: string; scene_count: number | null }[]>`
    select parser_version, scene_count from scripts where id = ${input.scriptId}::uuid`;
  if (script === undefined) return null;

  const existing = await tx<{
    id: string; scene_index: number; fingerprint: string;
    slug_fingerprint: string; slug_occurrence: number; status: string;
  }[]>`
    select id, scene_index, fingerprint, slug_fingerprint, slug_occurrence, status
    from scenes where script_id = ${input.scriptId}::uuid
    order by order_key asc`;

  const result = await parseScreenplay(input.bytes, {
    diagnostics: false,
    maxPages: MAX_PAGES,
    ...(input.password === undefined ? {} : { password: input.password }),
  });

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
    writes: 'nothing',
  };
}
