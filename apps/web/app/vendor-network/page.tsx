/**
 * Vendor Network: the hub over the workshop list, one card for each category, as sir's prototype draws it. The cards
 * count this organisation's own workshops; no card says "verified", since nothing here verifies one.
 */
import Link from 'next/link';

import { OnboardVendor } from '../../components/OnboardVendor';
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { NETWORK, networkFigures, type NetworkVendor } from '../../lib/vendor-network';

export const dynamic = 'force-dynamic';

export default async function VendorNetwork(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Vendor <em>Network</em></>;
  if (session === null) return <PageShell active="vendors" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const read = await apiFetch<{ vendors?: NetworkVendor[] }>(session, '/v1/vendors').catch(() => null);
  if (read === null || !read.ok) {
    return (
      <PageShell active="vendors" title={title} crumb="This production house’s own list">
        <ApiUnreachable what="the workshops" />
      </PageShell>
    );
  }
  const vendors = read.body.vendors ?? [];
  const total = NETWORK.reduce((n, c) => n + networkFigures(vendors, c.key).vendors, 0);
  return (
    <PageShell active="vendors" title={title} crumb="Resources · tailors, fabric, printing and embroidery partners">
      <div className="vnet" data-testid="vendor-network">
        <div className="vnet__bar">
          <div>
            <p className="vnet__pills"><span>{NETWORK.length} categories</span> <span data-testid="vnet-total">{total} vendor{total === 1 ? '' : 's'}</span></p>
            <p className="vnet__lede">Pick a resource category. Each opens its own library with profile, clientele, patterns, inventory, budgeting and shipping.</p>
          </div>
          <OnboardVendor />
        </div>
        <ul className="vnet__grid">
          {NETWORK.map((c) => {
            const f = networkFigures(vendors, c.key);
            return (
              <li key={c.key} className="vnet__card" data-testid="vnet-card" data-kind={c.key}>
                <div className={`vnet__hero vnet__hero--${c.key}`}>
                  <h2>{c.title}</h2>
                  <small>{c.sub}</small>
                </div>
                <div className="vnet__body">
                  <p>{c.about}</p>
                  <p className="vnet__facts">
                    {f.rating === null ? null : <span>Rating {f.rating.toFixed(1)}</span>}
                    <span>Active {f.activeOrders}</span>
                    <span data-testid="vnet-count">{f.vendors} vendor{f.vendors === 1 ? '' : 's'}</span>
                  </p>
                  <p className="vnet__tags">{c.tags.map((t) => <span key={t}>{t}</span>)}</p>
                  <Link className="vnet__open" href={`/vendors?category=${c.key}`}>Open {c.title} →</Link>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </PageShell>
  );
}
