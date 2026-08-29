/**
 * THE CONDITION-STATE CONSTRAINTS REFUSE THE ROWS THEY EXIST FOR.
 *
 * Asserting a constraint EXISTS passes against one that never fires — that is
 * the lesson three CHECK holes taught. So each of these inserts the offending
 * row and requires it back, naming the constraint that rejected it.
 *
 * ── AND IT BUILDS ITS OWN FIXTURES, IN ITS OWN DATABASE ──
 *
 * This file used to open `DATABASE_URL` directly and read whatever `users` and
 * `scripts` rows happened to be lying about. On a developer's machine that is
 * the seeded dev stack, so it was green; in CI it is a bare Postgres service
 * with no migrations, so `select id from users` came back
 *
 *     PostgresError: relation "users" does not exist   (42P01)
 *
 * and CI went red on the merge commit. Two rules in one mistake: local green is
 * not green, and `db-url.ts` exists precisely so nothing here inherits a live
 * database to write to — this file was the only one in the package that
 * bypassed it, and its `afterAll` deleted from the dev database on every run.
 *
 * So it now resets and migrates its OWN database like every sibling, and
 * inserts the org, user and script it needs. A suite that depends on rows
 * somebody else seeded is a suite whose result depends on who ran it.
 */
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { migrate, resetSchema } from '../src/migrate.js';
import { OWNER_URL } from './db-url.js';

const ORG = 'dec0de00-0000-4000-8000-0000000000ff';

let sql: postgres.Sql;
let scriptId = '';
let userId = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  // FORCE ROW LEVEL SECURITY applies to the owner too, and `app.current_org()`
  // RAISES when unset rather than returning NULL — so the context is required
  // here even though these statements run as the owner.
  await sql`select set_config('app.current_org', ${ORG}, false)`;
  await sql`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'States Co')`;
  const [u] = await sql<{ id: string }[]>`
    insert into users (email) values ('states@test') returning id`;
  userId = u?.id ?? '';
  const [p] = await sql<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'States') returning id`;
  const [s] = await sql<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
    values (${ORG}, ${p?.id ?? ''}, 'sha-states', 'text', '1.0.0', 3) returning id`;
  scriptId = s?.id ?? '';
  // LOUD rather than skipped: a suite with no fixture asserts nothing.
  expect(scriptId, 'no script to attach a state to').not.toBe('');
  expect(userId, 'no user to attribute a state to').not.toBe('');
}, 60_000);

afterAll(async () => { await sql?.end({ timeout: 5 }); });

async function insert(over: Record<string, unknown> = {}): Promise<unknown> {
  const row = {
    costume_key: 'c:TEST:0123456789ab',
    aggregation_key: 'coat',
    state_name: 'test-burned',
    multiples: 1,
    ...over,
  };
  return sql`
    insert into garment_states (
      org_id, script_id, costume_key, aggregation_key, state_name, multiples, created_by
    ) values (
      ${ORG}::uuid, ${scriptId}::uuid, ${row.costume_key as string},
      ${row.aggregation_key as string}, ${row.state_name as string},
      ${row.multiples as number}, ${userId}::uuid
    )`;
}

/**
 * Refused BY THE NAMED CONSTRAINT, and by a check violation specifically.
 *
 * Matching on the message would pass when a neighbouring constraint fired,
 * which is how two rounds were lost reporting a pass for the wrong reason.
 */
async function expectViolation(name: string, run: () => Promise<unknown>): Promise<void> {
  let caught: unknown = null;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught, `the row was ACCEPTED — ${name} did not reject it`).toBeDefined();
  const e = caught as { code?: string; constraint_name?: string; message?: string };
  expect(e.code, `expected a check violation from ${name}, got ${e.code}: ${e.message}`)
    .toBe('23514');
  expect(e.constraint_name, 'refused, but by a different constraint').toBe(name);
}

describe('garment_states refuses what it exists to refuse', () => {
  it('rejects zero multiples — a state that costs nothing is not a state', async () => {
    await expectViolation('garment_states_multiples_positive',
      () => insert({ multiples: 0, state_name: 'test-zero' }));
  });

  it('rejects a costume_key that is not derived', async () => {
    // A uuid here is a stored row id, which a re-parse orphans.
    await expectViolation('garment_states_keys_are_derived',
      () => insert({ costume_key: '2c97742c-9f71-48d9-a0da-279cb7bebde8', state_name: 'test-uuid' }));
  });

  it('rejects a uuid-shaped aggregation_key', async () => {
    await expectViolation('garment_states_keys_are_derived',
      () => insert({ aggregation_key: '2c97742c-9f71-48d9-a0da-279cb7bebde8', state_name: 'test-agg' }));
  });

  it('rejects a blank name, which would read as the default state', async () => {
    await expectViolation('garment_states_name_present',
      () => insert({ state_name: '   ' }));
  });

  it('accepts a well-formed state, and refuses a second of the same name', async () => {
    await expect(insert({ state_name: 'test-ok' })).resolves.toBeDefined();
    // Two rows named `burned` on one garment is two answers to one question —
    // 23505, the unique index, not a check.
    await expect(insert({ state_name: 'test-ok' })).rejects.toMatchObject({ code: '23505' });
  });
});
