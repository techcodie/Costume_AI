'use client';

/**
 * THE TAILOR LIBRARY (design 9740–9756, `renderTailorLib` 12059–12087).
 *
 * Tiles three to a row: the cover image or a Monogram, a play mark when a
 * workshop video is linked, the name and city over the image; then your team's
 * rating, the tagline, "Active N · Delivered N · ~N days" — each only when it
 * exists — and up to three of the team's tags. Where the design printed
 * "✓ Verified", this prints the standing a person set, with who set it.
 *
 * Today's directory table is one toggle away, unchanged, with its standing and
 * retirement controls; the choice is remembered in this browser.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CATEGORIES, KIND_LABEL, downloadCsv, teamRating, type TailorVendor } from '../lib/tailors';
import { COMPARE_MAX, CompareBar, CompareDialog } from './CompareWorkshops';
import { LineArt } from './LineArt';
import { Monogram } from './Monogram';
import { NavIcon } from './NavIcon';
import { OnboardTailor } from './OnboardTailor';
import { VendorDirectory } from './VendorDirectory';
import { hrefFor } from '../lib/entities';

type Phase = 'loading' | 'ready' | 'failed';
const VIEW_KEY = 'tailor-network:view';

function readView(): 'cards' | 'table' {
  try { return window.localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'cards'; } catch { return 'cards'; }
}

export function TailorLibrary({ assigned }: {
  /** Vendor ids assigned to a costume in this production, for `?assigned=1`. Null when not narrowed. */
  assigned: string[] | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [vendors, setVendors] = useState<TailorVendor[]>([]);
  const [covers, setCovers] = useState<Record<string, string | null>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [view, setView] = useState<'cards' | 'table'>('cards');
  /** Workshops picked to compare, by id, in the order they were picked. */
  const [compare, setCompare] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  useEffect(() => { setView(readView()); }, []);
  const toggleCompare = useCallback((id: string): void => {
    setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= COMPARE_MAX ? c : [...c, id]));
  }, []);
  const closeCompare = useCallback((): void => {
    setComparing(false);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="compare-open"]')?.focus());
  }, []);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const r = await fetch('/api/vendors');
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setFailure(body.error ?? `The library request returned ${r.status}.`);
        setPhase('failed');
        return;
      }
      const body = await r.json() as { vendors: TailorVendor[] };
      const list = (body.vendors ?? []).filter((v) => v.retiredAt === null);
      setVendors(list);
      setPhase('ready');
      // Covers are presigned per read; only the ones that exist are asked for.
      const withCover = list.filter((v) => v.hasCover);
      const pairs = await Promise.all(withCover.map(async (v) => {
        const p = await fetch(`/api/tailors/${v.id}/profile`).then((x) => (x.ok ? x.json() : null)).catch(() => null) as
          { coverUrl?: string | null } | null;
        return [v.id, p?.coverUrl ?? null] as const;
      }));
      setCovers(Object.fromEntries(pairs));
    } catch {
      setFailure('The library could not be reached.');
      setPhase('failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const choose = (next: 'cards' | 'table'): void => {
    setView(next);
    try { window.localStorage.setItem(VIEW_KEY, next); } catch { /* the choice just is not remembered */ }
  };

  const inScope = useMemo(() => (assigned === null ? vendors : vendors.filter((v) => assigned.includes(v.id))), [vendors, assigned]);
  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map((c) => [
    c.key, c.kinds.length === 0 ? inScope.length : inScope.filter((v) => c.kinds.includes(v.kind)).length,
  ])), [inScope]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const kinds = CATEGORIES.find((c) => c.key === category)?.kinds ?? [];
    return inScope.filter((v) => (kinds.length === 0 || kinds.includes(v.kind)) && (q === ''
      || [v.name, v.speciality ?? '', v.tagline ?? '', v.city ?? '', ...v.tags].join(' ').toLowerCase().includes(q)));
  }, [inScope, query, category]);

  const exportCsv = (): void => downloadCsv('tailor-network.csv',
    ['Name', 'Kind', 'City', 'Tagline', 'Active orders', 'Delivered', 'Avg turnaround (days)', 'Team rating', 'Reviews', 'Tags'],
    shown.map((v) => [v.name, KIND_LABEL[v.kind] ?? v.kind, v.city, v.tagline, v.stats.activeOrders,
      v.stats.deliveredOrders, v.stats.avgTurnaroundDays, v.stats.reviewAverage, v.stats.reviewCount, v.tags.join('; ')]));

  return (
    <div className="tlib" data-testid="tailor-library">
      <div className="tlib__toolbar">
        <div className="tlib__heading">
          <h2 className="tlib__title">
            Tailor Network{' '}
            {phase === 'ready' ? <span className="tlib__count" data-testid="tlib-count">{shown.length}</span> : null}
          </h2>
          <p className="tlib__lede">
            Click any tailor to open their full workspace — profile, clientele, patterns, inventory, budgeting &amp; shipping.
          </p>
        </div>
        <label className="tlib__search">
          <NavIcon name="search" />
          <span className="visually-hidden">Search tailors</span>
          <input
            type="search" value={query} data-testid="tlib-search"
            placeholder="Search tailors, specialities, location…"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="tlib__actions">
          <div className="tlib__toggle" role="group" aria-label="View">
            <button type="button" aria-pressed={view === 'cards'} data-testid="tlib-view-cards" onClick={() => choose('cards')}>Cards</button>
            <button type="button" aria-pressed={view === 'table'} data-testid="tlib-view-table" onClick={() => choose('table')}>Table</button>
          </div>
          <button type="button" className="button button--ghost button--sm" data-testid="tlib-export" onClick={exportCsv} disabled={phase !== 'ready'}>
            Export CSV
          </button>
          <OnboardTailor onCreated={() => { void load(); }} />
        </div>
      </div>

      {assigned === null ? null : (
        <p className="tlib__scope" data-testid="tlib-assigned">
          Tailors on this production — the workshops assigned to a costume here.{' '}
          <Link href="/vendors">Show every workshop</Link>
        </p>
      )}

      {view === 'table' ? <VendorDirectory /> : (
        <>
          <div className="tlib__chips" role="group" aria-label="Category">
            {CATEGORIES.map((c) => (
              <button
                key={c.key} type="button" className="tlib__chip" aria-pressed={category === c.key}
                data-testid={`tlib-chip-${c.key}`} onClick={() => setCategory(c.key)}
              >
                {c.label} {phase === 'ready' ? <span className="tlib__chip-count">{counts[c.key]}</span> : null}
              </button>
            ))}
          </div>

          {phase === 'loading' ? <p className="tlib__state" data-testid="tlib-loading">Reading the workshops…</p> : null}
          {phase === 'failed' ? (
            <div className="phx__error" role="alert" data-testid="tlib-failed">
              <b className="phx__error-head">{failure}</b>
              <p className="phx__error-why">This is a failed read, not an empty list. Reload to try again.</p>
            </div>
          ) : null}
          {phase === 'ready' && inScope.length === 0 ? (
            <div className="tlib__empty" data-testid="tlib-empty">
              <LineArt name="workshop" />
              <p>
                {assigned === null
                  ? 'Workshops, suppliers and dyers this production works with go here.'
                  : 'No workshop is assigned to a costume in this production yet.'}
              </p>
              {assigned === null ? <OnboardTailor onCreated={() => { void load(); }} label="Onboard your first tailor" /> : null}
            </div>
          ) : null}
          {phase === 'ready' && inScope.length > 0 && shown.length === 0 ? (
            <p className="tlib__state" data-testid="tlib-no-match">Nothing matches. Clear the search or pick another category.</p>
          ) : null}

          <div className="tlib__grid">
            {shown.map((v) => {
              const rating = teamRating(v.stats);
              const meta = [
                v.stats.activeOrders > 0 ? `Active ${v.stats.activeOrders}` : null,
                v.stats.deliveredOrders > 0 ? `Delivered ${v.stats.deliveredOrders}` : null,
                v.stats.avgTurnaroundDays === null ? null : `~${Math.round(v.stats.avgTurnaroundDays)} days`,
              ].filter((x): x is string => x !== null);
              const cover = covers[v.id] ?? null;
              const standing = v.standing === 'preferred'
                ? `Preferred — set by ${v.standingSetBy ?? 'a member'}` : null;
              const picked = compare.includes(v.id);
              const full = !picked && compare.length >= COMPARE_MAX;
              return (
                <div key={v.id} className={`tlib__cell${picked ? ' is-picked' : ''}`}>
                  {/* Beside the tile's link, not inside it: a control inside a link is two controls in one. */}
                  <button type="button" className={`tlib__compare-toggle${picked ? ' is-on' : ''}`} aria-pressed={picked} disabled={full}
                    title={full ? `Compare up to ${COMPARE_MAX} at a time` : undefined} data-testid="compare-toggle" data-vendor={v.id}
                    onClick={() => toggleCompare(v.id)}>
                    {picked ? '✓ Comparing' : '+ Compare'}<span className="visually-hidden"> {v.name}</span>
                  </button>
                  <Link href={hrefFor('vendor', v.id)} className="tlib__tile" data-testid="tlib-tile" data-vendor={v.id}>
                    <div className="tlib__hero">
                      {cover === null ? <Monogram name={v.name} size="fill" /> : (
                        <img src={cover} alt="" className="tlib__cover" />
                      )}
                      {standing === null ? null : (
                        <span className="tlib__standing" title={standing} aria-label={standing}>Preferred</span>
                      )}
                      {v.videoUrl === null ? null : (
                        <span className="tlib__video" title="Workshop video linked" aria-label="Workshop video linked">▶</span>
                      )}
                      <div className="tlib__name">
                        <b>{v.name}</b>
                        {v.city === null ? null : <small>{v.city}</small>}
                      </div>
                    </div>
                    <div className="tlib__body">
                      <p className="tlib__rating" data-testid="tlib-rating">{rating ?? 'No reviews yet'}</p>
                      {v.tagline === null ? null : <p className="tlib__tagline">{v.tagline}</p>}
                      {meta.length === 0 ? null : <p className="tlib__meta" data-testid="tlib-meta">{meta.join(' · ')}</p>}
                    </div>
                    {v.tags.length === 0 ? null : (
                      <div className="tlib__tags">{v.tags.slice(0, 3).map((t) => <span key={t}>{t}</span>)}</div>
                    )}
                  </Link>
                </div>
              );
            })}
          </div>
          <CompareBar
            picked={compare.flatMap((id) => vendors.filter((v) => v.id === id))}
            onRemove={toggleCompare} onClear={() => setCompare([])} onOpen={() => setComparing(true)} />
          {comparing && compare.length >= 2 ? (
            <CompareDialog vendors={compare.flatMap((id) => vendors.filter((v) => v.id === id))} covers={covers} onClose={closeCompare} />
          ) : null}
        </>
      )}
    </div>
  );
}
