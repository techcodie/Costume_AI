/**
 * A WORKSHOP'S OWN ROWS ARE THE WORKSHOP'S (0115–0117; Update 3, Prompt 4b).
 *
 * Each of the workshop's tables has one policy requiring the org AND
 * `app.current_vendor()`. These tests run as the application role — the one
 * the API uses, which does not bypass RLS — and prove three things the policy
 * exists for:
 *
 *  - a member's transaction (org set, no workshop) RAISES on them, rather than
 *    reading another workshop's private clients or cost breakup;
 *  - a workshop reads its own rows and never another workshop's;
 *  - a workshop can neither write a row for another workshop nor move its own
 *    row to one.
 *
 * And one the policy cannot do and a key does: a note cannot be assigned to
 * another workshop's team member.
 */
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { APP_URL, OWNER_URL } from './db-url.js';

const ORG = 'abababab-abab-4bab-8bab-abababababab';

let owner: postgres.Sql;
let app: postgres.Sql;
let vendorA = '';
let vendorB = '';
let noteA = '';
let noteB = '';
let karigarB = '';

/** The messages on an error and its causes, so a match cannot miss a wrapped one. */
function messagesOf(error: unknown): string {
  const out: string[] = [];
  for (let e: unknown = error; e instanceof Error; e = (e as { cause?: unknown }).cause) out.push(e.message);
  return out.join(' <- ');
}

async function caught(run: () => Promise<unknown>): Promise<unknown> {
  try { await run(); } catch (error) { return error; }
  return undefined;
}

/** A transaction as the API opens one: the org, then — for a workshop — the workshop. */
function as<T>(vendorId: string | null, body: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return app.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${ORG}, true)`;
    if (vendorId !== null) await tx`select set_config('app.current_vendor', ${vendorId}, true)`;
    return body(tx);
  }) as Promise<T>;
}

beforeAll(async () => {
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  app = postgres(APP_URL, { max: 1, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Workshop Policy Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('workshop-policy@test') returning id`;
  const userId = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}, 'owner')`;
  const [a] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row', ${userId}) returning id`;
  const [b] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Hem and Hollow', ${userId}) returning id`;
  vendorA = a?.id ?? '';
  vendorB = b?.id ?? '';
  const [na] = await owner<{ id: string }[]>`
    insert into vendor_notes (org_id, vendor_id, title) values (${ORG}, ${vendorA}, 'Needle Row: collar pattern') returning id`;
  const [nb] = await owner<{ id: string }[]>`
    insert into vendor_notes (org_id, vendor_id, title) values (${ORG}, ${vendorB}, 'Hem and Hollow: private client list') returning id`;
  noteA = na?.id ?? '';
  noteB = nb?.id ?? '';
  const [k] = await owner<{ id: string }[]>`
    insert into vendor_team_members (org_id, vendor_id, name) values (${ORG}, ${vendorB}, 'Karigar of Hem and Hollow') returning id`;
  karigarB = k?.id ?? '';
});

afterAll(async () => {
  // The rows stay: global-setup resets this database on every run, as for every file here.
  await owner.end({ timeout: 5 });
  await app.end({ timeout: 5 });
});

describe("a workshop's own rows", () => {
  it('ARE NOT READABLE by a member: the transaction raises, it does not return nothing', async () => {
    const error = await caught(() => as(null, (tx) => tx`select id from vendor_notes`));
    expect(error, 'a member read a workshop\'s notes').toBeDefined();
    expect(messagesOf(error)).toMatch(/no workshop context is set/);
  });

  it('with no organisation either, the organisation\'s sentence is the one raised', async () => {
    const error = await caught(() => app.begin((tx) => tx`select id from vendor_notes`));
    expect(messagesOf(error)).toMatch(/no organisation context is set/);
  });

  it('are read by their own workshop, and another workshop\'s are not', async () => {
    const mine = await as(vendorA, (tx) => tx<{ id: string }[]>`select id from vendor_notes`);
    expect(mine.map((r) => r.id)).toEqual([noteA]);
    const theirs = await as(vendorB, (tx) => tx<{ id: string }[]>`select id from vendor_notes`);
    expect(theirs.map((r) => r.id)).toEqual([noteB]);
  });

  it('cannot be written for another workshop', async () => {
    const error = await caught(() => as(vendorA, (tx) => tx`
      insert into vendor_notes (org_id, vendor_id, title) values (${ORG}, ${vendorB}, 'Planted note')`));
    expect(messagesOf(error)).toMatch(/row-level security/);
  });

  it('cannot be moved to another workshop', async () => {
    const error = await caught(() => as(vendorA, (tx) => tx`
      update vendor_notes set vendor_id = ${vendorB} where id = ${noteA}`));
    expect(messagesOf(error)).toMatch(/row-level security/);
  });

  it('cannot name another workshop\'s team member as a note\'s assignee — a key refuses it, under any role', async () => {
    const error = await caught(() => owner`
      insert into vendor_notes (org_id, vendor_id, title, assignee_id) values (${ORG}, ${vendorA}, 'Cutting list', ${karigarB})`);
    expect((error as { code?: string; constraint_name?: string } | undefined)?.constraint_name)
      .toBe('vendor_notes_assignee_same_workshop_fk');
  });

  it('every one of the workshop\'s tables has one policy, and it requires the org and the workshop both ways', async () => {
    const TABLES = [
      'vendor_team_members', 'vendor_contacts', 'vendor_private_clients', 'vendor_linked_characters',
      'vendor_notes', 'vendor_proposals', 'vendor_proposal_lines', 'vendor_proposal_refs',
      'vendor_cost_sheets', 'vendor_cost_lines',
    ];
    const policies = await owner<{ tablename: string; cmd: string; qual: string | null; with_check: string | null }[]>`
      select tablename, cmd, qual, with_check from pg_policies
      where schemaname = 'public' and tablename = any(${TABLES})`;
    for (const table of TABLES) {
      const mine = policies.filter((p) => p.tablename === table);
      expect(mine, `${table} should have exactly one policy`).toHaveLength(1);
      expect(mine[0]?.cmd, table).toBe('ALL');
      for (const clause of [mine[0]?.qual ?? '', mine[0]?.with_check ?? '']) {
        expect(clause, table).toMatch(/current_org\(\)/);
        expect(clause, table).toMatch(/current_vendor\(\)/);
      }
    }
  });
});
