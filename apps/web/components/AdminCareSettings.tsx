'use client';

/**
 * THE CARE DETAILS, FOR THE PLATFORM'S ADMINISTRATORS (D19, D39) — Update 5,
 * Prompt 12, on /admin/settings. Prompt 11 adds the company's details and the
 * policies to the same page.
 *
 * The two help addresses and the hours always have a value; the phone is
 * empty until set, and an empty phone hides its row everywhere. Each value is
 * saved on its own, and every refusal is the server's sentence. A change is
 * what every page shows on its next load: the care strip's popover, the
 * sidebar's line and Customer care.
 *
 * Rows are keyed by the setting's key, never by position or by what is typed.
 * Anyone who is not a platform administrator reads the server's sentence and
 * nothing more.
 */
import { useEffect, useState } from 'react';

import { AdminReason } from './admin/AdminReason';

import type { CareContacts } from '../lib/care';

type CareKey = 'care.emailSoftware' | 'care.emailDesigner' | 'care.phone' | 'care.hours';

const FIELDS: { key: CareKey; field: keyof CareContacts; label: string; hint: string; type: 'email' | 'tel' | 'text' }[] = [
  { key: 'care.emailSoftware', field: 'emailSoftware', label: 'Software help', hint: 'For questions about using the app.', type: 'email' },
  { key: 'care.emailDesigner', field: 'emailDesigner', label: 'Costume designer help', hint: 'Shown under the brand in the sidebar. Care messages and call requests are sent here.', type: 'email' },
  { key: 'care.phone', field: 'phone', label: 'Phone', hint: 'With a + and the country code. Leave it empty and no phone row is shown.', type: 'tel' },
  { key: 'care.hours', field: 'hours', label: 'Customer care hours', hint: 'Shown beside the phone, and on Customer care.', type: 'text' },
];

interface Loaded { contacts: CareContacts; updatedAt: Record<string, string | null> }

const when = (iso: string | null | undefined): string => (iso === null || iso === undefined ? '' : new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }));

export function AdminCareSettings(): React.ReactElement {
  const [data, setData] = useState<Loaded | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<CareKey, string>>>({});
  const [status, setStatus] = useState<Partial<Record<CareKey, { ok: boolean; text: string }>>>({});
  const [busy, setBusy] = useState<CareKey | null>(null);
  /* Prompt 16: every change carries a reason, kept in the audit log. */
  const [reason, setReason] = useState('');

  const load = async (): Promise<void> => {
    const r = await fetch('/api/admin/care', { cache: 'no-store' }).catch(() => null);
    const body = await r?.json().catch(() => null) as (Loaded & { error?: string }) | null;
    if (r === null || r === undefined || !r.ok || body === null) { setRefused(body?.error ?? 'The care details could not be read. Refresh to try again.'); return; }
    setData(body);
  };
  useEffect(() => { void load(); }, []);

  const save = async (key: CareKey): Promise<void> => {
    const draft = drafts[key];
    if (draft === undefined) return;
    setBusy(key);
    const r = await fetch(`/api/admin/care/${encodeURIComponent(key)}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: draft, reason }),
    }).catch(() => null);
    const body = await r?.json().catch(() => null) as { error?: string } | null;
    setBusy(null);
    if (r === null || r === undefined || !r.ok) {
      setStatus((s) => ({ ...s, [key]: { ok: false, text: body?.error ?? 'It was not saved: the studio could not be reached.' } }));
      return;
    }
    setDrafts((d) => { const next = { ...d }; delete next[key]; return next; });
    setStatus((s) => ({ ...s, [key]: { ok: true, text: 'Saved. Every page shows it from its next load.' } }));
    await load();
  };

  if (refused !== null) return <p className="prj__note" role="alert" data-testid="admin-care-refused">{refused}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading the care details…</p>;
  return (
    <section className="care__panel care-admin" aria-labelledby="admin-care-title" data-testid="admin-care">
      <AdminReason value={reason} onChange={setReason} id="admin-care-reason" />
      <h3 id="admin-care-title" className="iws__title">Customer care</h3>
      <p className="know__hint">What every page shows in the care popover, the sidebar and Customer care.</p>
      {FIELDS.map((f) => {
        const saved = data.contacts[f.field] ?? '';
        const value = drafts[f.key] ?? saved;
        const changed = drafts[f.key] !== undefined && drafts[f.key] !== saved;
        const said = status[f.key];
        const id = `admin-care-${f.field}`;
        return (
          <div key={f.key} className="care-admin__field" data-testid="admin-care-field" data-key={f.key}>
            <label className="gig__field" htmlFor={id}>
              <span>{f.label}</span>
              <input
                id={id}
                className="phx__input"
                type={f.type}
                value={value}
                onChange={(e) => { const v = e.target.value; setDrafts((d) => ({ ...d, [f.key]: v })); }}
                aria-describedby={`${id}-hint`}
                data-testid="admin-care-input"
              />
            </label>
            <p id={`${id}-hint`} className="care-admin__hint">
              {f.hint}{data.updatedAt[f.key] ? ` Last set ${when(data.updatedAt[f.key])}.` : ''}
            </p>
            <div className="care-admin__actions">
              <button type="button" className="button button--primary button--sm" disabled={!changed || busy !== null} onClick={() => { void save(f.key); }} data-testid="admin-care-save">
                {busy === f.key ? 'Saving…' : `Save ${f.label.toLowerCase()}`}
              </button>
              {said === undefined ? null : (
                <span className={said.ok ? 'care-admin__ok' : 'care-admin__error'} role={said.ok ? 'status' : 'alert'} data-testid="admin-care-status">{said.text}</span>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
