/**
 * PAYMENTS — sir's 10 December "Payments · Credits, seats and space" (0192):
 * the credit wallet, its top-ups and history, the price list, storage and
 * seat add-ons, his "Estimate your month", and every one-off payment the
 * studio has made.
 *
 * Read on the server from the API: the wallet (GET /v1/billing/wallet, the
 * balance being the sum of the studio's ledger), the add-ons on offer and
 * running (GET /v1/billing/extras), what the plan allows and the studio holds
 * (GET /v1/usage), the plans the estimate compares (GET /v1/billing/plans),
 * and the one-off payments (GET /v1/billing/payments). A
 * read that fails says so. Paying happens in PaymentsApp, through Razorpay.
 */
import { PageShell } from '../../components/PageShell';
import { PaymentsApp } from '../../components/payments/PaymentsApp';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import type { ExtrasAnswer, PaymentRow, WalletAnswer } from '../../lib/payments';
import type { PlansAnswer, UsageAnswer } from '../../lib/plans';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = <>Payments: <em>credits, seats and space</em></>;

export default async function Payments(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="plans" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const [wallet, extras, usage, plans, payments] = await Promise.all([
    apiFetch<WalletAnswer>(session, '/v1/billing/wallet').catch(() => null),
    apiFetch<ExtrasAnswer>(session, '/v1/billing/extras').catch(() => null),
    apiFetch<UsageAnswer>(session, '/v1/usage').catch(() => null),
    apiFetch<PlansAnswer>(session, '/v1/billing/plans').catch(() => null),
    apiFetch<{ payments: PaymentRow[] }>(session, '/v1/billing/payments').catch(() => null),
  ]);
  if (wallet === null || !wallet.ok || extras === null || !extras.ok) {
    return <PageShell active="plans" title={TITLE} crumb="Could not be read"><ApiUnreachable what="payments" /></PageShell>;
  }
  return (
    <PageShell active="plans" title={TITLE} crumb="Wallet, seats, add-ons and payments">
      <PaymentsApp
        wallet={wallet.body}
        extras={extras.body}
        usage={usage?.ok === true ? usage.body : null}
        plans={plans?.ok === true ? plans.body : null}
        payments={payments?.ok === true ? payments.body.payments : null}
      />
    </PageShell>
  );
}
