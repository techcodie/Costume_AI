/**
 * THE PLANS — Update 5, Prompt 11 (D14, D33); names and prices since 0192;
 * limits from sir's 10 December file since then.
 *
 * The three paid plans are IDENTITIES here — plus, gold, platinum — with the
 * limits each allows and its colour. Their NAMES, monthly and yearly PRICES,
 * whether each is offered and its badge live in the `plan_catalogue` table,
 * which an administrator edits (Admin › Billing & plans) and which was seeded
 * from sir's 10 December file: Studio ₹1,499 and Production House ₹7,999 a
 * month, yearly at ten months; Gold kept for any studio on it and not offered.
 * billing/catalogue.ts reads them. Nothing here holds a name or a price, so
 * nothing can print a stale one. Prices are exclusive of 18% GST.
 *
 * THE LIMITS ARE SIR'S (his Payments page, `PLN`): Starter 1 seat, 20 image
 * credits a month, 5 GB and 2 projects; Studio 5 seats, 150 credits, 20 GB
 * and unlimited projects; Production House 25 seats, 1,000 credits, 200 GB,
 * unlimited. A credit allowance is images at CREDITS_PER_IMAGE each, so the
 * limit is kept as images (what the month counts) and every screen states
 * it in credits. His file limits no scripts, so these plans limit none.
 * Gold, which his file does not show, keeps the limits it had and no seat
 * limit, so a studio already on it loses nothing.
 *
 * Starter is the free plan a studio is on when it has no paid plan: after a
 * trial ends unpaid, a plan runs out, or its payments stop (billing/state.ts).
 * Enterprise is "Talk to us", with limits a platform administrator sets for
 * the organisation and no seat limit; the Student plan is free with Studio's
 * limits. Their names, and Starter's, are fixed words.
 */
export const PAID_PLANS = ['plus', 'gold', 'platinum'] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];
export type PlanKey = PaidPlan | 'starter' | 'enterprise' | 'student';
export const PLAN_KEYS: readonly PlanKey[] = ['starter', 'plus', 'gold', 'platinum', 'enterprise', 'student'];

/** Sir's 10 December wallet and plans: one image is five credits. */
export const CREDITS_PER_IMAGE = 5;

export interface PlanLimits {
  storageGb: number;
  /** Images a month (the Image workspace's, as preview36 counts them); stated as `generations × CREDITS_PER_IMAGE` credits. */
  generations: number;
  /** Scripts of the studio's own; null when the plan limits none. */
  scripts: number | null;
  /** Productions; null when the plan limits none ("Unlimited projects"). */
  productions: number | null;
  /** Team seats — the owner, admins and designers; null when the plan limits none. */
  seats: number | null;
}

/** What an administrator sets for an Enterprise studio: four whole numbers (0128 plan_limits_valid). */
export interface CustomLimits { storageGb: number; generations: number; scripts: number; productions: number }

export interface PaidPlanFacts {
  key: PaidPlan;
  limits: PlanLimits;
  /** preview36's colour for the plan: the chip, the pill and the card's top edge. */
  colour: string;
}

export const PLANS: Readonly<Record<PaidPlan, PaidPlanFacts>> = {
  plus: { key: 'plus', limits: { storageGb: 20, generations: 150 / CREDITS_PER_IMAGE, scripts: null, productions: null, seats: 5 }, colour: '#4f86c6' },
  gold: { key: 'gold', limits: { storageGb: 20, generations: 500, scripts: 50, productions: 10, seats: null }, colour: '#d49a22' },
  platinum: { key: 'platinum', limits: { storageGb: 200, generations: 1000 / CREDITS_PER_IMAGE, scripts: null, productions: null, seats: 25 }, colour: '#6b5a9c' },
};

/** Sir's Starter: ₹0, 1 seat, 20 image credits a month, 5 GB, 2 projects. */
export const STARTER_LIMITS: PlanLimits = { storageGb: 5, generations: 20 / CREDITS_PER_IMAGE, scripts: null, productions: 2, seats: 1 };

/** The three plans whose names are fixed words; the paid plans' names are the catalogue's (billing/catalogue.ts). */
export const FIXED_PLAN_NAMES = { starter: 'Starter', enterprise: 'Enterprise', student: 'Student' } as const;

/** Monthly or yearly: how often a paid plan is charged (0192 subscriptions.billing_cycle). */
export const CYCLES = ['monthly', 'yearly'] as const;
export type Cycle = (typeof CYCLES)[number];
export function isCycle(value: unknown): value is Cycle {
  return value === 'monthly' || value === 'yearly';
}

/** preview36 draws Enterprise in its navy (`.pr-card.ent{--pc:#14233b}`); the Student plan wears Plus's blue, as it has Plus's limits; Starter a quiet slate. */
export const PLAN_COLOURS: Readonly<Record<PlanKey, string>> = {
  starter: '#7b8794', plus: PLANS.plus.colour, gold: PLANS.gold.colour, platinum: PLANS.platinum.colour, enterprise: '#14233b', student: PLANS.plus.colour,
};

export const TRIAL_DAYS = 14;
export const GB = 1024 ** 3;

export function isPaidPlan(value: unknown): value is PaidPlan {
  return typeof value === 'string' && (PAID_PLANS as readonly string[]).includes(value);
}

export function isPlanKey(value: unknown): value is PlanKey {
  return typeof value === 'string' && (PLAN_KEYS as readonly string[]).includes(value);
}

/** The limits a plan allows. Enterprise's are its own, and the database refuses an Enterprise row without them; it limits no seats. */
export function limitsFor(plan: PlanKey, customLimits: CustomLimits | null): PlanLimits {
  if (plan === 'enterprise') {
    if (customLimits === null) throw new Error('impossible: an Enterprise subscription without its limits (subscriptions_enterprise_iff_limits)');
    return { ...customLimits, seats: null };
  }
  if (plan === 'starter') return STARTER_LIMITS;
  if (plan === 'student') return PLANS.plus.limits;
  return PLANS[plan].limits;
}

/** A plan's monthly image allowance in credits, as every screen states it. */
export function creditsOf(limits: PlanLimits): number {
  return limits.generations * CREDITS_PER_IMAGE;
}

/** Ranks the paid plans by key, the tiebreak when two cost the same; billing/catalogue.ts ranks by price first. */
export function planRank(plan: PaidPlan): number {
  return PAID_PLANS.indexOf(plan);
}

/** The sentences a limit says, word for word. Generations are stated in credits (creditsOf). */
export const LIMIT_WORDS: Readonly<Record<keyof PlanLimits, { one: string; many: string }>> = {
  productions: { one: 'production', many: 'productions' },
  scripts: { one: 'script of your own', many: 'scripts of your own' },
  generations: { one: 'image credit a month', many: 'image credits a month' },
  storageGb: { one: 'GB of storage', many: 'GB of storage' },
  seats: { one: 'team seat', many: 'team seats' },
};
