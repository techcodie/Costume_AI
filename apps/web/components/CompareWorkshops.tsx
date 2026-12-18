'use client';

/**
 * COMPARE WORKSHOPS — two or three from the Tailor Network, side by side.
 *
 * Every row is a figure the library or the workshop's catalogue already holds:
 * your team's rating, orders active and delivered, turnaround and on-time from
 * those orders, the catalogue's size and what its pieces were charged, what the
 * workshop makes and does. A workshop with no figure for a row says so ("No
 * reviews yet", "—"); nothing is filled in.
 *
 * Where a row has a better end, the workshop at it is marked with the word for
 * what it is best at — "Highest", "Fastest", "Most on time", "Most delivered" —
 * and only when at least two of the compared have the figure and they differ,
 * because a mark on the only figure, or on a tie, says nothing.
 *
 * Catalogues are read when the comparison opens, one per workshop, by id; a
 * catalogue that could not be read says so in its column rather than showing
 * an empty one.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { money } from '../lib/money';
import { KIND_LABEL, type Catalogue, type TailorVendor } from '../lib/tailors';
import { Monogram } from './Monogram';
import { W } from './site/Words';
import { hrefFor } from '../lib/entities';

export const COMPARE_MAX = 3;

type Read = { state: 'reading' } | { state: 'read'; catalogue: Catalogue } | { state: 'failed' };

/** The charged range of a catalogue, per currency: "₹6,200 – ₹46,000 · 8 priced" — in whatever unit each piece was priced. */
function chargedRange(c: Catalogue): string {
  const byCurrency = new Map<string, number[]>();
  for (const p of c.products) {
    if (p.priceMinor === null || p.currency === null) continue;
    byCurrency.set(p.currency, [...(byCurrency.get(p.currency) ?? []), p.priceMinor]);
  }
  if (byCurrency.size === 0) return 'No prices recorded';
  return [...byCurrency.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([cur, xs]) => {
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    return `${lo === hi ? money(lo, cur) : `${money(lo, cur)} – ${money(hi, cur)}`} · ${xs.length} priced`;
  }).join('; ');
}

interface Row {
  key: string;
  label: string;
  text: (v: TailorVendor, read: Read | undefined) => string;
  /** The figure a "best" mark compares, and which end is better; absent where no end is. */
  score?: (v: TailorVendor) => number | null;
  better?: 'high' | 'low';
  word?: string;
}

const ROWS: readonly Row[] = [
  { key: 'kind', label: 'Kind', text: (v) => KIND_LABEL[v.kind] ?? v.kind },
  { key: 'city', label: 'City', text: (v) => v.city ?? '—' },
  {
    key: 'rating', label: 'Your team’s rating', word: 'Highest', better: 'high',
    text: (v) => (v.stats.reviewAverage === null || v.stats.reviewCount === 0 ? 'No reviews yet'
      : `${v.stats.reviewAverage.toFixed(1)} of 5 · ${v.stats.reviewCount} review${v.stats.reviewCount === 1 ? '' : 's'}`),
    score: (v) => (v.stats.reviewCount === 0 ? null : v.stats.reviewAverage),
  },
  { key: 'active', label: 'Active orders', text: (v) => String(v.stats.activeOrders) },
  {
    key: 'delivered', label: 'Delivered', word: 'Most delivered', better: 'high',
    text: (v) => String(v.stats.deliveredOrders), score: (v) => v.stats.deliveredOrders,
  },
  {
    key: 'turnaround', label: 'Average turnaround', word: 'Fastest', better: 'low',
    text: (v) => (v.stats.avgTurnaroundDays === null ? '—'
      : `${Math.round(v.stats.avgTurnaroundDays)} days · from ${v.stats.turnaroundFrom} order${v.stats.turnaroundFrom === 1 ? '' : 's'}`),
    score: (v) => v.stats.avgTurnaroundDays,
  },
  {
    key: 'ontime', label: 'On time', word: 'Most on time', better: 'high',
    text: (v) => (v.stats.onTime === null ? '—' : `${v.stats.onTime.n} of ${v.stats.onTime.of}`),
    score: (v) => (v.stats.onTime === null || v.stats.onTime.of === 0 ? null : v.stats.onTime.n / v.stats.onTime.of),
  },
  {
    key: 'pieces', label: 'Catalogue',
    text: (_v, r) => (r === undefined || r.state === 'reading' ? 'Reading…' : r.state === 'failed' ? 'Could not be read'
      : `${r.catalogue.productCount} piece${r.catalogue.productCount === 1 ? '' : 's'}`),
  },
  {
    // Not "per piece": a fabric shop's catalogue is priced by the metre and a rental house's by the week.
    key: 'charged', label: 'Charged',
    text: (_v, r) => (r === undefined || r.state === 'reading' ? 'Reading…' : r.state === 'failed' ? 'Could not be read' : chargedRange(r.catalogue)),
  },
  { key: 'makes', label: 'Makes', text: (v) => (v.tags.length === 0 ? '—' : v.tags.join(', ')) },
  { key: 'services', label: 'Services', text: (v) => (v.services.length === 0 ? '—' : v.services.join(', ')) },
  { key: 'words', label: 'In its own words', text: (v) => v.tagline ?? v.speciality ?? '—' },
];

/** The ids at the better end of a row, or none when fewer than two have the figure or all are equal. */
function bestOf(row: Row, vendors: readonly TailorVendor[]): Set<string> {
  if (row.score === undefined || row.better === undefined) return new Set();
  const scored = vendors.flatMap((v) => { const s = row.score?.(v) ?? null; return s === null ? [] : [{ id: v.id, s }]; });
  if (scored.length < 2) return new Set();
  const values = scored.map((x) => x.s);
  const top = row.better === 'high' ? Math.max(...values) : Math.min(...values);
  if (values.every((x) => x === top)) return new Set();
  return new Set(scored.filter((x) => x.s === top).map((x) => x.id));
}

/** The bar under the library while workshops are picked: who, compare, clear. */
export function CompareBar({ picked, onRemove, onClear, onOpen }: {
  picked: readonly TailorVendor[]; onRemove: (id: string) => void; onClear: () => void; onOpen: () => void;
}): React.ReactElement | null {
  if (picked.length === 0) return null;
  return (
    <div className="tlib__comparebar" role="region" aria-label="Workshops to compare" data-testid="compare-bar">
      <span className="tlib__comparebar-label">Compare {picked.length} of {COMPARE_MAX}</span>
      <ul>
        {picked.map((v) => (
          <li key={v.id} data-vendor={v.id}>
            {v.name}
            <button data-w-view type="button" className="trq__unfilter" onClick={() => onRemove(v.id)}>
              <span aria-hidden="true">×</span><span className="visually-hidden">Stop comparing {v.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <button data-w-view type="button" className="button button--ghost button--sm" data-testid="compare-clear" onClick={onClear}><W s="tailor-network.compare">Clear</W></button>
      <button data-w-view type="button" className="button button--sm" data-testid="compare-open" disabled={picked.length < 2} onClick={onOpen}>
        {picked.length < 2 ? 'Pick one more to compare' : <W s="tailor-network.compare">Compare side by side →</W>}
      </button>
    </div>
  );
}

export function CompareDialog({ vendors, covers, onClose }: {
  vendors: readonly TailorVendor[];
  covers: Record<string, string | null>;
  onClose: () => void;
}): React.ReactElement {
  const [reads, setReads] = useState<Record<string, Read>>({});
  const close = useRef<HTMLButtonElement>(null);
  const ids = vendors.map((v) => v.id).join(',');

  useEffect(() => {
    let live = true;
    for (const id of ids.split(',')) {
      setReads((r) => ({ ...r, [id]: { state: 'reading' } }));
      void fetch(`/api/tailors/${id}/catalogue`).then(async (res) => {
        const next: Read = res.ok ? { state: 'read', catalogue: await res.json() as Catalogue } : { state: 'failed' };
        if (live) setReads((r) => ({ ...r, [id]: next }));
      }).catch(() => { if (live) setReads((r) => ({ ...r, [id]: { state: 'failed' } })); });
    }
    return () => { live = false; };
  }, [ids]);
  useEffect(() => { close.current?.focus(); }, []);
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = was; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  return (
    <div className="tcat__lightbox" data-testid="compare-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="tlib__compare" role="dialog" aria-modal="true" aria-labelledby="compare-title" data-testid="compare-dialog">
        <div className="tlib__compare-head">
          <h3 id="compare-title"><W s="tailor-network.side">Side by side</W></h3>
          <p className="tsend__hint"><W s="tailor-network.side">Your team&rsquo;s own figures from orders and reviews, and each workshop&rsquo;s catalogue as recorded.</W></p>
          <button data-w-view ref={close} type="button" className="tcat__lb-close" data-testid="compare-close" onClick={onClose}>
            <span aria-hidden="true">×</span><span className="visually-hidden">Close</span>
          </button>
        </div>
        <div className="tsend__scroll">
          <table className="tlib__compare-table">
            <colgroup><col className="is-label" />{vendors.map((v) => <col key={v.id} />)}</colgroup>
            <thead>
              <tr>
                <th scope="col"><span className="visually-hidden">Figure</span></th>
                {vendors.map((v) => (
                  <th key={v.id} scope="col" data-vendor={v.id}>
                    <span className="tlib__compare-cover">
                      {(covers[v.id] ?? null) === null ? <Monogram name={v.name} size="fill" /> : <img src={covers[v.id] ?? ''} alt="" />}
                    </span>
                    <b>{v.name}</b>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const best = bestOf(row, vendors);
                return (
                  <tr key={row.key} data-row={row.key}>
                    <th scope="row">{row.label}</th>
                    {vendors.map((v) => (
                      <td key={v.id} data-vendor={v.id} data-name={v.name} data-testid="compare-cell" className={best.has(v.id) ? 'is-best' : undefined}>
                        {row.text(v, reads[v.id])}
                        {best.has(v.id) ? <span className="tlib__best" data-testid="compare-best">{row.word}</span> : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
              <tr data-row="actions">
                <th scope="row"><span className="visually-hidden">Open</span></th>
                {vendors.map((v) => (
                  <td key={v.id} data-vendor={v.id} data-name={v.name}>
                    <span className="tlib__compare-acts">
                      <Link className="button button--ghost button--sm" href={hrefFor('vendor', v.id)}><W s="tailor-network.side">Open profile</W></Link>
                      <Link className="button button--sm" href={`/tailor-requests?vendorId=${v.id}&new=1`}><W s="tailor-network.side">New request</W></Link>
                    </span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
