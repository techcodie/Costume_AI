/**
 * THE CONDITION-STATE CONSTRAINTS REFUSE THE ROWS THEY EXIST FOR.
 *
 * Asserting a constraint EXISTS passes against one that never fires — that is
 * the lesson three CHECK holes taught. So each of these inserts the offending
 * row and requires it back, naming the constraint that rejected it.
 */
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const URL = process.env['DATABASE_URL']
  ?? `postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`;

const ORG = 'dec0de00-0000-4000-8000-0000000000ff';
const sql = postgres(URL, { max: 1, onnotice: () => {} });

let scriptId = '';
let userId = '';

beforeAll(async () => {
  const [u] = await sql<{ id: string }[]>`select id::text from users limit 1`;
  const [s] = await sql<{ id: string; org_id: string }[]>`
    select id::text, org_id::text from scripts limit 1`;
  scriptId = s?.id ?? '';
  userId = u?.id ?? '';
  // LOUD rather than skipped: a suite with no fixture asserts nothing.
  expect(scriptId, 'no script in the database to attach a state to').not.toBe('');
  expect(userId, 'no user in the database to attribute a state to').not.toBe('');
});

afterAll(async () => {
  await sql`delete from garment_states where state_name like 'test-%'`;
  await sql.end({ timeout: 5 });
});

async function insert(over: Record<string, unknown> = {}): Promise<unknown> {
  const [s] = await sql<{ org_id: string }[]>`
    select org_id::text from scripts where id = ${scriptId}::uuid`;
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
      ${s?.org_id ?? ORG}::uuid, ${scriptId}::uuid, ${row.costume_key as string},
      ${row.aggregation_key as string}, ${row.state_name as string},
      ${row.multiples as number}, ${userId}::uuid
    )`;
}

async function expectViolation(name: string, run: () => Promise<unknown>): Promise<void> {
  let caught: unknown = null;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught, `the row was ACCEPTED — ${name} did not reject it`).toBeDefined();
  expect(String((caught as { constraint_name?: string })?.constraint_name ?? caught))
    .toContain(name);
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
    // Two rows named `burned` on one garment is two answers to one question.
    await expect(insert({ state_name: 'test-ok' })).rejects.toThrow();
  });
});
