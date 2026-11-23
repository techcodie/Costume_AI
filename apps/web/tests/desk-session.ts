/**
 * A WORKSHOP AND ITS DESK FOR A TEST — shared by the Tailor Network specs that
 * need both sides (moved here from tailor-desk.spec.ts, unchanged).
 *
 * `workshopIn` seeds a fresh org with one workshop and signs the member in on
 * the given context. `setupDesk` opens that workshop's desk in a SECOND browser
 * context with its session set directly: the way in through a link is
 * throttled for the whole endpoint (routes/tailor-enter.ts), so only the tests
 * about the link itself go through it — see the head of tailor-desk.spec.ts.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';

import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { JWT_SECRET, OWNER_URL, WEB_BASE, seedOrg, useSession, type Seeded } from './fixtures';

export async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

export interface Workshop { org: Seeded; vendorId: string; vendorName: string }
export interface Desk extends Workshop { shopContext: BrowserContext; shop: Page }

/** A workshop in a fresh org, and a member's session for that org on `context`. */
export async function workshopIn(context: BrowserContext, label: string): Promise<Workshop> {
  const org = await seedOrg(label);
  await useSession(context, org);
  const vendorId = randomUUID();
  const vendorName = `Needle Row ${label}`;
  await withSql((sql) => sql`insert into vendors (id, org_id, name, city, phone, created_by)
    values (${vendorId}, ${org.orgId}, ${vendorName}, 'Mumbai', '+91 98200 11111', ${org.userId}::uuid)`);
  return { org, vendorId, vendorName };
}

/** The workshop's desk in a second browser, its session set directly — see the head of this file. */
export async function setupDesk(browser: Browser, context: BrowserContext, label: string): Promise<Desk> {
  return deskFor(browser, await workshopIn(context, label));
}

/**
 * The desk of a workshop that already exists, in its own browser — for a
 * journey (tests/journeys/) whose org was made by the journey itself.
 */
export async function deskFor(browser: Browser, w: Workshop): Promise<Desk> {
  const linkId = await withSql(async (sql) => {
    const [l] = await sql<{ id: string }[]>`insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
      values (${w.org.orgId}, ${w.vendorId}, ${createHash('sha256').update(randomUUID()).digest('hex')}, 'Set by the test', ${w.org.userId}::uuid)
      returning id`;
    return l?.id ?? '';
  });
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({
    sub: `vendor:${linkId}`, kind: 'vendor', orgId: w.org.orgId, vendorId: w.vendorId, linkId, iat: now, exp: now + 2 * 60 * 60,
  })}`;
  const token = `${data}.${createHmac('sha256', JWT_SECRET).update(data).digest('base64url')}`;
  const shopContext = await browser.newContext();
  await shopContext.addCookies([
    { name: 'costume_tailor', value: token, domain: new URL(WEB_BASE).hostname, path: '/', httpOnly: true, sameSite: 'Strict' },
  ]);
  const shop = await shopContext.newPage();
  await shop.goto('/tailor');
  await expect(shop.getByTestId('desk-name')).toHaveText(w.vendorName);
  return { ...w, shopContext, shop };
}

/**
 * A request to the workshop, written as the API writes one, with its first
 * message. `dueOn` is a `YYYY-MM-DD` day; `localDay` makes one relative to the
 * test machine's own date, which is the browser's too (no `timezoneId` is set).
 */
export async function insertRequest(w: Workshop, r: {
  subject: string; status: 'new' | 'in_progress' | 'quoted' | 'done'; dueOn: string | null; budgetMinor?: number;
  quantity?: number; note?: string;
  /** Another production of the same org; the org's own when left out. */
  projectId?: string;
}): Promise<string> {
  return withSql(async (sql) => {
    const [row] = await sql<{ id: string }[]>`
      insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, note, status, due_on, quantity, budget_minor, currency, created_by)
      values (${w.org.orgId}, ${r.projectId ?? w.org.projectId}, ${w.vendorId}, 'manual', ${r.subject}, ${r.note ?? null}, ${r.status}, ${r.dueOn}::date,
        ${r.quantity ?? null}, ${r.budgetMinor ?? null}, ${r.budgetMinor === undefined ? null : 'INR'}, ${w.org.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the request insert returned no row');
    await sql`insert into tailor_request_messages (org_id, request_id, body, author_user_id)
      values (${w.org.orgId}, ${row.id}, ${`About: ${r.subject}`}, ${w.org.userId}::uuid)`;
    return row.id;
  });
}

/** The test machine's date `offset` days from today, as `YYYY-MM-DD`. */
export function localDay(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
