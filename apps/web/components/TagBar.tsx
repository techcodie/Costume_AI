/**
 * TAGGING A BREAKDOWN ELEMENT — the way a person actually does it.
 *
 * Select text in the scene, pick a category, tag it. That is what every
 * scheduling tool in the industry does, and it is not a fallback for a detector
 * we could not write: no standard convention exists for marking a musical
 * number, and every scheduling tool treats all thirteen categories as manual
 * tags. The software propagates and records; it never decides what an element
 * is. See docs/parser-design.md §7.
 *
 * ── ALL THIRTEEN CATEGORIES ARE ONE MECHANISM ──
 *
 * Music was built first and the other twelve were enabled by 0195 without a
 * second path: every category is a `tag` operation naming the scene, the
 * category key and the highlighted text. A category the vocabulary adds later
 * arrives disabled and renders here VISIBLE AND UNSELECTABLE, the same rule the
 * sidebar follows for unbuilt pages: the shape of the product reads, and
 * nothing pretends to work.
 *
 * ── THE TAGS ARE SHOWN BY CATEGORY, as the teacher's scene page lists them ──
 *
 * His page puts a row of the thirteen categories under the scene with how many
 * each holds, and the elements under their category. Here the same row is also
 * how a highlighted span is given its category, so the count rides on the
 * button and the elements are grouped beneath, each with the text that
 * triggered it — a count with no evidence is worth nothing.
 */
'use client';

import { useEffect, useId, useMemo, useState } from 'react';

import type { ElementCategory, SceneTag } from '../lib/api';

/** One category's tags on this scene, in the vocabulary's order. */
interface TagGroup {
  category: string;
  label: string;
  tags: SceneTag[];
}

/**
 * Group this scene's tags by category, in the vocabulary's `sort` order.
 *
 * A tag naming a key the vocabulary does not list is still shown, under its
 * key, after the rest: it is a person's tag, and hiding it would show a scene
 * as less tagged than the log says it is.
 */
function groupTags(tags: readonly SceneTag[], categories: readonly ElementCategory[]): TagGroup[] {
  const known = new Map(categories.map((c) => [c.key, c]));
  const groups = new Map<string, TagGroup>();
  for (const tag of tags) {
    const group = groups.get(tag.category)
      ?? { category: tag.category, label: known.get(tag.category)?.label ?? tag.category, tags: [] };
    group.tags.push(tag);
    groups.set(tag.category, group);
  }
  const sortOf = (key: string): number => known.get(key)?.sort ?? Number.MAX_SAFE_INTEGER;
  return [...groups.values()].sort(
    (a, b) => sortOf(a.category) - sortOf(b.category) || a.category.localeCompare(b.category),
  );
}

export function TagBar({
  selection, categories, tags, busy, onTag, onUntag, onClearSelection,
}: {
  /** What the user has highlighted in the scene body, or null. */
  selection: string | null;
  categories: ElementCategory[];
  tags: SceneTag[];
  busy: boolean;
  onTag: (category: string, text: string) => void;
  onUntag: (category: string, text: string) => void;
  onClearSelection: () => void;
}): React.ReactElement {
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => { if (selection === null) setChosen(null); }, [selection]);

  const groups = useMemo(() => groupTags(tags, categories), [tags, categories]);
  const countOf = useMemo(
    () => new Map(groups.map((g) => [g.category, g.tags.length])),
    [groups],
  );
  const chosenLabel = chosen === null
    ? null
    : categories.find((c) => c.key === chosen)?.label ?? chosen;

  return (
    <div
      className="tagbar"
      data-testid="tagbar"
      /*
        THE BAR IS NOT SCRIPT TEXT. It sits inside the script column, whose
        mouseup reads the page selection as the span to tag — so a click on a
        category here would otherwise re-read the selection at the moment the
        button took it, and could empty the span between choosing a category
        and confirming it.
      */
      onMouseUp={(event) => event.stopPropagation()}
    >
      <div className="tagbar__head">
        <span className="tagbar__label">BREAKDOWN ELEMENTS</span>
        <span className="tagbar__hint">
          {selection === null
            ? 'Select text in the scene, then pick its category.'
            : <>Tagging <b>“{selection.slice(0, 60)}”</b></>}
        </span>
      </div>

      {/*
        THE TAGS ALREADY ON THIS SCENE, grouped by category, with the text that
        triggered each. A count with no evidence is worth nothing — the same
        rule as the costume support counts — so the span is always shown.
      */}
      {groups.length > 0 ? (
        <div className="tagbar__groups" data-testid="scene-tags">
          {groups.map((group) => (
            <TagGroupRow
              key={group.category}
              group={group}
              busy={busy}
              onUntag={onUntag}
            />
          ))}
        </div>
      ) : null}

      <div className="tagbar__cats">
        {categories.map((c) => {
          const n = countOf.get(c.key) ?? 0;
          return (
            <button
              key={c.key}
              type="button"
              className={`tagbar__cat${chosen === c.key ? ' is-chosen' : ''}`
                + `${n > 0 ? ' is-tagged' : ''}${c.enabled ? '' : ' is-soon'}`}
              data-testid={`category-${c.key}`}
              /* A category not yet built is visible and unselectable. The rest
                 wait for a span: there is nothing to give a category to yet. */
              disabled={!c.enabled || selection === null || busy}
              title={c.enabled ? c.description : `${c.label} is not built yet.`}
              onClick={() => setChosen(c.key)}
            >
              {c.label}
              {/*
                HOW MANY THIS SCENE HOLDS, the teacher's count on the button.
                Shown only above zero: when the tag list could not be read the
                page says so in a banner, and a row of zeros under it would
                contradict the banner with a number.
              */}
              {n > 0 ? (
                <small className="tagbar__count" data-testid={`category-count-${c.key}`}>{n}</small>
              ) : null}
              {c.enabled ? null : <span className="tagbar__soon">SOON</span>}
            </button>
          );
        })}
      </div>

      {chosen !== null && selection !== null ? (
        <div className="tagbar__confirm">
          <button
            type="button"
            className="button button--sm"
            data-testid="tag-confirm"
            disabled={busy}
            onClick={() => { onTag(chosen, selection); setChosen(null); }}
          >
            {busy ? 'Tagging…' : `Tag as ${chosenLabel ?? chosen}`}
          </button>
          <button
            type="button"
            className="button button--ghost button--sm"
            onClick={() => { setChosen(null); onClearSelection(); }}
          >
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * ONE CATEGORY'S ELEMENTS ON THIS SCENE.
 *
 * Each chip is keyed on the log entry that applied it, never on its text — the
 * identity of a tag is the operation, and two categories can hold the same
 * words.
 */
function TagGroupRow({
  group, busy, onUntag,
}: {
  group: TagGroup;
  busy: boolean;
  onUntag: (category: string, text: string) => void;
}): React.ReactElement {
  const labelId = useId();
  return (
    <div className="tagbar__group" data-testid="scene-tag-group" data-category={group.category}>
      <span className="tagbar__group-label" id={labelId}>{group.label}</span>
      <ul className="tagbar__tags">
        {group.tags.map((t) => (
          <TagChip key={t.seq} tag={t} labelId={labelId} busy={busy} onUntag={onUntag} />
        ))}
      </ul>
    </div>
  );
}

function TagChip({
  tag, labelId, busy, onUntag,
}: {
  tag: SceneTag;
  labelId: string;
  busy: boolean;
  onUntag: (category: string, text: string) => void;
}): React.ReactElement {
  const id = useId();
  return (
    <li className="tagbar__tag" data-testid="scene-tag" data-category={tag.category} data-seq={tag.seq}>
      <span className="tagbar__tag-text" id={`${id}-text`}>{tag.text}</span>
      {tag.propagated ? <span className="tagbar__tag-prop">propagated</span> : null}
      <button
        type="button"
        className="tagbar__untag"
        id={`${id}-untag`}
        data-testid="untag"
        /*
          THE ACCESSIBLE NAME IS ASSEMBLED FROM WHAT IS ON SCREEN — this
          button's word, the category's label and the chip's text — rather than
          spelled a second time in a template, so the two cannot disagree.
        */
        aria-labelledby={`${id}-untag ${labelId} ${id}-text`}
        disabled={busy}
        /* Removes ONE (category, text) pair. Two songs in one scene are
           two elements and untagging one must not take the other. */
        onClick={() => onUntag(tag.category, tag.text)}
      >
        untag
      </button>
    </li>
  );
}

/**
 * THE PROPAGATION OFFER. It writes nothing until somebody says yes.
 *
 * The industry tools propagate a tag to repeats of the same text and let a
 * person confirm. Applying it automatically would be a detector wearing a tag's
 * clothes — it would put elements into a count nobody looked at, which is the
 * one thing this mechanism exists to prevent.
 */
export function PropagationOffer({
  offer, busy, onAccept, onDismiss, categoryLabel,
}: {
  offer: { category: string; text: string; sceneIds: string[] } | null;
  busy: boolean;
  onAccept: () => void;
  onDismiss: () => void;
  /** The category's label as the bar shows it; the key is shown when it is absent. */
  categoryLabel?: string;
}): React.ReactElement | null {
  if (offer === null || offer.sceneIds.length === 0) return null;
  return (
    <div
      className="tagbar__offer"
      data-testid="tag-offer"
      // Not script text either — see the bar above.
      onMouseUp={(event) => event.stopPropagation()}
    >
      <span>
        “{offer.text.slice(0, 50)}” also appears in <b>{offer.sceneIds.length}</b> other
        scene{offer.sceneIds.length === 1 ? '' : 's'}. Tag {offer.sceneIds.length === 1 ? 'it' : 'them'} as{' '}
        {categoryLabel ?? offer.category} too?
      </span>
      <button
        type="button" className="button button--sm" data-testid="tag-propagate"
        disabled={busy} onClick={onAccept}
      >
        {busy ? 'Tagging…' : `Tag ${offer.sceneIds.length} more`}
      </button>
      <button
        type="button" className="button button--ghost button--sm"
        data-testid="tag-offer-dismiss" onClick={onDismiss}
      >
        No
      </button>
    </div>
  );
}
