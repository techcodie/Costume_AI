/**
 * Garment measurement specifications — the list, and the create flow.
 *
 * A DIFFERENT screen from the cast-wide measurements table this sits beside:
 * that page is one row per character's body. This page is one card per
 * GARMENT — a size chart with a POM table behind it, opened on its own page
 * for the actual grading work.
 */
'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { Character, MeasurementCategory, MeasurementSpecificationSummary } from '../lib/api';
import { hrefFor } from '../lib/entities';

function parseSizeLabels(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed === '' || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function MeasurementSpecList({
  categories, characters, initial, linkedCharacterId = null,
}: {
  categories: MeasurementCategory[];
  characters: Character[];
  initial: MeasurementSpecificationSummary[];
  /** A character a link named (`?character=`): the form opens bound to
   * them. One not in this cast is refused and said, and the form is the
   * plain one. */
  linkedCharacterId?: string | null;
}): React.ReactElement {
  const router = useRouter();
  const [specs, setSpecs] = useState(initial);
  const linkedKnown = linkedCharacterId !== null && characters.some((c) => c.id === linkedCharacterId);
  const linkRefused = linkedCharacterId !== null && !linkedKnown;
  const [showForm, setShowForm] = useState(linkedCharacterId !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [characterId, setCharacterId] = useState(linkedKnown && linkedCharacterId !== null ? linkedCharacterId : '');
  const [sizeText, setSizeText] = useState('XS, S, M, L, XL');
  const [baseSizeLabel, setBaseSizeLabel] = useState('M');

  /* A specification made FOR a linked character is that character's own
     measurements — one column, as the editor makes it when a character is
     chosen there — not a chart of sizes with a name on it. Only for the
     character the link named; a character chosen by hand keeps the form as
     it always was. */
  const forLinkedCharacter = linkedKnown && characterId !== '' && characterId === linkedCharacterId;
  const sizeLabels = useMemo(
    () => (forLinkedCharacter ? [baseSizeLabel] : parseSizeLabels(sizeText)),
    [forLinkedCharacter, baseSizeLabel, sizeText],
  );

  const create = useCallback(async () => {
    if (name.trim() === '' || sizeLabels.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      let resolvedCategoryId = categoryId === '' ? null : categoryId;
      if (newCategory.trim() !== '') {
        const created = await fetch('/api/measurement-categories', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: newCategory.trim() }),
        });
        const body = await created.json().catch(() => ({}));
        if (!created.ok) {
          setError(typeof body.error === 'string' ? body.error : 'Could not create the category.');
          return;
        }
        resolvedCategoryId = body.id;
      }

      const response = await fetch('/api/measurement-specs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          categoryId: resolvedCategoryId,
          characterId: characterId === '' ? null : characterId,
          sizeLabels,
          baseSizeLabel: sizeLabels.includes(baseSizeLabel) ? baseSizeLabel : sizeLabels[0],
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof body.error === 'string' ? body.error : 'Could not create the specification.');
        return;
      }
      router.push(hrefFor('specification', body.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [name, categoryId, newCategory, characterId, sizeLabels, baseSizeLabel, router]);

  return (
    <section className="spec-list" data-testid="spec-list">
      <div className="sheet-bar">
        <span className="sheet-bar__label">GARMENT SPECIFICATIONS</span>
        <span className="sheet-bar__count" data-testid="spec-count">
          {specs.length} {specs.length === 1 ? 'specification' : 'specifications'}
        </span>
        <span className="sheet-bar__rule" />
        <button
          type="button"
          className="button button--primary"
          data-testid="new-spec"
          onClick={() => setShowForm((v) => !v)}
        >
          + New specification
        </button>
      </div>

      {showForm ? (
        <div className="spec-form" data-testid="new-spec-form">
          {linkRefused ? (
            <p className="field__problem" data-testid="spec-link-note">
              The link named a character who is not in this production. Choose one below, or none.
            </p>
          ) : null}
          {forLinkedCharacter ? (
            <p className="editor__empty" data-testid="spec-link-for">
              For {characters.find((c) => c.id === characterId)?.canonicalName ?? 'this character'} —
              one size column, their own measurements. Choose “General size chart” below for a chart of sizes instead.
            </p>
          ) : null}
          {/* A TESTID, so the create-failure path is assertable. It rendered
              correctly and nothing could see it, which is the state every
              other failure panel on this page's neighbours was in before
              unreadable-is-not-empty.spec.ts existed. */}
          {error !== null
            ? <div className="editor__error" data-testid="spec-create-error">{error}</div>
            : null}
          <div className="spec-form__grid">
            <label className="field field--wide" htmlFor="spec-name">
              <span className="field__label">Name</span>
              <span className="field__wrap">
                <input
                  id="spec-name"
                  className="field__input"
                  data-testid="spec-name-input"
                  value={name}
                  placeholder="Bomber Jacket — Lead"
                  onChange={(e) => setName(e.target.value)}
                />
              </span>
            </label>

            <label className="field field--wide" htmlFor="spec-category">
              <span className="field__label">Category</span>
              <span className="field__wrap">
                <select
                  id="spec-category"
                  className="field__input"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </span>
            </label>
            <label className="field field--wide" htmlFor="spec-new-category">
              <span className="field__label">or a new category</span>
              <span className="field__wrap">
                <input
                  id="spec-new-category"
                  className="field__input"
                  data-testid="spec-new-category"
                  value={newCategory}
                  placeholder="Jackets &amp; Coats, Period Drama…"
                  onChange={(e) => setNewCategory(e.target.value)}
                />
              </span>
            </label>

            <label className="field field--wide" htmlFor="spec-character">
              <span className="field__label">Character (optional)</span>
              <span className="field__wrap">
                <select
                  id="spec-character"
                  className="field__input"
                  data-testid="spec-character"
                  value={characterId}
                  onChange={(e) => setCharacterId(e.target.value)}
                >
                  <option value="">General size chart — no character</option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>{c.canonicalName}</option>
                  ))}
                </select>
              </span>
            </label>

            {/* One column for the linked character: no size range to type,
                so none is offered as though typing into it did something. */}
            {forLinkedCharacter ? null : (
              <label className="field field--wide" htmlFor="spec-sizes">
                <span className="field__label">Size range</span>
                <span className="field__wrap">
                  <input
                    id="spec-sizes"
                    className="field__input"
                    data-testid="spec-sizes-input"
                    value={sizeText}
                    placeholder="XS, S, M, L, XL"
                    onChange={(e) => setSizeText(e.target.value)}
                  />
                </span>
              </label>
            )}

            <label className="field field--wide" htmlFor="spec-base">
              <span className="field__label">Base size</span>
              <span className="field__wrap">
                <select
                  id="spec-base"
                  className="field__input"
                  data-testid="spec-base-select"
                  value={sizeLabels.includes(baseSizeLabel) ? baseSizeLabel : (sizeLabels[0] ?? '')}
                  onChange={(e) => setBaseSizeLabel(e.target.value)}
                >
                  {sizeLabels.map((label) => (
                    <option key={label} value={label}>{label}</option>
                  ))}
                </select>
              </span>
            </label>
          </div>

          <div className="spec-form__actions">
            <button
              type="button"
              className="button button--primary"
              data-testid="create-spec"
              disabled={busy || name.trim() === '' || sizeLabels.length === 0}
              onClick={() => void create()}
            >
              {busy ? 'Creating…' : 'Create specification'}
            </button>
            <button type="button" className="button button--ghost" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {specs.length === 0 && !showForm ? (
        <section className="panel panel--empty" data-testid="empty-specs">
          <div className="panel__eyebrow">NO SPECIFICATIONS YET</div>
          <h2 className="panel__headline">Build your first size chart</h2>
          <p className="panel__detail">
            A specification is a garment&apos;s measurement chart — points of measure, graded across a
            size range, from one base size.
          </p>
        </section>
      ) : (
        <div className="roster" data-testid="spec-cards">
          {specs.map((spec) => (
            <Link
              key={spec.id}
              href={hrefFor('specification', spec.id)}
              className="roster-card"
              data-testid="spec-card"
            >
              <h3 className="roster-card__name">
                {spec.name}
                {spec.status === 'final' ? <span className="roster-card__status-badge">FINAL</span> : null}
              </h3>
              <dl className="roster-card__facts">
                <div className="roster-card__fact">
                  <dt>POMs</dt>
                  <dd>{spec.pomCount}</dd>
                </div>
                <div className="roster-card__fact">
                  <dt>Sizes</dt>
                  <dd>{spec.sizeLabels.length}</dd>
                </div>
                <div className="roster-card__fact">
                  <dt>Base</dt>
                  <dd>{spec.baseSizeLabel}</dd>
                </div>
              </dl>
              <div className="roster-card__aliases">
                {spec.sizeLabels.map((label) => (
                  <span
                    key={label}
                    className={`roster-card__alias${label === spec.baseSizeLabel ? ' is-recorded' : ''}`}
                  >
                    {label}
                  </span>
                ))}
              </div>
              {spec.categoryName !== null || spec.characterName !== null ? (
                <div className="roster-card__measure is-recorded">
                  {[spec.categoryName, spec.characterName].filter(Boolean).join(' · ')}
                </div>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
