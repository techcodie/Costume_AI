/**
 * SETTINGS AS SIR DREW IT ON 7 DECEMBER 2026 (his `settingsOpen`): a list of
 * eight sections on the left and the chosen one's form on the right. This
 * file is the page's arithmetic and vocabulary — which section an address
 * opens, his city list, a meter's fill, the next invoice — so it can be tested
 * without a browser. No React here; no figure is written here.
 */
import { cyclePrice, type Cycle, type PlanCard, type UsageAnswer } from './plans';

export type SectionKey = 'general' | 'account' | 'billing' | 'usage' | 'team' | 'privacy' | 'notify' | 'integ';

/** His NAV, in his order, with his icons and names. */
export const SECTIONS: readonly { key: SectionKey; icon: string; name: string }[] = [
  { key: 'general', icon: '👤', name: 'General' },
  { key: 'account', icon: '🔐', name: 'Account' },
  { key: 'billing', icon: '💳', name: 'Plan & billing' },
  { key: 'usage', icon: '📊', name: 'Usage' },
  { key: 'team', icon: '👥', name: 'Team' },
  { key: 'privacy', icon: '🛡', name: 'Privacy' },
  { key: 'notify', icon: '🔔', name: 'Notifications' },
  { key: 'integ', icon: '🔌', name: 'Integrations' },
];

/**
 * Where the studio's control room went. Its tabs were addresses (`?tab=data`,
 * and the API's own links say `/settings?tab=close` and `?tab=data`), so each
 * still opens the section that holds that work now.
 */
const MOVED: Readonly<Record<string, SectionKey>> = {
  overview: 'usage', productions: 'usage',
  people: 'team', activity: 'team',
  data: 'account', close: 'account',
  connections: 'integ', branding: 'general',
};

/** The section an address's `?tab=` opens: one of his keys, a control-room tab's new home, or General. */
export function sectionOf(tab: string | null | undefined): SectionKey {
  if (typeof tab !== 'string') return 'general';
  const own = SECTIONS.find((s) => s.key === tab);
  if (own !== undefined) return own.key;
  return MOVED[tab] ?? 'general';
}

/** His City list (General › Profile), with "Other" for anywhere else. */
export const CITIES = ['Mumbai', 'Delhi NCR', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune'] as const;
export const OTHER_CITY = 'Other';

/**
 * A stored city as his select shows it. A city on his list is chosen; any
 * other city is "Other" with the city kept beside it, so a person who wrote
 * "Jaipur" sees Jaipur, not a select that silently says Mumbai.
 */
export function cityChoice(city: string | null | undefined): { choice: string; other: string } {
  const c = (city ?? '').trim();
  if (c === '') return { choice: '', other: '' };
  const listed = CITIES.find((x) => x.toLowerCase() === c.toLowerCase());
  return listed === undefined ? { choice: OTHER_CITY, other: c } : { choice: listed, other: '' };
}

/** What a choice saves: the listed city, the typed one for "Other", or nothing. */
export function cityToSave(choice: string, other: string): string | null {
  if (choice === OTHER_CITY) return other.trim() === '' ? null : other.trim();
  return choice.trim() === '' ? null : choice;
}

/**
 * A meter as his Usage draws it: the whole percent, and "Almost full" past 85%.
 * A limit of nothing with nothing used is empty; with anything used, full.
 */
export function meterOf(used: number, limit: number): { percent: number; high: boolean } {
  const raw = limit <= 0 ? (used > 0 ? 100 : 0) : (used / limit) * 100;
  const percent = Math.min(100, Math.round(raw));
  return { percent, high: percent > 85 };
}

export interface NextInvoice { planName: string; cycle: Cycle; subtotalMinor: number; gstMinor: number; totalMinor: number; dueOn: string }

/**
 * His "Next invoice": the plan the studio will be charged for at the end of
 * this period, on its cycle (monthly or yearly, 0192), its GST and the total,
 * from the API's own prices. Null when nothing is due — not paying, already
 * set to end, or a plan with no price here (Student, Enterprise) — never a
 * made-up amount.
 */
export function nextInvoiceOf(usage: UsageAnswer, plans: readonly PlanCard[]): NextInvoice | null {
  if (!usage.paying || usage.cancelAtPeriodEnd || usage.currentPeriodEnd === null) return null;
  const key = usage.scheduledPlan?.key ?? usage.plan.key;
  const card = plans.find((p) => p.key === key);
  if (card === undefined) return null;
  const cycle: Cycle = usage.cycle ?? 'monthly';
  const price = cyclePrice(card, cycle);
  return { planName: card.name, cycle, subtotalMinor: price.minor, gstMinor: price.withGstMinor - price.minor, totalMinor: price.withGstMinor, dueOn: usage.currentPeriodEnd };
}

/** The letter in a member's round badge: the first letter of the name, or of the e-mail. */
export function initialOf(name: string | null, email: string): string {
  const s = (name ?? '').trim() || email.trim();
  return (s.charAt(0) || '?').toUpperCase();
}

/** "Chrome on Mac" from a browser's user agent; the raw string never reaches the page. */
export function deviceWords(userAgent: string | null): string {
  if (userAgent === null || userAgent.trim() === '') return 'A browser';
  const ua = userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac'
    : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null;
  if (browser === null && os === null) return 'A browser';
  if (browser === null) return `A browser on ${os ?? ''}`;
  return os === null ? browser : `${browser} on ${os}`;
}
