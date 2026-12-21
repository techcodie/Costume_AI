/**
 * The scene DTO — one definition, used by every path that produces scenes.
 *
 * Lifted out of the routes file because the ANALYSE path needs the same
 * breakdown the READ path renders. Two queries assembling "a scene" is the
 * shape of the bug where the header said 1 scene and the contact sheet showed
 * 85: one question with two implementations drifts, and the drift is invisible
 * until the two are compared side by side, which nobody does.
 */
import type { OrgTx } from './org-context.js';
import { applyOperations } from './breakdown/apply.js';
import { correctionsByKey, logCorrectsHeadings } from './breakdown/heading-correction.js';
import { readLog } from './breakdown/store.js';
import type { BreakdownScene, Conflict, HeadingCorrection, Operation } from './breakdown/types.js';

/**
 * Everything the scene card renders, in one query.
 *
 * The cast comes back as an aggregated JSON array rather than a second round
 * trip per scene: a 134-scene feature would otherwise be 135 queries, and the
 * costume-relevant fact — who is PHYSICALLY PRESENT versus heard only — is on
 * the join row, so it has to come from here.
 *
 * `mood_tag` and `mood_label` are joined from the CURRENT analysis and will be
 * null for every scene today: nothing has analysed anything. The columns are
 * selected anyway so the shape does not change on the day they light up.
 */
export function sceneColumns(tx: OrgTx) {
  return tx`
  s.id, s.script_id, s.scene_index, s.display_number, s.slug, s.int_ext, s.location,
  -- Identity the operation log matches on. Sent to the client too: an edit
  -- layer the client cannot reason about is one it has to guess at.
  s.fingerprint, s.slug_fingerprint, s.slug_occurrence,
  s.time_of_day, s.time_of_day_raw, s.time_of_day_inherited,
  s.page_start, s.page_end, s.printed_page_start, s.printed_page_end,
  s.eighths, s.eighths_source, s.omitted, s.scene_kind, s.intercut_with,
  s.revision_marked, s.boundary_rule_id, s.location_parts,
  -- The scene TEXT and the parser's classification of it. The detail panel is
  -- where a costume director actually reads the scene, and until it existed
  -- there was nowhere to do that at all.
  s.body, s.body_elements,
  (select coalesce(json_agg(json_build_object(
       'cue', sc.cue, 'speaking', sc.speaking,
       'physicallyPresent', sc.physically_present, 'extensions', sc.extensions,
       -- The joint cues this name spoke under (0238): a split joint cue is not
       -- a cast member, and the client cannot tell it from a missed one without this.
       'jointCues', sc.joint_cues
     ) order by sc.first_line_index nulls last, sc.cue), '[]'::json)
   from scene_characters sc where sc.scene_id = s.id) as characters,
  -- JOINED ON THE FINGERPRINT, NOT THE ROW ID.
  --
  -- The join was a.scene_id = s.id, and that is why a re-parse lost every
  -- analysis: new rows, new ids, nothing matched — and ON DELETE CASCADE had
  -- already removed the rows anyway. The fingerprint is the identity the
  -- operation log anchors on, and the reason the log survived the same
  -- re-parse. scene_id remains a convenience column; nothing reads through it
  -- to find an analysis.
  --
  -- THE WHOLE METADATA ROW, on the SAME endpoint as the scene.
  --
  -- A parallel /metadata endpoint would be two views of one thing, which is
  -- exactly how the header once said 1 scene while the contact sheet showed
  -- 85. One query, one answer, and NULL where nothing has been generated —
  -- which is a state the UI must render, not an absence it can ignore.
  --
  -- present_characters is deliberately NOT selected. It is stored and measured
  -- unreliable; see docs/parser-design.md §7. Not sending it is what stops it
  -- being rendered by accident.
  (select json_build_object(
     'moodTag', a.mood_tag,
     'moodDeclined', a.mood_declined,
     'moodLabel', a.mood_label,
     'moodConfidence', a.mood_confidence,
     'settingType', a.setting_type,
     'weather', a.weather,
     'backgroundCount', a.background_count,
     'continuityNotes', a.continuity_notes,
     'costumeBrief', a.costume_brief,
     'garments', a.garments,
     'provider', a.provider,
     'model', a.model,
     'promptVersion', a.prompt_version,
     'parserVersion', a.parser_version,
     'tokensIn', a.tokens_in,
     'tokensOut', a.tokens_out,
     'costUsd', a.cost_usd,
     'status', a.status,
     'generatedAt', to_json(a.created_at)#>>'{}'
   ) from scene_analyses a
   where a.script_id = s.script_id and a.breakdown_key = 'p:' || s.fingerprint
     and a.is_current limit 1) as metadata,
  -- SCOPED TO THE SCENE'S OWN SCRIPT, like the synthetic read below. A
  -- fingerprint is the scene's CONTENT, so a re-uploaded draft shares it for
  -- every unchanged scene, and so does the same script in another production.
  -- Unscoped, a draft nobody analysed showed another draft's mood and brief as
  -- its own, a "missing" run skipped those scenes as already done, and when
  -- both drafts were analysed each LIMIT 1 picked a row on its own, so one
  -- scene's mood and brief could come from different scripts.
  -- scene_analyses_one_current is unique on (script_id, breakdown_key), so
  -- with the script in the predicate LIMIT 1 sees at most one row.
  (select a.mood_tag from scene_analyses a
   where a.script_id = s.script_id and a.breakdown_key = 'p:' || s.fingerprint
     and a.is_current limit 1) as mood_tag,
  (select a.mood_label from scene_analyses a
   where a.script_id = s.script_id and a.breakdown_key = 'p:' || s.fingerprint
     and a.is_current limit 1) as mood_label`;
}


/**
 * THE BREAKDOWN IDENTITY AN ANALYSIS IS KEYED ON.
 *
 * Re-exported from `breakdown/keys.ts`, which is where it now lives: the orphan
 * collector is part of the replay and needs the same derivation, and importing
 * it from here would close the cycle `breakdown/ -> scene-dto -> breakdown/`.
 * A second copy of a key derivation is the failure that function's own comment
 * describes, so it moved rather than being duplicated. Every call site that
 * imports it from here still works.
 */
export { breakdownKeyOf } from './breakdown/keys.js';

export interface SceneRow {
  id: string;
  script_id: string;
  scene_index: number;
  /** Identity for the operation log. Per-CONTENT, so it survives a re-parse. */
  fingerprint: string;
  slug_fingerprint: string;
  slug_occurrence: number;
  display_number: string | null;
  slug: string;
  int_ext: string | null;
  location: string | null;
  time_of_day: string | null;
  time_of_day_raw: string | null;
  time_of_day_inherited: boolean;
  page_start: number | null;
  page_end: number | null;
  printed_page_start: string | null;
  printed_page_end: string | null;
  eighths: number | null;
  /**
   * Narrowed against the database, not by hope: `scenes_eighths_source_valid`
   * restricts the column to these two values, and `scenes_eighths_needs_source`
   * makes (eighths IS NULL) = (eighths_source IS NULL). The merged figure
   * upholds the same pairing — an unknown length carries an unknown source.
   */
  eighths_source: 'measured' | 'estimated' | null;
  omitted: boolean;
  scene_kind: string;
  intercut_with: string[] | null;
  revision_marked: boolean;
  boundary_rule_id: string;
  location_parts: string[] | null;
  body: string;
  /** `blankBefore`, `column` and `dual` since 23 Nov 2026 — see persist.ts. */
  body_elements: { type: string; text: string; page?: number; blankBefore?: number; column?: string; dual?: string }[] | null;
  /** The whole generated row, or null where nothing has been generated. */
  metadata: Record<string, unknown> | null;
  characters: { cue: string; speaking: boolean; physicallyPresent: boolean; extensions: string[]; jointCues: string[] }[];
  mood_tag: string | null;
  mood_label: string | null;
}

export function toScene(s: SceneRow) {
  return {
    id: s.id,
    scriptId: s.script_id,
    index: s.scene_index,
    fingerprint: s.fingerprint,
    slugFingerprint: s.slug_fingerprint,
    slugOccurrence: s.slug_occurrence,
    displayNumber: s.display_number,
    slug: s.slug,
    intExt: s.int_ext,
    location: s.location,
    // EVERY segment, not just the first. Grouping every scene at STATE
    // HOSPITAL is how a breakdown is scheduled, and a rejoined
    // "ADMINISTRATION - THIRD FLOOR" cannot be re-split — a segment is free
    // to contain a hyphen of its own.
    locationParts: s.location_parts ?? [],
    timeOfDay: s.time_of_day,
    // Exactly as printed. "MAGIC HOUR" is a costume decision in a way
    // "DUSK" is not, and normalisation is lossy in precisely that way.
    timeOfDayRaw: s.time_of_day_raw,
    // An inherited value is only as good as the chain behind it.
    timeOfDayInherited: s.time_of_day_inherited,
    pageStart: s.page_start,
    pageEnd: s.page_end,
    printedPageStart: s.printed_page_start,
    printedPageEnd: s.printed_page_end,
    eighths: s.eighths,
    // Never sent without its source. An estimate presented as a measurement
    // is a day of shooting nobody costed.
    eighthsSource: s.eighths_source,
    omitted: s.omitted,
    sceneKind: s.scene_kind,
    // An intercut's characters are NOT all at the heading's location.
    intercutWith: s.intercut_with ?? [],
    revisionMarked: s.revision_marked,
    boundaryRuleId: s.boundary_rule_id,
    // Speaking vs physically present: a (V.O.) character needs no costume,
    // and a flat count cannot say so.
    characters: s.characters ?? [],
    body: s.body,
    bodyElements: s.body_elements ?? [],
    // Kept for the card, which reads only the mood. The panel reads `metadata`.
    moodTag: s.mood_tag,
    moodLabel: s.mood_label,
    /**
     * The whole generated row, or NULL where nothing has been generated.
     *
     * Null is a STATE the UI renders ("not analysed"), never an absence it
     * quietly skips — the same reason the mood chip shows a visible hole
     * rather than nothing at all.
     */
    metadata: s.metadata ?? null,
  };
}

export type SceneDto = ReturnType<typeof toScene>;

/**
 * The breakdown: the parse, with the operation log applied.
 *
 * THE ONLY WAY TO ASK "WHAT ARE THE SCENES". The read path renders this and
 * the analyse path runs the model over it — so a merged scene is analysed as
 * one scene, and an added scene is analysed at all, without either path
 * knowing how a merge works.
 *
 * Metadata for merged and added scenes is attached here rather than in the
 * scene query: they have no `scenes` row, so their analyses are keyed on the
 * breakdown key instead. See migration 0011.
 */
export async function loadBreakdown(tx: OrgTx, scriptId: string): Promise<{
  scenes: BreakdownScene<SceneDto>[];
  conflicts: Conflict[];
  applied: number;
  operations: number;
  /**
   * The log this was applied from.
   *
   * Returned so a caller that also needs the operations does not read them a
   * second time. A budget request used to read the log three times and scan
   * every scene twice; on a CI runner that was enough to time out an unrelated
   * upload.
   */
  log: Operation[];
}> {
  const rows = await tx<SceneRow[]>`
    select ${sceneColumns(tx)}
    from scenes s
    where script_id = ${scriptId}::uuid
    order by order_key asc, id asc`;
  const log = await readLog(tx, scriptId);
  const result = applyOperations(rows.map(toScene), log);

  // Synthetic scenes carry no row, so their metadata is fetched by key.
  const synthetic = result.scenes.filter((s) => s.isMerged || s.origin === 'added');
  if (synthetic.length > 0) {
    const analyses = await tx<{ breakdown_key: string; metadata: Record<string, unknown> }[]>`
      select breakdown_key, json_build_object(
        'moodTag', mood_tag, 'moodDeclined', mood_declined, 'moodLabel', mood_label,
        'moodConfidence', mood_confidence, 'settingType', setting_type, 'weather', weather,
        'backgroundCount', background_count, 'continuityNotes', continuity_notes,
        'costumeBrief', costume_brief, 'garments', garments,
        'provider', provider, 'model', model,
        'promptVersion', prompt_version, 'parserVersion', parser_version,
        'tokensIn', tokens_in, 'tokensOut', tokens_out, 'costUsd', cost_usd,
        'status', status, 'generatedAt', to_json(created_at)#>>'{}'
      ) as metadata
      from scene_analyses
      /*
       * SYNTHETIC IS A PROPERTY OF THE KEY, not of a nullable column.
       *
       * This read scene_id is null, which meant "belongs to a merged or added
       * scene" only while scene_id was populated for parsed ones. It is
       * ON DELETE SET NULL, so after a re-parse EVERY row matched — the set was
       * silently over-broad, and it happened to stay harmless only because the
       * p: keys it dragged in never match a synthetic scene's id on lookup.
       *
       * A filter that is wrong and survives on a downstream coincidence is a
       * filter waiting for the coincidence to end.
       */
      where script_id = ${scriptId}::uuid and is_current
        and breakdown_key not like 'p:%'`;
    const byKey = new Map(analyses.map((a) => [a.breakdown_key, a.metadata]));
    for (const scene of synthetic) {
      const found = byKey.get(scene.id);
      if (found === undefined) continue;
      scene.metadata = found as never;
      scene.moodTag = (found['moodTag'] as string | null) ?? null;
      scene.moodLabel = (found['moodLabel'] as string | null) ?? null;
      // It WAS invalidated and has since been regenerated. Saying otherwise
      // would keep offering to re-run work already paid for.
      scene.metadataInvalidated = false;
    }
  }

  return {
    scenes: result.scenes,
    conflicts: result.conflicts,
    applied: result.applied,
    operations: log.length,
    log,
  };
}

/**
 * A script's heading corrections, by derived scene key — for a view that reads
 * scene ROWS and not the breakdown, so it can still draw the mark every other
 * screen draws. The replay itself (`loadBreakdown`), not a second one; and run
 * only when the log holds a correction, so a script nobody corrected costs one
 * log read.
 */
export async function headingCorrectionsOf(tx: OrgTx, scriptId: string): Promise<Map<string, HeadingCorrection>> {
  if (!logCorrectsHeadings(await readLog(tx, scriptId))) return new Map();
  return correctionsByKey((await loadBreakdown(tx, scriptId)).scenes);
}
