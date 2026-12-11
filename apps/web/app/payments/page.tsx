/**
 * PAYMENTS — sir's 10 December "Payments · Credits, seats and space" (0192):
 * the credit wallet, its top-ups and history, the price list, storage
 * add-ons, and every one-off payment the studio has made.
 *
 * Read on the server from the API: the wallet (GET /v1/billing/wallet, the
 * balance being the sum of the studio's ledger), the add-ons on offer and
 * running (GET /v1/billing/extras), what the plan allows and the studio holds
 * (GET /v1/usage), and the one-off payments (GET /v1/billing/payments). A
 * read that fails says so. Paying happens in PaymentsApp, through Razorpay.
 */
import { PageShell } from '../../components/PageShell';
import { PaymentsApp } from '../../components/payments/PaymentsApp';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import type { ExtrasAnswer, PaymentRow, WalletAnswer } from '../../lib/payments';
import type { UsageAnswer } from '../../lib/plans';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = <>Payments: <em>credits and space</em></>;

export default async function Payments(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="plans" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const [wallet, extras, usage, payments] = await Promise.all([
    apiFetch<WalletAnswer>(session, '/v1/billing/wallet').catch(() => null),
    apiFetch<ExtrasAnswer>(session, '/v1/billing/extras').catch(() => null),
    apiFetch<UsageAnswer>(session, '/v1/usage').catch(() => null),
    apiFetch<{ payments: PaymentRow[] }>(session, '/v1/billing/payments').catch(() => null),
  ]);
  if (wallet === null || !wallet.ok || extras === null || !extras.ok) {
    return <PageShell active="plans" title={TITLE} crumb="Could not be read"><ApiUnreachable what="payments" /></PageShell>;
  }
  return (
    <PageShell active="plans" title={TITLE} crumb="Wallet, add-ons and payments">
      <PaymentsApp
        wallet={wallet.body}
        extras={extras.body}
        usage={usage?.ok === true ? usage.body : null}
        payments={payments?.ok === true ? payments.body.payments : null}
      />
    </PageShell>
  );
}
