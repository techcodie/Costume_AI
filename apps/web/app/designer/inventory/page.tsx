/**
 * INVENTORY (Operations) — sir's 7 December "Inventory · CostumeAI Studio", in
 * his frame: his head (the box, "Inventory", his line, ✕ Close) over his app,
 * on the studio's stored catalogue (/v1/catalogue, 0176). The same products
 * are Billing's.
 *
 * What this address drew before — preview36's Master Inventory, the stock
 * held at and sent to workshops — is a different record and keeps its own
 * page (/designer/inventory/master). A studio that has any of it is told so
 * here in one line, so none of it is left without a way in.
 */
/* Sir's 7 December Operations: his Billing & Expenses and Inventory apps (copied, scripts/studio-css.mts, obl-/oin-
   prefixes), then our glue. Loaded by these two pages only, all three in this order on both, so the glue always
   follows the rules it adjusts, whichever of the two is opened first. */
import '../../studio-obl.css';
import '../../studio-oin.css';
import '../../studio-s7-ops.css';

import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { InventoryApp } from '../../../components/ops/InventoryApp';
import { StudioIcon } from '../../../components/studio/StudioIcon';
import { GroupClose } from '../../../components/studio/GroupClose';
import type { SheetRead } from '../../../lib/catalogue';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = 'Inventory';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="inventory" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const [read, held] = await Promise.all([
    apiFetch<SheetRead>(session, '/v1/catalogue').catch(() => null),
    apiFetch<{ count: number }>(session, '/v1/inventory').catch(() => null),
  ]);
  if (read === null || !read.ok) return <PageShell active="inventory" title={TITLE} crumb="Could not be read"><ApiUnreachable what="the inventory" /></PageShell>;
  const workshopItems = held !== null && held.ok ? held.body.count : null;
  return (
    <PageShell active="inventory" title={TITLE} crumb="Operations" bare keepCrumbs named={TITLE}>
      <div className="sv-abp sv-sup sv-lbp sv-x2 sv-bill-pg sv-own" data-testid="s7-inventory-page">
        <div className="sv-sp-head">
          <span className="sv-sp-logo"><StudioIcon n="box" s={26} sw={1.6} /></span>
          <h1 className="sv-sp-title">{TITLE}</h1>
          <span className="s7o-sub">Add, organise and track every product in one workspace</span>
          <GroupClose slug="operations" className="sv-x sv-sp-x" testid="s7-inventory-close" />
        </div>
        <div className="sv-bl-fr s7o-frame">
          <InventoryApp initial={read.body} />
          {workshopItems === null || workshopItems === 0 ? null : (
            <p className="s7o-note" data-testid="s7-inventory-master">
              {workshopItems} item{workshopItems === 1 ? '' : 's'} of stock held at or sent to your workshops {workshopItems === 1 ? 'is' : 'are'} in the
              {' '}<Link href="/designer/inventory/master">Master inventory</Link>.
            </p>
          )}
        </div>
      </div>
    </PageShell>
  );
}
