/**
 * TAGGING A BREAKDOWN ELEMENT — the way a person actually does it.
 *
 * Select text in the scene, pick a category, tag it. That is what every
 * scheduling tool in the industry does, and it is not a fallback for a detector
 * we could not write: no standard convention exists for marking a musical
 * number, so there is nothing to detect. The software propagates and records;
 * it never decides what an element is. See docs/parser-design.md §7.
 *
 * ── THE TWELVE DISABLED CATEGORIES ARE NOT DECORATION ──
 *
 * They are visible and unselectable, the same rule the sidebar follows for
 * unbuilt pages: the shape of the product reads, and nothing pretends to work.
 * A user seeing `Props` greyed out learns where this is going; a user seeing
 * only `Music` learns nothing and assumes the rest is missing.
 */
'use client';

import { useEffect, useState } from 'react';

import type { ElementCategory, SceneTag } from '../lib/api';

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

  return (
    <div className="tagbar" data-testid="tagbar">
      <div className="tagbar__head">
        <span className="tagbar__label">BREAKDOWN ELEMENTS</span>
        <span className="tagbar__hint">
          {selection === null
            ? 'Select text in the scene to tag it.'
            : <>Tagging <b>“{selection.slice(0, 60)}”</b></>}
        </span>
      </div>

      {/*
        THE TAGS ALREADY ON THIS SCENE, with the text that triggered each.
        A count with no evidence is worth nothing — the same rule as the costume
        support counts — so the span is always shown beside the category.
      */}
      {tags.length > 0 ? (
        <ul className="tagbar__tags" data-testid="scene-tags">
          {tags.map((t) => (
            <li key={`${t.category}::${t.text}`} data-category={t.category}>
              <span className="tagbar__tag-cat">{t.category}</span>
              <span className="tagbar__tag-text">{t.text}</span>
              {t.propagated ? <span className="tagbar__tag-prop">propagated</span> : null}
              <button
                type="button"
                className="scene-card__action"
                data-testid="untag"
                disabled={busy}
                /* Removes ONE (category, text) pair. Two songs in one scene are
                   two elements and untagging one must not take the other. */
                onClick={() => onUntag(t.category, t.text)}
              >
                untag
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="tagbar__cats">
        {categories.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`tagbar__cat${chosen === c.key ? ' is-chosen' : ''}`}
            data-testid={`category-${c.key}`}
            /* Unbuilt categories are visible and unselectable. Nothing pretends
               to work, and the shape of the product reads. */
            disabled={!c.enabled || selection === null || busy}
            title={c.enabled ? c.description : `${c.label} is not built yet.`}
            onClick={() => setChosen(c.key)}
          >
            {c.label}
            {c.enabled ? null : <span className="tagbar__soon">SOON</span>}
          </button>
        ))}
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
            {busy ? 'Tagging…' : `Tag as ${chosen}`}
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
 * THE PROPAGATION OFFER. It writes nothing until somebody says yes.
 *
 * The industry tools propagate a tag to repeats of the same text and let a
 * person confirm. Applying it automatically would be a detector wearing a tag's
 * clothes — it would put elements into a count nobody looked at, which is the
 * one thing this mechanism exists to prevent.
 */
export function PropagationOffer({
  offer, busy, onAccept, onDismiss,
}: {
  offer: { category: string; text: string; sceneIds: string[] } | null;
  busy: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}): React.ReactElement | null {
  if (offer === null || offer.sceneIds.length === 0) return null;
  return (
    <div className="tagbar__offer" data-testid="tag-offer">
      <span>
        “{offer.text.slice(0, 50)}” also appears in <b>{offer.sceneIds.length}</b> other
        scene{offer.sceneIds.length === 1 ? '' : 's'}. Tag {offer.sceneIds.length === 1 ? 'it' : 'them'} as{' '}
        {offer.category} too?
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
