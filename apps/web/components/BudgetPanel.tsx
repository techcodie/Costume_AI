/**
 * The budget panel. READ-ONLY, and it says so.
 *
 * ── EVERY FIGURE IS AN ESTIMATE, AND THE WORD IS NOT DECORATION ──
 *
 * Nothing in this system knows what anyone paid — no invoice, no purchase
 * order has ever entered it. "Spent so far" is a label we cannot honestly
 * print, so there is no code here that could produce one. The envelope carries
 * `kind: 'estimate'` in the DATA; this component renders that rather than
 * asserting it.
 *
 * ── THE ARITHMETIC IS REACHABLE, NOT CLAIMED ──
 *
 * A producer will ask "why ₹8,48,700", and the answer has to be a list of
 * lines they can add up themselves. Every costume expands to its own rows:
 * garments × rate = amount. A total a reader cannot decompose is a number they
 * have to trust, and trust is not what this product sells.
 *
 * ── CONFIDENCE IS THE FEATURE ──
 *
 * A low confidence is not a defect to hide behind a tooltip; it is where the
 * script says least and where a costume director's judgement is actually
 * needed. So it is a WORKLIST, ordered, at the top — not a column somebody
 * might sort by.
 *
 * ── WHAT IS DELIBERATELY ABSENT ──
 *
 * The mock's "AI Recommendations" panel — "Rent Viktoria's uniform, saves
 * $250" — is a model producing a currency figure, which is the single thing
 * this feature forbids. It is not built and should not be.
 */
import { Fragment, useMemo, useState } from 'react';

import type { BudgetResponse, CostumeView, LookEstimate } from '../lib/api';
import { apiUsd, wardrobeMinor } from '../lib/money';
import { MOOD } from '../lib/tokens';
import { MoneyFigure } from './MoneyFigure';

/**
 * ── ONE ROUNDED FIGURE ON THE PANEL, AND IT PRINTS ITS EXACT BESIDE IT ──
 *
 * The headline used to be two significant figures with a lakh/crore suffix,
 * and so was every other figure on the panel: subtotal, buffer, remaining,
 * each row, each allocation — each rounded on its own. The arithmetic was
 * exact to the paisa and the SCREEN did not add up: `₹5.9L + ₹88,000` under
 * a headline of `₹6.7L`, nine rows of `₹29,000` for costumes worth ₹28,750.
 * Correct to two digits everywhere and false as a whole, with no mark saying
 * so. Measured on the demo seed, 2026-10-07 (docs/costume-money-2026-10-07.md §0).
 *
 * The reason for rounding was real and is kept: the total is reproducible,
 * not accurate — a count times rates entered as round numbers — and a
 * headline that reads like a quotation gets mistaken for one. So the
 * HEADLINE still reads `≈ ₹6.7L`, with `₹6,72,750 exactly` beside it, and
 * everything else on the panel is exact, so that what a reader adds up
 * arrives at what the headline stands for. `MoneyFigure` does the rounding
 * and cannot be asked for the approximation without the exact.
 */

/**
 * Where the money is, as the mock's donut.
 *
 * BY TIER, because that is now the only thing the total is made of. It used to
 * split by design/fabric/tailoring/rental — categories that came from pricing
 * the model's garment list, which no longer prices anything.
 *
 * Computed from the same figures the table shows, so the chart and the numbers
 * under it cannot disagree: two derivations of one total is the failure this
 * codebase keeps meeting.
 */
function byCategory(budget: Extract<BudgetResponse['budget'], { status: 'ok' }>) {
  const rows = budget.byTier
    .filter((t) => t.total > 0)
    .map((t) => ({ label: t.tier, amount: t.total }));
  const sum = rows.reduce((a, r) => a + r.amount, 0) + budget.buffer;
  return [...rows, { label: 'buffer', amount: budget.buffer }]
    .sort((a, b) => b.amount - a.amount)
    .map((r) => ({ ...r, pct: sum === 0 ? 0 : (r.amount / sum) * 100 }));
}

const SLICE_COLOUR: Record<string, string> = {
  principal: 'var(--accent)',
  /*
   * `var(--mood-melancholic, #2b5c86)` READ A PROPERTY THAT DOES NOT EXIST.
   * There are no `--mood-*` custom properties anywhere in globals.css — the
   * mood colours live only in lib/tokens.ts, which is why ScenePanel,
   * ScriptBook and SceneQuickLook all import MOOD rather than using var().
   * So the var() always fell through and the hex WAS the value: a mechanism
   * that looked token-driven and was a duplicate of a token with no link to
   * it. The colour is unchanged; where it comes from is not.
   */
  supporting: MOOD.melancholic,
  incidental: 'var(--good-ink)',
  buffer: 'var(--rule-faint)',
};

function Donut({ slices }: { slices: { label: string; amount: number; pct: number }[] }) {
  // A conic gradient rather than a chart library: five numbers do not justify a
  // dependency, and the arithmetic stays visible in the markup.
  let at = 0;
  const stops = slices.map((s) => {
    const from = at;
    at += s.pct;
    return `${SLICE_COLOUR[s.label] ?? 'var(--rule)'} ${from}% ${at}%`;
  });
  return (
    <div className="budget__donut-wrap">
      <div
        className="budget__donut"
        data-testid="budget-donut"
        style={{ background: `conic-gradient(${stops.join(', ')})` }}
        role="img"
        aria-label={slices.map((s) => `${s.label} ${s.pct.toFixed(0)}%`).join(', ')}
      />
      <ul className="budget__legend">
        {slices.map((s) => (
          <li key={s.label}>
            <span className="budget__swatch" style={{ background: SLICE_COLOUR[s.label] ?? 'var(--rule)' }} />
            {s.label} <b>{s.pct.toFixed(0)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The places a costume covers, with its doubt and without a fabricated flag.
 *
 * ── NO THRESHOLD, DELIBERATELY ──
 *
 * There is no "needs review" badge here. §9: thresholds are derived, never
 * chosen, and the measured distribution has no break to derive one from — 38
 * costumes at one place, then 7, 2, 3, 2, 1, 2, 1, trailing to eleven. A cutoff
 * anywhere in that tail is a number somebody picked, rendered as a judgement
 * the tool made.
 *
 * What the number is FOR is still real: a costume is one outfit worn
 * continuously, the span is derived, and the dominant error is over-merging.
 * Eleven places against one outfit is the shape the split control exists for.
 * A costume director reading that does not need a badge to tell them to look —
 * they need the number to be visible, correctly labelled, and honest about how
 * firm it is.
 */
function PlacesCell(
  { view, sceneCount }: { view: CostumeView | undefined; sceneCount: number },
): React.ReactElement {
  const premises = view?.premises;
  if (premises === undefined || premises.names.length === 0) {
    // Not zero. Nothing here counted, which is a different claim.
    return <td className="summary__unset" data-testid="costume-places">—</td>;
  }

  const count = premises.names.length;
  const floor = premises.couldCollapseTo;
  const disputed = floor < count;
  /*
   * Every scene somewhere different tells you nothing this row does not
   * already say. Marked rather than hidden: a blank cell reads as missing
   * data, and this is present data that happens to be redundant.
   */
  const tracksScenes = count === sceneCount && sceneCount > 1;

  return (
    <td
      data-testid="costume-places"
      data-disputed={disputed ? 'true' : 'false'}
    >
      {/*
        A REAL HOVER PANEL, NOT `title`.

        This was the native tooltip attribute, whose delay is the browser's —
        roughly a second and a half, and not settable. The list of places is
        the reason the column is worth having, so a delay that long is the
        same as not having it.

        120ms instead. Not zero: a panel that fires on pass-through opens
        every time the pointer crosses the table on its way somewhere else,
        which is worse than slow because it is noise rather than latency. The
        delay is on SHOW only — hiding is immediate, so leaving does not feel
        sticky.

        `tabIndex` and `:focus-within` keep it keyboard-reachable; a hover-only
        affordance is one a keyboard user cannot reach at all.
      */}
      {/*
        ── THE NAMES, IN THE CELL ──

        This was a count with the names behind a hover, so the column read as
        `3 places` and the only actionable content — WHICH places — cost a
        gesture to reach. The count is what the eye needs least: a costume
        director deciding whether a span is over-merged needs to see that it
        covers a kitchen, a car and a motel room.

        ── THE NUMBER IS PROJECT-WIDE ──

        Assigned once across the script, so `#2` is the same place on every
        row and two rows sharing a location are visible without reading two
        strings. Numbering within a row would make the same badge mean
        different things on different lines.

        ── AND COLOUR CARRIES NOTHING ──

        Deliberately one neutral badge style. A feature has dozens of
        locations and the eye separates about eight, so a colour-per-place
        scheme would either run out or start reusing hues — and a reused hue
        that LOOKS like a key is worse than no key at all. The number is the
        identity; colour is not.
      */}
      <span className="budget__place-list" data-testid="places-list">
        {(premises.places ?? premises.names.map((name, i) => ({
          name, number: i + 1, mayBeSameAs: [] as number[],
        }))).map((p) => (
          <span
            key={p.name}
            className={p.mayBeSameAs.length > 0 ? 'place place--disputed' : 'place'}
            data-testid="place"
            data-place-number={p.number}
            title={p.mayBeSameAs.length > 0
              ? `${p.name} may be the same physical place as `
                + `${p.mayBeSameAs.map((n) => `#${n}`).join(', ')}. Both are counted, `
                + 'because nobody has decided they are one.'
              : p.name}
          >
            <span className="place__number" aria-hidden="true">{p.number}</span>
            <span className="place__name">{p.name}</span>
            {/*
              THE DOUBT, ON THE PLACE THAT HAS IT. Numbering forces a decision
              about whether two sluglines are one location, so the honest
              answer is to number both and MARK them — not to merge them and
              lose a place, nor to split them and assert two.
            */}
            {p.mayBeSameAs.length > 0 ? (
              <span className="place__same" data-testid="place-may-be-same">
                ≈{p.mayBeSameAs.map((n) => `#${n}`).join(' ')}
              </span>
            ) : null}
          </span>
        ))}
      </span>
      <span className="budget__places-count" data-testid="places-count">
        {/* The RANGE survives. It is the same doubt the marks above carry,
            totalled — and the summary shows premises as a range for the same
            reason. */}
        {disputed ? `${floor}\u2013${count}` : count}
        {' '}
        {count === 1 ? 'place' : 'places'}
      </span>
      {disputed ? (
        /* The summary shows premises as a range for the same reason. A flat
           number here would be the one screen where that doubt is dropped —
           and it is the screen where somebody decides if the span is wrong. */
        <span className="budget__places-note" data-testid="costume-places-disputed">
          {count - floor} may be the same place
        </span>
      ) : null}
      {tracksScenes && !disputed ? (
        <span className="budget__places-note" data-testid="costume-places-redundant">
          one per scene
        </span>
      ) : null}
    </td>
  );
}

/** Weakest evidence first: nothing asserted the change, so trust it least. */
const EVIDENCE_RANK: Record<string, number> = {
  'costume.continuity.v1': 0,
  'costume.split.time_break.v1': 1,
  'costume.split.wardrobe_line.v1': 2,
  'costume.split.user.v1': 3,
};

export function BudgetPanel({
  onOpen,
  data, onEnterRates, onSplit, onJoin, busy, quote, onRunLooks, onDismissQuote,
}: {
  /** Open one costume's workspace. Its id, which changes if the span changes. */
  onOpen: (costumeId: string) => void;
  data: BudgetResponse;
  onEnterRates: () => void;
  /** Emits costume_split at a chosen scene. */
  onSplit: (costume: CostumeView, sceneKey: string) => void;
  /** Emits costume_join, merging this costume into the one before it. */
  onJoin: (costume: CostumeView) => void;
  busy: boolean;
  /** What re-asking the stale costumes would cost, after a boundary changed. */
  quote: { keys: string[]; estimate: LookEstimate } | null;
  onRunLooks: () => void;
  onDismissQuote: () => void;
}): React.ReactElement {
  const [open, setOpen] = useState<string | null>(null);
  const [splitting, setSplitting] = useState<string | null>(null);

  /**
   * The worklist: least-described costumes first.
   *
   * Nulls sort to the end — "never asked" is a different state from "asked and
   * the script said little", and only the second is a judgement call.
   */
  /**
   * The worklist: what needs a person, most actionable first.
   *
   * UNDESCRIBED COSTUMES COME FIRST, above low confidence. A director who just
   * split a costume created them seconds ago, and they are the only entries
   * here that are both certainly wrong and trivially fixable — a low
   * confidence is a judgement call, a missing outfit is a missing outfit.
   */
  const worklist = useMemo(() => {
    /*
     * Keyed by REASON, not by a boolean. "not costed — no outfit yet" printed
     * against a costume whose outfit was REFUSED is a false statement about the
     * one thing this list exists to make actionable: the two need different
     * work, and one of them is our bug rather than the script's silence.
     */
    const uncosted = new Map(
      data.budget.status === 'ok'
        ? data.budget.notCosted.map((n) => [n.costumeId, n.reason] as const)
        : [],
    );
    /*
     * RANKED ON AGREEMENT, not on the model's self-report.
     *
     * `confidence` is the model scoring its own answer, and this codebase has
     * caught that number mismeasuring three separate times. Agreement is a
     * count of what five independent draws had in common — it cannot flatter
     * itself, and a costume the model described differently every time is
     * exactly where a director's judgement is needed.
     */
    const rank = (c: CostumeView): number => (uncosted.has(c.id) ? -1 : (c.agreement ?? 1));
    return [...data.costumes]
      .filter((c) => uncosted.has(c.id) || c.agreement !== null)
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 8)
      .map((c) => ({ costume: c, uncostedReason: uncosted.get(c.id) ?? null }));
  }, [data.costumes, data.budget]);

  /*
   * WHAT THE COSTUMES IN THIS QUOTE ARE HOLDING.
   *
   * Counted from the payload's own `heldChoices`, over exactly the costumes the
   * quote covers — never re-derived here. A browser that counted its own would
   * be a second opinion on a number the server resolves through the change
   * anchor, and free to disagree with the costume screen beside it.
   */
  const quoted = quote === null
    ? []
    : data.costumes.filter((c) => quote.keys.includes(c.id));
  const heldInQuote = quoted.reduce((n, c) => n + (c.heldChoices ?? 0), 0);
  const heldCostumesInQuote = quoted.filter((c) => (c.heldChoices ?? 0) > 0).length;

  if (data.budget.status === 'cannot_estimate') {
    return (
      <section className="budget" data-testid="budget-panel">
        <BudgetHeader onEnterRates={onEnterRates} source={null} version={null} />
        <div className="budget__cannot" data-testid="budget-cannot-estimate">
          <h3>CANNOT ESTIMATE</h3>
          {/*
            Never zero, and never somebody else's defaults. A default rate card
            would produce entirely plausible figures for a production that gave
            us no numbers — the most expensive kind of wrong, because it looks
            right.
          */}
          <p>{data.budget.detail}</p>
          {/*
            COSTUMES ONLY. This also said "and N garments are waiting on rates",
            and the garment count is not a costing input — the tier is the
            price — so on a production nobody has described it read "0
            garments", a zero with no denominator that says the wardrobe is
            empty. The costume count is from the derivation and is the number
            rates would price.
          */}
          <p className="budget__cannot-counts">
            <b>{data.budget.costumes}</b> costume{data.budget.costumes === 1 ? '' : 's'} from the
            parse {data.budget.costumes === 1 ? 'is' : 'are'} waiting on rates.
          </p>
          <button type="button" className="button button--sm" onClick={onEnterRates} data-testid="budget-enter-rates">
            Enter this production&apos;s rates
          </button>
        </div>
        <Worklist costumes={worklist} />
      </section>
    );
  }

  const budget = data.budget;

  /*
   * See the note above the table. Sorted on a COPY: `budget.costumes` is the
   * derivation's order and other panels read it.
   */
  const orderedByEvidence = useMemo(() => {
    const startedBy = new Map(data.costumes.map((v) => [v.id, v.startedBy]));
    const placesOf = new Map(data.costumes.map((v) => [v.id, v.premises?.names.length ?? 0]));
    return [...budget.costumes].sort((a, b) => {
      const ra = EVIDENCE_RANK[startedBy.get(a.costumeId) ?? ''] ?? 9;
      const rb = EVIDENCE_RANK[startedBy.get(b.costumeId) ?? ''] ?? 9;
      if (ra !== rb) return ra - rb;
      const pa = placesOf.get(a.costumeId) ?? 0;
      const pb = placesOf.get(b.costumeId) ?? 0;
      if (pa !== pb) return pb - pa;
      return b.sceneCount - a.sceneCount;
    });
  }, [budget.costumes, data.costumes]);

  const currency = budget.currency;
  const slices = byCategory(budget);
  /* Branded at the edge, once. Every figure below is wardrobe money of the rate
     card's currency; the API meter above the panel is the other kind. */
  const W = wardrobeMinor;
  const bufferPct = data.rateCard === null ? null : data.rateCard.bufferBps / 100;
  /*
   * NOTHING COSTED IS NOT ₹0, AND THE HEADLINE IS WHERE THAT GETS READ.
   *
   * The arithmetic is right — no costable costume, no lines, sum zero — and the
   * coverage line underneath already said "across 0 costumes — 55 not costed".
   * It still rendered ₹0 in the largest type on the page, which is the one
   * thing on the panel a producer reads without reading. A correct zero beside
   * a correct caption is still a screen whose loudest statement is false.
   *
   * This is the same rule as an unknown model's cost, an unset rate card, and
   * an undescribed costume: UNKNOWN IS NEVER ZERO, including when the zero is
   * arithmetically correct. Every figure derived from the total goes with it —
   * a "remaining" equal to the whole budget says nothing has been committed,
   * when what is true is that nothing has been estimated.
   */
  const nothingCosted = budget.costumesCosted === 0;
  /** How many costumes those unspecified garments are spread across. */
  const contingentCostumes = budget.costumes.filter((c) => c.unspecifiedGarments > 0).length;

  return (
    <section className="budget" data-testid="budget-panel">
      <BudgetHeader
        onEnterRates={onEnterRates}
        source={budget.rateCardSource}
        version={budget.rateCardVersion}
      />

      <div className="budget__totals">
        <div className="budget__figure">
          <dt>Estimated wardrobe</dt>
          <dd data-testid="budget-total" data-nothing-costed={nothingCosted ? 'true' : 'false'}>
            {nothingCosted
              ? <span className="budget__nothing">NOTHING COSTED YET</span>
              : <MoneyFigure minor={W(budget.total)} currency={currency} kind="estimate" basis="approx" testid="budget-total-figure" />}
          </dd>
          {/*
            THE RANGE IS GONE, AND ITS ABSENCE IS THE HEADLINE.

            It reported how far the model's answer moved across five draws,
            because the money came from the model. It does not any more: the
            total is the parser's cast structure times the production's own
            rates, and running the derivation again returns the same number to
            the rupee. There is no spread left to report.
          */}
          {/*
            WHAT THE TOTAL COVERS, beside the total itself rather than below
            the fold. An undescribed costume is not a free costume, and a
            figure that silently spans fewer costumes than the production has
            reads as complete when it is not.
          */}
          <dd className="budget__coverage" data-testid="budget-coverage">
            across {budget.costumesCosted} costume{budget.costumesCosted === 1 ? '' : 's'}
            {budget.notCosted.length > 0 ? (
              <span className="budget__uncosted-count">
                {' '}— {budget.notCosted.length} not costed
              </span>
            ) : null}
          </dd>
        </div>
        {/*
          The derived figures go with the total. A subtotal, a buffer and a
          "remaining" of the whole budget are all zero-or-full for the same
          reason — nothing was costed — and printing them makes four statements
          out of one absence.
        */}
        {nothingCosted ? null : (
          <>
            <div className="budget__figure is-minor">
              <dt>Subtotal</dt>
              <dd data-testid="budget-subtotal">
                <MoneyFigure minor={W(budget.subtotal)} currency={currency} kind="estimate" />
              </dd>
            </div>
            <div className="budget__figure is-minor">
              {/* The buffer says what it is — the stated percentage, applied
                  per costume and floored — or it is a figure nobody can defend. */}
              <dt>Buffer{bufferPct === null ? '' : ` (${bufferPct}% per costume)`}</dt>
              <dd data-testid="budget-buffer">
                <MoneyFigure minor={W(budget.buffer)} currency={currency} kind="estimate" />
              </dd>
            </div>
            {/*
              A COUNT, AND DELIBERATELY NO MONEY.

              This showed "+ ₹17.2L if also needed" until it was measured. On the
              real script that figure ran 3.1x the committed core — 352 garments
              against 105 — because five draws of one outfit union to the set of
              everything the model might say, not to a plausible addition. It is
              the per-scene garment union failure again, one layer along: union
              partial views of one thing and you get a wardrobe, not an outfit.

              A number that size cannot sit beside a total. A producer adds two
              adjacent figures, and this pair does not add to anything real. The
              COUNT is true under any reading — the script leaves these garments
              unspecified — so the count is what is shown.
            */}
            {budget.unspecifiedGarments > 0 ? (
              <div className="budget__figure is-minor is-contingent">
                <dt>Left unspecified</dt>
                <dd data-testid="budget-contingent">
                  {budget.unspecifiedGarments} garment
                  {budget.unspecifiedGarments === 1 ? '' : 's'}
                </dd>
                <dd className="budget__coverage">
                  across {contingentCostumes} costume{contingentCostumes === 1 ? '' : 's'}
                </dd>
              </div>
            ) : null}
          </>
        )}
        {budget.totalBudget !== null ? (
          <>
            <div className="budget__figure is-minor">
              <dt>Wardrobe budget (ceiling, entered)</dt>
              <dd data-testid="budget-ceiling">
                <MoneyFigure minor={W(budget.totalBudget)} currency={currency} kind="ceiling" />
              </dd>
            </div>
            {nothingCosted ? null : (
              <div className="budget__figure is-minor">
                {/*
                  REMAINING AGAINST THE ESTIMATE, and the label says so. Beside
                  a figure called "Estimated", "Remaining" reads as money not
                  yet spent; nothing on this panel is spend.
                */}
                <dt>Ceiling − estimate</dt>
                <dd data-testid="budget-remaining">
                  {budget.remaining === null
                    ? '—'
                    : <MoneyFigure minor={W(budget.remaining)} currency={currency} kind="difference" />}
                </dd>
              </div>
            )}
          </>
        ) : null}
        {/*
          THE BASIS OF EVERY FIGURE ABOVE, in one line a supervisor can read
          out: whose rates, which version, what currency, how many costumes,
          and that the total is an estimate. Each fact is also a data
          attribute, so a test can check the line says what the payload says.
        */}
        <span
          className="budget__version"
          data-testid="budget-basis"
          data-rate-source={budget.rateCardSource}
          data-rate-version={budget.rateCardVersion}
          data-currency={currency}
        >
          ESTIMATE · {budget.costumesCosted} costume{budget.costumesCosted === 1 ? '' : 's'} from
          the parse × rate card v{budget.rateCardVersion}
          {budget.rateCardSource === 'seed' ? ' (EXAMPLE RATES)' : ' (this production’s)'}
          {bufferPct === null ? '' : ` + ${bufferPct}% buffer`} · {currency}
        </span>
        {/*
          A SEEDED CARD PRODUCES PLAUSIBLE FIGURES NOBODY ENTERED, which is the
          exact thing this product refuses everywhere else — the invented
          "Projects 12", the stock-photo scene card. It is tolerable only while
          it is impossible to mistake for the production's own, so it says so
          beside every total it produced, not in a tooltip.

          AND THE SENTENCE NAMES A CONTROL THAT EXISTS. "Enter your own to
          replace them" was printed for six weeks beside a panel with no way
          to do it: the rates button rendered only in the CANNOT ESTIMATE
          state. It is in the header now, in both states.
        */}
        {budget.rateCardSource === 'seed' ? (
          <span className="budget__seeded" data-testid="budget-seeded-rates">
            EXAMPLE RATES — not this production&apos;s. Enter your own to replace them.
          </span>
        ) : null}
      </div>

      {/* An empty ring labelled "buffer 0%" is a chart of nothing. */}
      {nothingCosted ? null : <Donut slices={slices} />}

      {/*
        Costumes NOT in the total, counted. A total that quietly covers fewer
        costumes than the production has reads as complete and is not.
      */}
      {/*
        NOT COSTED IS NOT ZERO. Each of these has a reason, and the reasons
        need different things done about them: `not_described` wants a look
        asked for, `look_invalid` wants a human to look at what came back.
        Rendering them as one undifferentiated "excluded" would make the
        actionable case invisible inside the unactionable one.
      */}
      {budget.notCosted.length > 0 ? (
        <div className="budget__uncosted" data-testid="budget-not-costed">
          <p>
            <b>{budget.notCosted.length}</b> costume
            {budget.notCosted.length === 1 ? ' is' : 's are'} not in this total. They are not
            free — nobody has a costable outfit for them yet, and a figure that left them
            out silently would read as complete.
          </p>
          <ul>
            {budget.notCosted.map((n) => {
              /*
               * ── WHAT THIS CHANGE IS STILL HOLDING ──
               *
               * "no outfit described yet" was true while a split destroyed the
               * choices along with the look. Since 0064 it does not: the half
               * that keeps the change keeps its garment choices, and the same
               * sentence now reads identically to a costume nobody ever
               * described. Fixing the storage turned a true message false.
               *
               * Keyed off the COUNT, never off "was this split". A split is one
               * way to arrive here and not the only one; what the reader needs
               * to know is whether anything is held, which is what the count
               * says. `heldChoices` is counted server-side over rows that would
               * actually render.
               *
               * Undefined — an older payload — says nothing rather than "none".
               */
              const held = data.costumes.find((c) => c.id === n.costumeId)?.heldChoices;
              return (
              <li key={n.costumeId} data-testid="not-costed-row" data-held={held ?? ''}>
                <b>{n.character}</b>
                <span className="budget__worklist-scenes">
                  {n.sceneCount} scene{n.sceneCount === 1 ? '' : 's'}
                </span>
                <span className="budget__uncosted-reason" data-reason={n.reason}>
                  {n.reason === 'not_described'
                    ? (held !== undefined && held > 0
                      ? `no outfit described yet — ${held} garment choice${held === 1 ? '' : 's'} still held`
                      : 'no outfit described yet')
                    : n.reason === 'look_invalid' ? 'we refused the outfit that came back'
                      : n.reason === 'all_contingent' ? 'every garment listed is conditional'
                        : 'the model failed on this one'}
                </span>
                {/*
                  THE REASON, NOT JUST THE COUNT.
                  "Refused" alone reads as a fault in the SCRIPT, and a director
                  will go and read the screenplay looking for one. Every refusal
                  so far is a fault in OUR output, and the validator's own words
                  say which — they name the offending string.
                */}
                {n.detail !== null ? (
                  <span className="budget__uncosted-detail" data-testid="not-costed-detail">
                    {n.detail}
                  </span>
                ) : null}
              </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <Worklist costumes={worklist} />

      {/*
        THE COST BEFORE THE SPEND, every time. A split changes which costumes
        exist, so their outfits are stale — but re-asking without being asked is
        what the analyse gate exists to prevent, and a boundary change is
        exactly when somebody is experimenting.
      */}
      {quote !== null ? (
        <div className="budget__quote" data-testid="look-quote">
          <span>
            <b>{quote.estimate.costumes}</b> costume{quote.estimate.costumes === 1 ? '' : 's'} now
            have no outfit.
            {/*
              ── AND WHAT THEY ARE STILL HOLDING ──

              This block is what a designer reads immediately after a split, and
              "now have no outfit" is the whole of what it used to say. That was
              complete while a split destroyed the garment choices with the
              look. Since 0064 the half that keeps the change keeps its choices,
              and the sentence became true-but-misleading by standing still: it
              describes a loss that no longer happens and says nothing about
              what survived.

              THE COUNT IS THE CLAIM. `heldChoices` is counted server-side over
              rows that would render, so "holding N garment choice(s)" is backed
              by the same number the costume screen resolves. Nothing here names
              an action: Generate is already in this block and describing the
              outfit again is the recovery, so a second control would be a
              second promise for one act.
            */}
            {heldInQuote > 0 ? (
              <span data-testid="quote-held" data-held={heldInQuote}>
                {' '}
                {heldCostumesInQuote === 1 ? 'One of them is' : `${heldCostumesInQuote} of them are`}
                {' '}still holding {heldInQuote} garment choice{heldInQuote === 1 ? '' : 's'}.
              </span>
            ) : null}
            {' '}
            {quote.estimate.isFake
              ? 'The FAKE provider would write empty outfits over them.'
              : quote.estimate.costUsd === null
                ? 'Cost UNKNOWN for this model.'
                : (
                  <>
                    {/*
                      THE DRAW COUNT IS PART OF THE PRICE. Each costume is asked
                      N times, so a quote naming one call would be wrong by a
                      factor of N in the direction that bills the user — and
                      wrong silently, surfacing on the invoice. The projection
                      already multiplies; this says so, because a figure that
                      went up without explanation is a figure nobody trusts.
                    */}
                    Re-asking costs about{' '}
                    <b><MoneyFigure usd={apiUsd(quote.estimate.costUsd)} kind="api-spend" /></b>
                    {' '}of API spend —{' '}
                    {quote.estimate.draws} draws each, because one answer from this model is
                    a sample rather than a measurement.
                  </>
                )}
          </span>
          <button
            type="button" className="button button--sm" data-testid="look-run"
            disabled={busy || quote.estimate.isFake} onClick={onRunLooks}
          >
            {busy ? 'Asking…' : 'Describe them'}
          </button>
          <button
            type="button" className="button button--ghost button--sm"
            data-testid="look-dismiss" onClick={onDismissQuote}
          >
            Later
          </button>
        </div>
      ) : null}

      <h3 className="budget__section">Every costume, and the arithmetic</h3>
      {/*
        THE CONTROL IS WHAT MAKES THE TOTAL TRUSTWORTHY — not that the derived
        boundary is right, but that a director can make it right. The derivation
        is a guess: the deterministic rules cannot fire on a script with no
        time-of-day, and the model's own detector missed a change its look-call
        had already described.
      */}
      <p className="budget__correct-why">
        A costume&apos;s scene range is derived and often wrong. Split one where the
        character changes; join two that are really one look. Both are recorded
        in the edit log and survive a re-parse.
      </p>
      {/*
        ORDERED BY EVIDENCE, NOT BY SIZE, AND ORDERING IS NOT A THRESHOLD.

        A span is derived and the dominant error is over-merging. The spans
        least likely to be right are the ones nothing asserted — started by
        continuity, meaning the character simply appeared and nothing said they
        changed — and among those, the ones covering the most places.

        Sorting puts "no wardrobe evidence, eleven places" where an eye lands
        first, without the tool claiming a verdict it cannot derive. A badge
        would need a cutoff and §9 says thresholds are derived, never chosen;
        the measured distribution has no break to derive one from. An order has
        no cutoff in it at all.

        Ties fall back to the derivation's own order, so the sort is total and
        the table does not reshuffle between renders.
      */}
      {/* The table scrolls itself rather than the page — see .budget__scroll. */}
      <div className="budget__scroll" data-testid="budget-scroll">
      <table className="budget__table" data-testid="budget-table">
        <thead>
          <tr>
            <th>Costume</th><th>Scenes</th>
            {/*
              PLACES, AND THE HEADER SAYS WHICH UNIT.
              Premises is what a production secures; a setup is INT/EXT x
              location, so one house shot inside and out is one premises and
              two setups. Naming the unit in the header is the difference
              between a number and a number somebody can act on.
            */}
            <th title="Distinct premises across this costume's scenes. A premises is what a production secures — not INT/EXT setups.">
              Places
            </th>
            {/* Named in the header's tooltip for the same reason the Places
                header names its unit: a count is only actionable if you know
                what it counted. This one is what the SCRIPT specified, not
                everything extracted. */}
            <th title="Garments the script specified. A costume's full extracted list, including what the script left unspecified, is inside.">
              Items
            </th>
            <th className="is-num">Estimate</th>
            {/* why / split — the secondary acts. */}
            <th />
            {/*
              GENERATE, RIGHTMOST AND IN ITS OWN COLUMN, HEADER BLANK.

              `why`, `split` and `Generate` are three different kinds of act —
              explain, edit, go — and side by side they read as a row of
              equals. The primary one gets its own column so the eye finds it
              in the same place on every row, and it sits LAST because that is
              where a row resolves: read across, then act. The header stays
              blank; naming it would be labelling a button that already says
              what it does.
            */}
            <th />
          </tr>
        </thead>
        <tbody>
          {orderedByEvidence.map((c) => {
            const isOpen = open === c.costumeId;
            const view = data.costumes.find((v) => v.id === c.costumeId);
            return (
              /*
                KEYED ON THE FRAGMENT, not on the first row inside it. A costume
                renders up to three sibling rows — the row, its split list, its
                lines — and React needs one key for the group. Keying the <tr>
                instead left the fragment unkeyed and React warned on every
                render, which is the sort of warning that is still there in six
                months because it broke nothing visible.
              */
              <Fragment key={c.costumeId}>
                <tr data-testid="budget-row">
                  <td>
                    {c.character}
                    {/*
                      ACCEPTED, BUT NOT EVERY TIME. The model cannot take
                      temperature 0, so a look is a draw — and a costume the
                      validator refused on one draw and accepted on another is
                      not the same as one that came back clean. It is not a
                      refusal either, so it stays in the total and says so here.
                    */}
                    {view?.unstable != null ? (
                      <span
                        className="budget__unstable"
                        data-testid="costume-unstable"
                        title="The model was asked more than once. The figure comes from a draw the validator accepted."
                      >
                        refused {view.unstable.refusedDraws} of {view.unstable.draws}
                      </span>
                    ) : null}
                  </td>
                  <td>{c.sceneCount}</td>
                  {/*
                    A ONE-LOCATION COSTUME AND A ONE-SCENE COSTUME ARE
                    DIFFERENT FACTS.

                    Measured on the current script, 36 of 56 costumes have as
                    many places as scenes — so for most rows this column would
                    read as the scene count with extra steps, and a reader would
                    learn to skip it. Nine costumes are multi-scene in ONE place,
                    and those are the rows where it says something: a character
                    who stays put is a different wardrobe problem from one who
                    moves.

                    So the two are distinguished in the cell itself. `1 place`
                    against `3 scenes` reads as a fact; `3` against `3` is
                    marked as carrying no extra information rather than left to
                    look like it does.
                  */}
                  <PlacesCell view={view} sceneCount={c.sceneCount} />
                  <td>{c.garmentCount}</td>
                  {/* EXACT, and the tier beside it, so two rows at ₹69,000 and
                      ₹28,750 carry the reason for the gap on the row. */}
                  <td className="is-num" data-testid="budget-row-estimate" data-tier={c.tier}>
                    <MoneyFigure minor={W(c.total)} currency={currency} kind="estimate" />
                    <span className="budget__row-tier">{c.tier}</span>
                  </td>
                  {/*
                    THE FLEX IS ON AN INNER DIV, NOT ON THE CELL.

                    This was `<td className="budget__controls">` with
                    `display: flex` in the stylesheet — and a `<td>` given
                    `display: flex` STOPS BEING A TABLE CELL. It leaves the
                    row's alignment flow entirely, so `vertical-align` no
                    longer applies to it and it sat wherever its own box
                    happened to land.

                    Measured on the live page before fixing: `Generate` was
                    centred to the pixel on every row, and this cell was 14px
                    above centre on the tallest row and 6px on the 41px ones.
                    Rows vary because Places wraps, so the error grew with the
                    row and the separator appeared to cut through at the wrong
                    height.
                  */}
                  <td className="budget__controls-cell">
                    <div className="budget__controls">
                    {/* The answer to "why that number" is one click, always. */}
                    <button
                      type="button"
                      className="scene-card__action"
                      data-testid="budget-expand"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : c.costumeId)}
                    >
                      {isOpen ? 'hide' : 'why'}
                    </button>
                    {view !== undefined && view.sceneCount > 1 ? (
                      <button
                        type="button"
                        className="scene-card__action"
                        data-testid="costume-split"
                        disabled={busy}
                        onClick={() => setSplitting(splitting === c.costumeId ? null : c.costumeId)}
                      >
                        split
                      </button>
                    ) : null}
                    {view?.joinableWith !== null && view !== undefined ? (
                      <button
                        type="button"
                        className="scene-card__action"
                        data-testid="costume-join"
                        disabled={busy}
                        title="Join with the previous costume for this character"
                        onClick={() => onJoin(view)}
                      >
                        join ↑
                      </button>
                    ) : null}
                    </div>
                  </td>
                  {/*
                    THIS BUTTON OPENS THE COSTUME. IT DOES NOT SPEND, AND IT NO
                    LONGER SAYS IT DOES.

                    It was labelled "Generate" behind a `title` explaining that
                    it generates nothing. That was the wrong repair: a tooltip
                    is read by whoever is already suspicious, and the label is
                    read by everybody — so the primary red button on every row
                    of this table promised a spend it does not make, and it is
                    the first thing a stranger clicks.

                    The action that costs money lives inside the costume, with
                    its price on it, and it stays there. The label now names
                    what pressing it does; `title` adds only the part the label
                    has no room for.

                    `data-testid` was already `budget-open` — the tests knew
                    what this did before the label did.
                  */}
                  <td className="budget__primary">
                    <button
                      type="button"
                      className="button button--sm"
                      data-testid="budget-open"
                      title="Open this costume. Nothing is generated or charged until you ask for it inside."
                      onClick={() => onOpen(c.costumeId)}
                    >
                      Open
                    </button>
                  </td>
                </tr>
                {/*
                  SPLIT AT A CHOSEN SCENE. The scene list is the costume's own
                  span, and the first scene is absent: a split there is not a
                  split, it is where the costume already starts.
                */}
                {splitting === c.costumeId && view !== undefined ? (
                  <tr key={`${c.costumeId}-split`} className="budget__lines">
                    <td colSpan={5}>
                      <p className="budget__split-why">
                        A new costume for {view.character} starts at:
                      </p>
                      <ul className="budget__split-list" data-testid="split-choices">
                        {view.scenes.slice(1).map((s) => (
                          <li key={s.key}>
                            <button
                              type="button"
                              className="scene-card__action"
                              data-testid="split-at"
                              disabled={busy}
                              onClick={() => { setSplitting(null); onSplit(view, s.key); }}
                            >
                              {s.displayNumber ?? '—'} {s.slug}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ) : null}
                {isOpen ? (
                  <tr key={`${c.costumeId}-lines`} className="budget__lines">
                    <td colSpan={5}>
                      <table data-testid="budget-lines">
                        <tbody>
                          {c.lines.map((l) => (
                            <tr key={l.label}>
                              <td>{l.label}</td>
                              <td className="is-num">{l.units}</td>
                              <td>×</td>
                              <td className="is-num">
                                <MoneyFigure minor={W(l.rate)} currency={currency} kind="estimate" />
                              </td>
                              <td>=</td>
                              <td className="is-num">
                                <MoneyFigure minor={W(l.amount)} currency={currency} kind="estimate" />
                              </td>
                            </tr>
                          ))}
                          <tr className="is-sum">
                            <td>subtotal</td><td /><td /><td /><td />
                            <td className="is-num">
                              <MoneyFigure minor={W(c.subtotal)} currency={currency} kind="estimate" />
                            </td>
                          </tr>
                          <tr className="is-sum">
                            <td>buffer{bufferPct === null ? '' : ` (${bufferPct}%, floored)`}</td>
                            <td /><td /><td /><td />
                            <td className="is-num">
                              <MoneyFigure minor={W(c.buffer)} currency={currency} kind="estimate" />
                            </td>
                          </tr>
                          <tr className="is-sum is-total">
                            <td>total</td><td /><td /><td /><td />
                            <td className="is-num">
                              <MoneyFigure minor={W(c.total)} currency={currency} kind="estimate" />
                            </td>
                          </tr>
                          {/*
                            Below the total, and outside it. A conditional
                            garment sits under the line a reader has just added
                            up, because putting it above would make the sum
                            wrong for whichever reading they took.
                          */}
                          {c.unspecifiedGarments > 0 ? (
                            <tr className="is-sum is-contingent">
                              <td>left unspecified</td>
                              <td className="is-num">{c.unspecifiedGarments}</td>
                              <td /><td /><td />
                              <td className="is-num">description only</td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                      {/*
                        WHICH GARMENTS, AND HOW MANY DRAWS NAMED EACH.

                        The cost lines above are tiers and counts — they cannot
                        say WHAT the money is for. "named in 5 of 5" beside a
                        wool coat and "2 of 5" beside a pocket square is the
                        difference between a garment the script supports and one
                        the model produced on one occasion, and it is the
                        EVIDENCE behind the contingent split rather than a
                        verdict a reader has to take on trust.
                      */}
                      {view !== undefined && view.garments.length > 0 ? (
                        <ul className="budget__garments" data-testid="budget-garments">
                          {view.garments.map((g, gi) => (
                            <li
                              key={`${g.item}-${String(gi)}`}
                              data-contingent={g.contingent === true ? 'true' : 'false'}
                            >
                              <span className="budget__garment-item">{g.item}</span>
                              <span className="budget__garment-tier">
                                {g.complexity} · {g.sourcing}
                              </span>
                              {typeof g.support === 'number' && typeof g.draws === 'number'
                              && g.draws > 1 ? (
                                <span className="budget__garment-support">
                                  named in {g.support} of {g.draws}
                                </span>
                                ) : null}
                              {g.contingent === true ? (
                                <span className="budget__garment-maybe">not in the total</span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {/*
                        ALLOCATION, never a cost. A costume worn in 26 scenes
                        contributes a twenty-sixth of itself to each; calling
                        that the scene's wardrobe cost is the per-scene
                        multiplication this whole model exists to avoid.

                        AND NOT PRINTED AT ALL WHEN THE SPAN IS ONE. Dividing by
                        one restates the total, so the row would carry the same
                        figure twice under two different labels — which invites
                        a reader to take them for two facts and add them. The
                        word "allocated" does no work when there is nothing to
                        allocate across.
                      */}
                      <p className="budget__allocation" data-testid="budget-allocation">
                        {c.sceneCount === 1 ? (
                          <>Worn in 1 scene, so the whole estimate sits there. Nothing to allocate.</>
                        ) : (
                          <>
                            Worn in {c.sceneCount} scenes —{' '}
                            <b>
                              <MoneyFigure
                                minor={W(Math.floor(c.total / c.sceneCount))}
                                currency={currency}
                                kind="estimate"
                              />
                            </b>{' '}
                            allocated per scene. An allocation, not a per-scene cost.
                          </>
                        )}
                      </p>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      </div>
    </section>
  );
}

function BudgetHeader(
  { onEnterRates, source, version }: {
    onEnterRates: () => void;
    /** Null while there is no card at all. */
    source: 'user' | 'seed' | null;
    version: number | null;
  },
): React.ReactElement {
  return (
    <header className="budget__head">
      <h2>Wardrobe</h2>
      {/* In the interface, permanently: these are estimates. */}
      <span className="budget__estimate-tag" data-testid="budget-estimate-tag">ESTIMATE</span>
      {/*
        THIS USED TO SAY "read-only — corrections are not built yet", and they
        are: split, join, story-day split and the rate card all write the
        operation log or a new rate card version, and every one of them moves
        the total. A producer reading "read-only" concluded the figure could
        not be argued with, which is the opposite of what the panel is for. It
        now says what CAN be corrected, in the words of the controls below.
      */}
      <span className="budget__readonly" data-testid="budget-readonly">
        corrected by split, join and the rate card — every change is logged
      </span>
      {/*
        THE RATES, REACHABLE IN EVERY STATE. This button rendered only under
        CANNOT ESTIMATE; with a seeded card on screen the panel told a reader
        to "enter your own" and offered no way to. Saving appends a version —
        the figures already circulated against v1 stay reproducible.
      */}
      <button
        type="button"
        className="button button--ghost button--sm budget__rates"
        data-testid="budget-rates"
        onClick={onEnterRates}
      >
        {source === null
          ? 'Enter this production’s rates'
          : source === 'seed'
            ? 'Replace the example rates'
            : `Update rates (v${version === null ? '?' : version + 1})`}
      </button>
    </header>
  );
}

/** What a not-costed costume needs a person to do, in four words. */
const UNCOSTED_WORDING: Record<string, string> = {
  not_described: 'not costed — no outfit yet',
  look_invalid: 'not costed — we refused the outfit',
  look_failed: 'not costed — the model failed',
  all_contingent: 'not costed — every garment is conditional',
};

/**
 * The same wording, plus what the change is still holding.
 *
 * Only `not_described` varies: it is the reason a split produces, and the one
 * that used to read the same whether the choices had survived or not. The other
 * three describe a look that CAME BACK and was rejected, where the choices were
 * never at risk and mentioning them would be noise.
 *
 * The count is the whole claim. Nothing here says a split happened, because the
 * screen does not know that and does not need to.
 */
function uncostedWording(reason: string, held: number | undefined): string {
  const base = UNCOSTED_WORDING[reason] ?? 'not costed';
  if (reason !== 'not_described' || held === undefined || held === 0) return base;
  return `${base}, ${held} choice${held === 1 ? '' : 's'} held`;
}

function Worklist(
  { costumes }: {
    costumes: { costume: CostumeView; uncostedReason: string | null }[];
  },
): React.ReactElement | null {
  if (costumes.length === 0) return null;
  return (
    <div className="budget__worklist" data-testid="budget-worklist">
      <h3 className="budget__section">Where the script says least</h3>
      <p className="budget__worklist-why">
        The number is AGREEMENT: how much five independent draws of the same
        question had in common. It is measured from our own calls, not reported
        by the model. A low figure is not a failure — it is where the script
        says least, where your judgement is needed, and where a derived estimate
        should be trusted least.
      </p>
      <ul>
        {costumes.map(({ costume: c, uncostedReason }) => (
          <li
            key={c.id}
            data-testid="worklist-item"
            data-uncosted={uncostedReason === null ? 'false' : 'true'}
            /* The premise the wording is keyed off, exposed so a test asserts
               the count rather than matching the sentence built from it. */
            data-held={c.heldChoices ?? ''}
          >
            <span className="budget__conf" data-confidence={c.agreement}>
              {uncostedReason !== null ? '!' : c.agreement === null ? '—' : c.agreement.toFixed(2)}
            </span>
            <b>{c.character}</b>
            <span className="budget__worklist-scenes">
              {c.sceneRowIds.length} scene{c.sceneRowIds.length === 1 ? '' : 's'}
            </span>
            <span className="budget__worklist-items">
              {uncostedReason !== null
                ? uncostedWording(uncostedReason, c.heldChoices)
                : `${c.garments.length} item${c.garments.length === 1 ? '' : 's'}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
