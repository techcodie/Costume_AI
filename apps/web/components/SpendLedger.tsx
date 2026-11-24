/**
 * WHAT THIS COSTUME ACTUALLY COST — entry and ledger, on the costume detail.
 *
 * PROPOSAL, specified in `docs/wardrobe-spend.md`. Mounted by `CostumeDetail`
 * in one line so that file barely changes: `integration/teacher-demo` leaves it
 * and `BudgetPanel`, `CostumeWorkspace`, `RateCardForm` and `SpendMeter`
 * untouched, and keeping them that way avoids a conflict nobody needs.
 *
 * ── WHY HERE AND NOT ON A SEPARATE SCREEN ──
 *
 * This is where a designer stands when they know a cost. `condition-state.md`
 * §10 is the worked example of the alternative: the table, the CHECKs, the
 * price model and the API routes all shipped, and NOTHING ON ANY SCREEN COULD
 * CREATE A ROW. Every piece was correct and the gap was between them.
 *
 * ── THE TWO KINDS OF MONEY ──
 *
 * Every figure here is INR paise, script-scoped, from `wardrobe_spend`. The
 * API-spend meter is USD and org-wide and lives elsewhere; nothing on this
 * panel is added to it, compared with it, or rendered beside it.
 *
 * ── AND WHAT PRODUCED THE FIGURE ──
 *
 * A person typed it off a supplier's invoice. No model proposes an amount, no
 * default fills one in, and the estimate this sits beside is the parser's cast
 * structure times the production's own rates. The panel says so once, because
 * a money screen is the worst place to leave that to inference.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { hrefFor } from '../lib/entities';

/** Mirrors the API's entry DTO. Amounts are PAISE — integers, never floats. */
export interface SpendEntry {
  id: string;
  changeKey: string;
  amountMinor: number;
  currency: string;
  payee: string | null;
  reference: string | null;
  incurredOn: string;
  note: string | null;
  supersedes: string | null;
  supersededBy: string | null;
  voidedReason: string | null;
  current: boolean;
  enteredBy: string | null;
  enteredAt: string;
}

type Phase = 'loading' | 'ready' | 'failed';

/**
 * ONE REMEDY AND ONE ACTION PER CODE, the shape `ParseErrorPanel` uses. A
 * generic "something went wrong" tells a designer nothing they can act on, and
 * on a money screen the difference between "the server refused this" and "the
 * request never arrived" decides whether they retype it or call somebody.
 */
const REMEDY: Record<string, string> = {
  'kind is not an input':
    'This build records invoices only. A purchase order or a payment cannot be '
    + 'entered yet, because nothing yet relates a payment to the invoice it settles.',
  'createdBy is not an input':
    'An entry is attributed to you automatically. Remove the field and try again.',
  'changeKey must be a derived costume key':
    'This costume has no stable identity on screen. Reload the page — if it '
    + 'persists, the breakdown may be mid-reparse.',
  'amountMinor must be a non-negative integer':
    'Enter the amount in whole paise. A correction is a new entry, never a '
    + 'negative one.',
  'currency must be an ISO 4217 code': 'Use a three-letter code, such as INR.',
  'incurredOn must be a YYYY-MM-DD date':
    "Use the date on the supplier's document, not today's.",
  'already corrected':
    'That entry has already been corrected. Correct the current one instead.',
  'script not found': 'This draft is no longer available. Reload the page.',
};

/** Paise to a readable figure. No rounding: this is the audit trail. */
function money(minor: number, currency: string): string {
  const major = minor / 100;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency', currency, maximumFractionDigits: 2,
    }).format(major);
  } catch {
    // An unknown code is still a real entry; showing the number beats hiding it.
    return `${currency} ${major.toFixed(2)}`;
  }
}

export function SpendLedger({ scriptId, changeKey, character }: {
  scriptId: string;
  /** The derived anchor. Absent means this costume has no stable identity. */
  changeKey: string | undefined;
  character: string;
}): React.ReactElement | null {
  const [phase, setPhase] = useState<Phase>('loading');
  const [entries, setEntries] = useState<SpendEntry[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ error: string; detail?: string } | null>(null);
  /*
   * WHICH WORKSHOP THE BILL IS FROM, by id (Update 5, Appendix J, J.7 step 3).
   * The ledger already stores it — a workshop's "What was paid to it" sums
   * exactly these rows — and this form never sent it, so a paper bill from a
   * workshop could never appear on the workshop. Optional, as it always was:
   * not every bill is a workshop's. `null` is a failed read, said as one.
   */
  const [vendorId, setVendorId] = useState('');
  const [vendors, setVendors] = useState<{ id: string; name: string }[] | null>([]);
  useEffect(() => {
    void fetch('/api/vendors').then(async (r) => {
      if (!r.ok) { setVendors(null); return; }
      const body = await r.json() as { vendors?: { id: string; name: string; retiredAt: string | null }[] };
      setVendors((body.vendors ?? []).filter((v) => v.retiredAt === null).map((v) => ({ id: v.id, name: v.name })));
    }).catch(() => setVendors(null));
  }, []);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const r = await fetch(`/api/scripts/${scriptId}/spend`);
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setFailure(body.error ?? `The ledger request returned ${r.status}.`);
        setPhase('failed');
        return;
      }
      const body = await r.json() as { entries: SpendEntry[] };
      setEntries(body.entries ?? []);
      setFailure(null);
      setPhase('ready');
    } catch {
      /*
       * A FAILED READ IS NOT AN EMPTY LEDGER. Rendering nothing here would say
       * "this costume cost nothing", which is a claim about the production.
       */
      setFailure('The ledger could not be reached.');
      setPhase('failed');
    }
  }, [scriptId]);

  useEffect(() => { void load(); }, [load]);

  /*
   * NO STABLE IDENTITY, NO ENTRY CONTROL. A costume with no `changeKey` cannot
   * be written against — the API would refuse it — so offering the form would
   * draw a button that 400s on click, which is the defect this whole design is
   * undoing one layer up.
   */
  if (changeKey === undefined || changeKey === '') {
    return (
      <section className="wspend" data-testid="wardrobe-ledger" data-state="unanchored">
        <h3 className="wspend__title">What this cost</h3>
        <p className="wspend__note" data-testid="wardrobe-unanchored">
          This costume has no stable identity yet, so an invoice cannot be attached to it.
          Reload the page; if it persists, the breakdown may be part-way through a re-parse.
        </p>
      </section>
    );
  }

  const mine = entries.filter((e) => e.changeKey === changeKey);
  const current = mine.filter((e) => e.current);
  const currency = current[0]?.currency ?? 'INR';
  const invoicedMinor = current.reduce((n, e) => n + e.amountMinor, 0);

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    /*
     * THE TYPED VALUES ARE READ FROM THE FORM, NOT FROM STATE. The four fields
     * are uncontrolled: a controlled input whose update cannot commit before the
     * next keystroke is put back to its last committed value by React, so typing
     * while this page is still settling its reads kept only the last character
     * of each field (J.1 on a production build: ₹0.00, payee "s", ref "1").
     * The browser owns what was typed; React never rewrites it.
     */
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string): string => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    const amount = field('amount');
    const incurredOn = field('incurredOn');
    const payee = field('payee');
    const reference = field('reference');
    setSaveError(null);

    /*
     * PAISE, PARSED STRICTLY. `Number('12.5')` is 12.5, and a fractional paise
     * is not a thing — sending it would be refused by the API, but refusing it
     * here says which field is wrong instead of which request was.
     */
    const minor = Number(amount.trim());
    if (!Number.isSafeInteger(minor) || minor < 0) {
      setSaveError({
        error: 'amountMinor must be a non-negative integer',
        detail: 'Enter whole paise — 500000 for ₹5,000.',
      });
      return;
    }

    setSaving(true);
    try {
      const r = await fetch(`/api/scripts/${scriptId}/spend`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          changeKey,
          amountMinor: minor,
          currency: 'INR',
          incurredOn: incurredOn.trim(),
          payee: payee.trim() === '' ? null : payee.trim(),
          reference: reference.trim() === '' ? null : reference.trim(),
          ...(vendorId === '' ? {} : { vendorId }),
        }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string; detail?: string };
        setSaveError({
          error: body.error ?? `The entry was refused (${r.status}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return;
      }
      form.reset(); setVendorId('');
      await load();
    } catch {
      setSaveError({
        error: 'The entry could not be sent.',
        detail: 'Nothing was recorded. Check the connection and try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="wspend" data-testid="wardrobe-ledger" data-state={phase}>
      <h3 className="wspend__title">What this cost</h3>

      {/*
        SAID ONCE, HERE. The estimate elsewhere on this page is the parser's
        cast structure times the production's rates; the figures below are typed
        off supplier documents. Neither was written by a model.
      */}
      <p className="wspend__provenance" data-testid="wardrobe-provenance">
        Entered by hand from supplier invoices. Nothing here is proposed, defaulted or
        written by a model.
      </p>

      {phase === 'loading' ? (
        <p className="wspend__note" data-testid="wardrobe-loading">Reading the ledger…</p>
      ) : null}

      {phase === 'failed' ? (
        <div className="wspend__error" data-testid="wardrobe-failed">
          <b className="wspend__error-head">The ledger could not be read</b>
          <p className="wspend__error-why">
            {failure} <b>This is a failed request, not a statement about this costume.</b>{' '}
            Nothing has been lost.
          </p>
          <button
            type="button" className="button button--sm"
            data-testid="wardrobe-retry" onClick={() => { void load(); }}
          >
            Try again
          </button>
        </div>
      ) : null}

      {phase === 'ready' ? (
        <>
          {/*
            A GENUINE ZERO NEEDS ITS DENOMINATOR. "nothing invoiced yet" is a
            true sentence about a job not yet done; a bare ₹0 would assert that
            this costume cost nothing.
          */}
          {current.length === 0 ? (
            <p className="wspend__empty" data-testid="wardrobe-empty">
              <b>Nothing invoiced yet</b> for {character}&rsquo;s costume. When a supplier
              bills for it, enter the invoice below and it will be compared against the
              estimate on the Budgeting page.
            </p>
          ) : (
            <p className="wspend__total" data-testid="wardrobe-total">
              <span className="wspend__amount">{money(invoicedMinor, currency)}</span>
              {' '}invoiced across{' '}
              <span className="wspend__count">{current.length}</span>
              {current.length === 1 ? ' entry' : ' entries'}
            </p>
          )}

          {mine.length > 0 ? (
            <div className="wspend__scroll">
              <table className="wspend__table" data-testid="wardrobe-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Payee</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Entered by</th>
                    <th scope="col">Voucher</th>
                  </tr>
                </thead>
                <tbody>
                  {/*
                    KEYED ON THE ROW ID, never on an index and never on a field
                    a person can edit. A React key built from mutable content
                    unmounts the row mid-edit.
                  */}
                  {mine.map((e) => (
                    <tr
                      key={e.id}
                      data-testid="wardrobe-row"
                      data-current={e.current ? 'true' : 'false'}
                    >
                      <td className="wspend__cell-mono">{e.incurredOn}</td>
                      <td className="wspend__cell-mono">{money(e.amountMinor, e.currency)}</td>
                      <td>{e.payee ?? '—'}</td>
                      <td className="wspend__cell-mono">{e.reference ?? '—'}</td>
                      <td className="wspend__cell-who">
                        {e.enteredBy ?? 'unattributed'}
                        {e.supersededBy !== null ? (
                          <span className="wspend__superseded" data-testid="wardrobe-superseded">
                            corrected
                          </span>
                        ) : null}
                        {e.voidedReason !== null ? (
                          <span className="wspend__voided" data-testid="wardrobe-voided">
                            withdrawn
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {/* A printable payment voucher for this entry, found by
                            its id. A corrected or withdrawn one prints with
                            that status across it. */}
                        <a className="link" href={hrefFor('voucher', e.id, { parent: scriptId })}
                          data-testid="wardrobe-voucher">
                          Print
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <form className="wspend__form" onSubmit={(e) => { void submit(e); }}>
            <div className="wspend__fields">
              <label className="wspend__field">
                <span>Amount (paise)</span>
                <input
                  className="wspend__input" data-testid="wardrobe-amount" inputMode="numeric"
                  name="amount" defaultValue=""
                  placeholder="500000"
                />
              </label>
              <label className="wspend__field">
                <span>Invoice date</span>
                <input
                  className="wspend__input" data-testid="wardrobe-date" type="date"
                  name="incurredOn" defaultValue=""
                />
              </label>
              <label className="wspend__field">
                <span>Payee</span>
                <input
                  className="wspend__input" data-testid="wardrobe-payee"
                  name="payee" defaultValue=""
                />
              </label>
              <label className="wspend__field">
                <span>Invoice no.</span>
                <input
                  className="wspend__input" data-testid="wardrobe-reference"
                  name="reference" defaultValue=""
                />
              </label>
              {vendors === null ? (
                <p className="wspend__note" data-testid="wardrobe-vendors-unread">
                  The workshops could not be read, so this bill cannot name one. It can still be recorded.
                </p>
              ) : vendors.length === 0 ? null : (
                <label className="wspend__field">
                  <span>Workshop</span>
                  <select
                    className="wspend__input" data-testid="wardrobe-vendor"
                    value={vendorId} onChange={(e) => setVendorId(e.target.value)}
                  >
                    <option value="">Not a workshop’s bill</option>
                    {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </label>
              )}
            </div>

            {saveError !== null ? (
              <div className="wspend__error" data-testid="wardrobe-save-error">
                <b className="wspend__error-head">{saveError.error}</b>
                <p className="wspend__error-why" data-testid="wardrobe-save-remedy">
                  {REMEDY[saveError.error] ?? saveError.detail
                    ?? 'The entry was refused and nothing was recorded.'}
                </p>
              </div>
            ) : null}

            <button
              type="submit" className="button button--sm"
              data-testid="wardrobe-save" disabled={saving}
            >
              {saving ? 'Recording…' : 'Record invoice'}
            </button>
          </form>
        </>
      ) : null}
    </section>
  );
}
