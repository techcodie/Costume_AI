/**
 * Development seed. IDEMPOTENT — running it twice changes nothing.
 *
 * Fixed UUIDs rather than generated ones, and `on conflict do nothing`
 * everywhere. A seed that creates a second org on the second run leaves you
 * debugging why the project list has two of everything, and the natural
 * "fix" is to drop the database, which loses whatever you were testing.
 *
 * This writes as the OWNER (a superuser, so RLS does not apply to it). The
 * application still reaches it through the policies, which is the point: the
 * seed proves nothing about isolation and is not trying to.
 */
import postgres from 'postgres';

/**
 * Stable across runs, and obviously fake at a glance.
 *
 * Hex only. The first version spelled `dev0dev0-dev0-…`, which reads beautifully
 * and is not a uuid — `v` is not a hex digit, and Postgres said so at step four
 * of the boot:
 *
 *     invalid input syntax for type uuid: "dev0dev0-dev0-4ev0-8ev0-devdevdevdev"
 *
 * `dec0de00` keeps the "this is not real data" quality inside the alphabet that
 * actually exists.
 */
export const DEV = {
  orgId: 'dec0de00-0000-4000-8000-000000000001',
  userId: 'dec0de00-0000-4000-8000-000000000002',
  projectId: 'dec0de00-0000-4000-8000-000000000003',
  email: 'designer@costume.dev',
  orgName: 'Dev Atelier',
  projectTitle: 'Untitled Development Project',
} as const;

export async function seed(url: string): Promise<{ created: boolean }> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const before = await sql<{ n: string }[]>`select count(*)::text as n from orgs`;

    await sql`
      insert into orgs (id, org_id, name) values (${DEV.orgId}, ${DEV.orgId}, ${DEV.orgName})
      on conflict (id) do nothing`;

    // users has a unique index on email, which is the natural key here — a
    // second run must find the same person, not fail and not make another.
    await sql`
      insert into users (id, email, display_name)
      values (${DEV.userId}, ${DEV.email}, 'Dev Designer')
      on conflict (email) do nothing`;

    await sql`
      insert into memberships (org_id, user_id, role)
      values (${DEV.orgId}, ${DEV.userId}, 'owner')
      on conflict (org_id, user_id) do nothing`;

    // ONE EMPTY PROJECT. No scripts and no scenes: the first thing you should
    // see is the EMPTY state, because that is the first thing a real user sees
    // and it is the state a seed most easily hides.
    await sql`
      insert into projects (id, org_id, title, production_house, format)
      values (${DEV.projectId}, ${DEV.orgId}, ${DEV.projectTitle}, 'Dev Atelier', 'Feature Film')
      on conflict (id) do nothing`;

    const after = await sql<{ n: string }[]>`select count(*)::text as n from orgs`;
    return { created: before[0]?.n !== after[0]?.n };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
