'use client';

/**
 * "Good morning, <name>" — by the viewer's own clock, so it is computed in the
 * browser; the server does not know the viewer's time zone. Before hydration it
 * says "Hello", which is never wrong.
 */
import { useEffect, useState } from 'react';

import { TOAST_EVENT } from './Toast';

export function DesignerGreeting({ name }: { name: string }): React.ReactElement {
  const [part, setPart] = useState<string | null>(null);
  useEffect(() => {
    const h = new Date().getHours();
    setPart(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
  }, []);
  return <h2 className="dhome__greet" data-testid="designer-greeting">{part ?? 'Hello'}, <em>{name}</em></h2>;
}

/** The quick-add bar: one line becomes a research note, private to you. */
export function QuickNote(): React.ReactElement {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (title.trim() === '') { setError('Write the note first.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/research-notes', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: title.trim().slice(0, 200) }),
      });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
      setTitle(''); setError(null);
      window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: 'Note saved to Research' }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="dhome__quick" onSubmit={(e) => { void add(e); }} data-testid="designer-quicknote">
      <label className="visually-hidden" htmlFor="quick-note">Add a research note</label>
      <input id="quick-note" className="phx__input" placeholder="Jot a research note — private to you" value={title}
        maxLength={200} data-testid="designer-quicknote-input" onChange={(e) => setTitle(e.target.value)} />
      <button type="submit" className="button button--sm" disabled={busy} data-testid="designer-quicknote-save">Save note</button>
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
    </form>
  );
}
