/**
 * THE TAILOR NETWORK — the directory, the assignment, and survival across a
 * re-parse.
 *
 * PROPOSAL. `apps/api/**` is Ritik's area; this is on `web/tailor-network`.
 *
 * ── WHAT THIS FILE IS FOR ──
 *
 * Four claims, and the last is the one the others exist to make safe:
 *
 *   1. There is NO verification. A caller sending `verified` is refused by
 *      name, and the standing vocabulary has no such value.
 *   2. An opinion about a real business names its author. A standing cannot be
 *      set anonymously, and clearing it clears the attribution with it.
 *   3. A vendor carrying assignments cannot be deleted — deleting would erase
 *      who made a costume. Retirement is offered instead.
 *   4. An assignment SURVIVES A RE-PARSE. That is the property four separate
 *      defects in this schema did not have, and it is asserted across a real
 *      re-parse because that is the only operation that breaks it.
 *
 * Counts are asserted NON-ZERO before the re-parse. Without that guard,
 * "0 before and 0 after" satisfies every equality below while describing a
 * table holding nothing.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
/** A real derived anchor, read from the API rather than recomputed here. */
let changeKey = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

const createVendor = (payload: Record<string, unknown>) => app.inject({
  method: 'POST', url: '/v1/vendors', headers: auth(), payload,
});

async function newVendor(name: string): Promise<string> {
  const r = await createVendor({ name });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json().vendor as { id: string }).id;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Tailors Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('tailors@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Tailors') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  // pdf-standard.pdf — the fixture every suite here uses.
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'tailors-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  /*
   * THE ANCHOR COMES FROM THE API, NOT FROM A HELPER IN THIS FILE.
   *
   * Recomputing it here would make every assignment assertion circular — the
   * fixture and the code under test would agree because they are the same
   * arithmetic. The API names its costumes; this file attaches vendors to those
   * names and asks whether the two still agree after a re-parse.
   */
  const budget = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${projectId}`, headers: auth(),
  });
  expect(budget.statusCode, budget.body).toBe(200);
  const costumes = budget.json().costumes as { id: string; changeKey?: string }[];
  expect(costumes.length, 'the fixture derived no costumes to assign against')
    .toBeGreaterThan(0);
  changeKey = costumes.find((c) => typeof c.changeKey === 'string')?.changeKey ?? '';
  expect(changeKey, 'no costume carried a changeKey').not.toBe('');
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the directory', () => {
  it('accepts a vendor and counts it as one somebody created', async () => {
    const r = await createVendor({
      name: 'Kalyani Tailoring Works', kind: 'tailor', city: 'Mumbai',
    });
    expect(r.statusCode, r.body).toBe(201);
    const v = r.json().vendor as { name: string; standing: string; assignmentCount: number };
    expect(v.name).toBe('Kalyani Tailoring Works');
    // Nobody has said anything about them yet, and that is what `none` means.
    expect(v.standing).toBe('none');
    expect(v.assignmentCount).toBe(0);
  });

  it('accepts a workshop known only by name — contact details are optional', async () => {
    const r = await createVendor({ name: 'The workshop behind the market' });
    expect(r.statusCode, r.body).toBe(201);
  });

  /**
   * THE FABRICATED FIELD IS REFUSED BY NAME rather than ignored. A caller
   * sending `verified: true` believes it recorded something; accepting the
   * request and dropping the field would report success to somebody who now
   * thinks this directory holds a credential it does not.
   */
  it('refuses a verified flag by name — there is nothing to verify against', async () => {
    const r = await createVendor({ name: 'Somebody', verified: true });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('there is no verification here');
  });

  it('refuses a rating for the same reason', async () => {
    const r = await createVendor({ name: 'Somebody Else', rating: 5 });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('there is no verification here');
  });

  it('refuses an attempt to sign somebody else’s name to a row', async () => {
    const r = await createVendor({ name: 'Third Party', createdBy: userId });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('attribution is not an input');
  });

  it('refuses a blank name and an unknown kind', async () => {
    const blank = await createVendor({ name: '   ' });
    expect(blank.statusCode, blank.body).toBe(400);
    expect(blank.json().error).toBe('name is required');

    const kind = await createVendor({ name: 'Fine', kind: 'sorcerer' });
    expect(kind.statusCode, kind.body).toBe(400);
    expect(kind.json().error).toBe('kind must be one of the known kinds');
  });

  /**
   * AN OPINION ABOUT A REAL BUSINESS NAMES ITS AUTHOR. The route always writes
   * the authenticated user and the moment, so a standing cannot be asserted
   * anonymously even by a caller trying to.
   */
  it('records who set a standing and when', async () => {
    const id = await newVendor('Standing Workshop');
    const r = await app.inject({
      method: 'PATCH', url: `/v1/vendors/${id}`, headers: auth(),
      payload: { standing: 'preferred', standingNote: 'Turned the coat round in four days.' },
    });
    expect(r.statusCode, r.body).toBe(200);
    const v = r.json().vendor as {
      standing: string; standingSetBy: string | null; standingSetAt: string | null;
    };
    expect(v.standing).toBe('preferred');
    expect(v.standingSetBy, 'a standing with no author is an unsigned opinion')
      .toBe('tailors@test');
    expect(v.standingSetAt, 'a standing with no date cannot be judged stale').not.toBeNull();
  });

  /** Clearing an opinion clears its attribution, or the columns keep pointing
   *  at somebody who no longer says anything. */
  it('clears the attribution when the standing goes back to none', async () => {
    const id = await newVendor('Recanted Workshop');
    await app.inject({
      method: 'PATCH', url: `/v1/vendors/${id}`, headers: auth(),
      payload: { standing: 'do_not_use', standingNote: 'Missed two deadlines.' },
    });
    const r = await app.inject({
      method: 'PATCH', url: `/v1/vendors/${id}`, headers: auth(),
      payload: { standing: 'none' },
    });
    expect(r.statusCode, r.body).toBe(200);
    const v = r.json().vendor as {
      standing: string; standingSetBy: string | null; standingNote: string | null;
    };
    expect(v.standing).toBe('none');
    expect(v.standingSetBy).toBeNull();
    expect(v.standingNote).toBeNull();
  });

  it('refuses a standing outside the vocabulary', async () => {
    const id = await newVendor('Vocabulary Workshop');
    const r = await app.inject({
      method: 'PATCH', url: `/v1/vendors/${id}`, headers: auth(),
      payload: { standing: 'verified' },
    });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('standing must be one of the known standings');
  });

  /** A typo nobody has used is deletable; that is the whole point of allowing
   *  the delete at all. */
  it('deletes a vendor nothing is assigned to', async () => {
    const id = await newVendor('Typo Wrokshop');
    const r = await app.inject({
      method: 'DELETE', url: `/v1/vendors/${id}`, headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(204);
  });
});

describe('assigning a costume', () => {
  it('assigns, and reports coverage with its denominator', async () => {
    const id = await newVendor('Assignment Workshop');
    const r = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload: { changeKey, vendorId: id, role: 'making' },
    });
    expect(r.statusCode, r.body).toBe(201);

    const listed = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/vendor-assignments`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const body = listed.json() as {
      assignments: unknown[]; costumesTotal: number; costumesAssigned: number;
      orphanedCount: number;
    };
    expect(body.assignments.length, 'the assignment did not come back').toBeGreaterThan(0);
    // The denominator is the derivation, never a count of stored rows.
    expect(body.costumesTotal, 'no denominator to make the count honest')
      .toBeGreaterThan(0);
    expect(body.costumesAssigned).toBeLessThanOrEqual(body.costumesTotal);
    expect(body.orphanedCount).toBe(0);
  });

  /**
   * THE ANCHOR. A `scenes` row uuid is the defect this schema has met four
   * times, refused at the route with a reason rather than as a 500 from the
   * column's CHECK.
   */
  it('refuses a scenes row uuid as the change key', async () => {
    const id = await newVendor('Uuid Workshop');
    const [scene] = await owner<{ id: string }[]>`
      select id from scenes where script_id = ${scriptId}::uuid limit 1`;
    expect(scene?.id, 'the fixture has no scenes').toBeDefined();
    const r = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload: { changeKey: scene?.id, vendorId: id },
    });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('changeKey must be a derived costume key');
  });

  it('refuses the same vendor twice in the same role', async () => {
    const id = await newVendor('Duplicate Workshop');
    const payload = { changeKey, vendorId: id, role: 'supplying' };
    const first = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload,
    });
    expect(first.statusCode, first.body).toBe(201);
    const second = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload,
    });
    expect(second.statusCode, second.body).toBe(409);
    expect(second.json().error).toBe('already assigned');
  });

  /**
   * A VENDOR CARRYING ASSIGNMENTS CANNOT BE DELETED OUT FROM UNDER THEM, and
   * the refusal names the count and the alternative rather than surfacing a
   * foreign-key error to a screen.
   */
  it('refuses to delete a vendor that is making something, and offers retirement', async () => {
    const id = await newVendor('Busy Workshop');
    const assigned = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload: { changeKey, vendorId: id, role: 'altering' },
    });
    expect(assigned.statusCode, assigned.body).toBe(201);

    const r = await app.inject({
      method: 'DELETE', url: `/v1/vendors/${id}`, headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(409);
    const body = r.json() as { error: string; detail: string; assignmentCount: number };
    expect(body.error).toBe('this vendor is making something');
    expect(body.assignmentCount).toBe(1);
    expect(body.detail, 'the refusal must name the alternative').toMatch(/retire/i);
  });

  /** A retired vendor keeps what it had and is given nothing new. */
  it('refuses a new assignment to a retired vendor', async () => {
    const id = await newVendor('Retired Workshop');
    await app.inject({
      method: 'PATCH', url: `/v1/vendors/${id}`, headers: auth(),
      payload: { retire: true, retiredReason: 'The workshop closed.' },
    });
    const r = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload: { changeKey, vendorId: id },
    });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().error).toBe('that vendor is retired');
  });
});

/**
 * THE ASSERTION FOUR DEFECTS IN THIS SCHEMA DID NOT HAVE.
 *
 * `costume_looks.costume_key` hashed scene ROW UUIDS and left 110 stored looks
 * against 56 derived costumes with intersection zero; `scene_keys` resolved 0
 * of 304; `measurement_specifications.scene_id` empties on every re-parse.
 * Each was silent. A re-parse is the only operation that breaks this class of
 * bug, so it is the only test that can catch it.
 */
describe('an assignment survives a re-parse', () => {
  it('still resolves to its costume after the scenes are replaced', async () => {
    const id = await newVendor('Reparse Workshop');
    const assigned = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/vendor-assignments`,
      headers: auth(), payload: { changeKey, vendorId: id, role: 'embroidery' },
    });
    expect(assigned.statusCode, assigned.body).toBe(201);

    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/vendor-assignments`, headers: auth(),
    });
    expect(before.statusCode, before.body).toBe(200);
    const b = before.json() as {
      assignments: unknown[]; costumesAssigned: number; orphanedCount: number;
    };
    // NON-VACUITY. "0 before and 0 after" satisfies every equality below.
    expect(b.assignments.length, 'nothing is assigned, so nothing is being tested')
      .toBeGreaterThan(0);
    expect(b.costumesAssigned, 'no costume is assigned before the re-parse')
      .toBeGreaterThan(0);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/vendor-assignments`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);
    const a = after.json() as {
      assignments: unknown[]; costumesAssigned: number; orphanedCount: number;
    };

    expect(a.assignments.length, 'an assignment stopped resolving across a re-parse')
      .toBe(b.assignments.length);
    expect(a.costumesAssigned, 'coverage changed across a re-parse')
      .toBe(b.costumesAssigned);
    expect(a.orphanedCount, 'a re-parse orphaned an assignment that should have survived')
      .toBe(b.orphanedCount);
  }, 180_000);

  /**
   * AND AN ORPHAN IS COLLECTED AND NAMED, NEVER DROPPED.
   *
   * A key that names no derived costume is written directly, because no
   * endpoint can produce one — that is the point. It must appear under its own
   * field and in NO coverage figure: "this tailor was making a costume that no
   * longer exists" is a different fact from "this tailor has nothing assigned".
   */
  it('names an assignment whose costume no longer exists, and counts it in nothing', async () => {
    const id = await newVendor('Orphan Workshop');
    await owner`
      insert into costume_vendor_assignments
        (org_id, script_id, change_key, vendor_id, role, created_by)
      values (${ORG}, ${scriptId}::uuid, 'c:NOBODY:a:99999', ${id}::uuid,
              'making', ${userId}::uuid)`;

    const r = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/vendor-assignments`, headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as {
      assignments: { changeKey: string }[];
      orphanedAssignments: { changeKey: string }[];
      orphanedCount: number; costumesAssigned: number;
    };

    expect(body.orphanedCount, 'the orphan was dropped rather than named').toBe(1);
    expect(body.orphanedAssignments[0]?.changeKey).toBe('c:NOBODY:a:99999');
    // It must NOT be folded into the live list.
    expect(
      body.assignments.some((x) => x.changeKey === 'c:NOBODY:a:99999'),
      'an orphan was counted as a live assignment',
    ).toBe(false);
  });
});
