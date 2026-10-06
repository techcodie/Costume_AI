/**
 * The Dashboard — the first item in the sidebar, disabled since the repo began.
 *
 * ── WHY IT WAS DISABLED, AND WHAT MAKES IT DIFFERENT NOW ──
 *
 * `docs/what-is-built.md` §3 names three quantities that are correctly
 * computed and mean the OPPOSITE of what they look like. All three are exactly
 * the numbers an obvious dashboard would put in big type:
 *
 *   Story days                      SCRIPT-A 7   SCRIPT-B 1   <- 1 = CANNOT DETERMINE
 *   Characters across >1 story day  SCRIPT-A 11  SCRIPT-B 0   <- 0 = there is one day
 *   Open continuity questions       SCRIPT-A 11  SCRIPT-B 0   <- 0 = NOT ASSESSED
 *
 * A tile reading "Story days 1" tells a supervisor that a 112-scene feature
 * happens in a single day. A tile reading "Open questions 0" reads as a clean
 * bill of health on a script nobody has assessed — and `/continuity` returns
 * `asserts: "nothing"` in its own payload, saying so.
 *
 * SCRIPT-A hides all three, because on a well-timed spec script they all come
 * out right. That is the second-context problem from `CLAUDE.md`: the version
 * of this page that works is the one developed against the script that breaks
 * it, and the one anybody demos is the other one.
 *
 * ── THE RULE THIS FILE IMPLEMENTS ──
 *
 * Any figure derived from story days renders its provenance BESIDE it, or
 * refuses. `dayCount` alone is unpublishable; `dayCount` with "assumed on every
 * day" is publishable because the reader can see what it rests on.
 *
 * That is enforced STRUCTURALLY rather than by care. {@link StoryDayFigure}
 * takes the whole candidates object and there is no prop shape that yields a
 * bare number — a future edit cannot accidentally drop the provenance, because
 * the provenance is not a separate argument it could forget to pass.
 *
 * `/summary` already does the equivalent for shooting days: it prints
 * CANNOT ESTIMATE rather than a guessed pace, because a crew would be planned
 * around that figure. This copies that behaviour.
 *
 * ── NOTHING HERE IS COMPUTED BY THE FRONTEND ──
 *
 * `apps/web/README.md` rule 4. Every number on this page is a field of an API
 * response. Where a figure would need arithmetic this page does not do it and
 * the tile is absent — the refusals are listed in the page component's header.
 *
 * The one thing this file derives is a RENDERING decision, not a quantity:
 * whether any story day was `observed` or `chosen`. That reads provenance
 * fields to choose between two presentations of the same returned number; it
 * does not produce a figure of its own.
 */
'use client';

import type React from 'react';

import { apiUsd } from '../lib/money';
import { MoneyFigure } from './MoneyFigure';

/* ─────────────────────────── what the API returns ─────────────────────────
 * Shapes mirror the handlers in apps/api/src/routes/scripts.ts. Types live
 * here rather than in lib/api.ts for the same reason HistoryPage's do: that
 * file is a shared surface and this page is the only consumer.
 */

/** One candidate story day. `apps/api/src/breakdown/story-day.ts`. */
export interface StoryDay {
  index: number;
  startsAtScene: number;
  endsAtScene: number;
  /**
   * `observed` the rule found a boundary on the page; `assumed` nothing
   * observed the start and the document simply began; `chosen` a PERSON
   * asserted it. Day one is always `assumed`.
   */
  provenance: 'observed' | 'assumed' | 'chosen';
  openTransitions: number;
  settledTransitions: number;
}

export interface StoryDayCandidates {
  days: StoryDay[];
  /**
   * How many candidate days the boundaries imply, or NULL when the document
   * carries no time signal at all. Null rather than 1 — one day covering every
   * scene is a confident falsehood on a script that never stated a time.
   */
  dayCount: number | null;
  /** Scenes whose heading carried a time the parser could RESOLVE. */
  scenesWithTime: number;
  /** Scenes whose heading carried a time AT ALL, resolvable or not. */
  scenesWithPrintedTime: number;
  /** The denominator for both figures above. */
  scenesTotal: number;
  /** `NIGHT -> NIGHT` transitions still open across the document. */
  undecidable: number;
  /** `NIGHT -> NIGHT` transitions a person examined. */
  settled: number;
}

export interface StoryDayResponse {
  scriptId: string;
  candidates: StoryDayCandidates;
  /** Corrections still in the log pointing at an identity no scene has. */
  orphaned: unknown[];
}

export interface ContinuityResponse {
  scriptId: string;
  questions: { costumeKey: string; saw: string }[];
  /** The denominator. Carried as data so the renderer cannot drop it. */
  costumesTotal: number;
  /** Stated in the response so a renderer cannot present this as a defect list. */
  asserts: 'nothing';
}

export interface Stage {
  key: string;
  label: string;
  done: boolean;
  /** The API's own wording, with its denominator already in it. */
  detail: string;
}

export interface StagesResponse {
  scriptId: string;
  stages: Stage[];
  /** The first stage not yet reached. Null means nothing obvious to suggest. */
  suggested: string | null;
  note: string;
}

export interface HistoryEntry {
  at: string;
  author: { email: string | null };
  source: 'operation' | 'parse';
  kind: string;
  seq: number | null;
  undoneBy: number | null;
}

export interface HistoryResponse {
  scriptId: string;
  entries: HistoryEntry[];
  /** False means parses before recording began are missing, and we must say so. */
  parseHistoryComplete: boolean;
}

export interface SpendResponse {
  /** Null when nothing has been priced yet. */
  totalUsd: number | null;
  unpricedEvents: number;
  /** ISO timestamp of the earliest event, or null when there are none. */
  since: string | null;
}

export interface DashboardData {
  storyDay: StoryDayResponse | null;
  continuity: ContinuityResponse | null;
  stages: StagesResponse | null;
  history: HistoryResponse | null;
  spend: SpendResponse | null;
}

/* ───────────────────────────────── helpers ─────────────────────────────── */

/**
 * WAS ANY BOUNDARY ACTUALLY WITNESSED?
 *
 * Day one is always `assumed` — nothing observed the start of a document. So a
 * script whose ONLY day is day one has a day structure that rests entirely on
 * an assumption, which is SCRIPT-B exactly: `dayCount` 1, one day, `assumed`.
 *
 * `observed` is a claim about the SCRIPT that a reader can go and check.
 * `chosen` is a person's assertion, which is also evidence. Neither present
 * means the derivation had nothing to cut on, and the count is not publishable
 * as a figure however correctly it was computed.
 */
function anyBoundaryWitnessed(c: StoryDayCandidates): boolean {
  return c.days.some((d) => d.provenance === 'observed' || d.provenance === 'chosen');
}

/** Days grouped by who said so. A tally of a returned field, not a new figure. */
function provenanceTally(days: StoryDay[]): { observed: number; assumed: number; chosen: number } {
  return {
    observed: days.filter((d) => d.provenance === 'observed').length,
    assumed: days.filter((d) => d.provenance === 'assumed').length,
    chosen: days.filter((d) => d.provenance === 'chosen').length,
  };
}

function Tile({
  label, testid, state, children,
}: {
  label: string;
  testid: string;
  /** `figure` a publishable number; `refused` a refusal; `plain` neither. */
  state: 'figure' | 'refused' | 'plain';
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="dash-tile" data-testid={testid} data-state={state}>
      <h2 className="dash-tile__label">{label}</h2>
      {children}
    </section>
  );
}

/**
 * A refusal, in the shape `/summary` uses for shooting days.
 *
 * The reason is a required argument. A refusal with no reason is a shrug, and
 * a shrug is what "0" already looked like.
 */
function Refusal({ headline, why, testid }: {
  headline: string;
  why: React.ReactNode;
  testid: string;
}): React.ReactElement {
  return (
    <div className="dash-refusal" data-testid={testid}>
      <b className="dash-refusal__head">{headline}</b>
      <p className="dash-refusal__why">{why}</p>
    </div>
  );
}

/**
 * THE STORY-DAY FIGURE. The whole reason this page was hard.
 *
 * Takes the candidates object, never a number. There is no way to call this
 * with a count and no provenance, which is the point: the guarantee is in the
 * type, not in whoever edits it next.
 *
 * Three outcomes, and the middle one is the one that matters:
 *
 *   dayCount === null            nothing to say. Refuse.
 *   no boundary witnessed        a number resting entirely on an assumption.
 *                                Refuse, and show the count as evidence of what
 *                                was assumed rather than as a finding.
 *   a boundary was witnessed     publishable, with the tally beside it.
 */
function StoryDayFigure({ c }: { c: StoryDayCandidates }): React.ReactElement {
  const evidence = (
    <>
      <span className="dash-num">{c.scenesWithPrintedTime}</span> of{' '}
      <span className="dash-num">{c.scenesTotal}</span> headings printed a time
      {' · '}
      <span className="dash-num">{c.scenesWithTime}</span> resolved to a time of day
    </>
  );

  if (c.dayCount === null) {
    return (
      <Refusal
        testid="story-days-refusal"
        headline="CANNOT DETERMINE."
        why={<>No heading in this script resolved to a time of day, so there is nothing
          for the day derivation to cut on. {evidence}.</>}
      />
    );
  }

  if (!anyBoundaryWitnessed(c)) {
    return (
      <Refusal
        testid="story-days-refusal"
        headline="CANNOT DETERMINE."
        why={<>The derivation proposes{' '}
          <span className="dash-num" data-testid="story-days-assumed-count">{c.dayCount}</span>
          {c.dayCount === 1 ? ' day' : ' days'}, and <b>every one of them is assumed</b> — no
          boundary in this script was observed and none has been asserted by hand. A day count
          resting entirely on an assumption is not a finding about the story. {evidence}.</>}
      />
    );
  }

  const tally = provenanceTally(c.days);
  return (
    <div className="dash-figure" data-testid="story-days-figure">
      <div className="dash-figure__value" data-testid="story-days-count">{c.dayCount}</div>
      {/*
        THE PROVENANCE IS INSIDE THE SAME COMPONENT AS THE NUMBER, deliberately.
        Rendering it as a sibling the caller supplies is how it goes missing.
      */}
      <p className="dash-figure__provenance" data-testid="story-days-provenance">
        <span className="dash-num">{tally.observed}</span> observed on the page
        {' · '}
        <span className="dash-num">{tally.assumed}</span> assumed
        {tally.chosen > 0 ? (
          <>{' · '}<span className="dash-num">{tally.chosen}</span> set by hand</>
        ) : null}
      </p>
      <p className="dash-figure__note">{evidence}.</p>
      {c.undecidable > 0 ? (
        <p className="dash-figure__note" data-testid="story-days-open-transitions">
          <span className="dash-num">{c.undecidable}</span> night-to-night transition
          {c.undecidable === 1 ? '' : 's'} inside these days {c.undecidable === 1 ? 'is' : 'are'}
          {' '}still open — each one may mean a day here is really several.
          {c.settled > 0 ? (
            <> <span className="dash-num">{c.settled}</span> already examined.</>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/* ──────────────────────────────── the page ────────────────────────────────*/

export function DashboardPage({ data }: { data: DashboardData }): React.ReactElement {
  const { storyDay, continuity, stages, history, spend } = data;
  const candidates = storyDay?.candidates ?? null;
  /*
   * THE CONTINUITY COUNT INHERITS THE STORY-DAY REFUSAL, and this is §3's
   * second and third traps in one place.
   *
   * Continuity questions are derived from story days: a question is a costume
   * spanning a day boundary. With no determinable days there are no boundaries
   * to span, so the count is 0 — and 0 here means NOT ASSESSED, not "clean".
   * Printing it beside a tick would be the `background_count` shape exactly.
   */
  const daysDetermined = candidates !== null
    && candidates.dayCount !== null
    && anyBoundaryWitnessed(candidates);

  return (
    <div className="dash" data-testid="dashboard">
      {/*
        WHAT COUNTED THIS, SAID ONCE, AT THE TOP.
        Scenes, cast, page ranges, eighths, INT/EXT and time of day are counted
        by the parser. Nothing on this page was written by a model.
      */}
      <p className="dash__provenance" data-testid="dashboard-provenance">
        Every figure on this page is counted by the parser or entered by a person.
        Nothing here was written by a model.
      </p>

      <div className="dash__grid">
        {/* ── STORY DAYS — the figure this page exists to get right ── */}
        <Tile
          label="Story days"
          testid="tile-story-days"
          state={candidates === null ? 'plain'
            : candidates.dayCount !== null && anyBoundaryWitnessed(candidates) ? 'figure' : 'refused'}
        >
          {candidates === null ? (
            <Refusal
              testid="story-days-unread"
              headline="NOT READ."
              why="The story-day derivation could not be read for this draft."
            />
          ) : <StoryDayFigure c={candidates} />}
        </Tile>

        {/* ── CONTINUITY — asks, never asserts, and says so on the tile ── */}
        <Tile
          label="Continuity questions"
          testid="tile-continuity"
          state={continuity === null || !daysDetermined ? 'refused' : 'figure'}
        >
          {continuity === null ? (
            <Refusal
              testid="continuity-unread"
              headline="NOT READ."
              why="The continuity questions could not be read for this draft."
            />
          ) : !daysDetermined ? (
            <Refusal
              testid="continuity-not-assessed"
              headline="NOT ASSESSED."
              why={<>A continuity question is a costume that spans a story-day boundary. This
                script has no determinable day boundaries, so none could be looked for —
                which is a different fact from having found none.{' '}
                <span className="dash-num">{continuity.costumesTotal}</span> costume
                {continuity.costumesTotal === 1 ? '' : 's'} went unchecked.</>}
            />
          ) : (
            <div className="dash-figure" data-testid="continuity-figure">
              <div className="dash-figure__value" data-testid="continuity-count">
                {continuity.questions.length}
              </div>
              <p className="dash-figure__provenance" data-testid="continuity-denominator">
                of <span className="dash-num">{continuity.costumesTotal}</span> costume
                {continuity.costumesTotal === 1 ? '' : 's'}
              </p>
              {/*
                `asserts: "nothing"` is a field of the response. Rendering it as
                copy is what stops this reading as a defect list.
              */}
              <p className="dash-figure__note" data-testid="continuity-asserts">
                This asks; it asserts nothing. A costume spanning a day boundary is where to
                look, not a fault — a coat worn three days running is routinely correct.
              </p>
            </div>
          )}
        </Tile>

        {/* ── SPEND — org-wide, and it must keep saying so (§6) ── */}
        <Tile
          label="Spent to date"
          testid="tile-spend"
          state={spend === null ? 'plain' : 'figure'}
        >
          {spend === null ? (
            <Refusal
              testid="spend-unread"
              headline="NOT READ."
              why="The spend ledger could not be read."
            />
          ) : (
            <div className="dash-figure" data-testid="spend-figure">
              <div className="dash-figure__value" data-testid="spend-total">
                {spend.totalUsd === null
                  ? 'nothing spent yet'
                  : <MoneyFigure usd={apiUsd(spend.totalUsd)} kind="api-spend" />}
              </div>
              {/*
                SCOPE, NOT DECORATION. `GET /v1/spend` is org-scoped and has no
                script_id to filter by — `usage_events` carries none. A figure
                this page rendered as "this production" would be wrong by
                however many other drafts share the org.
              */}
              <p className="dash-figure__provenance" data-testid="spend-scope">
                ALL SCRIPTS IN THIS ORGANISATION — not this production alone
              </p>
              {spend.since !== null ? (
                <p className="dash-figure__note" data-testid="spend-since">
                  since <span className="dash-num">{spend.since.slice(0, 10)}</span>
                </p>
              ) : null}
              {spend.unpricedEvents > 0 ? (
                <p className="dash-figure__note" data-testid="spend-unpriced">
                  <span className="dash-num">{spend.unpricedEvents}</span> event
                  {spend.unpricedEvents === 1 ? '' : 's'} carried no price and{' '}
                  {spend.unpricedEvents === 1 ? 'is' : 'are'} not in this total.
                </p>
              ) : null}
            </div>
          )}
        </Tile>
      </div>

      {/* ── PROGRESS — every stage's detail string comes from the API ── */}
      <section className="dash-panel" data-testid="tile-stages">
        <h2 className="dash-panel__label">Where this draft has got to</h2>
        {stages === null ? (
          <Refusal
            testid="stages-unread"
            headline="NOT READ."
            why="The stage list could not be read for this draft."
          />
        ) : (
          <>
            <ol className="dash-stages">
              {stages.stages.map((s) => (
                <li
                  key={s.key}
                  className="dash-stages__item"
                  data-testid={`stage-${s.key}`}
                  data-done={s.done ? 'true' : 'false'}
                  data-suggested={stages.suggested === s.key ? 'true' : 'false'}
                >
                  <span className="dash-stages__mark" aria-hidden="true">{s.done ? '▣' : '▢'}</span>
                  <span className="dash-stages__label">{s.label}</span>
                  {/* The API's own detail, denominator included. Never rebuilt here. */}
                  <span className="dash-stages__detail">{s.detail}</span>
                </li>
              ))}
            </ol>
            <p className="dash-panel__note" data-testid="stages-note">{stages.note}</p>
          </>
        )}
      </section>

      {/* ── RECENT WORK — dated and attributed, from the operation log (§5) ── */}
      <section className="dash-panel" data-testid="tile-activity">
        <h2 className="dash-panel__label">Recent work on this draft</h2>
        {history === null ? (
          <Refusal
            testid="activity-unread"
            headline="NOT READ."
            why="The revision history could not be read for this draft."
          />
        ) : (
          <>
            {history.parseHistoryComplete ? null : (
              <p className="dash-panel__warn" data-testid="activity-incomplete">
                Parses from before recording began are missing from this list. An empty or
                short list here is not evidence that nothing happened.
              </p>
            )}
            {history.entries.length === 0 ? (
              <p className="dash-panel__note" data-testid="activity-empty">
                Nothing has been recorded against this draft yet. Approving a scene, splitting
                a costume or re-parsing the script all appear here, dated and attributed.
              </p>
            ) : (
              <div className="dash-scroll">
                <ul className="dash-feed" data-testid="activity-feed">
                  {/*
                    KEYED ON `seq`, THE LOG POSITION — an identity, not an array
                    index. A parse event has no seq, so it is keyed on its own
                    timestamp and kind. CLAUDE.md: never address a row by
                    position.
                  */}
                  {history.entries.slice(-8).reverse().map((e) => (
                    <li
                      key={e.seq === null ? `parse-${e.at}-${e.kind}` : `op-${e.seq}`}
                      className="dash-feed__row"
                      data-testid="activity-row"
                      data-kind={e.kind}
                      data-undone={e.undoneBy === null ? 'false' : 'true'}
                    >
                      <span className="dash-feed__at">{e.at.slice(0, 10)}</span>
                      <span className="dash-feed__kind">{e.kind}</span>
                      <span className="dash-feed__who">{e.author.email ?? 'unattributed'}</span>
                      {e.undoneBy === null ? null : (
                        <span className="dash-feed__undone">undone</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
