/**
 * THE BOOTSTRAP OWNER, MADE BY THE DEPLOY'S MIGRATION STEP (packages/db/src/bootstrap.ts).
 *
 * On a fresh database the API refuses to start under production until the
 * AUTH_* identity names a user, an organisation, the user's membership of it
 * and a project in it. Pinned here:
 *   - on a fresh database all four rows are made, and the API's own boot check
 *     — run as the APPLICATION role inside the organisation's context, exactly
 *     as `verifyIdentity` runs it — then finds every one;
 *   - a second run makes nothing and fails nothing;
 *   - it never attaches the owner to somebody else's rows: an email already
 *     belonging to another user, a user id carrying another email, a project
 *     id in another organisation are each refused, and nothing is written;
 *   - an existing membership keeps its role.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

import { BootstrapRefused, ensureBootstrapIdentity, type BootstrapIdentity } from '../src/bootstrap.js';
import { migrate, resetSchema } from '../src/migrate.js';
import { APP_URL, OWNER_URL } from './db-url.js';

const IDENTITY: BootstrapIdentity = {
  email: 'owner@bootstrap.test',
  userId: 'b0075000-0000-4000-8000-000000000001',
  orgId: 'b0075000-0000-4000-8000-000000000002',
  projectId: 'b0075000-0000-4000-8000-000000000003',
  studioName: 'Vesna Studio',
  productionTitle: '',
};

let owner: postgres.Sql;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
}, 60_000);

afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

/** The API's boot check (apps/api/src/auth/boot.ts `verifyIdentity`), as the application role. */
async function bootCheck(id: BootstrapIdentity): Promise<Record<string, boolean>> {
  const app = postgres(APP_URL, { max: 1, onnotice: () => {} });
  try {
    const [row] = await app.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${id.orgId}, true)`;
      return tx<{ user_ok: boolean; org_ok: boolean; member_ok: boolean; project_ok: boolean }[]>`
        select
          exists (select 1 from users       where id = ${id.userId}::uuid)      as user_ok,
          exists (select 1 from orgs        where id = ${id.orgId}::uuid)       as org_ok,
          exists (select 1 from memberships where user_id = ${id.userId}::uuid
                                              and org_id = ${id.orgId}::uuid)   as member_ok,
          exists (select 1 from projects    where id = ${id.projectId}::uuid
                                              and org_id = ${id.orgId}::uuid)   as project_ok`;
    }) as unknown as { user_ok: boolean; org_ok: boolean; member_ok: boolean; project_ok: boolean }[];
    return { ...(row ?? {}) };
  } finally {
    await app.end({ timeout: 5 });
  }
}

describe('the bootstrap owner on a fresh database', () => {
  it('makes the organisation, the user, the owner membership and the first production, and the API boot check finds them', async () => {
    expect(await bootCheck(IDENTITY)).toEqual({ user_ok: false, org_ok: false, member_ok: false, project_ok: false });
    expect(await ensureBootstrapIdentity(OWNER_URL, IDENTITY)).toEqual(['organisation', 'user', 'membership', 'project']);
    expect(await bootCheck(IDENTITY)).toEqual({ user_ok: true, org_ok: true, member_ok: true, project_ok: true });

    const [org] = await owner<{ name: string }[]>`select name from orgs where id = ${IDENTITY.orgId}::uuid`;
    expect(org?.name).toBe('Vesna Studio');
    const [project] = await owner<{ title: string }[]>`select title from projects where id = ${IDENTITY.projectId}::uuid`;
    expect(project?.title).toBe('First production');
    const [member] = await owner<{ role: string }[]>`
      select role from memberships where org_id = ${IDENTITY.orgId}::uuid and user_id = ${IDENTITY.userId}::uuid`;
    expect(member?.role).toBe('owner');
  });

  it('makes nothing the second time, and fails nothing', async () => {
    expect(await ensureBootstrapIdentity(OWNER_URL, IDENTITY)).toEqual([]);
    const [n] = await owner<{ orgs: number; users: number }[]>`
      select (select count(*)::int from orgs) as orgs, (select count(*)::int from users where lower(email) = 'owner@bootstrap.test') as users`;
    expect(n).toEqual({ orgs: 1, users: 1 });
  });

  it('keeps an existing membership’s role', async () => {
    await owner`update memberships set role = 'admin' where user_id = ${IDENTITY.userId}::uuid`;
    expect(await ensureBootstrapIdentity(OWNER_URL, IDENTITY)).toEqual([]);
    const [member] = await owner<{ role: string }[]>`select role from memberships where user_id = ${IDENTITY.userId}::uuid`;
    expect(member?.role).toBe('admin');
    await owner`update memberships set role = 'owner' where user_id = ${IDENTITY.userId}::uuid`;
  });
});

describe('it never attaches the owner to somebody else’s rows', () => {
  const other = (patch: Partial<BootstrapIdentity>): BootstrapIdentity => ({
    ...IDENTITY,
    userId: 'b0075000-0000-4000-8000-0000000000a1',
    orgId: 'b0075000-0000-4000-8000-0000000000a2',
    projectId: 'b0075000-0000-4000-8000-0000000000a3',
    email: 'second@bootstrap.test',
    ...patch,
  });
  const rows = async (): Promise<number> => {
    const [n] = await owner<{ n: number }[]>`select (select count(*)::int from orgs) + (select count(*)::int from users) + (select count(*)::int from projects) as n`;
    return n?.n ?? -1;
  };

  it('refuses an email that already belongs to another user, and writes nothing', async () => {
    const before = await rows();
    await expect(ensureBootstrapIdentity(OWNER_URL, other({ email: 'OWNER@bootstrap.test' }))).rejects.toThrow(BootstrapRefused);
    await expect(ensureBootstrapIdentity(OWNER_URL, other({ email: 'OWNER@bootstrap.test' }))).rejects.toThrow(/AUTH_EMAIL already belongs to a different user/);
    expect(await rows()).toBe(before);
  });

  it('refuses a user id that already carries another email, and writes nothing', async () => {
    const before = await rows();
    await expect(ensureBootstrapIdentity(OWNER_URL, other({ userId: IDENTITY.userId }))).rejects.toThrow(/AUTH_USER_ID already names a user with a different email/);
    expect(await rows()).toBe(before);
  });

  it('refuses a project id that belongs to another organisation, and writes nothing', async () => {
    const before = await rows();
    await expect(ensureBootstrapIdentity(OWNER_URL, other({ projectId: IDENTITY.projectId }))).rejects.toThrow(/AUTH_PROJECT_ID already names a project in another organisation/);
    expect(await rows()).toBe(before);
  });

  it('refuses ids that are not UUIDs before it touches the database', async () => {
    await expect(ensureBootstrapIdentity(OWNER_URL, other({ orgId: 'not-a-uuid' }))).rejects.toThrow(/AUTH_ORG_ID is not a UUID/);
  });
});
