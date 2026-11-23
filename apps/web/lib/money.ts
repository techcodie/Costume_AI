/**
 * Money from a rate card, in the two forms this product prints it.
 *
 * One spelling for every surface that prints an estimate — the budget panel and
 * the scene costume sheet — so the same figure cannot read differently on two
 * screens. Moved here unchanged from BudgetPanel.tsx when the second surface
 * arrived.
 */

/**
 * A FIGURE MAY NOT CLAIM MORE PRECISION THAN THE MEASUREMENT SUPPORTS.
 *
 * ── AND THE REASON CHANGED, SO THE OLD ONE IS NOT LEFT HERE ──
 *
 * This was introduced because the total moved 26% between identical runs, so
 * four of its six digits were noise. That is no longer true: the money is the
 * parser's cast structure times the production's rates, and three consecutive
 * derivations return the same figure to the rupee.
 *
 * The rounding stays for a DIFFERENT reason, and the difference matters. The
 * total is now exactly REPRODUCIBLE; it is not exactly ACCURATE. It is a count
 * multiplied by rates a production entered as round numbers — ₹60,000 a
 * principal costume, not ₹60,000.00 — so printing ₹10,32,700 claims a precision
 * the inputs never had. Stability is not accuracy, and a headline that reads
 * like a quotation is exactly how the two get confused.
 *
 * TWO SIGNIFICANT FIGURES, and a lakh/crore suffix so the magnitude reads at a
 * glance. Anyone reconciling opens the rows, where nothing is rounded.
 *
 * ── WHERE THIS IS *NOT* USED ──
 *
 * The line items inside "why". Those are the audit trail — `garments × rate =
 * amount` — and a reader must be able to add them up and arrive at the total.
 * Rounding them would break that, which is the one property this panel has that
 * the prototype did not. Summaries round; arithmetic does not.
 */
export function approx(minor: number, currency: string): string {
  const major = minor / 100;
  if (major === 0) return money(0, currency);
  const digits = Math.floor(Math.log10(Math.abs(major)));
  const step = 10 ** (digits - 1);
  const rounded = Math.round(major / step) * step;

  if (currency === 'INR') {
    const CRORE = 10_000_000;
    const LAKH = 100_000;
    if (Math.abs(rounded) >= CRORE) return `₹${trim(rounded / CRORE)}Cr`;
    if (Math.abs(rounded) >= LAKH) return `₹${trim(rounded / LAKH)}L`;
  }
  return money(Math.round(rounded * 100), currency);
}

/** `8.2` not `8.20`, `12` not `12.0`. */
function trim(n: number): string {
  return n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '');
}

/** Minor units to a readable amount. The currency comes from the rate card. */
export function money(minor: number, currency: string): string {
  const major = minor / 100;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency, maximumFractionDigits: 0,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString()}`;
  }
}

/**
 * Minor units to the exact amount, paise and cents shown when there are any:
 * ₹1,20,000 or ₹1,200.50. The budget plan's and the voucher's figure, folded
 * here from lib/budget-plan.ts (Update 5, Prompt 15h) so money has one module.
 */
export function moneyExact(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}
