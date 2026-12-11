import { describe, expect, it } from 'vitest';

import type { PlanCard, UsageAnswer } from '../lib/plans';
import { CITIES, OTHER_CITY, SECTIONS, cityChoice, cityToSave, deviceWords, initialOf, meterOf, nextInvoiceOf, sectionOf } from '../lib/settings-studio';

describe('his eight sections', () => {
  it('are his, in his order', () => {
    expect(SECTIONS.map((s) => s.name)).toEqual(['General', 'Account', 'Plan & billing', 'Usage', 'Team', 'Privacy', 'Notifications', 'Integrations']);
    expect(new Set(SECTIONS.map((s) => s.key)).size).toBe(SECTIONS.length);
  });
  it('an address opens its own section, and nothing at all opens General', () => {
    for (const s of SECTIONS) expect(sectionOf(s.key)).toBe(s.key);
    expect(sectionOf(null)).toBe('general');
    expect(sectionOf(undefined)).toBe('general');
    expect(sectionOf('nonsense')).toBe('general');
  });
  it('every tab of the old control room opens the section that holds its work now, the API’s own links included', () => {
    expect(sectionOf('close')).toBe('account');
    expect(sectionOf('data')).toBe('account');
    expect(sectionOf('people')).toBe('team');
    expect(sectionOf('activity')).toBe('team');
    expect(sectionOf('overview')).toBe('usage');
    expect(sectionOf('productions')).toBe('usage');
    expect(sectionOf('connections')).toBe('integ');
    expect(sectionOf('branding')).toBe('general');
  });
});

describe('his city list', () => {
  it('a listed city is chosen, whatever its case', () => {
    expect(cityChoice('Pune')).toEqual({ choice: 'Pune', other: '' });
    expect(cityChoice('  delhi ncr ')).toEqual({ choice: 'Delhi NCR', other: '' });
  });
  it('any other city is Other, with the city kept beside it rather than lost', () => {
    expect(cityChoice('Jaipur')).toEqual({ choice: OTHER_CITY, other: 'Jaipur' });
    expect(CITIES).not.toContain(OTHER_CITY);
  });
  it('no city is no choice, never his first one', () => {
    expect(cityChoice(null)).toEqual({ choice: '', other: '' });
    expect(cityChoice('   ')).toEqual({ choice: '', other: '' });
  });
  it('saves the listed city, the typed one for Other, and nothing for nothing — never the word Other', () => {
    expect(cityToSave('Mumbai', 'ignored')).toBe('Mumbai');
    expect(cityToSave(OTHER_CITY, '  Jaipur ')).toBe('Jaipur');
    expect(cityToSave(OTHER_CITY, '  ')).toBeNull();
    expect(cityToSave('', '')).toBeNull();
  });
});

describe('a meter', () => {
  it('is the whole percent, and almost full past 85', () => {
    expect(meterOf(30, 150)).toEqual({ percent: 20, high: false });
    expect(meterOf(86, 100)).toEqual({ percent: 86, high: true });
    expect(meterOf(85, 100)).toEqual({ percent: 85, high: false });
  });
  it('never runs past full', () => {
    expect(meterOf(250, 100)).toEqual({ percent: 100, high: true });
  });
  it('a limit of nothing is empty with nothing used and full with anything used', () => {
    expect(meterOf(0, 0)).toEqual({ percent: 0, high: false });
    expect(meterOf(1, 0)).toEqual({ percent: 100, high: true });
  });
});

const PLANS: PlanCard[] = [
  {
    key: 'plus', name: 'Studio', badge: 'Most chosen', offered: true, monthlyMinor: 149900, yearlyMinor: 1499000, monthlyWithGstMinor: 176882, yearlyWithGstMinor: 1768820,
    priceInr: 1499, withGstMinor: 176882, limits: { storageGb: 20, generations: 30, credits: 150, scripts: null, productions: null, seats: 5 }, colour: '#111',
  },
  {
    key: 'gold', name: 'Gold', badge: null, offered: false, monthlyMinor: 299900, yearlyMinor: 2999000, monthlyWithGstMinor: 353882, yearlyWithGstMinor: 3538820,
    priceInr: 2999, withGstMinor: 353882, limits: { storageGb: 20, generations: 500, credits: 2500, scripts: 50, productions: 10, seats: null }, colour: '#222',
  },
];
const usage = (over: Partial<UsageAnswer>): UsageAnswer => ({
  plan: { key: 'plus', name: 'Studio', colour: '#111' }, status: 'active', readOnly: false, trialEndsAt: null, trialDaysLeft: null,
  currentPeriodEnd: '2026-12-22T00:00:00.000Z', cancelAtPeriodEnd: false, scheduledPlan: null, paying: true, cycle: 'monthly',
  limits: { storageGb: 20, generations: 30, credits: 150, scripts: null, productions: null, seats: 5, storageBytes: 20 * 1024 ** 3, addedStorageGb: 0, totalStorageBytes: 20 * 1024 ** 3 },
  seats: { allowed: 5, viewerSeats: 0, team: 1, viewers: 0, used: 1 }, creditsPerImage: 5,
  usage: { storageBytes: 0, generations: 0, credits: 0, scripts: 0, productions: 1, periodStart: '2026-11-22T00:00:00.000Z', periodEnd: '2026-12-22T00:00:00.000Z' },
  banner: null, payments: { offered: true, why: null }, ...over,
});

describe('the next invoice', () => {
  it('is this plan’s price, its GST and the total, due at the period’s end', () => {
    expect(nextInvoiceOf(usage({}), PLANS)).toEqual({ planName: 'Studio', cycle: 'monthly', subtotalMinor: 149900, gstMinor: 26982, totalMinor: 176882, dueOn: '2026-12-22T00:00:00.000Z' });
  });
  it('is the year’s price on a yearly plan, and the month’s before a cycle is known', () => {
    expect(nextInvoiceOf(usage({ cycle: 'yearly' }), PLANS)).toMatchObject({ cycle: 'yearly', subtotalMinor: 1499000, gstMinor: 269820, totalMinor: 1768820 });
    expect(nextInvoiceOf(usage({ cycle: null }), PLANS)).toMatchObject({ cycle: 'monthly', subtotalMinor: 149900 });
  });
  it('is the scheduled plan’s when the plan changes at the period’s end', () => {
    expect(nextInvoiceOf(usage({ plan: { key: 'gold', name: 'Gold', colour: '#222' }, scheduledPlan: { key: 'plus', name: 'Studio' } }), PLANS)?.planName).toBe('Studio');
  });
  it('is nothing when nothing is due: a trial, a plan set to end, or a plan with no price here', () => {
    expect(nextInvoiceOf(usage({ paying: false, status: 'trialing' }), PLANS)).toBeNull();
    expect(nextInvoiceOf(usage({ cancelAtPeriodEnd: true }), PLANS)).toBeNull();
    expect(nextInvoiceOf(usage({ plan: { key: 'enterprise', name: 'Enterprise', colour: '#000' } }), PLANS)).toBeNull();
    expect(nextInvoiceOf(usage({ currentPeriodEnd: null }), PLANS)).toBeNull();
  });
});

describe('small words', () => {
  it('a member’s badge letter is the name’s, else the e-mail’s', () => {
    expect(initialOf('kavya rao', 'k@x.in')).toBe('K');
    expect(initialOf(null, 'priya@studio.in')).toBe('P');
    expect(initialOf('  ', 'z@x.in')).toBe('Z');
  });
  it('a session names its browser and system, never the raw agent', () => {
    expect(deviceWords('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('Chrome on Mac');
    expect(deviceWords('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('Edge on Windows');
    expect(deviceWords('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
    expect(deviceWords(null)).toBe('A browser');
    expect(deviceWords('curl/8.0')).toBe('A browser');
  });
});
