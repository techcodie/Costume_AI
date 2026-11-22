/**
 * "OPEN THE FITTING WORKSPACE" FROM A CHARACTER (Update 5, Prompt 14d).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * The character's own measurement specification is found, or made with the
 * character's numbers copied in, or — when there are several — listed by name
 * and last change, never picked by position. Another org's character is a 404.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b0d3b0d3-b0d3-4b0d-8b0d-b0d3b0d3b0d3';
const OTHER_ORG = 'b0d4b0d4-b0d4-4b0d-8b0d-b0d4b0d4b0d4';

let app: FastifyInstance;
const ids = { user: '', otherUser: '', project: '', otherProject: '', vesna: '', other: '' };

const call = (method: 'GET' | 'POST', url: string, who: 'mine' | 'other' = 'mine') => app.inject({
  method, url,
  headers: {
    authorization: `Bearer ${app.jwt.sign({ sub: who === 'mine' ? ids.user : ids.otherUser })}`,
    'x-org-id': who === 'mine' ? ORG : OTHER_ORG,
  },
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    for (const [org, name] of [[ORG, 'Fitting Co'], [OTHER_ORG, 'Elsewhere Fitting Co']] as const) {
      await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
    }
    const [u] = await owner<{ id: string }[]>`insert into users (email) values ('fitting@test') returning id`;
    const [o] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-fitting@test') returning id`;
    ids.user = u?.id ?? '';
    ids.otherUser = o?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ids.user}::uuid, 'designer')`;
    await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${ids.otherUser}::uuid, 'designer')`;
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Fitting') returning id`;
    const [op] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER_ORG}, 'Elsewhere') returning id`;
    ids.project = p?.id ?? '';
    ids.otherProject = op?.id ?? '';
    const [c] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}, 'VESNA', 'Vesna') returning id`;
    const [x] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name) values (${OTHER_ORG}, ${ids.otherProject}, 'HARBOUR', 'Harbour') returning id`;
    ids.vesna = c?.id ?? '';
    ids.other = x?.id ?? '';
    await owner`
      insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, waist_cm, sleeve_length_cm, arm_length_cm, knee_cm, back_length_cm)
      values (${ORG}, ${ids.project}, ${ids.vesna}, 168, 88, 68, 58, 61, 36, 41)`;
  } finally {
    await owner.end({ timeout: 5 });
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
});

describe('opening the fitting workspace from a character', () => {
  let createdId = '';

  it('with none, makes "<Character> — body" and copies the measured regions in, each marked copied', async () => {
    const r = await call('POST', `/v1/characters/${ids.vesna}/fitting-specification?projectId=${ids.project}`);
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as { state: string; id: string; copied: number };
    expect(body.state).toBe('created');
    createdId = body.id;
    const spec = await call('GET', `/v1/measurement-specifications/${body.id}?projectId=${ids.project}`);
    expect(spec.statusCode, spec.body).toBe(200);
    const detail = spec.json() as {
      name: string; characterId: string; sizeLabels: string[];
      poms: { bodyRegion: string | null; baseValueCm: number; measurementType: string; valueSource?: string | null; pomName: string | null }[];
    };
    expect(detail.name).toBe('Vesna — body');
    // No build chosen and no gender recorded: the croquis keeps its own default.
    expect((detail as { simulationBodyKind?: string | null }).simulationBodyKind).toBeNull();
    expect(detail.characterId).toBe(ids.vesna);
    expect(detail.sizeLabels).toEqual(['Vesna']);
    // Height, chest, waist, sleeve, knee: arm length gives way to sleeve length, back length is not drawn.
    expect(body.copied).toBe(5);
    const byRegion = new Map(detail.poms.map((p) => [p.bodyRegion, p]));
    expect(detail.poms).toHaveLength(5);
    expect(byRegion.get('chest')).toMatchObject({ baseValueCm: 88, measurementType: 'circumference' });
    expect(byRegion.get('sleeve')).toMatchObject({ baseValueCm: 58, measurementType: 'point_to_point', pomName: 'Sleeve length' });
    expect(byRegion.get('height')?.baseValueCm).toBe(168);
    expect(byRegion.has('length')).toBe(false);
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const sources = await owner<{ value_source: string | null }[]>`
        select value_source from specification_poms where specification_id = ${body.id}`;
      expect(sources).toHaveLength(5);
      expect(sources.every((s) => s.value_source === 'copied')).toBe(true);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('with exactly one, opens it', async () => {
    const r = await call('POST', `/v1/characters/${ids.vesna}/fitting-specification?projectId=${ids.project}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ state: 'one', id: createdId });
  });

  it('with several, lists every one by name and last change, and opens none', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await owner`
        insert into measurement_specifications (org_id, project_id, character_id, name, size_labels, base_size_label)
        values (${ORG}, ${ids.project}, ${ids.vesna}, 'Vesna — second fitting', array['Vesna'], 'Vesna')`;
    } finally {
      await owner.end({ timeout: 5 });
    }
    const r = await call('POST', `/v1/characters/${ids.vesna}/fitting-specification?projectId=${ids.project}`);
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { state: string; specifications: { id: string; name: string; updatedAt: string }[] };
    expect(body.state).toBe('several');
    expect(body.specifications).toHaveLength(2);
    expect(body.specifications.map((s) => s.name).sort()).toEqual(['Vesna — body', 'Vesna — second fitting']);
    for (const s of body.specifications) expect(Number.isNaN(Date.parse(s.updatedAt))).toBe(false);
  });

  it('another organisation\'s character is a 404', async () => {
    const r = await call('POST', `/v1/characters/${ids.other}/fitting-specification?projectId=${ids.otherProject}`);
    expect(r.statusCode).toBe(404);
    const theirs = await call('POST', `/v1/characters/${ids.other}/fitting-specification?projectId=${ids.otherProject}`, 'other');
    expect(theirs.statusCode, theirs.body).toBe(201);
  });

  it('a character with a chosen build starts its specification on that build (a child\'s is the croquis\'s kid)', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let child = '';
    try {
      const [c] = await owner<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}, 'YOUNG VESNA', 'Young Vesna') returning id`;
      child = c?.id ?? '';
      await owner`insert into character_measurements (org_id, project_id, character_id, chest_cm, build) values (${ORG}, ${ids.project}, ${child}, 64, 'child')`;
    } finally {
      await owner.end({ timeout: 5 });
    }
    const r = await call('POST', `/v1/characters/${child}/fitting-specification?projectId=${ids.project}`);
    expect(r.statusCode, r.body).toBe(201);
    const spec = await call('GET', `/v1/measurement-specifications/${(r.json() as { id: string }).id}?projectId=${ids.project}`);
    expect((spec.json() as { simulationBodyKind: string | null }).simulationBodyKind).toBe('kid');
  });
});
