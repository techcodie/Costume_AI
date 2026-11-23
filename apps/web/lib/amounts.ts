/**
 * AMOUNTS IN MORE THAN ONE CURRENCY (Update 5, Prompt 13e).
 *
 * Money is per currency and is never added across currencies (A.7): a list
 * of amounts is shown as its parts, "₹1,000 · $25", never as one total.
 * Client-safe (no server import), so the proposal's page and its deck both
 * read it.
 */
import { money } from './money';

/** An amount in one currency; a list of these is never summed across currencies. */
export interface Amount { currency: string; minor: number }

/** "₹1,000 · $25": each currency its own amount, never one total. */
export function amounts(list: readonly Amount[]): string {
  return list.map((a) => money(a.minor, a.currency)).join(' · ');
}
