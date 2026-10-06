/**
 * ══ TWO KINDS OF MONEY, AND THE TYPE SYSTEM KEEPS THEM APART ══
 *
 * This product renders money from two unrelated ledgers:
 *
 *   WARDROBE money   integer MINOR UNITS of the rate card's currency (paise for
 *                    INR), SCRIPT-scoped, from `rate_cards` × the parser's cast
 *                    structure (the estimate) and from `wardrobe_spend` (the
 *                    invoices). What a production budgets and pays.
 *
 *   API spend        USD, fractional, ORG-scoped, from `usage_events`. What this
 *                    tool costs to run — a model call, an image render.
 *
 * Until this file both were a plain `number`, and a `number` plus a `number`
 * is a `number`. `CostumeWorkspace` rendered one 40 px above the other, under
 * the words "SPENT TO DATE", with nothing but a format string to say which was
 * which. A producer adding the two would get a figure nobody could name, and
 * TypeScript would not have said a word.
 *
 * So each kind is a BRANDED number. The brand is a phantom property: it costs
 * nothing at runtime, every arithmetic helper here takes two operands of ONE
 * brand, and an attempt to add a `WardrobeMinor` to an `ApiUsd` is a compile
 * error — asserted as such in `money.refusals.ts`, which `pnpm typecheck`
 * compiles. A guard that could be bypassed by a cast is still a guard somebody
 * has to write a cast to bypass, and a cast is greppable.
 *
 * ── WHAT THIS IS NOT ──
 *
 * Not a currency library. There is no exchange rate here and there must not
 * be one: the API refuses an invoice in another currency rather than convert
 * it (`routes/spend.ts`), and this file does the same by never offering a
 * function from one brand to the other.
 */

declare const MONEY_BRAND: unique symbol;

/** Integer minor units of the WARDROBE currency — the rate card's. Script-scoped. */
export type WardrobeMinor = number & { readonly [MONEY_BRAND]: 'wardrobe-minor' };

/** US dollars of API SPEND — what the tool cost to run. Org-scoped, fractional. */
export type ApiUsd = number & { readonly [MONEY_BRAND]: 'api-usd' };

/**
 * Brand a figure the API returned as wardrobe money.
 *
 * Throws on a non-integer: the API stores integer minor units (`amount_minor
 * bigint`, `costume_principal` integer) and a fractional paisa here means a
 * caller divided before branding. Throwing is right — continuing would render
 * a confident figure that is not the server's.
 */
export function wardrobeMinor(minor: number): WardrobeMinor {
  if (!Number.isInteger(minor)) {
    throw new Error(`wardrobe money is integer minor units; got ${String(minor)}`);
  }
  return minor as WardrobeMinor;
}

/** Brand a figure the API returned as API spend in USD. Fractional is normal. */
export function apiUsd(amount: number): ApiUsd {
  if (!Number.isFinite(amount)) {
    throw new Error(`API spend must be a finite number of dollars; got ${String(amount)}`);
  }
  return amount as ApiUsd;
}

export function addWardrobe(a: WardrobeMinor, b: WardrobeMinor): WardrobeMinor {
  return (a + b) as WardrobeMinor;
}

export function subtractWardrobe(a: WardrobeMinor, b: WardrobeMinor): WardrobeMinor {
  return (a - b) as WardrobeMinor;
}

export function sumWardrobe(figures: readonly WardrobeMinor[]): WardrobeMinor {
  return figures.reduce<WardrobeMinor>((n, f) => addWardrobe(n, f), 0 as WardrobeMinor);
}

export function addApiUsd(a: ApiUsd, b: ApiUsd): ApiUsd {
  return (a + b) as ApiUsd;
}

/* ── rendering ─────────────────────────────────────────────────────────── */

/**
 * The EXACT wardrobe figure, to the minor unit the caller asks for.
 *
 * `en-IN` for rupees so the grouping is lakh/crore (₹6,72,750, not ₹672,750 —
 * the second is a figure no Indian producer has ever read on a budget).
 * `fractionDigits: 0` for an estimate priced from round rates; `2` on the
 * audit trail, where an invoice can carry paise.
 */
export function formatWardrobe(
  minor: WardrobeMinor, currency: string, fractionDigits: 0 | 2 = 0,
): string {
  const major = minor / 100;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency, minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(major);
  } catch {
    // An unknown ISO code is still a real figure; showing it beats hiding it.
    return `${currency} ${major.toFixed(fractionDigits)}`;
  }
}

/**
 * A HEADLINE figure: two significant figures with a lakh/crore suffix, so the
 * magnitude reads at a glance — and ALWAYS returned beside the exact figure it
 * stands for, because a rounded number printed alone is a claim about a
 * number that does not exist. `/costume` printed `₹5.9L + ₹88,000` under a
 * headline of `₹6.7L`, and nine rows of `₹29,000` for costumes worth ₹28,750:
 * every figure correct to two digits and the page as a whole not adding up.
 *
 * The caller renders `approx` large and `exact` small, next to it, every time.
 * There is no way to get the first without the second.
 */
export function formatWardrobeApprox(
  minor: WardrobeMinor, currency: string,
): { approx: string; exact: string; rounded: boolean } {
  const exact = formatWardrobe(minor, currency, 0);
  const major = minor / 100;
  if (major === 0) return { approx: exact, exact, rounded: false };
  const digits = Math.floor(Math.log10(Math.abs(major)));
  const step = 10 ** (digits - 1);
  const rounded = Math.round(major / step) * step;
  let approx: string;
  if (currency === 'INR' && Math.abs(rounded) >= 10_000_000) {
    approx = `₹${trim(rounded / 10_000_000)}Cr`;
  } else if (currency === 'INR' && Math.abs(rounded) >= 100_000) {
    approx = `₹${trim(rounded / 100_000)}L`;
  } else {
    approx = formatWardrobe(wardrobeMinor(Math.round(rounded * 100)), currency, 0);
  }
  return { approx, exact, rounded: rounded !== major };
}

/** `8.2` not `8.20`, `12` not `12.0`. */
function trim(n: number): string {
  return n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '');
}

/**
 * API spend, to four decimal places. A model call costs fractions of a cent
 * and `$0.00` would read as free — the same false zero the rest of this file
 * refuses, from the other ledger.
 */
export function formatApiUsd(amount: ApiUsd): string {
  return `$${amount.toFixed(4)}`;
}

/**
 * THE SIGN OF A DIFFERENCE, IN WORDS. `-₹6,48,250.00` under "DIFFERENCE" reads
 * as under budget; what it meant on the demo was "₹6.5L of the estimate has no
 * invoice yet", because 13 of 15 costumes had none. The figure is kept (it is
 * the arithmetic), the word says which way, and the coverage line beside it
 * says how partial the invoiced side is.
 */
export function differenceWords(minor: number): { word: string; sign: 'under' | 'over' | 'on' } {
  if (minor < 0) return { word: 'under estimate', sign: 'under' };
  if (minor > 0) return { word: 'over estimate', sign: 'over' };
  return { word: 'on estimate', sign: 'on' };
}

