/**
 * WHAT THE REPLAY DECLINED TO APPLY, COLLECTED AND NAMED.
 *
 * ── THIS ADDS NOTHING TO THE REPLAY AND CHANGES NOTHING ABOUT IT ──
 *
 * An operation whose scene no longer resolves is still SKIPPED, everywhere it
 * was skipped before, by the same expression:
 *
 *     if (scene === undefined) continue;
 *
 * That is correct and it stays. A stale operation must not be applied to the
 * wrong scene, and there is no positional fallback anywhere in this codebase
 * for exactly that reason. The applied output of every replay is byte-identical
 * with this file present and with it deleted.
 *
 * What was missing is the OTHER half: nothing recorded that a skip happened.
 * `costume_looks.scene_keys` is the shape of that failure — 0 of 304 keys
 * resolved after one re-parse and NOTHING FAILED, because every consumer is
 * written as `keys.map(get).filter(defined)` and an unresolvable key is not an
 * error, it is an absence. A four-scene span silently becomes a one-scene span.
 *
 * So this walks the same log with the same resolution and returns what did not
 * land. Collect, do not apply.
 *
 * ── ONE RESOLUTION, NOT A SECOND COPY OF IT ──
 *
 * `resolveSceneRef` below is the function `tags.ts` and `budget/service.ts` now
 * call. A collector with its own matching logic would be free to disagree with
 * the replay it claims to describe, and it would disagree exactly on the
 * unusual scenes — which are the only ones that ever orphan. One function, both
 * jobs.
 *
 * ── AND WHY THE KIND TABLE IS EXHAUSTIVE RATHER THAN A LIST ──
 *
 * Every operation kind is classified here into exactly one of three groups, and
 * a test asserts the three groups partition `OPERATION_KINDS`. A new kind
 * therefore cannot be added without deciding whether it names a scene — which
 * is the decision that, left implicit, produces a kind that orphans silently
 * because nobody added it to a list.
 */
import { breakdownKeyOf } from './keys.js';
import type { Operation, OperationKind, SceneRef, StoryDayKind } from './types.js';

/** The scene fields a resolution needs. The API's scene DTO satisfies it. */
export interface Resolvable {
  id: string;
  fingerprint: string;
  slugFingerprint: string;
  slugOccurrence: number;
}

/**
 * FIND THE SCENE AN OPERATION IS TALKING ABOUT — the only implementation.
 *
 * Two strategies, in the order the schema was designed for:
 *
 *   1. `fingerprint` — the body is unchanged, this is certainly the scene.
 *   2. (`slugFingerprint`, `slugOccurrence`) — the body was rewritten but it is
 *      the same slot in the document.
 *
 * THERE IS DELIBERATELY NO POSITIONAL FALLBACK. Matching by index would attach
 * a person's correction to a scene they never looked at, and a wrong attachment
 * looks exactly like an intended one on screen. Refusing to match is the
 * recoverable failure; this file is what makes the refusal visible.
 */
export function resolveSceneRef<S extends Resolvable>(
  ref: SceneRef, scenes: readonly S[],
): S | undefined {
  return scenes.find((s) => s.fingerprint === ref.fingerprint)
    ?? scenes.find((s) => s.slugFingerprint === ref.slugFingerprint
      && s.slugOccurrence === ref.slugOccurrence);
}

/**
 * FIND THE BREAKDOWN SCENE A DERIVED KEY NAMES.
 *
 * `p:<fingerprint>` parsed, `m:<hash>` merged, `a:<seq>` added. ONE strategy,
 * and unlike {@link resolveSceneRef} there is no second: the key carries a
 * fingerprint and nothing else, so a rewritten body orphans it outright rather
 * than degrading to slug identity. See `StoryDayOperation` for why the trade is
 * taken — a `SceneRef` cannot name a merged scene at all.
 */
export function resolveSceneKeyIndex<S extends Resolvable>(
  key: string, scenes: readonly S[],
): number {
  return scenes.findIndex((s) => breakdownKeyOf(s) === key);
}

/** The same resolution, when the caller wants the scene rather than its slot. */
export function resolveSceneKey<S extends Resolvable>(
  key: string, scenes: readonly S[],
): S | undefined {
  const at = resolveSceneKeyIndex(key, scenes);
  return at < 0 ? undefined : scenes[at];
}

/**
 * HOW A KIND NAMES ITS SCENE, when it names one.
 *
 * `scene-ref` carries a {@link SceneRef} in `body.at`; `scene-key` carries a
 * derived key in `body.sceneKey`. The two orphan differently and a reader has
 * to be able to tell which they are looking at. `costume-key` names no scene:
 * it is a garment choice, which only the re-parse preview reports.
 */
export type ReferenceShape = 'scene-ref' | 'scene-key' | 'costume-key';

/**
 * THE KINDS WHOSE REPLAY SILENTLY DECLINES AN UNRESOLVABLE SCENE.
 *
 * These four were the whole of it before story day: `tags.ts` for two,
 * `budget/service.ts` for the other two. Both loops end an iteration and say
 * nothing.
 *
 * `says` is the sentence a person reads. Not the kind string — "costume_join"
 * is what the row holds, and "this scene no longer ends a costume" is what a
 * designer is deciding about.
 */
const SILENTLY_DECLINED: Record<string, { shape: ReferenceShape; says: string }> = {
  tag: { shape: 'scene-ref', says: 'tags an element in this scene' },
  untag: { shape: 'scene-ref', says: 'removes a tag from this scene' },
  costume_split: { shape: 'scene-ref', says: 'starts a new costume at this scene' },
  costume_join: { shape: 'scene-ref', says: 'removes a costume boundary at this scene' },
  /*
   * STORY DAY IS NOT SPECIAL. It joins the same table on the same terms — same
   * collector, same enumeration, same report. The only difference is the
   * reference shape, and that is data in this row rather than a branch anywhere.
   */
  story_day_start: { shape: 'scene-key', says: 'starts a story day at this scene' },
  story_day_continue: { shape: 'scene-key', says: 'says no story day starts at this scene' },
  story_day_examined: {
    shape: 'scene-key',
    says: 'confirms the night before this scene did not end',
  },
  /*
   * A HEADING CORRECTION is attached at replay only when its key resolves
   * (`heading-correction.ts`, with `resolveSceneKeyIndex` below), so a scene a
   * re-parse or a merge replaced would lose it in silence. Listed here, it is
   * enumerated by the re-parse preview before and by Scene Studio after.
   */
  correct_heading: { shape: 'scene-key', says: 'corrects the heading of this scene' },
};

/** The story-day kinds, by name: `appliedStoryDays` must not read another scene-key kind as one. */
const STORY_DAY_KINDS: ReadonlySet<string> = new Set<StoryDayKind>(
  ['story_day_start', 'story_day_continue', 'story_day_examined'],
);

/**
 * KINDS THAT NAME A SCENE AND REPORT A CONFLICT WHEN IT IS GONE.
 *
 * These were never silent. `applyOperations` returns `scene_not_found` /
 * `anchor_not_found` / `already_consumed` as data on the breakdown, so the loss
 * already has a surface and adding a second one would double-count it.
 */
const REPORTED_AS_CONFLICT: readonly OperationKind[] = ['merge', 'add', 'approve'];

/**
 * KINDS THAT NAME NO SCENE AT ALL, so they cannot orphan on one.
 *
 * `undo` names a `seq`; `choose_garment` names a costume key and an item;
 * `override` is declared and unbuilt. Listed rather than defaulted, because a
 * kind that is absent from all three groups must be a test failure and not a
 * silent pass.
 */
const NAMES_NO_SCENE: readonly OperationKind[] = ['undo', 'choose_garment', 'override'];

/** The three groups, exported so a test can prove they partition every kind. */
export const KIND_GROUPS = {
  silentlyDeclined: Object.keys(SILENTLY_DECLINED) as readonly string[],
  reportedAsConflict: REPORTED_AS_CONFLICT,
  namesNoScene: NAMES_NO_SCENE,
} as const;

/** An operation that is in the log and did not apply to this parse. */
export interface OrphanedOperation {
  seq: number;
  kind: string;
  /** How it names its scene. The two shapes orphan for different reasons. */
  reference: ReferenceShape;
  /** The identity it points at, verbatim. A reader can match this against a key. */
  pointsAt: string;
  /**
   * How the scene READ when the operation was written — a slugline, or the key
   * itself when that is all the log holds.
   *
   * DIAGNOSTIC ONLY, never used to match. A slugline repeats whenever a story
   * returns to a location, so it identifies nothing; it is here so the sentence
   * a designer reads names something they recognise.
   */
  named: string;
  /** What the operation was trying to say, in the words a person reads. */
  says: string;
  createdBy: string | null;
  createdAt: string;
}

/**
 * The operations in this log that would not apply to these scenes.
 *
 * ── AN UNDONE OPERATION IS NOT ORPHANED ──
 *
 * It was withdrawn on purpose and its scene going missing costs nobody
 * anything. Reporting it would put a line in front of a designer about work
 * they had already taken back, and the list has to be short enough to read.
 *
 * Returned in log order. Empty is the normal answer and is not the same as
 * "nothing attached" — the caller has the log length for that.
 */
export function orphanedOperations<S extends Resolvable>(
  log: readonly Operation[], scenes: readonly S[],
): OrphanedOperation[] {
  const undone = new Set(
    log.flatMap((o) => (o.body.kind === 'undo' ? [o.body.undoes] : [])),
  );
  const out: OrphanedOperation[] = [];

  for (const op of log) {
    if (undone.has(op.seq)) continue;
    const spec = SILENTLY_DECLINED[op.body.kind];
    if (spec === undefined) continue;

    if (spec.shape === 'scene-ref') {
      const ref = (op.body as { at: SceneRef }).at;
      if (resolveSceneRef(ref, scenes) !== undefined) continue;
      out.push({
        seq: op.seq,
        kind: op.body.kind,
        reference: 'scene-ref',
        pointsAt: ref.fingerprint,
        named: ref.displayNumber === null ? ref.slug : `${ref.displayNumber} ${ref.slug}`,
        says: spec.says,
        createdBy: op.createdBy,
        createdAt: op.createdAt,
      });
      continue;
    }

    const key = (op.body as { sceneKey: string }).sceneKey;
    if (resolveSceneKey(key, scenes) !== undefined) continue;
    out.push({
      seq: op.seq,
      kind: op.body.kind,
      reference: 'scene-key',
      pointsAt: key,
      /*
       * The key IS the name here. A story-day operation stores no slugline —
       * deliberately, because a slugline is not an identity and storing one
       * beside the key would be a second source for the same fact.
       */
      named: key,
      says: spec.says,
      createdBy: op.createdBy,
      createdAt: op.createdAt,
    });
  }
  return out;
}

/**
 * The live story-day corrections that DID resolve, as scene indices.
 *
 * The counterpart of the collector above and deliberately in the same file: the
 * two must agree about what resolved, and they agree by calling the same
 * function on the same list. Split across two modules they would drift, and the
 * drift would read as a correction that is neither applied nor reported.
 */
export interface AppliedStoryDay {
  seq: number;
  kind: StoryDayKind;
  sceneKey: string;
  /** Index into `scenes`. This is what the derivation consumes. */
  sceneIndex: number;
}

export function appliedStoryDays<S extends Resolvable>(
  log: readonly Operation[], scenes: readonly S[],
): AppliedStoryDay[] {
  const undone = new Set(
    log.flatMap((o) => (o.body.kind === 'undo' ? [o.body.undoes] : [])),
  );
  const out: AppliedStoryDay[] = [];
  for (const op of log) {
    if (undone.has(op.seq)) continue;
    /*
     * BY KIND, NOT BY SHAPE. This read "any scene-key kind", which was the same
     * set while story day was the only one; `correct_heading` shares the shape
     * and is not a story-day boundary.
     */
    if (!STORY_DAY_KINDS.has(op.body.kind)) continue;
    const { sceneKey, kind } = op.body as { sceneKey: string; kind: StoryDayKind };
    /*
     * ADDRESSED BY IDENTITY, converted to a position ONCE, against the very
     * list the derivation will read. An index carried from any other query is
     * the positional read this repo bans everywhere.
     *
     * A negative result is the unresolvable case and is NOT dropped in silence:
     * it is exactly what `orphanedOperations` over the same log and the same
     * scenes returns, by the same predicate.
     */
    const sceneIndex = resolveSceneKeyIndex(sceneKey, scenes);
    if (sceneIndex < 0) continue;
    out.push({ seq: op.seq, kind, sceneKey, sceneIndex });
  }
  return out;
}
