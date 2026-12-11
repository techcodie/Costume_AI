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
import { resolveSceneRef, type Resolvable } from './orphans.js';
import type { Operation } from './types.js';

export interface SceneTag {
  category: string;
  /** What the person highlighted, kept as evidence and for propagation. */
  text: string;
  /** True when it came from confirming a propagation offer, not a fresh tag. */
  propagated: boolean;
  /** The log entry that applied it, so the page can point at the edit. */
  seq: number;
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
    const scene = resolveSceneRef(op.body.at, scenes);
    /*
     * STILL DECLINED, and deliberately unchanged. A tag whose scene is gone is
     * simply absent; it is not a conflict on the breakdown, because the scenes
     * are all still fine. What is new is that the skip is no longer invisible —
     * `orphanedOperations()` walks this same log with this same resolution and
     * names what did not land. Collect, do not apply.
     */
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

/**
 * ONE CATEGORY'S TAGGED ELEMENTS ON ONE SCENE — the breakdown export's shape.
 *
 * Every item was highlighted and categorised by a person. `text` is what they
 * highlighted — the evidence, exactly as the screen shows it.
 */
export interface ElementGroup {
  /** A key from `element_categories`. */
  category: string;
  items: {
    text: string;
    /** Confirmed from a propagation offer rather than highlighted fresh. Still a person's yes. */
    propagated: boolean;
    /** The log entry that applied it — the element's identity, never its text or its position. */
    seq: number;
  }[];
}

/**
 * A CATEGORY SOMEBODY TAGGED IN THIS SCRIPT — and only those.
 *
 * Both counts are at least 1 by construction: a category with no tag is not in
 * the list at all, because its column would be blank on every row and a blank
 * column asserts an absence nobody checked.
 */
export interface TaggedCategory {
  key: string;
  /** From the vocabulary. The key itself when a tag names a key the vocabulary no longer has. */
  label: string;
  /** Scenes carrying at least one element of this category. */
  scenes: number;
  /** Elements of this category across the script, one per (scene, text). */
  elements: number;
}

/**
 * THE TAGS, GROUPED FOR PAPER.
 *
 * Pure, so the column rule can be tested without a database: given the tags
 * `tagsByScene` replayed and the vocabulary, return each scene's groups and the
 * categories that earn a column.
 *
 * A tag naming a key the vocabulary does not hold is PRINTED under its key
 * rather than dropped. The route validates every key against the vocabulary
 * when the tag is written, so this needs a row deleted or a direct write to
 * happen; if it does, the element is still a person's tag, and leaving it off
 * the sheet would make the sheet the partial answer that does not say so. It
 * sorts after every known category.
 */
export function groupElements(
  tags: ReadonlyMap<string, readonly SceneTag[]>,
  vocabulary: readonly { key: string; label: string; sort: number }[],
): { byScene: Map<string, ElementGroup[]>; categories: TaggedCategory[] } {
  const known = new Map(vocabulary.map((v) => [v.key, v]));
  const order = (key: string): [number, string] => [known.get(key)?.sort ?? Number.MAX_SAFE_INTEGER, key];
  const compare = (a: string, b: string): number => {
    const [sa, ka] = order(a);
    const [sb, kb] = order(b);
    return sa !== sb ? sa - sb : ka.localeCompare(kb);
  };

  const byScene = new Map<string, ElementGroup[]>();
  const totals = new Map<string, { scenes: number; elements: number }>();
  for (const [sceneId, list] of tags) {
    const groups = new Map<string, ElementGroup>();
    for (const tag of list) {
      const group = groups.get(tag.category) ?? { category: tag.category, items: [] };
      group.items.push({ text: tag.text, propagated: tag.propagated, seq: tag.seq });
      groups.set(tag.category, group);
    }
    if (groups.size === 0) continue;
    const ordered = [...groups.values()].sort((a, b) => compare(a.category, b.category));
    byScene.set(sceneId, ordered);
    for (const group of ordered) {
      const t = totals.get(group.category) ?? { scenes: 0, elements: 0 };
      t.scenes += 1;
      t.elements += group.items.length;
      totals.set(group.category, t);
    }
  }

  const categories = [...totals.keys()].sort(compare).map((key) => {
    const t = totals.get(key) ?? { scenes: 0, elements: 0 };
    /*
     * THE ROW THIS FUNCTION CANNOT PRODUCE. A category enters `totals` only
     * when a scene carried a group of it, and a group exists only with an item
     * in it. A zero here means the grouping and the counting walked different
     * lists — and a zero is exactly the empty column this payload exists to
     * refuse.
     */
    if (t.scenes < 1 || t.elements < 1) {
      throw new Error(`impossible: element category ${key} listed with ${t.scenes} scenes, ${t.elements} elements`);
    }
    return { key, label: known.get(key)?.label ?? key, scenes: t.scenes, elements: t.elements };
  });
  return { byScene, categories };
}
