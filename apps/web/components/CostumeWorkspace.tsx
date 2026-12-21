/**
 * THE COSTUME WORKSPACE. Costumes, their boundaries, their looks, the rates,
 * the money and the time.
 *
 * ── WHAT MOVED HERE, AND FROM WHERE ──
 *
 * Nothing here is new. `BudgetPanel` and `RateCardForm` lived inside
 * `SceneStudio.tsx` — which is to say the costume workspace already existed and
 * was rendered on the breakdown page. Splitting is moving it out, not building
 * it.
 *
 * ── THE LINE BETWEEN THE TWO PAGES ──
 *
 *   Scene Studio       what the PARSER established, and what a person corrects
 *                      about it: scenes, merges, adds, approvals, tags.
 *   this page          what MONEY and MODELS are spent on: costume spans, look
 *                      generation, rates, budget, shooting days.
 *
 * That line is also a provenance line, which is the argument for the split that
 * has nothing to do with file size. design/README.md claims the parser finds the
 * scenes and the AI does not cost the wardrobe. One page rendering both meant
 * the labelling had to be remade per panel; two pages state it once each. Scene
 * Studio is parser output. This page is where a model and a rate card are
 * involved, and it says so at the top.
 *
 * ── WHAT IS DELIBERATELY NOT SHARED ──
 *
 * This page loads its own `script` and `scenes` rather than receiving them.
 * A breakdown is `parse + operations` computed on read, so a shared client
 * cache would be a second source of truth for a thing whose entire design is
 * that there is exactly one, computed fresh. Two reads are cheap and always
 * current; a cache is neither.
 *
 * It does NOT reuse `SceneCard` / `SceneStrip` / `ScenePanel`. Those read like
 * scene primitives and are breakdown-REVIEW UI — merge checkboxes, approve
 * buttons, cue/dialogue typography. A costume span needs a scene REFERENCE, and
 * reusing them would drag merge-mode props into a page that cannot merge.
 *
 * ── WHAT IS NOT SPLIT, AND WHY IT IS LEFT ALONE ──
 *
 * `analyse` — mood and costume briefs. It is model spend, which argues for this
 * page; it is operated per scene from the scene panel, which argues for the
 * other. Rather than half-move it, it stays in Scene Studio and is named here
 * as the one boundary not drawn. A control that works from two pages and is
 * owned by neither is worse than one in an arguable place.
 */
'use client';

import { Why } from './Why';
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { BudgetPanel } from './BudgetPanel';
import { ContinuityQuestions, type ContinuityQuestion } from './ContinuityQuestions';
import { RateCardForm } from './RateCardForm';
import { SpendMeter } from './SpendMeter';
import { CostumeDetail } from './CostumeDetail';
import { PalettePanel } from './PalettePanel';
import { StageBar } from './StageBar';
import type { BudgetResponse, CostumeView, LookEstimate } from '../lib/api';
import { postCostumeBoundary, readContinuity } from '../lib/costume-boundary';
import type { ProductionFacts } from '../lib/production-numbers';
import type { SizeRow } from '../lib/quick-size';
import { CastSizes } from './CastSizes';
import { ProductionNumbers } from './ProductionNumbers';

/** Same three-state discipline as Scene Studio: a failed read is not "no data". */
type ReadState = 'idle' | 'loaded' | 'failed';

export function CostumeWorkspace({ scriptId, production, sizes }: {
  /** Null when the project has no script yet. The page says so; this does not. */
  scriptId: string | null;
  /**
   * Scenes and pages from the production summary, read on the server. Null
   * when it could not be read (said as unknown); undefined draws no block.
   */
  production?: ProductionFacts | null;
  /** The cast's quick sizes, read on the server. Null when unread; undefined draws no block. */
  sizes?: readonly SizeRow[] | null;
}): React.ReactElement {
  const [budget, setBudget] = useState<BudgetResponse | null>(null);
  const [budgetState, setBudgetState] = useState<ReadState>('idle');
  const [ratesOpen, setRatesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /*
   * THE STAGE BAR'S READ TRIGGER. Bumped after anything that changes a number
   * the bar prints — a palette save, a split, a join. See StageBar: without
   * this it reads once and then narrates the state the script was in when the
   * page loaded, which is wrong from the first edit onwards.
   */
  const [stageRevision, setStageRevision] = useState(0);
  const bumpStages = useCallback(() => { setStageRevision((n) => n + 1); }, []);
  /**
   * WHICH continuity row is being written, not merely that something is.
   * `busy` is shared by every write on this page, so using it alone would put
   * "Splitting…" on eleven rows at once and claim ten writes that are not
   * happening.
   */
  const [splittingKey, setSplittingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lookQuote, setLookQuote] = useState<
    { keys: string[]; estimate: LookEstimate } | null
  >(null);
  /**
   * WHICH COSTUME IS OPEN, or null for the table.
   *
   * State rather than a route. A costume's id is a hash of the scenes it
   * covers, so splitting a span CHANGES it — a URL naming one is a link that
   * breaks the moment somebody does the thing this page is for. Falling back
   * to the table when the id no longer resolves is the honest behaviour, and
   * it is what this gets for free.
   *
   * ONE ENTRY POINT READS THE URL: `?costume=` on arrival, which is how the
   * command palette opens a costume it just listed. It seeds the state and
   * nothing more — the render below only opens it if the id resolves in the
   * budget this page just read, so a stale link lands on the table, by the
   * reasoning above, rather than on a costume that no longer exists.
   */
  const initialParams = useSearchParams();
  const [openCostume, setOpenCostume] = useState<string | null>(initialParams.get('costume'));
  /*
   * AND `?change=`: a costume's change key, which is how a costume's next step
   * "Record what it cost" opens this costume's ledger (Update 5, Appendix J,
   * J.1 step 9). The change key, not the span hash, because it is the identity
   * that outlives a split — the one the ledger itself is keyed on. Read once on
   * arrival and resolved against the budget this page reads; a key that names
   * no costume here leaves the table showing, as a stale `?costume=` does.
   */
  const [pendingChange, setPendingChange] = useState<string | null>(initialParams.get('change'));

  /*
   * §5 — the costumes that cross a story day. QUESTIONS, never findings.
   *
   * Three states, same rule as everything else that reads a list: an unread one
   * rendered as empty would tell a designer this draft has no costume crossing a
   * night, which is a claim about the script made by a failed fetch.
   */
  const [continuity, setContinuity] = useState<
    { questions: ContinuityQuestion[]; costumesTotal: number }
  >({ questions: [], costumesTotal: 0 });
  const [continuityState, setContinuityState] = useState<ReadState>('idle');
  const router = useRouter();

  /**
   * A FAILED FETCH IS NOT A FINDING ABOUT THE RATE CARD.
   *
   * Three states, not two. `budget === null` used to mean both "not loaded" and
   * "the load failed", and the panel rendered for neither — which on screen
   * says *this script has no wardrobe*. CANNOT ESTIMATE is a state this
   * codebase chose over rendering zero, three separate times; a dropped request
   * must not be able to reach any of them.
   */
  const loadBudget = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/scripts/${id}/budget`);
      if (!response.ok) { setBudgetState('failed'); setBudget(null); return; }
      const body = await response.json() as unknown;
      if (typeof (body as { budget?: unknown }).budget !== 'object') {
        setBudgetState('failed'); setBudget(null); return;
      }
      setBudget(body as BudgetResponse);
      setBudgetState('loaded');
    } catch {
      setBudgetState('failed');
      setBudget(null);
    }
  }, []);

  useEffect(() => {
    if (scriptId === null) return;
    void loadBudget(scriptId);
  }, [scriptId, loadBudget]);

  useEffect(() => {
    if (pendingChange === null || budget === null) return;
    const found = budget.costumes.find((c) => c.changeKey === pendingChange);
    setPendingChange(null);
    if (found !== undefined) setOpenCostume((current) => current ?? found.id);
  }, [pendingChange, budget]);

  /** §5. Re-read after a boundary operation, because answering one changes it. */
  const loadContinuity = useCallback(async (id: string) => {
    // The same read the costume flow's panel makes (lib/costume-boundary.ts).
    const read = await readContinuity(id);
    if (read === null) { setContinuityState('failed'); return; }
    setContinuity(read);
    setContinuityState('loaded');
  }, []);

  useEffect(() => {
    if (scriptId === null) return;
    void loadContinuity(scriptId);
  }, [scriptId, loadContinuity]);

  const costumeBoundary = useCallback(async (
    kind: 'costume_split' | 'costume_join', character: string, sceneId: string,
  ) => {
    if (scriptId === null) return;
    setBusy(true);
    setNotice(null);
    try {
      // The same write the costume flow's panel makes (lib/costume-boundary.ts).
      const refused = await postCostumeBoundary(scriptId, kind, character, sceneId);
      if (refused !== null) {
        setNotice(refused);
        return;
      }
      // Read back through loadBudget, which knows the difference between "no
      // budget" and "the budget did not load".
      await loadBudget(scriptId);
      await loadContinuity(scriptId);
      // A split or a join changes the costume count and can orphan a stored
      // look, both of which the stage bar prints.
      bumpStages();
      const fresh = await fetch(`/api/scripts/${scriptId}/budget`).then((r) => r.json())
        .catch(() => null) as { costumes?: CostumeView[] } | null;
      if (fresh === null) { setLookQuote(null); return; }
      // Which costumes now have no outfit? Those are what a re-ask would cover.
      const stale = (fresh.costumes ?? [])
        .filter((c) => c.lookStatus === null)
        .map((c) => c.id);
      if (stale.length === 0) { setLookQuote(null); return; }
      const estimate = await fetch(
        `/api/scripts/${scriptId}/looks?costumes=${encodeURIComponent(stale.join(','))}`,
      ).then((r) => r.json()).catch(() => null);
      setLookQuote(typeof estimate?.costumes === 'number'
        ? { keys: stale, estimate: estimate as LookEstimate } : null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [scriptId, loadBudget, loadContinuity, bumpStages]);

  const runLooksFor = useCallback(async (keys: string[]) => {
    if (scriptId === null) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/scripts/${scriptId}/looks?costumes=${encodeURIComponent(keys.join(','))}`,
        { method: 'POST' },
      );
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNotice(typeof out.message === 'string' ? out.message
          : typeof out.error === 'string' ? out.error : `refused (${response.status})`);
        return;
      }
      setLookQuote(null);
      /*
       * A RUN THE AI SERVICE'S LIMITS STOPPED SHORT says so, with how many it
       * left: those costumes keep the outfit they had, and asking again later
       * picks them up. Without this a run that stopped at the day's allowance
       * read as one that described every costume.
       */
      const run = (out as { run?: { limited?: number; limitMessage?: string | null } }).run;
      if (typeof run?.limited === 'number' && run.limited > 0) {
        setNotice(`${run.limited} costume${run.limited === 1 ? ' was' : 's were'} not described: ${run.limitMessage ?? 'the AI service refused.'}`);
      }
      await loadBudget(scriptId);
      await loadContinuity(scriptId);
      // Describing a wardrobe is exactly the "N of M costumes described" the
      // bar prints, so it is the change most obviously worth re-reading for.
      bumpStages();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [scriptId, loadBudget, loadContinuity, bumpStages]);

  if (scriptId === null) {
    return (
      <section className="panel panel--empty" data-testid="costume-no-script">
        <div className="panel__eyebrow">NO SCRIPT YET</div>
        <h2 className="panel__headline">Upload a script to build the wardrobe</h2>
        <p className="panel__detail">
          Costumes are derived from the parsed breakdown — who appears in which scenes — so
          there is nothing here until a script has been parsed in Scene Studio.
        </p>
      </section>
    );
  }

  return (
    <div className="workspace" data-testid="costume-workspace">
      {/*
        PROVENANCE, ONCE, FOR THE WHOLE PAGE. This is the half of the product
        where a model and a rate card are involved, and saying so here is only
        possible because the parser half is a different page now.
      */}
      <section className="panel" data-testid="costume-provenance">
        <div className="panel__eyebrow panel__eyebrow--phrase">Where these numbers come from</div>
        <p className="panel__detail">
          Costume spans and their tiers are <b>structural</b> — derived from which characters
          the parser found in which scenes.
        </p>
        <Why>
          The money is those spans times <b>this production&apos;s rates</b>. A model is involved
          in one thing only: describing what a costume consists of, and every garment it names
          is marked as its own.
        </Why>
      </section>

      {notice !== null ? (
        <div className="page-error" role="alert" data-testid="page-error">
          <span className="page-error__mark" aria-hidden="true">⚠</span>
          <p>{notice}</p>
          <button
            type="button"
            className="page-error__dismiss"
            data-testid="page-error-dismiss"
            onClick={() => setNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Looks are the other place money leaves. Same meter, same figure.
          Its slot keeps the meter's room while it is read (globals.css .workspace__slot), so the palette below does
          not jump when it arrives. */}
      <div className="workspace__slot workspace__slot--spend"><SpendMeter /></div>

      {budgetState === 'failed' ? (
        <section className="panel panel--error" data-testid="budget-unavailable">
          <div className="panel__eyebrow">WARDROBE</div>
          <h2 className="panel__headline">The wardrobe could not be loaded</h2>
          <p className="panel__detail">
            This is a failed request, not a finding about the production. Nothing here is
            cached or guessed — try again, and if it keeps failing the API is not reachable
            from this browser.
          </p>
          <button
            type="button"
            className="button button--ghost"
            data-testid="budget-retry"
            onClick={() => { void loadBudget(scriptId); }}
          >
            Try again
          </button>
        </section>
      ) : null}

      {/*
        ONE COSTUME AT A TIME, REACHED FROM ITS OWN ROW.
        The global picker that used to sit at the bottom of this page is gone
        rather than kept alongside: two controls choosing the same thing is how
        a reader ends up looking at images for a costume they were not reading
        about.
      */}
      {budgetState === 'loaded' && budget !== null && openCostume !== null
        && scriptId !== null
        && budget.costumes.some((c) => c.id === openCostume) ? (
          <CostumeDetail
            costume={budget.costumes.find((c) => c.id === openCostume) as never}
            budget={budget}
            scriptId={scriptId}
            busy={busy}
            // An edited choice changes the record, so the budget is re-read
            // rather than patched locally — one source of truth, and the
            // provenance marker comes from the server that stored it.
            onChoiceSaved={() => { void loadBudget(scriptId); }}
            onBack={() => {
              /*
               * Clear the selection AND put the URL back on the costume page.
               * A deep link that carried `?costume=` would otherwise reopen
               * the detail on the next render, and the button would appear to
               * do nothing — the failure mode of a back control that only
               * touches state.
               */
              setOpenCostume(null);
              const url = new URL(window.location.href);
              url.searchParams.delete('costume');
              url.searchParams.delete('change');
              router.replace(`${url.pathname}${url.search}`);
            }}
            onSplit={(costume, sceneKey) => {
              void costumeBoundary('costume_split', costume.character, sceneKey);
            }}
            onJoin={(costume) => {
              const first = costume.sceneRowIds[0];
              if (first !== undefined) {
                void costumeBoundary('costume_join', costume.character, first);
              }
            }}
          />
        ) : null}

      {/*
        ── WHERE THIS SCRIPT HAS GOT TO ──

        Above everything, because it is the orientation rather than the work.
        STATE, not a sequence: every stage is reachable in any order and this
        says which have been reached. See StageBar for why a wizard would be
        wrong about this job.
      */}
      {scriptId !== null && openCostume === null ? (
        <div className="workspace__slot workspace__slot--stages"><StageBar scriptId={scriptId} revision={stageRevision} /></div>
      ) : null}

      {/*
        THE PALETTE, ABOVE THE BUDGET.

        It governs what gets chosen for every garment below it, so it reads
        before them rather than after — a production decides its colours and
        then costs its costumes, not the other way round.
      */}
      {scriptId !== null && openCostume === null ? (
        <PalettePanel scriptId={scriptId} onSaved={bumpStages} />
      ) : null}

      {/*
        SIR'S PRODUCTION NUMBERS, under the palette as in his workspace. The
        costume figures are the budget's own spans, so they move with a split
        or a join the moment the budget is re-read.
      */}
      {scriptId !== null && openCostume === null && production !== undefined ? (
        <ProductionNumbers
          facts={production}
          costumes={budgetState === 'loaded' && budget !== null ? budget.costumes
            : budgetState === 'failed' ? null : 'reading'}
        />
      ) : null}

      {/*
        §5, ABOVE THE BUDGET AND BELOW THE PALETTE. A question about whether a
        costume survived a night is read BEFORE its cost — the answer changes
        how many costumes there are, and therefore the total underneath it.

        THE QUESTION AND THE ANSWER ARE THE SAME COMPONENT NOW.
        `costumeBoundary` was already here, wired to the costume TABLE below —
        which has the control but does not say which row needs it, while this
        panel says exactly which row needs it and had no control. Passing the
        handler is the whole change; the anchor comes from the server, which
        resolved every scene's day to raise the question in the first place.
      */}
      {scriptId !== null && openCostume === null ? (
        <ContinuityQuestions
          questions={continuity.questions}
          costumesTotal={continuity.costumesTotal}
          state={continuityState}
          busyKey={busy ? splittingKey : null}
          onSplit={(q) => {
            setSplittingKey(q.costumeKey);
            void costumeBoundary('costume_split', q.character, q.splitAtSceneId)
              .finally(() => { setSplittingKey(null); });
          }}
        />
      ) : null}

      {budgetState === 'loaded' && budget !== null && openCostume === null ? (
        <BudgetPanel
          onOpen={(id) => setOpenCostume(id)}
          data={budget}
          busy={busy}
          onEnterRates={() => setRatesOpen(true)}
          onSplit={(costume, sceneKey) => {
            void costumeBoundary('costume_split', costume.character, sceneKey);
          }}
          onJoin={(costume) => {
            // Joining means "this scene no longer starts a costume", so the
            // boundary named is this costume's FIRST scene.
            const first = costume.sceneRowIds[0];
            if (first !== undefined) {
              void costumeBoundary('costume_join', costume.character, first);
            }
          }}
          quote={lookQuote}
          onRunLooks={() => { if (lookQuote !== null) void runLooksFor(lookQuote.keys); }}
          onDismissQuote={() => setLookQuote(null)}
        />
      ) : null}



      {/* Sir's sizes, at the foot of the workspace: one per character. */}
      {scriptId !== null && openCostume === null && sizes !== undefined ? (
        <CastSizes rows={sizes} />
      ) : null}

      {ratesOpen ? (
        <RateCardForm
          current={budget?.rateCard ?? null}
          onClose={() => setRatesOpen(false)}
          onSaved={() => { setRatesOpen(false); void loadBudget(scriptId); }}
        />
      ) : null}
    </div>
  );
}

