/**
 * SIR'S 14 DECEMBER TEAM MANAGEMENT (0209; routes/cms-team.ts).
 *
 * Pinned, each against the database:
 *   - Team management is the super admin's alone, refused by the server to
 *     any other admin role;
 *   - adding a member invites them as a team member with exactly the sections
 *     picked, keeps only the last four digits of their Aadhaar, and is audited;
 *     a mistake comes back as sir's sentence;
 *   - A TEAM MEMBER OPENS THEIR SECTIONS AND NOTHING ELSE, at the server: a
 *     route of a section they have answers, a route of one they do not is
 *     refused, and so is the old console and Team management itself; a CMS
 *     function reached without the gate refuses them too.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', helper: '', member: '' };
const as = (k: keyof typeof ids, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

const PROFILE = {
  roleTitle: 'Customer support lead', mobile: '9000011201', sections: ['orders', 'users'], kyc: 'pending', pan: 'bcdrd2345l',
  aadhaar: '3456 7890 1234', line1: '12, Shivaji Chowk', line2: '', city: 'Kalyan', state: 'Maharashtra', pin: '421301', stay: 'With family',
  altPhone: '', emergencyName: 'Meena Deshmukh', emergencyPhone: '9000011203', days: ['Sat', 'Mon', 'Tue'], from: '11:00', to: '20:00',
  brk: '14:00 to 14:45', mode: 'Remote', place: 'Remote', salary: 28000, payday: '1st',
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@team.test', 'Boss', true) returning id`);
  ids.helper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('helper@team.test', 'Helper', true, 'support') returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.boss}, 'owner'), (${HOME}, ${ids.helper}, 'admin')`;
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('sir’s Team management', () => {
  it('is the super admin’s alone', async () => {
    for (const [method, url] of [['GET', '/v1/admin/cms/team'], ['POST', '/v1/admin/cms/team']] as const) {
      const r = await as('helper', method, url, method === 'POST' ? { email: 'x@team.test', name: 'X', profile: PROFILE } : undefined);
      expect([r.statusCode, r.json()]).toEqual([403, { error: 'Team management is for the super admin.' }]);
    }
    const r = await as('boss', 'GET', '/v1/admin/cms/team');
    expect(r.statusCode, r.body).toBe(200);
    const v = r.json() as { members: { email: string; role: string }[]; sections: { key: string; opens: boolean }[] };
    expect(v.members.map((m) => [m.email, m.role])).toEqual([['boss@team.test', 'Super admin'], ['helper@team.test', 'Support']]);
    expect(v.sections.find((s) => s.key === 'orders')?.opens).toBe(true);
    // His Influencers pages are built (0212), so the section has routes behind it and opens them.
    expect(v.sections.find((s) => s.key === 'infl')?.opens).toBe(true);
    // A section with nothing behind it yet opens nothing: one added here with no route, then removed.
    await owner`insert into cms_sections (key, label, grp, position) values ('zznoroute', 'Nothing built yet', 'Site', 999)`;
    try {
      const w = (await as('boss', 'GET', '/v1/admin/cms/team')).json() as { sections: { key: string; opens: boolean }[] };
      expect(w.sections.find((s) => s.key === 'zznoroute')?.opens).toBe(false);
    } finally {
      await owner`delete from cms_sections where key = 'zznoroute'`;
    }
    const counts = (await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> };
    expect(counts.counts['team']).toBe(2);
  });

  it('adds a member: invited as a team member with the sections picked, the Aadhaar cut to its last four, audited', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/team', { email: 'Rahul@Team.test', name: 'Rahul Deshmukh', profile: PROFILE });
    expect([r.statusCode, (r.json() as { result: string }).result]).toEqual([201, 'invited']);
    const [inv] = await owner<{ role: string }[]>`select role from cms_admin_invites where email = 'rahul@team.test'`;
    expect(inv?.role).toBe('team');
    const [p] = await owner<{ sections: string[]; aadhaar: string; pan: string; days: string[]; salary: string }[]>`
      select sections, aadhaar_last4 as aadhaar, pan, work_days as days, salary_minor::text as salary from cms_team_profiles where email = 'rahul@team.test'`;
    expect(p).toEqual({ sections: ['orders', 'users'], aadhaar: '1234', pan: 'BCDRD2345L', days: ['Mon', 'Tue', 'Sat'], salary: '2800000' });
    const [a] = await owner<{ n: number }[]>`select count(*)::int as n from admin_audit where action = 'team.add' and target_id = 'rahul@team.test'`;
    expect(a?.n).toBe(1);
  });

  it('says what is wrong in sir’s words', async () => {
    const bad = async (profile: Record<string, unknown>) => (await as('boss', 'POST', '/v1/admin/cms/team', { email: 'z@team.test', name: 'Z', profile: { ...PROFILE, ...profile } })).json();
    expect(await bad({ pan: 'NOTAPAN' })).toEqual({ error: 'PAN looks like ABCDE1234F' });
    expect(await bad({ aadhaar: '1234 5678' })).toEqual({ error: 'Aadhaar number must be 12 digits' });
    expect(await bad({ sections: [] })).toEqual({ error: 'Pick at least one section they can open' });
    expect(await bad({ sections: ['orders', 'nowhere'] })).toEqual({ error: 'There is no section called nowhere.' });
    expect(await bad({ kyc: 'verified', pan: '' })).toEqual({ error: 'Add the PAN and the Aadhaar number before marking KYC verified' });
  });

  it('a team member opens their sections and nothing else, at the server', async () => {
    // Rahul accepts: his account is made from the invitation, as a team member.
    ids.member = await one(owner`insert into users (email, display_name) values ('rahul@team.test', 'Rahul Deshmukh') returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.member}, 'viewer')`;
    const [u] = await owner<{ role: string }[]>`select admin_role as role from users where id = ${ids.member}`;
    expect(u?.role).toBe('team');
    const me = (await as('member', 'GET', '/v1/admin/cms/me')).json() as { role: string; sections: string[] };
    expect([me.role, me.sections]).toEqual(['Team member', ['orders', 'users']]);
    expect((await as('member', 'GET', '/v1/admin/cms/orders')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/admin/cms/users')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/admin/cms/counts')).statusCode).toBe(200);
    for (const url of ['/v1/admin/cms/subscriptions', '/v1/admin/cms/shop', '/v1/admin/cms/settings', '/v1/admin/orgs', '/v1/admin/cms/team']) {
      const r = await as('member', 'GET', url);
      expect([url, r.statusCode, r.json()]).toEqual([url, 403, { error: 'This section is not part of your access.' }]);
    }
  });

  it('a CMS function reached without the gate refuses a team member', async () => {
    const reached = owner.begin(async (sql) => {
      await sql`select set_config('app.current_user', ${ids.member}, true)`;
      return sql`select app.cms_orders()`;
    });
    await expect(reached).rejects.toThrow('This section is not part of your access.');
  });

  it('moves their access when the super admin changes it', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/team', { email: 'rahul@team.test', name: 'Rahul Deshmukh', profile: { ...PROFILE, aadhaar: '', sections: ['subs'] } });
    expect([r.statusCode, r.json()]).toEqual([200, { result: 'saved' }]);
    expect((await as('member', 'GET', '/v1/admin/cms/subscriptions')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/admin/cms/orders')).statusCode).toBe(403);
    // A blank Aadhaar keeps the last four already held.
    const [p] = await owner<{ aadhaar: string }[]>`select aadhaar_last4 as aadhaar from cms_team_profiles where email = 'rahul@team.test'`;
    expect(p?.aadhaar).toBe('1234');
  });
});
