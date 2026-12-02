/**
 * THE PRODUCTION-HOUSE DIRECTORY.
 *
 * PROPOSAL. Table in migration 0074, routes in
 * `apps/api/src/routes/production-houses.ts` — both Ritik's area.
 *
 * ── THE SUGGESTION THAT IS NOT A BUTTON ──
 *
 * Suspected duplicates are shown with the reason the rule suspects them, and
 * there is NO "merge these" control — not a disabled one, not a confirm dialog.
 * The API has no endpoint that would apply it. CLAUDE.md: a wrong merge looks
 * exactly like an intended one, and afterwards nothing in the data tells them
 * apart. `/summary` draws the same line for locations.
 *
 * What a person does instead is rename one of them, which is a change they can
 * see and reverse.
 *
 * ── NO INVENTED COUNTS ──
 *
 * The prototype's sidebar read `Production Houses 7` and all seven were
 * fabricated. Every number here is a count of rows that exist, and the
 * productions-per-house figure comes from the response rather than being
 * counted on the client — `apps/web/README.md` rule 4, nothing on screen is
 * inferred by the frontend.
 *
 * ── UNDER THE CARDS, AS PREVIEW36 HAS NO TABLE ──
 *
 * preview36's directory is its cards (components/Sections.tsx, `HouseCards`).
 * The table that renames, retires and removes a house, and the retired list,
 * fold under them into "Manage the directory", closed until opened — the way
 * Projects folds its own management. The fold's open state is held here, so
 * the reload after each change (which redraws this component) leaves it open.
 * What a person must see stays outside it: a failed read, the empty state,
 * the count, the duplicates prompt and the add field.
 *
 * ── PREFIX ──
 *
 * `phx-`, checked free before it was chosen. `production-house` was not used,
 * but `sheet-production-house` and `print-production-house` already exist on
 * the two print surfaces, so a bare prefix would be ambiguous to a grep and to
 * `getByTestId` on any page that rendered both.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { ConfirmAction } from './ConfirmAction';

interface House {
  id: string;
  name: string;
  retired: boolean;
  retiredAt: string | null;
  projectCount: number;
  createdBy: string;
  createdAt: string;
}

interface Duplicate {
  houses: { id: string; name: string; projectCount: number }[];
  sharedTokens: string[];
  rarity: number;
}

type Phase = 'loading' | 'ready' | 'failed';

/** One remedy per code, the ParseErrorPanel shape. */
const REMEDY: Record<string, string> = {
  'name is required': 'Type the name of the house before adding it.',
  'that house is already on this list':
    'It is already here. If this is a different house with a similar name, give it a '
    + 'fuller name so the two can be told apart.',
  'that house has productions on it':
    'Retire it instead — it keeps the productions it already has.',
  'another house on this list already has that name':
    'Pick a name that is not already on the list.',
  'production house not found': 'It is gone. Reload the page.',
};

export function ProductionHouses(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [houses, setHouses] = useState<House[]>([]);
  const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
  const [legacy, setLegacy] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [manage, setManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<{ error: string; detail?: string } | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const response = await fetch('/api/production-houses');
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        setFailure(body.error ?? `The request returned ${String(response.status)}.`);
        setPhase('failed');
        return;
      }
      const body = await response.json() as {
        houses: House[]; suspectedDuplicates: Duplicate[]; unattributedLegacy: number;
      };
      setHouses(body.houses ?? []);
      setDuplicates(body.suspectedDuplicates ?? []);
      setLegacy(body.unattributedLegacy ?? 0);
      setFailure(null);
      setPhase('ready');
    } catch {
      /* A FAILED READ IS NOT AN EMPTY DIRECTORY. */
      setFailure('The production-house list could not be reached.');
      setPhase('failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const send = useCallback(async (
    url: string, init: RequestInit,
  ): Promise<boolean> => {
    setBusy(true);
    setActionError(null);
    try {
      const response = await fetch(url, init);
      if (!response.ok && response.status !== 204) {
        const body = await response.json().catch(() => ({})) as { error?: string; detail?: string };
        setActionError({
          error: body.error ?? `The change was refused (${String(response.status)}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return false;
      }
      await load();
      return true;
    } catch {
      setActionError({
        error: 'The change could not be sent.',
        detail: 'Nothing was saved. Check the connection and try again.',
      });
      return false;
    } finally {
      setBusy(false);
    }
  }, [load]);

  const add = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (name.trim() === '') {
      setActionError({ error: 'name is required' });
      return;
    }
    const ok = await send('/api/production-houses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (ok) setName('');
  };

  const rename = async (house: House): Promise<void> => {
    const next = window.prompt(`Rename “${house.name}” to:`, house.name);
    if (next === null || next.trim() === '' || next.trim() === house.name) return;
    await send(`/api/production-houses/${house.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: next.trim() }),
    });
  };

  const setRetired = async (house: House, retired: boolean): Promise<void> => {
    await send(`/api/production-houses/${house.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ retired }),
    });
  };

  const remove = async (house: House): Promise<void> => {
    await send(`/api/production-houses/${house.id}`, { method: 'DELETE' });
  };

  if (phase === 'loading') {
    return (
      <section className="phx" data-testid="phx-directory" data-state="loading">
        <p className="phx__note" data-testid="phx-loading">Reading the production-house list…</p>
      </section>
    );
  }

  if (phase === 'failed') {
    return (
      <section className="phx" data-testid="phx-directory" data-state="failed">
        <div className="phx__error" data-testid="phx-failed">
          <b className="phx__error-head">The production-house list could not be read</b>
          <p className="phx__error-why">
            {failure}{' '}
            <b>This is a failed request, not an empty list.</b>
          </p>
          <button
            type="button" className="button button--sm"
            data-testid="phx-retry" onClick={() => { void load(); }}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  const live = houses.filter((h) => !h.retired);
  const retired = houses.filter((h) => h.retired);

  return (
    <section className="phx" data-testid="phx-directory" data-state="ready">
      {/* THE COUNT IS A COUNT OF ROWS, WITH ITS DENOMINATOR. */}
      <p className="phx__count" data-testid="phx-count">
        {houses.length === 0
          ? 'No production houses yet'
          : `${String(live.length)} of ${String(houses.length)} in use`}
      </p>

      {houses.length === 0 ? (
        <div className="phx__empty" data-testid="phx-empty">
          <b className="phx__empty-head">Nobody is on this list yet</b>
          <p className="phx__note">
            A production house is the company a production is made for. Its name is
            printed at the top of every costume sheet and every measurement sheet, so
            it is worth adding before anything goes to a tailor.
          </p>
        </div>
      ) : null}

      {/* LEGACY ROWS ARE COUNTED, NOT HIDDEN — the count comes from the API. */}
      {legacy > 0 ? (
        <p className="phx__note phx__note--warn" data-testid="phx-legacy">
          <b>{legacy} production{legacy === 1 ? '' : 's'}</b>
          {legacy === 1 ? ' carries' : ' carry'} a house typed as free text that could not be
          added to this list, because nothing recorded who entered it. Those productions
          still print the name they have. Adding the house here and setting it on the
          production replaces the free text.
        </p>
      ) : null}

      {/*
        * SUSPECTED DUPLICATES — REPORTED, NEVER APPLIED.
        *
        * There is no merge control here and none in the API. The reason is
        * printed on the page rather than left in a comment, because the person
        * reading it is the one being asked to decide.
        */}
      {duplicates.length > 0 ? (
        <div className="phx__dupes" data-testid="phx-duplicates">
          <b className="phx__dupes-head">These might be the same house</b>
          <p className="phx__note">
            Nothing here has been merged, and nothing will merge them. A wrong merge
            looks exactly like an intended one afterwards, so this is a prompt rather
            than a decision. If two of these are one house, rename one of them.
          </p>
          <ul className="phx__dupe-list">
            {duplicates.map((group) => (
              <li
                key={group.houses.map((h) => h.id).join('+')}
                className="phx__dupe" data-testid="phx-duplicate"
              >
                {group.houses.map((h) => h.name).join('  ·  ')}
                <span className="phx__dupe-why" data-testid="phx-duplicate-why">
                  share {group.sharedTokens.join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Always here, and the quick add is inside it: the teacher's directory above has its own
          "+ Add production house", so a second add line under it read as a duplicate (2 December 2026). */}
      <details className="prj__manage pvr-phx" open={manage} onToggle={(e) => setManage(e.currentTarget.open)} data-testid="phx-manage">
        <summary className="prj__manage-open">Manage the directory <small>rename, retire or remove a house · add one by name</small></summary>
        <div className="pvr-phx__body">
      {live.length > 0 ? (
        /* Wide content scrolls inside its own container, never the page. */
        <div className="phx__table-wrap">
        <table className="phx__table" data-testid="phx-table">
          <thead>
            <tr><th>House</th><th>Productions</th><th className="phx__actions-head">Actions</th></tr>
          </thead>
          <tbody>
            {/* Keyed on the row id, never an index. */}
            {live.map((house) => (
              <tr key={house.id} data-testid="phx-row" data-house-name={house.name}>
                <td data-testid="phx-name">{house.name}</td>
                <td data-testid="phx-projects">{house.projectCount}</td>
                <td className="phx__actions">
                  <button
                    type="button" className="button button--sm button--ghost"
                    data-testid="phx-rename" disabled={busy}
                    onClick={() => { void rename(house); }}
                  >
                    rename
                  </button>
                  {house.projectCount > 0 ? (
                    <button
                      type="button" className="button button--sm button--ghost"
                      data-testid="phx-retire" disabled={busy}
                      onClick={() => { void setRetired(house, true); }}
                    >
                      retire
                    </button>
                  ) : (
                    <ConfirmAction
                      label="remove"
                      confirmLabel={`Remove ${house.name}`}
                      consequence="This removes the house from the list. No production uses it, so nothing else changes."
                      className="button button--sm button--ghost"
                      testid="phx-delete" disabled={busy}
                      onConfirm={() => { void remove(house); }}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      ) : null}

      {retired.length > 0 ? (
        <div className="phx__retired" data-testid="phx-retired">
          <b className="phx__dupes-head">Retired</b>
          <p className="phx__note">
            Not offered for new productions. Each keeps the productions it already has,
            so the sheets already printed stay true.
          </p>
          <ul className="phx__dupe-list">
            {retired.map((house) => (
              <li key={house.id} className="phx__dupe" data-testid="phx-retired-row">
                {house.name}
                <span className="phx__dupe-why">
                  {house.projectCount} production{house.projectCount === 1 ? '' : 's'}
                </span>
                <button
                  type="button" className="button button--sm button--ghost"
                  data-testid="phx-unretire" disabled={busy}
                  onClick={() => { void setRetired(house, false); }}
                >
                  un-retire
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form className="phx__add" onSubmit={(e) => { void add(e); }}>
        <label className="phx__label phx__label--phrase" htmlFor="phx-new">Add a production house</label>
        <input
          id="phx-new" className="phx__input" data-testid="phx-new-name"
          value={name} onChange={(e) => setName(e.target.value)}
          placeholder="Company name" maxLength={200}
        />
        <button
          type="submit" className="button button--sm"
          data-testid="phx-add" disabled={busy}
        >
          {busy ? 'Saving…' : 'Add'}
        </button>
      </form>
        </div>
      </details>

      {actionError !== null ? (
        <div className="phx__error" data-testid="phx-error">
          <b className="phx__error-head">{actionError.error}</b>
          <p className="phx__error-why" data-testid="phx-remedy">
            {REMEDY[actionError.error] ?? actionError.detail
              ?? 'The change was refused and nothing was saved.'}
          </p>
        </div>
      ) : null}
    </section>
  );
}
