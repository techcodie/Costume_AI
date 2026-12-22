/**
 * Apply the operation log to a parse. Pure: no database, no clock, no io.
 *
 * Pure on purpose. This is the function that decides what a costume director
 * sees, and it has to be testable against hand-built scene lists without a
 * Postgres — otherwise the only way to check a merge is to run one, and the
 * cases worth checking (a target that vanished, a partial overlap, a page gap)
 * are the ones that are hardest to stage in a database.
 *
 * Determinism is a REQUIREMENT, not a nicety: re-parsing and replaying the log
 * must produce byte-identical output, or "your edits survived the revision"
 * is a claim nobody can check. Hence the derived merged id below.
 */
import { createHash } from 'node:crypto';

import { parseHeading } from '@costume/screenplay-parser';

import { attachHeadingCorrections, correctionsByKey, headingLabelOf } from './heading-correction.js';
import type {
  AddOperation, ApproveOperation, BreakdownFields, BreakdownResult, BreakdownScene,
  Conflict, Constituent, MergeableScene, MergeOperation, Operation, SceneRef,
} from './types.js';

/**
 * Identity of a merged scene, derived from what went into it.
 *
 * NOT random and not positional. Replaying the same log over a re-parse of the
 * same script must yield the same id, or every client cache, every selection
 * and every "is this the scene I was looking at" comparison breaks on a
 * re-parse that changed nothing.
 */
function mergedId(fingerprints: readonly string[]): string {
  return `m:${createHash('sha256').update(fingerprints.join('|')).digest('hex').slice(0, 16)}`;
}

/**
 * Find the parsed scene an operation is talking about.
 *
 * Two strategies, in the order the schema was designed for:
 *
 *   1. `fingerprint` — the body is unchanged, this is certainly the scene.
 *   2. (`slugFingerprint`, `slugOccurrence`) — the body was rewritten but it
 *      is the same slot in the document.
 *
 * THERE IS DELIBERATELY NO POSITIONAL FALLBACK. The parser's own diff order
 * has one and calls it "last resort, low confidence"; that is acceptable when
 * the outcome is a carried-forward flag and unacceptable here, because the
 * outcome is merging two scenes a human never chose. A wrong merge looks
 * exactly like an intended one on screen. Refusing to match, and reporting the
 * conflict, is the recoverable failure.
 */
function resolve<S extends MergeableScene>(
  parsed: readonly S[], ref: SceneRef,
): S | null {
  const byFingerprint = parsed.find((s) => s.fingerprint === ref.fingerprint);
  if (byFingerprint !== undefined) return byFingerprint;
  const bySlug = parsed.find(
    (s) => s.slugFingerprint === ref.slugFingerprint
      && s.slugOccurrence === ref.slugOccurrence,
  );
  return bySlug ?? null;
}

/**
 * The targets of a requested merge that are OMITTED slots.
 *
 * `47 OMITTED` is printed so the slot keeps its number on the schedule and in
 * every department's paperwork, so it is never merged: folded into a
 * neighbour it loses the number, and first in a merge it passes `omitted` on
 * through `...first`. The operations route refuses a merge naming one.
 *
 * REQUEST TIME ONLY. Replay does not call this: an entry already in the log
 * was a decision that took effect, and it is applied as it was written.
 *
 * Each target is resolved exactly as replay resolves it, so the answer is
 * about the scene the merge would actually take.
 */
export function omittedMergeTargets<S extends MergeableScene>(
  parsed: readonly S[], targets: readonly SceneRef[],
): SceneRef[] {
  return targets.filter((t) => resolve(parsed, t)?.omitted === true);
}

/** How a sentence a human reads names a parsed scene. */
export type SceneRefNamer = (ref: SceneRef) => string;

/**
 * NAME A SCENE BY THE HEADING THE BREAKDOWN SHOWS FOR IT.
 *
 * A ref records the script's slug, and a refusal used to print it. Where a
 * person has corrected that scene's heading (✎ Edit scene), every screen shows
 * the corrected one with its mark, so a refusal quoting the script's heading
 * named a scene the reader could not find. Found by IDENTITY: the ref resolves
 * to a parsed scene as replay resolves it, and the correction is looked up by
 * that scene's `p:` key in `correctionsByKey` — the same lookup the views that
 * read scene rows use, which also finds a merged scene's correction from the
 * constituent whose heading it is. Said as corrected (`headingLabelOf`), since a
 * sentence carries no mark. A ref that no longer resolves keeps the script's
 * heading: there is no scene on screen to correct.
 */
export function sceneRefNamer<S extends MergeableScene>(
  parsed: readonly S[], scenes: readonly BreakdownScene<S>[],
): SceneRefNamer {
  const corrections = correctionsByKey(scenes);
  return (ref) => {
    const hit = resolve(parsed, ref);
    const correction = hit === null ? null : corrections.get(`p:${hit.fingerprint}`) ?? null;
    const heading = headingLabelOf({ slug: ref.slug, headingCorrection: correction });
    return ref.displayNumber === null ? heading : `${ref.displayNumber} ${heading}`;
  };
}

/**
 * A conflict whose sentence names scenes. The sentence is written once the
 * replay has finished, because a heading correction is attached to the FINAL
 * breakdown (after every merge and add) and the name must be the one shown
 * there.
 */
type PendingConflict = Omit<Conflict, 'message'> & { message: string | ((name: SceneRefNamer) => string) };

/** Working entry: a scene plus the parsed scenes it is made of. */
interface Entry<S extends MergeableScene> {
  scene: BreakdownScene<S>;
  /** Parsed constituents in document order. One element when not merged. */
  parts: S[];
}

function constituentOf<S extends MergeableScene>(s: S): Constituent {
  return {
    fingerprint: s.fingerprint,
    slugFingerprint: s.slugFingerprint,
    slugOccurrence: s.slugOccurrence,
    index: s.index,
    displayNumber: s.displayNumber,
    slug: s.slug,
    location: s.location,
    pageStart: s.pageStart,
    pageEnd: s.pageEnd,
    eighths: s.eighths,
  };
}

/**
 * The time fields for an added scene, from its TYPED heading plus the ambient
 * time it was dropped into.
 *
 * Returns all three together because they are only correct as a set: a
 * resolved value with the wrong `inherited` flag is exactly as misleading as a
 * wrong value, and `raw` is null in every branch by construction rather than
 * by each caller remembering.
 */
function timeOf(slug: string, ambient: string | null): {
  timeOfDay: string | null;
  timeOfDayRaw: null;
  timeOfDayInherited: boolean;
} {
  const stated = parseHeading(slug).time;
  return stated !== null && stated.kind === 'absolute'
    // THE SCENE'S OWN HEADING SAYS SO. Not inherited — the user wrote it here.
    ? { timeOfDay: stated.value, timeOfDayRaw: null, timeOfDayInherited: false }
    // Nothing usable in the heading: carry the ambient time, and say that is
    // where it came from. Guarded so "copied" is not claimed when there was
    // nothing to copy.
    : { timeOfDay: ambient, timeOfDayRaw: null, timeOfDayInherited: ambient !== null };
}

const UNMERGED: BreakdownFields = {
  origin: 'parsed',
  addedBySeq: null,
  approvedAt: null,
  isMerged: false,
  mergedFrom: null,
  mergedBySeq: null,
  pageContiguous: null,
  metadataInvalidated: false,
  headingCorrection: null,
};

/**
 * The next letter suffix for an inserted scene.
 *
 * THE INDUSTRY RULE, not an invention: an inserted scene takes the preceding
 * number with a letter appended — after 47 comes 47A, then 47B. Nothing is
 * renumbered, ever; that is the entire reason the convention exists, because
 * the sequence is locked at the shooting schedule and every department's
 * paperwork references it.
 *
 * The base is the anchor's own base, so inserting after 47A also yields 47B
 * rather than 47A1 — both scenes are insertions after 47 and they sort in the
 * order they were made.
 *
 * Returns null when the anchor has no number at all. A spec script numbers
 * nothing, so a scene added to one has no number either; fabricating `1A` for
 * a document with no scene numbers would invent the very sequence the parser
 * refuses to invent.
 */
function nextSuffix(anchorNumber: string | null, taken: ReadonlySet<string>): string | null | 'exhausted' {
  if (anchorNumber === null) return null;
  const base = /^(\d+)/.exec(anchorNumber)?.[1];
  if (base === undefined) return null;
  for (let i = 0; i < 26; i += 1) {
    const candidate = `${base}${String.fromCharCode(65 + i)}`;
    if (!taken.has(candidate)) return candidate;
  }
  // 47A..47Z all taken. Never wraps, never invents a second suffix style.
  return 'exhausted';
}

/**
 * Build the merged scene from its parsed constituents.
 *
 * ── NUMBERING ──
 *
 * The first constituent's number, suffixed `M`: 09 + 10 becomes `09M`. NEVER
 * renumbered, and never fabricated — a spec script's scenes have no numbers, so
 * a merge of two of them has none either. See docs/parser-design.md §12 for the
 * open question about whether `M` is what a shooting script actually does.
 *
 * ── EIGHTHS ──
 *
 * The constituents' eighths are SUMMED. They are not re-measured across the
 * join, because §10's rule holds: height is summed per page and never measured
 * across a page gap, and a merged scene spanning a page break would bill the
 * two margins to itself if measured end-to-end.
 *
 * A null summand makes the total null rather than contributing zero — the same
 * rule as an unknown cost. A scene of unknown length must not silently become
 * a scene of length zero in a schedule.
 */
function mergeScenes<S extends MergeableScene>(
  parts: S[], seq: number,
): BreakdownScene<S> {
  const first = parts[0] as S;
  const last = parts[parts.length - 1] as S;

  let eighths: number | null = 0;
  let anyEstimated = false;
  let anySourceMissing = false;
  for (const p of parts) {
    if (p.eighths === null || eighths === null) eighths = null;
    else eighths += p.eighths;
    if (p.eighthsSource === 'estimated') anyEstimated = true;
    if (p.eighthsSource === null) anySourceMissing = true;
  }

  // Contiguity is a property of consecutive PAIRS. Scene 9 ending on page 4
  // and scene 10 starting on page 7 means pages 5 and 6 hold something the
  // parser gave to neither, and a range of 4-8 would claim them.
  let pageContiguous = true;
  for (let i = 1; i < parts.length; i += 1) {
    const prev = parts[i - 1] as S;
    const cur = parts[i] as S;
    if (prev.pageEnd === null || cur.pageStart === null) continue;
    if (cur.pageStart > prev.pageEnd + 1) pageContiguous = false;
  }

  // Union of the speaking rosters, first appearance wins the ordering.
  // `speaking` is OR: a character who speaks in either half speaks in the
  // merged scene. `physicallyPresent` is OR too, so a (V.O.) in one half does
  // not mask a body in the other — it was the first half's alone, and Scene
  // Research skipped the name while the web cast list marked it not present.
  // It is OR-ed only over halves that carry it; where neither does it stays
  // absent rather than invented. `extensions` is the union of the printed
  // extensions, each once, first appearance first.
  //
  // `jointCues` (0238) is a union too: each printed cue once, first appearance
  // first. It was the first half's array alone, so a name that spoke alone in
  // one half and under a joint cue in the other lost the joint cue — the web
  // cast list then showed it as a missed cast member, and Scene Research
  // counted its lines to nobody. A new array, never a push into the
  // constituent's: the parse is never modified.
  const characters: MergeableScene['characters'] = [];
  const seen = new Map<string, number>();
  for (const p of parts) {
    for (const c of p.characters) {
      const key = c.cue.trim().toUpperCase();
      const at = seen.get(key);
      if (at === undefined) {
        seen.set(key, characters.length);
        characters.push({ ...c });
        continue;
      }
      const existing = characters[at];
      if (existing === undefined) throw new Error(`impossible: roster slot ${at} for ${key} is past the merged roster`);
      existing.speaking = existing.speaking || c.speaking;
      if (c.physicallyPresent !== undefined) {
        existing.physicallyPresent = (existing.physicallyPresent ?? false) || c.physicallyPresent;
      }
      if (c.extensions !== undefined) {
        const ext = [...(existing.extensions ?? [])];
        for (const e of c.extensions) if (!ext.includes(e)) ext.push(e);
        existing.extensions = ext;
      }
      const joint = [...(existing.jointCues ?? [])];
      for (const cue of c.jointCues ?? []) if (!joint.includes(cue)) joint.push(cue);
      if (joint.length > (existing.jointCues?.length ?? 0)) existing.jointCues = joint;
    }
  }

  // The second slugline is real text inside the merged scene — it is printed
  // on the page and an assistant director reads it. Keeping it is not
  // decoration; dropping it would make the merged body disagree with the PDF.
  const body = parts
    .map((p, i) => (i === 0 ? p.body : `${p.slug}\n${p.body}`))
    .join('\n\n');

  return {
    ...first,
    id: mergedId(parts.map((p) => p.fingerprint)),
    displayNumber: first.displayNumber === null ? null : `${first.displayNumber}M`,
    pageStart: first.pageStart,
    pageEnd: last.pageEnd,
    printedPageStart: first.printedPageStart,
    printedPageEnd: last.printedPageEnd,
    eighths,
    eighthsSource: anySourceMissing ? null : anyEstimated ? 'estimated' : 'measured',
    characters,
    body,
    /*
     * THE SAME DEFECT THE ADDED SCENE HAD. `body` above is recomputed from
     * EVERY constituent; `bodyElements` was left as `...first`'s, and the panel
     * renders bodyElements. So a merged scene displayed only its first
     * constituent's content while `body` — used for search and copy — held all
     * of it.
     *
     * KNOWN GAP, stated rather than papered over: `body` interleaves each later
     * constituent's SLUGLINE as text, and there is no slugline member in the
     * element type to mirror that with. So the rendered elements omit the
     * second and subsequent headings that the copied text contains. That is a
     * smaller and more honest discrepancy than showing one scene's content for
     * several.
     */
    bodyElements: parts.flatMap((p) => p.bodyElements),
    /*
     * ── EVERY CONSTITUENT'S INTERCUT TARGETS, UNIONED ──
     *
     * This took `first`'s, so a later constituent's intercut simply vanished.
     * The field exists because an intercut scene's characters are NOT all at
     * the heading's location — dropping it sends an AD a location-character
     * pairing that is missing a place people are actually in.
     *
     * UNION, NOT CONCATENATION. Two constituents intercutting to the same
     * place must not list it twice; the parser already de-duplicates within a
     * scene and a merge must not undo that.
     *
     * ── WHAT IS LOST, SAID OUT LOUD ──
     *
     * WHICH STRETCH of the merged scene the intercut belongs to. The fact
     * survives, the position does not: a reader sees that the scene cuts to
     * these places and cannot tell that the first came from the first
     * constituent and the second from the third. `mergedFrom` still carries
     * the constituents in order, so the answer is recoverable — but it is not
     * on this field, and nobody should have to rediscover that.
     *
     * ── AND THE CASE THAT IS NOT HANDLED, BECAUSE IT DOES NOT OCCUR ──
     *
     * If constituent 1 intercuts TO the place constituent 2's heading
     * establishes, that place is inside the merged scene and calling it an
     * intercut target is arguably wrong rather than merely redundant.
     * MEASURED over 56 documents and 533 scenes — the whole corpus plus both
     * real scripts:
     *
     *   scenes with intercutWith                                    2
     *   entries naming ANY scene's own heading in the document      2
     *     ...of which an ADJACENT scene, the only mergeable case    0
     *   adjacent pairs sharing a target, where the union dedups     0
     *
     * So it is unobserved, and subtracting those targets was rejected on top
     * of that: a merged scene keeps only the FIRST constituent's `location`,
     * so removing a target that a later heading establishes would delete the
     * only record on this scene that the action goes there. The population is
     * two entries — any rule here is designed against n=2, and the one that
     * loses least is the one that keeps the fact.
     */
    intercutWith: [...new Set(parts.flatMap((p) => p.intercutWith))],
    /*
     * ANY constituent's revision mark survives the merge.
     *
     * This took `first`'s, so merging an unmarked scene with a revised one
     * reported the result unmarked. That is not a cosmetic loss: a revision
     * mark is how the wardrobe department knows a page changed, and somebody
     * filtering a breakdown for changed pages would simply not see it.
     *
     * `intercutWith` still takes first's and is NOT fixed here — see the
     * comment on that field. It needs a decision, not a line.
     */
    revisionMarked: parts.some((p) => p.revisionMarked),
    // A merged scene is a different scene. Its constituents' briefs describe
    // something that no longer exists, so nothing is carried forward.
    metadata: null,
    moodTag: null,
    moodLabel: null,
    origin: 'merged',
    addedBySeq: null,
    /*
     * A MERGED SCENE IS NEVER BORN APPROVED.
     *
     * Stated rather than inherited. `...first` spreads a parsed scene, so the
     * field would be absent rather than null and read as undefined — which is
     * falsy, so nothing would have looked wrong on screen while the data was
     * lying about a state nobody set. An approval that survived a merge would
     * be a sign-off on a scene the director never saw.
     */
    approvedAt: null,
    isMerged: true,
    mergedFrom: parts.map(constituentOf),
    mergedBySeq: seq,
    pageContiguous,
    metadataInvalidated: parts.some((p) => p.metadata !== null),
    /*
     * A merged scene is a different scene, keyed `m:`. A correction made to a
     * constituent names that constituent's `p:` key, so it stops resolving and
     * is LISTED as unresolved (orphans.ts) rather than riding through `...first`
     * onto a scene nobody corrected. Undoing the merge brings it back.
     */
    headingCorrection: null,
  } as BreakdownScene<S>;
}

/**
 * Which log entries are live.
 *
 * An `undo` cancels the entry it names; both stay in the log. Undoing an undo
 * is not supported — it reports `undo_target_missing` rather than quietly
 * doing nothing, because "my redo did nothing" is a bug report and a silent
 * no-op is not.
 */
function liveOperations(
  log: readonly Operation[],
): { live: Operation[]; conflicts: Conflict[] } {
  const bySeq = new Map(log.map((o) => [o.seq, o]));
  const cancelled = new Set<number>();
  const conflicts: Conflict[] = [];

  for (const op of log) {
    if (op.body.kind !== 'undo') continue;
    const target = bySeq.get(op.body.undoes);
    if (target === undefined || target.body.kind === 'undo') {
      conflicts.push({
        seq: op.seq,
        code: 'undo_target_missing',
        message: `Undo refers to operation ${op.body.undoes}, which is not an undoable entry in this log.`,
        targets: [],
      });
      continue;
    }
    cancelled.add(op.body.undoes);
  }

  const live = log.filter((o) => o.body.kind !== 'undo' && !cancelled.has(o.seq));
  return { live, conflicts };
}

/**
 * parse + log -> breakdown.
 *
 * `parsed` must be in document order. Never mutates its input.
 */
export function applyOperations<S extends MergeableScene>(
  parsed: readonly S[],
  log: readonly Operation[],
): BreakdownResult<S> {
  const { live, conflicts: unnamed } = liveOperations(log);
  const conflicts: PendingConflict[] = unnamed;
  let entries: Entry<S>[] = parsed.map((s) => ({
    scene: { ...s, ...UNMERGED },
    parts: [s],
  }));
  let applied = 0;

  for (const op of live) {
    /*
     * A HEADING CORRECTION NAMES A BREAKDOWN SCENE BY ITS DERIVED KEY, so it is
     * resolved against the FINAL list — after every merge and add — below,
     * exactly as story day resolves its keys. It changes no scene's shape.
     */
    if (op.body.kind === 'correct_heading') continue;
    const result =
      op.body.kind === 'merge' ? applyMerge(entries, op.seq, op.body)
        : op.body.kind === 'add' ? applyAdd(entries, op, op.body)
          : op.body.kind === 'approve' ? applyApprove(entries, op, op.body)
            /*
             * COSTUME BOUNDARIES ARE NOT SCENE OPERATIONS. They live in the
             * same log — one place a correction is recorded, one replay on
             * re-parse — but they change how scenes are GROUPED into costumes,
             * not what the scenes are. deriveCostumes() reads them; this
             * function passes over them rather than reporting them as
             * unimplemented, which would fill the breakdown with conflicts for
             * operations that applied perfectly well elsewhere.
             */
            : op.body.kind === 'costume_split' || op.body.kind === 'costume_join'
              ? { entries }
            /*
             * TAGS LABEL A SCENE; THEY DO NOT CHANGE ONE.
             *
             * Same log for the same reasons — one place a correction is
             * recorded, one replay on re-parse — but a tag adds no scene,
             * removes none and moves no edge. That invariant is stated in §7
             * BEFORE any of it was built, so nobody later improves song
             * detection into a boundary rule and gives scene boundaries a
             * second authority.
             *
             * `tagsByScene()` reads them. This function passes over them, as it
             * does the costume operations, rather than reporting them as
             * unimplemented — which would fill the breakdown with conflicts for
             * operations that applied perfectly well elsewhere.
             */
            : op.body.kind === 'tag' || op.body.kind === 'untag'
              ? { entries }
            /*
             * A GARMENT CHOICE DECIDES A COSTUME, NOT A SCENE.
             *
             * Same log, same replay, same undo — and no scene moves. Read by
             * `garmentChoices()`; passed over here for the same reason the
             * costume and tag operations are.
             */
            : op.body.kind === 'choose_garment'
              ? { entries }
            /*
             * A STORY DAY GROUPS SCENES; IT DOES NOT CHANGE ONE.
             *
             * Same log, same replay, same undo — and no scene is added, removed
             * or moved. A story day is DERIVED from the times the parse already
             * resolved, and a correction adjusts that derivation; it never
             * touches the breakdown, which is why there is no `story_day`
             * column anywhere.
             *
             * `storyDayState()` reads these. Passed over here for the same
             * reason the costume and tag operations are: reporting them as
             * unimplemented would fill the breakdown with conflicts for
             * operations that applied perfectly well elsewhere — and it did,
             * which is how this branch came to be written.
             */
            : op.body.kind === 'story_day_start'
              || op.body.kind === 'story_day_continue'
              || op.body.kind === 'story_day_examined'
              ? { entries }
            : {
              conflict: {
                seq: op.seq,
                code: 'not_implemented' as const,
                message: `Operation kind "${op.body.kind}" is declared but not implemented yet.`,
                targets: [],
              },
            };
    if ('conflict' in result) conflicts.push(result.conflict);
    else { entries = result.entries; applied += 1; }
  }

  /*
   * ── `index` IS DOCUMENT ORDER, SO IT IS DERIVED FROM DOCUMENT ORDER ──
   *
   * It was carried from the parse and then never touched, so the edit layer
   * produced lists whose indices did not describe them:
   *
   *   an ADD gave the new scene its ANCHOR's index -> [0, 1, 1, 2]
   *   a MERGE removed a scene and left a hole      -> [0, 1, 3]
   *
   * The duplicate is a live defect, not a latent one. Six surfaces render
   * `displayNumber ?? #index + 1`, and a SPEC SCRIPT HAS NO displayNumber —
   * never fabricated, by design — so the fallback is what a user actually
   * reads there. One add produced two rows both labelled "#2".
   *
   * SAFE TO RENUMBER, and checked rather than assumed: `resolve()` matches on
   * `fingerprint` then `(slugFingerprint, slugOccurrence)` and has NO
   * positional fallback — its own comment says so and gives the reason. So
   * nothing addresses, keys or dedupes a scene by index; the parsed value is
   * still in the `scene_index` column for anything that wants what the parse
   * said, and this is the breakdown's own order after edits.
   */
  const corrected = attachHeadingCorrections(
    entries.map((e, i) => ({ ...e.scene, index: i })),
    live,
  );
  // A conflict names its scenes against the FINAL breakdown, where a heading correction is attached.
  const name = sceneRefNamer(parsed, corrected.scenes);
  return {
    scenes: corrected.scenes,
    conflicts: conflicts.map((c) => ({ ...c, message: typeof c.message === 'string' ? c.message : c.message(name) })),
    applied: applied + corrected.applied,
  };
}

function applyMerge<S extends MergeableScene>(
  entries: Entry<S>[], seq: number, op: MergeOperation,
): { entries: Entry<S>[] } | { conflict: PendingConflict } {
  const parsed = entries.flatMap((e) => e.parts);

  // 1. Every target must still exist in this parse.
  const wanted: S[] = [];
  for (const ref of op.targets) {
    const hit = resolve(parsed, ref);
    if (hit === null) {
      return {
        conflict: {
          seq,
          code: 'scene_not_found',
          message: (name) => `Scene ${name(ref)} is not in this parse, so the merge cannot be applied.`,
          targets: op.targets,
        },
      };
    }
    if (!wanted.includes(hit)) wanted.push(hit);
  }
  if (wanted.length < 2) {
    return {
      conflict: {
        seq,
        code: 'too_few_targets',
        message: `A merge needs at least two distinct scenes; this one resolved to ${wanted.length}.`,
        targets: op.targets,
      },
    };
  }

  // 2. Locate the working entries holding them.
  const want = new Set(wanted.map((s) => s.fingerprint));
  const positions: number[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i] as Entry<S>;
    if (!e.parts.some((p) => want.has(p.fingerprint))) continue;
    // An entry may be absorbed whole — merging 9+10 and then that result with
    // 11 is ordinary. What is NOT ordinary is an entry that overlaps the
    // target set only partly: that means an earlier merge already claimed a
    // scene this one needs, and taking it would silently undo their edit.
    if (!e.parts.every((p) => want.has(p.fingerprint))) {
      return {
        conflict: {
          seq,
          code: 'already_consumed',
          message: (name) =>
            `Scene ${name(op.targets[0] as SceneRef)} is already part of a merged scene `
            + 'that this merge would have to break apart. Undo that merge first.',
          targets: op.targets,
        },
      };
    }
    positions.push(i);
  }

  // 3. Adjacency. Refused with a reason — never silently ignored.
  const contiguous = positions.every((p, i) => i === 0 || p === (positions[i - 1] as number) + 1);
  if (!contiguous) {
    const between = (positions[positions.length - 1] as number) - (positions[0] as number) + 1
      - positions.length;
    return {
      conflict: {
        seq,
        code: 'not_adjacent',
        message:
          `Only adjacent scenes can be merged. ${between} scene(s) sit between the ones selected.`,
        targets: op.targets,
      },
    };
  }

  const first = positions[0] as number;
  const runEntries = positions.map((p) => entries[p] as Entry<S>);
  const parts = runEntries.flatMap((e) => e.parts);
  const next = entries.slice();
  next.splice(first, positions.length, { scene: mergeScenes(parts, seq), parts });
  return { entries: next };
}

/**
 * Insert a scene the script does not contain.
 *
 * ── EVERYTHING A PARSER WOULD DERIVE IS ABSENT, EXPLICITLY ──
 *
 * The scene is not in the document, so it has no page range and its length is
 * `unmeasurable` — a third value beside measured and estimated, because §9's
 * rule is that those two must never be confused and "cannot be measured" is
 * neither. Zero would be a lie a schedule would add up.
 *
 * The cast is empty and stays empty until somebody types it: there is no text
 * for the parser to read, so any character here would be a user's assertion
 * rather than a fact about the script, and `origin: 'added'` is what says so
 * wherever the scene is rendered.
 */
function applyAdd<S extends MergeableScene>(
  entries: Entry<S>[], op: Operation, body: AddOperation,
): { entries: Entry<S>[] } | { conflict: PendingConflict } {
  const parsed = entries.flatMap((e) => e.parts);

  let at = -1;
  const after = body.after;
  if (after !== null) {
    const anchor = resolve(parsed, after);
    if (anchor === null) {
      return {
        conflict: {
          seq: op.seq,
          code: 'anchor_not_found',
          message: (name) =>
            `The scene this one was added after — ${name(after)} — is not in this parse, `
            + 'so there is nowhere to put it.',
          targets: [after],
        },
      };
    }
    at = entries.findIndex((e) => e.parts.includes(anchor));
  }

  const anchorScene = at === -1 ? null : (entries[at] as Entry<S>).scene;
  const taken = new Set(
    entries.map((e) => e.scene.displayNumber).filter((n): n is string => n !== null),
  );
  const numbered = nextSuffix(anchorScene?.displayNumber ?? null, taken);
  if (numbered === 'exhausted') {
    return {
      conflict: {
        seq: op.seq,
        code: 'numbering_exhausted',
        message:
          `Every letter suffix after scene ${anchorScene?.displayNumber} is already in use. `
          + 'Refusing rather than inventing a number.',
        targets: body.after === null ? [] : [body.after],
      },
    };
  }

  const template = (anchorScene ?? entries[0]?.scene) as S | undefined;
  if (template === undefined) {
    // Nothing to clone the row shape from. A breakdown with no scenes at all
    // has no scene to add after either.
    return {
      conflict: {
        seq: op.seq,
        code: 'anchor_not_found',
        message: 'Cannot add a scene to an empty breakdown.',
        targets: [],
      },
    };
  }

  const added: BreakdownScene<S> = {
    ...template,
    id: `a:${op.seq}`,
    fingerprint: `added:${op.seq}`,
    slugFingerprint: `added:${op.seq}`,
    slugOccurrence: 0,
    displayNumber: numbered,
    slug: body.slug,
    location: null,
    /*
     * ── THE HEADING IS READ; THE PAGE IS NOT CLAIMED ──
     *
     * A user who adds a scene types a slugline, and a slugline can state a
     * time. THREE FIELDS, THREE SEPARATE QUESTIONS, and conflating any two of
     * them is what produced the defect this replaced:
     *
     *   timeOfDay            WHAT time is it
     *   timeOfDayRaw         did a PAGE print it          <- always null here
     *   timeOfDayInherited   did it come from THIS heading or from context
     *
     * So the typed heading is parsed with the parser's own reader — the API
     * inventing a second time regex would be a second implementation of the
     * one rule this product is built around — and the answer sets the first
     * and third fields ONLY.
     *
     * `timeOfDayRaw` STAYS NULL IN BOTH BRANCHES. It means one thing: a page
     * printed this. An added scene is on no page however clearly its typed
     * heading reads, and repopulating it from typed text would launder a
     * designer's words into the writer's — the same act `chosen` versus
     * `specified` exists to prevent everywhere else in this product.
     *
     * `unresolvable` — a bare LATER — is grouped with "stated nothing" rather
     * than given its own arm. The heading did not pin a time, so the value
     * still comes from context. The parser refuses to inherit there because an
     * inherited value would become evidence for a day boundary; here it cannot,
     * because `timeOfDayInherited` short-circuits the boundary rule before it
     * looks at any time. Different risk, so a different answer is honest.
     */
    ...timeOf(body.slug, template.timeOfDay),
    /*
     * NOT IN THE DOCUMENT. Each of these asserted something about a page the
     * scene is not on, and every one rode through `{ ...template }` because
     * `MergeableScene` did not declare it.
     */
    intExt: null,
    locationParts: [],
    omitted: false,
    revisionMarked: false,
    sceneKind: 'standard',
    intercutWith: [],
    /*
     * BUILT FROM THIS SCENE'S OWN TEXT — not the anchor's, and not empty. The
     * panel renders `bodyElements`, not `body`, and prints "This scene has no
     * body text." when it is empty. An added scene HAS body text: the user
     * typed it. `[]` would trade "shows the neighbour's content" for "denies
     * its own", which is a different false statement, not a fix.
     *
     * No `page`: the field is optional and this scene is on none.
     */
    bodyElements: body.body.trim() === ''
      ? []
      : [{ type: 'action', text: body.body }],
    // NOT IN THE DOCUMENT: no pages, no length, no cast, no metadata.
    pageStart: null,
    pageEnd: null,
    printedPageStart: null,
    printedPageEnd: null,
    eighths: null,
    eighthsSource: 'unmeasurable',
    characters: [],
    body: body.body,
    metadata: null,
    moodTag: null,
    moodLabel: null,
    ...UNMERGED,
    origin: 'added',
    addedBySeq: op.seq,
  } as BreakdownScene<S>;

  /*
   * LAND AFTER THE ANCHOR **AND** AFTER ANYTHING ALREADY INSERTED UNDER IT.
   *
   * A second add after scene 10 takes the number 10B, because 10A is gone. If
   * it were spliced directly after 10 the breakdown would read 10, 10B, 10A —
   * numbers descending inside a sequence a call sheet is read against. The
   * suffix and the position have to agree, so the insert skips the existing
   * run of same-base insertions.
   */
  const base = numbered === null ? null : /^(\d+)/.exec(numbered)?.[1];
  let insertAt = at + 1;
  if (base !== undefined && base !== null) {
    const sameBase = new RegExp(`^${base}[A-Z]+$`);
    while (insertAt < entries.length) {
      const n = (entries[insertAt] as Entry<S>).scene.displayNumber;
      if (n === null || !sameBase.test(n)) break;
      insertAt += 1;
    }
  }

  const next = entries.slice();
  next.splice(insertAt, 0, { scene: added, parts: [] });
  return { entries: next };
}

/**
 * Mark a scene signed off.
 *
 * ── WHY AN APPROVAL CANNOT SURVIVE A MERGE, WITH NO CODE SAYING SO ──
 *
 * The entry names the EXACT constituent set of the scene approved: `[9]` for a
 * parsed scene, `[9, 10]` for one already merged. Matching is on set equality,
 * not membership.
 *
 * So approving 9 and then merging 9 with 10 leaves an approval whose set is
 * `{9}` and a scene whose set is `{9, 10}`. They do not match, the approval
 * does not attach, and the merged scene is unapproved — which is correct,
 * because it is a different scene, for the same reason its costume brief is
 * discarded.
 *
 * THAT FELL OUT OF THE FINGERPRINT SCHEME rather than being special-cased.
 * There is no "if a merge happened, clear approvals" branch anywhere, and
 * there is nothing to forget to call when `split` or `reorder` is added later.
 * Set equality over content identity is doing the work.
 */
function applyApprove<S extends MergeableScene>(
  entries: Entry<S>[], op: Operation, body: ApproveOperation,
): { entries: Entry<S>[] } | { conflict: PendingConflict } {
  const parsed = entries.flatMap((e) => e.parts);
  const wanted: string[] = [];
  for (const ref of body.targets) {
    const hit = resolve(parsed, ref);
    if (hit === null) {
      return {
        conflict: {
          seq: op.seq,
          code: 'scene_not_found',
          message: (name) => `Scene ${name(ref)} is not in this parse, so it cannot be approved.`,
          targets: body.targets,
        },
      };
    }
    wanted.push(hit.fingerprint);
  }
  const want = new Set(wanted);

  const at = entries.findIndex(
    (e) => e.parts.length === want.size && e.parts.every((p) => want.has(p.fingerprint)),
  );
  if (at === -1) {
    return {
      conflict: {
        seq: op.seq,
        code: 'already_consumed',
        message: (name) =>
          `The approved scene no longer exists as approved: ${body.targets.map(name).join(', ')} `
          + 'is now part of a differently-composed scene. Approve the new one.',
        targets: body.targets,
      },
    };
  }

  const next = entries.slice();
  const entry = entries[at] as Entry<S>;
  next[at] = { ...entry, scene: { ...entry.scene, approvedAt: op.createdAt } };
  return { entries: next };
}
