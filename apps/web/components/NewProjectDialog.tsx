'use client';

/**
 * + New Project, at the top of the sidebar (design 5232).
 *
 * The same create the Projects page already has (`POST /v1/projects` through
 * `/api/projects`), in a dialog, followed by the switch the production picker
 * does — so the designer lands inside the production they just made rather than
 * being left in the old one with a new row somewhere else.
 *
 * A native `<dialog>`: focus moves in, Escape closes it, and the page behind is
 * inert, without a library.
 */
import { useEffect, useRef, useState } from 'react';

import { NavIcon } from './NavIcon';

interface House { id: string; name: string; retired?: boolean; retiredAt?: string | null }

export function NewProjectDialog(): React.ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [hydrated, setHydrated] = useState(false);
  /* The form is mounted only while the dialog is open, so a closed dialog adds
     no hidden buttons to every page's DOM for other locators to trip on. */
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [houseId, setHouseId] = useState('');
  const [houses, setHouses] = useState<House[] | null>(null);
  const [housesFailed, setHousesFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setHydrated(true); }, []);

  const open = (): void => {
    setError(null);
    setIsOpen(true);
    dialogRef.current?.showModal();
    if (houses !== null) return;
    void fetch('/api/production-houses')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: { houses?: House[] }) => {
        setHouses((body.houses ?? []).filter((h) => h.retired !== true && (h.retiredAt ?? null) === null));
      })
      .catch(() => { setHousesFailed(true); setHouses([]); });
  };

  const close = (): void => { dialogRef.current?.close(); };

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed === '') { setError('Give the production a title.'); return; }
    setBusy(true);
    setError(null);
    try {
      const created = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: trimmed, ...(houseId === '' ? {} : { productionHouseId: houseId }) }),
      });
      const body = await created.json().catch(() => ({})) as {
        project?: { id: string }; error?: string; detail?: string;
      };
      if (!created.ok || body.project === undefined) {
        setError(body.detail ?? body.error ?? `The production was not created (${String(created.status)}).`);
        return;
      }
      const switched = await fetch('/api/projects/switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectId: body.project.id }),
      });
      if (!switched.ok) {
        setError('The production was created, but switching to it failed. Pick it from the Projects page.');
        return;
      }
      window.location.assign('/dashboard');
    } catch {
      setError('The request could not be sent. Nothing was created — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="sidebar__new-project"
        data-testid="sidebar-new-project"
        data-tip="New Project"
        disabled={!hydrated}
        onClick={open}
      >
        <NavIcon name="plus" />
        <span className="sidebar__new-project-label">New Project</span>
      </button>
      <dialog
        ref={dialogRef}
        className="sidebar__dialog"
        aria-labelledby="new-project-title"
        data-testid="new-project-dialog"
        onClose={() => setIsOpen(false)}
      >
        {isOpen ? (
        <form className="sidebar__dialog-form" onSubmit={(e) => { void submit(e); }}>
          <h2 id="new-project-title" className="sidebar__dialog-title">New production</h2>
          <label className="phx__label" htmlFor="new-project-name">Title</label>
          <input
            id="new-project-name"
            className="phx__input"
            data-testid="new-project-name"
            value={title}
            maxLength={200}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
          />
          <label className="phx__label" htmlFor="new-project-house">Production house</label>
          {houses === null ? (
            <p className="sidebar__dialog-note">Reading the houses…</p>
          ) : housesFailed ? (
            <p className="sidebar__dialog-note" role="alert">
              The houses could not be read. Create the production without one and link it later
              on the Production Houses page.
            </p>
          ) : houses.length === 0 ? (
            <p className="sidebar__dialog-note">
              None on this organisation&rsquo;s list yet. A production can be created without one.
            </p>
          ) : (
            <select
              id="new-project-house"
              className="pid__select"
              data-testid="new-project-house"
              value={houseId}
              onChange={(e) => setHouseId(e.target.value)}
            >
              <option value="">Not linked</option>
              {houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          )}
          {error === null ? null : (
            <p className="sidebar__dialog-error" role="alert" data-testid="new-project-error">{error}</p>
          )}
          <div className="sidebar__dialog-actions">
            <button type="button" className="button button--ghost button--sm" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="button button--sm" data-testid="new-project-create" disabled={busy}>
              {busy ? 'Creating…' : 'Create and open'}
            </button>
          </div>
        </form>
        ) : null}
      </dialog>
    </>
  );
}
