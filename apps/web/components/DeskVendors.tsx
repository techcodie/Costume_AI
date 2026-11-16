'use client';

/**
 * THE DESK'S VENDORS (Update 3, Prompt 4b; preview25 `vendorsHTML`, design line
 * 16467): the workshop's own contact list — who it buys from and who it sells
 * to. Rows are its own (0116); no production reads them.
 */
import { useCallback, useEffect, useState } from 'react';

import { deskJson, type Contact } from '../lib/desk';

type Phase = 'loading' | 'ready' | 'failed';
const RELATION: Record<Contact['relation'], string> = { buy_from: 'Buy from', sell_to: 'Sell to' };
const BLANK = { name: '', relation: 'buy_from' as Contact['relation'], items: '', phone: '', city: '' };

export function DeskVendors(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [rows, setRows] = useState<Contact[]>([]);
  const [filter, setFilter] = useState<'all' | Contact['relation']>('all');
  const [form, setForm] = useState(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await deskJson<{ items: Contact[] }>('/contacts');
    if (!r.ok) { setPhase('failed'); return; }
    setRows(r.body.items);
    setPhase('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  const add = async (): Promise<void> => {
    setError(null);
    if (form.name.trim() === '') { setError('Enter a vendor name.'); return; }
    const t = (v: string): string | undefined => (v.trim() === '' ? undefined : v.trim());
    const r = await deskJson('/contacts', { method: 'POST', body: JSON.stringify({
      name: form.name.trim(), relation: form.relation, items: t(form.items), phone: t(form.phone), city: t(form.city),
    }) });
    if (!r.ok) { setError(r.error); return; }
    setForm(BLANK);
    void load();
  };
  const remove = async (id: string): Promise<void> => {
    const r = await deskJson(`/contacts/${id}`, { method: 'DELETE' });
    if (!r.ok) { setError(r.error); return; }
    void load();
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-vendors-failed"><p className="tsend__error" role="alert">Your vendors could not be read. This is a failed request, not an empty list.</p></section>;
  }
  const shown = filter === 'all' ? rows : rows.filter((r) => r.relation === filter);
  return (
    <section className="tsend" data-testid="desk-vendors" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Vendors</h3>
          <p className="tsend__lede">Your own contact list — who you buy from and who you sell to.</p>
        </div>
      </div>
      <div className="tsend__chips" role="group" aria-label="Filter by relation">
        {([['all', 'All'], ['buy_from', 'Buy from'], ['sell_to', 'Sell to']] as const).map(([k, label]) => (
          <button key={k} type="button" className={`tsend__chip${filter === k ? ' is-on' : ''}`} aria-pressed={filter === k}
            data-testid="desk-vendors-filter" data-filter={k} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>
      <div className="tsend__scroll">
        <table className="tsend__table">
          <thead><tr><th>Vendor</th><th>Relation</th><th>What</th><th>Phone</th><th>City</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
          <tbody>
            {phase === 'ready' && shown.length === 0 ? (
              <tr data-testid="desk-vendors-empty">
                <td colSpan={6} className="tsend__hint">{rows.length === 0 ? 'No vendors yet — add the first in the row below.' : 'None with this relation.'}</td>
              </tr>
            ) : null}
            {shown.map((v) => (
              <tr key={v.id} data-testid="desk-vendor" data-contact={v.id}>
                <td><b>{v.name}</b></td>
                <td><span className={`tsend__badge${v.relation === 'sell_to' ? ' is-ochre' : ''}`}>{RELATION[v.relation]}</span></td>
                <td>{v.items ?? ''}</td><td>{v.phone ?? ''}</td><td>{v.city ?? ''}</td>
                <td>
                  <button type="button" className="tsend__rm" disabled={!hydrated} data-testid="desk-vendor-remove" onClick={() => { void remove(v.id); }}>
                    <span aria-hidden="true">×</span><span className="visually-hidden">Remove {v.name}</span>
                  </button>
                </td>
              </tr>
            ))}
            <tr className="desk__add-row">
              <td><input className="phx__input" value={form.name} maxLength={120} placeholder="+ Vendor name" aria-label="Vendor name" data-testid="desk-vendor-name"
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></td>
              <td><select className="phx__input" value={form.relation} aria-label="Relation" data-testid="desk-vendor-relation"
                onChange={(e) => setForm((f) => ({ ...f, relation: e.target.value === 'sell_to' ? 'sell_to' : 'buy_from' }))}>
                <option value="buy_from">Buy from</option><option value="sell_to">Sell to</option>
              </select></td>
              <td><input className="phx__input" value={form.items} maxLength={200} placeholder="What — e.g. wool, zari, buttons" aria-label="What" data-testid="desk-vendor-items"
                onChange={(e) => setForm((f) => ({ ...f, items: e.target.value }))} /></td>
              <td><input className="phx__input" value={form.phone} maxLength={40} placeholder="Phone" aria-label="Phone" data-testid="desk-vendor-phone"
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} /></td>
              <td><input className="phx__input" value={form.city} maxLength={80} placeholder="City" aria-label="City" data-testid="desk-vendor-city"
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} /></td>
              <td><button type="button" className="button button--sm" disabled={!hydrated} data-testid="desk-vendor-add" onClick={() => { void add(); }}>Add</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-vendor-error">{error}</p>}
    </section>
  );
}
