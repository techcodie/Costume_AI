/**
 * THE CREDIT WALLET (0192): a studio's credits, paid for, spent on images past
 * the plan's monthly allowance.
 *
 * The balance is the sum of the `wallet_entries` ledger and is stored nowhere.
 * A top-up is written by app.payment_order_paid when Razorpay's payment is
 * verified; a spend by app.wallet_spend, which refuses to go below zero.
 *
 * AN IMAGE PAST THE ALLOWANCE COSTS CREDITS_PER_IMAGE. The plan's allowance is
 * used first and costs nothing; only when it is used up does the wallet pay.
 * The credits are taken only once the picture has arrived and been kept, so a
 * refusal or a failure at the image service costs nothing. The wallet's lock
 * is taken BEFORE the image service is asked and held to the end of the
 * request, so two images drawn at once cannot both count on the same credits.
 */
import type { OrgTx } from '../org-context.js';
import { CREDITS_PER_IMAGE } from './plans.js';
import { limitRefusal, type Refusal } from './state.js';

/** Sir's 10 December wallet: an image past the plan's allowance (billing/plans.ts holds the number). */
export { CREDITS_PER_IMAGE };

export type GenerationGate = { kind: 'plan' } | { kind: 'wallet' } | { kind: 'refused'; refusal: Refusal };

/** May this request draw one image, and who pays for it: the plan's allowance, or the wallet. */
export async function generationGate(tx: OrgTx): Promise<GenerationGate> {
  const overLimit = await limitRefusal(tx, 'generations', 1);
  if (overLimit === null) return { kind: 'plan' };
  // The same lock app.wallet_spend takes; held to the end of the transaction.
  await tx`select pg_advisory_xact_lock(hashtextextended('wallet:' || app.current_org()::text, 0))`;
  if (await walletBalance(tx) >= CREDITS_PER_IMAGE) return { kind: 'wallet' };
  return { kind: 'refused', refusal: overLimit };
}

/** After the picture is kept: take the credits, when the wallet is what let it be drawn. */
export async function payForImage(tx: OrgTx, gate: GenerationGate, note: string): Promise<number | null> {
  if (gate.kind !== 'wallet') return null;
  const [r] = await tx<{ left: string }[]>`select app.wallet_spend(${CREDITS_PER_IMAGE}, ${note.slice(0, 200)})::text as left`;
  return Number(r?.left ?? 0);
}

export async function walletBalance(tx: OrgTx): Promise<number> {
  const [r] = await tx<{ b: string }[]>`select app.wallet_balance()::text as b`;
  return Number(r?.b ?? 0);
}
