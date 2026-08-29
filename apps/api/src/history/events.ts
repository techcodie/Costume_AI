/**
 * RECORDING A PARSE, so a re-parse stops being the one edit that leaves no
 * trace.
 *
 * `reparseScript` deletes every scene row and overwrites
 * `scripts.parser_version` in place. It computes a detailed outcome and hands
 * it to the HTTP caller, who renders it once and drops it — so the version a
 * breakdown came FROM is gone the instant the re-parse succeeds, which is
 * exactly what anybody asks afterwards.
 *
 * Written INSIDE the same transaction as the parse it describes, deliberately.
 * A history row that can survive a rolled-back parse would be a record of
 * something that did not happen, which is worse than no record at all.
 */
import type { OrgTx } from '../org-context.js';

export interface ParseEventInput {
  orgId: string;
  projectId: string;
  scriptId: string;
  /** Null on a first parse — nothing came before, as distinct from unrecorded. */
  parserVersionBefore: string | null;
  parserVersionAfter: string;
  sceneCountBefore: number | null;
  sceneCountAfter: number;
  /** The ReparseOutcome, or `{}` for a first parse. Rendered, never filtered on. */
  outcome: Record<string, unknown>;
  /** Null under the dev login shim, which has no real user behind it. */
  createdBy: string | null;
}

export async function recordParseEvent(tx: OrgTx, input: ParseEventInput): Promise<void> {
  /*
   * The kind is DERIVED from whether there is a previous version, rather than
   * passed in. Two callers each choosing a kind is two chances to disagree
   * with the nullability, and the CHECK would then reject a legitimate write
   * at the worst possible moment — after a parse has already run.
   */
  const kind = input.parserVersionBefore === null ? 'parse' : 'reparse';

  await tx`
    insert into script_parse_events (
      org_id, project_id, script_id, kind,
      parser_version_before, parser_version_after,
      scene_count_before, scene_count_after, outcome, created_by
    ) values (
      ${input.orgId}::uuid, ${input.projectId}::uuid, ${input.scriptId}::uuid, ${kind},
      ${input.parserVersionBefore}, ${input.parserVersionAfter},
      ${input.sceneCountBefore}, ${input.sceneCountAfter},
      ${tx.json(input.outcome as never)},
      ${input.createdBy === null ? null : input.createdBy}::uuid
    )`;
}
