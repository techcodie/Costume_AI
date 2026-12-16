/**
 * Movie Merchandise landing — collections for this project. Create, list,
 * open. Everything after (products, customisation) lives one level down.
 *
 * ── CARRYING A MOODBOARD REFERENCE FORWARD ──
 *
 * `printImageId`/`printLabel` arrive here from a Moodboard reference's "Use as
 * print on Movie Merch" link (MoodboardsWorkspace.tsx's DetailPanel). This
 * page does not consume them — it has nothing to apply them TO yet — so they
 * are threaded through every "Open" link to a collection, the same way
 * Sidebar.tsx threads `?script=` through the pages that read it. The
 * customiser three levels down is where they finally land.
 */
'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import type { MerchandiseCollectionListResponse } from '../lib/api';
import { hrefFor } from '../lib/entities';
import { W } from './site/Words';

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

function withPrintContext(href: string, printImageId: string | null, printLabel: string | null): string {
  if (printImageId === null) return href;
  const params = new URLSearchParams({ printImage: printImageId });
  if (printLabel !== null) params.set('printLabel', printLabel);
  return `${href}?${params.toString()}`;
}

export function MerchandiseWorkspace({ initial, printImageId, printLabel }: {
  initial: MerchandiseCollectionListResponse | null;
  printImageId: string | null;
  printLabel: string | null;
}): React.ReactElement {
  const [collections, setCollections] = useState(initial?.collections ?? []);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch('/api/merchandise/collections');
    if (!response.ok) return;
    const body = await response.json() as MerchandiseCollectionListResponse;
    setCollections(body.collections);
  }, []);

  const createCollection = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const name = newName.trim();
    if (name === '') { setCreateError('Name the collection before creating it.'); return; }
    setCreating(true);
    try {
      const response = await fetch('/api/merchandise/collections', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name, description: newDescription.trim() === '' ? undefined : newDescription.trim(),
        }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setCreateError(typeof body['error'] === 'string' ? body['error'] : 'Could not create the collection.');
        return;
      }
      setNewName('');
      setNewDescription('');
      await refresh();
    } finally {
      setCreating(false);
    }
  }, [newName, newDescription, refresh]);

  return (
    <div className="merchandise" data-testid="merchandise-page">
      {printImageId !== null ? (
        <section className="panel panel--notice" data-testid="merchandise-print-context">
          <p>
            Carrying a reference{printLabel !== null ? <> from <b>{printLabel}</b></> : null} forward
            — open a collection, then a product, to apply it as a print.
          </p>
        </section>
      ) : null}

      {/* `id`: the studio front page's "Start" points here when there is no collection yet. */}
      <form className="merchandise__create" id="merchandise-new-collection" data-testid="merchandise-create" onSubmit={createCollection}>
        <div className="sheet-bar">
          <span className="sheet-bar__label"><W s="merchandise.collections">NEW COLLECTION</W></span>
          <span className="sheet-bar__rule" />
        </div>
        <div className="merchandise__create-row">
          <label className="field field--wide">
            <span className="field__label">Name</span>
            <input
              className="field__input"
              data-testid="merchandise-new-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Launch Collection"
              maxLength={120}
            />
          </label>
          <label className="field field--wide">
            <span className="field__label">Description (optional)</span>
            <input
              className="field__input"
              data-testid="merchandise-new-description"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Opening-weekend merch"
              maxLength={2000}
            />
          </label>
          <button
            type="submit"
            className="button"
            data-testid="merchandise-create-submit"
            disabled={creating}
          >
            {creating ? 'Creating…' : <W s="merchandise.collections">Create collection</W>}
          </button>
        </div>
        {createError !== null ? (
          <p className="field__problem" data-testid="merchandise-create-error">{createError}</p>
        ) : null}
      </form>

      <p className="merchandise__designs-link">
        <Link href="/merchandise/designs" data-testid="merchandise-designs-link">
          <W s="merchandise.collections">Browse every saved design in this project</W> →
        </Link>
      </p>

      {collections.length === 0 ? (
        <section className="panel panel--empty" data-testid="merchandise-empty">
          <div className="panel__eyebrow">NO COLLECTIONS YET</div>
          <h2 className="panel__headline">Create a collection to start building merchandise</h2>
          <p className="panel__detail">
            A collection groups products for this movie — T-shirts, hoodies, a pack of 3 — each one
            customisable with colour, print and embroidery. Name one above to begin.
          </p>
        </section>
      ) : (
        <>
          <div className="sheet-bar">
            <span className="sheet-bar__label"><W s="merchandise.collections">COLLECTIONS</W></span>
            <span className="sheet-bar__count" data-testid="merchandise-count">
              {collections.length} collection{collections.length === 1 ? '' : 's'}
            </span>
            <span className="sheet-bar__rule" />
          </div>

          <div className="merchandise__grid" data-testid="merchandise-grid">
            {collections.map((collection) => (
              <Link
                key={collection.id}
                href={withPrintContext(hrefFor('merch-collection', collection.id), printImageId, printLabel)}
                className="merchandise__card"
                data-testid="merchandise-collection-card"
              >
                <h3 className="merchandise__card-title">{collection.name}</h3>
                {collection.description !== null ? (
                  <p className="merchandise__card-description">{collection.description}</p>
                ) : null}
                <span className="merchandise__card-count" data-testid="merchandise-collection-product-count">
                  {collection.productCount} product{collection.productCount === 1 ? '' : 's'}
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
