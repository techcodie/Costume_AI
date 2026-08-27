/**
 * THE COSTUME AS A GRID WE COMPOSE, NOT A PLATE THE MODEL DRAWS.
 *
 * ── WHY THIS EXISTS ──
 *
 * Masked editing on this model family regenerates the whole image. So editing
 * one garment inside a model-made composite silently changes every other
 * garment in the frame — and on a continuity product that is disqualifying:
 * the entire value of a costume plate is that garment 7 is the same garment 7
 * it was yesterday.
 *
 * Each cell is therefore its own image, generated from its own prompt and its
 * own swatch, and the grid is assembled here. Regenerating one cell leaves the
 * others byte-identical, because nothing rewrites them.
 *
 * ── COMPLETENESS BECOMES STRUCTURAL ──
 *
 * Sixteen listed means sixteen cells means sixteen images. The count is not a
 * caption a reader checks by counting shapes; it is the length of the array
 * being rendered. The model cannot add a seventeenth object because it never
 * sees more than one garment at a time.
 *
 * That kills the invented-jacket defect BY CONSTRUCTION. It ran at one plate
 * in nine — a second tailored jacket nobody asked for, under a caption reading
 * "11 garments" that looked correct — and it was found only because somebody
 * read the list.
 *
 * ── THE GRID IS THE LIST ──
 *
 * The numbered list beside the plate existed to make a plate checkable. That
 * question is answered by construction here, so keeping both would be two
 * orderings of one set on one screen — and the day they disagree, both are
 * right and the reader is stuck. Name, layer and un-drawn garments all live in
 * the cells.
 *
 * ── AND IT REPLACES THE GALLERY, NOT THE DETAIL ──
 *
 * A cell is too small for the prompt editor, the record summary and the
 * provenance, and none of those may disappear. Clicking a cell opens that
 * garment's detail. Grid is the list; the existing card is the detail. That is
 * not two surfaces showing the same thing.
 */
'use client';

import { useMemo } from 'react';

import type { GarmentImage } from './GarmentImages';

/** The record's own order, outermost-visible first is NOT it — this is layers. */
const LAYER_ORDER = [
  'base', 'mid', 'outer', 'accessory', 'footwear', 'headwear', 'unspecified',
] as const;

function layerRank(layer: string | undefined): number {
  const at = LAYER_ORDER.indexOf((layer ?? 'unspecified') as typeof LAYER_ORDER[number]);
  return at === -1 ? LAYER_ORDER.length : at;
}

export interface GridItem {
  item: string;
  layer?: string;
  /** How this garment's colour will reach the model. See render-path.ts. */
  render?: { path: 'swatch' | 'word'; hex: string | null; colourWord: string | null };
}

export function GarmentGrid({
  items, images, busy, onOpen, onGenerate, fillQuote, remaining,
}: {
  items: readonly GridItem[];
  images: readonly GarmentImage[];
  busy: string | null;
  /** Open this garment's DETAIL — the prompt editor, record and provenance. */
  onOpen: (item: string) => void;
  onGenerate: (item: string) => void;
  /** What filling every empty cell would cost. Null renders as unknown. */
  fillQuote: string | null;
  /** What is left under the costume ceiling. Null renders as unknown. */
  remaining: string | null;
}): React.ReactElement {
  /*
   * ORDERED BY THE LAYER ENUM, which is the record's own ordering. Sorting by
   * anything else would make the grid disagree with the table it is a view of.
   * Stable within a layer: `sort` is stable, so equal ranks keep record order.
   */
  const ordered = useMemo(
    () => [...items].sort((a, b) => layerRank(a.layer) - layerRank(b.layer)),
    [items],
  );

  const imageFor = (item: string): GarmentImage | null =>
    images.find((i) => i.scope !== 'costume' && i.item === item) ?? null;

  const filled = ordered.filter((g) => imageFor(g.item) !== null).length;
  /*
   * THE PROPORTION ON THE HEADER, not a mark per cell.
   *
   * Reads correctly at 10%, 50% and 90%. A scheme that marked whichever path
   * is currently rarer would invert as designers assign colours, and would
   * mean the same product marked OPPOSITE things on two screens.
   */
  const fromColour = ordered.filter((g) => g.render?.path === 'swatch').length;

  return (
    <section className="grid" data-testid="garment-grid">
      <header className="grid__head">
        <span className="grid__count" data-testid="grid-count">
          {/* STRUCTURAL. This is the length of the array below, so it cannot
              disagree with what is rendered. */}
          <b>{ordered.length}</b> garment{ordered.length === 1 ? '' : 's'}
          {' · '}
          <span data-testid="grid-filled">{filled} generated</span>
          {' · '}
          <span data-testid="grid-from-colour">
            {fromColour} of {ordered.length} from a chosen colour
          </span>
        </span>
        {/*
          ── BOTH HALVES OF THE COMPARISON ──

          Sixteen clicks feel like sixteen small decisions precisely because
          nobody sums them. Summed here, beside what is left, so the decision
          is made with the total visible rather than at the boundary where a
          ceiling refuses.
        */}
        <span className="grid__cost" data-testid="grid-cost">
          ~{fillQuote ?? 'unknown'} to fill the rest · {remaining ?? 'unknown'} remaining
        </span>
      </header>

      <ul className="grid__cells">
        {ordered.map((g) => {
          const image = imageFor(g.item);
          /*
           * THE WORD PATH CARRIES THE MARK, HERE AND ON THE RECORD. The
           * degraded path is the marked one on both screens — one fact, one
           * meaning. Quiet rather than a badge, because at 89% a badge is
           * noise; the proportion is on the header instead.
           */
          const wordPath = g.render?.path === 'word';
          return (
            <li
              key={g.item}
              className={`grid__cell${wordPath ? ' grid__cell--word' : ''}`}
              data-testid="grid-cell"
              data-item={g.item}
              data-layer={g.layer ?? 'unspecified'}
              data-filled={image === null ? 'false' : 'true'}
              data-render-path={g.render?.path ?? 'unknown'}
            >
              {image === null ? (
                /*
                 * AN EMPTY CELL IS A STATE, NOT A GAP. A plate cannot show what
                 * it is missing — it is complete or it does not exist. Sixteen
                 * cells with four filled is the honest shape and the useful
                 * one: the grid doubles as the progress view.
                 */
                <button
                  type="button"
                  className="grid__empty"
                  data-testid="grid-generate"
                  disabled={busy !== null}
                  onClick={() => onGenerate(g.item)}
                >
                  <span className="grid__empty-mark" aria-hidden="true">+</span>
                  <span className="grid__empty-label">
                    {busy === g.item ? 'Generating…' : 'not generated'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="grid__open"
                  data-testid="grid-open"
                  onClick={() => onOpen(g.item)}
                  title={`Open ${g.item} — prompt, record and provenance`}
                >
                  <img
                    className="grid__img"
                    data-testid="grid-img"
                    src={`/api/images/${image.id}`}
                    alt={g.item}
                    loading="lazy"
                  />
                </button>
              )}
              {/*
                ── THE NAME OPENS THE DETAIL, FILLED OR NOT ──

                The image area of an EMPTY cell is the generate control, so
                without this there is no way into an ungenerated garment's
                detail — and that is precisely when somebody wants it, to edit
                the prompt BEFORE spending. The gallery this replaced had the
                editor always to hand; losing that would be a regression
                dressed as a redesign.
              */}
              <button
                type="button"
                className="grid__name"
                data-testid="grid-name"
                onClick={() => onOpen(g.item)}
                title={`Open ${g.item} — prompt, record and provenance`}
              >
                {g.item}
              </button>
              <span className="grid__meta">
                {g.layer !== undefined && g.layer !== 'unspecified' ? (
                  <span className="grid__layer">{g.layer}</span>
                ) : null}
                {wordPath ? (
                  <span className="grid__word-path" data-testid="grid-word-path">
                    named in words
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
