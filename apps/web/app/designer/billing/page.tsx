/**
 * BILLING (Operations) — sir's 7 December "Billing & Expenses · CostumeAI Studio",
 * in his frame: his head (the calculator, "Billing", his line, ✕ Close) over his
 * app, on the studio's books (/v1/ledger and /v1/catalogue, 0176).
 *
 * What this address drew before — preview36's purchase bills — is at
 * /designer/billing/purchase, and its sibling pages (sales bills, orders,
 * vouchers, expenses, statements, bills from paper) are unchanged. Those bills
 * count in his app's totals and lists, named as what they are.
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
import { BillingApp } from '../../../components/ops/BillingApp';
import { StudioIcon } from '../../../components/studio/StudioIcon';
import { GroupClose } from '../../../components/studio/GroupClose';
import type { LedgerRead } from '../../../lib/ledger';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = 'Billing';

export default async function Billing(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="billing" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const read = await apiFetch<LedgerRead>(session, '/v1/ledger').catch(() => null);
  if (read === null || !read.ok) return <PageShell active="billing" title={TITLE} crumb="Could not be read"><ApiUnreachable what="billing" /></PageShell>;
  return (
    <PageShell active="billing" title={TITLE} crumb="Operations" bare keepCrumbs named={TITLE}>
      <div className="sv-abp sv-sup sv-lbp sv-x2 sv-bill-pg sv-own" data-testid="s7-billing-page">
        <div className="sv-sp-head">
          <span className="sv-sp-logo"><StudioIcon n="calc" s={26} sw={1.6} /></span>
          <h1 className="sv-sp-title">{TITLE}</h1>
          <span className="s7o-sub">Invoices, expenses, products and bank in one place</span>
          {/* Sir's 10 December: Billing also opens Payments, CostumeAI's own credits, add-ons and plan (0192). */}
          <Link className="sv-st-a" href="/payments" data-testid="s7-billing-payments">Credits, add-ons and plan</Link>
          <GroupClose slug="operations" className="sv-x sv-sp-x" testid="s7-billing-close" />
        </div>
        <div className="sv-bl-fr s7o-frame">
          <BillingApp initial={read.body} />
        </div>
      </div>
    </PageShell>
  );
}
