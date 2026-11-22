/**
 * EVERY POM WRITE RECORDS WHERE ITS NUMBER CAME FROM (Update 5, Prompt 14g;
 * migration 0131). Body-simulation work requested by techcodie (Update 5,
 * Prompt 14).
 *
 * Walks each path that writes a measurement's value and reads the source it
 * stored, straight from the table:
 *
 *   two points placed on the grid or a photograph, then moved   sketch
 *   a calibration that re-measures marked points                 sketch
 *   a value typed into the table                                 typed
 *   a body-type preset                                           preset
 *   "Save these as the measurements" on Live Body                projection
 *   (a character's numbers copied into a specification — `copied` — is
 *   asserted in body-fitting.test.ts, where that copy is made)
 *
 * and the same for tolerances: typed, named, set alone, cleared. A value or a
 * source outside the vocabulary is refused with its sentence.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b0d5b0d5-b0d5-4b0d-8b0d-b0d5b0d5b0d5';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { user: '', project: '', spec: '' };

const call = (method: 'POST' | 'PATCH' | 'PUT', url: string, payload: unknown) => app.inject({
  method, url, payload: payload as object,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids.user })}`, 'x-org-id': ORG },
});
const q = (): string => `?projectId=${ids.project}`;

async function stored(pomId: string): Promise<{ value_source: string | null; tolerance_source: string | null }> {
  const [row] = await owner<{ value_source: string | null; tolerance_source: string | null }[]>`
    select value_source, tolerance_source from specification_poms where id = ${pomId}`;
  if (row === undefined) throw new Error(`no measurement ${pomId}`);
  return row;
}

async function sketchPom(): Promise<string> {
  const r = await call('POST', `/v1/measurement-specifications/${ids.spec}/poms${q()}`, { startX: 0, startY: 0, endX: 9, endY: 0 });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: string }).id;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Sources Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('sources@test') returning id`;
  ids.user = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ids.user}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Sources') returning id`;
  ids.project = p?.id ?? '';
  // RLS is forced for the owner too.
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
  const spec = await call('POST', `/v1/projects/${ids.project}/measurement-specifications`, {
    name: 'Sources', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'M',
  });
  expect(spec.statusCode, spec.body).toBe(201);
  ids.spec = (spec.json() as { id: string }).id;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('every write of a measurement\'s value records its source', () => {
  it('two points placed on the grid are a sketch, and so is moving them', async () => {
    const id = await sketchPom();
    expect((await stored(id)).value_source).toBe('sketch');
    await call('PATCH', `/v1/measurement-specifications/${ids.spec}/poms/${id}${q()}`, { baseValueCm: 50 });
    expect((await stored(id)).value_source).toBe('typed');
    const moved = await call('PATCH', `/v1/measurement-specifications/${ids.spec}/poms/${id}${q()}`, { startX: 0, startY: 0, endX: 5, endY: 0 });
    expect(moved.statusCode, moved.body).toBe(200);
    expect((await stored(id)).value_source).toBe('sketch');
  });

  it('two points placed on a photograph are a sketch; a calibration that re-measures them keeps it a sketch', async () => {
    const r = await call('POST', `/v1/measurement-specifications/${ids.spec}/poms${q()}`, {
      anchorAx: 0.3, anchorAy: 0.3, anchorBx: 0.7, anchorBy: 0.3,
    });
    expect(r.statusCode, r.body).toBe(201);
    const id = (r.json() as { id: string }).id;
    expect((await stored(id)).value_source).toBe('sketch');
    await call('PATCH', `/v1/measurement-specifications/${ids.spec}/poms/${id}${q()}`, { baseValueCm: 44 });
    expect((await stored(id)).value_source).toBe('typed');
    const cal = await call('PUT', `/v1/measurement-specifications/${ids.spec}/calibrations/front${q()}`,
      { ax: 0.5, ay: 0.2, bx: 0.5, by: 0.8, knownCm: 120 });
    expect(cal.statusCode, cal.body).toBe(200);
    expect((cal.json() as { remeasured: number }).remeasured).toBeGreaterThan(0);
    expect((await stored(id)).value_source).toBe('sketch');
  });

  it('a typed value is typed; a preset, a projection and a copy say so; a grade or a name changes nothing', async () => {
    const id = await sketchPom();
    const url = `/v1/measurement-specifications/${ids.spec}/poms/${id}${q()}`;
    for (const [payload, expected] of [
      [{ baseValueCm: 61 }, 'typed'],
      [{ baseValueCm: 62, valueSource: 'preset' }, 'preset'],
      [{ baseValueCm: 63, valueSource: 'projection' }, 'projection'],
      [{ baseValueCm: 64, valueSource: 'copied' }, 'copied'],
    ] as const) {
      const r = await call('PATCH', url, payload);
      expect(r.statusCode, r.body).toBe(200);
      expect((r.json() as { valueSource: string }).valueSource).toBe(expected);
      expect((await stored(id)).value_source).toBe(expected);
    }
    await call('PATCH', url, { gradeIncrementCm: 2 });
    expect((await stored(id)).value_source, 'a grade is not a new value').toBe('copied');
  });

  it('a source outside the vocabulary is refused with its sentence, and nothing is written', async () => {
    const id = await sketchPom();
    const r = await call('PATCH', `/v1/measurement-specifications/${ids.spec}/poms/${id}${q()}`, { baseValueCm: 70, valueSource: 'guessed' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('valueSource must be one of: typed, sketch, preset, projection, copied');
    expect((await stored(id)).value_source).toBe('sketch');
  });
});

describe('every tolerance says where it came from', () => {
  it('typed with no reason is typed; a named source is kept; it can be set alone; clearing the tolerance clears it', async () => {
    const id = await sketchPom();
    const url = `/v1/measurement-specifications/${ids.spec}/poms/${id}${q()}`;
    await call('PATCH', url, { toleranceCm: 1 });
    expect((await stored(id)).tolerance_source).toBe('typed');
    await call('PATCH', url, { toleranceCm: 1.5, toleranceSource: 'house' });
    expect((await stored(id)).tolerance_source).toBe('house');
    const alone = await call('PATCH', url, { toleranceSource: 'fitting' });
    expect(alone.statusCode, alone.body).toBe(200);
    expect((alone.json() as { toleranceSource: string }).toleranceSource).toBe('fitting');
    await call('PATCH', url, { toleranceCm: null });
    expect((await stored(id)).tolerance_source, 'a cleared tolerance kept a source').toBeNull();
    const bad = await call('PATCH', url, { toleranceSource: 'vibes' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('toleranceSource must be one of: house, block, fabric, fitting, typed');
  });

  it('a row written before 0131 reads as no source, not as a guessed one', async () => {
    const id = await sketchPom();
    await owner`update specification_poms set value_source = null, tolerance_cm = 1, tolerance_source = null where id = ${id}`;
    const r = await app.inject({
      method: 'GET', url: `/v1/measurement-specifications/${ids.spec}${q()}`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids.user })}`, 'x-org-id': ORG },
    });
    const pom = (r.json() as { poms: { id: string; valueSource: string | null; toleranceSource: string | null }[] }).poms.find((p) => p.id === id);
    expect(pom).toMatchObject({ valueSource: null, toleranceSource: null });
  });
});
