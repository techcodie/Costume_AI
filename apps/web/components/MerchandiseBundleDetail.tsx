/**
 * One themed bundle, in full — rename/re-describe, add/remove members,
 * reorder them, delete the bundle. See migration 0084's own header for
 * the data model and `MerchandiseBundles.tsx` for where this is reached
 * from.
 *
 * ── WHY METADATA IS STAGED AND MEMBERSHIP IS NOT ──
 *
 * Name/description follow `MerchandiseCustomizer`'s own convention: typed
 * into a field, applied only on an explicit Save, with a dirty indicator
 * in between — "do not claim a save succeeded until the server confirms
 * it" applies just as much to a bundle's name as to a design's. Add/
 * remove/reorder are each already a single, complete server round trip
 * the moment they are clicked — there is no intermediate "unsaved"
 * membership state to warn about leaving, because nothing is ever
 * pending; the list on screen IS what the server holds, immediately
 * after every click.
 */
'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { MerchandiseBundleDetail as BundleDetail, MerchandiseBundleItem, MerchandiseProduct } from '../lib/api';
import { PRODUCT_TYPE_ICON, PRODUCT_TYPE_LABEL, type MerchProductType } from '../lib/merch-garments';
import { hrefFor } from '../lib/entities';

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

export function MerchandiseBundleDetail({ collectionId, initialBundle, collectionProducts }: {
  collectionId: string;
  initialBundle: BundleDetail;
  collectionProducts: MerchandiseProduct[];
}): React.ReactElement {
  const router = useRouter();
  const [bundle, setBundle] = useState(initialBundle);
  const [items, setItems] = useState<MerchandiseBundleItem[]>(initialBundle.items);

  const [name, setName] = useState(initialBundle.name);
  const [description, setDescription] = useState(initialBundle.description ?? '');
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaSuccess, setMetaSuccess] = useState<string | null>(null);
  const metaDirty = name !== bundle.name || description !== (bundle.description ?? '');

  const [addProductId, setAddProductId] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  /** Phase 44: see MerchandiseCustomizer.tsx's identical field for the full
   * reasoning -- the Remove/Confirm-remove swap has the same DOM-replacement
   * shape as the design-delete row there, and the same focus-loss defect. */
  const [justCancelledRemoveId, setJustCancelledRemoveId] = useState<string | null>(null);

  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [justCancelledBundleDelete, setJustCancelledBundleDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const memberIds = useMemo(() => new Set(items.map((i) => i.productId)), [items]);
  const availableProducts = useMemo(
    () => collectionProducts.filter((p) => !memberIds.has(p.id)),
    [collectionProducts, memberIds],
  );

  const saveMeta = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setMetaError(null);
    setMetaSuccess(null);
    const trimmed = name.trim();
    if (trimmed === '') { setMetaError('Name the bundle before saving.'); return; }
    setSavingMeta(true);
    try {
      const response = await fetch(`/api/merchandise/bundles/${bundle.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: trimmed, description: description.trim() === '' ? null : description.trim() }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setMetaError(typeof body['error'] === 'string' ? body['error'] : 'Could not save the bundle.');
        return;
      }
      setBundle((prev) => ({ ...prev, name: body['name'] as string, description: body['description'] as string | null }));
      setMetaSuccess('Saved');
    } finally {
      setSavingMeta(false);
    }
  }, [bundle.id, name, description]);

  const addMember = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (addProductId === '') { setAddError('Choose a product to add.'); return; }
    setAdding(true);
    try {
      const response = await fetch(`/api/merchandise/bundles/${bundle.id}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productId: addProductId }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setAddError(typeof body['error'] === 'string' ? body['error'] : 'Could not add this product.');
        return;
      }
      setItems(body['items'] as MerchandiseBundleItem[]);
      setAddProductId('');
    } finally {
      setAdding(false);
    }
  }, [bundle.id, addProductId]);

  const removeMember = useCallback(async (productId: string) => {
    setRemoveError(null);
    setRemoving(true);
    try {
      const response = await fetch(`/api/merchandise/bundles/${bundle.id}/items/${productId}`, { method: 'DELETE' });
      const body = await readJson(response);
      if (!response.ok) {
        setRemoveError(typeof body['error'] === 'string' ? body['error'] : 'Could not remove this product.');
        return;
      }
      setItems(body['items'] as MerchandiseBundleItem[]);
      setConfirmRemove(null);
    } finally {
      setRemoving(false);
    }
  }, [bundle.id]);

  /**
   * `next` is shown OPTIMISTICALLY by `move` below, before this resolves —
   * but "do not claim a save succeeded until the server confirms it"
   * still holds: a REJECTED reorder reverts to `previous` and reports why,
   * rather than leaving the optimistic (never actually persisted) order
   * on screen with nothing to say it did not stick. Found by this exact
   * gap — an interrupted reorder read back the old order after a reload,
   * silently, with no error anywhere on screen.
   */
  const reorder = useCallback(async (next: MerchandiseBundleItem[], previous: MerchandiseBundleItem[]) => {
    setReordering(true);
    setReorderError(null);
    try {
      const response = await fetch(`/api/merchandise/bundles/${bundle.id}/items/order`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productIds: next.map((i) => i.productId) }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setItems(previous);
        setReorderError(typeof body['error'] === 'string' ? body['error'] : 'Could not save the new order.');
        return;
      }
      setItems(body['items'] as MerchandiseBundleItem[]);
    } catch {
      setItems(previous);
      setReorderError('Could not save the new order.');
    } finally {
      setReordering(false);
    }
  }, [bundle.id]);

  const move = useCallback((index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const previous = items;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(target, 0, moved);
    setItems(next);
    void reorder(next, previous);
  }, [items, reorder]);

  const deleteBundle = useCallback(async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      const response = await fetch(`/api/merchandise/bundles/${bundle.id}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 204) {
        const body = await readJson(response);
        setDeleteError(typeof body['error'] === 'string' ? body['error'] : 'Could not delete this bundle.');
        return;
      }
      router.push(hrefFor('merch-collection', collectionId));
    } finally {
      setDeleting(false);
    }
  }, [bundle.id, collectionId, router]);

  return (
    <div className="merch-bundle-detail" data-testid="merchandise-bundle-detail">
      <form className="merch-bundle-detail__meta" data-testid="merchandise-bundle-meta-form" onSubmit={saveMeta}>
        <div className="sheet-bar">
          <span className="sheet-bar__label">BUNDLE DETAILS</span>
          {metaDirty ? (
            <p className="merch-customizer__dirty" data-testid="merchandise-bundle-dirty-indicator">Unsaved changes</p>
          ) : metaSuccess !== null ? (
            <p className="merch-customizer__saved-indicator" data-testid="merchandise-bundle-saved-indicator">Saved</p>
          ) : null}
          <span className="sheet-bar__rule" />
        </div>
        <label className="field field--wide">
          <span className="field__label">Name</span>
          <input
            className="field__input"
            data-testid="merchandise-bundle-name"
            value={name}
            onChange={(e) => { setName(e.target.value); setMetaSuccess(null); }}
            maxLength={120}
          />
        </label>
        <label className="field field--wide">
          <span className="field__label">Description (optional)</span>
          <input
            className="field__input"
            data-testid="merchandise-bundle-description"
            value={description}
            onChange={(e) => { setDescription(e.target.value); setMetaSuccess(null); }}
            maxLength={2000}
          />
        </label>
        <button type="submit" className="button" data-testid="merchandise-bundle-save" disabled={savingMeta || !metaDirty}>
          {savingMeta ? 'Saving…' : 'Save details'}
        </button>
        {metaError !== null ? (
          <p className="field__problem" role="alert" data-testid="merchandise-bundle-save-error">{metaError}</p>
        ) : null}
      </form>

      <div className="sheet-bar">
        <span className="sheet-bar__label">MEMBERS</span>
        <span className="sheet-bar__count" data-testid="merchandise-bundle-member-count">
          {items.length} item{items.length === 1 ? '' : 's'}
        </span>
        <span className="sheet-bar__rule" />
      </div>

      {items.length === 0 ? (
        <section className="panel panel--empty" data-testid="merchandise-bundle-items-empty">
          <div className="panel__eyebrow">NO MEMBERS YET</div>
          <h2 className="panel__headline">Add products from this collection below</h2>
        </section>
      ) : (
        <ul className="merch-bundle-detail__members" data-testid="merchandise-bundle-member-list">
          {items.map((item, index) => {
            const icon = PRODUCT_TYPE_ICON[item.productType as MerchProductType] ?? '👕';
            const productHref = hrefFor('merch-product', item.productId, { parent: collectionId })
              + (item.design !== null ? `?design=${item.design.id}` : '');
            return (
              <li key={item.productId} className="merch-bundle-detail__member" data-testid="merchandise-bundle-member-row">
                <div className="merch-bundle-detail__member-order">
                  <button
                    type="button" className="button button--ghost button--sm"
                    data-testid="merchandise-bundle-member-up"
                    disabled={reordering || index === 0}
                    onClick={() => move(index, -1)}
                    aria-label={`Move ${item.productName} up`}
                  >
                    ↑
                  </button>
                  <button
                    type="button" className="button button--ghost button--sm"
                    data-testid="merchandise-bundle-member-down"
                    disabled={reordering || index === items.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label={`Move ${item.productName} down`}
                  >
                    ↓
                  </button>
                </div>
                <Link href={productHref} className="merch-bundle-detail__member-link" data-testid="merchandise-bundle-member-link">
                  {item.design !== null ? (
                    <span
                      className="merch-bundle-detail__member-swatch"
                      style={{ background: item.design.garmentColorHex }}
                      aria-hidden="true"
                    />
                  ) : (
                    <span className="merch-bundle-detail__member-icon" aria-hidden="true">{icon}</span>
                  )}
                  <span className="merch-bundle-detail__member-info">
                    <span className="merch-bundle-detail__member-name">{item.productName}</span>
                    <span className="merch-bundle-detail__member-meta">
                      {icon} {PRODUCT_TYPE_LABEL[item.productType as MerchProductType] ?? item.productType}
                      {item.packSize > 1 ? ` · Pack of ${item.packSize}` : ''}
                      {' · '}
                      {item.design !== null ? item.design.name : (
                        <span data-testid="merchandise-bundle-member-no-design">no saved design yet</span>
                      )}
                    </span>
                  </span>
                </Link>
                {confirmRemove === item.productId ? (
                  <span className="merch-customizer__confirm-delete">
                    <button
                      type="button" className="button button--ghost" data-testid="merchandise-bundle-member-remove-confirm"
                      disabled={removing} onClick={() => void removeMember(item.productId)}
                      autoFocus
                    >
                      {removing ? 'Removing…' : 'Confirm remove'}
                    </button>
                    <button
                      type="button" className="button button--ghost"
                      onClick={() => { setConfirmRemove(null); setJustCancelledRemoveId(item.productId); }}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button" className="button button--ghost" data-testid="merchandise-bundle-member-remove"
                    onClick={() => setConfirmRemove(item.productId)}
                    autoFocus={justCancelledRemoveId === item.productId}
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {removeError !== null ? (
        <p className="field__problem" role="alert" data-testid="merchandise-bundle-remove-error">{removeError}</p>
      ) : null}
      {reorderError !== null ? (
        <p className="field__problem" role="alert" data-testid="merchandise-bundle-reorder-error">{reorderError}</p>
      ) : null}

      <form className="merchandise__create-row" data-testid="merchandise-bundle-add-form" onSubmit={addMember}>
        {availableProducts.length === 0 && collectionProducts.length > 0 ? (
          <p className="merch-bundle-detail__all-added" data-testid="merchandise-bundle-all-added">
            Every product in this collection is already in this bundle.
          </p>
        ) : collectionProducts.length === 0 ? (
          <p className="merch-bundle-detail__all-added" data-testid="merchandise-bundle-no-products">
            This collection has no products yet — <Link href={hrefFor('merch-collection', collectionId)}>add one first</Link>.
          </p>
        ) : (
          <>
            <label className="field field--wide">
              <span className="field__label">Add a product from this collection</span>
              <select
                className="field__input"
                data-testid="merchandise-bundle-add-select"
                value={addProductId}
                onChange={(e) => setAddProductId(e.target.value)}
              >
                <option value="">Choose a product…</option>
                {availableProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {PRODUCT_TYPE_ICON[p.productType as MerchProductType] ?? '👕'} {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="button" data-testid="merchandise-bundle-add-submit" disabled={adding}>
              {adding ? 'Adding…' : 'Add to bundle'}
            </button>
          </>
        )}
        {addError !== null ? (
          <p className="field__problem" role="alert" data-testid="merchandise-bundle-add-error">{addError}</p>
        ) : null}
      </form>

      <div className="merch-bundle-detail__danger">
        {confirmDelete ? (
          <span className="merch-customizer__confirm-delete">
            <button
              type="button" className="button button--danger" data-testid="merchandise-bundle-delete-confirm"
              disabled={deleting} onClick={() => void deleteBundle()}
              autoFocus
            >
              {deleting ? 'Deleting…' : 'Confirm delete bundle'}
            </button>
            <button
              type="button" className="button button--ghost"
              onClick={() => { setConfirmDelete(false); setJustCancelledBundleDelete(true); }}
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button" className="button button--ghost" data-testid="merchandise-bundle-delete"
            onClick={() => setConfirmDelete(true)}
            autoFocus={justCancelledBundleDelete}
          >
            Delete bundle
          </button>
        )}
        {deleteError !== null ? (
          <p className="field__problem" role="alert" data-testid="merchandise-bundle-delete-error">{deleteError}</p>
        ) : null}
        <p className="merch-bundle-detail__danger-note">
          Deletes only this bundle and its membership list — every product and saved design stays
          exactly as it was.
        </p>
      </div>
    </div>
  );
}
