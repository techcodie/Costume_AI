/**
 * BUDGETING — the estimate against what was actually invoiced.
 *
 * PROPOSAL, specified in `docs/wardrobe-spend.md`.
 *
 * ── WHY THIS PAGE IS LEGITIMATE NOW AND WAS NOT BEFORE ──
 *
 * The Budgeting nav item carried `href: '/costume'` until 2026-09-06 and was
 * disabled on that date because two entries pointed at one route:
 * `docs/what-is-built.md` §1 — *"Two names for one place is a promise that
 * there are two places."* An analysis on 2026-09-29 refused to build it again,
 * having found that every field of every money endpoint was already rendered
 * inside `/costume`.
 *
 * What changed is that invoiced actuals now exist. Variance — what a costume
 * was estimated at, what a supplier billed, and the difference — is not on
 * `/costume` and cannot be: `/costume` shows one costume at a time and asks
 * *what should this be and what should it cost*. This page asks *what did it
 * cost, and where did the projection turn out wrong*, which is a question about
 * the production rather than about a garment.
 *
 * ── THE AI DOES NOT COST THE WARDROBE ──
 *
 * `design/README.md` departure #2. The estimate is the parser's cast structure
 * times the production's own rates: how many costumes, for which characters,
 * worn in how many scenes, which characters are principal. The model's
 * itemisation was measured at about HALF AN OUTFIT — 4.2 garments of the ~8 in
 * one — so costing from it understated the wardrobe by roughly half, always, in
 * one direction. A systematic error does not average out across a production,
 * and a money page is the worst possible place to give that away. The page
 * states what produced each figure, once, at the top.
 *
 * ── THE TWO KINDS OF MONEY ──
 *
 * Everything here is wardrobe money in the rate card's currency, script-scoped,
 * and renders through `MoneyFigure` so each figure carries that on itself.
 * `SpendMeter` — API spend, USD, org-wide, out of a table with no `script_id`
 * — does NOT appear on this page. It is the one screen where a reader is most
 * primed to add two numbers together, so the second number is not put in front
 * of them.
 *
 * ── NOTHING IS INFERRED HERE ──
 *
 * Every figure is a field of the `/variance` response. Two views computing "the
 * same" number independently is how the header once said 1 scene while the
 * contact sheet showed 85.
 *
 * ── A DRAFT WITH NO COSTUMES IS REFUSED, NOT COSTED AT ZERO ──
 *
 * Driven on 2026-10-07 with a fixture that parses to no speaking cast, this
 * page printed `ESTIMATED ₹0.00 · INVOICED ₹0.00 · DIFFERENCE ₹0.00 · 0 of 0`
 * while `/costume` said NOTHING COSTED YET for the same draft. Three money
 * figures for a wardrobe that does not exist, and a coverage with no
 * denominator. UNKNOWN IS NEVER ZERO, including when the zero is
 * arithmetically correct: with `costumesTotal === 0` the page now says there is
 * nothing to cost and renders no amount at all.
 */
'use client';

import type React from 'react';

import { differenceWords, wardrobeMinor } from '../lib/money';
import { MoneyFigure } from './MoneyFigure';

/** One costume change, estimate against invoiced. All amounts are MINOR UNITS. */
export interface ChangeVariance {
  costumeId: string;
  character: string;
  changeKey: string;
  estimateMinor: number | null;
  invoicedMinor: number | null;
  /** Null when either side is absent — never 0, which would read as "on budget". */
  differenceMinor: number | null;
}

export interface VarianceOk {
  status: 'ok';
  currency: string;
  rateCardSource: 'user' | 'seed';
  rateCardVersion: number;
  costumesTotal: number;
  costumesInvoiced: number;
  estimateMinor: number;
  invoicedMinor: number;
  perChange: ChangeVariance[];
  orphanedRows: number;
  orphanedMinor: number;
  wrongCurrencyRows: number;
  records: 'invoices';
}

export interface VarianceCannotCompare {
  status: 'cannot_compare';
  reason: string;
  detail: string;
  currency: string;
  costumesTotal: number;
  costumesInvoiced: number;
  invoicedMinor: number;
  orphanedRows: number;
  wrongCurrencyRows: number;
  records: 'invoices';
}

export type Variance = VarianceOk | VarianceCannotCompare;

function Figure({ label, children, testid }: {
  label: string; children: React.ReactNode; testid: string;
}): React.ReactElement {
  return (
    <div className="budgeting__figure" data-testid={testid}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function BudgetingPage(
  { variance, signOffHref }: { variance: Variance; signOffHref?: string },
): React.ReactElement {
  const v = variance;
  const W = wardrobeMinor;
  const noCostumes = v.costumesTotal === 0;
  const source = v.status === 'ok' ? v.rateCardSource : null;

  return (
    <div
      className="budgeting"
      data-testid="budgeting"
      data-state={noCostumes ? 'no-costumes' : v.status}
      data-currency={v.currency}
    >
      {/*
        WHAT PRODUCED EACH FIGURE, said once — and WHOSE rates, said truthfully.
        This read "this production's own rate card" over a seeded card, and the
        EXAMPLE RATES panel directly beneath contradicted it.
      */}
      <p className="budgeting__provenance" data-testid="budgeting-provenance" data-rate-source={source ?? 'none'}>
        The estimate is counted by the parser and priced by{' '}
        {source === 'seed'
          ? <b>example rates — not this production&rsquo;s</b>
          : source === 'user'
            ? 'this production’s own rate card'
            : 'a rate card this production has not entered yet'}
        . Invoiced figures are entered by hand from supplier documents. No model
        produced any number on this page. Every amount is in{' '}
        <span className="budgeting__num">{v.currency}</span>; API spend in dollars is
        not on this page.
      </p>

      {/*
        EXAMPLE RATES ARE CARRIED THROUGH, not hidden. A variance against a
        seeded card is arithmetic, not a finding about this production.
      */}
      {v.status === 'ok' && v.rateCardSource === 'seed' ? (
        <p className="budgeting__example" data-testid="budgeting-example-rates">
          <b>EXAMPLE RATES — not this production&rsquo;s.</b> Every estimate below is priced
          from the seeded rate card (version{' '}
          <span className="budgeting__num">{v.rateCardVersion}</span>). Replace them from
          the Costume Workspace&rsquo;s rates button before reading any difference as a
          finding.
        </p>
      ) : null}

      {/*
        NO COSTUMES MEANS NOTHING TO COST — not an estimate of zero, not an
        invoiced total of zero, not "0 of 0". The derivation found no span to
        price because the parse found no speaking cast; say that and stop.
      */}
      {noCostumes ? (
        <section className="budgeting__refusal" data-testid="budgeting-no-costumes">
          <b className="budgeting__refusal-head">NOTHING TO COST.</b>
          <p className="budgeting__refusal-why">
            The parser derived no costumes from this draft — a costume is a character&rsquo;s
            span of scenes, and this draft has no speaking character to span them. There is
            no estimate, so no amount is shown; a figure here would be a zero standing for
            an absence.
          </p>
          {v.orphanedRows + v.wrongCurrencyRows > 0 ? (
            <p className="budgeting__refusal-why" data-testid="budgeting-no-costumes-invoices">
              <span className="budgeting__num">{v.orphanedRows + v.wrongCurrencyRows}</span>
              {' '}invoice{v.orphanedRows + v.wrongCurrencyRows === 1 ? ' is' : 's are'} recorded
              against this draft and none of them names a costume that exists. They are not
              summed.
            </p>
          ) : null}
        </section>
      ) : null}

      {/*
        NO ESTIMATE MEANS CANNOT COMPARE, NOT A DIFFERENCE OF ZERO. /costume
        already prints CANNOT ESTIMATE rather than a number when no rates are
        set, because a guessed figure is the one a crew gets planned around.
      */}
      {!noCostumes && v.status === 'cannot_compare' ? (
        <section className="budgeting__refusal" data-testid="budgeting-cannot-compare">
          <b className="budgeting__refusal-head">CANNOT COMPARE.</b>
          <p className="budgeting__refusal-why">
            {v.detail} There is no estimate to vary from, so no difference is shown —
            a figure here would be a guess about what this wardrobe should have cost.
          </p>
          <p className="budgeting__refusal-why">
            What <em>is</em> recorded:{' '}
            <MoneyFigure minor={W(v.invoicedMinor)} currency={v.currency} kind="invoiced" fractionDigits={2} />
            {' '}invoiced across{' '}
            <span className="budgeting__num">{v.costumesInvoiced}</span> of{' '}
            <span className="budgeting__num">{v.costumesTotal}</span> costumes.
          </p>
        </section>
      ) : null}

      {/* ── THE TOTALS ── */}
      {noCostumes ? null : (
        <dl className="budgeting__figures">
          {v.status === 'ok' ? (
            <Figure label="Estimated" testid="budgeting-estimate">
              <MoneyFigure
                minor={W(v.estimateMinor)} currency={v.currency} kind="estimate"
                fractionDigits={2} className="budgeting__amount"
              />
              <span className="budgeting__of" data-testid="budgeting-estimate-basis">
                {' '}{v.costumesTotal} costume{v.costumesTotal === 1 ? '' : 's'} · rate card
                v{v.rateCardVersion}{v.rateCardSource === 'seed' ? ' · EXAMPLE RATES' : ''}
              </span>
            </Figure>
          ) : null}
          <Figure label="Invoiced" testid="budgeting-invoiced">
            <MoneyFigure
              minor={W(v.invoicedMinor)} currency={v.currency} kind="invoiced"
              fractionDigits={2} className="budgeting__amount"
            />
          </Figure>
          {v.status === 'ok' ? (
            <Figure label="Difference" testid="budgeting-difference">
              <MoneyFigure
                minor={W(v.invoicedMinor - v.estimateMinor)} currency={v.currency}
                kind="difference" fractionDigits={2} className="budgeting__amount"
              />
              <span
                className="budgeting__of"
                data-testid="budgeting-difference-sign"
                data-sign={differenceWords(v.invoicedMinor - v.estimateMinor).sign}
              >
                {' '}{differenceWords(v.invoicedMinor - v.estimateMinor).word}
                {v.costumesInvoiced < v.costumesTotal
                  ? ` — ${v.costumesTotal - v.costumesInvoiced} of ${v.costumesTotal} costumes have no invoice yet`
                  : ''}
              </span>
            </Figure>
          ) : null}
          {/*
            THE DENOMINATOR. deriveCostumes, never a count of stored rows — a
            stored look is a DESCRIPTION and can outlive its subject, which is why
            /stages reads "34 of 36 costumes described · 1 described a span that
            no longer exists".
          */}
          <Figure label="Costumes invoiced" testid="budgeting-coverage">
            <span className="budgeting__amount">{v.costumesInvoiced}</span>
            <span className="budgeting__of"> of {v.costumesTotal}</span>
          </Figure>
        </dl>
      )}

      {/*
        COUNTED, NAMED, AND IN NO TOTAL ABOVE. A costume_split can leave an
        invoice whose change no longer begins anywhere. Continuing produces a
        true but partial answer, so it counts rather than throwing — and the
        count is on the page rather than in a log, because the reader is what
        decides whether the total meant anything.
      */}
      {!noCostumes && v.orphanedRows > 0 ? (
        <p className="budgeting__orphans" data-testid="budgeting-orphans">
          <span className="budgeting__num">{v.orphanedRows}</span> invoice
          {v.orphanedRows === 1 ? '' : 's'} named a costume that no longer exists — most
          likely a span that was re-cut after the invoice was entered.
          {v.status === 'ok' ? (
            <> Worth{' '}
              <MoneyFigure minor={W(v.orphanedMinor)} currency={v.currency} kind="invoiced" fractionDigits={2} />
              , and <b>not included in any figure above</b>.</>
          ) : <> <b>Not included in any figure above.</b></>}
        </p>
      ) : null}

      {!noCostumes && v.wrongCurrencyRows > 0 ? (
        <p className="budgeting__orphans" data-testid="budgeting-wrong-currency">
          <span className="budgeting__num">{v.wrongCurrencyRows}</span> invoice
          {v.wrongCurrencyRows === 1 ? ' is' : 's are'} in a currency this rate card does
          not use. They are <b>not converted and not included</b> — this system holds no
          exchange rate, and inventing one would be inventing a number.
        </p>
      ) : null}

      {/* ── THE WORKLIST: per change, and which are not invoiced ── */}
      {!noCostumes && v.status === 'ok' ? (
        <section className="budgeting__panel">
          <h2 className="budgeting__panel-label">Every costume, estimate against invoiced</h2>
          <div className="budgeting__scroll">
            <table className="budgeting__table" data-testid="budgeting-table">
              <thead>
                <tr>
                  <th scope="col">Character</th>
                  <th scope="col">Estimated</th>
                  <th scope="col">Invoiced</th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {/* Keyed on the derived change key — an identity, never an index. */}
                {v.perChange.map((c) => (
                  <tr
                    key={c.changeKey}
                    data-testid="budgeting-row"
                    data-change-key={c.changeKey}
                    data-invoiced={c.invoicedMinor === null ? 'false' : 'true'}
                  >
                    <td>{c.character}</td>
                    <td className="budgeting__cell-num">
                      {c.estimateMinor === null
                        ? <span className="budgeting__unset">not costed</span>
                        : <MoneyFigure minor={W(c.estimateMinor)} currency={v.currency} kind="estimate" fractionDigits={2} />}
                    </td>
                    <td className="budgeting__cell-num">
                      {/*
                        NOT INVOICED IS NOT ZERO. A bare 0 would say a supplier
                        billed nothing for this costume; the truth is that
                        nobody has entered an invoice yet.
                      */}
                      {c.invoicedMinor === null
                        ? <span className="budgeting__unset" data-testid="budgeting-uninvoiced">
                            not invoiced
                          </span>
                        : <MoneyFigure minor={W(c.invoicedMinor)} currency={v.currency} kind="invoiced" fractionDigits={2} />}
                    </td>
                    <td className="budgeting__cell-num">
                      {c.differenceMinor === null
                        ? <span className="budgeting__unset">—</span>
                        : (
                          <span data-sign={differenceWords(c.differenceMinor).sign}>
                            <MoneyFigure minor={W(c.differenceMinor)} currency={v.currency} kind="difference" fractionDigits={2} />
                            <span className="budgeting__of"> {differenceWords(c.differenceMinor).word}</span>
                          </span>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/*
        THE BASIS OF EVERY FIGURE, ON THE PAGE. /costume reaches the rate card
        through a button; here it is what every difference above is measured
        against, so it is visible rather than one click away.
      */}
      {!noCostumes && v.status === 'ok' ? (
        <p className="budgeting__basis" data-testid="budgeting-basis">
          Priced against rate card version{' '}
          <span className="budgeting__num">{v.rateCardVersion}</span>
          {v.rateCardSource === 'seed' ? ' (seeded example rates)' : ' (this production’s)'}
          . Recorded actuals are <span className="budgeting__num">{v.records}</span> only —
          purchase orders and payments are not yet recordable.
        </p>
      ) : null}

      {/*
        THE SIGN-OFF SHEET. A producer signs paper, not a scrolling page; the
        sheet prints by tier and by character with the rate card's version and
        source at the top, and says it is an estimate and not a quotation.
      */}
      {signOffHref !== undefined && !noCostumes ? (
        <p className="budgeting__sign">
          <a className="button button--sm" href={signOffHref} data-testid="budgeting-sign-off">
            Open the sign-off sheet
          </a>
          <span className="budgeting__of"> — printable, by tier and by character</span>
        </p>
      ) : null}
    </div>
  );
}
