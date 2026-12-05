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

import { PickButton } from './merch/PickButton';
import { useMemo, useState } from 'react';
import Link from 'next/link';

import type { MerchandiseCollection, MerchandiseDesign, MerchandiseProduct } from '../lib/api';
import { PRODUCT_TYPE_ICON, PRODUCT_TYPE_LABEL, type MerchProductType } from '../lib/merch-garments';
import { MerchandiseDesignThumbnail } from './MerchandiseDesignThumbnail';
import { hrefFor } from '../lib/entities';

export interface MerchandiseDesignRow {
  design: MerchandiseDesign;
  product: MerchandiseProduct;
  collection: MerchandiseCollection;
}

/** The design's print source for whichever view it was last saved showing
 * — resolved to an actual loadable URL, or `null` when there is nothing to
 * draw (no print, an orphaned source, or an unavailable concept). A
 * moodboard-kind source has no URL of its own on the design record (see
 * `MerchResolvedConceptPrintSource`'s own comment: that field only
 * resolves for the concept kind) — resolved here against the project's
 * own reference images, the same list `MerchandiseCustomizer` resolves
 * against for its live preview. */
function resolvePrintUrl(
  design: MerchandiseDesign, referenceImagesById: Map<string, string>,
): string | null {
  const orphaned = design.view === 'front' ? design.printSourceOrphaned : design.backPrintSourceOrphaned;
  if (orphaned) return null;
  const source = design.view === 'front' ? design.printSource : design.backPrintSource;
  if (source !== null) return source.available ? source.url : null;
  const imageId = design.view === 'front' ? design.printSourceMoodboardImageId : design.backPrintSourceMoodboardImageId;
  if (imageId !== null) return referenceImagesById.get(imageId) ?? null;
  return null;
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

export function MerchandiseDesignsIndex({
  rows, referenceImages = [], picked, emptyState,
}: {
  rows: MerchandiseDesignRow[];
  /** This person's picks (the teacher's 4 December "My selected movie merchandise"): each card then carries
   * a Select button beside it. Undefined where the picks were not read, so no card claims a state it does not know. */
  picked?: readonly string[];
  /** What to say instead of the library's own empty state (the Selected page's). */
  emptyState?: React.ReactNode;
  /** The project's own resolvable moodboard reference images (id + url) —
   * used only to resolve a moodboard-kind print source's URL for a card's
   * thumbnail. Optional and defaulted to empty so existing callers and
   * tests that do not care about print thumbnails need no change; a
   * missing list just means every moodboard-kind print falls back to the
   * flat thumbnail, same as before this phase. */
  referenceImages?: { id: string; url: string }[];
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const referenceImagesById = useMemo(
    () => new Map(referenceImages.map((i) => [i.id, i.url])),
    [referenceImages],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === '') return rows;
    return rows.filter(({ design, product, collection }) => (
      design.name.toLowerCase().includes(q)
      || product.name.toLowerCase().includes(q)
      || collection.name.toLowerCase().includes(q)
    ));
  }, [rows, query]);

  const pickedSet = useMemo(() => (picked === undefined ? null : new Set(picked)), [picked]);
  if (rows.length === 0 && emptyState !== undefined) return <>{emptyState}</>;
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
            const card = (
              <Link
                key={design.id}
                href={hrefFor('merch-product', product.id, { parent: collection.id, query: { design: design.id } })}
                className="merch-designs__card"
                data-testid="merchandise-design-card"
              >
                <MerchandiseDesignThumbnail
                  productType={product.productType as MerchProductType}
                  hex={design.garmentColorHex}
                  view={design.view}
                  regionColors={design.regionColors}
                  printUrl={resolvePrintUrl(design, referenceImagesById)}
                  printPlacement={design.print[design.view]}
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
            // A card is a link, and a link may not hold a button: the Select button sits beside it, over its corner.
            return pickedSet === null ? card : (
              <div key={design.id} className="merch-designs__cell" data-design={design.id}>
                {card}
                <PickButton designId={design.id} name={design.name} initial={pickedSet.has(design.id)} refresh={emptyState !== undefined} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
