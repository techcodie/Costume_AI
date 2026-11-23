'use client';

/**
 * AI BUDGETS (Update 5, Prompt 10a), for the platform's administrators: every
 * organisation's monthly cap on research answers, the helper and automatic
 * transcription, and what it has spent this month — read from the spend
 * ledger, never estimated. A cap applies from this month on; an organisation
 * nobody has set one for has the default, and says so.
 *
 * Anyone else reads the server's sentence and nothing more.
 */
import { useEffect, useState } from 'react';

import { AdminReason } from './admin/AdminReason';

interface Row { orgId: string; name: string; capUsd: number; capIsDefault: boolean; spentUsd: number; unpriced: number }
interface Overview { defaultCapUsd: number; orgs: Row[] }

const usd = (n: number): string => `US$${n.toFixed(2)}`;

export function AiBudgets(): React.ReactElement {
  const [data, setData] = useState<Overview | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  /* Prompt 16: every change carries a reason, kept in the audit log. */
  const [reason, setReason] = useState('');

  const load = async (): Promise<void> => {
    const r = await fetch('/api/admin/ai-budgets').catch(() => null);
    const body = await r?.json().catch(() => null) as (Overview & { error?: string }) | null;
    if (r === null || r === undefined || !r.ok || body === null) { setRefused(body?.error ?? 'AI budgets could not be read. Refresh to try again.'); return; }
    setData(body);
  };
  useEffect(() => { void load(); }, []);

  const save = async (row: Row): Promise<void> => {
    const text = (drafts[row.orgId] ?? '').trim();
    const cap = Number(text);
    if (text === '' || !Number.isFinite(cap)) { setProblem('Write the cap in US dollars, for example 25 or 12.50.'); return; }
    const r = await fetch(`/api/admin/ai-budgets/${encodeURIComponent(row.orgId)}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ capUsd: cap, reason }),
    });
    const body = await r.json().catch(() => null) as { error?: string } | null;
    if (!r.ok) { setProblem(body?.error ?? 'The cap was not saved.'); return; }
    setProblem(null);
    setDrafts((d) => { const next = { ...d }; delete next[row.orgId]; return next; });
    await load();
  };

  if (refused !== null) return <p className="prj__note" role="alert" data-testid="ai-budgets-refused">{refused}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading AI budgets…</p>;
  return (
    <div className="pub" data-testid="ai-budgets">
      <AdminReason value={reason} onChange={setReason} id="ai-budgets-reason" />
      <p className="know__hint">
        Each organisation&rsquo;s monthly cap on research answers, the Costume AI helper and automatic transcription, and what it has
        spent this month (UTC). With no cap set, the default is {usd(data.defaultCapUsd)}. A new cap applies from this month on.
      </p>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="ai-budgets-problem">{problem}</p>}
      <table className="tlib__table">
        <thead><tr><th scope="col">Organisation</th><th scope="col">Spent this month</th><th scope="col">Cap</th><th scope="col">New cap (US$)</th></tr></thead>
        <tbody>
          {data.orgs.map((o) => (
            <tr key={o.orgId} data-testid="ai-budget-row" data-org={o.orgId}>
              <th scope="row">{o.name}</th>
              <td data-testid="ai-budget-spent">{usd(o.spentUsd)}{o.unpriced > 0 ? ` and ${o.unpriced} charge${o.unpriced === 1 ? '' : 's'} of unknown cost` : ''}</td>
              <td data-testid="ai-budget-cap">{usd(o.capUsd)}{o.capIsDefault ? ' (the default)' : ''}</td>
              <td>
                <input className="phx__input" inputMode="decimal" aria-label={`New monthly cap for ${o.name}, in US dollars`} value={drafts[o.orgId] ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [o.orgId]: e.target.value }))} data-testid="ai-budget-input" />
                <button type="button" className="button button--primary button--sm" disabled={(drafts[o.orgId] ?? '').trim() === ''} onClick={() => { void save(o); }} data-testid="ai-budget-save">Set</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
