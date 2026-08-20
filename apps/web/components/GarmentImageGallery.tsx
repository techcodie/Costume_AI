/**
 * The garment gallery: pick a costume, generate references for its garments.
 *
 * Costume-at-a-time on purpose. A page that offered every garment in the script
 * at once would put ~458 buttons worth ~$24 on one screen, and the per-garment
 * price is the whole reason the button exists.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { GarmentImagePanel, type GarmentImage } from './GarmentImages';
import type { BudgetResponse, CostumeView } from '../lib/api';

export function GarmentImageGallery({ scriptId, budget }: {
  scriptId: string;
  budget: BudgetResponse;
}): React.ReactElement | null {
  const costumes = (budget.costumes ?? []) as CostumeView[];
  const [selected, setSelected] = useState<string | null>(costumes[0]?.id ?? null);
  const [images, setImages] = useState<GarmentImage[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void fetch(`/api/scripts/${scriptId}/images`)
      .then((r) => (r.ok ? r.json() as Promise<{ images: GarmentImage[] }>
        : Promise.reject(new Error(String(r.status)))))
      .then((body) => { if (live) { setImages(body.images ?? []); setFailed(false); } })
      // A failed read is not "no images generated" — same rule as everywhere.
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [scriptId]);

  const costume = costumes.find((c) => c.id === selected) ?? null;
  const pick = useCallback((id: string) => { setSelected(id); }, []);

  if (costumes.length === 0) return null;

  return (
    <section className="panel" data-testid="garment-gallery">
      <div className="panel__eyebrow">GARMENT REFERENCES</div>
      <h2 className="panel__headline">Generate a reference for one garment</h2>
      {failed ? (
        <p className="panel__detail panel__detail--warn" data-testid="images-unavailable">
          Existing references could not be loaded. That is a failed request, not a statement
          that none exist — generating now could duplicate one you have already paid for.
        </p>
      ) : null}

      <label className="field">
        <span className="field__label">Costume</span>
        <select
          data-testid="garment-costume-picker"
          value={selected ?? ''}
          onChange={(e) => pick(e.target.value)}
        >
          {costumes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.character} · {c.sceneCount} scene{c.sceneCount === 1 ? '' : 's'}
            </option>
          ))}
        </select>
      </label>

      {costume === null ? null : (
        <GarmentImagePanel
          scriptId={scriptId}
          costumeKey={costume.id}
          items={(costume.garments ?? []).map((g) => ({
            item: g.item,
            ...(g.layer === undefined ? {} : { layer: g.layer }),
          }))}
          initial={images.filter((i) => i.costumeKey === costume.id)}
        />
      )}
    </section>
  );
}
