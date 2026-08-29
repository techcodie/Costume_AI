/**
 * WHICH ELEMENTS ARE TAGGED ON WHICH SCENES, replayed from the log.
 *
 * ── TAGGING, NOT DETECTION ──
 *
 * No standard convention exists for marking a musical number, and every
 * scheduling tool in the industry treats these categories as manual tags: a
 * person highlights a span, picks a category, and the software propagates and
 * records. It never decides what an element is. See docs/parser-design.md §7.
 *
 * ── WHY THIS IS A REPLAY AND NOT A TABLE ──
 *
 * A tag is an operation in the append-only log, so it survives a re-parse by
 * fingerprint, undoes like every other edit, and carries who made it. A `tags`
 * table would be a second place the breakdown lives, and the two would drift
 * exactly the way a merge column would have.
 */
import type { Operation, SceneRef } from './types.js';

export interface SceneTag {
  category: string;
  /** What the person highlighted, kept as evidence and for propagation. */
  text: string;
  /** True when it came from confirming a propagation offer, not a fresh tag. */
  propagated: boolean;
  /** The log entry that applied it, so the page can point at the edit. */
  seq: number;
}

interface Resolvable {
  id: string;
  fingerprint: string;
  slugFingerprint: string;
  slugOccurrence: number;
}

/**
 * TWO STRATEGIES, NO POSITIONAL FALLBACK — the same resolution every other
 * operation uses. A tag whose scene is gone is simply absent; it is not a
 * conflict on the breakdown, because the scenes are all still fine.
 */
function resolve(ref: SceneRef, scenes: readonly Resolvable[]): Resolvable | undefined {
  return scenes.find((s) => s.fingerprint === ref.fingerprint)
    ?? scenes.find((s) => s.slugFingerprint === ref.slugFingerprint
      && s.slugOccurrence === ref.slugOccurrence);
}

/**
 * sceneId -> its tags, from the log.
 *
 * An `untag` removes the matching (category, text) pair rather than the whole
 * category: two different songs in one scene are two tags, and untagging one
 * must not take the other with it.
 */
export function tagsByScene(
  log: readonly Operation[], scenes: readonly Resolvable[],
): Map<string, SceneTag[]> {
  const undone = new Set(
    log.flatMap((o) => (o.body.kind === 'undo' ? [o.body.undoes] : [])),
  );
  const out = new Map<string, SceneTag[]>();

  for (const op of log) {
    if (undone.has(op.seq)) continue;
    if (op.body.kind !== 'tag' && op.body.kind !== 'untag') continue;
    const scene = resolve(op.body.at, scenes);
    if (scene === undefined) continue;

    const existing = out.get(scene.id) ?? [];
    const key = (t: { category: string; text: string }): string =>
      `${t.category}::${t.text.trim().toUpperCase()}`;
    const target = key(op.body);

    if (op.body.kind === 'untag') {
      out.set(scene.id, existing.filter((t) => key(t) !== target));
      continue;
    }
    // Re-tagging the same span is a no-op rather than a duplicate: the log is
    // append-only and a double-click must not become two elements.
    if (existing.some((t) => key(t) === target)) continue;
    out.set(scene.id, [...existing, {
      category: op.body.category,
      text: op.body.text,
      propagated: op.body.propagated === true,
      seq: op.seq,
    }]);
  }
  return out;
}

/** How many scenes carry at least one tag in this category. */
export function countTagged(
  tags: ReadonlyMap<string, SceneTag[]>, category: string,
): number {
  let n = 0;
  for (const list of tags.values()) {
    if (list.some((t) => t.category === category)) n += 1;
  }
  return n;
}

/**
 * WHERE ELSE THIS TEXT OCCURS — the propagation offer, and only an offer.
 *
 * The industry tools propagate a tag to repeats of the same text, and the
 * person confirms. Confirmation is what keeps it honest: an automatic
 * propagation is a detector wearing a tag's clothes, and it would put elements
 * into a count that nobody looked at.
 *
 * Returns scenes that CONTAIN the text and are not already tagged with it.
 * Case-insensitive, because a writer capitalising a cue line is the same
 * element as the one in the action.
 */
export function propagationCandidates(
  text: string,
  category: string,
  scenes: readonly (Resolvable & { body: string; slug: string })[],
  tags: ReadonlyMap<string, SceneTag[]>,
): string[] {
  const needle = text.trim().toUpperCase();
  if (needle === '') return [];
  return scenes
    .filter((s) => `${s.slug}\n${s.body}`.toUpperCase().includes(needle))
    .filter((s) => !(tags.get(s.id) ?? [])
      .some((t) => t.category === category && t.text.trim().toUpperCase() === needle))
    .map((s) => s.id);
}
