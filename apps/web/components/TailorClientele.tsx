'use client';

/**
 * THE CLIENTELE TAB (design 9859–9927), two lists that never mix:
 *
 *   From this production — DERIVED. Characters whose costumes this workshop is
 *   assigned to, or that an order names. Nobody types these; each links to its
 *   character, with the order count and total per currency.
 *
 *   Other clients — what your team noted the workshop also works for. Attributed
 *   to the member who added it; this is not the tailor's own client book (there
 *   is no tailor login).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { money } from '../lib/money';
import { LibraryGrid } from './LibraryGrid';
import { Monogram } from './Monogram';
import { hrefFor } from '../lib/entities';

interface Derived {
  characterId: string; name: string; assignments: number; orders: number;
  totals: { currency: string; totalMinor: number }[];
}

export function TailorClientele({ vendorId }: { vendorId: string }): React.ReactElement {
  const [sub, setSub] = useState<'production' | 'other'>('production');
  const [derived, setDerived] = useState<Derived[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [otherCount, setOtherCount] = useState<number | null>(null);

  useEffect(() => {
    void fetch(`/api/tailors/${vendorId}/clientele`).then(async (r) => {
      if (!r.ok) { setFailed(true); return; }
      setDerived(((await r.json()) as { characters: Derived[] }).characters);
    }).catch(() => setFailed(true));
    void fetch(`/api/tailors/${vendorId}/clients`).then(async (r) => {
      if (r.ok) setOtherCount(((await r.json()) as { count: number }).count);
    }).catch(() => undefined);
  }, [vendorId]);

  return (
    <section className="tprof__panel" data-testid="clientele">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Clientele</h3>
      </div>
      <div className="tprof__subtabs" role="group" aria-label="Which clients">
        <button type="button" aria-pressed={sub === 'production'} data-testid="clientele-sub-production" onClick={() => setSub('production')}>
          From this production {derived === null ? null : <span className="tprof__tab-num">{derived.length}</span>}
        </button>
        <button type="button" aria-pressed={sub === 'other'} data-testid="clientele-sub-other" onClick={() => setSub('other')}>
          Other clients {otherCount === null ? null : <span className="tprof__tab-num">{otherCount}</span>}
        </button>
      </div>

      {sub === 'production' ? (
        <div data-testid="clientele-production">
          <p className="tprof__muted">Characters in this production whose costumes this workshop is assigned to, or that an order names. Read from those records, never typed.</p>
          {failed ? <p className="tprof__error" role="alert">This could not be read. That is a failed request, not an empty list.</p> : null}
          {derived !== null && derived.length === 0 ? (
            <p className="tprof__muted" data-testid="clientele-production-empty">
              No costume in this production is assigned to this workshop yet, and no order names a character. Assign one in the Costume Workspace, or name a character on an order.
            </p>
          ) : null}
          <ul className="tprof__clients">
            {(derived ?? []).map((c) => (
              <li key={c.characterId} className="tprof__client" data-testid="clientele-character" data-character={c.characterId}>
                <Monogram name={c.name} size="sm" />
                <Link href={hrefFor('character', c.characterId)} className="tprof__client-name">{c.name}</Link>
                <span className="tprof__client-meta">
                  {c.assignments > 0 ? `${c.assignments} costume${c.assignments === 1 ? '' : 's'}` : null}
                  {c.assignments > 0 && c.orders > 0 ? ' · ' : null}
                  {c.orders > 0 ? `${c.orders} order${c.orders === 1 ? '' : 's'}` : null}
                </span>
                <span className="tprof__mono">{c.totals.map((t) => money(t.totalMinor, t.currency)).join(' + ')}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div data-testid="clientele-other">
          <p className="tprof__muted">Other people and productions this workshop works for, as noted by your team.</p>
          <LibraryGrid
            listUrl={`/api/tailors/${vendorId}/clients`} itemBase="/api/vendor-clients"
            noun="client" layout="list" testid="other-clients" exportName="other-clients.csv"
            empty={{ line: 'Other clients your team knows this workshop works for go here.', lineArt: 'workshop' }}
            fields={[
              { key: 'name', label: 'Name', kind: 'text', required: true, max: 120 },
              { key: 'kind', label: 'Kind', kind: 'enum', options: [
                { value: 'other', label: 'Other' }, { value: 'production', label: 'Production' }, { value: 'personal', label: 'Personal' },
              ] },
              { key: 'note', label: 'Note', kind: 'textarea', max: 1000 },
            ]}
            metaKeys={['kind', 'note']}
          />
        </div>
      )}
    </section>
  );
}
