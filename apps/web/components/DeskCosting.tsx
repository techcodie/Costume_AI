'use client';

/**
 * THE DESK'S COST BREAKUP (Update 3, Prompt 4b; preview25 `costHTML`, design
 * line 16292): the workshop's own costing of one open job, style by style
 * across the ten heads — visible only to the workshop. A designer is told one
 * sentence: how many styles and the total. The breakup is never sent.
 *
 * Before a sheet is saved its rows are the request's own: a row per garment of
 * its costumes where they are described, else per budget line, else "Style 1"
 * to rename. Every cost cell starts empty — nothing here is a figure the
 * workshop did not type. Totals, the margin and "over budget" come back from
 * the server with each save (the sheet saves whole, one save at a time —
 * lib/use-edit-autosave.ts).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { COST_HEADS, deskJson, type CostHead, type CostLine, type Costing } from '../lib/desk';
import { money } from '../lib/money';
import type { RequestCard } from '../lib/tailor-requests';
import { useEditAutosave } from '../lib/use-edit-autosave';
import { CostBreakupChart } from './CostBreakupChart';

type Phase = 'loading' | 'ready' | 'failed';
interface Row { rid: string; label: string; sub: string | null; changeKey: string | null; budgetMinor: number | null; heads: Record<CostHead, string>; days: string }

let counter = 0;
const rid = (): string => { counter += 1; return `c${counter}`; };
const rupees = (minor: number | null): string => (minor === null ? '' : String(minor / 100));
const rowOf = (l: CostLine): Row => ({
  rid: rid(), label: l.label, sub: l.sub, changeKey: l.changeKey, budgetMinor: l.budgetMinor, days: l.days === null ? '' : String(l.days),
  heads: Object.fromEntries(COST_HEADS.map(([h]) => [h, rupees(l.heads[h])])) as Record<CostHead, string>,
});
/** Rupees as typed to minor units; null when blank; NaN when not a number 0 or more. */
const toMinor = (v: string): number | null => {
  const t = v.trim().replace(/,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : Number.NaN;
};
const rowTotal = (r: Row): number => COST_HEADS.reduce((n, [h]) => n + (Number.isNaN(toMinor(r.heads[h])) ? 0 : toMinor(r.heads[h]) ?? 0), 0);
/** The sheet's one currency: a save writes every line in one (the PUT takes one), else the budget's, else rupees. */
const sheetCurrency = (c: Costing): string => {
  const all = [...new Set(c.lines.map((l) => l.currency))];
  return all.length === 1 && all[0] !== undefined ? all[0] : c.kpis.designerBudget?.currency ?? 'INR';
};

function Sheet({ requestId }: { requestId: string }): React.ReactElement {
  const [costing, setCosting] = useState<Costing | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const latest = useRef<Row[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [shared, setShared] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void deskJson<Costing>(`/cost-sheets/${requestId}`).then((r) => {
      if (!r.ok) { setError(r.error); return; }
      setCosting(r.body);
      const initial = r.body.lines.map(rowOf);
      latest.current = initial;
      setRows(initial);
    });
  }, [requestId]);

  const save = useCallback(async (): Promise<void> => {
    // A style is saved under the name the workshop gave it; a blank one is refused here, never filled in.
    if (latest.current.some((r) => r.label.trim() === '')) {
      setSaveError('Name each style before it is saved.');
      throw new Error('refused');
    }
    const lines = latest.current.map((r) => ({
      label: r.label.trim(), sub: r.sub, changeKey: r.changeKey, budgetMinor: r.budgetMinor,
      days: r.days.trim() === '' ? null : Number(r.days),
      heads: Object.fromEntries(COST_HEADS.map(([h]) => [h, toMinor(r.heads[h])])),
    }));
    if (lines.some((l) => Object.values(l.heads).some((v) => typeof v === 'number' && Number.isNaN(v)))) {
      setSaveError('Each figure is an amount in rupees, 0 or more.');
      throw new Error('refused');
    }
    const r = await deskJson<Costing>(`/cost-sheets/${requestId}`, {
      method: 'PUT', body: JSON.stringify({ currency: costing === null ? 'INR' : sheetCurrency(costing), lines }),
    });
    if (!r.ok) { setSaveError(r.error); throw new Error('refused'); }
    setSaveError(null);
    setCosting(r.body);
  }, [requestId, costing]);
  const { label, edited, flush, saveNow } = useEditAutosave(save);

  const change = (id: string, patch: Partial<Row>): void => {
    const next = latest.current.map((r) => (r.rid === id ? { ...r, ...patch } : r));
    latest.current = next;
    setRows(next);
    edited();
  };
  const setHead = (id: string, head: CostHead, v: string): void => {
    const row = latest.current.find((r) => r.rid === id);
    if (row !== undefined) change(id, { heads: { ...row.heads, [head]: v } });
  };
  // A new style starts unnamed: the save waits for its name rather than inventing one from where the row sits.
  const addRow = (): void => {
    const next = [...latest.current, { rid: rid(), label: '', sub: null, changeKey: null, budgetMinor: null, days: '',
      heads: Object.fromEntries(COST_HEADS.map(([h]) => [h, ''])) as Record<CostHead, string> }];
    latest.current = next;
    setRows(next);
  };
  // A sheet keeps at least one style (the API takes 1 to 200), so the last one cannot be removed.
  const removeRow = (id: string): void => {
    if (latest.current.length <= 1) return;
    const next = latest.current.filter((r) => r.rid !== id);
    latest.current = next;
    setRows(next);
    edited();
  };
  const share = async (): Promise<void> => {
    setError(null);
    try { await saveNow(); } catch { return; }
    const r = await deskJson<{ body: string }>(`/cost-sheets/${requestId}/share`, { method: 'POST' });
    if (!r.ok) { setError(r.error); return; }
    setShared(r.body.body);
  };

  if (costing === null) {
    return error === null
      ? <p className="tsend__hint" data-testid="desk-costing-loading">Reading the job…</p>
      : <p className="tsend__error" role="alert" data-testid="desk-costing-failed">{error}</p>;
  }
  const cur = sheetCurrency(costing);
  const k = costing.kpis;
  return (
    <div data-testid="desk-costing-sheet" data-request={requestId}>
      <dl className="trq__kpis" data-testid="desk-costing-kpis">
        <div className="trq__kpi is-new"><dt>Designer budget</dt><dd data-testid="desk-costing-budget">{k.designerBudget === null ? '—' : money(k.designerBudget.minor, k.designerBudget.currency)}</dd></div>
        <div className="trq__kpi is-in_progress"><dt>Your cost</dt><dd data-testid="desk-costing-cost">{money(k.yourCostMinor, cur)}</dd></div>
        <div className="trq__kpi is-quoted"><dt>Margin</dt><dd data-testid="desk-costing-margin">{k.marginMinor === null ? '—' : money(k.marginMinor, cur)}</dd></div>
        <div className="trq__kpi is-done"><dt>Styles</dt><dd>{k.styles}</dd></div>
      </dl>
      <CostBreakupChart costing={costing} currency={cur} />
      <section className="tsend">
        <div className="tsend__head">
          <h4 className="tsend__title">Cost breakup by style <span className="tsend__hint">· visible only to you</span></h4>
          <span className="tsend__hint" aria-live="polite" data-testid="desk-costing-save-state">{label}</span>
        </div>
        <div className="tsend__scroll">
          <table className="tsend__table desk__cost-table">
            <thead>
              <tr>
                <th>Style</th>{COST_HEADS.map(([h, name]) => <th key={h}>{name}</th>)}<th>Days</th><th>Total</th><th>Budget</th>
                <th><span className="visually-hidden">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const total = rowTotal(r);
                const over = r.budgetMinor !== null && total > r.budgetMinor;
                const called = r.label.trim() === '' ? 'unnamed style' : r.label;
                return (
                  <tr key={r.rid} data-testid="desk-cost-line" data-line={r.rid}>
                    <td>
                      <input className="phx__input" value={r.label} maxLength={200} aria-label="Style name" placeholder="Name this style"
                        data-testid="desk-cost-label" onChange={(e) => change(r.rid, { label: e.target.value })} onBlur={flush} />
                      {r.sub === null ? null : <small className="tsend__hint">{r.sub}</small>}
                    </td>
                    {COST_HEADS.map(([h, name]) => (
                      <td key={h}>
                        <input className="phx__input tbud__num" value={r.heads[h]} inputMode="decimal" placeholder="₹" aria-label={`${name}, ${called}`}
                          data-testid={`desk-cost-${h}`} onChange={(e) => setHead(r.rid, h, e.target.value)} onBlur={flush} />
                      </td>
                    ))}
                    <td><input className="phx__input tbud__num" value={r.days} inputMode="numeric" aria-label={`Days, ${called}`} data-testid="desk-cost-days"
                      onChange={(e) => change(r.rid, { days: e.target.value })} onBlur={flush} /></td>
                    <td className="tsend__mono"><b data-testid="desk-cost-total">{money(total, cur)}</b></td>
                    <td className={`tsend__mono${over ? ' desk__over' : ''}`} data-testid="desk-cost-line-budget" data-over={over ? 'true' : 'false'}>
                      {r.budgetMinor === null ? '—' : money(r.budgetMinor, cur)}
                    </td>
                    <td>
                      <button type="button" className="tsend__rm" disabled={rows.length <= 1} data-testid="desk-cost-remove" onClick={() => removeRow(r.rid)}>
                        <span aria-hidden="true">×</span>
                        <span className="visually-hidden">Remove {called}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {saveError === null ? null : <p className="tsend__error" role="alert" data-testid="desk-costing-save-error">{saveError}</p>}
        {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-costing-error">{error}</p>}
        <div className="tsend__foot">
          <button type="button" className="button button--ghost" data-testid="desk-cost-add" onClick={addRow}>+ Add style</button>
          <button type="button" className="button" data-testid="desk-cost-share" onClick={() => { void share(); }}>Share summary with designer</button>
        </div>
        {shared === null ? null : <p className="tsend__done" role="status" data-testid="desk-cost-shared">Shared: &ldquo;{shared}&rdquo; The breakup stays on your desk.</p>}
      </section>
    </div>
  );
}

export function DeskCosting(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [jobs, setJobs] = useState<RequestCard[]>([]);
  const [selected, setSelected] = useState<string>('');

  useEffect(() => {
    void deskJson<{ requests: RequestCard[] }>('/inbox').then((r) => {
      if (!r.ok) { setPhase('failed'); return; }
      // Open jobs with something to cost: a budget, budget lines or costumes.
      const open = r.body.requests.filter((c) => c.status !== 'done'
        && (c.budget !== null || (c.itemCounts['budget_line'] ?? 0) > 0 || (c.itemCounts['costume'] ?? 0) > 0));
      setJobs(open);
      // Only the select's starting choice is the inbox's newest job; the sheet below is always the chosen job, by its id.
      setSelected((s) => (s !== '' && open.some((c) => c.id === s) ? s : open[0]?.id ?? ''));
      setPhase('ready');
    });
  }, []);

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-costing-failed"><p className="tsend__error" role="alert">Your jobs could not be read. This is a failed request, not an empty list.</p></section>;
  }
  if (phase === 'ready' && jobs.length === 0) {
    return <p className="tsend__empty" data-testid="desk-costing-empty">No open jobs to cost — a job with a budget, budget lines or costumes appears here.</p>;
  }
  return (
    <div data-testid="desk-costing" data-phase={phase}>
      <div className="desk__gen-row">
        <label className="tsend__label" htmlFor="desk-costing-job">Job</label>
        <select id="desk-costing-job" className="phx__input" value={selected} data-testid="desk-costing-job" onChange={(e) => setSelected(e.target.value)}>
          {jobs.map((c) => <option key={c.id} value={c.id}>{c.project.title} — {c.subject}</option>)}
        </select>
      </div>
      {selected === '' ? null : <Sheet key={selected} requestId={selected} />}
    </div>
  );
}
