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

    /*
     * AN EXAMPLE RATE CARD, MARKED AS ONE.
     *
     * The budget panel cannot show a figure without rates, and filling seven
     * fields before seeing whether the feature works at all is a step that gets
     * skipped rather than done. So the dev project starts with plausible
     * numbers — and `source: 'seed'` travels with them so no surface can
     * present them as the production's own.
     *
     * This does NOT weaken the rule it sits beside. Nothing falls back to these
     * figures: a project without a row still reads CANNOT ESTIMATE. This is one
     * row in one development project, editable like any other — saving over it
     * appends version 2 with source 'user', and from then on they are yours.
     *
     * Amounts are integer MINOR UNITS (paise), PER COSTUME. ₹60,000 for a
     * principal's costume, ₹25,000 supporting, ₹8,000 for a day player, 15%
     * contingency, ₹40,00,000 wardrobe. Chosen to be the right ORDER OF
     * MAGNITUDE for a mid-budget Indian feature and nothing more precise than
     * that — they are an example, not a quote, and `source: 'seed'` says so on
     * every screen that renders money from them.
     *
     * `principal_count` is 3. It is the one figure here that is not even an
     * order-of-magnitude guess — the script cannot supply it and neither can
     * this seed. It exists so the dev stack renders something; a production
     * enters its own with the rates.
     */
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental, principal_count,
        buffer_bps, total_budget, source
      )
      values (
        ${DEV.orgId}, ${DEV.projectId}, 1, 'INR',
        6000000, 2500000, 800000, 3,
        1500, 400000000, 'seed'
      )
      on conflict (project_id, version) do nothing`;

    const after = await sql<{ n: string }[]>`select count(*)::text as n from orgs`;
    return { created: before[0]?.n !== after[0]?.n };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
