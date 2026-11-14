/**
 * WHAT THIS PRODUCTION IS, AND WHO IT IS FOR — a section of `/projects`.
 *
 * PROPOSAL. Both fields come from migration 0074.
 *
 * ── WHY THIS IS A SECTION AND NOT A `/content` ROUTE ──
 *
 * A content type is a VOCABULARY of five fixed words, not an entity somebody
 * keeps a list of. When 0074 was written nothing in `apps/api` or `apps/web`
 * read or wrote `projects.format` or `projects.genre` — the only write anywhere
 * was the dev seed, hardcoded. A page listing five constants with no production
 * attached to any of them is `apps/web/README.md` rule 3, a placeholder that
 * looks like data.
 *
 * Here the vocabulary has a consumer: a production picks its type, and the
 * table above renders it back. Nothing is written that nothing reads.
 *
 * ── THE PICKER OFFERS ONLY WHAT IS ENABLED ──
 *
 * The list comes from `/api/content-types`, which returns the `enabled` flag,
 * and the API refuses a disabled key even if one were submitted. A type that is
 * visible and unselectable is the rule the sidebar follows for unbuilt pages.
 *
 * ── PREFIX `pid-` ──
 *
 * Checked free. `phx-` belongs to the Production Houses directory and this is a
 * different surface rendering some of the same nouns, which is exactly where an
 * ambiguous `getByTestId` would bite.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

interface ContentType {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

interface HouseOption {
  id: string;
  name: string;
  retired: boolean;
}

export function ProductionIdentity({ projectId, contentType, productionHouseId, houseSource, director = null }: {
  projectId: string;
  contentType: string | null;
  productionHouseId: string | null;
  /** `linked`, `legacy-text` or `none` — from the API, never guessed here. */
  houseSource: string;
  /** 0093. The director as the team writes it; null when nobody said. */
  director?: string | null;
}): React.ReactElement {
  const router = useRouter();
  const [types, setTypes] = useState<ContentType[]>([]);
  const [houses, setHouses] = useState<HouseOption[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ error: string; detail?: string } | null>(null);
  const [directorDraft, setDirectorDraft] = useState(director ?? '');

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [t, h] = await Promise.all([
          fetch('/api/content-types'),
          fetch('/api/production-houses'),
        ]);
        if (!live) return;
        if (!t.ok || !h.ok) { setFailed(true); setLoaded(true); return; }
        const tb = await t.json() as { contentTypes: ContentType[] };
        const hb = await h.json() as { houses: HouseOption[] };
        setTypes(tb.contentTypes ?? []);
        setHouses(hb.houses ?? []);
        setLoaded(true);
      } catch {
        /* A FAILED READ IS NOT AN EMPTY VOCABULARY. */
        if (live) { setFailed(true); setLoaded(true); }
      }
    })();
    return () => { live = false; };
  }, []);

  const save = useCallback(async (patch: Record<string, unknown>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string; detail?: string };
        setError({
          error: body.error ?? `The change was refused (${String(response.status)}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return;
      }
      /*
       * router.refresh() rather than local state: the table above is a server
       * component and holding a second copy here would make two answers to
       * "what type is this production", which is the shape of bug this
       * codebase spends its time removing.
       */
      router.refresh();
    } catch {
      setError({
        error: 'The change could not be sent.',
        detail: 'Nothing was saved. Check the connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  }, [projectId, router]);

  if (!loaded) {
    return (
      <p className="pid__note" data-testid="pid-loading">Reading what this production can be…</p>
    );
  }

  if (failed) {
    return (
      <div className="phx__error" data-testid="pid-failed">
        <b className="phx__error-head">The options could not be read</b>
        <p className="phx__error-why">
          This is a failed request, <b>not a production with nothing to choose from</b>.
          Reload the page.
        </p>
      </div>
    );
  }

  const selectable = types.filter((t) => t.enabled);
  const live = houses.filter((h) => !h.retired);
  const chosen = selectable.find((t) => t.key === contentType) ?? null;

  return (
    <div className="pid" data-testid="pid-section">
      <div className="pid__field">
        <label className="phx__label phx__label--phrase" htmlFor="pid-type">What this production is</label>
        <select
          id="pid-type" className="pid__select" data-testid="pid-content-type"
          value={contentType ?? ''} disabled={busy}
          onChange={(e) => { void save({ contentType: e.target.value === '' ? null : e.target.value }); }}
        >
          <option value="">Not said</option>
          {selectable.map((t) => (
            <option key={t.key} value={t.key}>{t.label}</option>
          ))}
        </select>
        {/* The description of the CHOSEN type, from the response — not restated here. */}
        {chosen !== null ? (
          <p className="pid__why" data-testid="pid-type-description">{chosen.description}</p>
        ) : (
          <p className="pid__why" data-testid="pid-type-unset">
            Nothing is assumed. A production that has not said what it is reads as
            &ldquo;not said&rdquo;, never as a feature.
          </p>
        )}
      </div>

      <div className="pid__field">
        <label className="phx__label phx__label--phrase" htmlFor="pid-house">Who it is for</label>
        {live.length === 0 ? (
          <p className="pid__why" data-testid="pid-no-houses">
            There are no production houses on this organisation&rsquo;s list yet. Add one on
            the Production Houses page and it will be offered here.
          </p>
        ) : (
          <select
            id="pid-house" className="pid__select" data-testid="pid-house"
            value={productionHouseId ?? ''} disabled={busy}
            onChange={(e) => { void save({ productionHouseId: e.target.value === '' ? null : e.target.value }); }}
          >
            <option value="">Not linked</option>
            {live.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
        )}
        {/*
          * `legacy-text` is a DIFFERENT STATE from `none`, and the source comes
          * from the API rather than being inferred from the name being
          * non-empty. "Typed in, not on the list" and "nobody has said" send a
          * person to different places.
          */}
        {houseSource === 'legacy-text' ? (
          <p className="pid__why pid__why--warn" data-testid="pid-house-legacy">
            This production&rsquo;s house is free text from before there was a list, so it is
            not linked to anything. Choosing one above replaces it.
          </p>
        ) : null}
      </div>

      <form
        className="pid__field"
        onSubmit={(e) => { e.preventDefault(); void save({ director: directorDraft }); }}
      >
        <label className="phx__label" htmlFor="pid-director">Director</label>
        <div className="pid__row">
          <input
            id="pid-director" className="phx__input" data-testid="pid-director"
            value={directorDraft} maxLength={120} disabled={busy}
            onChange={(e) => setDirectorDraft(e.target.value)}
          />
          <button
            type="submit" className="button button--sm" data-testid="pid-director-save"
            disabled={busy || directorDraft.trim() === (director ?? '')}
          >
            Save
          </button>
        </div>
        <p className="pid__why">
          As the team writes it. Shown in the bar under the page title; left out there when empty.
        </p>
      </form>

      {error !== null ? (
        <div className="phx__error" data-testid="pid-error">
          <b className="phx__error-head">{error.error}</b>
          <p className="phx__error-why" data-testid="pid-remedy">
            {error.detail ?? 'The change was refused and nothing was saved.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
