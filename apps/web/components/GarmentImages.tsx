/**
 * GARMENT IMAGES, AND THE CAPTION THAT MAKES THEM HONEST.
 *
 * ── THE CAPTION IS THE WHOLE POINT ──
 *
 * §9: an image cannot decline to assert. Prose can say "a t-shirt"; a rendered
 * t-shirt has a colour, a neckline and a fabric whether the script named them
 * or not. Measured: a colourless entry came back purple, plain underwear came
 * back red satin with lace. Neither attribute exists in the source, and no
 * prompt can prevent it because the medium requires the commitment.
 *
 * Showing the prompt verbatim was the first idea and it is not enough. It
 * proves what we ASKED; it cannot show what came BACK, and a reader resolves
 * that mismatch in the image's favour — the picture looks like evidence and the
 * caption looks like a label.
 *
 * So the caption states the boundary POSITIVELY. It names what the script gave
 * and then names the set the renderer chose, rather than leaving that set to be
 * inferred from an absence.
 *
 * ── AND THE PRICE IS ON THE BUTTON ──
 *
 * An image is ~$0.05 against ~$0.0002 for a scene analysis — three orders of
 * magnitude, on a press. Every other spending control in this product shows the
 * cost before the click and this one is no different.
 */
'use client';

import { useCallback, useState } from 'react';

export interface GarmentImage {
  id: string;
  costumeKey: string;
  item: string;
  prompt: string;
  costUsd: number | null;
  createdAt: string;
}

/**
 * WHAT THE SCRIPT GAVE, AND WHAT THE RENDERER CHOSE.
 *
 * The garment entry is the whole of the former. Everything else in the frame is
 * the latter, and this list is deliberately concrete rather than a vague
 * disclaimer: "some details may be AI-generated" tells a costume supervisor
 * nothing they can act on, and "the colour is not from the script" stops them
 * sourcing a purple shirt.
 */
const RENDERER_CHOSE = 'Colour, fabric, fit, styling and every detail beyond that';

export function GarmentImageCard({
  image, onGenerate, busy,
}: {
  image: GarmentImage | null;
  item: string;
  onGenerate: () => void;
  busy: boolean;
}): React.ReactElement {
  return (
    <div className="garment" data-testid="garment-image">
      {image === null ? (
        <button
          type="button"
          className="button button--ghost"
          data-testid="garment-generate"
          disabled={busy}
          onClick={onGenerate}
        >
          {busy ? 'Generating…' : 'Generate reference · ~$0.006'}
        </button>
      ) : (
        <figure className="garment__figure">
          <img
            className="garment__img"
            src={`/api/images/${image.id}`}
            alt={`Reference image for ${image.item}`}
            data-testid="garment-img"
          />
          {/*
            THE BOUNDARY, STATED POSITIVELY. Named sets on both sides — not a
            disclaimer, and not the prompt alone.
          */}
          <figcaption className="garment__caption" data-testid="garment-caption">
            <span className="garment__from-script">
              From the script: <b>{image.item}</b>.
            </span>
            {' '}
            <span className="garment__invented">
              {RENDERER_CHOSE} were chosen by the renderer, not by the script.
            </span>
          </figcaption>
          <details className="panel__raw">
            <summary>What we asked for, exactly</summary>
            <p data-testid="garment-prompt">{image.prompt}</p>
          </details>
        </figure>
      )}
    </div>
  );
}

export function GarmentImagePanel({
  scriptId, costumeKey, items, initial,
}: {
  scriptId: string;
  costumeKey: string;
  items: { item: string; layer?: string }[];
  initial: GarmentImage[];
}): React.ReactElement {
  const [images, setImages] = useState<GarmentImage[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const generate = useCallback(async (item: string) => {
    setBusy(item);
    setNotice(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/images`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ costumeKey, item }),
      });
      const body = await response.json().catch(() => ({})) as
        { message?: unknown; error?: unknown } & Partial<GarmentImage>;
      if (!response.ok) {
        // The server's own wording. A ceiling refusal already carries the
        // figures; inventing a friendlier sentence would drop them.
        setNotice(typeof body.message === 'string' ? body.message
          : typeof body.error === 'string' ? body.error
            : `refused (${response.status})`);
        return;
      }
      setImages((current) => [...current, body as GarmentImage]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }, [scriptId, costumeKey]);

  return (
    <section className="panel" data-testid="garment-images">
      <div className="panel__eyebrow">GARMENT REFERENCES · GENERATED</div>
      <h2 className="panel__headline">One image per garment</h2>
      <p className="panel__detail">
        Per garment rather than per costume. Each is about <b>$0.006</b> at the tier we
        measured — low scored identically to medium on a flat garment and costs an eighth,
        so a whole feature is about $3 rather than $24. Ceilings stop a runaway at $1.50 a
        costume and $30 a script.
      </p>

      {notice !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="garment-error">{notice}</p>
      ) : null}

      <ul className="garment__list">
        {items.map((entry) => {
          const existing = images.find((i) => i.item === entry.item) ?? null;
          return (
            <li key={entry.item} className="garment__row" data-testid="garment-row">
              <div className="garment__name">
                {entry.item}
                {entry.layer !== undefined && entry.layer !== 'unspecified' ? (
                  <span className="history__ref"> · {entry.layer}</span>
                ) : null}
              </div>
              <GarmentImageCard
                image={existing}
                item={entry.item}
                busy={busy === entry.item}
                onGenerate={() => { void generate(entry.item); }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
