/**
 * A collection's themed bundles (Phase 11) — see migration 0084's own
 * header for the full reasoning. Rendered below the product grid on the
 * collection's own catalogue page: a bundle always belongs to exactly
 * one collection, so it lives on that collection's page, not a separate
 * top-level destination.
 */
'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import type { MerchandiseBundleListResponse } from '../lib/api';
import { hrefFor } from '../lib/entities';

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

export function MerchandiseBundles({ collectionId, initialBundles, unreachable }: {
  collectionId: string;
  initialBundles: MerchandiseBundleListResponse['bundles'];
  unreachable: boolean;
}): React.ReactElement {
  const [bundles, setBundles] = useState(initialBundles);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/merchandise/collections/${collectionId}/bundles`);
    if (!response.ok) return;
    const body = await response.json() as MerchandiseBundleListResponse;
    setBundles(body.bundles);
  }, [collectionId]);

  const createBundle = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const name = newName.trim();
    if (name === '') { setCreateError('Name the bundle before creating it.'); return; }
    setCreating(true);
    try {
      const response = await fetch(`/api/merchandise/collections/${collectionId}/bundles`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name, description: newDescription.trim() === '' ? undefined : newDescription.trim(),
        }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setCreateError(typeof body['error'] === 'string' ? body['error'] : 'Could not create the bundle.');
        return;
      }
      setNewName('');
      setNewDescription('');
      await refresh();
    } finally {
      setCreating(false);
    }
  }, [collectionId, newName, newDescription, refresh]);

  return (
    <div className="merch-bundles" data-testid="merchandise-bundles-section">
      <div className="sheet-bar">
        <span className="sheet-bar__label">THEMED BUNDLES</span>
        {!unreachable ? (
          <span className="sheet-bar__count" data-testid="merchandise-bundles-count">
            {bundles.length} bundle{bundles.length === 1 ? '' : 's'}
          </span>
        ) : null}
        <span className="sheet-bar__rule" />
      </div>

      {unreachable ? (
        <section className="panel panel--error" data-testid="merchandise-bundles-unreachable">
          <div className="panel__eyebrow">COULD NOT LOAD BUNDLES</div>
          <p className="panel__detail">
            The product catalogue above loaded; the bundle list did not. Reload to try again —
            nothing here is cached or invented.
          </p>
        </section>
      ) : (
        <>
          <form className="merchandise__create" data-testid="merchandise-bundle-create" onSubmit={createBundle}>
            <div className="merchandise__create-row">
              <label className="field field--wide">
                <span className="field__label">Bundle name</span>
                <input
                  className="field__input"
                  data-testid="merchandise-bundle-new-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Launch Weekend Pack"
                  maxLength={120}
                />
              </label>
              <label className="field field--wide">
                <span className="field__label">Description (optional)</span>
                <input
                  className="field__input"
                  data-testid="merchandise-bundle-new-description"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Tee, hoodie and tote for the premiere"
                  maxLength={2000}
                />
              </label>
              <button type="submit" className="button" data-testid="merchandise-bundle-create-submit" disabled={creating}>
                {creating ? 'Creating…' : 'New bundle'}
              </button>
            </div>
            {createError !== null ? (
              <p className="field__problem" data-testid="merchandise-bundle-create-error">{createError}</p>
            ) : null}
          </form>

          {bundles.length === 0 ? (
            <section className="panel panel--empty" data-testid="merchandise-bundles-empty">
              <div className="panel__eyebrow">NO BUNDLES YET</div>
              <h2 className="panel__headline">Group several products into one named pack</h2>
              <p className="panel__detail">
                A bundle is several DIFFERENT products — a tee, a hoodie, a tote — grouped and named
                as one package. It never duplicates the products themselves; name one above to
                start adding members.
              </p>
            </section>
          ) : (
            <div className="merch-bundles__grid" data-testid="merchandise-bundles-grid">
              {bundles.map((bundle) => (
                <Link
                  key={bundle.id}
                  href={hrefFor('merch-bundle', bundle.id, { parent: collectionId })}
                  className="merch-bundles__card"
                  data-testid="merchandise-bundle-card"
                >
                  <h3 className="merch-bundles__card-title">{bundle.name}</h3>
                  {bundle.description !== null ? (
                    <p className="merch-bundles__card-description">{bundle.description}</p>
                  ) : null}
                  <span className="merch-bundles__card-count" data-testid="merchandise-bundle-card-count">
                    {bundle.itemCount} item{bundle.itemCount === 1 ? '' : 's'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
