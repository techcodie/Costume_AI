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
 *
 * Drawn as preview36's Tailor Network (`sec-vendors-page`: `.char-lib-toolbar`,
 * `.tl-tile`): the kind on the picture where preview36 prints "✓ Verified" (a
 * badge nobody earned is not printed), the team's rating as a figure — no stars:
 * Update 3 took star ratings out everywhere — then "Active · Done · days", the
 * workshop's services and its categories.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CATEGORIES, KIND_LABEL, downloadCsv, type TailorVendor } from '../lib/tailors';
import { COMPARE_MAX, CompareBar, CompareDialog } from './CompareWorkshops';
import { LineArt } from './LineArt';
import { Monogram } from './Monogram';
import { NavIcon } from './NavIcon';
import { OnboardTailor } from './OnboardTailor';
import { W } from './site/Words';
import { VendorDirectory } from './VendorDirectory';
import { hrefFor } from '../lib/entities';

type Phase = 'loading' | 'ready' | 'failed';
const VIEW_KEY = 'tailor-network:view';

function readView(): 'cards' | 'table' {
  try { return window.localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'cards'; } catch { return 'cards'; }
}

export function TailorLibrary({ assigned, start = 'all' }: {
  /** The category chip the page opens on, as Vendor Network's cards link to it. */
  start?: string;
  /** Vendor ids assigned to a costume in this production, for `?assigned=1`. Null when not narrowed. */
  assigned: string[] | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [vendors, setVendors] = useState<TailorVendor[]>([]);
  const [covers, setCovers] = useState<Record<string, string | null>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(start);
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
    <div className="tlib pvr-tlib" data-testid="tailor-library">
      <div className="tlib__toolbar">
        <div className="tlib__heading">
          {/* No heading: the page's head line already says Tailor Network (named once, the client, 20 December). The
              count stays, worded, since it says what the title does not. */}
          {phase === 'ready' ? (
            <p className="tlib__title"><span className="tlib__count" data-testid="tlib-count">{shown.length} tailor{shown.length === 1 ? '' : 's'}</span></p>
          ) : null}
          <p className="tlib__lede">
            <W s="tailor-network.head">Click any tailor to open their full workspace — profile, clientele, patterns, inventory, budgeting &amp; shipping.</W>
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
            <button data-w-view type="button" aria-pressed={view === 'cards'} data-testid="tlib-view-cards" onClick={() => choose('cards')}><W s="tailor-network.view">Cards</W></button>
            <button data-w-view type="button" aria-pressed={view === 'table'} data-testid="tlib-view-table" onClick={() => choose('table')}><W s="tailor-network.view">Table</W></button>
          </div>
          <button type="button" className="button button--ghost button--sm" data-testid="tlib-export" onClick={exportCsv} disabled={phase !== 'ready'}>
            <W s="tailor-network.export">Export CSV</W>
          </button>
          <OnboardTailor onCreated={() => { void load(); }} />
        </div>
      </div>

      {assigned === null ? null : (
        <p className="tlib__scope" data-testid="tlib-assigned">
          <W s="tailor-network.assigned">Tailors on this production — the workshops assigned to a costume here.</W>{' '}
          <Link href="/vendors"><W s="tailor-network.assigned">Show every workshop</W></Link>
        </p>
      )}

      {view === 'table' ? <VendorDirectory /> : (
        <>
          <div className="tlib__chips" role="group" aria-label="Category">
            {CATEGORIES.map((c) => (
              <button data-w-view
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
              const reviews = v.stats.reviewAverage === null || v.stats.reviewCount === 0 ? null : v.stats.reviewCount;
              const days = v.stats.avgTurnaroundDays === null ? null : Math.round(v.stats.avgTurnaroundDays);
              const cover = covers[v.id] ?? null;
              const standing = v.standing === 'preferred'
                ? `Preferred — set by ${v.standingSetBy ?? 'a member'}` : null;
              const picked = compare.includes(v.id);
              const full = !picked && compare.length >= COMPARE_MAX;
              return (
                <div key={v.id} className={`tlib__cell${picked ? ' is-picked' : ''}`}>
                  {/* Beside the tile's link, not inside it: a control inside a link is two controls in one. */}
                  <button data-w-view type="button" className={`tlib__compare-toggle${picked ? ' is-on' : ''}`} aria-pressed={picked} disabled={full}
                    title={full ? `Compare up to ${COMPARE_MAX} at a time` : undefined} data-testid="compare-toggle" data-vendor={v.id}
                    onClick={() => toggleCompare(v.id)}>
                    {picked ? <>✓ <W s="tailor-network.compare">Comparing</W></> : <>+ <W s="tailor-network.compare">Compare</W></>}<span className="visually-hidden"> {v.name}</span>
                  </button>
                  <Link href={hrefFor('vendor', v.id)} className="tlib__tile" data-testid="tlib-tile" data-vendor={v.id}>
                    <div className="tlib__hero">
                      {cover === null ? <Monogram name={v.name} size="fill" /> : (
                        <img src={cover} alt="" className="tlib__cover" />
                      )}
                      <span className="pvr-tile__badges">
                        <span className="pvr-tile__kind">{KIND_LABEL[v.kind] ?? v.kind}</span>
                        {standing === null ? null : (
                          <span className="tlib__standing" title={standing} aria-label={standing}>Preferred</span>
                        )}
                      </span>
                      {v.videoUrl === null ? null : (
                        <span className="tlib__video" title="Workshop video linked" aria-label="Workshop video linked">▶</span>
                      )}
                      <div className="tlib__name">
                        <b title={v.name}>{v.name}</b>
                        {v.city === null ? null : <small><span aria-hidden="true">📍 </span>{v.city}</small>}
                      </div>
                    </div>
                    <div className="tlib__body">
                      <p className="tlib__rating" data-testid="tlib-rating">
                        {reviews === null || v.stats.reviewAverage === null ? 'No reviews yet' : (
                          <><b>{v.stats.reviewAverage.toFixed(1)} of 5</b><span> · {reviews} review{reviews === 1 ? '' : 's'} by your team</span></>
                        )}
                      </p>
                      {v.tagline === null ? null : <p className="tlib__tagline">{v.tagline}</p>}
                      {/* preview36's `.tlt-meta`: Active · Done · days, each a figure read from the workshop's orders. */}
                      <p className="tlib__meta pvr-tile__meta" data-testid="tlib-meta">
                        <span><W s="tailor-network.meta">Active</W> <b>{v.stats.activeOrders}</b></span>
                        <span><W s="tailor-network.meta">Done</W> <b>{v.stats.deliveredOrders}</b></span>
                        {days === null ? null : <span>{days} day{days === 1 ? '' : 's'}</span>}
                      </p>
                      {v.services.length === 0 ? null : (
                        <div className="pvr-tile__services">{v.services.slice(0, 4).map((x) => <span key={x}>{x}</span>)}</div>
                      )}
                    </div>
                    {v.tags.length === 0 ? null : (
                      <div className="tlib__tags">{v.tags.slice(0, 4).map((t) => <span key={t}>{t}</span>)}</div>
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
