/**
 * NOBODY IN THE ADMIN PANEL SUSPENDS, REMOVES OR CHANGES THE SUPER ADMIN, OR
 * THEIR OWN ADMIN ACCOUNT (0210).
 *
 * Pinned, each against the database, and each refusal read back as no change:
 *   - an admin with the Users module (Support) and a team member given Users
 *     are each refused when they suspend the super admin, by every route that
 *     suspends, and when they edit the super admin's account; a person who is
 *     not an admin is still suspended;
 *   - a team member given Settings cannot change their own role, nor the
 *     super admin's, nor remove the super admin;
 *   - the same refusal holds at the row, for a writer that skips the
 *     functions inside a request, and leaves the owner's own maintenance alone;
 *   - a team member's sidebar figures are their own sections' only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const SUPER = 'The super admin cannot be suspended, removed or changed from the admin panel.';
const SELF = 'You cannot suspend, remove or change your own admin account.';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', helper: '', member: '', keeper: '', person: '', spare: '' };
type Who = keyof typeof ids;
const as = (k: Who, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

/** What a refusal must leave as it was: the account, its admin role and its live sessions. */
async function stateOf(id: string): Promise<string> {
  const [r] = await owner<{ s: string }[]>`
    select concat_ws('|', email, coalesce(display_name, ''), is_platform_admin::text, coalesce(admin_role, ''), (disabled_at is null)::text,
      (select count(*) from sessions s where s.user_id = u.id and s.revoked_at is null)::text) as s
    from users u where id = ${id}::uuid`;
  return r?.s ?? 'missing';
}

const TEAM = (email: string, sections: string[]) => owner`
  insert into cms_team_profiles (email, role_title, sections, kyc_status, work_days, work_from, work_to, work_mode, salary_minor, payday, created_by, updated_by)
  values (${email}, 'Support desk', ${sections}, 'pending', ${['Mon']}, '10:00', '18:00', 'Office', 0, '1st', ${ids.boss}::uuid, ${ids.boss}::uuid)`;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@protect.test', 'Boss', true) returning id`);
  ids.spare = await one(owner`insert into users (email, display_name, is_platform_admin) values ('spare@protect.test', 'Spare', true) returning id`);
  ids.helper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('helper@protect.test', 'Helper', true, 'support') returning id`);
  ids.member = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('member@protect.test', 'Member', true, 'team') returning id`);
  ids.keeper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('keeper@protect.test', 'Keeper', true, 'team') returning id`);
  ids.person = await one(owner`insert into users (email, display_name) values ('person@protect.test', 'Person') returning id`);
  await TEAM('member@protect.test', ['users']);
  await TEAM('keeper@protect.test', ['settings']);
  for (const k of Object.keys(ids) as Who[]) await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids[k]}::uuid, ${k === 'person' ? 'designer' : 'admin'})`;
  await owner`insert into sessions (user_id, org_id, secret_hash, expires_at) values (${ids.boss}::uuid, ${HOME}::uuid, repeat('ab', 32), now() + interval '1 day')`;
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the super admin is kept', () => {
  it('an admin with Users and a team member given Users are refused when they suspend the super admin, by every route that suspends', async () => {
    const before = await stateOf(ids.boss);
    expect(before).toBe('boss@protect.test|Boss|true|super_admin|true|1');
    for (const who of ['helper', 'member'] as const) {
      const tries = [
        ['/v1/admin/cms/users/bulk', { ids: [ids.boss], action: 'suspend', reason: 'Testing the guard' }],
        [`/v1/admin/cms/users/${ids.boss}/suspend`, { reason: 'Testing the guard' }],
        [`/v1/admin/people/${ids.boss}/disable`, { reason: 'Testing the guard' }],
      ] as const;
      for (const [url, body] of tries) {
        const r = await as(who, 'POST', url, body);
        // A team member given Users does not have the old console at all: the gate says so first.
        if (who === 'member' && url.startsWith('/v1/admin/people/')) {
          expect([r.statusCode, r.json()], url).toEqual([403, { error: 'This section is not part of your access.' }]);
        } else {
          expect([r.statusCode, r.json()], `${who} ${url}`).toEqual([403, { error: SUPER }]);
        }
        expect(await stateOf(ids.boss), `${who} ${url}`).toBe(before);
      }
    }
  });

  it('a bulk suspend that names the super admin among others changes nobody', async () => {
    const person = await stateOf(ids.person);
    const r = await as('helper', 'POST', '/v1/admin/cms/users/bulk', { ids: [ids.person, ids.boss], action: 'suspend', reason: 'Testing the guard' });
    expect([r.statusCode, r.json()]).toEqual([403, { error: SUPER }]);
    expect(await stateOf(ids.person)).toBe(person);
  });

  it('a person who is not an admin is still suspended, and reactivated', async () => {
    const r = await as('member', 'POST', '/v1/admin/cms/users/bulk', { ids: [ids.person], action: 'suspend', reason: 'Chargeback report' });
    expect(r.statusCode, r.body).toBe(200);
    expect(await stateOf(ids.person)).toBe('person@protect.test|Person|false||false|0');
    const back = await as('helper', 'POST', `/v1/admin/cms/users/${ids.person}/activate`, {});
    expect(back.statusCode, back.body).toBe(200);
    expect(await stateOf(ids.person)).toBe('person@protect.test|Person|false||true|0');
  });

  it('nobody else edits the super admin’s account; an admin still edits their own', async () => {
    const before = await stateOf(ids.boss);
    for (const who of ['helper', 'member'] as const) {
      const r = await as(who, 'PATCH', `/v1/admin/cms/users/${ids.boss}`, { email: 'taken@protect.test', name: 'Someone else' });
      expect([r.statusCode, r.json()], who).toEqual([403, { error: SUPER }]);
      expect(await stateOf(ids.boss), who).toBe(before);
    }
    const own = await as('helper', 'PATCH', `/v1/admin/cms/users/${ids.helper}`, { name: 'Helper Desk' });
    expect(own.statusCode, own.body).toBe(200);
    expect(await stateOf(ids.helper)).toBe('helper@protect.test|Helper Desk|true|support|true|0');
  });

  it('a team member given Settings cannot change their own role, the super admin’s, or remove the super admin', async () => {
    const mine = await stateOf(ids.keeper);
    const own = await as('keeper', 'POST', '/v1/admin/cms/admins', { email: 'keeper@protect.test', role: 'Support' });
    expect([own.statusCode, own.json()]).toEqual([403, { error: SELF }]);
    expect(await stateOf(ids.keeper)).toBe(mine);

    const boss = await stateOf(ids.boss);
    const demote = await as('keeper', 'POST', '/v1/admin/cms/admins', { email: 'boss@protect.test', role: 'Support' });
    expect([demote.statusCode, demote.json()]).toEqual([400, { error: 'Super admins cannot be changed here.' }]);
    const remove = await app.inject({
      method: 'DELETE', url: `/v1/admin/cms/admins/${encodeURIComponent('boss@protect.test')}`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids.keeper })}`, 'x-org-id': HOME },
    });
    expect([remove.statusCode, remove.json()]).toEqual([400, { error: 'Super admins cannot be removed here.' }]);
    expect(await stateOf(ids.boss)).toBe(boss);
  });

  it('holds at the row for a writer inside a request, and leaves the owner’s maintenance alone', async () => {
    const boss = await stateOf(ids.boss);
    const inRequest = (actor: string, run: (sql: postgres.TransactionSql) => Promise<unknown>) => owner.begin(async (sql) => {
      await sql`select set_config('app.current_user', ${actor}, true)`;
      await run(sql);
    });
    for (const [label, write] of [
      ['suspend', (sql: postgres.TransactionSql) => sql`update users set disabled_at = now() where id = ${ids.boss}::uuid`],
      ['demote', (sql: postgres.TransactionSql) => sql`update users set is_platform_admin = false where id = ${ids.boss}::uuid`],
      ['change role', (sql: postgres.TransactionSql) => sql`update users set admin_role = 'support' where id = ${ids.boss}::uuid`],
      ['delete', (sql: postgres.TransactionSql) => sql`delete from users where id = ${ids.boss}::uuid`],
    ] as const) {
      await expect(inRequest(ids.helper, write), label).rejects.toThrow(SUPER);
      expect(await stateOf(ids.boss), label).toBe(boss);
    }
    // One's own account, at the row.
    await expect(inRequest(ids.helper, (sql) => sql`update users set admin_role = 'finance' where id = ${ids.helper}::uuid`)).rejects.toThrow(SELF);
    await expect(inRequest(ids.helper, (sql) => sql`update users set disabled_at = now() where id = ${ids.helper}::uuid`)).rejects.toThrow(SELF);
    expect(await stateOf(ids.helper)).toBe('helper@protect.test|Helper Desk|true|support|true|0');
    // The owner, with no acting user, still can: a super admin is retired by whoever runs the database.
    await owner`update users set is_platform_admin = false where id = ${ids.spare}::uuid`;
    expect(await stateOf(ids.spare)).toBe('spare@protect.test|Spare|false||true|0');
  });
});

describe('a team member’s sidebar figures', () => {
  it('are their own sections’ only', async () => {
    const all = (await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> };
    const mine = (await as('member', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> };
    expect(Object.keys(all.counts).length).toBeGreaterThan(10);
    expect(all.counts['users']).toBeDefined();
    expect(all.counts['team']).toBeDefined();
    expect(Object.keys(mine.counts)).toEqual(['users']);
    expect(mine.counts['users']).toBe(all.counts['users']);
  });
});
