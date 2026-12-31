'use client';

/**
 * + Onboard Tailor — the directory's create form, as a dialog, with the
 * workshop fields the profile shows. Only the name is required; everything else
 * can be filled in later on the profile, and nothing is invented to fill a gap.
 */
import { useEffect, useRef, useState } from 'react';

import { KIND_LABEL } from '../lib/tailors';
import { W } from './site/Words';

const KINDS = ['tailor', 'fabric', 'rental', 'embroidery', 'raw_material', 'factory', 'dyer', 'print', 'other'] as const;

export function OnboardTailor({ onCreated, label = '+ Onboard Tailor', startKind = 'tailor' }: {
  onCreated: (id: string) => void;
  label?: string;
  /** The kind the form opens on. */
  startKind?: string;
}): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const [hydrated, setHydrated] = useState(false);
  const [form, setForm] = useState({ name: '', kind: startKind, city: '', tagline: '', speciality: '', phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>): void => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (form.name.trim() === '') { setError('Give the workshop a name. It is the only field that is required.'); return; }
    setBusy(true);
    setError(null);
    const optional = (v: string): string | null => (v.trim() === '' ? null : v.trim());
    try {
      const r = await fetch('/api/vendors', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(), kind: form.kind, city: optional(form.city), tagline: optional(form.tagline),
          speciality: optional(form.speciality), phone: optional(form.phone), email: optional(form.email),
        }),
      });
      const body = await r.json().catch(() => ({})) as { vendor?: { id: string }; error?: string; detail?: string };
      if (!r.ok || body.vendor === undefined) {
        setError(body.detail ?? body.error ?? `The workshop was not added (${r.status}).`);
        return;
      }
      ref.current?.close();
      setForm({ name: '', kind: startKind, city: '', tagline: '', speciality: '', phone: '', email: '' });
      onCreated(body.vendor.id);
    } catch {
      setError('The request could not be sent. Nothing was added — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* Opening the dialog only shows it: in Live editing it opens, so its words can be typed over (Words.tsx). */}
      <button
        data-w-view type="button" className="button button--sm" data-testid="tlib-onboard" disabled={!hydrated}
        onClick={() => { setError(null); setIsOpen(true); ref.current?.showModal(); }}
      >
        {label}
      </button>
      <dialog ref={ref} className="tlib__dialog" aria-labelledby="onboard-title" data-testid="onboard-dialog"
        onClose={() => setIsOpen(false)}>
        {isOpen ? (
        <form className="tlib__form" onSubmit={(e) => { void submit(e); }}>
          <h2 id="onboard-title" className="tlib__dialog-title"><W s="tailor-network.onboard">Onboard a workshop</W></h2>
          <label className="phx__label" htmlFor="ob-name">Name</label>
          <input id="ob-name" className="phx__input" data-testid="ob-name" value={form.name} maxLength={200} onChange={set('name')} autoFocus />
          <div className="tlib__form-row">
            <div>
              <label className="phx__label" htmlFor="ob-kind">Kind</label>
              <select id="ob-kind" className="pid__select" data-testid="ob-kind" value={form.kind} onChange={set('kind')}>
                {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </div>
            <div>
              <label className="phx__label" htmlFor="ob-city">City</label>
              <input id="ob-city" className="phx__input" data-testid="ob-city" value={form.city} onChange={set('city')} />
            </div>
          </div>
          <label className="phx__label" htmlFor="ob-tagline">Tagline</label>
          <input id="ob-tagline" className="phx__input" data-testid="ob-tagline" value={form.tagline} maxLength={120} onChange={set('tagline')} />
          <label className="phx__label" htmlFor="ob-speciality">Speciality</label>
          <textarea id="ob-speciality" className="phx__input" rows={2} value={form.speciality} maxLength={1000} onChange={set('speciality')} />
          <div className="tlib__form-row">
            <div>
              <label className="phx__label" htmlFor="ob-phone">Phone</label>
              <input id="ob-phone" className="phx__input" value={form.phone} onChange={set('phone')} />
            </div>
            <div>
              <label className="phx__label" htmlFor="ob-email">Email</label>
              <input id="ob-email" className="phx__input" type="email" value={form.email} onChange={set('email')} />
            </div>
          </div>
          {error === null ? null : <p className="tlib__error" role="alert" data-testid="ob-error">{error}</p>}
          <div className="tlib__dialog-actions">
            <button data-w-view type="button" className="button button--ghost button--sm" onClick={() => ref.current?.close()}><W s="tailor-network.onboard">Cancel</W></button>
            <button type="submit" className="button button--sm" data-testid="ob-create" disabled={busy}>
              {busy ? 'Adding…' : <W s="tailor-network.onboard">Add workshop</W>}
            </button>
          </div>
        </form>
        ) : null}
      </dialog>
    </>
  );
}
