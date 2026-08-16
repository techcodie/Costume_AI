/**
 * The breakdown is the PARSE plus an ordered log of user operations.
 *
 *     breakdown = parse output + ordered list of operations
 *
 * ── WHY A LOG AND NOT AN EDIT TO THE ROWS ──
 *
 * The parse is the deterministic source of truth and is never modified. Three
 * things fall out of that which do not fall out of mutating scene rows:
 *
 *   1. A RE-PARSE CANNOT DESTROY A DIRECTOR'S WORK. Script revisions are the
 *      norm in pre-production. If a merge were an UPDATE, re-parsing would
 *      either overwrite it or need bespoke carry-forward code per field. Here
 *      the new parse is just a new base, and the same log is replayed onto it.
 *   2. WHO DECIDED WHAT STAYS ANSWERABLE, permanently. Every scene on screen
 *      is either the parser's or attributable to an operation with an author
 *      and a timestamp. A mutated row cannot tell you which it was.
 *   3. UNDO AND "CANCEL MERGE" ARE FREE. Undo is another entry, not a reverse
 *      migration of the data. Nothing has to know how to invert a merge.
 *
 * ── WHY OPERATIONS REFERENCE FINGERPRINTS AND NOT IDS ──
 *
 * A scene row's `id` is per-parse. Re-parsing mints new rows, so an operation
 * holding ids would dangle on every revision. It references the same identity
 * the revision-diff was designed around (see Scene.fingerprint in the parser's
 * types): content hash first, slug identity second.
 *
 * `index` is carried for diagnostics ONLY and is deliberately not a match
 * strategy — see resolve() in apply.ts.
 */

/**
 * A re-parse-stable reference to one PARSED scene.
 *
 * Always refers to a scene the parser produced, never to a merged result. An
 * operation over already-merged scenes stores the flattened constituents, so
 * the log never depends on the outcome of an earlier entry to be readable.
 */
export interface SceneRef {
  /** Hash of normalised slug + body. Primary match. */
  fingerprint: string;
  /** Hash of the slug alone. Survives a body rewrite. */
  slugFingerprint: string;
  /** Ordinal among scenes sharing `slugFingerprint`. Pairs with the above. */
  slugOccurrence: number;
  /** Position at the time the operation was recorded. DIAGNOSTIC ONLY. */
  index: number;
  /** For conflict reports a human can read. Never used to match. */
  displayNumber: string | null;
  /** For conflict reports a human can read. Never used to match. */
  slug: string;
}

/**
 * Merge adjacent scenes into one.
 *
 * `targets` is in document order and holds at least two refs.
 */
export interface MergeOperation {
  kind: 'merge';
  targets: SceneRef[];
}

/**
 * Cancel an earlier entry.
 *
 * The log is append-only, so undo does not remove anything: it names the `seq`
 * it cancels and both entries stay on the record. "They merged 9 and 10, then
 * changed their mind" is a fact worth keeping, and it is the reason undo needs
 * no inverse-merge code.
 */
export interface UndoOperation {
  kind: 'undo';
  /** `seq` of the operation this cancels. */
  undoes: number;
}

/**
 * Every operation kind, including the three that are NOT built yet.
 *
 * `add`, `approve` and `override` are declared here and permitted by the
 * database CHECK so they can ship without a migration — the payload is jsonb
 * and the constraint already names them. Reaching one in apply() is a
 * `not_implemented` conflict, never a silent skip.
 */
export type OperationKind = 'merge' | 'undo' | 'add' | 'approve' | 'override';

export const OPERATION_KINDS: readonly OperationKind[] =
  ['merge', 'undo', 'add', 'approve', 'override'] as const;

export type OperationBody =
  | MergeOperation
  | UndoOperation
  | { kind: 'add'; [k: string]: unknown }
  | { kind: 'approve'; [k: string]: unknown }
  | { kind: 'override'; [k: string]: unknown };

/** One entry in the log, as stored. */
export interface Operation {
  /** 1-based position in this script's log. Dense, assigned on append. */
  seq: number;
  body: OperationBody;
  createdBy: string | null;
  createdAt: string;
}

/**
 * An operation that could not be applied to the current parse.
 *
 * REPORTED, NEVER DROPPED. A merge that silently vanishes on re-parse is the
 * costume director's work disappearing with no event to point at. The entry
 * stays in the log — a later re-parse may well make it applicable again — and
 * the breakdown carries the conflict as data.
 */
export interface Conflict {
  /** The log entry that failed. */
  seq: number;
  code:
    /** A referenced scene is not in this parse at all. */
    | 'scene_not_found'
    /** The scenes are all present but no longer next to each other. */
    | 'not_adjacent'
    /** A referenced scene was already consumed by an earlier merge. */
    | 'already_consumed'
    /** `undoes` names a seq that is not in the log. */
    | 'undo_target_missing'
    /** Fewer than two distinct targets survived. */
    | 'too_few_targets'
    /** A kind that is declared but not implemented yet. */
    | 'not_implemented';
  /** Plain English. This is what a human reads; it names the scenes. */
  message: string;
  /** The refs involved, so a future resolution UI has something to show. */
  targets: SceneRef[];
}

/**
 * The subset of a scene this layer reads. The API's scene DTO satisfies it.
 *
 * Everything not named here is carried through untouched from the FIRST
 * constituent when scenes merge.
 */
export interface MergeableScene {
  id: string;
  index: number;
  fingerprint: string;
  slugFingerprint: string;
  slugOccurrence: number;
  displayNumber: string | null;
  slug: string;
  location: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  printedPageStart: string | null;
  printedPageEnd: string | null;
  eighths: number | null;
  eighthsSource: 'measured' | 'estimated' | null;
  characters: { cue: string; speaking: boolean }[];
  body: string;
  metadata: unknown | null;
  moodTag: string | null;
  moodLabel: string | null;
}

/**
 * One scene that went into a merge.
 *
 * Carries the display fields the card needs for its "Merged: A + B" line AND
 * the full {@link SceneRef}, so a later operation over the merged scene can
 * name its constituents without a second database lookup. A merge of a merged
 * scene stores the FLATTENED parsed refs — the log never names a synthetic id.
 */
export interface Constituent extends SceneRef {
  displayNumber: string | null;
  slug: string;
  location: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  eighths: number | null;
}

/** What the breakdown adds to every scene, merged or not. */
export interface BreakdownFields {
  /** True when this scene is the result of a merge operation. */
  isMerged: boolean;
  /** The scenes that went in, in document order. Null when not merged. */
  mergedFrom: Constituent[] | null;
  /** The log entry that produced it. Null when not merged. */
  mergedBySeq: number | null;
  /**
   * FALSE when the constituents do not sit on contiguous pages — scene 9 ends
   * on page 4 and scene 10 starts on page 7. The merge is still allowed (they
   * are adjacent in the document; a page gap means intervening pages hold
   * something the parser did not attribute to either), but a page range
   * spanning the gap would overstate the scene, so the fact is carried rather
   * than hidden. Null when not merged.
   */
  pageContiguous: boolean | null;
  /**
   * True when this scene HAD metadata that the merge invalidated.
   *
   * A merged scene is a different scene. Its constituents' costume briefs
   * describe something that no longer exists, so `metadata` is cleared to null
   * and this flag records that the clearing happened — otherwise "never
   * generated" and "generated, then invalidated" look identical, and only one
   * of them means the model needs re-running.
   */
  metadataInvalidated: boolean;
}

export type BreakdownScene<S extends MergeableScene> = S & BreakdownFields;

export interface BreakdownResult<S extends MergeableScene> {
  scenes: BreakdownScene<S>[];
  conflicts: Conflict[];
  /** Count of log entries that applied cleanly. */
  applied: number;
}
