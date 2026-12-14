/**
 * SIR'S 14 DECEMBER SUBSCRIPTIONS (0208; routes/cms-subscriptions.ts).
 *
 * Pinned, each against rows written as billing leaves them:
 *   - a studio is listed while it is on a plan (paid, granted or a trial) or
 *     has ever paid for one; a trial that ran out unpaid, and sample data,
 *     are not, and count as Free;
 *   - its status is billing/state.ts's reading, without moving the row: a
 *     cancelled plan whose period has passed reads Expired;
 *   - its amount is its last plan invoice's, and its purchases are New,
 *     Change of plan, Renewal, and the add-on its payment was for;
 *   - its seats are its plan's plus the seats it bought that are running now,
 *     and the sidebar counts Razorpay-paying studios only;
 *   - an admin whose role lacks Commerce is refused, by the server.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const PAYS = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';
const TRIAL = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e3e3';
const LAPSED = 'e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e4e4';
const ENDED = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const SAMPLE = 'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e6e6';
const OVERDUE = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const GRANTED = 'e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e8e8';
const DAY = 86_400_000;

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', helper: '', payer: '' };
const as = (k: 'boss' | 'helper', url: string) => app.inject({
  method: 'GET', url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const ago = (days: number): Date => new Date(Date.now() - days * DAY);

interface Member {
  id: string; name: string; plan: string; status: string; paidBy: string; amountMinor: number | null; amountDays: number | null;
  owner: { name: string; email: string } | null; team: { name: string; role: string }[];
  boughtSeats: number; boughtViewers: number; seats: number | null; used: number; invited: number;
}
interface Purchase { number: string; orgId: string; kind: string; plan: string | null; item: string | null; subtotalMinor: number; gstMinor: number; totalMinor: number }
interface Subs { members: Member[]; purchases: Purchase[]; plans: { key: string; name: string; seats: number | null }[]; free: number; students: number; starterSeats: number | null }

let seq = 0;
/** A plan invoice, or one for an item, written as billing/invoice.ts writes it: 18% inside Maharashtra. */
async function invoice(org: string, at: Date, what: { plan: string } | { item: string; payment: string }, subtotal: number): Promise<void> {
  seq += 1;
  const half = Math.round(subtotal * 0.09);
  await owner`insert into invoices (org_id, number, plan, item, period_start, period_end, subtotal_minor, cgst_minor, sgst_minor, igst_minor, total_minor,
      bill_to_name, place_of_supply, supplier_name, supplier_gstin, supplier_state, razorpay_payment_id, issued_at)
    values (${org}, ${`CAI/2026-27/${String(seq).padStart(4, '0')}`}, ${'plan' in what ? what.plan : null}, ${'item' in what ? what.item : null},
      ${at}, ${new Date(at.getTime() + 30 * DAY)}, ${subtotal}, ${half}, ${half}, 0, ${subtotal + 2 * half},
      'Lantern Pictures LLP', '27', 'Costume AI Studio Pvt Ltd', '27AAACC1234F1Z5', '27', ${'payment' in what ? what.payment : `pay_plan${seq}`}, ${at})`;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name, source) values
    (${HOME}, ${HOME}, 'Platform Home', 'user'), (${PAYS}, ${PAYS}, 'Lantern Pictures', 'user'), (${TRIAL}, ${TRIAL}, 'Kite Films', 'user'),
    (${LAPSED}, ${LAPSED}, 'Quiet Trial', 'user'), (${ENDED}, ${ENDED}, 'Old Payer', 'user'), (${SAMPLE}, ${SAMPLE}, 'Sample House', 'demo'),
    (${OVERDUE}, ${OVERDUE}, 'Late Studio', 'user'), (${GRANTED}, ${GRANTED}, 'Granted Studio', 'user')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@subs.test', 'Boss', true) returning id`);
  ids.helper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('helper@subs.test', 'Helper', true, 'support') returning id`);
  ids.payer = await one(owner`insert into users (email, display_name) values ('vesna@lantern.test', 'Vesna') returning id`);
  const d1 = await one(owner`insert into users (email, display_name) values ('d1@lantern.test', 'Dragutin') returning id`);
  const d2 = await one(owner`insert into users (email, display_name) values ('d2@lantern.test', 'Milos') returning id`);
  const v1 = await one(owner`insert into users (email, display_name) values ('v1@lantern.test', 'Viewer One') returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.boss}, 'owner'), (${HOME}, ${ids.helper}, 'admin'),
    (${PAYS}, ${ids.payer}, 'owner'), (${PAYS}, ${d1}, 'designer'), (${PAYS}, ${d2}, 'designer'), (${PAYS}, ${v1}, 'viewer')`;

  // Lantern pays Razorpay for Production House monthly: Studio first, then a change, then a renewal; and a designer seat running now.
  await owner`update subscriptions set plan = 'platinum', status = 'active', trial_ends_at = null, razorpay_subscription_id = 'sub_lantern1',
    current_period_start = ${ago(1)}, current_period_end = ${new Date(Date.now() + 29 * DAY)}, billing_cycle = 'monthly' where org_id = ${PAYS}`;
  await invoice(PAYS, ago(70), { plan: 'plus' }, 149900);
  await invoice(PAYS, ago(40), { plan: 'platinum' }, 799900);
  await invoice(PAYS, ago(1), { plan: 'platinum' }, 799900);
  const po = await one(owner`insert into payment_orders (org_id, user_id, purpose, amount_minor, subtotal_minor, currency, razorpay_order_id, status,
      razorpay_payment_id, paid_at, extra_key, cycle)
    values (${PAYS}, ${ids.payer}, 'addon', 35282, 29900, 'INR', 'order_seat1', 'paid', 'pay_seat1', ${ago(5)}, 'designer_seat', 'monthly') returning id`);
  await owner`insert into org_addons (org_id, extra_key, storage_gb, seats, viewers, cycle, starts_at, ends_at, payment_order_id)
    values (${PAYS}, 'designer_seat', 0, 1, 0, 'monthly', ${ago(5)}, ${new Date(Date.now() + 25 * DAY)}, ${po})`;
  await invoice(PAYS, ago(5), { item: 'Designer seat, one month', payment: 'pay_seat1' }, 29900);

  // Kite is on its trial; Quiet's ran out and nobody came back; Old Payer cancelled and the period passed; Sample is sample data.
  await owner`update subscriptions set trial_ends_at = ${ago(-10)} where org_id = ${TRIAL}`;
  await owner`update subscriptions set trial_ends_at = ${ago(3)} where org_id = ${LAPSED}`;
  await owner`update subscriptions set plan = 'plus', status = 'active', trial_ends_at = null, razorpay_subscription_id = 'sub_old1', cancel_at_period_end = true,
    current_period_start = ${ago(40)}, current_period_end = ${ago(10)}, billing_cycle = 'monthly' where org_id = ${ENDED}`;
  await invoice(ENDED, ago(40), { plan: 'plus' }, 149900);
  await owner`update subscriptions set plan = 'platinum', status = 'active', trial_ends_at = null where org_id = ${SAMPLE}`;
  await owner`update subscriptions set plan = 'plus', status = 'past_due', trial_ends_at = null, razorpay_subscription_id = 'sub_late1',
    current_period_start = ${ago(31)}, current_period_end = ${ago(1)}, billing_cycle = 'monthly' where org_id = ${OVERDUE}`;
  await invoice(OVERDUE, ago(31), { plan: 'plus' }, 149900);
  await owner`update subscriptions set plan = 'platinum', status = 'active', trial_ends_at = null where org_id = ${GRANTED}`;
  // Platform Home is on Starter and never paid.
  await owner`update subscriptions set plan = 'starter', status = 'active', trial_ends_at = null where org_id = ${HOME}`;
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('sir’s Subscriptions page', () => {
  let subs: Subs;
  const member = (id: string): Member | undefined => subs.members.find((m) => m.id === id);

  it('lists the studios on a plan or that paid for one, and no trial that ran out or sample data', async () => {
    const r = await as('boss', '/v1/admin/cms/subscriptions');
    expect(r.statusCode, r.body).toBe(200);
    subs = r.json() as Subs;
    expect(subs.members.map((m) => m.id).sort()).toEqual([PAYS, TRIAL, ENDED, OVERDUE, GRANTED].sort());
    // Free: Platform Home on Starter, Quiet's lapsed trial, and Old Payer whose plan ended. Sample House is not counted at all.
    expect(subs.free).toBe(3);
  });

  it('reads each status as billing does, without moving the row', async () => {
    expect([PAYS, TRIAL, ENDED, OVERDUE, GRANTED].map((id) => [member(id)?.status, member(id)?.paidBy])).toEqual([
      ['Active', 'Razorpay'], ['Trial', 'Trial'], ['Expired', 'Nobody now'], ['Past due', 'Razorpay'], ['Active', 'Granted'],
    ]);
    const [row] = await owner<{ plan: string; status: string }[]>`select plan, status from subscriptions where org_id = ${ENDED}`;
    expect(row).toEqual({ plan: 'plus', status: 'active' });
  });

  it('gives the amount of the last plan invoice, and names each purchase', async () => {
    const lantern = member(PAYS);
    expect([lantern?.amountMinor, lantern?.amountDays, lantern?.owner?.email]).toEqual([799900, 30, 'vesna@lantern.test']);
    expect(member(GRANTED)?.amountMinor).toBeNull();
    const kinds = subs.purchases.filter((p) => p.orgId === PAYS).map((p) => [p.kind, p.plan ?? p.item, p.subtotalMinor, p.gstMinor, p.totalMinor]);
    expect(kinds).toEqual([
      ['Renewal', 'platinum', 799900, 143982, 943882],
      ['Add-on', 'Designer seat, one month', 29900, 5382, 35282],
      ['Change of plan', 'platinum', 799900, 143982, 943882],
      ['New', 'plus', 149900, 26982, 176882],
    ]);
  });

  it('counts seats as billing does: the plan’s, the ones bought and running, and a viewer in a team seat', async () => {
    const lantern = member(PAYS);
    // Production House gives 25; one designer seat bought; owner and two designers, and the viewer with no viewer seat.
    expect([lantern?.seats, lantern?.boughtSeats, lantern?.used, lantern?.team.length]).toEqual([26, 1, 4, 4]);
    expect(member(GRANTED)?.seats).toBe(25);
    expect(member(ENDED)?.seats).toBe(subs.starterSeats);
    expect(subs.plans.find((p) => p.key === 'plus')?.seats).toBe(5);
  });

  it('counts Razorpay-paying studios beside the sidebar item', async () => {
    const r = await as('boss', '/v1/admin/cms/counts');
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { counts: Record<string, number> }).counts['subs']).toBe(2);
  });

  it('refuses an admin whose role lacks Commerce, at the server', async () => {
    const r = await as('helper', '/v1/admin/cms/subscriptions');
    expect([r.statusCode, r.json()]).toEqual([403, { error: 'Your admin role does not include Commerce.' }]);
  });
});
