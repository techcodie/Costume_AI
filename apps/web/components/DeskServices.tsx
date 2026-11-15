'use client';

/**
 * SERVICES & CATEGORIES on the desk (Update 3, Prompt 4b; preview25
 * `profileEditor`, design line 15619): the workshop's product categories and
 * services as toggle chips, and its details — City, Phone, Email, About — saved
 * as they are typed. A production sees all of them on the workshop's profile
 * in its Tailor Network (the hero, the catalogue and Workshop details).
 *
 * The chips are preview25's lists (lib/tailors.ts). A tag the workshop already
 * has that is not on them — one a production added — is shown too, so turning
 * the others on and off never quietly drops it.
 *
 * Each save refreshes the page's server half, so the hero above — name, city
 * and phone, categories and services — says what was just saved.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';

import { deskJson, type DeskMe } from '../lib/desk';
import { WORKSHOP_CATEGORIES, WORKSHOP_SERVICES } from '../lib/tailors';
import { useEditAutosave } from '../lib/use-edit-autosave';

interface Details { city: string; phone: string; email: string; about: string }

export function DeskServices({ me }: { me: DeskMe }): React.ReactElement {
  const router = useRouter();
  const [categories, setCategories] = useState<string[]>(me.categories);
  const [services, setServices] = useState<string[]>(me.services);
  const [tagError, setTagError] = useState<string | null>(null);
  const [tagsSaved, setTagsSaved] = useState(false);
  const w = me.workshop;
  const [details, setDetails] = useState<Details>({ city: w.city ?? '', phone: w.phone ?? '', email: w.email ?? '', about: w.about ?? '' });
  const latest = useRef<Details>(details);
  const [saveError, setSaveError] = useState<string | null>(null);

  const union = (fixed: readonly string[], have: readonly string[]): string[] =>
    [...fixed, ...have.filter((h) => !fixed.some((f) => f.toLowerCase() === h.toLowerCase()))];

  const toggle = async (kind: 'categories' | 'services', tag: string): Promise<void> => {
    setTagError(null); setTagsSaved(false);
    const list = kind === 'categories' ? categories : services;
    const next = list.some((t) => t.toLowerCase() === tag.toLowerCase()) ? list.filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...list, tag];
    const body = kind === 'categories' ? { categories: next, services } : { categories, services: next };
    const r = await deskJson<{ categories: string[]; services: string[] }>('/tags', { method: 'PUT', body: JSON.stringify(body) });
    if (!r.ok) { setTagError(r.error); return; }
    setCategories(r.body.categories);
    setServices(r.body.services);
    setTagsSaved(true);
    router.refresh();
  };

  const save = useCallback(async (): Promise<void> => {
    const d = latest.current;
    const t = (v: string): string | null => (v.trim() === '' ? null : v.trim());
    const r = await deskJson('/me', { method: 'PATCH', body: JSON.stringify({ city: t(d.city), phone: t(d.phone), email: t(d.email), about: t(d.about) }) });
    if (!r.ok) { setSaveError(r.error); throw new Error('refused'); }
    setSaveError(null);
    router.refresh();
  }, [router]);
  const { label, edited, flush } = useEditAutosave(save);
  const change = (patch: Partial<Details>): void => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDetails(next);
    edited();
  };

  const chips = (kind: 'categories' | 'services', fixed: readonly string[], have: readonly string[]) => (
    <div className="tsend__chips" role="group" aria-label={kind === 'categories' ? 'Product categories' : 'Services'}>
      {union(fixed, have).map((tag) => {
        const on = have.some((h) => h.toLowerCase() === tag.toLowerCase());
        return (
          <button key={tag} type="button" className={`tsend__chip${on ? ' is-on' : ''}`} aria-pressed={on}
            data-testid={kind === 'categories' ? 'desk-category' : 'desk-service'} data-tag={tag}
            onClick={() => { void toggle(kind, tag); }}>{tag}</button>
        );
      })}
    </div>
  );

  return (
    <div className="desk__two" data-testid="desk-services">
      <section className="tsend">
        <div>
          <h3 className="tsend__title">Product categories</h3>
          <p className="tsend__lede">Shown as tags on your Tailor Network profile.</p>
        </div>
        {chips('categories', WORKSHOP_CATEGORIES, categories)}
        <h3 className="tsend__title">Services you provide</h3>
        {chips('services', WORKSHOP_SERVICES, services)}
        {tagError === null ? null : <p className="tsend__error" role="alert" data-testid="desk-tags-error">{tagError}</p>}
        {tagsSaved ? <p className="tsend__hint" role="status" data-testid="desk-tags-saved">Saved.</p> : null}
      </section>
      <section className="tsend">
        <h3 className="tsend__title">Workshop details</h3>
        <div className="tsend__grid">
          {([['city', 'City', 80], ['phone', 'Phone', 40], ['email', 'Email', 200]] as const).map(([k, name, max]) => (
            <label key={k} className={`tsend__field${k === 'email' ? ' is-wide' : ''}`}><span className="tsend__label">{name}</span>
              <input className="phx__input" value={details[k]} maxLength={max} data-testid={`desk-detail-${k}`}
                onChange={(e) => change({ [k]: e.target.value })} onBlur={flush} /></label>
          ))}
          <label className="tsend__field is-wide"><span className="tsend__label">About</span>
            <textarea className="phx__input" rows={4} value={details.about} maxLength={1000} data-testid="desk-detail-about"
              onChange={(e) => change({ about: e.target.value })} onBlur={flush} /></label>
        </div>
        <p className="tsend__hint">Changes save as you type and appear on your Tailor Network profile. <span aria-live="polite" data-testid="desk-details-save-state">{label}</span></p>
        {saveError === null ? null : <p className="tsend__error" role="alert" data-testid="desk-details-error">{saveError}</p>}
      </section>
    </div>
  );
}
