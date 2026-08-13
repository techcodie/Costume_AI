/**
 * Fractional ordering for scenes.
 *
 * A scene inserted between 12 and 13 takes `(k12 + k13) / 2`. Nothing after it
 * renumbers, so one INSERT is the whole operation — no write amplification
 * across a 200-scene script, and two designers inserting at the same position
 * concurrently produce two different keys instead of fighting over one integer.
 *
 * `display_number` is a SEPARATE, purely cosmetic string and is never derived
 * from this. Scene numbers are locked at the shooting schedule and 47A exists
 * precisely because renumbering is forbidden.
 *
 * ── THE PART THAT ACTUALLY NEEDS CARE ──
 *
 * Halving a gap is exponential. `numeric(30,15)` holds fifteen fractional
 * digits, so repeatedly inserting between the SAME pair exhausts the space in
 * about fifty operations — the midpoint rounds to one of the endpoints and two
 * scenes silently share a key. "Silently" is the problem: the rows still
 * insert, and the order is then whatever the database feels like.
 *
 * So exhaustion is DETECTED rather than assumed not to happen:
 * {@link orderKeyBetween} returns `null` instead of a colliding key, and the
 * caller rebalances. Fifty is not a large number when a user is dragging scenes
 * around in a UI.
 *
 * All arithmetic is BigInt at a fixed scale. JavaScript's `number` cannot
 * represent fifteen decimal places exactly, and a float midpoint would produce
 * keys that compare correctly in JS and incorrectly in Postgres.
 */

/** Fractional digits. MUST match the numeric(30,15) column in schema.ts. */
export const ORDER_KEY_SCALE = 15;

const UNIT = 10n ** BigInt(ORDER_KEY_SCALE);

/** Gap between adjacent scenes on a fresh parse. Room to insert without rebalancing. */
export const ORDER_KEY_STEP = 1;

/** Decimal string -> integer at scale 15. Exact; no float anywhere. */
export function toScaled(value: string): bigint {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole = '0', fraction = ''] = unsigned.split('.');
  if (fraction.length > ORDER_KEY_SCALE) {
    throw new Error(`order key ${value} has more than ${ORDER_KEY_SCALE} fractional digits`);
  }
  const padded = fraction.padEnd(ORDER_KEY_SCALE, '0');
  const magnitude = BigInt(whole) * UNIT + BigInt(padded === '' ? '0' : padded);
  return negative ? -magnitude : magnitude;
}

/** Integer at scale 15 -> decimal string, trailing zeros trimmed. */
export function fromScaled(value: bigint): string {
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  const whole = magnitude / UNIT;
  const fraction = (magnitude % UNIT).toString().padStart(ORDER_KEY_SCALE, '0').replace(/0+$/, '');
  const text = fraction === '' ? `${whole}` : `${whole}.${fraction}`;
  return negative ? `-${text}` : text;
}

/**
 * A key strictly between `after` and `before`, or NULL when the gap is spent.
 *
 * Null is the signal to rebalance. Returning a colliding key instead — which is
 * what naive midpoint arithmetic does once the gap reaches one unit in the last
 * place — produces two scenes with the same order and an ordering that depends
 * on physical row order. That is unreproducible and it is discovered by a user,
 * not by us.
 */
export function orderKeyBetween(after: string, before: string): string | null {
  const lo = toScaled(after);
  const hi = toScaled(before);
  if (lo >= hi) throw new Error(`order keys out of order: ${after} >= ${before}`);
  // Floor division is safe here: both operands are non-negative in practice,
  // and the strict comparison below rejects any midpoint that lands on an end.
  const mid = (lo + hi) / 2n;
  if (mid <= lo || mid >= hi) return null;
  return fromScaled(mid);
}

/** A key before the first scene. Always available — there is no lower wall. */
export function orderKeyBefore(first: string): string {
  return fromScaled(toScaled(first) - BigInt(ORDER_KEY_STEP) * UNIT);
}

/** A key after the last scene. */
export function orderKeyAfter(last: string): string {
  return fromScaled(toScaled(last) + BigInt(ORDER_KEY_STEP) * UNIT);
}

/** Initial keys for a freshly parsed script: 1, 2, 3, … */
export function initialOrderKeys(count: number): string[] {
  return Array.from({ length: count }, (_, i) => fromScaled(BigInt((i + 1) * ORDER_KEY_STEP) * UNIT));
}

/**
 * Evenly spaced keys preserving the current order — the rebalance.
 *
 * Rewrites every key in the script, which is the write amplification fractional
 * ordering exists to avoid, so it runs only when a gap is genuinely exhausted.
 * That is the correct trade: the amortised cost is one full rewrite per ~50
 * insertions at one position, and the alternative is a silent ordering bug.
 */
export function rebalancedOrderKeys(count: number): string[] {
  return initialOrderKeys(count);
}
