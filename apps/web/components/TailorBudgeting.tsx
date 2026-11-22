'use client';

/**
 * BUDGETING — "Quote from <tailor>" (design 10328–10387).
 *
 * A style picker (this tailor's quotes in this production), a status, and the
 * three section tables — labour; embroidery and pattern; misc and shipping —
 * with subtotals and a grand total with hours, every figure from the API. Where
 * a line has hours and a rate, the API computes its amount and refuses a
 * different one; nothing here does the arithmetic.
 *
 * A QUOTE IS THE TAILOR'S FIGURE. It is never added to the production's budget
 * plan or to recorded spend, and the page says so.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { money } from '../lib/money';
import { addedBy } from '../lib/tailors';
import { hrefFor } from '../lib/entities';

interface QuoteLine { id: string; section: string; label: string; hours: number | null; quantityNote: string | null; rateMinor: number | null; amountMinor: number }
export interface Quote {
  id: string; title: string; status: string; currency: string; approvedBudgetMinor: number | null;
  lines: QuoteLine[]; subtotals: Record<string, number>; totalMinor: number; totalHours: number;
  differenceMinor: number | null; updatedAt: string; createdBy: string; vendorName: string;
}

const SECTIONS: readonly { key: string; label: string }[] = [
  { key: 'labor', label: 'Labour' },
  { key: 'embroidery_pattern', label: 'Embroidery & pattern' },
  { key: 'misc_shipping', label: 'Misc & shipping' },
];
const STATUS_LABEL: Record<string, string> = { draft: 'Draft', under_review: 'Under review', approved: 'Approved' };

/** Major units typed by a person → minor units the API stores. Null for blank. */
const toMinor = (v: string): number | null => (v.trim() === '' ? null : Math.round(Number(v) * 100));

export function TailorBudgeting({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string>('');
  const [newTitle, setNewTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (keep?: string) => {
    const r = await fetch(`/api/project-style-quotes?vendorId=${vendorId}`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    const list = ((await r.json()) as { quotes: Quote[] }).quotes;
    setQuotes(list);
    setSelected((cur) => keep ?? (list.some((q) => q.id === cur) ? cur : list[0]?.id ?? ''));
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const quote = (quotes ?? []).find((q) => q.id === selected) ?? null;

  const create = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (newTitle.trim() === '') { setError('Name the style this quote is for.'); return; }
    const r = await fetch('/api/project-style-quotes', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vendorId, title: newTitle.trim(), currency: 'INR' }),
    });
    const body = await r.json().catch(() => ({})) as { quote?: Quote; error?: string };
    if (!r.ok || body.quote === undefined) { setError(body.error ?? 'Not saved.'); return; }
    setNewTitle(''); setError(null);
    await load(body.quote.id);
  };

  const patchQuote = async (payload: Record<string, unknown>): Promise<void> => {
    if (quote === null) return;
    const r = await fetch(`/api/style-quotes/${quote.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.');
    else setError(null);
    await load(quote.id);
  };

  return (
    <section className="tprof__panel" data-testid="quote">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Quote from {vendorName}</h3>
        {quote === null ? null : (
          <Link className="button button--ghost button--sm" href={hrefFor('vendor', vendorId, { view: 'budgeting/print', query: { quote: quote.id } })}
            target="_blank" data-testid="quote-print">Print (A4)</Link>
        )}
      </div>
      <p className="tprof__muted">
        This is the workshop&rsquo;s own figure for making one style. It is never added to this
        production&rsquo;s budget plan or to recorded spend.
      </p>
      <div className="tquote__bar">
        {quotes !== null && quotes.length > 0 ? (
          <label className="tprof__field"><span className="phx__label">Style</span>
            <select className="pid__select" value={selected} data-testid="quote-picker" onChange={(e) => setSelected(e.target.value)}>
              {quotes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
            </select></label>
        ) : null}
        <form className="tprof__inline" onSubmit={(e) => { void create(e); }}>
          <input className="phx__input" placeholder="New quote for a style, e.g. Greatcoat" value={newTitle} maxLength={200}
            aria-label="New quote title" data-testid="quote-new-title" onChange={(e) => setNewTitle(e.target.value)} />
          <button type="submit" className="button button--sm" data-testid="quote-new">+ New quote</button>
        </form>
      </div>
      {error === null ? null : <p className="tprof__error" role="alert" data-testid="quote-error">{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The quotes could not be read. That is a failed request, not an empty list.</p> : null}
      {quotes !== null && quotes.length === 0 ? (
        <p className="tprof__muted" data-testid="quote-empty">No quote from this workshop in this production yet. Start one above.</p>
      ) : null}
      {quote === null ? null : (
        <>
          <div className="tquote__status">
            <label className="tprof__field"><span className="phx__label">Status</span>
              <select className="pid__select" value={quote.status} data-testid="quote-status"
                onChange={(e) => { void patchQuote({ status: e.target.value }); }}>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <ApprovedBudget quote={quote} onSave={(minor) => { void patchQuote({ approvedBudgetMinor: minor }); }} />
            {quote.status === 'draft' ? (
              <button type="button" className="button button--sm" data-testid="quote-lock"
                onClick={() => { void patchQuote({ status: 'under_review' }); }}>Lock &amp; send for review</button>
            ) : null}
          </div>
          {SECTIONS.map((sec) => (
            <QuoteSection key={sec.key} quote={quote} section={sec.key} label={sec.label}
              onChange={() => { void load(quote.id); }} onError={setError} />
          ))}
          <dl className="tquote__totals" data-testid="quote-totals">
            <div><dt>Grand total</dt><dd className="tprof__mono" data-testid="quote-total">{money(quote.totalMinor, quote.currency)}</dd></div>
            <div><dt>Hours</dt><dd className="tprof__mono" data-testid="quote-hours">{quote.totalHours}</dd></div>
            {quote.approvedBudgetMinor === null || quote.differenceMinor === null ? null : (
              <div><dt>{quote.differenceMinor < 0 ? 'Over the approved budget by' : 'Under the approved budget by'}</dt>
                <dd className={`tprof__mono${quote.differenceMinor < 0 ? ' tquote__over' : ''}`} data-testid="quote-difference">
                  {money(Math.abs(quote.differenceMinor), quote.currency)}</dd></div>
            )}
          </dl>
          <span className="tprof__who">Quote recorded by {addedBy(quote.createdBy, quote.updatedAt)}</span>
        </>
      )}
    </section>
  );
}

function ApprovedBudget({ quote, onSave }: { quote: Quote; onSave: (minor: number | null) => void }): React.ReactElement {
  const [value, setValue] = useState(quote.approvedBudgetMinor === null ? '' : String(quote.approvedBudgetMinor / 100));
  useEffect(() => { setValue(quote.approvedBudgetMinor === null ? '' : String(quote.approvedBudgetMinor / 100)); }, [quote.id, quote.approvedBudgetMinor]);
  return (
    <form className="tprof__field" onSubmit={(e) => { e.preventDefault(); onSave(toMinor(value)); }}>
      <span className="phx__label">Approved budget for this style ({quote.currency})</span>
      <span className="tprof__inline">
        <input className="phx__input" inputMode="decimal" value={value} data-testid="quote-approved"
          aria-label="Approved budget for this style" onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="button button--ghost button--sm" data-testid="quote-approved-save">Set</button>
      </span>
    </form>
  );
}

function QuoteSection({ quote, section, label, onChange, onError }: {
  quote: Quote; section: string; label: string; onChange: () => void; onError: (e: string | null) => void;
}): React.ReactElement {
  const lines = quote.lines.filter((l) => l.section === section);
  const [draft, setDraft] = useState({ label: '', hours: '', rate: '', amount: '' });
  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (draft.label.trim() === '') { onError('Each line needs a label.'); return; }
    const hours = draft.hours.trim() === '' ? undefined : Number(draft.hours);
    const rateMinor = toMinor(draft.rate) ?? undefined;
    const amountMinor = toMinor(draft.amount) ?? undefined;
    const r = await fetch(`/api/style-quotes/${quote.id}/lines`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ section, label: draft.label.trim(), hours, rateMinor, amountMinor }),
    });
    if (!r.ok) { onError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    onError(null);
    setDraft({ label: '', hours: '', rate: '', amount: '' });
    onChange();
  };
  const remove = async (lineId: string): Promise<void> => {
    await fetch(`/api/style-quotes/${quote.id}/lines/${lineId}`, { method: 'DELETE' });
    onChange();
  };
  return (
    <div className="tquote__section" data-testid={`quote-section-${section}`}>
      <div className="tquote__section-head">
        <b>{label}</b>
        <span className="tprof__mono" data-testid={`quote-subtotal-${section}`}>{money(quote.subtotals[section] ?? 0, quote.currency)}</span>
      </div>
      <div className="table-wrap">
        <table className="tquote__table">
          <thead><tr><th scope="col">Item</th><th scope="col">Hours</th><th scope="col">Rate</th><th scope="col">Amount</th><th scope="col"><span className="visually-hidden">Remove</span></th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} data-testid="quote-line" data-line={l.id}>
                <td>{l.label}{l.quantityNote === null ? '' : ` · ${l.quantityNote}`}</td>
                <td className="tprof__mono">{l.hours ?? '—'}</td>
                <td className="tprof__mono">{l.rateMinor === null ? '—' : money(l.rateMinor, quote.currency)}</td>
                <td className="tprof__mono">{money(l.amountMinor, quote.currency)}</td>
                <td><button type="button" className="tprof__chip-x" aria-label={`Remove ${l.label}`} onClick={() => { void remove(l.id); }}>×</button></td>
              </tr>
            ))}
            {lines.length === 0 ? <tr><td colSpan={5} className="tprof__muted">No lines yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <form className="tquote__add" onSubmit={(e) => { void add(e); }}>
        <input className="phx__input" placeholder="Item" value={draft.label} maxLength={120} aria-label={`${label} item`}
          data-testid={`quote-add-label-${section}`} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} />
        <input className="phx__input" placeholder="Hours" inputMode="decimal" value={draft.hours} aria-label={`${label} hours`}
          data-testid={`quote-add-hours-${section}`} onChange={(e) => setDraft((d) => ({ ...d, hours: e.target.value }))} />
        <input className="phx__input" placeholder="Rate" inputMode="decimal" value={draft.rate} aria-label={`${label} rate`}
          data-testid={`quote-add-rate-${section}`} onChange={(e) => setDraft((d) => ({ ...d, rate: e.target.value }))} />
        <input className="phx__input" placeholder="or Amount" inputMode="decimal" value={draft.amount} aria-label={`${label} amount`}
          data-testid={`quote-add-amount-${section}`} onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))} />
        <button type="submit" className="button button--ghost button--sm" data-testid={`quote-add-${section}`}>Add</button>
      </form>
    </div>
  );
}
