/**
 * One collection's products — the visually strong merchandise catalogue the
 * brief asks for. Five product types, closed (apps/web/lib/merch-garments.ts
 * mirrors the same five the database constrains to), and a pack size that
 * reads as "Pack of 3" rather than as a second kind of row.
 */
'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import type { MerchandiseCollection, MerchandiseProduct } from '../lib/api';
import { MERCH_PRODUCT_TYPES, PRODUCT_TYPE_ICON, PRODUCT_TYPE_LABEL, type MerchProductType } from '../lib/merch-garments';
import { COLOR_SWATCHES } from '../lib/costume-options';
import { COLOR } from '../lib/tokens';
import { GarmentThumbnail } from './GarmentThumbnail';
import { hrefFor } from '../lib/entities';

/** No design has been saved on a product yet — a product is just a type and
 * a name until someone customises it — so the card shows the real garment
 * SHAPE in a neutral, named palette colour ("Stone") rather than a colour
 * nobody chose. A shape is still real information an emoji icon was not. */
const UNCUSTOMIZED_HEX = COLOR_SWATCHES.find((s) => s.name === 'Stone')?.hex ?? COLOR.inkTertiary;

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

function withPrintContext(href: string, printImageId: string | null, printLabel: string | null): string {
  if (printImageId === null) return href;
  const params = new URLSearchParams({ printImage: printImageId });
  if (printLabel !== null) params.set('printLabel', printLabel);
  return `${href}?${params.toString()}`;
}

export function MerchandiseCatalogue({ collection, initialProducts, printImageId, printLabel }: {
  collection: MerchandiseCollection;
  initialProducts: MerchandiseProduct[];
  printImageId: string | null;
  printLabel: string | null;
}): React.ReactElement {
  const [products, setProducts] = useState(initialProducts);
  const [newType, setNewType] = useState<MerchProductType>('tshirt');
  const [newName, setNewName] = useState('');
  const [newPackSize, setNewPackSize] = useState('1');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/merchandise/collections/${collection.id}/products`);
    if (!response.ok) return;
    const body = await response.json() as { products: MerchandiseProduct[] };
    setProducts(body.products);
  }, [collection.id]);

  const createProduct = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const name = newName.trim();
    if (name === '') { setCreateError('Name the product before creating it.'); return; }
    const packSize = Number.parseInt(newPackSize, 10);
    if (!Number.isInteger(packSize) || packSize < 1 || packSize > 24) {
      setCreateError('Pack size must be a whole number from 1 to 24.');
      return;
    }
    setCreating(true);
    try {
      const response = await fetch(`/api/merchandise/collections/${collection.id}/products`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productType: newType, name, packSize }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setCreateError(typeof body['error'] === 'string' ? body['error'] : 'Could not create the product.');
        return;
      }
      setNewName('');
      setNewPackSize('1');
      await refresh();
    } finally {
      setCreating(false);
    }
  }, [collection.id, newType, newName, newPackSize, refresh]);

  return (
    <div className="merchandise-catalogue" data-testid="merchandise-catalogue">
      {collection.description !== null ? (
        <p className="merchandise-catalogue__description">{collection.description}</p>
      ) : null}

      <form className="merchandise__create" data-testid="merchandise-product-create" onSubmit={createProduct}>
        <div className="sheet-bar">
          <span className="sheet-bar__label">NEW PRODUCT</span>
          <span className="sheet-bar__rule" />
        </div>
        <div className="merchandise__create-row">
          <label className="field">
            <span className="field__label">Type</span>
            <select
              className="field__input"
              data-testid="merchandise-new-product-type"
              value={newType}
              onChange={(e) => setNewType(e.target.value as MerchProductType)}
            >
              {MERCH_PRODUCT_TYPES.map((t) => (
                <option key={t} value={t}>{PRODUCT_TYPE_ICON[t]} {PRODUCT_TYPE_LABEL[t]}</option>
              ))}
            </select>
          </label>
          <label className="field field--wide">
            <span className="field__label">Name</span>
            <input
              className="field__input"
              data-testid="merchandise-new-product-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Classic Tee"
              maxLength={120}
            />
          </label>
          <label className="field">
            <span className="field__label">Pack size</span>
            <input
              className="field__input"
              type="number"
              min={1}
              max={24}
              data-testid="merchandise-new-product-pack-size"
              value={newPackSize}
              onChange={(e) => setNewPackSize(e.target.value)}
            />
          </label>
          <button type="submit" className="button" data-testid="merchandise-product-create-submit" disabled={creating}>
            {creating ? 'Creating…' : 'Add product'}
          </button>
        </div>
        {createError !== null ? (
          <p className="field__problem" data-testid="merchandise-product-create-error">{createError}</p>
        ) : null}
      </form>

      {products.length === 0 ? (
        <section className="panel panel--empty" data-testid="merchandise-products-empty">
          <div className="panel__eyebrow">NO PRODUCTS YET</div>
          <h2 className="panel__headline">Add a product to start customising</h2>
          <p className="panel__detail">
            T-Shirt, Hoodie, Sweatshirt, Pyjama or Bag — add one above, then open it to set colour,
            print and embroidery.
          </p>
        </section>
      ) : (
        <div className="merchandise__grid" data-testid="merchandise-product-grid">
          {products.map((product) => {
            const type = product.productType as MerchProductType;
            return (
              <article key={product.id} className="merchandise-product-card" data-testid="merchandise-product-card">
                <GarmentThumbnail
                  productType={type}
                  hex={UNCUSTOMIZED_HEX}
                  className="merchandise-product-card__thumb"
                  testId="merchandise-product-card-thumb"
                />
                <h3 className="merchandise-product-card__name">{product.name}</h3>
                <p className="merchandise-product-card__type">
                  {PRODUCT_TYPE_LABEL[type]}
                  {product.packSize > 1 ? ` · Pack of ${product.packSize}` : null}
                </p>
                <Link
                  href={withPrintContext(
                    hrefFor('merch-product', product.id, { parent: collection.id }), printImageId, printLabel,
                  )}
                  className="button button--ghost"
                  data-testid="merchandise-product-customize-link"
                >
                  Customize →
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
