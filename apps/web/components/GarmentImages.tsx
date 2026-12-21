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

import { useCallback, useEffect, useId, useState } from 'react';

import { GarmentGrid } from './GarmentGrid';
import { PromptPoints } from './PromptPoints';
import { garmentPointNotes, readGarmentPoints, type GarmentPointsPreview } from '../lib/garment-points';
import { anyPointProblem, changedByHand, changedPointsLine, pointEdits, refusedPointOf } from '../lib/prompt-points';

export interface GarmentImage {
  id: string;
  costumeKey: string;
  /** Null on a costume-scope image, which is not of an item. */
  item: string | null;
  prompt: string;
  /**
   * WHO WROTE THE PROMPT.
   *
   * `user_edited` means the costume record no longer describes this image. The
   * screen says so rather than leaving a user to infer it from a picture that
   * does not match what they read.
   */
  promptSource?: 'generated' | 'user_edited';
  /**
   * WHICH OF THE PROMPT'S POINTS A PERSON CHANGED before it was drawn (0239): `garment`, `script`, `chosen`,
   * `state`. Empty when none was — or when the whole prompt was written by hand, which `promptSource` says.
   */
  pointsChanged?: string[];
  /**
   * HOW THE COLOUR GOT INTO THIS PICTURE.
   *
   * `swatch` — a flat colour was posted with the request and the garment was
   * rendered from it. `word` — the colour was named in the prompt. Measured
   * over five colours, the two land at mean dE 7.62 and 41.76, and they
   * produce pictures that look equally finished.
   *
   * Undefined/null means the image predates the swatch path, which is a real
   * answer and deliberately not backfilled to 'word'.
   */
  renderPath?: 'swatch' | 'word' | null;
  /** The colour actually drawn. Null on the word path. */
  swatchHex?: string | null;
  /**
   * WHICH CONDITION STATE THIS IS A PICTURE OF.
   *
   * Null or absent is the GARMENT ITSELF — every image made before states
   * existed, and the one the costume rate already covers. A state image filed
   * under the garment would put the bloodied coat forward as the coat, which is
   * the merge a condition state exists to prevent, so every lookup that means
   * "this garment's image" filters on it.
   */
  stateName?: string | null;
  scope?: 'garment' | 'costume';
  /**
   * HOW MANY GARMENTS THE PLATE WAS ASKED FOR. Null on a garment image.
   *
   * Shown beside a costume plate so "whole" is checkable rather than asserted:
   * a reader counts the frame against it. If it ever renders fewer, the word
   * comes off the feature rather than the garments coming out of the count.
   */
  garmentCount?: number | null;
  /**
   * WHICH GARMENTS, in the order the prompt numbered them. Null on a garment
   * image, whose one item is already in `item`.
   *
   * The count alone does not make a plate checkable. Counting twelve shapes
   * against a caption saying twelve establishes nothing about whether they are
   * the twelve that were asked for — and the one invention found by scoring
   * eight plates was twelve rendered against eleven listed, which is only
   * findable by reading the list.
   */
  garments?: string[] | null;
  costUsd: number | null;
  createdAt: string;
}


/** The database's cap on a stored prompt. */
export const PROMPT_MAX = 4000;

/** A garment's points as the panel holds them: not read yet, being read, read, or refused. */
export type PointsState =
  | { kind: 'loading' }
  | { kind: 'read'; preview: GarmentPointsPreview }
  | { kind: 'error'; message: string };

/** What a refused draw says about the points: which one, and whether the list is out of date. */
export interface PointsAnswer { point: { key: string; message: string } | null; stale: boolean }

/** The names of the changed points, as the points list labels them. */
const POINT_NAMES: Record<string, string> = {
  garment: 'the garment', script: 'what the script says', chosen: 'our choice', state: 'the condition',
};

/**
 * The server's cost fit. See apps/api/src/images/estimate.ts.
 *
 * Nothing here invents a price. Three hardcoded strings used to — `~$0.006` on
 * two buttons and in one sentence — and the whole-costume plate costs $0.0083,
 * so all three read 26% to 30% low on the requests where it matters. Scene
 * analysis already took its figure from the server; images were the last place
 * quoting a literal.
 */
/**
 * THE QUOTES THE SERVER RENDERED. NOTHING HERE COMPUTES A PRICE.
 *
 * ── WHY THERE IS NO ARITHMETIC IN THIS FILE ──
 *
 * There used to be. This component re-implemented the cost model — the one with
 * residual zero over fourteen observations — so the exact figure stopped one
 * layer short of the screen and the number a user read came from a second copy
 * that could drift from it. A review found the server function had no caller at
 * all.
 *
 * Coefficients invite that copy back. Strings do not: there is nothing left to
 * compute, so there is nothing to keep in step. If a quote is wrong now, it is
 * wrong in exactly one place.
 *
 * `apps/web/tests/no-second-price-model.spec.ts` fails if arithmetic reappears
 * here.
 */
export interface Quotes {
  /** A garment with no chosen attributes: generating proposes first. */
  fresh: string;
  /** A garment that already has them. */
  decided: string;
  /** No attribute block at all — today's behaviour for a bare garment. */
  bare: string;
}

/** UNKNOWN rather than a literal. A missing quote must not become a number. */
const UNKNOWN = 'cost UNKNOWN';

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
  image, item, onGenerate, busy, points, onOpenEditor, quotes, proposal,
}: {
  image: GarmentImage | null;
  item: string;
  /**
   * Draw it, with the points a person changed (by key; none to use the suggested points). Answers which point
   * the API refused, if one was, so the field can say so.
   */
  onGenerate: (points: { key: string; text: string }[]) => Promise<PointsAnswer>;
  busy: boolean;
  /** The prompt's points, read from the server when the editor opens. Undefined until asked for. */
  points: PointsState | undefined;
  /** Fired when the editor is opened, so the points can be fetched then. */
  onOpenEditor: () => void;
  /** The server's rendered quotes. Null renders UNKNOWN, never a literal. */
  quotes: Quotes | null;
  /** Whether generating this garment will propose attributes first. */
  proposal: { proposing: number };
}): React.ReactElement {
  /*
   * WHAT A PERSON TYPED, BY POINT KEY (sir, 20 December; 0239). A key that is absent is a point left as suggested,
   * which is NOT the same as an empty one: an emptied point is refused rather than quietly sent as the suggestion.
   */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [refused, setRefused] = useState<{ key: string; message: string } | null>(null);
  const idBase = useId();
  const read = points?.kind === 'read' ? points.preview : null;
  const edits = read === null ? [] : pointEdits(read.points, drafts);
  const blocked = read !== null && anyPointProblem(read.points, drafts, read.pointMax);
  const setDraft = (key: string, text: string | null): void => {
    if (refused?.key === key) setRefused(null);
    setDrafts((now) => {
      const next = { ...now };
      if (text === null) delete next[key]; else next[key] = text;
      return next;
    });
  };

  return (
    <div className="garment" data-testid="garment-image">
      {image === null ? (
        <>
          <details
            className="panel__raw" data-testid="prompt-editor"
            onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) onOpenEditor(); }}
          >
            <summary>What we will ask for — see and change the points</summary>
            {/*
              THE POINTS THE PROMPT IS BUILT FROM. Read from the server, which builds them from the costume record and
              puts them inside its own fixed words; a changed point is sent by its key and stored with the image.
            */}
            {points === undefined || points.kind === 'loading' ? (
              <p className="generator__hint" role="status">Reading the points…</p>
            ) : points.kind === 'error' ? (
              <p className="sheet-bar__merge-error" role="alert">{points.message}</p>
            ) : (
              <>
                <p className="generator__hint">
                  Built from the costume record — no model wrote these points. Change any point, then generate.
                </p>
                <PromptPoints
                  points={points.preview.points}
                  drafts={drafts}
                  pointMax={points.preview.pointMax}
                  onChange={setDraft}
                  disabled={busy}
                  refused={refused}
                  idBase={idBase}
                  label={`The prompt’s points for ${item}`}
                />
                {garmentPointNotes(points.preview).map((line) => (
                  <p key={line} className="generator__hint">{line}</p>
                ))}
                <p className="generator__hint" data-testid="prompt-count">
                  {blocked ? 'A point above needs fixing before you generate.'
                    : edits.length > 0 ? changedPointsLine(edits.length) : 'Uses the suggested points.'}
                </p>
              </>
            )}
          </details>
          <button
            type="button"
            className="button button--ghost"
            data-testid="garment-generate"
            disabled={busy || blocked}
            onClick={() => {
              setRefused(null);
              void onGenerate(edits).then((answer) => { if (answer.point !== null) setRefused(answer.point); });
            }}
          >
            {busy ? 'Generating…' : `Generate reference · ${
              proposal.proposing > 0 ? (quotes?.fresh ?? UNKNOWN) : (quotes?.decided ?? UNKNOWN)
            }${proposal.proposing > 0 ? ' · proposes attributes first' : ''}`}
          </button>
        </>
      ) : (
        <figure className="garment__figure">
          <img
            className="garment__img"
            src={`/api/images/${image.id}`}
            alt={`Reference image for ${image.item ?? 'this costume'}`}
            data-testid="garment-img"
          />
          {/*
            THE BOUNDARY, STATED POSITIVELY. Named sets on both sides — not a
            disclaimer, and not the prompt alone.
          */}
          <figcaption className="garment__caption" data-testid="garment-caption">
            <span className="garment__from-script">
              From the script: <b>{image.item ?? 'the whole costume'}</b>.
            </span>
            {' '}
            <span className="garment__invented">
              {RENDERER_CHOSE} were chosen by the renderer, not by the script.
            </span>
          </figcaption>
          {/*
            WHEN A PROMPT WAS EDITED, THE RECORD NO LONGER DESCRIBES THE IMAGE.

            Said outright, beside the picture, rather than left to be inferred
            from an image that does not match the record above it. This is the
            one thing a summary of the record cannot tell you, which is why the
            record is labelled as the record and this sits here.
          */}
          {image.promptSource === 'user_edited' ? (
            (image.pointsChanged ?? []).length > 0 ? (
              <p className="garment__edited" data-testid="prompt-was-edited" data-points={(image.pointsChanged ?? []).join(' ')}>
                <b>{changedByHand((image.pointsChanged ?? []).length)}</b>: {(image.pointsChanged ?? []).map((k) => POINT_NAMES[k] ?? k).join(', ')}.
                The costume record above does not describe this image on {(image.pointsChanged ?? []).length === 1 ? 'that point' : 'those points'} — the text below does.
              </p>
            ) : (
              <p className="garment__edited" data-testid="prompt-was-edited">
                This prompt was <b>edited by hand</b>. The costume record above does not describe
                this image — the text below does.
              </p>
            )
          ) : null}
          {/*
            ── WHICH OF THE TWO RENDERS THIS IS ──

            The question somebody asks of a picture nobody remembers making:
            is this the accurate one or the word one? They look equally
            finished, so nothing about the image itself answers it.

            NOT a dE and not a lecture. Which path, and the colour if there
            was one. The `render_path` column was write-only until this — a
            column nothing reads is how a stale reference survives unnoticed.
          */}
          {image.renderPath === 'swatch' ? (
            <p className="garment__render" data-testid="image-render-path" data-path="swatch">
              <span
                className="palette__chip"
                style={{ background: image.swatchHex ?? 'var(--inset)' }}
                aria-hidden="true"
              />
              Rendered <b>from this colour</b>{image.swatchHex === null || image.swatchHex === undefined ? '' : ` (${image.swatchHex})`}.
            </p>
          ) : image.renderPath === 'word' ? (
            <p className="garment__render" data-testid="image-render-path" data-path="word">
              Colour <b>named in words</b>, not rendered from a colour.
            </p>
          ) : (
            /* NULL is its own answer: generated before this was recorded. */
            <p className="garment__render is-unknown" data-testid="image-render-path" data-path="unknown">
              Generated before we recorded how the colour was supplied.
            </p>
          )}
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
  scriptId, costumeKey, items, initial, costumeQuote, fillQuote = null, remaining = null,
}: {
  scriptId: string;
  costumeKey: string;
  /**
   * `chosen` is here because the QUOTE depends on it: a garment with no chosen
   * attributes is proposed for before it is rendered, and the button has to
   * say so. `null` is "nobody has proposed"; `[]` is "a designer cleared it",
   * and only the first costs anything.
   */
  /** The server's rendered quote for a whole-costume plate of THIS costume. */
  costumeQuote?: string | null;
  items: {
    item: string; layer?: string; chosen?: { word: string }[] | null;
    /** From the script. A garment with these gets a block whether or not it
        has a chosen value — see `hasBlock` below. */
    specified?: { word: string }[];
    /**
     * How this garment's colour will reach the model. Decided by the server —
     * the hex resolution is server-side, and a client recomputing it would be
     * a second copy of the decision.
     */
    render?: {
      path: 'swatch' | 'word';
      hex: string | null;
      colourWord: string | null;
      /** Whose colour it is. The grid's header must not call the writer's ours. */
      colourFrom?: 'chosen' | 'specified' | null;
    };
    /** EXTRA condition states — each a distinct physical garment. */
    states?: { stateName: string; multiples: number; note: string | null }[];
    /** The renderable units this entry resolves to. See packages/llm/atomic. */
    atomic?: {
      kind: 'single' | 'disjunction' | 'conjunction' | 'collective' | 'hedge' | 'not-clothing';
      units: string[];
      alternatives: string[];
    };
  }[];
  /** Summed per garment on the server, using each garment's own path. */
  fillQuote?: string | null;
  /** What is left under this costume's ceiling. */
  remaining?: string | null;
  /**
   * THE IMAGES, OR `null` FOR "NOT READ YET" — three states, not two.
   *
   * It was `GarmentImage[]`, and the parent passed `images ?? []`. So "the
   * fetch has not come back" and "this costume has no images" arrived here as
   * the same value, and the panel rendered the second while the first was true:
   * `0 generated`, empty cells, and a button offering to buy pictures that
   * already exist.
   */
  initial: GarmentImage[] | null;
}): React.ReactElement {
  /**
   * ── WHY THIS IS NOT `useState(initial)` ──
   *
   * It was, and that is the whole of CI run 61 and run 67.
   *
   * `useState` takes its argument on the FIRST render and ignores it forever
   * after. The parent renders this panel immediately and fills `initial` in
   * later, from a fetch — so whenever the panel mounted before that fetch
   * resolved, it captured the empty list and kept it. Not briefly: for the
   * lifetime of the component. No timeout could recover it, which is why a
   * 15-second assertion still failed.
   *
   * It looked like a flake because it is a RACE THAT LATCHES: on a fast machine
   * the fetch usually wins, on a loaded CI runner it sometimes does not, and
   * the losing case is permanent rather than slow.
   *
   * ADOPT-ONCE rather than sync-always. The parent recomputes `initial` with an
   * inline `.filter(...)` on every render, so an effect that copied it each
   * time would discard images this panel appended after generating one. Taking
   * the first list that actually arrives fixes the latch without introducing
   * that.
   */
  const [images, setImages] = useState<GarmentImage[] | null>(initial);
  useEffect(() => {
    if (initial === null) return;
    setImages((current) => (current === null ? initial : current));
  }, [initial]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /**
   * The server's generated prompt per item, fetched when an editor opens.
   *
   * Lazily, because it is text nobody reads unless they intend to edit it —
   * attaching it to every garment on the costume response would add roughly
   * 283KB to a page that currently ships 151KB. And from the SERVER, because
   * rebuilding the template here would be a second copy of the one thing this
   * feature must not have two of.
   */
  const [prompts, setPrompts] = useState<Record<string, PointsState>>({});
  /** The server's cost fit. Null until read, and null renders UNKNOWN. */
  const [quotes, setQuotes] = useState<Quotes | null>(null);
  /** Which garment's detail is open. Null is the grid alone. */
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void fetch(`/api/scripts/${scriptId}/images`)
      .then((r) => (r.ok
        ? r.json() as Promise<{ quotes?: { garment?: Quotes } }>
        : Promise.reject(new Error())))
      .then((b) => {
        if (!live) return;
        if (b.quotes?.garment !== undefined) setQuotes(b.quotes.garment);
      })
      // A failed read leaves the quote UNKNOWN rather than falling back to a
      // literal, which is the thing being removed.
      .catch(() => { if (live) setQuotes(null); });
    return () => { live = false; };
  }, [scriptId]);

  /** Sentinel for the whole-costume request, which names no item. */
  const WHOLE = '\u0000whole';

  /*
   * SPLIT BY SCOPE, and the two are never added together.
   *
   * Seven garment images plus one costume image is not "eight garments have
   * images" — they count different things. Any surface showing a number here
   * says which.
   */
  /*
   * HOW MANY GARMENTS WILL BE PROPOSED FOR. `null` chosen is "nobody has been
   * here"; `[]` is a designer having cleared it, which costs nothing to keep.
   */
  const needProposal = items.filter((i) => i.chosen === null || i.chosen === undefined).length;

  /* Whether the prompt will carry an attribute block, which changes the token
     count and therefore the quote. Any garment with a chosen value puts one in. */

  /**
   * LOADED, WHICH IS NOT THE SAME AS EMPTY.
   *
   * Every derivation below reads `loadedImages`; the panel refuses to render
   * its counts and controls at all while `images` is null, further down. A `??
   * []` here instead would put the two states back together and re-create the
   * defect one line lower.
   */
  const loadedImages = images ?? [];

  const wholeImage = loadedImages.find((i) => i.scope === 'costume') ?? null;
  /**
   * ── THE GARMENTS' OWN IMAGES, WITHOUT THEIR STATES ──
   *
   * A state image is a picture of a SECOND PHYSICAL GARMENT. The grid shows one
   * cell per garment, so letting a state image match here would put the
   * bloodied coat in the coat's cell — and whichever came back last would win,
   * silently, with the cell's caption naming the garment either way.
   *
   * Same filter as `/budget`'s "which garments already have an image", and for
   * the same reason.
   */
  const garmentImages = loadedImages.filter(
    (i) => i.scope !== 'costume' && (i.stateName ?? null) === null,
  );
  /**
   * Every state's CURRENT image, keyed by item and state.
   *
   * NEWEST BY DATE, not first in the array — the same rule `GarmentGrid`
   * documents, for the same reason. The server returns newest-first but a
   * client-side generation APPENDS, so taking the first match would keep
   * rendering the previous picture after a regeneration. That is the "list you
   * did not sort" shape, and it fails silently.
   */
  /*
   * ONE FUNCTION, BOTH SIDES. This map was built with one separator and read
   * with another - a stray control byte, invisible in a diff - so every lookup
   * missed and every state read as "not generated" however many times it had
   * been rendered. Nothing errored. A key built in two places is a key that can
   * be built two ways, so it is built in one.
   *
   * The separator is a unit separator rather than a space because a garment
   * name contains spaces: `felt hat` + `bloodied` and `felt` + `hat bloodied`
   * would otherwise collide.
   */
  const stateKey = (item: string, state: string): string => `${item}\u001f${state}`;
  const stateImages = new Map<string, GarmentImage>();
  for (const image of loadedImages) {
    if (image.scope === 'costume' || image.item === null) continue;
    const state = image.stateName ?? null;
    if (state === null) continue;
    const key = stateKey(image.item, state);
    const best = stateImages.get(key);
    if (best === undefined || image.createdAt > best.createdAt) stateImages.set(key, image);
  }

  const generateWhole = useCallback(async () => {
    setBusy(WHOLE);
    setNotice(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/images`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ costumeKey, scope: 'costume' }),
      });
      const body = await response.json().catch(() => ({})) as
        { message?: unknown; error?: unknown } & Partial<GarmentImage>;
      if (!response.ok) {
        setNotice(typeof body.message === 'string' ? body.message
          : typeof body.error === 'string' ? body.error : `refused (${response.status})`);
        return;
      }
      // `?? []` is correct HERE and nowhere else: a generation that lands
      // before the read is a real image, and dropping it would lose the thing
      // the user just paid for.
      setImages((prev) => [...(prev ?? []), body as GarmentImage]);
    } catch {
      setNotice('The request did not complete. Nothing has been charged that the spend '
        + 'meter does not show.');
    } finally {
      setBusy(null);
    }
  }, [scriptId, costumeKey, WHOLE]);

  /**
   * The editor's key. `item` for the garment, `item state` for one of its
   * states — because they are different prompts and a shared key would show a
   * user the text for the other one.
   */
  const promptKey = (item: string, stateName: string | null): string => (
    stateName === null ? item : `${item} ${stateName}`
  );

  const loadPrompt = useCallback(async (item: string, stateName: string | null = null, again = false) => {
    const key = stateName === null ? item : `${item} ${stateName}`;
    if (!again && prompts[key] !== undefined && prompts[key].kind !== 'error') return;
    setPrompts((p) => ({ ...p, [key]: { kind: 'loading' } }));
    // A failed read says so in the editor; it never falls back to a locally rebuilt template.
    const read = await readGarmentPoints(scriptId, costumeKey, item, stateName);
    setPrompts((p) => ({ ...p, [key]: read.ok ? { kind: 'read', preview: read.preview } : { kind: 'error', message: read.error } }));
  }, [scriptId, costumeKey, prompts]);

  const generate = useCallback(async (
    item: string, points: { key: string; text: string }[] = [], stateName: string | null = null,
  ): Promise<PointsAnswer> => {
    setBusy(stateName === null ? item : `${item} ${stateName}`);
    setNotice(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/images`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        /*
         * `points` carries only the points a person changed, by key, and is
         * omitted entirely when none was. Sending the suggested points back
         * would record every image as user_edited and destroy the distinction
         * the column exists for — the server decides provenance from whether a
         * changed point arrived.
         *
         * `stateName` is omitted the same way, so a request for the garment
         * itself is byte-identical to what it was before states existed.
         */
        body: JSON.stringify({
          costumeKey,
          item,
          ...(points.length === 0 ? {} : { points }),
          ...(stateName === null ? {} : { stateName }),
        }),
      });
      const body = await response.json().catch(() => ({})) as
        { message?: unknown; error?: unknown } & Partial<GarmentImage>;
      if (!response.ok) {
        // The server's own wording. A ceiling refusal already carries the
        // figures; inventing a friendlier sentence would drop them.
        setNotice(typeof body.message === 'string' ? body.message
          : typeof body.error === 'string' ? body.error
            : `refused (${response.status})`);
        // The points changed under the editor (a choice was proposed or cleared): read them again.
        const stale = body.error === 'point_not_on_garment';
        if (stale) void loadPrompt(item, stateName, true);
        return { point: refusedPointOf(body), stale };
      }
      // `?? []` is correct HERE and nowhere else: a generation that lands
      // before the read comes back is a real image, and dropping it would
      // lose the thing the user just paid for.
      setImages((current) => [...(current ?? []), body as GarmentImage]);
      return { point: null, stale: false };
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      return { point: null, stale: false };
    } finally {
      setBusy(null);
    }
  }, [scriptId, costumeKey, loadPrompt]);

  return (
    <section className="panel" data-testid="garment-images">
      <div className="panel__eyebrow">GARMENT REFERENCES · GENERATED</div>
      <h2 className="panel__headline">One image per garment</h2>
      <p className="panel__detail">
        Per garment rather than per costume. Each is about{' '}
        <b>{quotes?.bare ?? UNKNOWN}</b> at the tier we
        measured — low scored identically to medium on a flat garment and costs an eighth,
        so a whole feature is about $3 rather than $24. Ceilings stop a runaway at $1.50 a
        costume and $30 a script.
      </p>

      {notice !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="garment-error">{notice}</p>
      ) : null}

      {/*
        ── NOT READ YET IS ITS OWN STATE, AND IT SAYS SO ──

        Everything below counts images: `0 generated`, empty cells, a price for
        filling the rest. Every one of those figures is a CLAIM, and rendering
        them before the read comes back states the claim for a costume nobody
        has looked at yet — which for a costume that already has pictures is
        simply false, and expensive: the reader's next move is to press
        Generate.

        The same rule the rest of this product follows. A failed or pending
        read is never rendered as a finding.
      */}
      {images === null ? (
        <p className="panel__detail" data-testid="garment-images-loading">
          Reading what has already been generated…
        </p>
      ) : (
      <>
      {/*
        THE WHOLE COSTUME — every garment in one plate.

        Its own action, above the per-garment list, because it is a different
        request rather than a variant of one of them. The count is on the
        button before generating and on the image afterwards, so what was
        asked for and what came back are both legible.
      */}
      <div className="garment__whole" data-testid="whole-costume">
        {wholeImage === null ? (
          <button
            type="button"
            className="button button--sm"
            data-testid="whole-costume-generate"
            disabled={busy !== null || items.length === 0}
            onClick={() => { void generateWhole(); }}
            title="One plate containing every garment in this costume."
          >
            {busy === WHOLE
              ? 'Generating…'
              /*
                NOT A FLAT FIGURE, because it is not flat.
                Measured over 8 plates spanning 2 to 21 garments: $0.0670 for
                93 garments, $0.0083 a plate against the $0.0064 a per-garment
                image costs — the prompt enumerates every garment, so input
                tokens rise with the count. Quoting the per-garment number here
                would under-report by about 30% on exactly the costumes where
                it matters most, and an estimate that reads low is worse than
                no estimate.
              */
              : `Generate the whole costume · all ${items.length} garments · ${
                costumeQuote ?? UNKNOWN
              }`}
          </button>
        ) : (
          <figure className="garment__figure">
            {/*
              THE LIST SITS BESIDE THE PLATE, ALWAYS, IN THE SAME VIEW.

              A count is not a check. One of eight scored plates rendered
              twelve garments against a list of eleven — a second tailored
              jacket nobody asked for — and the caption "11 garments" would
              have sat under it looking correct, because the reader had nothing
              to count AGAINST. Counting twelve shapes tells you nothing; the
              question is whether they are THESE things.

              Numbered, with the numbering the prompt used, so object 7 in the
              frame can be checked against line 7 in the list. Not behind a
              `details`: a check nobody opens is a check nobody runs, and this
              one exists because the alternative is re-running a scoring script.

              NOT baked into the image. Asking the renderer for legible
              numerals is another unmeasured lever, and it would put the
              evidence inside the thing being checked.
            */}
            <div className="garment__plate">
              <img
                className="garment__img"
                src={`/api/images/${wholeImage.id}`}
                alt={`Reference plate for the whole costume, ${wholeImage.garmentCount ?? '?'} garments`}
                data-testid="whole-costume-img"
              />
              <div className="garment__asked" data-testid="whole-costume-asked">
                <div className="panel__eyebrow">WHAT WE ASKED FOR</div>
                {wholeImage.garments === undefined || wholeImage.garments === null ? (
                  /*
                    NOT A FALLBACK TO THE CURRENT RECORD.

                    Rendering today's `items` here would caption this plate
                    with a list it may never have been asked for — a look can
                    be re-extracted, and both the membership and the layer
                    order can move. That substitution is precisely the failure
                    the stored list exists to prevent, so an unrecorded list is
                    SAID to be unrecorded.
                  */
                  <p className="summary__unset" data-testid="whole-costume-list-missing">
                    This plate was generated before the list was recorded, so what it was
                    asked for is not known. It cannot be checked; regenerate to make it
                    checkable.
                  </p>
                ) : (
                  <>
                    <p className="panel__detail" data-testid="whole-costume-asked-count">
                      <b>{wholeImage.garments.length} objects</b> requested. Count the plate
                      against this list — a garment here that is not in the frame is a
                      MISS, and an object in the frame that is not here was INVENTED.
                    </p>
                    <ol className="garment__asked-list" data-testid="whole-costume-asked-list">
                      {wholeImage.garments.map((name, i) => (
                        // The key is the name and its position because the
                        // position IS the datum here: line 7 is what a reader
                        // checks object 7 against, and two entries may legally
                        // share a name.
                        <li key={`${i}-${name}`} data-testid="whole-costume-asked-item">{name}</li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            </div>
            <figcaption className="garment__caption" data-testid="whole-costume-caption">
              {/*
                THE COUNT, STATED. `whole` is a claim, and this is the number
                that makes it checkable — count the plate against the list above.
              */}
              <span className="garment__from-script">
                The costume worn in this scene — <b>{wholeImage.garmentCount ?? items.length}
                {' '}garments</b>, every one in the record.
              </span>
              {' '}
              <span className="garment__invented">
                {RENDERER_CHOSE} were chosen by the renderer, not by the script. Their
                arrangement carries no meaning.
              </span>
            </figcaption>
            {wholeImage.promptSource === 'user_edited' ? (
              <p className="garment__edited" data-testid="whole-prompt-was-edited">
                This prompt was <b>edited by hand</b>. The costume record above does not
                describe this image — the text below does.
              </p>
            ) : null}
            {/*
              A PLATE IS ALWAYS THE WORD PATH, and it says so rather than
              leaving a reader to wonder why it has no swatch. One garment, one
              swatch: a sheet has no single colour to attach, and nothing
              afterwards could say which garment a swatch was meant for.
            */}
            {/*
              ── THE PLATE IS THE BROWSE VIEW, NOT THE AUTHORITY ──

              Two pictures of one costume that disagree is the confusion the
              specified/chosen split exists to prevent, one layer up. The plate
              is a single model-drawn image whose completeness is a caption a
              reader checks by counting; the grid's is the array's length. So
              where both exist, this says which one the sourcing list comes
              from.
            */}
            <p className="garment__browse-only" data-testid="plate-not-authority">
              This plate is the <b>browse view</b> — one image, drawn in one pass. The
              grid below is what the sourcing list is built from: one cell per garment,
              each its own image, and a count that cannot disagree with what is shown.
            </p>
            <p className="garment__render" data-testid="whole-render-path"
              data-path={wholeImage.renderPath ?? 'unknown'}
            >
              {wholeImage.renderPath === null || wholeImage.renderPath === undefined
                ? 'Generated before we recorded how the colour was supplied.'
                : 'Colours named in words — a plate carries several garments, so no '
                  + 'single colour can be attached to it.'}
            </p>
            <details className="panel__raw">
              <summary>What we asked for, exactly</summary>
              <p data-testid="whole-costume-prompt">{wholeImage.prompt}</p>
            </details>
          </figure>
        )}
      </div>

      {/*
        ── THE GRID IS THE LIST ──

        Composed here rather than drawn by the model: one cell per garment,
        each its own image from its own prompt and swatch. Completeness is
        structural — the count IS the array length — and regenerating one cell
        cannot touch the others, which is the thing masked editing cannot do
        and the reason this exists.

        It replaces the GALLERY, not the detail. A cell is too small for the
        prompt editor, the record and the provenance, so clicking one opens
        that garment below.
      */}
      <GarmentGrid
        items={items.map((entry) => ({
          item: entry.item,
          layer: entry.layer,
          render: entry.render,
          // Whether generating this one proposes first, which sets its price.
          proposing: entry.chosen === null || entry.chosen === undefined,
          // What a cell can actually draw from this entry. 12.7% are not one
          // garment, and a cell headed "purse or clutch" breaks the count.
          atomic: entry.atomic,
          states: entry.states,
        }))}
        images={garmentImages}
        busy={busy}
        quotes={quotes}
        fillQuote={fillQuote}
        remaining={remaining}
        onGenerate={(item) => { void generate(item); }}
        onOpen={(item) => {
          setOpen(item);
          void loadPrompt(item);
        }}
      />

      {/*
        ── THE DETAIL, FOR ONE GARMENT ──

        Everything a cell has no room for: the prompt editor, the caption, the
        provenance and the render path. Opened from a cell, and only one at a
        time — a page of sixteen open editors is the gallery again.
      */}
      {open === null ? null : (() => {
        const entry = items.find((i) => i.item === open);
        if (entry === undefined) return null;
        return (
          <div className="garment__detail" data-testid="garment-detail">
            <div className="garment__detail-head">
              <div className="garment__name">
                {entry.item}
                {entry.layer !== undefined && entry.layer !== 'unspecified' ? (
                  <span className="history__ref"> · {entry.layer}</span>
                ) : null}
              </div>
              <button
                type="button" className="scene-card__action"
                data-testid="garment-detail-close"
                onClick={() => setOpen(null)}
              >
                close
              </button>
            </div>
            <GarmentImageCard
              image={garmentImages.find((i) => i.item === entry.item) ?? null}
              item={entry.item}
              proposal={{
                // Only THIS garment is proposed for on a per-garment request.
                proposing: entry.chosen === null || entry.chosen === undefined ? 1 : 0,
              }}
              busy={busy === entry.item}
              points={prompts[promptKey(entry.item, null)]}
              quotes={quotes}
              onOpenEditor={() => { void loadPrompt(entry.item); }}
              onGenerate={(points) => generate(entry.item, points)}
            />

            {/*
              ── ONE IMAGE PER CONDITION STATE, IN THE DETAIL ──

              In the detail rather than the grid, deliberately: the grid is one
              cell per garment, and putting states there would make sixteen
              garments with four states each into sixty-four cells — which is
              the gallery the grid replaced. The cell says how many states
              there are; this is where they are.

              ON DEMAND, like everything else here. A state nobody has
              generated is an empty frame and not a charge, so an unstated
              state costs nothing.
            */}
            {(entry.states ?? []).length === 0 ? null : (
              <div className="garment__states" data-testid="garment-state-images">
                <p className="panel__detail">
                  Each of these is a <b>distinct physical garment</b> — a second
                  thing to source, and a second thing to photograph. Generating one
                  costs the same as the garment itself and neither replaces the other.
                </p>
                {(entry.states ?? []).map((s) => (
                  <div
                    key={s.stateName}
                    className="garment__state"
                    data-testid="garment-state-image"
                    data-state={s.stateName}
                  >
                    <div className="garment__name">
                      {entry.item} · <b>{s.stateName}</b>
                      {s.multiples > 1 ? (
                        <span className="history__ref"> · ×{s.multiples}</span>
                      ) : null}
                    </div>
                    <GarmentImageCard
                      /*
                        KEYED ON THE STATE, never on the item alone. Matching on
                        the item here would show the garment's own picture under
                        every state's heading — a caption claiming something the
                        image does not show, which is the whole reason a state
                        gets its own image.
                      */
                      image={stateImages.get(stateKey(entry.item, s.stateName)) ?? null}
                      item={`${entry.item} (${s.stateName})`}
                      proposal={{
                        /*
                          ZERO. The choice belongs to the garment record and is
                          shared across every state — a bloodied navy coat is
                          still navy — so a state image never proposes, and
                          quoting a proposal here would overstate it.
                        */
                        proposing: 0,
                      }}
                      busy={busy === `${entry.item} ${s.stateName}`}
                      points={prompts[promptKey(entry.item, s.stateName)]}
                      quotes={quotes}
                      onOpenEditor={() => { void loadPrompt(entry.item, s.stateName); }}
                      onGenerate={(points) => generate(entry.item, points, s.stateName)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}
      </>
      )}
    </section>
  );
}
