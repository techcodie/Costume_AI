/**
 * What the payments specs (payments-*.spec.ts, 0192) share: switching payments
 * on for the platform (the company's GST details and the three policies, as
 * plans-billing.spec.ts does), a studio whose seeded member is its owner, and
 * a billing profile so an invoice can be made out.
 *
 * The platform settings are shared by every organisation in this database,
 * so a spec that turns payments on turns them off again in afterAll; the
 * suite runs on one worker.
 */
import { expect, type Page } from '@playwright/test';

import { seedOrg, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const COMPANY = {
  'company.legalName': 'Costume AI Studio Pvt Ltd',
  'company.gstin': '27AAACC1234F1Z5',
  'company.state': '27',
  'company.address': '12 Film City Road, Mumbai 400065',
} as const;
const POLICIES = ['legal.terms', 'legal.privacy', 'legal.refunds'] as const;

export async function setPayments(on: boolean): Promise<void> {
  await withOwner(async (sql) => {
    for (const [key, value] of Object.entries(COMPANY)) await sql`update platform_settings set value = ${on ? sql.json(value) : null} where key = ${key}`;
    for (const key of POLICIES) await sql`update platform_settings set value = ${on ? sql.json(`The ${key} text.`) : null} where key = ${key}`;
  });
}

/** A fresh studio whose member is its owner: only an owner or an admin may pay for it. */
export async function ownedOrg(label: string): Promise<Seeded> {
  const seeded = await seedOrg(label);
  await withOwner((sql) => sql`update memberships set role = 'owner' where org_id = ${seeded.orgId} and user_id = ${seeded.userId}`);
  return seeded;
}

/** The billing profile an invoice is made out to, through the API as the page would save it. */
export async function saveBillingProfile(page: Page): Promise<void> {
  const r = await page.request.put('/api/billing/profile', {
    data: { legalName: 'Lantern Lane Pictures LLP', addressLine1: '4 Carter Road', city: 'Mumbai', state: '27', pin: '400050' },
  });
  expect(r.status(), await r.text()).toBe(200);
}

export { withOwner };
