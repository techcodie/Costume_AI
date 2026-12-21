/**
 * ONE DESIGN REQUEST — editable before anything is generated, honest about
 * what it does and does not have (a reference, a target, a generated
 * concept), and the one place "Generate Concept" lives. See
 * apps/api/src/routes/design-requests.ts for the full reasoning; not
 * repeated here.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

import type {
  AnnotationType, DesignRequest, DesignRequestTargetKind, MerchandiseCollectionListResponse, MerchandiseProduct,
} from '../lib/api';
import { hrefFor } from '../lib/entities';

const ANNOTATION_TYPE_LABEL: Record<AnnotationType, string> = {
  garment: 'Garment', silhouette: 'Silhouette', neckline: 'Neckline', sleeve: 'Sleeve', fabric: 'Fabric',
  print: 'Print', embroidery: 'Embroidery', color: 'Color', detail: 'Detail', other: 'Other',
};

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

function CostUsd({ value }: { value: number | null }): React.ReactElement {
  if (value === null) return <span>cost unknown</span>;
  return <span>${value.toFixed(4)}</span>;
}

export function DesignRequestWorkspace({ initial }: { initial: DesignRequest }): React.ReactElement {
  const [request, setRequest] = useState(initial);
  const [changes, setChanges] = useState(initial.requestedChanges);
  const [changesSaving, setChangesSaving] = useState(false);
  const [changesSaved, setChangesSaved] = useState(false);

  const [products, setProducts] = useState<(MerchandiseProduct & { collectionName: string })[] | null>(null);
  const [targetKind, setTargetKind] = useState<DesignRequestTargetKind>(initial.targetKind);
  const [targetProductId, setTargetProductId] = useState(initial.targetMerchandiseProductId ?? '');
  const [targetSaving, setTargetSaving] = useState(false);
  const [targetError, setTargetError] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<{ code: string; detail: string } | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/design-requests/${initial.id}`);
    if (!response.ok) return;
    const body = await response.json() as DesignRequest;
    setRequest(body);
  }, [initial.id]);

  // MERCHANDISE PRODUCTS, LOADED LAZILY — only when a merchandise target is
  // actually being considered, not on every page load for a request nobody
  // intends to re-target.
  useEffect(() => {
    if (targetKind !== 'merchandise' || products !== null) return;
    let cancelled = false;
    (async () => {
      const collectionsRes = await fetch('/api/merchandise/collections');
      if (!collectionsRes.ok) { if (!cancelled) setProducts([]); return; }
      const { collections } = await collectionsRes.json() as MerchandiseCollectionListResponse;
      const lists = await Promise.all(collections.map(async (c) => {
        const res = await fetch(`/api/merchandise/collections/${c.id}/products`);
        if (!res.ok) return [];
        const body = await res.json() as { products: MerchandiseProduct[] };
        return body.products.map((p) => ({ ...p, collectionName: c.name }));
      }));
      if (!cancelled) setProducts(lists.flat());
    })();
    return () => { cancelled = true; };
  }, [targetKind, products]);

  const saveChanges = async (): Promise<void> => {
    setChangesSaving(true);
    setChangesSaved(false);
    try {
      const response = await fetch(`/api/design-requests/${request.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ requestedChanges: changes }),
      });
      if (response.ok) { setChangesSaved(true); await refresh(); }
    } finally {
      setChangesSaving(false);
    }
  };

  const saveTarget = async (): Promise<void> => {
    setTargetError(null);
    if (targetKind === 'merchandise' && targetProductId === '') {
      setTargetError('Choose a product.');
      return;
    }
    setTargetSaving(true);
    try {
      const payload: Record<string, unknown> = { targetKind };
      if (targetKind === 'merchandise') payload['targetMerchandiseProductId'] = targetProductId;
      const response = await fetch(`/api/design-requests/${request.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setTargetError(typeof body['error'] === 'string' ? body['error'] : 'Could not save the target.');
        return;
      }
      await refresh();
    } finally {
      setTargetSaving(false);
    }
  };

  const generate = async (): Promise<void> => {
    setGenerateError(null);
    setGenerating(true);
    try {
      const response = await fetch(`/api/design-requests/${request.id}/generate`, { method: 'POST' });
      const body = await readJson(response);
      if (!response.ok) {
        setGenerateError({
          code: typeof body['error'] === 'string' ? body['error'] : 'unknown',
          detail: typeof body['detail'] === 'string' ? body['detail'] : 'The request could not be completed.',
        });
        return;
      }
      await refresh();
    } finally {
      setGenerating(false);
    }
  };

  const nothingToGenerateFrom = request.requestedChanges.trim() === '' && request.annotations.length === 0;

  return (
    <div className="design-request" data-testid="design-request-workspace">
      <div className="design-request__layout">
        <section className="design-request__reference">
          <h3 className="merch-customizer__group-title">Reference</h3>
          {request.reference === null ? (
            <p className="moodboards__annotations-empty" data-testid="design-request-no-reference">
              No reference image — this request has no reference, or it has been deleted. The
              requested changes below still stand on their own.
            </p>
          ) : (
            <>
              <div className="moodboards__detail-image">
                {request.reference.available && request.reference.url !== null ? (
                  <img src={request.reference.url} alt={`Reference from ${request.reference.moodboardName}`} />
                ) : (
                  <div className="moodboards__image-missing" role="img" aria-label="This image is no longer in storage">
                    missing from storage
                  </div>
                )}
              </div>
              <p className="moodboards__detail-board">
                From <Link href="/moodboards">{request.reference.moodboardName}</Link>
              </p>
            </>
          )}

          <h3 className="merch-customizer__group-title">Annotations</h3>
          {request.annotations.length === 0 ? (
            <p className="moodboards__annotations-empty" data-testid="design-request-no-annotations">
              No annotations linked to this request.
            </p>
          ) : (
            <ol className="moodboards__annotation-list" data-testid="design-request-annotation-list">
              {request.annotations.map((a, i) => (
                <li key={a.id} className="moodboards__annotation-item">
                  <div className="moodboards__annotation-item-head">
                    <span className="moodboards__annotation-item-number">{i + 1}</span>
                    <span className="moodboards__annotation-item-label">{a.label}</span>
                    <span className="moodboards__annotation-item-type">{ANNOTATION_TYPE_LABEL[a.type]}</span>
                  </div>
                  <p className="moodboards__annotation-item-comment">{a.comment}</p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="design-request__controls">
          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Requested changes</h4>
            <textarea
              className="field__input moodboards__detail-note"
              aria-label="Requested changes"
              data-testid="design-request-changes"
              value={changes}
              maxLength={4000}
              onChange={(e) => { setChanges(e.target.value); setChangesSaved(false); }}
            />
            <button
              type="button"
              className="button button--ghost"
              data-testid="design-request-save-changes"
              disabled={changesSaving || changes === request.requestedChanges}
              onClick={() => void saveChanges()}
            >
              {changesSaving ? 'Saving…' : 'Save changes'}
            </button>
            {changesSaved ? <p className="merch-customizer__success">Saved.</p> : null}
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Target</h4>
            {request.targetOrphaned ? (
              <p className="field__problem" data-testid="design-request-target-orphaned">
                The merchandise product this request targeted has been deleted. Choose a new target below.
              </p>
            ) : null}
            <select
              className="field__input"
              aria-label="Target"
              data-testid="design-request-target-kind"
              value={targetKind}
              onChange={(e) => setTargetKind(e.target.value as DesignRequestTargetKind)}
            >
              <option value="unset">No target</option>
              <option value="merchandise">Movie Merchandise product</option>
              {request.targetKind === 'costume' ? <option value="costume">Costume (set from Moodboards)</option> : null}
            </select>
            {targetKind === 'merchandise' ? (
              <select
                className="field__input"
                aria-label="Target product"
                data-testid="design-request-target-product"
                value={targetProductId}
                onChange={(e) => setTargetProductId(e.target.value)}
              >
                <option value="">
                  {products === null ? 'Loading products…' : products.length === 0 ? 'No products yet' : 'Choose a product'}
                </option>
                {(products ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.collectionName} — {p.name}</option>
                ))}
              </select>
            ) : null}
            {targetKind === 'costume' && request.targetCostumeKey !== null ? (
              <p className="moodboards__detail-board">Costume: <code>{request.targetCostumeKey}</code></p>
            ) : null}
            {targetError !== null ? <p className="field__problem">{targetError}</p> : null}
            <button
              type="button"
              className="button button--ghost"
              data-testid="design-request-save-target"
              disabled={targetSaving}
              onClick={() => void saveTarget()}
            >
              {targetSaving ? 'Saving…' : 'Save target'}
            </button>
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Generate a concept</h4>
            <p className="merch-customizer__hint">
              Uses the existing image-generation subsystem — the same text-to-image path Scene
              Studio&apos;s garment images use, given this request&apos;s annotations and requested
              changes as the prompt.
            </p>
            <button
              type="button"
              className="button"
              data-testid="design-request-generate"
              disabled={generating || nothingToGenerateFrom}
              onClick={() => void generate()}
            >
              {generating ? 'Generating…' : 'Generate Concept'}
            </button>
            {nothingToGenerateFrom ? (
              <p className="merch-customizer__hint">
                Add requested changes or at least one annotation before generating.
              </p>
            ) : null}
            {generateError !== null ? (
              <p
                className="field__problem"
                data-testid={generateError.code === 'image_provider_unavailable' ? 'design-request-generation-unavailable' : 'design-request-generate-error'}
              >
                {generateError.code === 'image_provider_unavailable'
                  ? 'Image generation is not available in this environment — no provider key is configured.'
                  : generateError.detail}
              </p>
            ) : null}
          </div>

          {request.concepts.length > 0 ? (
            <div className="merch-customizer__group">
              <h4 className="merch-customizer__group-title">Generated concepts</h4>
              <div className="design-request__concepts" data-testid="design-request-concepts">
                {request.concepts.map((c) => (
                  <figure key={c.id} className="design-request__concept">
                    {c.available && c.url !== null ? (
                      <img src={c.url} alt="Generated design concept" />
                    ) : (
                      <div className="moodboards__image-missing" role="img" aria-label="This concept is no longer in storage">
                        missing from storage
                      </div>
                    )}
                    <figcaption>
                      {new Date(c.createdAt).toLocaleString()} · <CostUsd value={c.costUsd} />
                    </figcaption>
                    {c.available && request.targetKind === 'merchandise'
                      && request.targetMerchandiseProductId !== null
                      && request.targetMerchandiseCollectionId !== null ? (
                      <Link
                        className="button button--ghost design-request__use-as-print"
                        data-testid="design-request-use-as-print"
                        href={
                          hrefFor('merch-collection', request.targetMerchandiseCollectionId)
                          + `/products/${request.targetMerchandiseProductId}?printConcept=${c.id}`
                        }
                      >
                        Use as merchandise print
                      </Link>
                    ) : null}
                  </figure>
                ))}
              </div>
            </div>
          ) : (
            <p className="moodboards__annotations-empty" data-testid="design-request-no-concepts">
              No concept generated yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
