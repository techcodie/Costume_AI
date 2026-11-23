'use client';

/**
 * PLATFORM SETTINGS (Update 5, Prompt 11; Appendix F items 4 and 12), for the
 * platform's administrators: the company's legal name, GSTIN, registered
 * state and address, which every GST invoice prints, and the terms of
 * service, privacy policy, refund policy and cookie notice, which /legal
 * shows to anyone. Checkout stays off until the company's details and the
 * first three policies are set. Prompt 12 adds the care settings here.
 */
import { useEffect, useState } from 'react';

import { AdminReason } from './admin/AdminReason';

interface Setting { key: string; label: string; value: string | null; updatedAt: string | null }
interface Answer { states: { code: string; name: string }[]; settings: Setting[] }

export function AdminSettings(): React.ReactElement {
  const [data, setData] = useState<Answer | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  /* Prompt 16: every change carries a reason, kept in the audit log. */
  const [reason, setReason] = useState('');

  const load = async (): Promise<void> => {
    const r = await fetch('/api/admin/settings').catch(() => null);
    const body = await r?.json().catch(() => null) as (Answer & { error?: string }) | null;
    if (r === null || r === undefined || !r.ok || body === null) { setRefused(body?.error ?? 'The settings could not be read. Refresh to try again.'); return; }
    setData(body);
    setDrafts(Object.fromEntries(body.settings.map((s) => [s.key, s.value ?? ''])));
  };
  useEffect(() => { void load(); }, []);

  const save = async (s: Setting): Promise<void> => {
    setSaved(null);
    const text = (drafts[s.key] ?? '').trim();
    const r = await fetch(`/api/admin/settings/${encodeURIComponent(s.key)}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: text === '' ? null : text, reason }),
    }).catch(() => null);
    const body = await r?.json().catch(() => null) as { error?: string } | null;
    if (r === null || r === undefined || !r.ok) { setProblem(`${s.label}: ${body?.error ?? 'not saved'}`); return; }
    setProblem(null);
    setSaved(`${s.label} ${text === '' ? 'cleared' : 'saved'}.`);
    await load();
  };

  if (refused !== null) return <p className="prj__note" role="alert" data-testid="admin-settings-refused">{refused}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading settings…</p>;
  const company = data.settings.filter((s) => s.key.startsWith('company.'));
  const legal = data.settings.filter((s) => s.key.startsWith('legal.'));
  const row = (s: Setting): React.ReactElement => (
    <div key={s.key} className="plan__setting" data-testid="admin-setting" data-key={s.key}>
      <label htmlFor={`setting-${s.key}`}>{s.label}</label>
      {s.key === 'company.state' ? (
        <select id={`setting-${s.key}`} className="phx__input" value={drafts[s.key] ?? ''} onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))} data-testid="admin-setting-input">
          <option value="">Not set</option>
          {data.states.map((st) => <option key={st.code} value={st.code}>{st.name} ({st.code})</option>)}
        </select>
      ) : s.key.startsWith('legal.') || s.key === 'company.address' ? (
        <textarea id={`setting-${s.key}`} className="phx__input" rows={s.key === 'company.address' ? 3 : 8} value={drafts[s.key] ?? ''} onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))} data-testid="admin-setting-input" />
      ) : (
        <input id={`setting-${s.key}`} className="phx__input" value={drafts[s.key] ?? ''} onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))} data-testid="admin-setting-input" />
      )}
      <small className="know__hint">{s.value === null ? 'Not set' : `Set${s.updatedAt === null ? '' : ` · ${new Date(s.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}`}</small>
      <button type="button" className="button button--primary button--sm" onClick={() => { void save(s); }} data-testid="admin-setting-save">Save</button>
    </div>
  );
  return (
    <div className="plan" data-testid="admin-settings">
      <AdminReason value={reason} onChange={setReason} id="admin-settings-reason" />
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="admin-settings-problem">{problem}</p>}
      {saved === null ? null : <p className="know__hint" role="status" data-testid="admin-settings-saved">{saved}</p>}
      <section className="plan__use" aria-labelledby="settings-company">
        <h3 className="iws__title" id="settings-company">The company, for GST invoices</h3>
        <p className="know__hint">Every invoice prints these. No invoice is issued, and checkout stays off, until all four are set.</p>
        {company.map(row)}
      </section>
      <section className="plan__use" aria-labelledby="settings-legal">
        <h3 className="iws__title" id="settings-legal">Policies</h3>
        <p className="know__hint">Shown to anyone at /legal. Razorpay asks for the terms of service, privacy policy and refund policy before it takes a payment, so checkout stays off until those three are set.</p>
        {legal.map(row)}
      </section>
    </div>
  );
}
