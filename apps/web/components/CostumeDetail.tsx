/**
 * ONE COSTUME, WITH EVERYTHING THAT BEARS ON IT.
 *
 * Replaces a global picker at the bottom of the page that was disconnected
 * from the table above it: you chose a costume in one control to see images
 * for a costume you had been reading about in another. A button per row is
 * plainly better, and both would have been worse than either.
 *
 * ── WHAT IS SHOWN BY DEFAULT, AND WHY NOT ALL OF IT ──
 *
 * The largest span on the current script is seventeen scenes and **24,127
 * characters — about 4,825 words, roughly twenty printed pages.** Rendering
 * that is a wall nobody reads, and a wall is how a screen full of real
 * information becomes a screen people scroll past.
 *
 * So: the FIRST scene in full, the rest as a list. The obvious framing for
 * that is "the scene where the costume is established" — and the data says
 * that framing is only true for four costumes in fifty-six. Measured
 * `startedBy` across the script:
 *
 *     costume.continuity.v1        27   the character simply appears here
 *     costume.split.time_break.v1  23   a day broke; a change is ASSUMED
 *     costume.split.wardrobe_line.v1 4  the script SAYS they change
 *     costume.split.user.v1         2   somebody split it here
 *
 * For fifty-two of fifty-six, the first scene establishes nothing about
 * wardrobe. So the first scene is shown WITH THE REASON THE SPAN STARTS
 * THERE, which is the fact a costume director actually needs: it tells them
 * whether to trust the boundary, and it is the same question the split
 * control exists to answer.
 *
 * ── AND THE LIST CARRIES EIGHTHS ──
 *
 * Not decoration. In that seventeen-scene span the longest scene is 46/8 —
 * nearly three times any other — and it is scene sixteen of seventeen, not the
 * first. Length is the cheapest available proxy for "there is probably
 * wardrobe description in here", so the number goes in the list and the
 * outlier stands out on its own. No flag, no badge: §9, and a highlight
 * threshold would be a number somebody picked.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';

import { ScriptBook } from './ScriptBook';
import { GarmentImagePanel, type GarmentImage } from './GarmentImages';
import { CostumeRecord } from './CostumeRecord';
// PROPOSAL — wardrobe spend. docs/wardrobe-spend.md.
import { SpendLedger } from './SpendLedger';
// PROPOSAL — the tailor network. Migration 0072.
import { VendorAssignment } from './VendorAssignment';
import type { BudgetResponse, CostumeView, Scene } from '../lib/api';

/**
 * WHY THIS SPAN STARTS HERE — the rule that made it, in words.
 *
 * The strength ordering is the parser's, not a judgement added here:
 * a wardrobe line is the writer saying so, a time break is an inference from
 * a DAY/NIGHT flip, and continuity is the absence of any evidence at all.
 */
const STARTED_BY: Record<string, { label: string; evidence: string }> = {
  'costume.split.wardrobe_line.v1': {
    label: 'The script says the costume changes here',
    evidence: 'strong',
  },
  'costume.split.time_break.v1': {
    label: 'A new day starts here, so a change is assumed',
    evidence: 'inferred',
  },
  'costume.continuity.v1': {
    label: 'The first scene this character appears in',
    evidence: 'none',
  },
  'costume.split.user.v1': {
    label: 'You split the span here',
    evidence: 'yours',
  },
};

function eighths(total: number | null): string {
  if (total === null) return '—';
  const pages = Math.floor(total / 8);
  const rest = total % 8;
  if (pages === 0) return `${rest}/8`;
  return rest === 0 ? `${pages}` : `${pages} ${rest}/8`;
}

export function CostumeDetail({
  costume, budget, scriptId, onBack, onSplit, onJoin, busy, onChoiceSaved,
}: {
  costume: CostumeView;
  budget: BudgetResponse;
  scriptId: string;
  /** Refetch the budget, so an edited choice appears without a reload. */
  onChoiceSaved: () => void;
  onBack: () => void;
  onSplit: (costume: CostumeView, sceneKey: string) => void;
  onJoin: (costume: CostumeView) => void;
  busy: boolean;
}): React.ReactElement {
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [images, setImages] = useState<GarmentImage[] | null>(null);
  /**
   * The production's colours, for the choice editor's swatches.
   *
   * Fetched here rather than passed down, because the editor is the only thing
   * that needs it and a costume detail is where a designer changes a choice.
   * Null renders no editor at all — a control offering nothing to choose from
   * would be worse than no control.
   */
  const [palette, setPalette] = useState<{ word: string; reason: string }[] | null>(null);
  /**
   * The controlled vocabulary, by kind, for the non-colour editors.
   *
   * Same fetch as the palette — one request serves both, so a screen that has
   * a palette also has the words, and there is no state where one arrived and
   * the other did not.
   */
  const [vocabulary, setVocabulary] = useState<Record<string, string[]> | null>(null);
  /**
   * THE STATE NAMES, WHICH ARE NOT `vocabulary.condition`.
   *
   * That one is choosable-only — the single words a designer may pick as a
   * garment attribute. A state name may be a phrase, and a phrase is
   * deliberately never choosable, so reading the state picker off the choosable
   * list would hide exactly the names the feature exists for.
   */
  const [stateNames, setStateNames] = useState<string[]>([]);
  /**
   * ── WHY THIS REFETCHES ON A SAVE AND NOT ONLY ON A SCRIPT CHANGE ──
   *
   * The vocabulary is a table that GROWS, and a designer can now grow it from
   * this screen. Keyed on `scriptId` alone, a name added here would not appear
   * in the picker until a reload — the authored-addition path would work and
   * look broken, which is the same outcome as not having it.
   */
  const [refreshKey, setRefreshKey] = useState(0);
  const handleSaved = (): void => {
    setRefreshKey((k) => k + 1);
    onChoiceSaved();
  };
  useEffect(() => {
    let live = true;
    fetch(`/api/scripts/${scriptId}/palette`)
      .then((r) => (r.ok ? r.json() as Promise<{
        palette: { colours: { word: string; reason: string }[] } | null;
        vocabulary?: Record<string, string[]>;
        stateNames?: string[];
      }> : Promise.reject(new Error())))
      .then((b) => {
        if (!live) return;
        setPalette(b.palette?.colours ?? null);
        setVocabulary(b.vocabulary ?? null);
        setStateNames(b.stateNames ?? []);
      })
      .catch(() => {
        if (live) { setPalette(null); setVocabulary(null); setStateNames([]); }
      });
    return () => { live = false; };
  }, [scriptId, refreshKey]);
  /**
   * WHICH SCENE IS OPEN — null means the one the span starts at.
   *
   * Reading scene 25 of WADE's span must not mean leaving WADE. The costume is
   * the subject of this page; the scene is the evidence you are examining, so
   * opening one swaps the evidence and keeps the subject.
   */
  const [openScene, setOpenScene] = useState<string | null>(null);

  /*
   * The scene BODIES, which the budget response does not carry — it holds
   * slugs, enough to label a split control, and a costume workspace needs the
   * text. One fetch for the script, filtered here: the span is a handful of
   * scenes and a per-scene request would be a dozen round trips for a page.
   */
  useEffect(() => {
    let live = true;
    void fetch(`/api/scripts/${scriptId}/scenes?limit=500`)
      .then((r) => (r.ok ? r.json() as Promise<{ scenes: Scene[] }> : Promise.reject(new Error())))
      .then((body) => { if (live) { setScenes(body.scenes ?? []); setFailed(false); } })
      // A failed read is not an empty span. Same rule as everywhere else here.
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [scriptId]);

  /*
   * EXISTING references, so the panel does not offer to generate one that has
   * already been paid for. Null means the read FAILED and is reported as such
   * by the panel — an empty list would invite a duplicate charge.
   */
  useEffect(() => {
    let live = true;
    void fetch(`/api/scripts/${scriptId}/images`)
      .then((r) => (r.ok ? r.json() as Promise<{ images: GarmentImage[] }> : Promise.reject(new Error())))
      .then((body) => { if (live) setImages(body.images ?? []); })
      .catch(() => { if (live) setImages(null); });
    return () => { live = false; };
  }, [scriptId]);

  const span = useMemo(() => {
    if (scenes === null) return null;
    const byKey = new Map(scenes.map((s) => [s.id, s]));
    return costume.sceneRowIds.map((k) => byKey.get(k)).filter((s): s is Scene => s !== undefined);
  }, [scenes, costume.sceneRowIds]);

  /*
   * CANNOT ESTIMATE is its own shape, not a zero. Narrowed on `status`
   * because `kind: 'estimate'` covers both — the union carries the refusal
   * under the same kind, which is what stops a caller reading a missing rate
   * card as a wardrobe that costs nothing.
   */
  const priced = budget.budget.kind === 'estimate' && budget.budget.status === 'ok'
    ? budget.budget
    : null;
  const estimate = priced?.costumes.find((c) => c.costumeId === costume.id) ?? null;
  const currency = priced?.currency ?? 'INR';
  const started = STARTED_BY[costume.startedBy] ?? {
    label: costume.startedBy, evidence: 'unknown',
  };
  /*
   * The scene being READ, and the scenes not being read. `openScene` falls
   * back to the start of the span, so the default is unchanged and choosing
   * one is a swap rather than an extra panel.
   */
  const shown = span?.find((s) => s.id === openScene) ?? span?.[0] ?? null;
  const others = (span ?? []).filter((s) => s.id !== shown?.id);
  const isStart = shown !== null && shown.id === span?.[0]?.id;

  return (
    <section className="panel" data-testid="costume-detail">
      {/*
        REAL NAVIGATION, NOT `history.back()`.
        A user who arrived by a deep link, or who opened this in a new tab, has
        no history to go back to — and `back()` would take them out of the app
        entirely or do nothing at all. Naming the destination always lands
        somewhere sensible, whatever route they took to get here.
      */}
      <button type="button" className="button button--ghost button--sm" data-testid="costume-back" onClick={onBack}>
        ← every costume
      </button>

      <div className="panel__eyebrow">COSTUME</div>
      <h2 className="panel__headline">
        {costume.character}
        <em> · {costume.sceneCount} scene{costume.sceneCount === 1 ? '' : 's'}</em>
      </h2>

      {/*
        THE BOUNDARY'S EVIDENCE, FIRST AND IN WORDS.

        A span is derived and the dominant error is over-merging, so the most
        useful thing this page can say is how it was decided. `evidence: none`
        beside eleven places is the shape the split control exists for — and it
        says that without the tool claiming a verdict it cannot derive.
      */}
      <p className="panel__detail" data-testid="costume-started-by" data-evidence={started.evidence}>
        <b>{started.label}.</b>{' '}
        {started.evidence === 'none'
          ? 'Nothing in the script says the costume changes here — this is where continuity '
            + 'started, not where a change was described.'
          : started.evidence === 'inferred'
            ? 'A costume survives a location change; it does not survive a night’s sleep. '
              + 'That is an inference, not a description.'
            : ''}
      </p>

      <dl className="summary__grid">
        <div className="summary__figure">
          <dt>Places</dt>
          <dd data-testid="detail-places">
            {costume.premises.couldCollapseTo < costume.premises.names.length
              ? `${costume.premises.couldCollapseTo}–${costume.premises.names.length}`
              : costume.premises.names.length}
          </dd>
          <dd className="summary__note">{costume.premises.names.join(' · ') || 'none recorded'}</dd>
        </div>
        {/*
          THE SAME NUMBER THE TABLE SHOWS, AND THE ONE IT DOES NOT.

          The row's `Items` column is `garmentCount` — garments the SCRIPT
          SPECIFIED — while this panel listed `garments.length`, everything
          extracted. On the current script that is 267 against 644, so the two
          screens showed 2 and 16 for the same costume and neither was wrong.

          That is the two-representations failure this project keeps finding,
          and it arrived here by surfacing a second true number under a label
          the other screen already used. Both are shown, both are named, and
          the total is the one that carries the word "extracted" — because
          UNSPECIFIED IS NEVER ZERO, and a costume whose script says nothing
          about twelve of its sixteen garments is the case the wardrobe
          department most needs to see.
        */}
        <div className="summary__figure">
          <dt>Garments</dt>
          <dd data-testid="detail-garments">{costume.garments.length}</dd>
          <dd className="summary__note">
            {costume.garments.length === 0
              ? 'No look has been extracted for this costume.'
              : estimate === null
                ? 'Extracted from the script. Layers below.'
                : `${estimate.garmentCount} the script specified, `
                  + `${estimate.unspecifiedGarments} it did not. `
                  + 'The table\u2019s Items column counts the first of those.'}
          </dd>
        </div>
        {estimate === null ? null : (
          <div className="summary__figure">
            <dt>Estimate</dt>
            <dd data-testid="detail-total">
              {new Intl.NumberFormat('en-IN', {
                style: 'currency', currency, maximumFractionDigits: 0,
              }).format(estimate.total / 100)}
            </dd>
            <dd className="summary__note">{estimate.tier} tier</dd>
          </div>
        )}
      </dl>

      {/* THE ARITHMETIC, not just the number. Same rule as the budget table. */}
      {estimate === null ? null : (
        <div className="table-scroll"><table className="budget__table" data-testid="detail-lines">
          <tbody>
            {estimate.lines.map((line) => (
              <tr key={line.label}>
                <td>{line.label}</td>
                <td>{line.units} ×</td>
                <td className="is-num">
                  {new Intl.NumberFormat('en-IN', {
                    style: 'currency', currency, maximumFractionDigits: 0,
                  }).format(line.rate / 100)}
                </td>
                <td className="is-num">
                  {new Intl.NumberFormat('en-IN', {
                    style: 'currency', currency, maximumFractionDigits: 0,
                  }).format(line.amount / 100)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {/*
        ── THE SCRIPT, ABOVE THE GENERATION ──

        The scene is the EVIDENCE; everything below is what you do about it.
        Reading them in that order is how a costume director works — and a page
        that opens with a generate button and buries the text underneath is
        asking for a decision before showing what it rests on.
      */}
      {failed ? (
        <p className="panel__detail panel__detail--warn" data-testid="detail-scenes-failed">
          The scene text could not be loaded. Nothing here is cached or invented.
        </p>
      ) : span === null ? (
        <p className="panel__detail">Loading the scenes…</p>
      ) : (
        <>
          {shown === null ? null : (
            <div className="ql-inline" data-testid="detail-first-scene">
              <h3 data-testid="detail-scene-heading">
                {/* The book is the whole script now, so the heading says which
                    page it is OPEN at rather than describing its contents. */}
                {isStart ? 'The script, open where the span starts' : 'The script, open at'}
                {isStart ? null : (
                  <>
                    {' '}
                    <button
                      type="button" className="scene-card__action"
                      data-testid="detail-scene-reset"
                      onClick={() => setOpenScene(null)}
                    >
                      back to the start of the span
                    </button>
                  </>
                )}
              </h3>
              {/*
                ── THE SCRIPT, AS A BOOK, OPEN AT THIS COSTUME ──

                THE WHOLE SCRIPT, not the span. A book of only this costume's
                scenes puts a folio reading `2.` over a third of page 2 — the
                rest of that page belongs to scenes outside the span — and a
                folio is a claim about the parser's data. The span is marked
                instead, which also shows what is happening around the
                character rather than only where they appear.

                `scenes` is already the full fetch; `span` was the filter. The
                pages are the PARSER'S: `bodyElements[].page`, grouped by
                lib/paginate.ts. No lines-per-page sum, no overflow deciding a
                break. See the header of that file.
              */}
              <ScriptBook
                scenes={scenes ?? []}
                highlight={span.map((s) => s.id)}
                openAtSceneId={shown.id}
              />
            </div>
          )}
          {/*
            ── THE GENERATION, BETWEEN THE SCENE AND THE REST OF THE SPAN ──

            The scene above is the evidence; this is what you do about it; the
            list below is the rest of the span to check. Reading order follows
            the work: look at the text, act on it, then see what else it covers.

            Putting the list between them separated the evidence from the act
            by however long the span is — seventeen rows, on the largest one
            here — so the two halves of one decision sat at opposite ends of a
            scroll.
          */}
          {/*
            THE RECORD FIRST, THEN WHAT IS GENERATED FROM IT.

            Same order as scene-then-generation one level up: the thing that
            is known, then the act taken on it. It also puts the record
            directly above the prompt, which is where a user will compare them
            once the prompt can be edited.
          */}
          <CostumeRecord
          costume={costume}
          scriptId={scriptId}
          palette={palette}
          vocabulary={vocabulary}
          stateNames={stateNames}
          onChoiceSaved={handleSaved}
        />

          <div className="costume-detail__controls">
                <button
              type="button" className="button button--sm" data-testid="detail-join"
              disabled={busy || costume.joinableWith === null}
              onClick={() => onJoin(costume)}
              title={costume.joinableWith === null
                ? 'Nothing adjacent to join to — a join is only meaningful between neighbouring spans.'
                : 'Join this to the previous costume for the same character.'}
            >
              Join to previous
                </button>
              </div>

          {/* ── GARMENTS, WITH LAYERS AND THE SUPPORT BEHIND EACH ── */}
          {costume.garments.length > 0 ? (
                <ul className="budget__garments" data-testid="detail-garment-list">
              {costume.garments.map((g) => (
                    <li key={`${g.item}-${g.layer ?? ''}`} data-testid="detail-garment">
                      <b>{g.item}</b>
                  {g.layer !== undefined && g.layer !== 'unspecified' ? (
                        <span className="history__ref"> · {g.layer}</span>
                  ) : null}
                  {g.contingent === true ? (
                        <span className="summary__review"> · conditional</span>
                  ) : null}
                  {/* The evidence beside the conclusion — "named in 2 of 5" is
                      actionable where a bare flag is a verdict taken on trust. */}
                  {g.support != null && g.draws != null ? (
                        <span className="history__ref" data-testid="detail-support">
                      {' '}· named in {g.support} of {g.draws} draws
                        </span>
                  ) : null}
                    </li>
              ))}
                </ul>
          ) : null}

          {/* Per-garment reference images, with the provenance caption. */}
          {costume.garments.length > 0 ? (
                <GarmentImagePanel
              scriptId={scriptId}
              costumeKey={costume.id}
              items={costume.garments.map((g) => ({
                item: g.item,
                ...(g.layer === undefined ? {} : { layer: g.layer }),
                ...(g.chosen === undefined ? {} : { chosen: g.chosen }),
                ...(g.specified === undefined ? {} : { specified: g.specified }),
                ...(g.render === undefined ? {} : { render: g.render }),
                ...(g.atomic === undefined ? {} : { atomic: g.atomic }),
                ...(g.states === undefined ? {} : { states: g.states }),
              }))}
              // The server's rendered quote for this costume's plate. Nothing
              // in the browser computes a price — see GarmentImages' header.
              costumeQuote={costume.quotes?.costume ?? null}
              /*
                BOTH HALVES OF THE COMPARISON, both from the server. `fillAll`
                is summed per garment using each one's own path, because half
                may render from a swatch at nearly double the price and an
                average would be a figure that is right about nobody.
              */
              fillQuote={costume.quotes?.fillAll ?? null}
              remaining={costume.quotes?.ceilingUsd === undefined
                ? null
                : `$${Math.max(
                  0,
                  costume.quotes.ceilingUsd - (costume.quotes.spentUsd ?? 0),
                ).toFixed(2)}`}
              /*
                NULL TRAVELS, rather than being flattened to an empty list.

                This was `(images ?? []).filter(...)`, which handed the panel
                "this costume has no images" while the truth was "the fetch has
                not come back". The panel then stored that in `useState` and
                never took the real list — so a costume with a plate rendered
                "0 generated" and a button offering to buy it again. Three
                states, not two: the same rule CostumeWorkspace already follows
                for the budget.
              */
              initial={images === null
                ? null
                : images.filter((i) => i.costumeKey === costume.id)}
            />
          ) : null}


          {others.length === 0 ? null : (
            <>
              <h3>
                The other {others.length} scene{others.length === 1 ? '' : 's'}
              </h3>
              <div className="table-scroll"><table className="budget__table" data-testid="detail-scene-list">
                <thead>
                  <tr>
                    <th>Scene</th><th>Where</th><th className="is-num">Length</th>
                    <th /><th />
                  </tr>
                </thead>
                <tbody>
                  {others.map((sc) => (
                    <tr
                      key={sc.id}
                      data-testid="detail-scene-row"
                      /* The scene's own id on the row, so anything checking
                         "the book turned to the scene I clicked" matches on the
                         scene rather than on a slug — slugs repeat. */
                      data-scene={sc.id}
                    >
                      <td>{sc.displayNumber ?? `#${sc.index + 1}`} {sc.slug}</td>
                      <td>{sc.locationParts?.[0] ?? '—'}</td>
                      {/* The outlier stands out because the number is here,
                          not because anything flagged it. */}
                      <td className="is-num" data-testid="detail-scene-eighths">
                        {eighths(sc.eighths)}
                      </td>
                      <td>
                        {/*
                          READ IT WITHOUT LEAVING THIS COSTUME.

                          The costume is the subject of the page; the scene is
                          the evidence being examined. So this swaps the
                          evidence and keeps the subject — you are looking at
                          this character, and you want scene 25.
                        */}
                        <button
                          type="button" className="scene-card__action"
                          data-testid="detail-scene-open"
                          onClick={() => setOpenScene(sc.id)}
                          title="Read this scene here, without leaving this costume."
                        >
                          read
                        </button>
                      </td>
                      <td>
                        <button
                          type="button" className="scene-card__action"
                          data-testid="detail-split-at" disabled={busy}
                          onClick={() => onSplit(costume, sc.id)}
                          title="Start a new costume at this scene."
                        >
                          split here
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          )}
        </>
      )}

      {/*
        WHAT IT ACTUALLY COST, beneath what it should cost. A designer knows a
        cost while looking at the costume, which is why entry lives here rather
        than on a screen of its own — condition-state.md §10 is what happens
        when a table ships with no way in.
      */}
      <SpendLedger
        scriptId={scriptId}
        changeKey={costume.changeKey}
        character={costume.character}
      />

      {/*
        WHO IS MAKING IT, beneath what it is. A designer assigns a tailor while
        looking at the costume; doing it from the directory would mean picking a
        costume out of a list by character name, and a character is not an
        identity here — two costumes for one character are two changes.
      */}
      <VendorAssignment
        scriptId={scriptId}
        changeKey={costume.changeKey}
        character={costume.character}
      />

    </section>
  );
}
