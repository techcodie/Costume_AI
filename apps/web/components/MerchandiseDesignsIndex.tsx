/**
 * Project-wide Saved Merchandise Designs index (Phase 9 — P3 from the
 * workflow audit). Rows are composed server-side in
 * `app/merchandise/designs/page.tsx` from three existing, already-scoped
 * endpoints — see that file's own header for why there is no new API.
 *
 * Each card links straight into the design's own product customiser with
 * `?design=<id>`, which `MerchandiseCustomizer` reads once on mount to
 * auto-load that exact saved design (see its own comment) — a REAL,
 * reloadable URL, not a client-only selection that evaporates on refresh.
 */
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import type { MerchandiseCollection, MerchandiseDesign, MerchandiseProduct } from '../lib/api';
import { PRODUCT_TYPE_ICON, PRODUCT_TYPE_LABEL, type MerchProductType } from '../lib/merch-garments';
import { GarmentThumbnail } from './GarmentThumbnail';

export interface MerchandiseDesignRow {
  design: MerchandiseDesign;
  product: MerchandiseProduct;
  collection: MerchandiseCollection;
}

function printStatus(design: MerchandiseDesign, view: 'front' | 'back'): string {
  const orphaned = view === 'front' ? design.printSourceOrphaned : design.backPrintSourceOrphaned;
  if (orphaned) return 'print source no longer available';
  const source = view === 'front' ? design.printSource : design.backPrintSource;
  const hasImageId = view === 'front'
    ? design.printSourceMoodboardImageId !== null
    : design.backPrintSourceMoodboardImageId !== null;
  if (source !== null) return source.available ? 'concept print' : 'concept print (unavailable)';
  if (hasImageId) return 'moodboard print';
  return 'no print';
}

function embroideryStatus(design: MerchandiseDesign, view: 'front' | 'back'): string | null {
  const emb = design.embroidery[view];
  if (emb === null) return null;
  return emb.available ? 'embroidery' : 'embroidery (unavailable)';
}

export function MerchandiseDesignsIndex({ rows }: { rows: MerchandiseDesignRow[] }): React.ReactElement {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === '') return rows;
    return rows.filter(({ design, product, collection }) => (
      design.name.toLowerCase().includes(q)
      || product.name.toLowerCase().includes(q)
      || collection.name.toLowerCase().includes(q)
    ));
  }, [rows, query]);

  if (rows.length === 0) {
    return (
      <section className="panel panel--empty" data-testid="merchandise-designs-empty">
        <div className="panel__eyebrow">NO SAVED DESIGNS YET</div>
        <h2 className="panel__headline">Open a product and save your first design</h2>
        <p className="panel__detail">
          A design is a saved customisation of one product — colour, print, embroidery. Open a
          collection, open a product, and use &ldquo;Save design&rdquo; once you have something
          worth keeping.
        </p>
        <p className="panel__detail">
          <Link href="/merchandise" className="button" data-testid="merchandise-designs-empty-cta">
            Go to Movie Merchandise
          </Link>
        </p>
      </section>
    );
  }

  return (
    <div className="merch-designs" data-testid="merchandise-designs-index">
      <label className="field" data-testid="merchandise-designs-search-field">
        <span className="field__label">Search by design, product or collection name</span>
        <input
          className="field__input"
          data-testid="merchandise-designs-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. Launch Collection, Hoodie, Opening weekend"
        />
      </label>

      <div className="sheet-bar">
        <span className="sheet-bar__label">SAVED DESIGNS</span>
        <span className="sheet-bar__count" data-testid="merchandise-designs-count">
          {filtered.length} of {rows.length}
        </span>
        <span className="sheet-bar__rule" />
      </div>

      {filtered.length === 0 ? (
        <section className="panel panel--empty" data-testid="merchandise-designs-filtered-empty">
          <div className="panel__eyebrow">NO MATCHES</div>
          <h2 className="panel__headline">Nothing matches &ldquo;{query}&rdquo;</h2>
          <p className="panel__detail">Clear the search above to see the rest.</p>
        </section>
      ) : (
        <div className="merch-designs__grid" data-testid="merchandise-designs-grid">
          {filtered.map(({ design, product, collection }) => {
            const icon = PRODUCT_TYPE_ICON[product.productType as MerchProductType] ?? '👕';
            const front = embroideryStatus(design, 'front');
            const back = embroideryStatus(design, 'back');
            return (
              <Link
                key={design.id}
                href={`/merchandise/${collection.id}/products/${product.id}?design=${design.id}`}
                className="merch-designs__card"
                data-testid="merchandise-design-card"
              >
                <GarmentThumbnail
                  productType={product.productType as MerchProductType}
                  hex={design.garmentColorHex}
                  view={design.view}
                  regionColors={design.regionColors}
                  className="merch-designs__card-thumb"
                  testId="merchandise-design-card-thumb"
                />
                <div className="merch-designs__card-head">
                  <h3 className="merch-designs__card-title">{design.name}</h3>
                </div>
                <p className="merch-designs__card-path" data-testid="merchandise-design-card-path">
                  {collection.name} · {icon} {PRODUCT_TYPE_LABEL[product.productType as MerchProductType] ?? product.productType}
                  {' '}&middot; {product.name}
                </p>
                <div className="merch-designs__card-tags" data-testid="merchandise-design-card-status">
                  <span className="merch-designs__tag">front: {printStatus(design, 'front')}</span>
                  <span className="merch-designs__tag">back: {printStatus(design, 'back')}</span>
                  {front !== null ? <span className="merch-designs__tag">front {front}</span> : null}
                  {back !== null ? <span className="merch-designs__tag">back {back}</span> : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
