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
  /**
   * How this garment's colour will reach the model, and WHOSE colour it is.
   *
   * `colourFrom` is load-bearing, not decoration: `pathForGarment` returns
   * `swatch` for a colour the SCRIPT specified as well as one a designer
   * chose, and measured, 46 of 1045 garments are the former with exactly 0 of
   * them also chosen. Counting those as "chosen" is the specified/chosen merge
   * the whole split exists to prevent, committed in a header figure.
   */
  render?: {
    path: 'swatch' | 'word';
    hex: string | null;
    colourWord: string | null;
    colourFrom?: 'chosen' | 'specified' | null;
  };
  /** Whether generating this garment would propose attributes first. */
  proposing?: boolean;
  /**
   * EXTRA condition states. Empty for a garment nobody has touched, which is
   * one garment in one state — what the costume rate already covers.
   */
  states?: { stateName: string; multiples: number; note: string | null }[];
  /**
   * WHAT A CELL CAN ACTUALLY DRAW FROM THIS ENTRY.
   *
   * The label above is the designer's phrasing; these are the renderable
   * units. Zero for a hedge or a non-garment, one for an ordinary garment or
   * a disjunction, two for a collective.
   */
  atomic?: {
    kind: 'single' | 'disjunction' | 'conjunction' | 'collective' | 'hedge' | 'not-clothing';
    units: string[];
    alternatives: string[];
  };
}

/** One drawable thing: a unit, carrying the entry it came from. */
interface Cell {
  /** The item string a generate request would use. */
  unit: string;
  /** The designer's own phrasing, shown to a reader. */
  label: string;
  layer?: string;
  render: GridItem['render'];
  proposing?: boolean;
  kind: string;
  alternatives: string[];
  /** Distinguishes the two cells of a collective. */
  ordinal: number;
  states: { stateName: string; multiples: number; note: string | null }[];
}

export function GarmentGrid({
  items, images, busy, onOpen, onGenerate, fillQuote, remaining, quotes,
}: {
  items: readonly GridItem[];
  images: readonly GarmentImage[];
  busy: string | null;
  /** Open this garment's DETAIL — the prompt editor, record and provenance. */
  onOpen: (item: string) => void;
  onGenerate: (item: string) => void;
  /** What filling every empty cell would cost. Null renders as unknown. */
  fillQuote: string | null;
  /**
   * THE PER-CELL PRICE, because this is a spending control.
   *
   * Every other spending control in this product shows the cost before the
   * click, and the grid is now the primary way to spend. A grid-level total is
   * explicitly NOT a substitute — that is the estimate defect the spec names.
   * `fresh` is a garment that will be proposed for first; `decided` already has
   * its attributes.
   */
  quotes: { fresh: string; decided: string } | null;
  /** What is left under the costume ceiling. Null renders as unknown. */
  remaining: string | null;
}): React.ReactElement {
  /*
   * ORDERED BY THE LAYER ENUM, which is the record's own ordering. Sorting by
   * anything else would make the grid disagree with the table it is a view of.
   * Stable within a layer: `sort` is stable, so equal ranks keep record order.
   */
  /*
   * ── CELLS ARE UNITS, NOT ENTRIES ──
   *
   * 12.7% of entries are not one garment. A cell headed "purse or clutch"
   * either draws two bags or draws an incoherent one, and either way the
   * completeness guarantee — sixteen listed, sixteen cells, sixteen images —
   * stops meaning what it says.
   *
   * So an entry contributes as many cells as it has renderable units: usually
   * one, two for a collective, and NONE for a hedge or a non-garment. The
   * entries with none are not hidden; they are listed separately below, because
   * a garment silently missing from a wardrobe is the failure this whole
   * feature exists to prevent.
   */
  const ordered = useMemo<Cell[]>(() => {
    const out: Cell[] = [];
    for (const g of [...items].sort((a, b) => layerRank(a.layer) - layerRank(b.layer))) {
      // No `atomic` at all means an older response: treat the entry as one
      // unit, which is exactly today's behaviour rather than a guess.
      const units = g.atomic === undefined ? [g.item] : g.atomic.units;
      for (const [i, unit] of units.entries()) {
        out.push({
          unit,
          label: g.item,
          layer: g.layer,
          render: g.render,
          proposing: g.proposing,
          /*
           * ── STATES BELONG TO THE ENTRY, NOT TO EACH UNIT ──
           *
           * A collective yields TWO cells, and copying the entry's states onto
           * both made each claim the same blood double: a 2-multiple state
           * reported 6 items where the truth is 4, and both halves rendered
           * "2 states · 3 items".
           *
           * The states hang off the first unit only. The others are the same
           * garment record seen again, and a record's states are counted once.
           */
          states: i === 0 ? (g.states ?? []) : [],
          kind: g.atomic?.kind ?? 'single',
          alternatives: g.atomic?.alternatives ?? [],
          ordinal: i,
        });
      }
    }
    return out;
  }, [items]);

  /** Entries a grid cannot draw. Listed, never silently dropped. */
  const undrawable = useMemo(
    () => items.filter((g) => g.atomic !== undefined && g.atomic.units.length === 0),
    [items],
  );

  /*
   * NEWEST BY DATE, not first in the array. The server returns newest-first,
   * but a client-side generation APPENDS — so `find` would keep rendering the
   * previous image after a regeneration. That is the "list you did not sort"
   * shape, and it fails silently.
   */
  const imageFor = (item: string): GarmentImage | null => {
    const mine = images.filter((i) => i.scope !== 'costume' && i.item === item);
    return mine.reduce<GarmentImage | null>(
      (best, i) => (best === null || i.createdAt > best.createdAt ? i : best),
      null,
    );
  };

  const filled = ordered.filter((g) => imageFor(g.unit) !== null).length;
  /*
   * THE PROPORTION ON THE HEADER, not a mark per cell.
   *
   * Reads correctly at 10%, 50% and 90%. A scheme that marked whichever path
   * is currently rarer would invert as designers assign colours, and would
   * mean the same product marked OPPOSITE things on two screens.
   */
  /*
   * ── PHYSICAL ITEMS, A SEPARATE FIGURE ──
   *
   * One per cell for the implicit default state, plus every extra multiple.
   * NEVER added to the garment count: "16 garments, 19 physical items" is two
   * facts, and one number standing for both is the 267/644 defect arriving in
   * a header again.
   */
  const physicalItems = ordered.reduce(
    (n, g) => n + 1 + g.states.reduce((m, st) => m + Math.max(1, st.multiples), 0),
    0,
  );

  const fromChosen = ordered.filter(
    (g) => g.render?.path === 'swatch' && g.render.colourFrom === 'chosen',
  ).length;
  /*
   * The writer's own colours, counted SEPARATELY. They render from a swatch
   * too, and nobody chose them — folding them into the figure above would say
   * a designer made 46 decisions they did not make.
   */
  const fromScript = ordered.filter(
    (g) => g.render?.path === 'swatch' && g.render.colourFrom === 'specified',
  ).length;

  return (
    <section className="grid" data-testid="garment-grid">
      <header className="grid__head">
        <span className="grid__count" data-testid="grid-count">
          {/* STRUCTURAL. This is the length of the array below, so it cannot
              disagree with what is rendered. */}
          <b>{ordered.length}</b> garment{ordered.length === 1 ? '' : 's'}
          {' · '}
          <span data-testid="grid-filled">{filled} generated</span>
          {physicalItems === ordered.length ? null : (
            <>
              {' · '}
              {/* SEPARATE, and it says what it counts. */}
              <span data-testid="grid-physical-items">{physicalItems} physical items</span>
            </>
          )}
          {' · '}
          <span data-testid="grid-from-colour">
            {fromChosen} of {ordered.length} from a chosen colour
          </span>
          {fromScript === 0 ? null : (
            <>
              {' · '}
              <span data-testid="grid-from-script">
                {fromScript} from the script&apos;s
              </span>
            </>
          )}
        </span>
        {/*
          ── BOTH HALVES OF THE COMPARISON ──

          Sixteen clicks feel like sixteen small decisions precisely because
          nobody sums them. Summed here, beside what is left, so the decision
          is made with the total visible rather than at the boundary where a
          ceiling refuses.
        */}
        <span className="grid__cost" data-testid="grid-cost">
          {fillQuote === null ? 'cost unknown' : `~${fillQuote}`} to fill the rest
          {' · '}{remaining ?? 'unknown'} remaining
        </span>
      </header>

      <ul className="grid__cells">
        {ordered.map((g) => {
          const image = imageFor(g.unit);
          /*
           * THE WORD PATH CARRIES THE MARK, HERE AND ON THE RECORD. The
           * degraded path is the marked one on both screens — one fact, one
           * meaning. Quiet rather than a badge, because at 89% a badge is
           * noise; the proportion is on the header instead.
           */
          const wordPath = g.render?.path === 'word';
          /*
           * The control's name, built ONCE for the title and the aria-label.
           * `unit` and `label` are the same word for an ordinary garment and
           * differ on a collective, so the unit is named only when it adds
           * something — a reader hearing "Open boots, left boot" learns which
           * of the two cells this is, and "Open boots, boots" would be noise.
           */
          const opens = g.unit === g.label
            ? `Open ${g.label} — prompt, record and provenance`
            : `Open ${g.label}, ${g.unit} — prompt, record and provenance`;
          return (
            <li
              key={g.unit}
              className={`grid__cell${wordPath ? ' grid__cell--word' : ''}`}
              data-testid="grid-cell"
              data-item={g.unit}
              data-label={g.label}
              data-kind={g.kind}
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
                  onClick={() => onGenerate(g.unit)}
                >
                  <span className="grid__empty-mark" aria-hidden="true">+</span>
                  <span className="grid__empty-label">
                    {busy === g.unit ? 'Generating…' : 'generate'}
                  </span>
                  {/* THE PRICE, ON THE BUTTON. Unknown renders as unknown —
                      never as a number, and never absent. */}
                  <span className="grid__empty-price" data-testid="grid-price">
                    {busy === g.unit
                      ? ''
                      : (g.proposing === true ? quotes?.fresh : quotes?.decided) ?? 'cost unknown'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="grid__open"
                  data-testid="grid-open"
                  onClick={() => onOpen(g.label)}
                  /*
                   * ── ONE STRING, TWO RENDERINGS ──
                   *
                   * The image's alt was `g.unit` and the title was `g.label`,
                   * and the alt IS the button's accessible name because the
                   * button has no visible text. So a screen reader announced
                   * the renderable unit where a sighted reader saw "the
                   * designer's own phrasing" — two different claims about one
                   * control, and nobody sighted would ever notice.
                   *
                   * They coincide for an ordinary garment, where `units` is
                   * just `[item]`, and come apart on a COLLECTIVE, which is
                   * the case that splits into several cells. So the divergence
                   * was invisible on the common path and live on the one the
                   * grid exists to handle.
                   *
                   * Built once and used for both, so a future edit cannot move
                   * one without the other.
                   */
                  title={opens}
                  aria-label={opens}
                >
                  {/* DECORATIVE, now the button carries its own name. Exposing
                      it too would announce the control twice — the treatment
                      EmbroideryStudio's garment buttons already use. */}
                  <img
                    className="grid__img"
                    data-testid="grid-img"
                    src={`/api/images/${image.id}`}
                    alt=""
                    aria-hidden="true"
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
                onClick={() => onOpen(g.label)}
                title={`Open ${g.label} — prompt, record and provenance`}
              >
                {g.label}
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
                {/*
                  THE ENTRY'S SHAPE, WHERE IT IS NOT ONE GARMENT. A disjunction
                  is drawn as its first alternative — a default, not a decision
                  — so the cell says which alternatives exist rather than
                  presenting the choice as settled.
                */}
                {/*
                  ── STATES, ON THE CELL ──

                  The grid stays ONE CELL PER GARMENT: sixteen garments in four
                  states is not sixty-four cells, because most garments have one
                  state and a wall of sixty-four thumbnails is not read. The
                  states live in the detail; this says how many there are.
                */}
                {g.states.length === 0 ? null : (
                  <span className="grid__states" data-testid="grid-states">
                    {g.states.length + 1} states ·{' '}
                    {1 + g.states.reduce((m, st) => m + Math.max(1, st.multiples), 0)} items
                  </span>
                )}
                {g.kind === 'disjunction' ? (
                  <span className="grid__shape" data-testid="grid-shape" data-shape="disjunction">
                    or {g.alternatives.slice(1).join(', ')}
                  </span>
                ) : g.kind === 'collective' ? (
                  <span className="grid__shape" data-testid="grid-shape" data-shape="collective">
                    {g.ordinal + 1} of an outfit
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>

      {/*
        ── WHAT COULD NOT BE DRAWN, LISTED RATHER THAN DROPPED ──

        A hedge ("furnace manual or tools?") and a non-garment ("bedroom
        blankets") have no unit, so they have no cell. Hiding them would make
        the wardrobe look complete while the record holds entries nobody
        resolved — and a garment silently missing is the failure this feature
        exists to prevent. They are named, with why.
      */}
      {undrawable.length === 0 ? null : (
        <div className="grid__undrawable" data-testid="grid-undrawable">
          <p className="grid__undrawable-head">
            {undrawable.length} entr{undrawable.length === 1 ? 'y' : 'ies'} in the record
            {' '}cannot be drawn as a garment. Nothing has been dropped — they are here,
            {' '}and they need a person.
          </p>
          <ul className="grid__undrawable-list">
            {undrawable.map((g) => (
              <li key={g.item} data-testid="grid-undrawable-item" data-kind={g.atomic?.kind}>
                <b>{g.item}</b>
                {' — '}
                {g.atomic?.kind === 'hedge'
                  ? 'the breakdown was not sure this is a garment'
                  : 'the record holds this, and it is not something worn'}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
