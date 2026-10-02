/**
 * CREATE A PRODUCTION, AND SWITCH TO ONE.
 *
 * PROPOSAL. `POST /v1/projects` is `apps/api/**`, which is Ritik's area.
 *
 * ── WHAT THIS CLOSES ──
 *
 * `docs/reachability.md` item 4. `/projects` listed productions and said, in
 * terms, that creating and switching "need a session model that does not exist
 * yet". There is one now — the session cookie — so that sentence is gone from
 * the page in the same commit that makes the buttons real. A screen that says
 * a thing is impossible while a button does it is worse than either alone.
 *
 * ── THE SELECTION IS NOT HELD HERE ──
 *
 * `POST /api/projects/switch` sets the cookie and the page reloads. No local
 * "selected" state: the current production is whatever `readSession()` says on
 * the server, and a second copy in this component would be a second answer to
 * "which production am I in" — the shape of bug this codebase spends its time
 * removing.
 *
 * A full reload rather than `router.refresh()`, and deliberately: every one of
 * the twenty-three routes reads the cookie server-side, so a switch changes
 * what the whole application is about. A soft refresh would leave client state
 * from the previous production in components that were not re-rendered.
 *
 * ── PREFIX `psw-` ── checked free before it was chosen.
 */
'use client';

import { useCallback, useState } from 'react';

interface Project {
  id: string;
  title: string;
  productionHouse: string | null;
  productionHouseId: string | null;
  contentType: string | null;
}

interface House {
  id: string;
  name: string;
  retired: boolean;
}

const REMEDY: Record<string, string> = {
  'title cannot be empty': 'Give the production a title before creating it.',
  'a production house is a row, not a name':
    'Pick a house from the list. Typing one would make the same house entered twice '
    + 'two houses, and that name prints on every costume sheet.',
  'that house is retired': 'Un-retire it on the Production Houses page first.',
  'production not found': 'It is gone, or it belongs to another organisation. Reload the page.',
  'the productions could not be read, so nothing was switched':
    'Nothing was switched. Reload and try again.',
};

export function ProductionSwitcher({ projects, currentId, houses }: {
  projects: Project[];
  /** From the session, server-side. Never inferred from the list's order. */
  currentId: string;
  houses: House[];
}): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [houseId, setHouseId] = useState('');
  const [error, setError] = useState<{ error: string; detail?: string } | null>(null);

  const send = useCallback(async (url: string, payload: unknown): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string; detail?: string };
        setError({
          error: body.error ?? `The request was refused (${String(response.status)}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return;
      }
      /* The whole application is about to be about a different production. */
      window.location.reload();
    } catch {
      setError({
        error: 'The request could not be sent.',
        detail: 'Nothing was changed. Check the connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  }, []);

  const switchTo = async (id: string): Promise<void> => {
    if (id === currentId) return;
    await send('/api/projects/switch', { projectId: id });
  };

  const createOne = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (title.trim() === '') {
      setError({ error: 'title cannot be empty' });
      return;
    }
    await send('/api/projects', {
      title: title.trim(),
      ...(houseId === '' ? {} : { productionHouseId: houseId }),
    });
  };

  const live = houses.filter((h) => !h.retired);

  return (
    <div className="psw" data-testid="psw">
      <p className="psw__count" data-testid="psw-count">
        {projects.length === 1
          ? '1 production'
          : `${String(projects.length)} productions · 1 selected`}
      </p>

      <ul className="psw__list" data-testid="psw-list">
        {/* Keyed on the row id, never an index. */}
        {projects.map((project) => (
          <li
            key={project.id}
            className="psw__row"
            data-testid="psw-row"
            data-project-id={project.id}
            data-current={String(project.id === currentId)}
          >
            <span className="psw__title" data-testid="psw-title">{project.title}</span>
            <span className="psw__house">
              {project.productionHouse ?? <span className="summary__unset">no house</span>}
            </span>
            {project.id === currentId ? (
              <span className="psw__current" data-testid="psw-current">CURRENT</span>
            ) : (
              <button
                type="button" className="button button--sm button--ghost"
                data-testid="psw-switch" disabled={busy}
                onClick={() => { void switchTo(project.id); }}
              >
                switch to this
              </button>
            )}
          </li>
        ))}
      </ul>

      <form className="psw__add" onSubmit={(e) => { void createOne(e); }}>
        <div className="psw__field">
          <label className="phx__label" htmlFor="psw-title">New production</label>
          <input
            id="psw-title" className="phx__input" data-testid="psw-new-title"
            value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="Title" maxLength={200}
          />
        </div>
        <div className="psw__field">
          <label className="phx__label" htmlFor="psw-house">Production house</label>
          {live.length === 0 ? (
            <p className="pid__why" data-testid="psw-no-houses">
              None on this organisation&rsquo;s list yet. A production can be created
              without one and linked later on the Production Houses page.
            </p>
          ) : (
            <select
              id="psw-house" className="pid__select" data-testid="psw-house"
              value={houseId} onChange={(e) => setHouseId(e.target.value)}
            >
              <option value="">Not linked</option>
              {live.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          )}
        </div>
        <button
          type="submit" className="button button--sm"
          data-testid="psw-create" disabled={busy}
        >
          {busy ? 'Working…' : 'Create'}
        </button>
      </form>

      {error !== null ? (
        <div className="phx__error" data-testid="psw-error">
          <b className="phx__error-head">{error.error}</b>
          <p className="phx__error-why" data-testid="psw-remedy">
            {REMEDY[error.error] ?? error.detail
              ?? 'The request was refused and nothing was changed.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
