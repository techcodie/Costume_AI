/**
 * THE MONTHLY AI BUDGET — Update 5, Prompt 10a.
 *
 * Each organisation may spend up to a cap each month on the AI text and
 * speech features: research answers, the helper's replies, automatic
 * transcription, Video Analysis's model runs and answers read aloud in the
 * natural voice (routes/speech.ts). Images are not here; they are counted against the plan's
 * monthly image limit (Prompt 11).
 *
 * THE CAP is `org_ai_budgets`: the latest row whose month is not after this
 * one, set by a platform administrator; no row means {@link DEFAULT_TEXT_CAP_USD}.
 * THE SPEND is read from `usage_events` — the receipts, written on their own
 * connection, so a request that failed after the model answered still counts.
 * See 0127 for why there is no running total.
 *
 * Months are UTC months, and so is the renewal date a person is shown.
 *
 * A CAP IS CHECKED BEFORE A CALL, NOT DURING ONE: two calls racing past the
 * check together can each finish, so a month can end a call or two over. That
 * is the tightest a check before an outside call can honestly be, and the
 * overshoot is bounded by one call each.
 */
import type { OrgTx } from './org-context.js';

/** The pack's default: US$10 a month. */
export const DEFAULT_TEXT_CAP_USD = 10;

/** The `usage_events.kind`s the budget covers. One list, read by the check and by the admin overview. */
export const AI_BUDGET_KINDS = ['research', 'ask', 'transcription', 'video_analysis', 'speech'] as const;

export interface AiBudget {
  capUsd: number;
  /** True when no administrator has set a cap: the default applies. */
  capIsDefault: boolean;
  spentUsd: number;
  /** Charges this month whose cost is UNKNOWN (no price on file); not in spentUsd. */
  unpriced: number;
  /** The first day of next month, UTC, as YYYY-MM-DD. */
  renewsOn: string;
  used: boolean;
}

/** The first day of this UTC month and of the next, as YYYY-MM-DD. */
export function monthBounds(now: Date = new Date()): { month: string; renewsOn: string } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const iso = (d: Date): string => d.toISOString().slice(0, 10);
  return { month: iso(new Date(Date.UTC(y, m, 1))), renewsOn: iso(new Date(Date.UTC(y, m + 1, 1))) };
}

/** "1 December 2026": how a renewal date is written to a person. */
export function renewalWords(renewsOn: string): string {
  const d = new Date(`${renewsOn}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** This organisation's budget for this month. Runs under the request's org context. */
export async function budgetFor(tx: OrgTx, now: Date = new Date()): Promise<AiBudget> {
  const { month, renewsOn } = monthBounds(now);
  const [cap] = await tx<{ text_cap_usd: string }[]>`
    select text_cap_usd from org_ai_budgets where month <= ${month}::date order by month desc limit 1`;
  const [spent] = await tx<{ usd: string | null; unpriced: string }[]>`
    select sum(cost_usd)::text as usd, count(*) filter (where cost_usd is null)::text as unpriced
    from usage_events
    where kind = any(${[...AI_BUDGET_KINDS]}::text[]) and ts >= (${month}::date::timestamp at time zone 'UTC')`;
  const capUsd = cap === undefined ? DEFAULT_TEXT_CAP_USD : Number(cap.text_cap_usd);
  const spentUsd = spent?.usd == null ? 0 : Number(spent.usd);
  return {
    capUsd,
    capIsDefault: cap === undefined,
    spentUsd,
    unpriced: Number(spent?.unpriced ?? 0),
    renewsOn,
    used: spentUsd >= capUsd,
  };
}

/** The sentence a refused research call shows (the pack's wording). */
export function researchBudgetUsed(b: AiBudget): string {
  return `This month’s research budget is used — it renews on ${renewalWords(b.renewsOn)}.`;
}

/** The sentence any other AI feature shows when the month's budget is used. */
export function aiBudgetUsed(b: AiBudget): string {
  return `This month’s AI budget is used — it renews on ${renewalWords(b.renewsOn)}.`;
}
