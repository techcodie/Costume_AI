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
 * Insert a scene the script does not contain.
 *
 * ANCHORED BY FINGERPRINT, like everything else in this log, so a revision
 * replays it into the right place instead of at a remembered index. `after` is
 * null to insert at the very top, which is the one position no existing scene
 * can anchor.
 *
 * Input is deliberately a slugline and body and nothing else. Everything a
 * parser would derive — pages, eighths, cast — is NOT derivable for a scene
 * that is not in the document, and inventing any of it is the failure this
 * whole codebase is built to refuse.
 */
export interface AddOperation {
  kind: 'add';
  /** The scene this one follows, or null for the top of the breakdown. */
  after: SceneRef | null;
  slug: string;
  body: string;
}

/**
 * Mark a scene signed off.
 *
 * `targets` is the EXACT constituent set of the scene being approved: one ref
 * for a parsed scene, all of them for a merged one. Exactness is the whole
 * mechanism — see applyApprove() in apply.ts for why it means an approval
 * cannot survive a later merge without any code saying so.
 *
 * "When" is the log entry's own `createdAt`. Storing a second timestamp in the
 * payload would be two sources for one fact.
 */
export interface ApproveOperation {
  kind: 'approve';
  targets: SceneRef[];
}

/**
 * Every operation kind, including the one that is NOT built yet.
 *
 * `add`, `approve` and `override` are declared here and permitted by the
 * database CHECK so they can ship without a migration — the payload is jsonb
 * and the constraint already names them. Reaching one in apply() is a
 * `not_implemented` conflict, never a silent skip.
 */
export type OperationKind =
  | 'merge' | 'undo' | 'add' | 'approve' | 'override' | 'choose_garment'
  | 'costume_split' | 'costume_join' | 'tag' | 'untag'
  | StoryDayKind
  | 'correct_heading';

export const OPERATION_KINDS: readonly OperationKind[] =
  ['merge', 'undo', 'add', 'approve', 'override', 'costume_split', 'costume_join',
    'choose_garment', 'tag', 'untag',
    'story_day_start', 'story_day_continue', 'story_day_examined',
    'correct_heading'] as const;

/**
 * THE THREE THINGS A PERSON CAN SAY ABOUT A STORY-DAY BOUNDARY.
 *
 * Migrations 0056 (the first two) and 0057 (the third). They are not a
 * yes/no pair with a spare: the third exists because kinds 2 and 3 differ by
 * WHETHER A CANDIDATE EXISTED, and that difference is the only thing that makes
 * either reportable.
 *
 *   story_day_start      there IS a boundary here
 *   story_day_continue   there is NO boundary here, contradicting a proposal —
 *                        the rule is WRONG
 *   story_day_examined   there is NO boundary here and NO PROPOSAL EXISTED —
 *                        the rule was SILENT and a person filled the silence
 *
 * `story_day_continue` cannot carry the third act. It is defined as suppressing
 * a candidate, and at a `NIGHT -> NIGHT` transition the rule proposes none, so
 * writing one there would be a no-op. Overloading it would make one kind mean
 * "the rule is wrong" at a proposed boundary and "the rule is right and I
 * checked" at an open transition — opposite facts about the derivation.
 *
 * See `docs/story-day.md` §8A(a).
 */
export type StoryDayKind = 'story_day_start' | 'story_day_continue' | 'story_day_examined';

/**
 * KINDS THAT MUST NAME THEIR AUTHOR, enumerated so the DATABASE can be held to
 * the same list.
 *
 * `breakdown_operations.created_by` is nullable and legitimately so — a `merge`
 * written by a backfill has no user — so the requirement is per-kind and lives
 * in CHECKs (`breakdown_operations_story_day_is_authored_and_keyed`, migrations
 * 0056 and 0057, and `breakdown_operations_heading_is_authored_and_keyed`,
 * 0241). Those CHECKs name their governed kinds BY HAND, in SQL, where
 * `KIND_GROUPS` cannot see them.
 *
 * Which is the gap this constant closes. A fourth story-day kind added to the
 * type and to `kind_valid` but not to the author CHECK would insert
 * UNAUTHORISED — a judgement nobody made — and every TypeScript guard in the
 * repo would wave it through. `the-check-and-the-type-agree.test.ts` reads the
 * live constraint definition out of `pg_constraint` and holds it to this list.
 */
export const AUTHORED_KINDS: readonly OperationKind[] =
  ['story_day_start', 'story_day_continue', 'story_day_examined', 'correct_heading'] as const;

/**
 * Move a costume boundary: a new costume for this character starts HERE.
 *
 * The derived span is a guess — the deterministic rules cannot fire on a script
 * with no time-of-day, and the model's own detector missed a change its
 * look-call had already described. A director who cannot correct that will not
 * trust the total.
 *
 * Anchored on the character (from the parser's roster, so stable) and a scene
 * REF rather than a costume id, because a costume id contains a scene row id
 * and row ids do not survive a re-parse.
 */
export interface CostumeSplitOperation {
  kind: 'costume_split';
  /** The cue, exactly as the parser has it. */
  character: string;
  /** The scene at which the new costume begins. */
  at: SceneRef;
}

/** Remove a boundary: this scene no longer starts a new costume. */
export interface CostumeJoinOperation {
  kind: 'costume_join';
  character: string;
  at: SceneRef;
}

/**
 * A BREAKDOWN ELEMENT, TAGGED BY A PERSON.
 *
 * Not detected. No standard convention exists for marking a musical number —
 * Final Draft's guidance lists three alternatives and films use all of them —
 * and every scheduling tool in the industry treats these thirteen categories as
 * MANUAL tags. The software propagates and records; it never decides what an
 * element is.
 *
 * ── WHY THE TRIGGERING TEXT IS STORED ──
 *
 * `text` is what the person highlighted. It is kept for three reasons and each
 * one matters:
 *
 *   EVIDENCE       a count of tagged scenes is worth nothing without the spans
 *                  behind it. Same rule as the costume support counts.
 *   PROPAGATION    "this text recurs in 6 other scenes — tag those too?" is the
 *                  offer, and it needs the string to make it.
 *   SURVIVAL       after a re-parse the scene is matched by fingerprint like
 *                  every other operation, and the text says whether what was
 *                  tagged is still there.
 *
 * Offsets are deliberately NOT stored. A character range into a body that a
 * re-parse may rewrite is a reference that breaks silently; the text itself
 * either still occurs or visibly does not.
 */
export interface TagOperation {
  kind: 'tag';
  /** A key from `element_categories`. Data, so a new one is a row. */
  category: string;
  /** The scene being tagged. */
  at: SceneRef;
  /** What the person highlighted. Never an offset. */
  text: string;
  /**
   * True when this tag came from confirming a propagation offer rather than
   * from a fresh highlight.
   *
   * Recorded because "a person tagged 7 scenes" and "a person tagged 1 and
   * accepted 6" are different facts about how much judgement was applied, and
   * the second is the one worth being able to audit later.
   */
  propagated?: boolean;
}

/** Remove a tag. The log is append-only, so removal is its own entry. */
export interface UntagOperation {
  kind: 'untag';
  category: string;
  at: SceneRef;
  text: string;
}

/**
 * A PERSON'S CORRECTION TO A DERIVED STORY DAY.
 *
 * ── WHY THIS NAMES ITS SCENE DIFFERENTLY FROM EVERY OTHER OPERATION ──
 *
 * `tag` and `costume_split` carry a {@link SceneRef}, which always names a
 * scene THE PARSER PRODUCED. A story-day boundary is at a scene in the
 * BREAKDOWN — the grid a designer is looking at — and that scene may be merged
 * (`m:…`) or added (`a:…`), neither of which a `SceneRef` can name.
 *
 * So it carries the derived breakdown key, which covers all three cases. That
 * is also what migration 0056's CHECK enforces: `body ->> 'sceneKey'` must
 * match `^[pma]:…` and must not be uuid-shaped.
 *
 * THE TRADE IS REAL AND IS STATED HERE RATHER THAN DISCOVERED. A `SceneRef`
 * resolves by fingerprint and then falls back to slug identity, so a rewritten
 * body degrades it. `p:<fingerprint>` has no second strategy: a rewritten body
 * orphans it outright. That is the price of being able to name a merged scene,
 * and it is the reason the orphan enumeration in `orphans.ts` exists rather
 * than being optional.
 */
export interface StoryDayOperation {
  kind: StoryDayKind;
  /** The breakdown scene, by DERIVED key: `p:` parsed, `m:` merged, `a:` added. */
  sceneKey: string;
}

/**
 * ONE HEADING FACT A PERSON CORRECTED, beside the value it replaces.
 *
 * `script` is what the breakdown showed when the correction was written — the
 * parser's reading, or null where it read nothing. Kept in the log so an audit
 * can say what was overruled without replaying an old parse. What a screen
 * shows as "the script says" is read from the CURRENT scene at replay instead,
 * because that is the truth now; the two only differ if a newer parser reads
 * the same heading differently.
 */
export interface HeadingFieldCorrection {
  script: string | null;
  corrected: string;
}

/**
 * A PERSON'S CORRECTION TO A SCENE'S HEADING FACTS: INT/EXT, place, time.
 *
 * ── A LOGGED CORRECTION, NEVER A REWRITE OF THE PARSE ──
 *
 * The scene row keeps what the parser read. This entry is applied beside it at
 * replay (`headingCorrection` on the breakdown scene), so every derivation —
 * story day, costume spans, location counts — still reads the script, and a
 * screen that does not draw the correction shows the script's value unmarked,
 * which is true. A screen that draws it draws the "corrected" mark with it.
 *
 * ── WHAT IS NOT HERE, ON PURPOSE ──
 *
 * Scene boundaries, numbers and cast are the parser's and are not correctable
 * here: `add` and `merge` already exist for boundaries, and a typed cast is a
 * second source of truth that disagrees with the script. Story day has its own
 * three corrections and is not duplicated.
 *
 * ── ADDRESSED BY DERIVED KEY, like story day ──
 *
 * `p:`/`m:`/`a:`, never a row id, so a re-parse that keeps the scene keeps the
 * correction and one that changes it orphans it VISIBLY (`orphans.ts`). The
 * database refuses anything else (migration 0241).
 *
 * LAST ENTRY PER SCENE WINS, and it states the WHOLE correction: a field absent
 * here is "as the script says". So an entry with no fields is a person putting
 * the script's heading back, and undoing the newest entry restores the one
 * before it.
 */
export interface CorrectHeadingOperation {
  kind: 'correct_heading';
  /** The breakdown scene, by DERIVED key: `p:` parsed, `m:` merged, `a:` added. */
  sceneKey: string;
  intExt?: HeadingFieldCorrection;
  /** The whole place, every segment joined with " - " as a heading prints it. */
  location?: HeadingFieldCorrection;
  timeOfDay?: HeadingFieldCorrection;
}

export type OperationBody =
  | CorrectHeadingOperation
  | TagOperation
  | UntagOperation
  | StoryDayOperation
  | MergeOperation
  | UndoOperation
  | AddOperation
  | ApproveOperation
  | CostumeSplitOperation
  | CostumeJoinOperation
  /**
   * WHICH GARMENT, when the script offers a choice for one slot.
   *
   * "Ankle boots or flats" is one slot with two candidates, and until somebody
   * picks, the costume has no definite contents and is not costed. See
   * budget/choices.ts.
   */
  | {
    kind: 'choose_garment';
    costumeKey: string;
    /** The `item` text of the slot being decided. */
    item: string;
    /** The garment picked — `item` itself, or one of its `alternatives`. */
    chosen: string;
  }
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
    /** An add's anchor scene is not in this parse. */
    | 'anchor_not_found'
    /**
     * 47A..47Z are all taken. Never wraps and never invents a second suffix
     * style — a fabricated scene number is worse than a refused insert.
     */
    | 'numbering_exhausted'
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
  /**
   * ── THE TIME FIELDS ARE HERE BECAUSE THE EDIT LAYER MUST DECIDE ABOUT THEM ──
   *
   * They were absent, and that absence WAS the defect. `addScene` builds an
   * added scene as `{ ...template }` and then nulls the fields that are NOT IN
   * THE DOCUMENT — but it can only null what this interface declares. Every
   * field on the concrete scene and missing from here rode through silently,
   * and `timeOfDayRaw` riding through meant an invented scene asserted that a
   * page printed a time for it. There is no page.
   *
   * The rule: a field the edit layer has to make a decision about belongs here.
   * `added-scene-fields.test.ts` partitions every key of the concrete scene
   * type and fails on one nobody has classified, which is what stops this list
   * going stale the way it already did.
   */
  timeOfDay: string | null;
  /** Exactly as printed. NULL on an added scene — nothing printed it. */
  timeOfDayRaw: string | null;
  /** True when the value came from context rather than this scene's heading. */
  timeOfDayInherited: boolean;
  pageStart: number | null;
  pageEnd: number | null;
  printedPageStart: string | null;
  printedPageEnd: string | null;
  eighths: number | null;
  /**
   * `unmeasurable` is a THIRD value and exists only for added scenes.
   *
   * An added scene is not in the document, so its length is not estimated and
   * it is certainly not zero — it is unknowable until somebody writes the
   * pages. §9's rule is that estimated and measured must never be confused;
   * folding "cannot be measured" into either would be the same error one step
   * further on. The database column still permits only measured|estimated,
   * which is correct: an added scene is never a row.
   */
  eighthsSource: 'measured' | 'estimated' | 'unmeasurable' | null;
  /**
   * `jointCues` (0238) is declared because a merge has to decide about it: it
   * is unioned like the roster. Optional because the parser omits it when it
   * split no joint cue; the scene DTO always sends an array.
   *
   * `physicallyPresent` and `extensions` are declared for the same reason: a
   * merge ORs the first and unions the second, so a (V.O.) in one half does
   * not mask a body in the other. Optional so a merge never invents either
   * where no half carries it; the scene DTO always sends both.
   */
  characters: { cue: string; speaking: boolean; physicallyPresent?: boolean; extensions?: string[]; jointCues?: string[] }[];
  body: string;
  /**
   * The parsed body. NULLED on an added scene, and that was a defect too:
   * `body` was set fresh from the user's text while this kept the ANCHOR's
   * action and dialogue — and the panel renders THIS, not `body`. An invented
   * scene displayed its neighbour's content.
   */
  bodyElements: { type: string; text: string; page?: number; blankBefore?: number; column?: string; dual?: string }[];
  /** Normalised INT/EXT. Null on an added scene: nobody parsed its heading. */
  intExt: string | null;
  /** Authoritative location segments. Must agree with `location`. */
  locationParts: string[];
  /** `47 OMITTED` in the source. An invented scene is not an omitted slot. */
  omitted: boolean;
  /** The production's own revision mark. Never true for a scene we invented. */
  revisionMarked: boolean;
  /** Standard / intercut / montage. An added scene is standard. */
  sceneKind: string;
  /** Where an intercut cuts to. Empty unless the source said so. */
  intercutWith: string[];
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
  /**
   * Where this scene came from. `added` scenes are not in the script and must
   * be distinguishable from parsed ones EVERYWHERE they appear — a user's
   * invented stunt sequence and a scene the parser found are different kinds
   * of fact, and a breakdown that renders them alike is claiming the script
   * says something it does not.
   */
  origin: 'parsed' | 'merged' | 'added';
  /** The log entry that added it, when origin is 'added'. */
  addedBySeq: number | null;
  /**
   * When this exact scene was signed off, or null.
   *
   * Taken from the approving entry's own timestamp. An approval attaches to a
   * precise constituent set, so merging an approved scene produces a scene
   * that has never been approved — see applyApprove().
   */
  approvedAt: string | null;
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
  /**
   * A person's correction to this scene's heading facts, or null.
   *
   * The scene's own `intExt` / `location` / `timeOfDay` stay what the parser
   * read; this sits beside them. A field is present here only while it DIFFERS
   * from the script, so a correction a newer parse has made true carries no
   * mark. See {@link CorrectHeadingOperation}.
   */
  headingCorrection: HeadingCorrection | null;
}

/** One corrected heading fact as a screen draws it: the value, and what the script says. */
export interface CorrectedField {
  /** What the script says NOW — the current parse — or null where it says nothing. */
  script: string | null;
  corrected: string;
}

/** The correction attached to a breakdown scene, ready to draw. */
export interface HeadingCorrection {
  /** The log entry that holds it. Undo names this. */
  seq: number;
  createdBy: string | null;
  createdAt: string;
  intExt: CorrectedField | null;
  /** The whole place. `parts` is it split the way the parser splits a heading. */
  location: (CorrectedField & { parts: string[] }) | null;
  timeOfDay: CorrectedField | null;
  /** The heading with the corrections in it, for every place that prints a heading. */
  heading: string;
  /** The heading exactly as the script prints it: the scene's `slug`. */
  scriptHeading: string;
}

export type BreakdownScene<S extends MergeableScene> = S & BreakdownFields;

export interface BreakdownResult<S extends MergeableScene> {
  scenes: BreakdownScene<S>[];
  conflicts: Conflict[];
  /** Count of log entries that applied cleanly. */
  applied: number;
}
