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

import { useCallback, useEffect, useState } from 'react';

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

/**
 * WHAT PROPOSING COSTS. Arithmetic, not observation — the server says so.
 *
 * The generate button spends on TWO things now: it proposes a garment's
 * attributes when it has none, then renders. A quote naming only the image is
 * a figure a user budgets against and is wrong, which is the same defect the
 * hardcoded `~$0.006` was, arriving through a different door.
 */
export interface ProposalFit {
  perCallUsd: number;
  perGarmentUsd: number;
  measured: boolean;
}

/** The database's cap, restated so the field can stop you before the request. */
export const PROMPT_MAX = 4000;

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
 * The server's price table and token model. See apps/api/src/images/estimate.ts.
 *
 * TWO OBJECTS, NOT ONE, because they carry different kinds of claim. The price
 * is exact — zero residual over fourteen images. The token count is an
 * estimate, and it carries the conditions it was measured under so a quote can
 * say when it is standing on one observation instead of nine.
 */
export interface ImagePrice {
  inputUsdPerToken: number; outputUsdPerToken: number; outputTokens: number;
}
export interface TokenModel {
  promptVersion: string;
  plate: { base: number; perGarment: number; worstResidualTokens: number; observations: number };
  garment: { base: number; observations: number };
  block: { platePerGarment: number; garmentFlat: number; observations: number };
}

/**
 * A band, not a point: a single number with no error is how the last one was
 * believed.
 *
 * `hasBlock` is REQUIRED. Defaulting it would let a screen quote the no-block
 * figure for a block-carrying request without deciding to — which is exactly
 * how the previous quote came to read 21% low with nothing saying so.
 *
 * `proposing` is how many garments in this request have NO chosen attributes
 * yet. Generating proposes for those first, so the quote covers both steps.
 */
export function quote(
  price: ImagePrice | null,
  model: TokenModel | null,
  input: { scope: 'garment' | 'costume'; garments: number; hasBlock: boolean },
  proposal?: { fit: ProposalFit | null; proposing: number; hasBlock?: boolean },
): string {
  if (price === null || model === null) return 'cost UNKNOWN';
  const n = Math.max(1, input.garments);
  let tokens = input.scope === 'costume'
    ? model.plate.base + model.plate.perGarment * n
    : model.garment.base;
  if (input.hasBlock) {
    tokens += input.scope === 'costume' ? model.block.platePerGarment * n : model.block.garmentFlat;
  }
  const priceOf = (t: number) =>
    price.outputTokens * price.outputUsdPerToken + Math.max(0, t) * price.inputUsdPerToken;

  let usd = priceOf(tokens);
  const proposing = proposal?.proposing ?? 0;
  if (proposing > 0) {
    // UNKNOWN, not skipped: a proposal is about to be paid for, and quoting
    // only the image half would be low by exactly the amount nobody was told.
    if (proposal?.fit == null) return 'cost UNKNOWN';
    usd += proposal.fit.perCallUsd + proposal.fit.perGarmentUsd * proposing;
  }
  const slack = model.plate.worstResidualTokens + (input.hasBlock ? 0.25 * tokens : 0);
  const lo = usd - (priceOf(tokens) - priceOf(tokens - slack));
  const hi = usd + (priceOf(tokens + slack) - priceOf(tokens));
  /*
   * A THINLY-MEASURED QUOTE SAYS SO. The block rests on one observation, and a
   * figure standing on one point should not read like one standing on nine.
   */
  const mark = input.hasBlock && model.block.observations < 3 ? ' (est.)' : '';
  return `~$${lo.toFixed(4)}\u2013$${hi.toFixed(4)}${mark}`;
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
  image, item, onGenerate, busy, generatedPrompt, onOpenEditor, price, model, proposal,
}: {
  image: GarmentImage | null;
  item: string;
  /** The prompt to send, or undefined to use the generated one. */
  onGenerate: (prompt?: string) => void;
  busy: boolean;
  /** What the record would produce, shown so an edit starts from it. */
  /** What the record would produce. Empty until fetched — see the panel. */
  generatedPrompt: string;
  /** Fired when the editor is opened, so the prompt can be fetched then. */
  onOpenEditor: () => void;
  /** The server's price table and token model. Null renders UNKNOWN. */
  price: ImagePrice | null;
  model: TokenModel | null;
  /** What proposing costs, whether this request proposes, and whether the
      prompt will carry an attribute block. */
  proposal: { fit: ProposalFit | null; proposing: number; hasBlock: boolean };
}): React.ReactElement {
  /*
   * `null` means "not editing" and is NOT the same as an empty string.
   * Collapsing the two would make an emptied box indistinguishable from an
   * untouched one, and the request that follows would silently fall back to
   * the generated text while the user believed they had cleared it.
   */
  const [draft, setDraft] = useState<string | null>(null);
  const edited = draft !== null && draft.trim() !== generatedPrompt.trim();
  const tooLong = draft !== null && draft.length > PROMPT_MAX;

  return (
    <div className="garment" data-testid="garment-image">
      {image === null ? (
        <>
          <details
            className="panel__raw" data-testid="prompt-editor"
            onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) onOpenEditor(); }}
          >
            <summary>What we will ask for — edit it</summary>
            {/*
              THE TEXT THAT WILL BE SENT, AND STORED.
              Not a preview of something else: whatever is in this box goes to
              the provider and into the row, so the stored prompt stays true to
              the image it produced.
            */}
            <textarea
              className="prompt-editor__field"
              data-testid="prompt-field"
              rows={6}
              value={draft ?? generatedPrompt}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={`Prompt for ${item}`}
            />
            <p className="generator__hint" data-testid="prompt-count">
              {(draft ?? generatedPrompt).length} / {PROMPT_MAX} characters
              {edited ? ' · edited' : ' · generated from the record'}
            </p>
            {tooLong ? (
              <p className="sheet-bar__merge-error" role="alert" data-testid="prompt-too-long">
                Too long by {(draft ?? '').length - PROMPT_MAX} characters. The cap is the
                database&apos;s as well as this box&apos;s.
              </p>
            ) : null}
            {edited ? (
              <button
                type="button" className="scene-card__action" data-testid="prompt-reset"
                onClick={() => setDraft(null)}
              >
                back to the generated prompt
              </button>
            ) : null}
          </details>
          <button
            type="button"
            className="button button--ghost"
            data-testid="garment-generate"
            disabled={busy || tooLong}
            onClick={() => onGenerate(edited ? (draft ?? undefined) : undefined)}
          >
            {busy ? 'Generating…' : `Generate reference · ${quote(price, model, {
              scope: 'garment', garments: 1, hasBlock: proposal.hasBlock,
            }, proposal)}${proposal.proposing > 0 ? ' · proposes attributes first' : ''}`}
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
            <p className="garment__edited" data-testid="prompt-was-edited">
              This prompt was <b>edited by hand</b>. The costume record above does not describe
              this image — the text below does.
            </p>
          ) : null}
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
  /**
   * `chosen` is here because the QUOTE depends on it: a garment with no chosen
   * attributes is proposed for before it is rendered, and the button has to
   * say so. `null` is "nobody has proposed"; `[]` is "a designer cleared it",
   * and only the first costs anything.
   */
  items: {
    item: string; layer?: string; chosen?: { word: string }[] | null;
    /** From the script. A garment with these gets a block whether or not it
        has a chosen value — see `hasBlock` below. */
    specified?: { word: string }[];
  }[];
  initial: GarmentImage[];
}): React.ReactElement {
  const [images, setImages] = useState<GarmentImage[]>(initial);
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
  const [prompts, setPrompts] = useState<Record<string, string>>({});
  /** The server's cost fit. Null until read, and null renders UNKNOWN. */
  const [price, setPrice] = useState<ImagePrice | null>(null);
  const [model, setModel] = useState<TokenModel | null>(null);
  const [proposalFit, setProposalFit] = useState<ProposalFit | null>(null);

  useEffect(() => {
    let live = true;
    void fetch(`/api/scripts/${scriptId}/images`)
      .then((r) => (r.ok
        ? r.json() as Promise<{
          imagePrice?: ImagePrice; tokenModel?: TokenModel; proposalFit?: ProposalFit;
        }>
        : Promise.reject(new Error())))
      .then((b) => {
        if (!live) return;
        if (b.imagePrice !== undefined) setPrice(b.imagePrice);
        if (b.tokenModel !== undefined) setModel(b.tokenModel);
        if (b.proposalFit !== undefined) setProposalFit(b.proposalFit);
      })
      // A failed read leaves the quote UNKNOWN rather than falling back to a
      // literal, which is the thing being removed.
      .catch(() => { if (live) { setPrice(null); setModel(null); } });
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
  const anyChosen = items.some((i) => (i.chosen ?? []).length > 0)
    || items.some((i) => (i.specified ?? []).length > 0)
    || needProposal > 0;

  const wholeImage = images.find((i) => i.scope === 'costume') ?? null;
  const garmentImages = images.filter((i) => i.scope !== 'costume');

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
      setImages((prev) => [...prev, body as GarmentImage]);
    } catch {
      setNotice('The request did not complete. Nothing has been charged that the spend '
        + 'meter does not show.');
    } finally {
      setBusy(null);
    }
  }, [scriptId, costumeKey, WHOLE]);

  const loadPrompt = useCallback(async (item: string) => {
    if (prompts[item] !== undefined) return;
    const url = `/api/scripts/${scriptId}/images/prompt`
      + `?costumeKey=${encodeURIComponent(costumeKey)}&item=${encodeURIComponent(item)}`;
    try {
      const response = await fetch(url);
      if (!response.ok) return;
      const body = await response.json() as { prompt?: unknown };
      if (typeof body.prompt === 'string') {
        setPrompts((p) => ({ ...p, [item]: body.prompt as string }));
      }
    } catch {
      // A failed read leaves the editor showing nothing to edit, which is
      // honest — it must not fall back to a locally rebuilt template.
    }
  }, [scriptId, costumeKey, prompts]);

  const generate = useCallback(async (item: string, prompt?: string) => {
    setBusy(item);
    setNotice(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/images`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        /*
         * `prompt` is omitted entirely when it has not been edited, rather
         * than sent as the generated text. Sending it back would record every
         * image as user_edited and destroy the distinction the column exists
         * for — the server decides provenance from whether a prompt arrived.
         */
        body: JSON.stringify(prompt === undefined ? { costumeKey, item } : {
          costumeKey, item, prompt,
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
        Per garment rather than per costume. Each is about{' '}
        <b>{quote(price, model, { scope: 'garment', garments: 1, hasBlock: false })}</b> at the tier we
        measured — low scored identically to medium on a flat garment and costs an eighth,
        so a whole feature is about $3 rather than $24. Ceilings stop a runaway at $1.50 a
        costume and $30 a script.
      </p>

      {notice !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="garment-error">{notice}</p>
      ) : null}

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
                quote(price, model, {
                  scope: 'costume', garments: items.length, hasBlock: anyChosen,
                }, { fit: proposalFit, proposing: needProposal, hasBlock: anyChosen })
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
            <details className="panel__raw">
              <summary>What we asked for, exactly</summary>
              <p data-testid="whole-costume-prompt">{wholeImage.prompt}</p>
            </details>
          </figure>
        )}
      </div>

      <ul className="garment__list">
        {items.map((entry) => {
          // Garment-scope only: a costume plate is not an image OF this item.
          const existing = garmentImages.find((i) => i.item === entry.item) ?? null;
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
                proposal={{
                  fit: proposalFit,
                  // Only THIS garment is proposed for on a per-garment request.
                  proposing: entry.chosen === null || entry.chosen === undefined ? 1 : 0,
                  /*
                   * A BLOCK APPEARS IF EITHER SET IS NON-EMPTY.
                   *
                   * A first version read `chosen` alone, and missed the garment
                   * whose SCRIPT specifies a colour while its chosen value is
                   * `[]` — the state written when the model declines that one
                   * garment inside a productive batch. That prompt carries a
                   * block and was quoted at the no-block figure: the same
                   * 21%-low shape this whole rewrite exists to end, smaller.
                   */
                  hasBlock: (entry.chosen ?? []).length > 0
                    || (entry.specified ?? []).length > 0
                    || entry.chosen === null || entry.chosen === undefined,
                }}
                busy={busy === entry.item}
                generatedPrompt={prompts[entry.item] ?? ''}
                price={price}
                model={model}
                onOpenEditor={() => { void loadPrompt(entry.item); }}
                onGenerate={(prompt) => { void generate(entry.item, prompt); }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
