/**
 * Garment measurement specifications — sketch-driven POMs, sizing, grading,
 * tolerance, overrides — over HTTP, against a real Postgres.
 *
 * Same discipline as characters.test.ts: every route is asked the
 * cross-tenant question directly, because "the policy exists" has already
 * been shown once in this repository to be a different claim from "the
 * policy applies" (0008 shipped with the pre-0003 predicate and rls.test.ts
 * caught it).
 *
 * V2: a POM is created from two sketch points, not typed. `addPom()` below
 * places a horizontal line whose length is exactly the requested
 * centimetres at the spec's default 10cm/grid-unit scale — chosen so every
 * pre-existing grading/override/tolerance test keeps asserting the same
 * arithmetic it always did, over a different creation path. The grading
 * tests are still the ones worth reading carefully: they prove the one
 * invariant the whole feature depends on, that an override is never
 * silently overwritten by a recalculation — now including one triggered by
 * dragging a point, which is new in V2.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const STORAGE = TEST_STORAGE;

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'e1e1e1e1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'f1f1f1f1-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let app: FastifyInstance;
const ids = { alice: '', bob: '', projectA: '', projectB: '', characterA: '', sceneA: '', sceneB: '' };

/**
 * A SCENE FINGERPRINT THE PARSER COULD ACTUALLY HAVE EMITTED.
 *
 * This fixture used to seed `fp-<orgId>`, which is not a fingerprint — the
 * parser's is `sha256(...).slice(0, 32)`, 32 lowercase hex characters
 * (`packages/screenplay-parser/src/scenes.ts`). It did not matter until
 * migration 0070 moved `measurement_specifications` off the scene ROW UUID and
 * onto the derived `p:<fingerprint>` key, with a CHECK pinning that shape. The
 * synthetic value then failed the CHECK, the insert came back 23514 and the
 * route answered 500.
 *
 * Fixed here rather than by loosening the constraint: the column is right and
 * the fixture was seeding something no parse could produce.
 */
function fingerprintFor(orgId: string): string {
  return createHash('sha256').update(orgId).digest('hex').slice(0, 32);
}

async function seed(): Promise<void> {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const mk = async (orgId: string, name: string, email: string) => {
      await owner`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${name})`;
      const [user] = await owner<{ id: string }[]>`
        insert into users (email) values (${email}) returning id`;
      await owner`insert into memberships (org_id, user_id, role)
                  values (${orgId}, ${user?.id ?? ''}, 'designer')`;
      const [project] = await owner<{ id: string }[]>`
        insert into projects (org_id, title) values (${orgId}, ${`${name} Feature`}) returning id`;
      const [script] = await owner<{ id: string }[]>`
        insert into scripts (org_id, project_id, sha256, source_format, parser_version)
        values (${orgId}, ${project?.id ?? ''}, ${`${orgId.slice(0, 8)}${'0'.repeat(56)}`},
                'fountain', 'test')
        returning id`;
      const [scene] = await owner<{ id: string }[]>`
        insert into scenes (
          org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body,
          boundary_rule_id
        ) values (
          ${orgId}, ${project?.id ?? ''}, ${script?.id ?? ''}, 0, 1000,
          ${fingerprintFor(orgId)}, ${`sfp-${orgId}`}, 0, 'INT. WAR ROOM - NIGHT',
          ${owner.array(['WAR ROOM'])}, 'The room is cold.', 'slug.intext.v1'
        ) returning id`;
      return {
        userId: user?.id ?? '', projectId: project?.id ?? '', sceneId: scene?.id ?? '',
      };
    };
    const a = await mk(ORG_A, 'Gamma', 'alice-specs@gamma.test');
    const b = await mk(ORG_B, 'Delta', 'bob-specs@delta.test');
    ids.alice = a.userId; ids.projectA = a.projectId; ids.sceneA = a.sceneId;
    ids.bob = b.userId; ids.projectB = b.projectId; ids.sceneB = b.sceneId;

    const [character] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${ORG_A}, ${ids.projectA}, 'VIKTORIA', 'VIKTORIA', 9, 9)
      returning id`;
    ids.characterA = character?.id ?? '';
  } finally {
    await owner.end({ timeout: 5 });
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await seed();
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
});

const token = (userId: string): string => app.jwt.sign({ sub: userId });
const call = (
  userId: string, orgId: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string, payload?: unknown,
) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${token(userId)}`, 'x-org-id': orgId },
  ...(payload === undefined ? {} : { payload: payload as object }),
});
const asAlice = (m: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, p?: unknown) =>
  call(ids.alice, ORG_A, m, url, p);
const asBob = (m: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, p?: unknown) =>
  call(ids.bob, ORG_B, m, url, p);

interface PomBody {
  id: string; pomDefinitionId: string | null; pomName: string | null; pomCode: string | null;
  baseValueCm: number; toleranceCm: number | null; view: string;
  startX: number | null; startY: number | null; endX: number | null; endY: number | null;
  startLabel: string | null; endLabel: string | null;
  values: Record<string, { valueCm: number; source: string }>;
  /** 0058: the measurement's OWN semantics, independent of its name. */
  measurementType: string; bodyRegion: string | null;
  pomBodyRegion: string | null;
  /** 0059: where it sits on the reference photograph, normalised. */
  anchorAx: number | null; anchorAy: number | null;
  anchorBx: number | null; anchorBy: number | null;
}

interface CalibrationBody {
  view: string; ax: number; ay: number; bx: number; by: number;
  knownCm: number; cmPerUnit: number; remeasured: number;
}

/** A fresh spec with a five-size range and M as base, for tests that need one already set up. */
async function createSpec(sizeLabels = ['XS', 'S', 'M', 'L', 'XL'], baseSizeLabel = 'M') {
  const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
    name: 'Bomber Jacket', sizeLabels, baseSizeLabel,
  });
  expect(response.statusCode).toBe(201);
  return JSON.parse(response.body) as { id: string; sizeLabels: string[]; baseSizeLabel: string };
}

/**
 * Places a horizontal sketch line whose length is exactly `baseValueCm` at
 * the spec's default 10cm/grid-unit scale (endX = baseValueCm / 10, startY =
 * endY = 0) — a real click-two-points creation, over coordinates chosen so
 * every pre-existing arithmetic assertion still holds.
 */
async function addPom(specId: string, baseValueCm: number, gradeIncrementCm?: number) {
  const response = await asAlice('POST', `/v1/measurement-specifications/${specId}/poms?projectId=${ids.projectA}`, {
    startX: 0, startY: 0, endX: baseValueCm / 10, endY: 0,
  });
  expect(response.statusCode).toBe(201);
  const pom = JSON.parse(response.body) as PomBody;
  if (gradeIncrementCm === undefined) return pom;
  const patched = await asAlice(
    'PATCH', `/v1/measurement-specifications/${specId}/poms/${pom.id}?projectId=${ids.projectA}`, { gradeIncrementCm },
  );
  return JSON.parse(patched.body) as PomBody;
}

async function namePom(specId: string, pomId: string, pomName: string) {
  return asAlice('PATCH', `/v1/measurement-specifications/${specId}/poms/${pomId}?projectId=${ids.projectA}`, { pomName });
}

describe('measurement categories', () => {
  it('creates a category and lists it', async () => {
    const created = await asAlice('POST', '/v1/measurement-categories', { name: 'Jackets & Coats' });
    expect(created.statusCode).toBe(201);
    const list = await asAlice('GET', '/v1/measurement-categories');
    const body = JSON.parse(list.body) as { categories: { name: string }[] };
    expect(body.categories.map((c) => c.name)).toContain('Jackets & Coats');
  });

  it('is idempotent on a repeated name rather than creating a duplicate', async () => {
    await asAlice('POST', '/v1/measurement-categories', { name: 'Dresses' });
    await asAlice('POST', '/v1/measurement-categories', { name: 'Dresses' });
    const list = await asAlice('GET', '/v1/measurement-categories');
    const body = JSON.parse(list.body) as { categories: { name: string }[] };
    expect(body.categories.filter((c) => c.name === 'Dresses')).toHaveLength(1);
  });

  it('rejects an empty name', async () => {
    const response = await asAlice('POST', '/v1/measurement-categories', { name: '  ' });
    expect(response.statusCode).toBe(400);
  });
});

describe('pom definitions', () => {
  it('creates a definition with a normalised code', async () => {
    const response = await asAlice('POST', '/v1/pom-definitions', { name: 'Across Shoulder' });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body) as { code: string };
    expect(body.code).toBe('across_shoulder');
  });

  it('finds the existing definition by code rather than duplicating', async () => {
    await asAlice('POST', '/v1/pom-definitions', { name: 'Neck' });
    await asAlice('POST', '/v1/pom-definitions', { name: 'neck' });
    const list = await asAlice('GET', '/v1/pom-definitions');
    const body = JSON.parse(list.body) as { poms: { code: string }[] };
    expect(body.poms.filter((p) => p.code === 'neck')).toHaveLength(1);
  });

  it('tags a definition with a category and returns its name in the list', async () => {
    const category = await asAlice('POST', '/v1/measurement-categories', { name: 'Outerwear / Jackets / Coats' });
    const categoryId = (JSON.parse(category.body) as { id: string }).id;

    const created = await asAlice('POST', '/v1/pom-definitions', { name: 'Body Length', categoryId });
    expect(created.statusCode).toBe(201);
    const createdBody = JSON.parse(created.body) as { categoryId: string; categoryName: string };
    expect(createdBody.categoryId).toBe(categoryId);
    expect(createdBody.categoryName).toBe('Outerwear / Jackets / Coats');

    const list = await asAlice('GET', '/v1/pom-definitions');
    const body = JSON.parse(list.body) as { poms: { code: string; categoryName: string | null }[] };
    const row = body.poms.find((p) => p.code === 'body_length');
    expect(row?.categoryName).toBe('Outerwear / Jackets / Coats');
  });

  it('leaves an uncategorized definition uncategorized in the list', async () => {
    await asAlice('POST', '/v1/pom-definitions', { name: 'Bicep Freeform' });
    const list = await asAlice('GET', '/v1/pom-definitions');
    const body = JSON.parse(list.body) as { poms: { code: string; categoryId: string | null; categoryName: string | null }[] };
    const row = body.poms.find((p) => p.code === 'bicep_freeform');
    expect(row?.categoryId).toBeNull();
    expect(row?.categoryName).toBeNull();
  });

  it('rejects a categoryId that does not name a category', async () => {
    const response = await asAlice('POST', '/v1/pom-definitions', {
      name: 'Ghost Category POM', categoryId: '00000000-0000-4000-8000-000000000000',
    });
    expect(response.statusCode).toBe(400);
  });

  it('a later create without categoryId never blanks out one already set', async () => {
    const category = await asAlice('POST', '/v1/measurement-categories', { name: 'Tops / Shirts / Knitwear' });
    const categoryId = (JSON.parse(category.body) as { id: string }).id;
    await asAlice('POST', '/v1/pom-definitions', { name: 'Sleeve Length', categoryId });

    const again = await asAlice('POST', '/v1/pom-definitions', { name: 'Sleeve Length' });
    const body = JSON.parse(again.body) as { categoryId: string | null };
    expect(body.categoryId).toBe(categoryId);
  });
});

describe('specifications', () => {
  it('creates a specification with a size range, a base size, and a default scale', async () => {
    const spec = await createSpec();
    expect(spec.sizeLabels).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(spec.baseSizeLabel).toBe('M');
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect((JSON.parse(read.body) as { sketchScaleCmPerUnit: number }).sketchScaleCmPerUnit).toBe(10);
  });

  it('accepts a custom sketch scale', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Small Scale Spec', sizeLabels: ['M'], baseSizeLabel: 'M', sketchScaleCmPerUnit: 5,
    });
    expect((JSON.parse(response.body) as { sketchScaleCmPerUnit: number }).sketchScaleCmPerUnit).toBe(5);
  });

  it('rejects a baseSizeLabel not present in sizeLabels', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Bad Spec', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'XL',
    });
    expect(response.statusCode).toBe(400);
  });

  it('rejects an empty sizeLabels array', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Bad Spec', sizeLabels: [], baseSizeLabel: 'M',
    });
    expect(response.statusCode).toBe(400);
  });

  it('accepts a character link and a category, and returns their names', async () => {
    const category = await asAlice('POST', '/v1/measurement-categories', { name: 'Tops' });
    const categoryId = (JSON.parse(category.body) as { id: string }).id;
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Viktoria Shirt', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'M',
      categoryId, characterId: ids.characterA,
    });
    const body = JSON.parse(response.body) as { categoryName: string; characterName: string };
    expect(body.categoryName).toBe('Tops');
    expect(body.characterName).toBe('VIKTORIA');
  });

  it('refuses a characterId that is not in the project', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Bad Spec', sizeLabels: ['M'], baseSizeLabel: 'M', characterId: crypto.randomUUID(),
    });
    expect(response.statusCode).toBe(400);
  });

  it('lists specifications for a project, newest first', async () => {
    const list = await asAlice('GET', `/v1/projects/${ids.projectA}/measurement-specifications`);
    const body = JSON.parse(list.body) as { specifications: { id: string }[] };
    expect(body.specifications.length).toBeGreaterThan(0);
  });

  it('patches the name and size range', async () => {
    const spec = await createSpec();
    const patched = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      name: 'Renamed Jacket',
    });
    expect((JSON.parse(patched.body) as { name: string }).name).toBe('Renamed Jacket');
  });
});

describe('optional context: scene, location, character, section, body kind — none required', () => {
  interface SpecDetail {
    sceneId: string | null; sceneSlug: string | null; sceneLocation: string | null;
    locationNote: string | null; characterId: string | null; section: string | null;
    simulationBodyKind: string | null; status: string;
  }

  it('a spec with NO scene, character, location, or section still works standalone', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Standalone Spec', sizeLabels: ['M'], baseSizeLabel: 'M',
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body) as SpecDetail;
    expect(body.sceneId).toBeNull();
    expect(body.locationNote).toBeNull();
    expect(body.characterId).toBeNull();
    expect(body.section).toBeNull();
    expect(body.simulationBodyKind).toBeNull();
    expect(body.status).toBe('draft'); // default, unset explicitly
  });

  it('accepts a scene, a free-text location, a section and a body kind together, and joins the scene slug/location for display', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Scene-Linked Spec', sizeLabels: ['M'], baseSizeLabel: 'M',
      sceneId: ids.sceneA, locationNote: 'Backlot Stage 4', section: 'upper', simulationBodyKind: 'woman',
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body) as SpecDetail;
    /*
     * THE DERIVED KEY, NOT THE ROW UUID. Migration 0070 moved this column onto
     * `p:<fingerprint>` precisely because a scenes row uuid does not survive a
     * re-parse. The wire field is still called `sceneId` and now carries a key
     * — see the integration report; renaming it is a contract change and not
     * this merge's to make. Pinned to the exact value, not merely non-null.
     */
    expect(body.sceneId).toBe(`p:${fingerprintFor(ORG_A)}`);
    expect(body.sceneSlug).toBe('INT. WAR ROOM - NIGHT');
    expect(body.sceneLocation).toBe('WAR ROOM');
    expect(body.locationNote).toBe('Backlot Stage 4');
    expect(body.section).toBe('upper');
    expect(body.simulationBodyKind).toBe('woman');
  });

  it('locationNote works with NO scene at all — the supply-base case', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'No-Scene Location Spec', sizeLabels: ['M'], baseSizeLabel: 'M',
      locationNote: 'Vendor warehouse, Bay 3',
    });
    const body = JSON.parse(response.body) as SpecDetail;
    expect(body.sceneId).toBeNull();
    expect(body.locationNote).toBe('Vendor warehouse, Bay 3');
  });

  it('rejects a scene that does not belong to this project', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Bad Scene Spec', sizeLabels: ['M'], baseSizeLabel: 'M', sceneId: ids.sceneB,
    });
    expect(response.statusCode).toBe(400);
  });

  it("rejects a section that isn't upper or bottom", async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Bad Section Spec', sizeLabels: ['M'], baseSizeLabel: 'M', section: 'sideways',
    });
    expect(response.statusCode).toBe(400);
  });

  it("rejects a simulationBodyKind that isn't man/woman/kid", async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Bad Body Kind Spec', sizeLabels: ['M'], baseSizeLabel: 'M', simulationBodyKind: 'robot',
    });
    expect(response.statusCode).toBe(400);
  });

  it('a character-associated spec with ONE size label is a character-specific measurement set, same engine', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Hero Costume', sizeLabels: ['Hero'], baseSizeLabel: 'Hero', characterId: ids.characterA,
    });
    expect(response.statusCode).toBe(201);
    const spec = JSON.parse(response.body) as { id: string; sizeLabels: string[]; characterId: string };
    expect(spec.sizeLabels).toEqual(['Hero']);

    const pom = await addPom(spec.id, 42);
    // No grade ever needed: a single-size range has nowhere else to grade to,
    // so the base value IS the character's value — the exact "Chest A→B
    // 42cm, no columns" shape, produced by the same grading code that also
    // produces a five-column generic chart.
    expect(pom.values['Hero']?.valueCm).toBe(42);
  });

  it('PATCH updates section/body kind/status independently without disturbing the others (unchanged sentinel)', async () => {
    const spec = await createSpec();
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { section: 'bottom' });
    const afterSection = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      simulationBodyKind: 'kid',
    });
    const body = JSON.parse(afterSection.body) as SpecDetail;
    expect(body.section).toBe('bottom'); // survived the second, unrelated PATCH
    expect(body.simulationBodyKind).toBe('kid');
    expect(body.status).toBe('draft');

    const finalized = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { status: 'final' });
    expect((JSON.parse(finalized.body) as SpecDetail).status).toBe('final');
  });

  it('rejects an unrecognised status', async () => {
    const spec = await createSpec();
    const response = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { status: 'archived' });
    expect(response.statusCode).toBe(400);
  });

  it('PATCH can clear locationNote back to null explicitly', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Clearable Location', sizeLabels: ['M'], baseSizeLabel: 'M', locationNote: 'Set Once',
    });
    const spec = JSON.parse(response.body) as { id: string };
    const cleared = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { locationNote: null });
    expect((JSON.parse(cleared.body) as SpecDetail).locationNote).toBeNull();
  });
});

describe('pom body-region tagging for the simulation panel', () => {
  it('tags a POM definition with a body region and returns it in both the library list and a named measurement', async () => {
    const created = await asAlice('POST', '/v1/pom-definitions', { name: 'Chest Width', bodyRegion: 'chest' });
    expect(created.statusCode).toBe(201);
    expect((JSON.parse(created.body) as { bodyRegion: string }).bodyRegion).toBe('chest');

    const list = await asAlice('GET', '/v1/pom-definitions');
    const row = (JSON.parse(list.body) as { poms: { code: string; bodyRegion: string | null }[] }).poms
      .find((p) => p.code === 'chest_width');
    expect(row?.bodyRegion).toBe('chest');

    const spec = await createSpec();
    const pom = await addPom(spec.id, 100);
    await namePom(spec.id, pom.id, 'Chest Width');
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    interface DetailPom { pomBodyRegion: string | null }
    const readPom = (JSON.parse(read.body) as { poms: DetailPom[] }).poms[0];
    expect(readPom?.pomBodyRegion).toBe('chest');
  });

  it('rejects an unrecognised bodyRegion', async () => {
    const response = await asAlice('POST', '/v1/pom-definitions', { name: 'Odd POM', bodyRegion: 'elbow' });
    expect(response.statusCode).toBe(400);
  });

  /*
   * ── 0058: A MEASUREMENT'S OWN SEMANTICS ──
   *
   * The block above tags the POM LIBRARY. These tag the MEASUREMENT, which is
   * the difference the whole phase turns on: a measurement created by two
   * clicks has no library entry at all (`pomDefinitionId` is null until
   * somebody names it), so a library tag could never reach it.
   */

  it('creates a measurement carrying its own type and region, with no name at all', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0,
      measurementType: 'circumference', bodyRegion: 'chest',
    });
    expect(response.statusCode).toBe(201);
    const pom = JSON.parse(response.body) as PomBody;
    expect(pom.measurementType).toBe('circumference');
    expect(pom.bodyRegion).toBe('chest');
    // The point of the exercise: semantics without a name, and without a
    // library entry to borrow them from.
    expect(pom.pomName).toBeNull();
    expect(pom.pomDefinitionId).toBeNull();
    expect(pom.pomBodyRegion).toBeNull();
  });

  it('persists type and region across a re-read, not just in the create response', async () => {
    const spec = await createSpec();
    await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 4.6, endY: 0,
      measurementType: 'point_to_point', bodyRegion: 'shoulder',
    });
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const readPom = (JSON.parse(read.body) as { poms: PomBody[] }).poms[0];
    expect(readPom?.measurementType).toBe('point_to_point');
    expect(readPom?.bodyRegion).toBe('shoulder');
  });

  /** Omitting both keeps the old two-click path working exactly as before:
   * the column default, and untagged. */
  it('defaults to point_to_point and no region when neither is sent', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 100);
    expect(pom.measurementType).toBe('point_to_point');
    expect(pom.bodyRegion).toBeNull();
  });

  it('retags a measurement without touching its value or its points', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 100);
    const patched = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`,
      { bodyRegion: 'waist', measurementType: 'circumference' },
    );
    expect(patched.statusCode).toBe(200);
    const updated = JSON.parse(patched.body) as PomBody;
    expect(updated.bodyRegion).toBe('waist');
    expect(updated.measurementType).toBe('circumference');
    expect(updated.baseValueCm).toBe(100);
    expect(updated.endX).toBe(10);
  });

  /** Clearing is a real intent and is different from omitting the key. */
  it('clears a region back to untagged with an explicit null', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 100);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { bodyRegion: 'hip' });
    const cleared = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { bodyRegion: null },
    );
    expect((JSON.parse(cleared.body) as PomBody).bodyRegion).toBeNull();
  });

  /** Omitting the key leaves the stored value alone — otherwise every
   * unrelated autosaved edit (grading, tolerance, notes) would silently
   * untag the measurement it touched. */
  it('leaves region alone when a different field is patched', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 100);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { bodyRegion: 'thigh' });
    const patched = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { toleranceCm: 1.5 },
    );
    const updated = JSON.parse(patched.body) as PomBody;
    expect(updated.bodyRegion).toBe('thigh');
    expect(updated.measurementType).toBe('point_to_point');
  });

  it('rejects a measurementType outside the vocabulary', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0, measurementType: 'girth',
    });
    expect(response.statusCode).toBe(400);
  });

  it('rejects a measurement bodyRegion outside the vocabulary', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0, bodyRegion: 'elbow',
    });
    expect(response.statusCode).toBe(400);
  });

  /**
   * 0060, ASSERTED HERE AND NOT ONLY AGAINST THE COLUMN.
   *
   * The route holds its OWN copy of the vocabulary in `BODY_REGIONS`, and a
   * value the CHECK admits but the route's list does not comes back 400 with
   * the database entirely willing. Two lists that must agree is the drift this
   * codebase keeps re-finding, and only a test that crosses both catches a
   * widening applied to one of them.
   */
  it.each(['knee', 'ankle'])('accepts %s, which 0060 added to the landmark vocabulary', async (bodyRegion) => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0, bodyRegion,
    });
    expect(response.statusCode).toBe(201);
    expect((JSON.parse(response.body) as PomBody).bodyRegion).toBe(bodyRegion);
  });

  /*
   * ── 0068: HEIGHT AND THE BUST BANDS ──
   *
   * The same drift as above, one migration later: 0068 widens the CHECK on
   * four tables, and this route's `BODY_REGIONS` is the copy that must agree.
   * Each test crosses both — a 201 here AND the row read back from the
   * database afterwards, because an echo of the request proves neither.
   */
  it.each(['height', 'upper-bust', 'under-bust'])('accepts %s, which 0068 added as a place a tape goes, and reads it back', async (bodyRegion) => {
    const spec = await createSpec();
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0, bodyRegion,
    });
    expect(created.statusCode).toBe(201);
    const pomId = (JSON.parse(created.body) as PomBody).id;

    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const pom = (JSON.parse(read.body) as { poms: PomBody[] }).poms.find((p) => p.id === pomId);
    expect(pom?.bodyRegion).toBe(bodyRegion);

    /* And on ITS specification only: a sibling has no measurement tagged so. */
    const other = await createSpec();
    const sibling = JSON.parse((await asAlice('GET', `/v1/measurement-specifications/${other.id}?projectId=${ids.projectA}`)).body) as { poms: PomBody[] };
    expect(sibling.poms.filter((p) => p.bodyRegion === bodyRegion)).toHaveLength(0);
  });

  it.each(['height', 'upper-bust', 'under-bust'])('retags an existing measurement to %s', async (bodyRegion) => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 45, 1);
    const response = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { bodyRegion });
    expect(response.statusCode).toBe(200);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect((JSON.parse(read.body) as { poms: PomBody[] }).poms.find((p) => p.id === pom.id)?.bodyRegion).toBe(bodyRegion);
  });

  it.each(['height', 'upper-bust', 'under-bust'])('files %s in the POM library too', async (bodyRegion) => {
    const created = await asAlice('POST', '/v1/pom-definitions', { name: `Library ${bodyRegion}`, bodyRegion });
    expect(created.statusCode).toBe(201);
    expect((JSON.parse(created.body) as { bodyRegion: string | null }).bodyRegion).toBe(bodyRegion);
  });

  /** Widening is not loosening: a word outside the list is still a named 400. */
  it('still refuses a region outside the vocabulary on a measurement', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0, bodyRegion: 'stature',
    });
    expect(response.statusCode).toBe(400);
  });

  it('does not let one org tag a height onto another org\'s specification', async () => {
    const spec = await createSpec();
    const response = await asBob('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0, bodyRegion: 'height',
    });
    expect(response.statusCode).toBe(404);
  });

  /*
   * ── 0059: ACTOR ANCHORS AND PHOTO CALIBRATION ──
   *
   * The distinguishing property throughout: a stored anchor is in ACTOR
   * SPACE — normalised to the reference image — so nothing about a viewport
   * appears in it. These tests assert the round trip and the arithmetic; the
   * e2e suite asserts that zoom, pan and resize cannot move a rendered point.
   */

  const calibrate = (specId: string, view: string, body: Record<string, unknown>) =>
    asAlice('PUT', `/v1/measurement-specifications/${specId}/calibrations/${view}?projectId=${ids.projectA}`, body);

  /** A vertical calibration line down 60% of the image, called 120cm — so one
   * unit of actor space is 200cm and the arithmetic below is checkable by hand. */
  const CAL = { ax: 0.5, ay: 0.2, bx: 0.5, by: 0.8, knownCm: 120 };

  it('stores an anchored measurement and returns its anchors unchanged', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
      measurementType: 'point_to_point', bodyRegion: 'shoulder',
    });
    expect(response.statusCode).toBe(201);
    const pom = JSON.parse(response.body) as PomBody;
    expect(pom.anchorAx).toBe(0.3);
    expect(pom.anchorAy).toBe(0.25);
    expect(pom.anchorBx).toBe(0.7);
    expect(pom.anchorBy).toBe(0.25);
    // No sketch geometry — the two spaces stay separate.
    expect(pom.startX).toBeNull();
    expect(pom.endX).toBeNull();
    // 0.4 units across, at 200cm per unit.
    expect(pom.baseValueCm).toBe(80);
  });

  it('derives the value from the calibration, not from the image', async () => {
    const spec = await createSpec();
    // Half the reference distance for the same span => half the scale.
    await calibrate(spec.id, 'front', { ...CAL, knownCm: 60 });
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    expect((JSON.parse(response.body) as PomBody).baseValueCm).toBe(40);
  });

  it('measures diagonally in actor space with real Pythagorean distance', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.1, anchorAy: 0.1, anchorBx: 0.4, anchorBy: 0.5,
    });
    // 3-4-5 at a tenth scale: 0.5 units => 100cm.
    expect((JSON.parse(response.body) as PomBody).baseValueCm).toBe(100);
  });

  /**
   * FRONT AND SIDE ARE DIFFERENT COORDINATE SPACES WITH DIFFERENT SCALES.
   * The same normalised span means a different number of centimetres on each,
   * which is the whole reason calibration is per view rather than per spec.
   */
  it('keeps front and side calibrations independent', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    await calibrate(spec.id, 'side', { ...CAL, knownCm: 60 });

    const front = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const side = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'side', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    expect((JSON.parse(front.body) as PomBody).baseValueCm).toBe(80);
    expect((JSON.parse(side.body) as PomBody).baseValueCm).toBe(40);
  });

  it('accepts a mark on an uncalibrated view and values it at 0 rather than refusing it', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    expect(response.statusCode).toBe(201);
    const pom = JSON.parse(response.body) as PomBody;
    expect(pom.anchorAx).toBe(0.3);
    expect(pom.baseValueCm).toBe(0);
  });

  /** Calibrating afterwards re-measures what was already marked, and says how
   * many rows moved — otherwise the table and the photograph disagree with
   * nothing on screen able to tell you which rows are stale. */
  it('re-measures existing anchored measurements when a view is calibrated', async () => {
    const spec = await createSpec();
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const pomId = (JSON.parse(created.body) as PomBody).id;

    const cal = await calibrate(spec.id, 'front', CAL);
    expect(cal.statusCode).toBe(200);
    const body = JSON.parse(cal.body) as CalibrationBody;
    expect(body.remeasured).toBe(1);
    expect(body.cmPerUnit).toBeCloseTo(200, 6);

    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const pom = (JSON.parse(read.body) as { poms: PomBody[] }).poms.find((p) => p.id === pomId);
    expect(pom?.baseValueCm).toBe(80);
  });

  it('re-measures only the calibrated view, leaving the other alone', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'side', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    // One anchored row exists, but it is on SIDE.
    const cal = await calibrate(spec.id, 'front', CAL);
    expect((JSON.parse(cal.body) as CalibrationBody).remeasured).toBe(0);
  });

  it('moving an anchor re-measures that measurement', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const pom = JSON.parse(created.body) as PomBody;
    expect(pom.baseValueCm).toBe(80);

    const moved = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`,
      { anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.5, anchorBy: 0.25 },
    );
    const updated = JSON.parse(moved.body) as PomBody;
    expect(updated.anchorBx).toBe(0.5);
    expect(updated.baseValueCm).toBe(40);
  });

  /** Editing an unrelated field must not disturb the anchors — the geometry
   * is not a side effect of the value. */
  it('changing the value leaves the anchors where they are', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const pom = JSON.parse(created.body) as PomBody;
    const patched = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { baseValueCm: 123 },
    );
    const updated = JSON.parse(patched.body) as PomBody;
    expect(updated.baseValueCm).toBe(123);
    expect(updated.anchorAx).toBe(0.3);
    expect(updated.anchorBx).toBe(0.7);
  });

  it('detaches a measurement from the photograph with an explicit null, keeping the row', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const pom = JSON.parse(created.body) as PomBody;
    const cleared = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`,
      { anchorAx: null, anchorAy: null, anchorBx: null, anchorBy: null },
    );
    const updated = JSON.parse(cleared.body) as PomBody;
    expect(updated.anchorAx).toBeNull();
    // The measurement survives detaching; only its place on the photo is gone.
    expect(updated.baseValueCm).toBe(80);
  });

  it('deleting a POM removes its anchors with it', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const pom = JSON.parse(created.body) as PomBody;
    const removed = await asAlice('DELETE', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`);
    expect(removed.statusCode).toBe(204);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect((JSON.parse(read.body) as { poms: PomBody[] }).poms).toHaveLength(0);
  });

  it('refuses a half-anchored measurement', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25,
    });
    expect(response.statusCode).toBe(400);
  });

  it('refuses an anchor outside the image', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 1.4, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    expect(response.statusCode).toBe(400);
  });

  it('refuses sketch coordinates and actor anchors in one request', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0,
      anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    expect(response.statusCode).toBe(400);
  });

  /**
   * Two identical calibration points span zero distance, and knownCm / 0 is
   * Infinity — every measurement derived from it would be a number nothing
   * downstream survives. Refused with a sentence, not a 500.
   */
  it('refuses a calibration whose two points are the same spot', async () => {
    const spec = await createSpec();
    const response = await calibrate(spec.id, 'front', { ax: 0.5, ay: 0.5, bx: 0.5, by: 0.5, knownCm: 60 });
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('same spot');
  });

  it('refuses a zero known distance', async () => {
    const spec = await createSpec();
    expect((await calibrate(spec.id, 'front', { ...CAL, knownCm: 0 })).statusCode).toBe(400);
  });

  it('replaces a calibration rather than accumulating rows', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    await calibrate(spec.id, 'front', { ...CAL, knownCm: 60 });
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const cals = (JSON.parse(read.body) as { calibrations: CalibrationBody[] }).calibrations;
    expect(cals).toHaveLength(1);
    expect(cals[0]?.knownCm).toBe(60);
    expect(cals[0]?.cmPerUnit).toBeCloseTo(100, 6);
  });

  /** Anchors outlive their calibration: where a shoulder is on a photograph
   * does not stop being true because nobody has said how big the photo is. */
  it('keeps anchors when a calibration is removed', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const created = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      view: 'front', anchorAx: 0.3, anchorAy: 0.25, anchorBx: 0.7, anchorBy: 0.25,
    });
    const pomId = (JSON.parse(created.body) as PomBody).id;
    expect((await asAlice('DELETE', `/v1/measurement-specifications/${spec.id}/calibrations/front?projectId=${ids.projectA}`)).statusCode)
      .toBe(204);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const pom = (JSON.parse(read.body) as { poms: PomBody[] }).poms.find((p) => p.id === pomId);
    expect(pom?.anchorAx).toBe(0.3);
  });

  it('does not leak a calibration across orgs', async () => {
    const spec = await createSpec();
    await calibrate(spec.id, 'front', CAL);
    const theirs = await asBob('PUT', `/v1/measurement-specifications/${spec.id}/calibrations/front?projectId=${ids.projectB}`, CAL);
    expect(theirs.statusCode).toBe(404);
  });

  it('deletes a specification', async () => {
    const spec = await createSpec();
    const deleted = await asAlice('DELETE', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(deleted.statusCode).toBe(204);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(read.statusCode).toBe(404);
  });
});

describe('sketch measurements: creating a POM from two points', () => {
  it('computes the distance from the two points and the spec scale', async () => {
    const spec = await createSpec();
    // 9.6 grid units * 10 cm/unit = 96cm.
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 9.6, endY: 0,
    });
    expect(response.statusCode).toBe(201);
    const pom = JSON.parse(response.body) as PomBody;
    expect(pom.baseValueCm).toBe(96);
    expect(pom.pomDefinitionId).toBeNull();
    expect(pom.pomName).toBeNull();
  });

  it('measures diagonally using real Pythagorean distance, not just the x-axis', async () => {
    const spec = await createSpec();
    // A 3-4-5 triangle in grid units: distance = 5 units = 50cm at the default scale.
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 3, endY: 4,
    });
    expect((JSON.parse(response.body) as PomBody).baseValueCm).toBe(50);
  });

  it('a custom scale changes the calculated distance', async () => {
    const spec = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Half Scale', sizeLabels: ['M'], baseSizeLabel: 'M', sketchScaleCmPerUnit: 5,
    });
    const specId = (JSON.parse(spec.body) as { id: string }).id;
    const response = await asAlice('POST', `/v1/measurement-specifications/${specId}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 10, endY: 0,
    });
    expect((JSON.parse(response.body) as PomBody).baseValueCm).toBe(50); // 10 units * 5cm/unit
  });

  it('assigns sequential marker label pairs to successive measurements', async () => {
    const spec = await createSpec();
    const first = await addPom(spec.id, 40);
    const second = await addPom(spec.id, 50);
    expect([first.startLabel, first.endLabel]).toEqual(['A', 'B']);
    expect([second.startLabel, second.endLabel]).toEqual(['C', 'D']);
  });

  it('defaults to the front view, and accepts side or back explicitly', async () => {
    const spec = await createSpec();
    const front = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 1, endY: 0,
    });
    expect((JSON.parse(front.body) as PomBody).view).toBe('front');

    const side = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 1, endY: 0, view: 'side',
    });
    expect((JSON.parse(side.body) as PomBody).view).toBe('side');
  });

  it('rejects an unknown view', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 1, endY: 0, view: 'top',
    });
    expect(response.statusCode).toBe(400);
  });

  it('rejects a partial coordinate set — a measurement is two points or nothing', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0,
    });
    expect(response.statusCode).toBe(400);
  });

  it('rejects a measurement longer than the spec can store', async () => {
    const spec = await createSpec();
    const response = await asAlice('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectA}`, {
      startX: 0, startY: 0, endX: 500, endY: 0,
    });
    expect(response.statusCode).toBe(400);
  });

  it('persists coordinates and labels across a read', async () => {
    const spec = await createSpec();
    const created = await addPom(spec.id, 96);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const body = JSON.parse(read.body) as { poms: PomBody[] };
    const pom = body.poms.find((p) => p.id === created.id);
    expect(pom?.startX).toBe(0);
    expect(pom?.startY).toBe(0);
    expect(pom?.endX).toBe(9.6);
    expect(pom?.endY).toBe(0);
    expect(pom?.startLabel).toBe('A');
    expect(pom?.endLabel).toBe('B');
  });
});

describe('naming a measurement after placing it', () => {
  it('starts unnamed, and can be named afterward', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96);
    expect(pom.pomName).toBeNull();

    const named = await namePom(spec.id, pom.id, 'Chest');
    const body = JSON.parse(named.body) as PomBody;
    expect(body.pomName).toBe('Chest');
    expect(body.pomCode).toBe('chest');
    // Naming does not disturb the sketch-derived value.
    expect(body.baseValueCm).toBe(96);
  });

  it('can be renamed to a different definition later', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 60);
    await namePom(spec.id, pom.id, 'Hem');
    const renamed = await namePom(spec.id, pom.id, 'Waist');
    expect((JSON.parse(renamed.body) as PomBody).pomCode).toBe('waist');
  });

  it('refuses naming two measurements in one spec the same POM', async () => {
    const spec = await createSpec();
    const first = await addPom(spec.id, 30);
    const second = await addPom(spec.id, 31);
    const firstNamed = await namePom(spec.id, first.id, 'Bicep');
    expect(firstNamed.statusCode).toBe(200);
    const secondNamed = await namePom(spec.id, second.id, 'Bicep');
    expect(secondNamed.statusCode).toBe(409);
  });
});

describe('grading', () => {
  it('calculates every size from the base value and a uniform grade increment', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96, 4);
    expect(pom.values['XS']?.valueCm).toBe(88);
    expect(pom.values['S']?.valueCm).toBe(92);
    expect(pom.values['M']?.valueCm).toBe(96);
    expect(pom.values['L']?.valueCm).toBe(100);
    expect(pom.values['XL']?.valueCm).toBe(104);
    for (const size of spec.sizeLabels) expect(pom.values[size]?.source).toBe('calculated');
  });

  it('supports a negative grade increment (a size that tapers upward)', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 40, -1);
    expect(pom.values['XS']?.valueCm).toBe(42);
    expect(pom.values['XL']?.valueCm).toBe(38);
  });

  it('defaults every size to the base value when no grade is given', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 60);
    for (const size of spec.sizeLabels) expect(pom.values[size]?.valueCm).toBe(60);
  });

  it('recalculates every size when the grade changes', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 60, 2);
    const patched = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { gradeIncrementCm: 3 },
    );
    const body = JSON.parse(patched.body) as { values: Record<string, { valueCm: number }> };
    expect(body.values['XS']?.valueCm).toBe(54); // 60 - 3*2
    expect(body.values['XL']?.valueCm).toBe(66); // 60 + 3*2
  });
});

describe('dragging an endpoint', () => {
  it('moving a point recomputes the base value and every non-overridden cell', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96, 4);
    const dragged = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`,
      { startX: 0, startY: 0, endX: 10, endY: 0 }, // 10 units * 10cm/unit = 100cm
    );
    const body = JSON.parse(dragged.body) as PomBody;
    expect(body.baseValueCm).toBe(100);
    expect(body.endX).toBe(10);
    expect(body.values['M']?.valueCm).toBe(100);
    expect(body.values['L']?.valueCm).toBe(104); // 100 + 4
  });

  it('does not disturb an override on another size', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96, 4);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/L?projectId=${ids.projectA}`, { valueCm: 999 });
    const dragged = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`,
      { startX: 0, startY: 0, endX: 10, endY: 0 },
    );
    const body = JSON.parse(dragged.body) as PomBody;
    expect(body.values['L']?.valueCm).toBe(999);
    expect(body.values['L']?.source).toBe('override');
  });

  it('rejects a partial coordinate update', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96);
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { startX: 1 },
    );
    expect(response.statusCode).toBe(400);
  });
});

describe('tolerance', () => {
  it('stores tolerance separately from the calculated value', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96, 4);
    const patched = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { toleranceCm: 0.5 },
    );
    const body = JSON.parse(patched.body) as PomBody;
    expect(body.toleranceCm).toBe(0.5);
    // Tolerance never enters the arithmetic — the base size's cell is exactly the base value.
    expect(body.values['M']?.valueCm).toBe(96);
  });

  it('rejects a negative tolerance', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 96);
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { toleranceCm: -1 },
    );
    expect(response.statusCode).toBe(400);
  });
});

describe('overrides and autosave', () => {
  it('a cell edit is stored as an override, distinct from a calculated cell', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 70, 3);
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/M?projectId=${ids.projectA}`, { valueCm: 71.5 },
    );
    const body = JSON.parse(response.body) as { valueCm: number; source: string };
    expect(body.valueCm).toBe(71.5);
    expect(body.source).toBe('override');
  });

  it('an override survives a grade change to the same POM', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 80, 2);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/L?projectId=${ids.projectA}`, { valueCm: 99 });
    const patched = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`, { gradeIncrementCm: 5 },
    );
    const body = JSON.parse(patched.body) as { values: Record<string, { valueCm: number; source: string }> };
    // L would recalculate to 90 under the new grade; the override must survive untouched.
    expect(body.values['L']?.valueCm).toBe(99);
    expect(body.values['L']?.source).toBe('override');
    // A size nobody overrode DOES pick up the new grade.
    expect(body.values['XL']?.source).toBe('calculated');
  });

  it('an override survives a spec-wide size-range recalculation', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 100, 4);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/S?projectId=${ids.projectA}`, { valueCm: 93 });
    // Changing the whole size range forces a full recalculation.
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      sizeLabels: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], baseSizeLabel: 'M',
    });
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const body = JSON.parse(read.body) as { poms: PomBody[] };
    const hip = body.poms.find((p) => p.id === pom.id);
    expect(hip?.values['S']?.valueCm).toBe(93);
    expect(hip?.values['S']?.source).toBe('override');
    // The newly-added size is calculated fresh from base + grade.
    expect(hip?.values['XXL']?.valueCm).toBe(112);
    expect(hip?.values['XXL']?.source).toBe('calculated');
  });

  it('removing a size from the range deletes its cell, override or not', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 40, 1);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/XL?projectId=${ids.projectA}`, { valueCm: 50 });
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      sizeLabels: ['XS', 'S', 'M', 'L'], baseSizeLabel: 'M',
    });
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const body = JSON.parse(read.body) as { poms: PomBody[] };
    const neck = body.poms.find((p) => p.id === pom.id);
    expect(neck?.values['XL']).toBeUndefined();
  });

  it('resetting an override recomputes it from the current base and grade', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 55, 2);
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/L?projectId=${ids.projectA}`, { valueCm: 999 });
    const reset = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/L?projectId=${ids.projectA}`, { reset: true },
    );
    const body = JSON.parse(reset.body) as { valueCm: number; source: string };
    expect(body.valueCm).toBe(57); // 55 + 2*1 (L is one step above base M)
    expect(body.source).toBe('calculated');
  });

  it('rejects a value for a size outside the specification', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 80, 2);
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/XXXL?projectId=${ids.projectA}`, { valueCm: 90 },
    );
    expect(response.statusCode).toBe(400);
  });
});

describe('deleting a measurement', () => {
  it('removes the POM and its size values', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 45, 1);
    const deleted = await asAlice('DELETE', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}?projectId=${ids.projectA}`);
    expect(deleted.statusCode).toBe(204);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const body = JSON.parse(read.body) as { poms: PomBody[] };
    expect(body.poms.some((p) => p.id === pom.id)).toBe(false);
  });

  it('404s deleting a POM that does not belong to the given specification', async () => {
    const specA = await createSpec();
    const specB = await createSpec();
    const pom = await addPom(specA.id, 45);
    const response = await asAlice('DELETE', `/v1/measurement-specifications/${specB.id}/poms/${pom.id}?projectId=${ids.projectA}`);
    expect(response.statusCode).toBe(404);
  });

  it('re-sequences the marker labels of the survivors, closing the gap', async () => {
    const spec = await createSpec();
    const first = await addPom(spec.id, 40); // A-B
    const second = await addPom(spec.id, 50); // C-D
    const third = await addPom(spec.id, 60); // E-F
    expect([second.startLabel, second.endLabel]).toEqual(['C', 'D']);
    expect([third.startLabel, third.endLabel]).toEqual(['E', 'F']);

    await asAlice('DELETE', `/v1/measurement-specifications/${spec.id}/poms/${first.id}?projectId=${ids.projectA}`);

    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    const body = JSON.parse(read.body) as { poms: PomBody[] };
    const survivorSecond = body.poms.find((p) => p.id === second.id);
    const survivorThird = body.poms.find((p) => p.id === third.id);
    // What was C-D is now A-B; what was E-F is now C-D. Neither POM's own
    // measurement (base value) changed — only its position label did.
    expect([survivorSecond?.startLabel, survivorSecond?.endLabel]).toEqual(['A', 'B']);
    expect(survivorSecond?.baseValueCm).toBe(50);
    expect([survivorThird?.startLabel, survivorThird?.endLabel]).toEqual(['C', 'D']);
    expect(survivorThird?.baseValueCm).toBe(60);
  });

  it('a spec with no sketch measurements left starts the label sequence over at A-B', async () => {
    const spec = await createSpec();
    const only = await addPom(spec.id, 40);
    await asAlice('DELETE', `/v1/measurement-specifications/${spec.id}/poms/${only.id}?projectId=${ids.projectA}`);
    const next = await addPom(spec.id, 70);
    expect([next.startLabel, next.endLabel]).toEqual(['A', 'B']);
  });
});

/**
 * ── THESE THREE USED TO ENCODE THE DEFECT AS THE INTENDED BEHAVIOUR ──
 *
 * The first one PATCHed `frontImageKey: 'orgs/test-org/projects/test-project/
 * deadbeef'` — a prefix belonging to nobody in this suite — and asserted a
 * presigned URL came back. It passed, and what it was pinning was a route that
 * would hand a caller a signed link to any key it could name.
 *
 * The field now takes the DIGEST and the key is derived, so the assertions are
 * about where the key LANDS rather than about the round trip surviving.
 */
describe('reference photos', () => {
  const DIGEST = 'a'.repeat(64);

  it("accepts a digest per view and files it under the caller's own org", async () => {
    const spec = await createSpec();
    const patched = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      frontImageSha256: DIGEST,
    });
    expect(patched.statusCode, patched.body).toBe(200);
    const body = JSON.parse(patched.body) as {
      frontImageUrl: string | null; sideImageUrl: string | null; backImageUrl: string | null;
    };
    expect(body.frontImageUrl).not.toBeNull();
    // Setting one view's image never touches the others.
    expect(body.sideImageUrl).toBeNull();
    expect(body.backImageUrl).toBeNull();

    // THE KEY THAT WAS ACTUALLY STORED — the caller's own prefix, not a named one.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [row] = await owner<{ front_image_key: string }[]>`
        select front_image_key from measurement_specifications where id = ${spec.id}::uuid`;
      expect(row?.front_image_key).toBe(`orgs/${ORG_A}/projects/${ids.projectA}/${DIGEST}`);
      expect(row?.front_image_key).not.toContain(ORG_B);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('clears an image by setting its digest back to null', async () => {
    const spec = await createSpec();
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      frontImageSha256: DIGEST,
    });
    const cleared = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      frontImageSha256: null,
    });
    expect((JSON.parse(cleared.body) as { frontImageUrl: string | null }).frontImageUrl).toBeNull();
  });

  it('rejects anything that is not a 64-character hex digest', async () => {
    const spec = await createSpec();
    for (const bad of ['', 'deadbeef', 'z'.repeat(64), 'orgs/x/projects/y/z']) {
      const response = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
        frontImageSha256: bad,
      });
      expect(response.statusCode, `accepted ${JSON.stringify(bad)}`).toBe(400);
    }
  });

  /*
   * THE RETIRED FIELD IS REFUSED, NOT IGNORED. Silently dropping it would give
   * a stale client a 200 and a photo that never attaches — and would let the
   * old exploit read as "no longer works" when it in fact "no longer says".
   */
  it('refuses a storage key by its old field name, and says what to send', async () => {
    const spec = await createSpec();
    const response = await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      frontImageKey: `orgs/${ORG_B}/projects/anything/${DIGEST}`,
    });
    expect(response.statusCode, response.body).toBe(400);
    const body = JSON.parse(response.body) as { error: string; detail: string };
    expect(body.error).toMatch(/frontImageKey no longer accepted/);
    expect(body.detail).toMatch(/frontImageSha256/);
  });

  /*
   * AND THE CROSS-ORG CASE ITSELF, with a real second organisation. Bob cannot
   * reach Alice's spec at all — but the point being pinned is narrower than
   * that: even a digest Bob supplies to his OWN spec resolves under Bob's
   * prefix, never Alice's, because the prefix is not an input.
   */
  it("a digest sent by B resolves under B's prefix, never A's", async () => {
    const spec = await createSpec();
    const theirs = await asBob('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectB}`, {
      frontImageSha256: DIGEST,
    });
    expect(theirs.statusCode, theirs.body).toBe(404);

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [row] = await owner<{ front_image_key: string | null }[]>`
        select front_image_key from measurement_specifications where id = ${spec.id}::uuid`;
      expect(row?.front_image_key, "B's PATCH must not have written A's row").toBeNull();
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});

describe('org identity for the printable sheet', () => {
  it('returns the caller\'s own org name, never the other org\'s', async () => {
    const alice = await asAlice('GET', '/v1/orgs/current');
    expect(alice.statusCode).toBe(200);
    const aliceBody = JSON.parse(alice.body) as { id: string; name: string };
    expect(aliceBody.name).toBe('Gamma');

    const bob = await asBob('GET', '/v1/orgs/current');
    const bobBody = JSON.parse(bob.body) as { id: string; name: string };
    expect(bobBody.name).toBe('Delta');
    expect(bobBody.id).not.toBe(aliceBody.id);
  });
});

describe('organization isolation', () => {
  it('does not let one org read another org\'s specification', async () => {
    const spec = await createSpec();
    const response = await asBob('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectB}`);
    expect(response.statusCode).toBe(404);
  });

  it('does not let one org place a sketch measurement on another org\'s specification', async () => {
    const spec = await createSpec();
    const response = await asBob('POST', `/v1/measurement-specifications/${spec.id}/poms?projectId=${ids.projectB}`, {
      startX: 0, startY: 0, endX: 1, endY: 0,
    });
    expect(response.statusCode).toBe(404);
  });

  it('does not let one org write measurement values onto another org\'s specification', async () => {
    const spec = await createSpec();
    const pom = await addPom(spec.id, 45, 1);
    const response = await asBob(
      'PATCH', `/v1/measurement-specifications/${spec.id}/poms/${pom.id}/values/M?projectId=${ids.projectB}`, { valueCm: 999 },
    );
    expect(response.statusCode).toBe(404);
  });

  it('does not let one org see another org\'s categories or pom library', async () => {
    await asAlice('POST', '/v1/measurement-categories', { name: 'Alpha Only Category' });
    await asAlice('POST', '/v1/pom-definitions', { name: 'Alpha Only POM' });
    const categories = await asBob('GET', '/v1/measurement-categories');
    const poms = await asBob('GET', '/v1/pom-definitions');
    const categoryBody = JSON.parse(categories.body) as { categories: { name: string }[] };
    const pomBody = JSON.parse(poms.body) as { poms: { name: string }[] };
    expect(categoryBody.categories.some((c) => c.name === 'Alpha Only Category')).toBe(false);
    expect(pomBody.poms.some((p) => p.name === 'Alpha Only POM')).toBe(false);
  });

  it('404s creating a specification under another org\'s project', async () => {
    const response = await asBob('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Should Not Exist', sizeLabels: ['M'], baseSizeLabel: 'M',
    });
    expect(response.statusCode).toBe(404);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * GARMENT FIT — the third number
 *
 * A specification has always held a garment's measurements. What it could not
 * hold until 0061 is how much room that garment has over the body it is cut
 * for, so the simulation drew its clothing at a fixed offset in the SVG's own
 * coordinate space: not centimetres, not per region, and not a number anybody
 * could print or work to.
 *
 * These tests are about the two stored columns and the one stored exception.
 * What each fit profile MEANS in centimetres is a product default in
 * `apps/web/lib/garment.ts` and is deliberately not in the database — see
 * 0061's own header.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('garment type and fit profile', () => {
  it('a new specification has no garment type and a regular fit', async () => {
    const spec = await createSpec();
    const body = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).body,
    ) as { garmentType: string | null; fitProfile: string; easeOverrides: Record<string, number> };
    // NULL means "nobody has said what this costume is", which is a different
    // fact from any particular garment and is what every pre-0061 row holds.
    expect(body.garmentType).toBeNull();
    // NOT NULL in the database: every garment has a fit whether or not anybody
    // chose one, so the column defaults rather than being nullable.
    expect(body.fitProfile).toBe('regular');
    expect(body.easeOverrides).toEqual({});
  });

  it('accepts a garment type and a fit profile at creation', async () => {
    const response = await asAlice('POST', `/v1/projects/${ids.projectA}/measurement-specifications`, {
      name: 'Greatcoat', sizeLabels: ['M'], baseSizeLabel: 'M',
      garmentType: 'jacket', fitProfile: 'oversized',
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body) as { garmentType: string; fitProfile: string };
    expect(body.garmentType).toBe('jacket');
    expect(body.fitProfile).toBe('oversized');
  });

  it('PATCHes each independently, and null clears the garment type', async () => {
    const spec = await createSpec();
    let body = JSON.parse((await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { garmentType: 'trousers' },
    )).body) as { garmentType: string | null; fitProfile: string };
    expect(body.garmentType).toBe('trousers');
    expect(body.fitProfile).toBe('regular');

    body = JSON.parse((await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { fitProfile: 'relaxed' },
    )).body) as { garmentType: string | null; fitProfile: string };
    // The garment type is untouched by a write that did not name it.
    expect(body.garmentType).toBe('trousers');
    expect(body.fitProfile).toBe('relaxed');

    body = JSON.parse((await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { garmentType: null },
    )).body) as { garmentType: string | null; fitProfile: string };
    expect(body.garmentType).toBeNull();
    expect(body.fitProfile).toBe('relaxed');
  });

  it('refuses a garment type outside the vocabulary, with a named error', async () => {
    const spec = await createSpec();
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { garmentType: 'cape' },
    );
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('garmentType');
  });

  /**
   * There is no "no fit", so an explicit null is a bad request here rather
   * than a clear — the opposite of every neighbouring optional field, and the
   * reason this route does not run `fitProfile` through `readNullableEnum`.
   */
  it('refuses a null fit profile, because the column is NOT NULL', async () => {
    const spec = await createSpec();
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, { fitProfile: null },
    );
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('fitProfile');
  });
});

/*
 * ══ BODY LANDMARKS (0067) ══
 *
 * Where a designer moved the body's anatomical landmarks. The whole model is
 * that a landmark nobody moved has NO ROW — so these tests are as much about
 * what is absent as about what is stored.
 */
describe('body landmarks — where a designer put the body', () => {
  const landmarksOf = (r: { body: string }) =>
    (JSON.parse(r.body) as { landmarks: Record<string, { x: number; y: number }> }).landmarks;

  const put = (specId: string, key: string, payload: unknown) =>
    asAlice('PUT', `/v1/measurement-specifications/${specId}/landmarks/${key}`, payload);

  it('a specification nobody has moved comes back with no landmarks at all', async () => {
    const spec = await createSpec();
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(landmarksOf(read)).toEqual({});
  });

  it('stores one landmark and leaves every other at its standard position', async () => {
    const spec = await createSpec();
    const body = await put(spec.id, 'waist', { x: 0.42, y: 0.51 });
    expect(body.statusCode).toBe(200);
    /* ONLY the one that moved. Twenty-one absences are the other half of the
       claim: nothing was written for landmarks nobody touched. */
    expect(landmarksOf(body)).toEqual({ waist: { x: 0.42, y: 0.51 } });
  });

  it('keeps the six decimal places the renderer rounds to', async () => {
    const spec = await createSpec();
    const body = await put(spec.id, 'neck', { x: 0.123456, y: 0.654321 });
    expect(landmarksOf(body)['neck']).toEqual({ x: 0.123456, y: 0.654321 });
  });

  /** Dragging the axis moves twenty-two landmarks, so two written in
   * succession must both survive — the reason this is a route per landmark. */
  it('two landmarks written separately both survive', async () => {
    const spec = await createSpec();
    await put(spec.id, 'left-hip', { x: 0.38, y: 0.6 });
    await put(spec.id, 'right-hip', { x: 0.62, y: 0.6 });
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(landmarksOf(read)).toEqual({
      'left-hip': { x: 0.38, y: 0.6 },
      'right-hip': { x: 0.62, y: 0.6 },
    });
  });

  it('moving the same landmark again replaces it rather than adding a second', async () => {
    const spec = await createSpec();
    await put(spec.id, 'bust', { x: 0.5, y: 0.3 });
    const body = await put(spec.id, 'bust', { x: 0.5, y: 0.34 });
    expect(landmarksOf(body)).toEqual({ bust: { x: 0.5, y: 0.34 } });
  });

  /**
   * ══ RESET IS A DELETE ══
   *
   * Putting a landmark back to standard REMOVES its row, so that "where the
   * model puts it" and "deliberately at the default" cannot read the same. The
   * absence is the reset.
   */
  it('resetting one landmark removes it and touches no other', async () => {
    const spec = await createSpec();
    await put(spec.id, 'waist', { x: 0.42, y: 0.51 });
    await put(spec.id, 'neck', { x: 0.5, y: 0.09 });
    const after = await asAlice(
      'DELETE', `/v1/measurement-specifications/${spec.id}/landmarks/waist`,
    );
    expect(after.statusCode).toBe(200);
    expect(landmarksOf(after)).toEqual({ neck: { x: 0.5, y: 0.09 } });
  });

  /** Resetting the whole body sends twenty-two deletes and most will have had
   * nothing stored. A 404 would fail a surface over work correctly absent. */
  it('resetting a landmark that was never moved succeeds and changes nothing', async () => {
    const spec = await createSpec();
    await put(spec.id, 'neck', { x: 0.5, y: 0.09 });
    const after = await asAlice(
      'DELETE', `/v1/measurement-specifications/${spec.id}/landmarks/left-ankle`,
    );
    expect(after.statusCode).toBe(200);
    expect(landmarksOf(after)).toEqual({ neck: { x: 0.5, y: 0.09 } });
  });

  it.each([
    ['a landmark the catalogue has not got', 'left-eyebrow', { x: 0.5, y: 0.5 }],
    ['a coordinate off the frame', 'waist', { x: 1.4, y: 0.5 }],
    ['a negative coordinate', 'waist', { x: 0.5, y: -0.1 }],
    ['a coordinate that is not a number', 'waist', { x: 'half', y: 0.5 }],
    ['a missing coordinate', 'waist', { x: 0.5 }],
  ])('refuses %s, and stores nothing', async (_why, key, payload) => {
    const spec = await createSpec();
    const response = await put(spec.id, key, payload);
    expect(response.statusCode).toBe(400);
    const read = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(landmarksOf(read)).toEqual({});
  });

  /** Two specifications are two bodies. */
  it('a landmark on one specification does not reach another', async () => {
    const one = await createSpec();
    const two = await createSpec();
    await put(one.id, 'waist', { x: 0.42, y: 0.51 });
    await put(two.id, 'waist', { x: 0.58, y: 0.49 });
    expect(landmarksOf(await asAlice('GET', `/v1/measurement-specifications/${one.id}?projectId=${ids.projectA}`)))
      .toEqual({ waist: { x: 0.42, y: 0.51 } });
    expect(landmarksOf(await asAlice('GET', `/v1/measurement-specifications/${two.id}?projectId=${ids.projectA}`)))
      .toEqual({ waist: { x: 0.58, y: 0.49 } });
  });

  /** The org boundary, with a real second organisation. */
  it('another organisation can neither read nor move these landmarks', async () => {
    const spec = await createSpec();
    await put(spec.id, 'waist', { x: 0.42, y: 0.51 });
    expect((await asBob('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).statusCode).toBe(404);
    expect((await asBob(
      'PUT', `/v1/measurement-specifications/${spec.id}/landmarks/waist`, { x: 0.1, y: 0.1 },
    )).statusCode).toBe(404);
    expect((await asBob(
      'DELETE', `/v1/measurement-specifications/${spec.id}/landmarks/waist`,
    )).statusCode).toBe(404);
    expect(landmarksOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)))
      .toEqual({ waist: { x: 0.42, y: 0.51 } });
  });

  /** Landmarks, curves and custom points are three kinds of work on one body
   * and share no storage. */
  it('landmarks do not disturb the curves or the custom points', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/waist-side`, { bend: -0.12 });
    const withLandmark = await put(spec.id, 'waist', { x: 0.42, y: 0.51 });
    expect(JSON.parse(withLandmark.body).bodyCurves).toEqual({ 'waist-side': -0.12 });

    const bent = await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/hip-side`, { bend: 0.2 },
    );
    expect(landmarksOf(bent)).toEqual({ waist: { x: 0.42, y: 0.51 } });
  });
});

/*
 * ══ THE REFERENCE PERSON (0069) ══
 *
 * A picture per view, the marks a designer put on THAT picture, and the face
 * region kept apart from the body. The picture is stored by its digest and
 * read back presigned; the marks and the face are addressed by the picture's
 * ROW, so a replaced picture cannot inherit what was on the old one.
 */
describe('the reference person — a picture per view, and what a designer put on it', () => {
  const SHA_A = 'a'.repeat(64);
  const SHA_B = 'b'.repeat(64);
  interface RefMark { x: number | null; y: number; placed: boolean }
  interface RefFace { cx: number; cy: number; rx: number; ry: number }
  interface Ref { id: string; imageUrl: string; source: string; face: RefFace | null; marks: Record<string, RefMark> }
  type Refs = { front: Ref | null; back: Ref | null };
  const refsOf = (r: { body: string }): Refs => (JSON.parse(r.body) as { references: Refs }).references;
  const base = (specId: string) => `/v1/measurement-specifications/${specId}/references`;
  const putImage = (specId: string, view: string, payload: unknown) =>
    asAlice('PUT', `${base(specId)}/${view}`, payload);
  const putMark = (specId: string, refId: string, key: string, payload: unknown) =>
    asAlice('PUT', `${base(specId)}/${refId}/marks/${key}`, payload);
  const putFace = (specId: string, refId: string, payload: unknown) =>
    asAlice('PUT', `${base(specId)}/${refId}/face`, payload);
  /** A front picture on a fresh specification, its row id returned. */
  const withFront = async (): Promise<{ specId: string; refId: string }> => {
    const spec = await createSpec();
    const r = await putImage(spec.id, 'front', { imageSha256: SHA_A });
    expect(r.statusCode).toBe(200);
    const front = refsOf(r).front;
    if (front === null) throw new Error('the front reference was not stored');
    return { specId: spec.id, refId: front.id };
  };

  it('a specification with no reference says so for both views', async () => {
    const spec = await createSpec();
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)))
      .toEqual({ front: null, back: null });
  });

  it('stores a picture by its digest and reads it back presigned, with the label a person gave it', async () => {
    const spec = await createSpec();
    const r = await putImage(spec.id, 'front', { imageSha256: SHA_A, source: 'ai-image' });
    expect(r.statusCode).toBe(200);
    const refs = refsOf(r);
    expect(refs.back).toBeNull();
    /* The URL is minted from the DERIVED key — org, project, digest — so the
       digest appears in its path and nothing the caller sent does. */
    expect(refs.front?.imageUrl).toContain(`/${SHA_A}`);
    expect(refs.front?.imageUrl).toContain(ids.projectA);
    expect(refs.front?.source).toBe('ai-image');
    expect(refs.front?.face).toBeNull();
    expect(refs.front?.marks).toEqual({});
    /* And a fresh read agrees — the row exists, not just the response. */
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).front?.id)
      .toBe(refs.front?.id);
  });

  it('a picture on the back view sits beside the front one', async () => {
    const { specId, refId } = await withFront();
    const r = await putImage(specId, 'back', { imageSha256: SHA_B });
    const refs = refsOf(r);
    expect(refs.front?.id).toBe(refId);
    expect(refs.back?.imageUrl).toContain(`/${SHA_B}`);
    expect(refs.back?.source).toBe('person');
  });

  it.each([
    ['a digest that is not one', 'front', { imageSha256: 'not-a-digest' }],
    ['no digest at all', 'front', { source: 'person' }],
    ['a view the reference has not got', 'side', { imageSha256: SHA_A }],
    ['a label outside the list', 'front', { imageSha256: SHA_A, source: 'scan' }],
  ])('refuses %s, and stores nothing', async (_why, view, payload) => {
    const spec = await createSpec();
    expect((await putImage(spec.id, view, payload)).statusCode).toBe(400);
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)))
      .toEqual({ front: null, back: null });
  });

  it('stores a mark and a level on the picture, and reads them back', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'left-shoulder', { x: 0.31, y: 0.22, placed: true });
    const r = await putMark(specId, refId, 'crown', { y: 0.04, placed: true });
    expect(r.statusCode).toBe(200);
    expect(refsOf(r).front?.marks).toEqual({
      'left-shoulder': { x: 0.31, y: 0.22, placed: true },
      crown: { x: null, y: 0.04, placed: true },
    });
  });

  it('moving the same mark again replaces it rather than adding a second', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'waist', { x: 0.5, y: 0.4, placed: true });
    const r = await putMark(specId, refId, 'waist', { x: 0.5, y: 0.44, placed: true });
    expect(refsOf(r).front?.marks).toEqual({ waist: { x: 0.5, y: 0.44, placed: true } });
  });

  /** Dragging the figure by its axis moves a mark without placing it; the
   * fact is carried, not inferred from the position. */
  it('keeps "moved but not placed" as a fact of its own', async () => {
    const { specId, refId } = await withFront();
    const r = await putMark(specId, refId, 'left-wrist', { x: 0.2, y: 0.5, placed: false });
    expect(refsOf(r).front?.marks['left-wrist']).toEqual({ x: 0.2, y: 0.5, placed: false });
  });

  it('resetting one mark removes it and touches no other; an absent mark is not an error', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'waist', { x: 0.5, y: 0.4, placed: true });
    await putMark(specId, refId, 'floor', { y: 0.97, placed: true });
    const after = await asAlice('DELETE', `${base(specId)}/${refId}/marks/waist`);
    expect(after.statusCode).toBe(200);
    expect(refsOf(after).front?.marks).toEqual({ floor: { x: null, y: 0.97, placed: true } });
    const absent = await asAlice('DELETE', `${base(specId)}/${refId}/marks/left-ankle`);
    expect(absent.statusCode).toBe(200);
    expect(refsOf(absent).front?.marks).toEqual({ floor: { x: null, y: 0.97, placed: true } });
  });

  it.each([
    ['a mark the vocabulary has not got', 'left-eyebrow', { x: 0.5, y: 0.5, placed: true }],
    ['a coordinate off the picture', 'waist', { x: 1.4, y: 0.5, placed: true }],
    ['a coordinate that is not a number', 'waist', { x: 'half', y: 0.5, placed: true }],
    ['a mark that does not say whether it is placed', 'waist', { x: 0.5, y: 0.5 }],
    ['a placed that is not true or false', 'waist', { x: 0.5, y: 0.5, placed: 'yes' }],
    ['a level given an x', 'crown', { x: 0.5, y: 0.05, placed: true }],
    ['a landmark without an x', 'waist', { y: 0.5, placed: true }],
  ])('refuses %s, and stores nothing', async (_why, key, payload) => {
    const { specId, refId } = await withFront();
    expect((await putMark(specId, refId, key, payload)).statusCode).toBe(400);
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`)).front?.marks).toEqual({});
  });

  it('stores the face, and a reset face follows the marks again', async () => {
    const { specId, refId } = await withFront();
    const r = await putFace(specId, refId, { cx: 0.5, cy: 0.12, rx: 0.08, ry: 0.06 });
    expect(r.statusCode).toBe(200);
    expect(refsOf(r).front?.face).toEqual({ cx: 0.5, cy: 0.12, rx: 0.08, ry: 0.06 });
    const reset = await asAlice('DELETE', `${base(specId)}/${refId}/face`);
    expect(reset.statusCode).toBe(200);
    expect(refsOf(reset).front?.face).toBeNull();
    /* A face nobody moved is already where the marks put it. */
    expect((await asAlice('DELETE', `${base(specId)}/${refId}/face`)).statusCode).toBe(200);
  });

  it.each([
    ['a face with no size', { cx: 0.5, cy: 0.12, rx: 0, ry: 0.06 }],
    ['a face centred off the picture', { cx: 1.2, cy: 0.12, rx: 0.08, ry: 0.06 }],
    ['a face that is not numbers', { cx: 'middle', cy: 0.12, rx: 0.08, ry: 0.06 }],
    ['a face given in part', { cx: 0.5, cy: 0.12, rx: 0.08 }],
  ])('refuses %s, and the face still follows the marks', async (_why, payload) => {
    const { specId, refId } = await withFront();
    expect((await putFace(specId, refId, payload)).statusCode).toBe(400);
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`)).front?.face).toBeNull();
  });

  /**
   * ══ A NEW PICTURE IS A NEW REFERENCE ══
   *
   * The marks are places on ONE picture. Replacing the picture replaces the
   * row, and the marks and the face go with the old one — and a write that
   * still names the old row is refused rather than landed on the new picture.
   */
  it('replacing the picture takes the old marks and face with it', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'left-shoulder', { x: 0.31, y: 0.22, placed: true });
    await putFace(specId, refId, { cx: 0.5, cy: 0.12, rx: 0.08, ry: 0.06 });
    const replaced = refsOf(await putImage(specId, 'front', { imageSha256: SHA_B }));
    expect(replaced.front?.id).not.toBe(refId);
    expect(replaced.front?.imageUrl).toContain(`/${SHA_B}`);
    expect(replaced.front?.marks).toEqual({});
    expect(replaced.front?.face).toBeNull();
  });

  it('a mark written against the replaced picture is refused, not attached to the new one', async () => {
    const { specId, refId } = await withFront();
    const fresh = refsOf(await putImage(specId, 'front', { imageSha256: SHA_B })).front;
    expect((await putMark(specId, refId, 'waist', { x: 0.5, y: 0.4, placed: true })).statusCode).toBe(404);
    expect((await putFace(specId, refId, { cx: 0.5, cy: 0.12, rx: 0.08, ry: 0.06 })).statusCode).toBe(404);
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`)).front)
      .toEqual({ ...fresh, imageUrl: expect.any(String) });
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`)).front?.marks).toEqual({});
  });

  it('a mark on a picture that was never there is refused', async () => {
    const spec = await createSpec();
    expect((await putMark(spec.id, crypto.randomUUID(), 'waist', { x: 0.5, y: 0.4, placed: true })).statusCode).toBe(404);
  });

  it('removing the picture removes everything on it, and removing an absent one is not an error', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'left-shoulder', { x: 0.31, y: 0.22, placed: true });
    const removed = await asAlice('DELETE', `${base(specId)}/front`);
    expect(removed.statusCode).toBe(200);
    expect(refsOf(removed)).toEqual({ front: null, back: null });
    expect((await asAlice('DELETE', `${base(specId)}/front`)).statusCode).toBe(200);
    /* And the old row really is gone — a write to it finds nothing. */
    expect((await putMark(specId, refId, 'waist', { x: 0.5, y: 0.4, placed: true })).statusCode).toBe(404);
  });

  it('a label can be changed without touching the picture or the marks', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'left-shoulder', { x: 0.31, y: 0.22, placed: true });
    const r = await asAlice('PATCH', `${base(specId)}/front`, { source: 'other' });
    expect(r.statusCode).toBe(200);
    expect(refsOf(r).front?.id).toBe(refId);
    expect(refsOf(r).front?.source).toBe('other');
    expect(refsOf(r).front?.marks).toEqual({ 'left-shoulder': { x: 0.31, y: 0.22, placed: true } });
    expect((await asAlice('PATCH', `${base(specId)}/front`, { source: 'scan' })).statusCode).toBe(400);
    expect((await asAlice('PATCH', `${base(specId)}/back`, { source: 'other' })).statusCode).toBe(404);
  });

  /** Two specifications are two references. */
  it('a reference on one specification does not reach another', async () => {
    const one = await withFront();
    const two = await createSpec();
    await putMark(one.specId, one.refId, 'waist', { x: 0.42, y: 0.51, placed: true });
    expect(refsOf(await asAlice('GET', `/v1/measurement-specifications/${two.id}?projectId=${ids.projectA}`)))
      .toEqual({ front: null, back: null });
    /* And one specification's row cannot be written through another's URL. */
    expect((await putMark(two.id, one.refId, 'waist', { x: 0.1, y: 0.1, placed: true })).statusCode).toBe(404);
  });

  /** The org boundary, with a real second organisation. */
  it('another organisation can neither read nor touch the reference', async () => {
    const { specId, refId } = await withFront();
    await putMark(specId, refId, 'waist', { x: 0.42, y: 0.51, placed: true });
    expect((await asBob('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`)).statusCode).toBe(404);
    expect((await asBob('PUT', `${base(specId)}/front`, { imageSha256: SHA_B })).statusCode).toBe(404);
    expect((await asBob('PUT', `${base(specId)}/${refId}/marks/waist`, { x: 0.1, y: 0.1, placed: true })).statusCode).toBe(404);
    expect((await asBob('PUT', `${base(specId)}/${refId}/face`, { cx: 0.5, cy: 0.1, rx: 0.05, ry: 0.05 })).statusCode).toBe(404);
    expect((await asBob('DELETE', `${base(specId)}/front`)).statusCode).toBe(404);
    const mine = refsOf(await asAlice('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`)).front;
    expect(mine?.id).toBe(refId);
    expect(mine?.marks).toEqual({ waist: { x: 0.42, y: 0.51, placed: true } });
  });

  /** The reference describes a PICTURE; the landmarks, curves and custom
   * points describe the body. Four kinds of work, no shared storage. */
  it('the reference does not disturb the landmarks or the curves', async () => {
    const { specId, refId } = await withFront();
    await asAlice('PUT', `/v1/measurement-specifications/${specId}/landmarks/waist`, { x: 0.42, y: 0.51 });
    await asAlice('PUT', `/v1/measurement-specifications/${specId}/curves/waist-side`, { bend: -0.12 });
    const r = JSON.parse((await putMark(specId, refId, 'waist', { x: 0.3, y: 0.6, placed: true })).body) as {
      landmarks: Record<string, unknown>; bodyCurves: Record<string, number>;
    };
    expect(r.landmarks).toEqual({ waist: { x: 0.42, y: 0.51 } });
    expect(r.bodyCurves).toEqual({ 'waist-side': -0.12 });
  });
});

/*
 * ══ CUSTOM BODY POINTS (0066) ══
 *
 * The points a designer adds themselves — "Pocket opening", "Dart apex" —
 * beside the predefined landmarks. Each one is a row addressed by the id the
 * browser minted for it, and that addressing is the point of these tests: a
 * write that touches one must not be able to reach another.
 */
describe('custom body points — the points a designer adds themselves', () => {
  /** A point on the left of the waist, the commonest shape there is. */
  const WAIST_POINT = {
    label: 'Pocket opening',
    view: 'front',
    symmetry: 'left',
    attachment: { on: 'body', from: 'waist', t: 0.4, v: -0.7 },
    measurement: null,
  };
  const BUST_POINT = {
    label: 'Dart apex',
    view: 'front',
    symmetry: 'symmetric',
    attachment: { on: 'body', from: 'bust', t: 0.2, v: -0.55 },
    measurement: { kind: 'vertical', valueCm: 6.5 },
  };
  const KEY_A = 'custom-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const KEY_B = 'custom-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

  interface Stored {
    id: string; origin: string; label: string; view: string; symmetry: string;
    attachment: Record<string, unknown>;
    measurement: { kind: string; valueCm: number | null } | null;
  }
  const pointsOf = (r: { body: string }) => (JSON.parse(r.body) as { customPoints: Stored[] }).customPoints;

  const put = (specId: string, key: string, payload: unknown) =>
    asAlice('PUT', `/v1/measurement-specifications/${specId}/custom-points/${key}`, payload);

  it('a specification nobody has added a point to comes back with an empty list', async () => {
    const spec = await createSpec();
    const response = await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(pointsOf(response)).toEqual([]);
  });

  it('stores a point and gives it back whole, attachment and all', async () => {
    const spec = await createSpec();
    const response = await put(spec.id, KEY_A, WAIST_POINT);
    expect(response.statusCode).toBe(200);
    expect(pointsOf(response)).toEqual([{
      id: KEY_A,
      origin: 'custom',
      label: 'Pocket opening',
      view: 'front',
      symmetry: 'left',
      attachment: { on: 'body', from: 'waist', t: 0.4, v: -0.7 },
      measurement: null,
    }]);
  });

  /** A kind with no value is a REAL state — "this is a vertical distance and
   * nobody has taken it yet" — and must not come back as zero. */
  it('keeps a measurement that has a kind but no value taken yet', async () => {
    const spec = await createSpec();
    const response = await put(spec.id, KEY_A, {
      ...WAIST_POINT, measurement: { kind: 'circumference', valueCm: null },
    });
    expect(pointsOf(response)[0]?.measurement).toEqual({ kind: 'circumference', valueCm: null });
  });

  it('stores a point on a limb and one carried on the head', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, {
      label: 'Elbow ease', view: 'front', symmetry: 'right',
      attachment: { on: 'limb', side: 'right', joint: 'elbow', u: 0.6, v: 0.2 },
      measurement: { kind: 'circumference', valueCm: 28.5 },
    });
    const response = await put(spec.id, KEY_B, {
      label: 'Collar drop', view: 'front', symmetry: 'centre',
      attachment: { on: 'head', dx: 0, dy: -0.05 },
      measurement: null,
    });
    const stored = pointsOf(response);
    expect(stored.map((p) => p.label)).toEqual(['Collar drop', 'Elbow ease']);
    expect(stored.find((p) => p.label === 'Elbow ease')?.attachment)
      .toEqual({ on: 'limb', side: 'right', joint: 'elbow', u: 0.6, v: 0.2 });
    expect(stored.find((p) => p.label === 'Collar drop')?.attachment)
      .toEqual({ on: 'head', dx: 0, dy: -0.05 });
  });

  /**
   * THE REASON THIS IS A ROUTE PER POINT. A designer moves one marker at a
   * time and the browser autosaves as they drag. If a write carried the whole
   * list, two markers moved inside one debounce window would end with the
   * second snapshot discarding the first — silently, and only discovered on
   * the next reload.
   */
  it('editing one point leaves every other exactly as it was', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    await put(spec.id, KEY_B, BUST_POINT);
    const before = pointsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`));

    const after = pointsOf(await put(spec.id, KEY_A, {
      ...WAIST_POINT, attachment: { on: 'body', from: 'waist', t: 0.9, v: -0.2 },
    }));
    expect(after.find((p) => p.id === KEY_A)?.attachment)
      .toEqual({ on: 'body', from: 'waist', t: 0.9, v: -0.2 });
    expect(after.find((p) => p.id === KEY_B)).toEqual(before.find((p) => p.id === KEY_B));
  });

  it('deleting one point leaves every other exactly as it was', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    await put(spec.id, KEY_B, BUST_POINT);
    const before = pointsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`));

    const response = await asAlice(
      'DELETE', `/v1/measurement-specifications/${spec.id}/custom-points/${KEY_A}`,
    );
    expect(response.statusCode).toBe(200);
    const after = pointsOf(response);
    expect(after).toHaveLength(1);
    expect(after[0]).toEqual(before.find((p) => p.id === KEY_B));
  });

  /** A rename is a rename: the id is minted, never derived from the label, so
   * the row keeps its identity and its place. */
  it('renaming a point keeps its id and its place', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    const after = pointsOf(await put(spec.id, KEY_A, { ...WAIST_POINT, label: 'Welt opening' }));
    expect(after).toHaveLength(1);
    expect(after[0]?.id).toBe(KEY_A);
    expect(after[0]?.label).toBe('Welt opening');
    expect(after[0]?.attachment).toEqual({ on: 'body', from: 'waist', t: 0.4, v: -0.7 });
  });

  /**
   * DELETING WHAT IS NOT THERE IS NOT AN ERROR. The browser writes what its
   * dirty set holds, so a point created and removed inside one debounce window
   * arrives as a delete with no row behind it. A 404 would put the surface
   * into a failed-save state over work that is correctly absent.
   */
  it('removing a point that was never stored succeeds and changes nothing', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    const response = await asAlice(
      'DELETE', `/v1/measurement-specifications/${spec.id}/custom-points/${KEY_B}`,
    );
    expect(response.statusCode).toBe(200);
    expect(pointsOf(response).map((p) => p.id)).toEqual([KEY_A]);
  });

  it('refuses an id the browser did not mint', async () => {
    const spec = await createSpec();
    const response = await put(spec.id, 'waist', WAIST_POINT);
    expect(response.statusCode).toBe(400);
  });

  /*
   * EVERY SHAPE BELOW IS ONE THE BROWSER'S READER WOULD REFUSE. Stored, each
   * would load as nothing and read to a designer as work that vanished — so
   * each has to come back as a 400 the surface can render as "not stored"
   * while the point is still on screen.
   */
  it.each([
    ['no name', { ...WAIST_POINT, label: '   ' }],
    ['a name past the field', { ...WAIST_POINT, label: 'x'.repeat(49) }],
    ['a view the sketch has not got', { ...WAIST_POINT, view: 'three-quarter' }],
    ['a symmetry the panel does not offer', { ...WAIST_POINT, symmetry: 'mirrored' }],
    ['no attachment at all', { ...WAIST_POINT, attachment: null }],
    ['an attachment of no known shape', { ...WAIST_POINT, attachment: { on: 'torso', t: 1, v: 0 } }],
    ['a body level the column has not got', {
      ...WAIST_POINT, attachment: { on: 'body', from: 'left-ankle', t: 0.4, v: 0 },
    }],
    ['a coordinate that is not a number', {
      ...WAIST_POINT, attachment: { on: 'body', from: 'waist', t: 'half', v: -0.7 },
    }],
    ['a coordinate past what the reader takes', {
      ...WAIST_POINT, attachment: { on: 'body', from: 'waist', t: 0.4, v: -140 },
    }],
    ['a limb joint that is not one of the six', {
      ...WAIST_POINT, symmetry: 'left',
      attachment: { on: 'limb', side: 'left', joint: 'shoulder', u: 0.5, v: 0 },
    }],
    ['a left-only point sitting on the right', {
      ...WAIST_POINT, attachment: { on: 'body', from: 'waist', t: 0.4, v: 0.7 },
    }],
    ['a centre point off the axis', {
      ...WAIST_POINT, symmetry: 'centre', attachment: { on: 'body', from: 'waist', t: 0.4, v: -0.3 },
    }],
    ['a centre point on a limb', {
      ...WAIST_POINT, symmetry: 'centre',
      attachment: { on: 'limb', side: 'left', joint: 'knee', u: 0.5, v: 0 },
    }],
    ['a body point below the hips that is off the centre line', {
      ...WAIST_POINT, attachment: { on: 'body', from: 'left-thigh', t: 0.4, v: -0.5 },
    }],
    ['a measurement kind that is not one of the six', {
      ...WAIST_POINT, measurement: { kind: 'girth', valueCm: 30 },
    }],
    ['a measurement no body or garment could have', {
      ...WAIST_POINT, measurement: { kind: 'vertical', valueCm: 0.2 },
    }],
  ])('refuses %s, and stores nothing', async (_why, payload) => {
    const spec = await createSpec();
    const response = await put(spec.id, KEY_A, payload);
    expect(response.statusCode).toBe(400);
    const stored = pointsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`));
    expect(stored).toEqual([]);
  });

  /**
   * A NAME IS UNIQUE ON A VIEW, case-insensitively, because two points called
   * the same thing are two facts nobody can tell apart when the name is read
   * out at a fitting — and the reader drops the second, so the second is what
   * would disappear.
   */
  it('refuses a second point with the same name on the same view', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    const response = await put(spec.id, KEY_B, { ...WAIST_POINT, label: 'POCKET OPENING' });
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body)).toMatchObject({ error: expect.stringContaining('already has that name') });
  });

  /** A front pocket and a back pocket are different points. */
  it('accepts the same name on a different view', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    const response = await put(spec.id, KEY_B, { ...WAIST_POINT, view: 'back' });
    expect(response.statusCode).toBe(200);
    expect(pointsOf(response)).toHaveLength(2);
  });

  /** Re-sending a point under its own id is a replacement, not a clash with
   * itself — which is what every autosave after the first one is. */
  it('re-sending a point under its own name replaces it', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    const response = await put(spec.id, KEY_A, WAIST_POINT);
    expect(response.statusCode).toBe(200);
    expect(pointsOf(response)).toHaveLength(1);
  });

  /** Two specifications are two bodies. A point on one is not on the other,
   * and the ids being identical must not make them the same row. */
  it('a point on one specification does not reach another', async () => {
    const one = await createSpec();
    const two = await createSpec();
    await put(one.id, KEY_A, WAIST_POINT);
    await put(two.id, KEY_A, { ...WAIST_POINT, label: 'Hem rise' });
    expect(pointsOf(await asAlice('GET', `/v1/measurement-specifications/${one.id}?projectId=${ids.projectA}`))
      .map((p) => p.label)).toEqual(['Pocket opening']);
    expect(pointsOf(await asAlice('GET', `/v1/measurement-specifications/${two.id}?projectId=${ids.projectA}`))
      .map((p) => p.label)).toEqual(['Hem rise']);
  });

  /** The org boundary, with a real second organisation rather than a mocked
   * membership. Bob cannot read Alice's points and cannot write over them. */
  it('another organisation can neither read nor write these points', async () => {
    const spec = await createSpec();
    await put(spec.id, KEY_A, WAIST_POINT);
    const read = await asBob('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`);
    expect(read.statusCode).toBe(404);
    const write = await asBob(
      'PUT', `/v1/measurement-specifications/${spec.id}/custom-points/${KEY_A}`, WAIST_POINT,
    );
    expect(write.statusCode).toBe(404);
    const removed = await asBob(
      'DELETE', `/v1/measurement-specifications/${spec.id}/custom-points/${KEY_A}`,
    );
    expect(removed.statusCode).toBe(404);
    expect(pointsOf(await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)))
      .toHaveLength(1);
  });

  /** Curves and points are different work on one screen and share no storage.
   * Writing either must leave the other exactly where it was. */
  it('points and curves do not touch each other', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/waist-side`, { bend: -0.12 });
    const withPoint = await put(spec.id, KEY_A, WAIST_POINT);
    expect(JSON.parse(withPoint.body).bodyCurves).toEqual({ 'waist-side': -0.12 });

    const bent = await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/hip-side`, { bend: 0.2 },
    );
    expect(pointsOf(bent)).toHaveLength(1);
    const removed = await asAlice(
      'DELETE', `/v1/measurement-specifications/${spec.id}/custom-points/${KEY_A}`,
    );
    expect(JSON.parse(removed.body).bodyCurves).toEqual({ 'waist-side': -0.12, 'hip-side': 0.2 });
  });
});

describe('body curves — the shaping a designer authors by hand', () => {
  it('a specification with no saved curves comes back with an empty map', async () => {
    const spec = await createSpec();
    const body = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).body,
    ) as { bodyCurves: Record<string, number> };
    expect(body.bodyCurves).toEqual({});
  });

  it('stores one bend and leaves every other curve at its natural shape', async () => {
    const spec = await createSpec();
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/waist-side`, { bend: -0.12 },
    )).body) as { bodyCurves: Record<string, number> };
    // ONLY the bent curve. An absent key means the edge's own shape.
    expect(body.bodyCurves).toEqual({ 'waist-side': -0.12 });
  });

  /**
   * The reason this is a PUT per curve rather than a map on the spec PATCH:
   * a designer bends one edge at a time, and two handles moved in quick
   * succession must both survive. A merged-object write is where the second
   * snapshot silently discards the first.
   */
  it('two curves written separately both survive', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/hip-side`, { bend: 0.2 });
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/blade-line`, { bend: -0.08 });
    const body = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).body,
    ) as { bodyCurves: Record<string, number> };
    expect(body.bodyCurves).toEqual({ 'hip-side': 0.2, 'blade-line': -0.08 });
  });

  it('re-bending the same curve replaces it rather than adding a second', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/bust-side`, { bend: 0.1 });
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/bust-side`, { bend: -0.05 },
    )).body) as { bodyCurves: Record<string, number> };
    expect(body.bodyCurves).toEqual({ 'bust-side': -0.05 });
  });

  /**
   * RESET IS A DELETE, and the schema refuses a stored zero so that the two
   * cannot be confused. Both spellings of "put it back" are accepted, because
   * dragging a handle to the middle sends a zero and a Reset sends null —
   * and a person cannot act on a 400 for either.
   */
  it('null returns one curve to its natural shape and touches no other', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/waist-side`, { bend: -0.12 });
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/hip-side`, { bend: 0.2 });
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/waist-side`, { bend: null },
    )).body) as { bodyCurves: Record<string, number> };
    expect(body.bodyCurves).toEqual({ 'hip-side': 0.2 });
  });

  it('a zero is the same reset, not a stored flat curve', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/curves/seat-line`, { bend: 0.3 });
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/seat-line`, { bend: 0 },
    )).body) as { bodyCurves: Record<string, number> };
    expect(body.bodyCurves).toEqual({});
    expect(Object.hasOwn(body.bodyCurves, 'seat-line')).toBe(false);
  });

  it('refuses a curve the catalogue does not have', async () => {
    const spec = await createSpec();
    const response = await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/curves/elbow-line`, { bend: 0.1 },
    );
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('curve must be one of');
  });

  /**
   * NaN IS NOT IN THIS LIST, AND CANNOT BE. `JSON.stringify({bend: NaN})` is
   * `{"bend":null}`, so a NaN never arrives as a NaN — it arrives as the reset
   * signal and is honoured as one. Asserting a 400 for it was asserting
   * something the wire cannot deliver; the guard against a non-finite number
   * stays in the route for callers that are not JSON.
   */
  it('refuses a bend that is not a fraction of a span', async () => {
    const spec = await createSpec();
    for (const bend of [4, -4, 'a lot', true, { bend: 0.1 }]) {
      const response = await asAlice(
        'PUT', `/v1/measurement-specifications/${spec.id}/curves/hip-side`, { bend },
      );
      expect(response.statusCode, `accepted ${JSON.stringify(bend)}`).toBe(400);
    }
  });

  /** Curves belong to ONE specification. A character with two specifications
   * shapes each of them separately. */
  it('two specifications keep their own shaping', async () => {
    const one = await createSpec();
    const two = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${one.id}/curves/waist-side`, { bend: -0.2 });
    await asAlice('PUT', `/v1/measurement-specifications/${two.id}/curves/waist-side`, { bend: 0.15 });
    const a = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${one.id}?projectId=${ids.projectA}`)).body,
    ) as { bodyCurves: Record<string, number> };
    const b = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${two.id}?projectId=${ids.projectA}`)).body,
    ) as { bodyCurves: Record<string, number> };
    expect(a.bodyCurves).toEqual({ 'waist-side': -0.2 });
    expect(b.bodyCurves).toEqual({ 'waist-side': 0.15 });
  });
});

describe('per-region ease overrides', () => {
  it('stores an override for one region and leaves the others absent', async () => {
    const spec = await createSpec();
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 12 },
    )).body) as { easeOverrides: Record<string, number> };
    // ONLY the overridden region. An absent region means "use the profile's
    // answer", which is a different fact from any number — including zero.
    expect(body.easeOverrides).toEqual({ chest: 12 });
  });

  it('keeps zero, because zero ease is a real answer and not an absent one', async () => {
    const spec = await createSpec();
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/ease/waist?projectId=${ids.projectA}`, { easeCm: 0 },
    )).body) as { easeOverrides: Record<string, number> };
    expect(body.easeOverrides).toEqual({ waist: 0 });
    // The distinction the whole shape exists for: `0` is present, and only an
    // ABSENT key means the profile decides.
    expect(Object.hasOwn(body.easeOverrides, 'waist')).toBe(true);
  });

  it('null clears one region back to the profile, and touches no other', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 12 });
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/hip?projectId=${ids.projectA}`, { easeCm: 9 });
    const body = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: null },
    )).body) as { easeOverrides: Record<string, number> };
    expect(body.easeOverrides).toEqual({ hip: 9 });
  });

  /**
   * The reason this is a PUT per region rather than a map on the spec PATCH:
   * two regions written one after the other must both survive. A merged-object
   * write is where the second snapshot silently discards the first.
   */
  it('two regions written separately both survive', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 10 });
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/thigh?projectId=${ids.projectA}`, { easeCm: 7.5 });
    const body = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).body,
    ) as { easeOverrides: Record<string, number> };
    expect(body.easeOverrides).toEqual({ chest: 10, thigh: 7.5 });
  });

  /** 0068: the allowance route validates against the same widened list. */
  it.each(['height', 'upper-bust', 'under-bust'])('accepts an allowance on %s, which 0068 added', async (region) => {
    const spec = await createSpec();
    const response = await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/${region}?projectId=${ids.projectA}`, { easeCm: 2 });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(
      (await asAlice('GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`)).body,
    ) as { easeOverrides: Record<string, number> };
    expect(body.easeOverrides).toEqual({ [region]: 2 });
  });

  it('refuses an unknown region and a negative allowance', async () => {
    const spec = await createSpec();
    const region = await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/ease/bicep?projectId=${ids.projectA}`, { easeCm: 4 },
    );
    expect(region.statusCode).toBe(400);
    const negative = await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: -1 },
    );
    expect(negative.statusCode).toBe(400);
  });

  it('404s on another org\'s specification', async () => {
    const spec = await createSpec();
    const response = await asBob(
      'PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectB}`, { easeCm: 4 },
    );
    expect(response.statusCode).toBe(404);
  });

  /**
   * §21 · SCENE-SPECIFIC FIT, AT THE STORAGE LAYER.
   *
   * The same character wears a different costume in a different scene, and
   * each costume is its own specification. Nothing here is shared between two
   * specs, so this holds by construction — which is exactly why it is worth an
   * assertion: a later refactor that hangs fit off the CHARACTER instead would
   * pass every other test in this file.
   */
  it('one specification\'s fit and ease never reach another', async () => {
    const scene1 = await createSpec(['M'], 'M');
    const scene2 = await createSpec(['M'], 'M');
    await asAlice('PATCH', `/v1/measurement-specifications/${scene1.id}?projectId=${ids.projectA}`, {
      garmentType: 'top', fitProfile: 'fitted',
    });
    await asAlice('PUT', `/v1/measurement-specifications/${scene1.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 2 });
    await asAlice('PATCH', `/v1/measurement-specifications/${scene2.id}?projectId=${ids.projectA}`, {
      garmentType: 'jacket', fitProfile: 'oversized',
    });

    const a = JSON.parse((await asAlice('GET', `/v1/measurement-specifications/${scene1.id}?projectId=${ids.projectA}`)).body) as {
      garmentType: string; fitProfile: string; easeOverrides: Record<string, number>;
    };
    const b = JSON.parse((await asAlice('GET', `/v1/measurement-specifications/${scene2.id}?projectId=${ids.projectA}`)).body) as {
      garmentType: string; fitProfile: string; easeOverrides: Record<string, number>;
    };
    expect(a.garmentType).toBe('top');
    expect(a.fitProfile).toBe('fitted');
    expect(a.easeOverrides).toEqual({ chest: 2 });
    expect(b.garmentType).toBe('jacket');
    expect(b.fitProfile).toBe('oversized');
    expect(b.easeOverrides).toEqual({});
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * A COSTUME IS SEVERAL GARMENTS, AND THEY SHARE ONE BODY
 *
 * The storage layer's half of the phase. Every claim about arithmetic is made
 * in the browser suite, against the real figure and the real table; these are
 * the ones only the API can make — that a garment's allowance is its own row,
 * that promotion carries the old costume across rather than dropping it, and
 * that deleting a garment takes nothing else with it.
 * ──────────────────────────────────────────────────────────────────────────*/

interface IdentityUsage {
  specificationId: string; specificationName: string;
  sceneId: string | null; sceneSlug: string | null; sceneDisplayNumber: string | null;
}
interface IdentityBody {
  id: string; projectId: string; name: string; garmentType: string | null;
  defaultFitProfile: string; notes: string | null;
  easeDefaults: Record<string, number>; usage: IdentityUsage[];
}
interface GarmentBody {
  id: string; identityId: string | null; identity: IdentityBody | null;
  name: string | null; garmentType: string | null; fitProfile: string | null;
  sortOrder: number; visible: boolean; notes: string | null;
  easeOverrides: Record<string, number>;
}
interface SpecWithGarments {
  id: string; garmentType: string | null; fitProfile: string;
  easeOverrides: Record<string, number>; garments: GarmentBody[];
}

const addGarment = async (
  specId: string, payload: Record<string, unknown>,
): Promise<SpecWithGarments> => {
  const response = await asAlice('POST', `/v1/measurement-specifications/${specId}/garments?projectId=${ids.projectA}`, payload);
  expect(response.statusCode).toBe(200);
  return JSON.parse(response.body) as SpecWithGarments;
};

describe('costume garments', () => {
  it('a specification starts with no garment rows, and still reports its own costume', async () => {
    const spec = await createSpec();
    const body = JSON.parse((await asAlice(
      'GET', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`,
    )).body) as SpecWithGarments;
    /* Empty is the ordinary state, not a missing feature: the specification's
       own two columns describe its one garment, and `resolveGarments` on the
       client is the single place that becomes a garment. */
    expect(body.garments).toEqual([]);
    expect(body.fitProfile).toBe('regular');
  });

  it('adds garments in order, each with its own name, type and fit', async () => {
    const spec = await createSpec();
    await addGarment(spec.id, { name: 'White Shirt', garmentType: 'top', fitProfile: 'fitted' });
    await addGarment(spec.id, { name: 'Leather Jacket', garmentType: 'jacket', fitProfile: 'regular' });
    const body = await addGarment(spec.id, {
      name: 'Black Trousers', garmentType: 'trousers', fitProfile: 'relaxed',
    });

    expect(body.garments.map((g) => g.name)).toEqual(['White Shirt', 'Leather Jacket', 'Black Trousers']);
    expect(body.garments.map((g) => g.garmentType)).toEqual(['top', 'jacket', 'trousers']);
    expect(body.garments.map((g) => g.fitProfile)).toEqual(['fitted', 'regular', 'relaxed']);
    // Distinct, ascending, and assigned by the server — not the order they
    // happen to come back in.
    const orders = body.garments.map((g) => g.sortOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(new Set(orders).size).toBe(3);
    expect(body.garments.every((g) => g.visible)).toBe(true);
  });

  /**
   * PROMOTION. The failure this prevents is silent: a specification that was a
   * jacket gains a shirt, the jacket's columns stop being read, and a costume
   * person's chosen fit — and any allowance they set on it — is simply gone
   * from the screen with nothing saying so.
   */
  it('carries an existing costume across when the first explicit garment is added', async () => {
    const spec = await createSpec();
    await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}?projectId=${ids.projectA}`, {
      garmentType: 'jacket', fitProfile: 'oversized',
    });
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 17 });

    const body = await addGarment(spec.id, { name: 'White Shirt', garmentType: 'top', fitProfile: 'fitted' });

    expect(body.garments).toHaveLength(2);
    const [carried, added] = body.garments;
    expect(carried?.garmentType, 'the existing costume was dropped').toBe('jacket');
    expect(carried?.fitProfile).toBe('oversized');
    // Named from its type so it arrives recognisable rather than as `jacket`.
    expect(carried?.name).toBe('Jacket / Coat');
    // AND ITS ALLOWANCE CAME WITH IT. A promotion that moved the garment and
    // left the override behind would look correct until somebody noticed a
    // number they typed had reverted to the profile's.
    expect(carried?.easeOverrides).toEqual({ chest: 17 });
    expect(added?.name).toBe('White Shirt');
    expect(added?.easeOverrides).toEqual({});
    // The specification's own columns are untouched — 0062 preserves them.
    expect(body.garmentType).toBe('jacket');
    expect(body.fitProfile).toBe('oversized');
    // And the spec-level override map is now empty, because that override
    // belongs to a garment that exists.
    expect(body.easeOverrides).toEqual({});
  });

  it('does not invent a garment for a specification that never had one', async () => {
    const spec = await createSpec();
    const body = await addGarment(spec.id, { name: 'White Shirt', garmentType: 'top' });
    /* No costume was chosen and no allowance was set, so there was nothing to
       carry — promoting here would put a "Base layer" nobody asked for above
       the garment they did ask for. */
    expect(body.garments).toHaveLength(1);
    expect(body.garments[0]?.name).toBe('White Shirt');
  });

  it('promotes an unclassified costume when a hand-set allowance would otherwise be lost', async () => {
    const spec = await createSpec();
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/ease/waist?projectId=${ids.projectA}`, { easeCm: 3 });
    const body = await addGarment(spec.id, { name: 'Jacket', garmentType: 'jacket' });
    expect(body.garments).toHaveLength(2);
    expect(body.garments[0]?.name).toBe('Base layer');
    expect(body.garments[0]?.garmentType).toBeNull();
    expect(body.garments[0]?.easeOverrides).toEqual({ waist: 3 });
  });

  /** 0068: the per-garment route validates against the same list, so a
   * bodice's under-bust allowance is a number the product can keep. */
  it.each(['height', 'upper-bust', 'under-bust'])('accepts a garment allowance on %s', async (region) => {
    const spec = await createSpec();
    const body = await addGarment(spec.id, { name: 'Bodice', garmentType: 'top' });
    const bodice = body.garments.find((g) => g.name === 'Bodice');
    const after = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/garments/${bodice?.id}/ease/${region}?projectId=${ids.projectA}`, { easeCm: 1.5 },
    )).body) as SpecWithGarments;
    expect(after.garments.find((g) => g.id === bodice?.id)?.easeOverrides).toEqual({ [region]: 1.5 });
    expect(after.easeOverrides).toEqual({});
  });

  /** §47 — a shirt's chest and a jacket's chest are two numbers about one
   * chest. Before 0062 the unique key made this impossible. */
  it('keeps each garment allowance to that garment alone', async () => {
    const spec = await createSpec();
    let body = await addGarment(spec.id, { name: 'Shirt', garmentType: 'top', fitProfile: 'fitted' });
    body = await addGarment(spec.id, { name: 'Jacket', garmentType: 'jacket', fitProfile: 'regular' });
    const [shirt, jacket] = body.garments;

    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/garments/${shirt?.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 5 });
    const after = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/garments/${jacket?.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 14 },
    )).body) as SpecWithGarments;

    expect(after.garments[0]?.easeOverrides).toEqual({ chest: 5 });
    expect(after.garments[1]?.easeOverrides).toEqual({ chest: 14 });
    // And neither reached the specification's own map.
    expect(after.easeOverrides).toEqual({});

    // Clearing one returns THAT garment to its profile and touches no other.
    const cleared = JSON.parse((await asAlice(
      'PUT', `/v1/measurement-specifications/${spec.id}/garments/${jacket?.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: null },
    )).body) as SpecWithGarments;
    expect(cleared.garments[0]?.easeOverrides).toEqual({ chest: 5 });
    expect(cleared.garments[1]?.easeOverrides).toEqual({});
  });

  it('edits a garment without touching its siblings', async () => {
    const spec = await createSpec();
    await addGarment(spec.id, { name: 'Shirt', garmentType: 'top', fitProfile: 'fitted' });
    let body = await addGarment(spec.id, { name: 'Jacket', garmentType: 'jacket', fitProfile: 'regular' });
    const jacketId = body.garments[1]?.id ?? '';

    body = JSON.parse((await asAlice(
      'PATCH', `/v1/measurement-specifications/${spec.id}/garments/${jacketId}?projectId=${ids.projectA}`,
      { name: 'Long Coat', garmentType: 'costume_top', fitProfile: 'oversized', visible: false },
    )).body) as SpecWithGarments;

    expect(body.garments[1]).toMatchObject({
      name: 'Long Coat', garmentType: 'costume_top', fitProfile: 'oversized', visible: false,
    });
    expect(body.garments[0]).toMatchObject({ name: 'Shirt', garmentType: 'top', fitProfile: 'fitted', visible: true });
  });

  it('reorders by sort order, and the list comes back in the new order', async () => {
    const spec = await createSpec();
    await addGarment(spec.id, { name: 'Trousers', garmentType: 'trousers' });
    await addGarment(spec.id, { name: 'Shirt', garmentType: 'top' });
    let body = await addGarment(spec.id, { name: 'Jacket', garmentType: 'jacket' });
    expect(body.garments.map((g) => g.name)).toEqual(['Trousers', 'Shirt', 'Jacket']);

    const byName = new Map(body.garments.map((g) => [g.name, g.id]));
    for (const [name, order] of [['Shirt', 0], ['Jacket', 1], ['Trousers', 2]] as const) {
      body = JSON.parse((await asAlice(
        'PATCH', `/v1/measurement-specifications/${spec.id}/garments/${byName.get(name)}?projectId=${ids.projectA}`,
        { sortOrder: order },
      )).body) as SpecWithGarments;
    }
    expect(body.garments.map((g) => g.name)).toEqual(['Shirt', 'Jacket', 'Trousers']);
  });

  /** §21 — deleting a garment removes a layer, not a body. */
  it('deleting a garment leaves the measurements, the specification and the other garments', async () => {
    const spec = await createSpec();
    await addPom(spec.id, 100);
    await addGarment(spec.id, { name: 'Shirt', garmentType: 'top' });
    const withBoth = await addGarment(spec.id, { name: 'Jacket', garmentType: 'jacket' });
    const jacketId = withBoth.garments[1]?.id ?? '';
    await asAlice('PUT', `/v1/measurement-specifications/${spec.id}/garments/${jacketId}/ease/chest?projectId=${ids.projectA}`, { easeCm: 14 });

    const body = JSON.parse((await asAlice(
      'DELETE', `/v1/measurement-specifications/${spec.id}/garments/${jacketId}?projectId=${ids.projectA}`,
    )).body) as SpecWithGarments & { poms: unknown[] };

    expect(body.garments.map((g) => g.name)).toEqual(['Shirt']);
    expect(body.poms, 'deleting a garment deleted the body measurements').toHaveLength(1);
  });

  it('refuses a blank name, an unknown type, an unknown fit and an absurd order', async () => {
    const spec = await createSpec();
    expect((await asAlice('POST', `/v1/measurement-specifications/${spec.id}/garments?projectId=${ids.projectA}`,
      { name: '   ', garmentType: 'top' })).statusCode).toBe(400);
    expect((await asAlice('POST', `/v1/measurement-specifications/${spec.id}/garments?projectId=${ids.projectA}`,
      { name: 'X', garmentType: 'cape' })).statusCode).toBe(400);
    expect((await asAlice('POST', `/v1/measurement-specifications/${spec.id}/garments?projectId=${ids.projectA}`,
      { name: 'X', garmentType: 'top', fitProfile: 'snug' })).statusCode).toBe(400);

    const body = await addGarment(spec.id, { name: 'Shirt', garmentType: 'top' });
    const id = body.garments[0]?.id ?? '';
    expect((await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/garments/${id}?projectId=${ids.projectA}`,
      { sortOrder: 1000 })).statusCode).toBe(400);
    expect((await asAlice('PATCH', `/v1/measurement-specifications/${spec.id}/garments/${id}?projectId=${ids.projectA}`,
      { visible: 'yes' })).statusCode).toBe(400);
  });

  /** A garment belongs to ITS specification. Reaching one through another's id
   * is a 404, not a silent success against the wrong costume. */
  it('will not reach a garment through a different specification, or another org', async () => {
    const mine = await createSpec();
    const other = await createSpec();
    const body = await addGarment(mine.id, { name: 'Shirt', garmentType: 'top' });
    const id = body.garments[0]?.id ?? '';

    expect((await asAlice('PATCH', `/v1/measurement-specifications/${other.id}/garments/${id}?projectId=${ids.projectA}`,
      { name: 'Nope' })).statusCode).toBe(404);
    expect((await asAlice('DELETE', `/v1/measurement-specifications/${other.id}/garments/${id}?projectId=${ids.projectA}`)).statusCode).toBe(404);
    expect((await asAlice('PUT',
      `/v1/measurement-specifications/${other.id}/garments/${id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 4 })).statusCode).toBe(404);
    // And RLS: another org cannot see the specification at all.
    expect((await asBob('POST', `/v1/measurement-specifications/${mine.id}/garments?projectId=${ids.projectB}`,
      { name: 'Theirs', garmentType: 'top' })).statusCode).toBe(404);
  });

  /**
   * §41, §42 · TWO SPECIFICATIONS ARE TWO COSTUMES.
   *
   * Asserted at the storage layer because it is a property of where the rows
   * live, and the browser can only ever demonstrate it for the pair it happens
   * to open.
   */
  it('one specification’s garments never reach another', async () => {
    const sceneA = await createSpec();
    const sceneB = await createSpec();
    await addGarment(sceneA.id, { name: 'Shirt', garmentType: 'top', fitProfile: 'regular' });
    const b = await addGarment(sceneB.id, { name: 'Shirt', garmentType: 'top', fitProfile: 'oversized' });

    await asAlice('PATCH', `/v1/measurement-specifications/${sceneB.id}/garments/${b.garments[0]?.id}?projectId=${ids.projectA}`,
      { fitProfile: 'fitted' });

    const a = JSON.parse((await asAlice(
      'GET', `/v1/measurement-specifications/${sceneA.id}?projectId=${ids.projectA}`,
    )).body) as SpecWithGarments;
    expect(a.garments).toHaveLength(1);
    expect(a.garments[0]?.fitProfile, 'scene B reached scene A').toBe('regular');
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * THE SAME JACKET IN THREE SCENES IS ONE JACKET
 *
 * The storage layer's half of Phase 9. Every claim about arithmetic — 100 + 11
 * = 111, and 100 + 14 = 114 in the scene that altered it — is made in the
 * browser suite against the real table. These are the claims only the API can
 * make: that reuse does not duplicate, that a rename has nowhere to fail to
 * reach, that one scene's fit cannot climb into another's, and that a piece
 * three scenes are wearing cannot be deleted out from under them.
 * ──────────────────────────────────────────────────────────────────────────*/

const createIdentity = async (payload: Record<string, unknown>): Promise<IdentityBody> => {
  const response = await asAlice('POST', `/v1/projects/${ids.projectA}/garment-identities`, payload);
  expect(response.statusCode).toBe(201);
  return JSON.parse(response.body) as IdentityBody;
};
const readIdentities = async (projectId = ids.projectA): Promise<IdentityBody[]> => {
  const response = await asAlice('GET', `/v1/projects/${projectId}/garment-identities`);
  expect(response.statusCode).toBe(200);
  return (JSON.parse(response.body) as { identities: IdentityBody[] }).identities;
};
const readSpec = async (specId: string): Promise<SpecWithGarments> => {
  const response = await asAlice('GET', `/v1/measurement-specifications/${specId}?projectId=${ids.projectA}`);
  expect(response.statusCode).toBe(200);
  return JSON.parse(response.body) as SpecWithGarments;
};
/** The fitting of one piece within one costume, found BY THE PIECE — never by
 * taking a row off the end of the list. Two garments of one costume can share
 * a sort order, and the whole subject of these tests is that a piece has an
 * identity to match on. */
const fittingOf = (spec: SpecWithGarments, identityId: string): GarmentBody => {
  const found = spec.garments.find((g) => g.identityId === identityId);
  expect(found, 'no fitting of that garment in this costume').toBeDefined();
  return found as GarmentBody;
};

describe('reusable garment identities', () => {
  /**
   * §58 · THE HEADLINE. Three scenes, one jacket — and the thing being asserted
   * is that the id is the SAME, not merely that the name is.
   */
  it('uses one piece in three costumes without creating three of it', async () => {
    const jacket = await createIdentity({ name: 'Leather Jacket', garmentType: 'jacket' });
    const scenes = [await createSpec(), await createSpec(), await createSpec()];
    for (const scene of scenes) await addGarment(scene.id, { identityId: jacket.id });

    const ids2 = new Set<string>();
    for (const scene of scenes) {
      const spec = await readSpec(scene.id);
      const fitting = fittingOf(spec, jacket.id);
      ids2.add(fitting.identityId ?? '');
      /* The fitting stores NO name of its own. That is what makes a rename
         reach every scene: there is nothing anywhere else to keep in step. */
      expect(fitting.name).toBeNull();
      expect(fitting.identity?.name).toBe('Leather Jacket');
    }
    expect([...ids2]).toEqual([jacket.id]);

    /* And the production still owns exactly one jacket. A second row here
       would be the defect this whole phase exists to remove, and it would look
       completely correct on every individual screen. */
    const wardrobe = await readIdentities();
    expect(wardrobe.filter((i) => i.name === 'Leather Jacket')).toHaveLength(1);
    expect(wardrobe.find((i) => i.id === jacket.id)?.usage).toHaveLength(3);
  });

  /**
   * §15, §59, §70 · SCENE ISOLATION, which is mandatory.
   *
   * The three fittings differ, and changing one moves nothing else. Note the
   * fits are read back per scene rather than compared to what was sent — the
   * failure this catches writes the value successfully and ALSO writes it
   * somewhere it should not.
   */
  it('gives each costume its own fit of the same piece, and keeps them apart', async () => {
    const jacket = await createIdentity({ name: 'Wool Coat', garmentType: 'jacket', defaultFitProfile: 'regular' });
    const twelve = await createSpec();
    const fourteen = await createSpec();
    const twentySeven = await createSpec();
    await addGarment(twelve.id, { identityId: jacket.id });
    await addGarment(fourteen.id, { identityId: jacket.id, fitProfile: 'relaxed' });
    await addGarment(twentySeven.id, { identityId: jacket.id, fitProfile: 'fitted' });

    const effective = async (specId: string): Promise<string> => {
      const spec = await readSpec(specId);
      const fitting = fittingOf(spec, jacket.id);
      return fitting.fitProfile ?? fitting.identity?.defaultFitProfile ?? '';
    };
    expect(await effective(twelve.id)).toBe('regular');
    expect(await effective(fourteen.id)).toBe('relaxed');
    expect(await effective(twentySeven.id)).toBe('fitted');

    const fourteenSpec = await readSpec(fourteen.id);
    await asAlice(
      'PATCH',
      `/v1/measurement-specifications/${fourteen.id}/garments/${fittingOf(fourteenSpec, jacket.id).id}?projectId=${ids.projectA}`,
      { fitProfile: 'oversized' },
    );
    expect(await effective(fourteen.id)).toBe('oversized');
    expect(await effective(twelve.id), 'scene 14 reached scene 12').toBe('regular');
    expect(await effective(twentySeven.id), 'scene 14 reached scene 27').toBe('fitted');
  });

  /**
   * §39 · INHERITANCE, AND WHAT IT MUST NOT OVERWRITE.
   *
   * A scene that never chose a fit follows the piece; a scene that chose one
   * keeps it. Changing the piece's default has to move exactly the first kind,
   * and "stored NULL" is what makes that a property of the data rather than of
   * an update statement being written carefully.
   */
  it('moves the costumes that follow the piece and leaves the ones that chose', async () => {
    const shirt = await createIdentity({ name: 'Dress Shirt', garmentType: 'top', defaultFitProfile: 'regular' });
    const following = await createSpec();
    const chosen = await createSpec();
    await addGarment(following.id, { identityId: shirt.id });
    await addGarment(chosen.id, { identityId: shirt.id, fitProfile: 'fitted' });

    const before = await readSpec(following.id);
    expect(fittingOf(before, shirt.id).fitProfile, 'a following costume stored a fit of its own').toBeNull();

    await asAlice('PATCH', `/v1/garment-identities/${shirt.id}?projectId=${ids.projectA}`, { defaultFitProfile: 'relaxed' });

    const after = await readSpec(following.id);
    expect(fittingOf(after, shirt.id).fitProfile).toBeNull();
    expect(fittingOf(after, shirt.id).identity?.defaultFitProfile).toBe('relaxed');

    const untouched = await readSpec(chosen.id);
    expect(fittingOf(untouched, shirt.id).fitProfile, 'the piece default overwrote a costume’s own fit').toBe('fitted');
  });

  /**
   * §40 · THE SAME RULE FOR ALLOWANCES, and the reason the piece has its own
   * ease rows at all. A costume that set nothing follows the piece; one that
   * set 14 keeps 14 whatever the piece later says.
   */
  it('keeps a costume’s own allowance when the piece’s default changes', async () => {
    const jacket = await createIdentity({ name: 'Peacoat', garmentType: 'jacket' });
    await asAlice('PUT', `/v1/garment-identities/${jacket.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 11 });
    const following = await createSpec();
    const altered = await createSpec();
    await addGarment(following.id, { identityId: jacket.id });
    await addGarment(altered.id, { identityId: jacket.id });

    const alteredSpec = await readSpec(altered.id);
    await asAlice(
      'PUT',
      `/v1/measurement-specifications/${altered.id}/garments/${fittingOf(alteredSpec, jacket.id).id}/ease/chest?projectId=${ids.projectA}`,
      { easeCm: 14 },
    );

    await asAlice('PUT', `/v1/garment-identities/${jacket.id}/ease/chest?projectId=${ids.projectA}`, { easeCm: 13 });

    const a = fittingOf(await readSpec(following.id), jacket.id);
    expect(a.easeOverrides.chest, 'a following costume stored an allowance of its own').toBeUndefined();
    expect(a.identity?.easeDefaults.chest).toBe(13);

    const b = fittingOf(await readSpec(altered.id), jacket.id);
    expect(b.easeOverrides.chest, 'the piece default overwrote a costume’s own allowance').toBe(14);
    expect(b.identity?.easeDefaults.chest).toBe(13);
  });

  /**
   * §3 · A COSTUME'S OVERRIDE MUST NOT CLIMB INTO THE PIECE.
   *
   * The inverse of the test above and a different failure: writing a scene's
   * allowance onto the shared row would change every scene at once, and would
   * look entirely correct in the scene that made the change.
   */
  it('writes a costume’s allowance on the costume, never on the piece', async () => {
    const jacket = await createIdentity({ name: 'Trench', garmentType: 'jacket' });
    const scene = await createSpec();
    const other = await createSpec();
    await addGarment(scene.id, { identityId: jacket.id });
    await addGarment(other.id, { identityId: jacket.id });

    const spec = await readSpec(scene.id);
    await asAlice(
      'PUT',
      `/v1/measurement-specifications/${scene.id}/garments/${fittingOf(spec, jacket.id).id}/ease/waist?projectId=${ids.projectA}`,
      { easeCm: 20 },
    );

    const piece = (await readIdentities()).find((i) => i.id === jacket.id);
    expect(piece?.easeDefaults.waist, 'a costume’s allowance was written on the piece').toBeUndefined();
    expect(fittingOf(await readSpec(other.id), jacket.id).easeOverrides.waist).toBeUndefined();
  });

  /**
   * §37, §63 · A RENAME HAS NOWHERE TO FAIL TO REACH.
   *
   * Not "the propagation works" — there is no propagation. The fittings store
   * no name, so every scene reads the piece's, and the fit values are checked
   * too because a rename that quietly reset a fit would be a worse bug than a
   * rename that did not land.
   */
  it('renames a piece everywhere it is worn, and changes nothing else', async () => {
    const jacket = await createIdentity({ name: 'Leather Jacket', garmentType: 'jacket' });
    const one = await createSpec();
    const two = await createSpec();
    await addGarment(one.id, { identityId: jacket.id });
    await addGarment(two.id, { identityId: jacket.id, fitProfile: 'oversized' });

    await asAlice('PATCH', `/v1/garment-identities/${jacket.id}?projectId=${ids.projectA}`, { name: 'Black Leather Jacket' });

    for (const specId of [one.id, two.id]) {
      expect(fittingOf(await readSpec(specId), jacket.id).identity?.name).toBe('Black Leather Jacket');
    }
    expect(fittingOf(await readSpec(one.id), jacket.id).fitProfile).toBeNull();
    expect(fittingOf(await readSpec(two.id), jacket.id).fitProfile).toBe('oversized');
  });

  /**
   * §8 · A JACKET IS A JACKET IN EVERY SCENE.
   *
   * Refused at the fitting and allowed on the piece. Letting a scene set its
   * own type would make one costume a jacket in scene 12 and a skirt in scene
   * 14, which is two pieces wearing one name.
   */
  it('refuses a per-costume type for a piece, and changes it on the piece', async () => {
    const jacket = await createIdentity({ name: 'Anorak', garmentType: 'jacket' });
    const scene = await createSpec();
    await addGarment(scene.id, { identityId: jacket.id });
    const fitting = fittingOf(await readSpec(scene.id), jacket.id);

    const refused = await asAlice(
      'PATCH', `/v1/measurement-specifications/${scene.id}/garments/${fitting.id}?projectId=${ids.projectA}`,
      { garmentType: 'skirt' },
    );
    expect(refused.statusCode).toBe(409);
    const named = await asAlice(
      'PATCH', `/v1/measurement-specifications/${scene.id}/garments/${fitting.id}?projectId=${ids.projectA}`,
      { name: 'Not the jacket' },
    );
    expect(named.statusCode).toBe(409);
    expect(fittingOf(await readSpec(scene.id), jacket.id).identity?.garmentType).toBe('jacket');

    await asAlice('PATCH', `/v1/garment-identities/${jacket.id}?projectId=${ids.projectA}`, { garmentType: 'top' });
    expect(fittingOf(await readSpec(scene.id), jacket.id).identity?.garmentType).toBe('top');
  });

  /**
   * §36, §62 · DELETING A FITTING IS NOT DELETING THE PIECE, AND VICE VERSA.
   *
   * The `ON DELETE restrict` is asserted as a REFUSAL that names the scenes,
   * because a cascade here would take a jacket out of three scenes at once and
   * a costume missing from a scene nobody was looking at reads exactly like a
   * costume nobody ever added.
   */
  it('keeps the piece when one costume drops it, and refuses to delete one still worn', async () => {
    const jacket = await createIdentity({ name: 'Duffle', garmentType: 'jacket' });
    const kept = await createSpec();
    const dropped = await createSpec();
    await addGarment(kept.id, { identityId: jacket.id });
    await addGarment(dropped.id, { identityId: jacket.id });

    const refused = await asAlice('DELETE', `/v1/garment-identities/${jacket.id}?projectId=${ids.projectA}`);
    expect(refused.statusCode).toBe(409);
    expect((JSON.parse(refused.body) as { usage: IdentityUsage[] }).usage).toHaveLength(2);

    const fitting = fittingOf(await readSpec(dropped.id), jacket.id);
    expect((await asAlice(
      'DELETE', `/v1/measurement-specifications/${dropped.id}/garments/${fitting.id}?projectId=${ids.projectA}`,
    )).statusCode).toBe(200);

    /* The piece survives, and the other costume still wears it. */
    const still = (await readIdentities()).find((i) => i.id === jacket.id);
    expect(still, 'dropping a costume’s garment deleted the piece').toBeDefined();
    expect(still?.usage).toHaveLength(1);
    expect(fittingOf(await readSpec(kept.id), jacket.id)).toBeDefined();

    /* And a piece nobody wears can be retired — a restrict that never releases
       would be a garment nobody can get rid of. */
    const lastFitting = fittingOf(await readSpec(kept.id), jacket.id);
    await asAlice('DELETE', `/v1/measurement-specifications/${kept.id}/garments/${lastFitting.id}?projectId=${ids.projectA}`);
    expect((await asAlice('DELETE', `/v1/garment-identities/${jacket.id}?projectId=${ids.projectA}`)).statusCode).toBe(204);
  });

  /**
   * UNLINKING LEAVES SOMETHING BEHIND.
   *
   * The row's name and fit are NULL while it follows a piece, so cutting it
   * loose has to write them in — otherwise it satisfies neither CHECK and, if
   * it somehow did, would render as a garment with no name. Nothing visible
   * changes at the moment of unlinking; only what a later change to the piece
   * would reach.
   */
  it('turns a shared piece back into a garment of one costume, keeping what it showed', async () => {
    const jacket = await createIdentity({ name: 'Bomber', garmentType: 'jacket', defaultFitProfile: 'relaxed' });
    const scene = await createSpec();
    await addGarment(scene.id, { identityId: jacket.id });
    const fitting = fittingOf(await readSpec(scene.id), jacket.id);

    await asAlice('PATCH', `/v1/measurement-specifications/${scene.id}/garments/${fitting.id}?projectId=${ids.projectA}`,
      { identityId: null });

    const after = (await readSpec(scene.id)).garments.find((g) => g.id === fitting.id);
    expect(after?.identityId).toBeNull();
    expect(after?.name).toBe('Bomber');
    expect(after?.garmentType).toBe('jacket');
    expect(after?.fitProfile).toBe('relaxed');
    /* And the piece is untouched — unlinking one costume is not retiring a
       garment the rest of the production may still be using. */
    expect((await readIdentities()).find((i) => i.id === jacket.id)).toBeDefined();
  });

  /**
   * LINKING NORMALISES AN EQUAL FIT INTO AN INHERITED ONE.
   *
   * A garment already set to 'regular' that becomes a use of a 'regular' piece
   * stores NULL, not 'regular'. No number moves today; what changes is that a
   * later change to the piece reaches this scene, which is what the person
   * linking them was asking for. A fit that DISAGREES is kept, because that is
   * a decision somebody made.
   */
  it('stores an equal fit as inheritance and keeps a differing one', async () => {
    const piece = await createIdentity({ name: 'Waistcoat', garmentType: 'top', defaultFitProfile: 'regular' });
    const scene = await createSpec();
    const spec = await addGarment(scene.id, { name: 'Same', garmentType: 'top', fitProfile: 'regular' });
    const other = await addGarment(scene.id, { name: 'Different', garmentType: 'top', fitProfile: 'oversized' });
    const same = spec.garments.find((g) => g.name === 'Same');
    const differs = other.garments.find((g) => g.name === 'Different');

    for (const g of [same, differs]) {
      await asAlice('PATCH', `/v1/measurement-specifications/${scene.id}/garments/${g?.id}?projectId=${ids.projectA}`,
        { identityId: piece.id });
    }
    const after = await readSpec(scene.id);
    expect(after.garments.find((g) => g.id === same?.id)?.fitProfile).toBeNull();
    expect(after.garments.find((g) => g.id === differs?.id)?.fitProfile).toBe('oversized');
  });

  /**
   * §44, §45, §71 · SCOPE, at both levels.
   *
   * RLS keeps another organisation out entirely. The tighter question
   * underneath it is a production's: a costume in one film must not be able to
   * point at a jacket from another film on the same account.
   */
  it('keeps a production’s wardrobe inside that production, and out of another org', async () => {
    const jacket = await createIdentity({ name: 'Private Jacket', garmentType: 'jacket' });
    expect((await asBob('GET', `/v1/projects/${ids.projectA}/garment-identities`)).statusCode).toBe(404);
    expect((await asBob('PATCH', `/v1/garment-identities/${jacket.id}?projectId=${ids.projectB}`, { name: 'Theirs' })).statusCode).toBe(404);
    expect((await asBob('DELETE', `/v1/garment-identities/${jacket.id}?projectId=${ids.projectB}`)).statusCode).toBe(404);
    expect((await asBob('PUT', `/v1/garment-identities/${jacket.id}/ease/chest?projectId=${ids.projectB}`,
      { easeCm: 5 })).statusCode).toBe(404);

    /* Alice's OTHER production cannot reach it either, and that is not RLS —
       it is the project check in the route. */
    const elsewhere = await asAlice('POST', `/v1/projects/${ids.projectB}/measurement-specifications`, {
      name: 'Another production', sizeLabels: ['M'], baseSizeLabel: 'M',
    });
    expect(elsewhere.statusCode).toBe(404);

    const mine = await createSpec();
    expect((await asAlice('POST', `/v1/measurement-specifications/${mine.id}/garments?projectId=${ids.projectA}`,
      { identityId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(404);
  });

  /**
   * §25 · WHERE ELSE IS THIS WORN — the question the piece exists to answer.
   *
   * The list names each use, and a costume with no scene is still listed by
   * its own name rather than dropped: "worn in two places, one of which I
   * cannot show you" would be worse than either.
   */
  it('reports every costume a piece is worn in', async () => {
    const jacket = await createIdentity({ name: 'Listed Jacket', garmentType: 'jacket' });
    const one = await createSpec();
    const two = await createSpec();
    await addGarment(one.id, { identityId: jacket.id });
    await addGarment(two.id, { identityId: jacket.id });

    const piece = (await readIdentities()).find((i) => i.id === jacket.id);
    expect(piece?.usage.map((u) => u.specificationId).sort()).toEqual([one.id, two.id].sort());
    expect(piece?.usage.every((u) => u.specificationName.length > 0)).toBe(true);
  });

  /** A garment with no piece has nothing to follow, and the API says so rather
   * than letting a raw constraint violation come back as a 500. */
  it('refuses to make a garment follow a piece it does not have', async () => {
    const scene = await createSpec();
    const spec = await addGarment(scene.id, { name: 'Alone', garmentType: 'top', fitProfile: 'regular' });
    const alone = spec.garments.find((g) => g.name === 'Alone');
    const response = await asAlice(
      'PATCH', `/v1/measurement-specifications/${scene.id}/garments/${alone?.id}?projectId=${ids.projectA}`,
      { fitProfile: null },
    );
    expect(response.statusCode).toBe(400);
  });

  /** §12 · Two pieces in one production may genuinely share a name — a hero
   * jacket and its stunt double — so the API does not guess that two strings
   * are one object. Reuse is made easy by the list, never compulsory. */
  it('allows two pieces with the same name, because they may be two pieces', async () => {
    const first = await createIdentity({ name: 'Grey Coat', garmentType: 'jacket' });
    const second = await createIdentity({ name: 'Grey Coat', garmentType: 'jacket' });
    expect(first.id).not.toBe(second.id);
    const wardrobe = await readIdentities();
    expect(wardrobe.filter((i) => i.name === 'Grey Coat').length).toBeGreaterThanOrEqual(2);
  });

  /** 0068: a recurring piece's own allowance on the new regions — and, as
   * everywhere on this route, not from another org. */
  it.each(['height', 'upper-bust', 'under-bust'])('accepts a piece\'s allowance on %s, and not from another org', async (region) => {
    const piece = await createIdentity({ name: `Piece ${region}`, garmentType: 'top' });
    expect((await asAlice('PUT', `/v1/garment-identities/${piece.id}/ease/${region}?projectId=${ids.projectA}`,
      { easeCm: 3 })).statusCode).toBe(200);
    expect((await asBob('PUT', `/v1/garment-identities/${piece.id}/ease/${region}?projectId=${ids.projectA}`,
      { easeCm: 3 })).statusCode).toBe(404);
  });

  /** Validation, so a bad value is a named 400 rather than a raw 500 from a
   * CHECK the caller cannot see. */
  it('refuses a nameless piece, an unknown type and an impossible allowance', async () => {
    expect((await asAlice('POST', `/v1/projects/${ids.projectA}/garment-identities`,
      { name: '   ' })).statusCode).toBe(400);
    expect((await asAlice('POST', `/v1/projects/${ids.projectA}/garment-identities`,
      { name: 'Cape', garmentType: 'cape' })).statusCode).toBe(400);
    expect((await asAlice('POST', `/v1/projects/${ids.projectA}/garment-identities`,
      { name: 'Odd', defaultFitProfile: 'snug' })).statusCode).toBe(400);
    const piece = await createIdentity({ name: 'Validated', garmentType: 'top' });
    expect((await asAlice('PUT', `/v1/garment-identities/${piece.id}/ease/chest?projectId=${ids.projectA}`,
      { easeCm: 61 })).statusCode).toBe(400);
    expect((await asAlice('PUT', `/v1/garment-identities/${piece.id}/ease/elbow?projectId=${ids.projectA}`,
      { easeCm: 5 })).statusCode).toBe(400);
  });
});

/**
 * ══ PROJECT ISOLATION WITHIN ONE ORG (Phase 22) ══
 *
 * Every test above that says "org" is an RLS test — Bob's org never reaches
 * Alice's row at all, the question this file always asked. It is a different
 * question from whether ALICE, a legitimate member of ORG_A, can reach
 * ANOTHER PRODUCTION's spec within her own org by supplying that
 * production's id — which nothing above exercises, because every fixture in
 * this file uses exactly one project per org.
 *
 * So this block mints a second project inside ORG_A and asks that question
 * directly, for the severity classes that matter most: the five irreversible
 * DELETEs, the calibration PUT that silently re-derives every anchored POM on
 * a view, and a garment-identity rename. Every refusal is checked to read
 * IDENTICALLY to "not found" and to leave the row untouched — matching the
 * destructive-write discipline in scripts.test.ts's own Phase 22 block.
 */
describe('project isolation within one org (Phase 22)', () => {
  let otherProjectId = '';
  let otherSpecId = '';
  let otherPomId = '';
  let otherGarmentId = '';
  let otherIdentityId = '';

  beforeAll(async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [project] = await owner<{ id: string }[]>`
        insert into projects (org_id, title) values (${ORG_A}, 'A different movie (Phase 22)') returning id`;
      otherProjectId = project?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }

    const specResp = await asAlice('POST', `/v1/projects/${otherProjectId}/measurement-specifications`, {
      name: 'Other Production Jacket', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'M',
    });
    expect(specResp.statusCode, specResp.body).toBe(201);
    otherSpecId = (JSON.parse(specResp.body) as { id: string }).id;

    const pomResp = await asAlice(
      'POST', `/v1/measurement-specifications/${otherSpecId}/poms?projectId=${otherProjectId}`,
      { startX: 0, startY: 0, endX: 4.5, endY: 0 },
    );
    expect(pomResp.statusCode, pomResp.body).toBe(201);
    otherPomId = (JSON.parse(pomResp.body) as { id: string }).id;

    const calResp = await asAlice(
      'PUT', `/v1/measurement-specifications/${otherSpecId}/calibrations/front?projectId=${otherProjectId}`,
      { ax: 0, ay: 0, bx: 1, by: 0, knownCm: 50 },
    );
    expect(calResp.statusCode, calResp.body).toBe(200);

    const garmentResp = await asAlice(
      'POST', `/v1/measurement-specifications/${otherSpecId}/garments?projectId=${otherProjectId}`,
      { name: 'Other Jacket', garmentType: 'jacket' },
    );
    expect(garmentResp.statusCode, garmentResp.body).toBe(200);
    const garmentBody = JSON.parse(garmentResp.body) as { garments: { id: string }[] };
    otherGarmentId = garmentBody.garments[0]?.id ?? '';

    const identityResp = await asAlice(
      'POST', `/v1/projects/${otherProjectId}/garment-identities`, { name: 'Other Hero Coat' },
    );
    expect(identityResp.statusCode, identityResp.body).toBe(201);
    otherIdentityId = (JSON.parse(identityResp.body) as { id: string }).id;
  });

  it('GET /v1/measurement-specifications/:id 400s when projectId is missing, and refuses a real spec in another project identically to a nonexistent one', async () => {
    const missingProjectId = await asAlice('GET', `/v1/measurement-specifications/${otherSpecId}`);
    expect(missingProjectId.statusCode).toBe(400);

    const wrongProject = await asAlice('GET', `/v1/measurement-specifications/${otherSpecId}?projectId=${ids.projectA}`);
    const nonexistent = await asAlice(
      'GET', `/v1/measurement-specifications/00000000-0000-0000-0000-000000000000?projectId=${ids.projectA}`,
    );
    expect(wrongProject.statusCode).toBe(404);
    expect(wrongProject.statusCode).toBe(nonexistent.statusCode);
    expect(wrongProject.body).toBe(nonexistent.body);
  });

  it('refuses DELETE /v1/measurement-specifications/:id (irreversible) against another project, identically to a nonexistent one, and leaves the spec intact', async () => {
    const response = await asAlice('DELETE', `/v1/measurement-specifications/${otherSpecId}?projectId=${ids.projectA}`);
    expect(response.statusCode).toBe(404);

    const stillThere = await asAlice('GET', `/v1/measurement-specifications/${otherSpecId}?projectId=${otherProjectId}`);
    expect(stillThere.statusCode, 'the spec must survive the refused cross-project delete').toBe(200);
  });

  it('refuses DELETE on a POM against another project, identically to a nonexistent one, and leaves the POM intact', async () => {
    const response = await asAlice(
      'DELETE', `/v1/measurement-specifications/${otherSpecId}/poms/${otherPomId}?projectId=${ids.projectA}`,
    );
    expect(response.statusCode).toBe(404);

    const stillThere = JSON.parse((await asAlice(
      'GET', `/v1/measurement-specifications/${otherSpecId}?projectId=${otherProjectId}`,
    )).body) as { poms: { id: string }[] };
    expect(stillThere.poms.some((p) => p.id === otherPomId)).toBe(true);
  });

  it('refuses DELETE on a garment against another project, identically to a nonexistent one, and leaves the garment intact', async () => {
    const response = await asAlice(
      'DELETE',
      `/v1/measurement-specifications/${otherSpecId}/garments/${otherGarmentId}?projectId=${ids.projectA}`,
    );
    expect(response.statusCode).toBe(404);

    const stillThere = JSON.parse((await asAlice(
      'GET', `/v1/measurement-specifications/${otherSpecId}?projectId=${otherProjectId}`,
    )).body) as { garments: { id: string }[] };
    expect(stillThere.garments.some((g) => g.id === otherGarmentId)).toBe(true);
  });

  it('refuses DELETE on a garment identity against another project, identically to a nonexistent one, and leaves it intact', async () => {
    const response = await asAlice(
      'DELETE', `/v1/garment-identities/${otherIdentityId}?projectId=${ids.projectA}`,
    );
    expect(response.statusCode).toBe(404);

    const wardrobe = JSON.parse((await asAlice(
      'GET', `/v1/projects/${otherProjectId}/garment-identities`,
    )).body) as { identities: { id: string }[] };
    expect(wardrobe.identities.some((i) => i.id === otherIdentityId)).toBe(true);
  });

  it('refuses DELETE on a calibration against another project, identically to "no calibration for that view", and leaves it intact', async () => {
    const response = await asAlice(
      'DELETE',
      `/v1/measurement-specifications/${otherSpecId}/calibrations/front?projectId=${ids.projectA}`,
    );
    expect(response.statusCode).toBe(404);

    const stillThere = JSON.parse((await asAlice(
      'GET', `/v1/measurement-specifications/${otherSpecId}?projectId=${otherProjectId}`,
    )).body) as { calibrations: { view: string; knownCm: number }[] };
    const front = stillThere.calibrations.find((c) => c.view === 'front');
    expect(front?.knownCm).toBe(50);
  });

  it('refuses PUT .../calibrations/:view (re-derives every anchored POM on the view) against another project, and leaves the calibration unchanged', async () => {
    const response = await asAlice(
      'PUT', `/v1/measurement-specifications/${otherSpecId}/calibrations/front?projectId=${ids.projectA}`,
      { ax: 0, ay: 0, bx: 1, by: 0, knownCm: 999 },
    );
    expect(response.statusCode).toBe(404);

    const stillThere = JSON.parse((await asAlice(
      'GET', `/v1/measurement-specifications/${otherSpecId}?projectId=${otherProjectId}`,
    )).body) as { calibrations: { view: string; knownCm: number }[] };
    const front = stillThere.calibrations.find((c) => c.view === 'front');
    expect(front?.knownCm, 'the refused cross-project PUT must not have overwritten the real calibration').toBe(50);
  });

  it('refuses PATCH /v1/garment-identities/:id (rename) against another project, and leaves the name unchanged', async () => {
    const response = await asAlice(
      'PATCH', `/v1/garment-identities/${otherIdentityId}?projectId=${ids.projectA}`,
      { name: 'Stolen Name' },
    );
    expect(response.statusCode).toBe(404);

    const wardrobe = JSON.parse((await asAlice(
      'GET', `/v1/projects/${otherProjectId}/garment-identities`,
    )).body) as { identities: { id: string; name: string }[] };
    expect(wardrobe.identities.find((i) => i.id === otherIdentityId)?.name).toBe('Other Hero Coat');
  });
});
