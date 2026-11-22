/**
 * THE PLANS — Update 5, Prompt 11 (D14, D33). The one source.
 *
 * preview36's `PLANS`, exactly: Plus ₹999, Gold ₹2,999 and Platinum ₹5,999 a
 * month, each with its storage, image generations a month, scripts of your own
 * and productions. Prices are exclusive of 18% GST. Every plan includes every
 * feature. Enterprise is "Talk to us", with limits a platform administrator
 * sets for the organisation; the Student plan is free with Plus's limits.
 *
 * The web reads these through GET /v1/billing/plans; nothing else holds a
 * price or a limit.
 */
export const PAID_PLANS = ['plus', 'gold', 'platinum'] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];
export type PlanKey = PaidPlan | 'enterprise' | 'student';
export const PLAN_KEYS: readonly PlanKey[] = ['plus', 'gold', 'platinum', 'enterprise', 'student'];

export interface PlanLimits {
  storageGb: number;
  /** Image generations a month (the Image workspace's, as preview36 counts them). */
  generations: number;
  scripts: number;
  productions: number;
}

export interface PaidPlanFacts {
  key: PaidPlan;
  name: string;
  /** Rupees a month, before GST. */
  priceInr: number;
  limits: PlanLimits;
  /** preview36's colour for the plan: the chip, the pill and the card's top edge. */
  colour: string;
}

export const PLANS: Readonly<Record<PaidPlan, PaidPlanFacts>> = {
  plus: { key: 'plus', name: 'Plus', priceInr: 999, limits: { storageGb: 1, generations: 100, scripts: 20, productions: 4 }, colour: '#4f86c6' },
  gold: { key: 'gold', name: 'Gold', priceInr: 2999, limits: { storageGb: 20, generations: 500, scripts: 50, productions: 10 }, colour: '#d49a22' },
  platinum: { key: 'platinum', name: 'Platinum', priceInr: 5999, limits: { storageGb: 50, generations: 1000, scripts: 100, productions: 50 }, colour: '#6b5a9c' },
};

export const PLAN_NAMES: Readonly<Record<PlanKey, string>> = {
  plus: 'Plus', gold: 'Gold', platinum: 'Platinum', enterprise: 'Enterprise', student: 'Student',
};

/** preview36 draws Enterprise in its navy (`.pr-card.ent{--pc:#14233b}`); the Student plan wears Plus's blue, as it has Plus's limits. */
export const PLAN_COLOURS: Readonly<Record<PlanKey, string>> = {
  plus: PLANS.plus.colour, gold: PLANS.gold.colour, platinum: PLANS.platinum.colour, enterprise: '#14233b', student: PLANS.plus.colour,
};

export const TRIAL_DAYS = 14;
export const GB = 1024 ** 3;

export function isPaidPlan(value: unknown): value is PaidPlan {
  return typeof value === 'string' && (PAID_PLANS as readonly string[]).includes(value);
}

export function isPlanKey(value: unknown): value is PlanKey {
  return typeof value === 'string' && (PLAN_KEYS as readonly string[]).includes(value);
}

/** The limits a plan allows. Enterprise's are its own, and the database refuses an Enterprise row without them. */
export function limitsFor(plan: PlanKey, customLimits: PlanLimits | null): PlanLimits {
  if (plan === 'enterprise') {
    if (customLimits === null) throw new Error('impossible: an Enterprise subscription without its limits (subscriptions_enterprise_iff_limits)');
    return customLimits;
  }
  if (plan === 'student') return PLANS.plus.limits;
  return PLANS[plan].limits;
}

/** Ranks the paid plans, so a change can be called an upgrade or a downgrade. */
export function planRank(plan: PaidPlan): number {
  return PAID_PLANS.indexOf(plan);
}

/** The sentences a limit says, word for word. */
export const LIMIT_WORDS: Readonly<Record<keyof PlanLimits, { one: string; many: string }>> = {
  productions: { one: 'production', many: 'productions' },
  scripts: { one: 'script of your own', many: 'scripts of your own' },
  generations: { one: 'image generation a month', many: 'image generations a month' },
  storageGb: { one: 'GB of storage', many: 'GB of storage' },
};
