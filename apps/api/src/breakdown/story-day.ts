/**
 * STORY DAY, WITH THE LOG APPLIED — the API's half of the correction flow.
 *
 * ── WHAT IS HERE AND WHAT IS DELIBERATELY NOT ──
 *
 * The RULE is in `@costume/screenplay-parser/story-day` and stays there. It is
 * pure, it runs in the browser at render time, and there is exactly one of it —
 * a second copy on the server would be a second parse path, which is the one
 * failure this product cannot absorb.
 *
 * What this file does is the part the browser cannot: resolve a stored derived
 * key (`p:`/`m:`/`a:`) against the current breakdown. That resolution is
 * `breakdownKeyOf`, it lives in `keys.ts`, and it is the same function the
 * analyses and the operation log already use.
 *
 * ── AND THE ORPHANS COME FROM THE SAME WALK ──
 *
 * `appliedStoryDays` and `orphanedOperations` are the two halves of one pass:
 * what resolved, and what did not. They agree because they call the same
 * predicate on the same list. A correction is in exactly one of the two, never
 * both and never neither — which is the property that makes "your correction
 * survived the revision" a claim anybody can check.
 */
import {
  storyDayCandidates,
  type StoryDayCandidates,
  type StoryDayCorrection,
} from '@costume/screenplay-parser/story-day';

import { appliedStoryDays, orphanedOperations, type OrphanedOperation, type Resolvable } from './orphans.js';
import type { Operation } from './types.js';

/** Only the fields the rule reads, plus what a resolution needs. */
export interface StoryDayScene extends Resolvable {
  timeOfDay: string | null;
  timeOfDayRaw: string | null;
  timeOfDayInherited: boolean;
}

/** One correction that resolved, in the form the client addresses scenes by. */
export interface ResolvedCorrection {
  seq: number;
  kind: StoryDayCorrection['kind'];
  /** The identity the LOG holds. Survives a re-parse. */
  sceneKey: string;
  /**
   * The handle THIS render uses. Per-parse, and never stored anywhere — the
   * client sends scene ids and the API translates, exactly as it does for every
   * other operation.
   */
  sceneId: string;
}

export interface StoryDayState {
  /** The derivation, with corrections applied. */
  candidates: StoryDayCandidates;
  /** Corrections that resolved against this parse. */
  corrections: ResolvedCorrection[];
  /**
   * Corrections that did NOT resolve — still in the log, pointing at an
   * identity no current scene has.
   *
   * SHOWN, not dropped. An operation that silently stops applying is
   * `costume_looks.scene_keys` exactly: 0 of 304 keys resolved after one
   * re-parse and nothing failed. This is the only place a story-day orphan is
   * visible after the fact, and that is stated in `docs/story-day.md` §8A(b).
   */
  orphaned: OrphanedOperation[];
}

/**
 * The story-day state for one breakdown.
 *
 * `scenes` must be in document order — it is the same array the client renders,
 * and the indices handed to the rule are resolved against it and nothing else.
 */
export function storyDayState<S extends StoryDayScene>(
  scenes: readonly S[], log: readonly Operation[],
): StoryDayState {
  const applied = appliedStoryDays(log, scenes);

  const corrections: StoryDayCorrection[] = applied.map((a) => ({
    sceneIndex: a.sceneIndex,
    kind: a.kind,
    seq: a.seq,
  }));

  /*
   * The rule reads three fields and this list has them. The cast is to the
   * parser's `Scene`, which is a superset — narrowing the rule's parameter to
   * the three fields it uses would be the honest signature, and it is the
   * parser's call to make, not this file's.
   */
  const candidates = storyDayCandidates(scenes as never, corrections);

  return {
    candidates,
    corrections: applied.map((a) => ({
      seq: a.seq,
      kind: a.kind,
      sceneKey: a.sceneKey,
      sceneId: (scenes[a.sceneIndex] as S).id,
    })),
    orphaned: orphanedOperations(log, scenes)
      .filter((o) => o.kind.startsWith('story_day_')),
  };
}
