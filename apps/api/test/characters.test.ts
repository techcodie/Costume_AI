/**
 * Characters, measurements and costumes — over HTTP, against a real Postgres.
 *
 * The isolation assertions are the reason this file exists rather than a set of
 * unit tests over the handlers. packages/db proves the POLICIES isolate;
 * test/api.test.ts proves the projects route drives them. Neither says anything
 * about these five new tables, and "the policy exists" has already been shown
 * once in this repository to be a different claim from "the policy applies"
 * (0008 shipped with the pre-0003 predicate and rls.test.ts caught it).
 *
 * So every route here is asked the cross-tenant question directly.
 *
 * The roster is NOT seeded through the API, because no endpoint creates a
 * character — the parser does, on upload. It is seeded as the owner, which is
 * what the parse would have written.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { normalizeConfig } from '../src/routes/costumes.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const STORAGE = TEST_STORAGE;

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'c1c1c1c1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'd1d1d1d1-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
/** What `ids.sceneWadeOnly`'s fingerprint is hashed from, so a test can name its key. */
const WADE_ONLY_SEED = `${ORG_A}/wade-only`;

let app: FastifyInstance;
const ids = {
  alice: '', bob: '',
  projectA: '', projectB: '',
  viktoriaA: '', wadeA: '', characterB: '',
  sceneA: '', sceneB: '',
  /** A second scene of Alpha's, with WADE in it and VIKTORIA not. See `seed()`. */
  sceneWadeOnly: '',
};

/**
 * Seed as the OWNER — a superuser, so RLS does not apply to the seed itself.
 * Seeding through the policies would beg the question the tests below ask.
 */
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
          ${sceneFingerprint(orgId)}, ${`sfp-${orgId}`}, 0, 'INT. WAR ROOM - NIGHT',
          ${owner.array(['WAR ROOM'])}, 'The room is cold.', 'slug.intext.v1'
        ) returning id`;
      return {
        userId: user?.id ?? '',
        projectId: project?.id ?? '',
        scriptId: script?.id ?? '',
        sceneId: scene?.id ?? '',
      };
    };

    const a = await mk(ORG_A, 'Alpha', 'alice-chars@alpha.test');
    const b = await mk(ORG_B, 'Beta', 'bob-chars@beta.test');
    ids.alice = a.userId; ids.projectA = a.projectId; ids.sceneA = a.sceneId;
    ids.bob = b.userId; ids.projectB = b.projectId; ids.sceneB = b.sceneId;

    /** What the parser would have written on upload. */
    const character = async (
      orgId: string, projectId: string, sceneId: string,
      normalized: string, canonical: string, sceneCount: number, speaking: boolean,
    ) => {
      const [row] = await owner<{ id: string }[]>`
        insert into characters (
          org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count
        ) values (
          ${orgId}, ${projectId}, ${normalized}, ${canonical}, ${sceneCount},
          ${speaking ? sceneCount : 0}
        ) returning id`;
      await owner`
        insert into character_aliases (org_id, character_id, alias, source)
        values (${orgId}, ${row?.id ?? ''}, ${canonical}, 'parser')`;
      await owner`
        insert into scene_characters (
          org_id, scene_id, character_id, cue, speaking, physically_present, line_count
        ) values (
          ${orgId}, ${sceneId}, ${row?.id ?? ''}, ${canonical}, ${speaking}, true, 4
        )`;
      return row?.id ?? '';
    };

    ids.viktoriaA = await character(ORG_A, ids.projectA, ids.sceneA, 'VIKTORIA', 'VIKTORIA', 9, true);
    ids.wadeA = await character(ORG_A, ids.projectA, ids.sceneA, 'WADE', 'WADE', 3, true);
    ids.characterB = await character(ORG_B, ids.projectB, ids.sceneB, 'HARBOUR', 'HARBOUR', 5, true);

    /*
     * A SCENE ALICE CAN SEE THAT VIKTORIA IS NOT IN.
     *
     * Without it, every "not a scene this character appears in" case had to
     * send Beta's scene, and RLS hides Beta's scenes from Alice whatever the
     * route checks. So those cases passed just as well against a route that
     * never asked about the character. This scene is in Alpha's own script
     * and holds WADE only: refusing it for VIKTORIA can only come from the
     * character check, and accepting it for WADE shows it is visible.
     */
    const [wadeOnly] = await owner<{ id: string }[]>`
      insert into scenes (
        org_id, project_id, script_id, scene_index, order_key, fingerprint,
        slug_fingerprint, slug_occurrence, slug, location_parts, body,
        boundary_rule_id
      ) values (
        ${ORG_A}, ${ids.projectA}, ${a.scriptId}, 1, 2000,
        ${sceneFingerprint(WADE_ONLY_SEED)}, ${`sfp-${WADE_ONLY_SEED}`}, 0, 'INT. CORRIDOR - NIGHT',
        ${owner.array(['CORRIDOR'])}, 'The corridor is empty.', 'slug.intext.v1'
      ) returning id`;
    ids.sceneWadeOnly = wadeOnly?.id ?? '';
    await owner`
      insert into scene_characters (
        org_id, scene_id, character_id, cue, speaking, physically_present, line_count
      ) values (
        ${ORG_A}, ${ids.sceneWadeOnly}, ${ids.wadeA}, 'WADE', true, true, 2
      )`;
  } finally {
    await owner.end({ timeout: 5 });
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await seed();
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
  });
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

/**
 * A FINGERPRINT A PARSER COULD ACTUALLY EMIT.
 *
 * This fixture seeded `fp-<orgId>`, which no parse produces: a fingerprint is
 * `sha256(...).slice(0, 32)`. It went unnoticed while nothing constrained the
 * value, and 0075 made it visible — `costumes.scene_key` is `p:<fingerprint>`
 * with a CHECK pinning 32 hex, so a costume linked to this scene was refused
 * with 23514 and the route answered 500.
 *
 * The CHECK is right and the fixture was wrong, which is the same conclusion
 * `dc40db3` reached for the measurement-specification fixture and `59e765e`
 * for the web ones. Fixed by making the fixture realistic, never by loosening
 * the constraint.
 */
function sceneFingerprint(seed: string): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, 32);
}

/** The key a costume linked to `ids.sceneWadeOnly` stores and reads back with. */
const wadeOnlyKey = (): string => `p:${sceneFingerprint(WADE_ONLY_SEED)}`;

describe('the roster', () => {
  it('lists a project cast, leads first', async () => {
    const response = await asAlice('GET', `/v1/projects/${ids.projectA}/characters`);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.characters).toHaveLength(2);
    // Ordered by scene count descending — the leads are what this screen is for.
    expect(body.characters[0].canonicalName).toBe('VIKTORIA');
    expect(body.characters[0].sceneCount).toBe(9);
    expect(body.characters[1].canonicalName).toBe('WADE');
    // The parser's aliases come through; nothing here resolves them.
    expect(body.characters[0].aliases).toEqual(['VIKTORIA']);
    expect(body.characters[0].hasMeasurements).toBe(false);
    expect(body.characters[0].costumeCount).toBe(0);
  });

  it('returns one character with appearances and an empty measurement slot', async () => {
    const response = await asAlice('GET', `/v1/characters/${ids.viktoriaA}?projectId=${ids.projectA}`);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.canonicalName).toBe('VIKTORIA');
    expect(body.projectId).toBe(ids.projectA);
    // null, not an object of nulls: never measured is its own state.
    expect(body.measurements).toBeNull();
    expect(body.costumes).toEqual([]);
    expect(body.appearances).toHaveLength(1);
    expect(body.appearances[0].sceneId).toBe(ids.sceneA);
    expect(body.appearances[0].slug).toBe('INT. WAR ROOM - NIGHT');
    expect(body.appearances[0].physicallyPresent).toBe(true);
    // The script's fact, not the scene's: this fixture's only scene is unnumbered, so the script numbers none.
    // undefined (the field missing) fails this as surely as true does.
    expect(body.appearances[0].scriptNumbersScenes).toBe(false);
  });

  it("404s on another org's project rather than returning an empty roster", async () => {
    // An empty list would read as "this film has no cast", which is a fact
    // about the film rather than about permission.
    const response = await asBob('GET', `/v1/projects/${ids.projectA}/characters`);
    expect(response.statusCode).toBe(404);
  });

  it("404s on another org's character", async () => {
    const response = await asBob('GET', `/v1/characters/${ids.viktoriaA}?projectId=${ids.projectB}`);
    expect(response.statusCode).toBe(404);
  });
});

describe('measurements', () => {
  it('is null before anyone has been measured', async () => {
    const response = await asAlice('GET', `/v1/characters/${ids.wadeA}/measurements?projectId=${ids.projectA}`);
    expect(response.statusCode).toBe(200);
    expect(response.json().measurements).toBeNull();
  });

  it('stores a profile and reads it back', async () => {
    const put = await asAlice('PUT', `/v1/characters/${ids.viktoriaA}/measurements?projectId=${ids.projectA}`, {
      heightCm: 172.5, weightKg: 64, chestCm: 92, waistCm: 74, hipsCm: 98,
      shoulderWidthCm: 41, sleeveLengthCm: 60, inseamCm: 79, neckCm: 34,
      armLengthCm: 57, thighCm: 55,
      bodyType: 'Athletic', shoeSize: '39 EU', preferredUnit: 'cm',
      notes: 'Prefers a longer coat sleeve.',
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().measurements.heightCm).toBe(172.5);

    const get = await asAlice('GET', `/v1/characters/${ids.viktoriaA}/measurements?projectId=${ids.projectA}`);
    const m = get.json().measurements;
    // Numeric comes off the driver as a string; the route converts once so
    // every consumer gets the same type.
    expect(m.heightCm).toBe(172.5);
    expect(m.chestCm).toBe(92);
    expect(m.bodyType).toBe('Athletic');
    expect(m.shoeSize).toBe('39 EU');
    expect(m.notes).toBe('Prefers a longer coat sleeve.');
  });

  it('UPSERTS rather than creating a second profile', async () => {
    await asAlice('PUT', `/v1/characters/${ids.wadeA}/measurements?projectId=${ids.projectA}`, { chestCm: 100 });
    const second = await asAlice('PUT', `/v1/characters/${ids.wadeA}/measurements?projectId=${ids.projectA}`, { chestCm: 104 });
    expect(second.statusCode).toBe(200);
    expect(second.json().measurements.chestCm).toBe(104);

    const roster = await asAlice('GET', `/v1/projects/${ids.projectA}/characters`);
    const wade = roster.json().characters.find((c: { id: string }) => c.id === ids.wadeA);
    expect(wade.hasMeasurements).toBe(true);
  });

  it('treats an empty string as NOT RECORDED, not as an error', async () => {
    // A form submits every field it renders; most are blank on a character
    // nobody has measured yet. Rejecting that would make the common case an
    // error state.
    const response = await asAlice('PUT', `/v1/characters/${ids.wadeA}/measurements?projectId=${ids.projectA}`, {
      chestCm: 104, waistCm: '', hipsCm: null,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().measurements.waistCm).toBeNull();
    expect(response.json().measurements.hipsCm).toBeNull();
  });

  it('refuses negative values, naming every bad field at once', async () => {
    const response = await asAlice('PUT', `/v1/characters/${ids.wadeA}/measurements?projectId=${ids.projectA}`, {
      chestCm: -5, waistCm: -1,
    });
    expect(response.statusCode).toBe(400);
    // Both, not just the first: a form with two bad fields must not take two
    // round trips to fix.
    expect(response.json().detail).toHaveLength(2);
    expect(String(response.json().detail)).toContain('chestCm');
    expect(String(response.json().detail)).toContain('waistCm');
  });

  it('refuses a non-numeric value', async () => {
    const response = await asAlice('PUT', `/v1/characters/${ids.wadeA}/measurements?projectId=${ids.projectA}`, {
      chestCm: 'not a number',
    });
    expect(response.statusCode).toBe(400);
  });

  it('does not let one org write measurements onto another org\'s character', async () => {
    const response = await asBob('PUT', `/v1/characters/${ids.viktoriaA}/measurements?projectId=${ids.projectB}`, {
      chestCm: 200,
    });
    expect(response.statusCode).toBe(404);

    // And the real profile is untouched.
    const check = await asAlice('GET', `/v1/characters/${ids.viktoriaA}/measurements?projectId=${ids.projectA}`);
    expect(check.json().measurements.chestCm).toBe(92);
  });
});

/**
 * PROJECT ISOLATION WITHIN ONE ORG (Phase 21) — GET /v1/characters/:id,
 * GET /v1/characters/:id/measurements and PUT /v1/characters/:id/measurements
 * all resolved a character by id alone before this phase, trusting RLS's
 * org boundary only. The "404s on another org's character"/"...org's
 * character" tests above already prove the ORG boundary; a SECOND project
 * in the SAME org as Alice's is the only way to exercise the narrower
 * PROJECT boundary. PUT is the more severe of the three: it can overwrite
 * another project's character's measurement profile outright, not merely
 * read it.
 */
describe('characters: project isolation within one org (Phase 21)', () => {
  let otherProjectId = '';
  let otherCharacterId = '';

  beforeAll(async () => {
    const owner2 = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [otherProject] = await owner2<{ id: string }[]>`
        insert into projects (org_id, title) values (${ORG_A}, 'A different movie (Phase 21)') returning id`;
      otherProjectId = otherProject?.id ?? '';
      const [otherCharacter] = await owner2<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${ORG_A}, ${otherProjectId}::uuid, 'OTHERCHARACTER', 'Other Character') returning id`;
      otherCharacterId = otherCharacter?.id ?? '';
    } finally {
      await owner2.end({ timeout: 5 });
    }
  });

  it('GET /v1/characters/:id 400s when projectId is missing', async () => {
    expect((await call(ids.alice, ORG_A, 'GET', `/v1/characters/${otherCharacterId}`)).statusCode).toBe(400);
  });

  it('GET/PUT .../measurements 400 when projectId is missing', async () => {
    expect((await call(ids.alice, ORG_A, 'GET', `/v1/characters/${otherCharacterId}/measurements`)).statusCode)
      .toBe(400);
    expect((await call(ids.alice, ORG_A, 'PUT', `/v1/characters/${otherCharacterId}/measurements`, { chestCm: 1 }))
      .statusCode).toBe(400);
  });

  it("refuses GET /v1/characters/:id against another project in the SAME org, identically to a nonexistent one", async () => {
    const wrongProject = await asAlice('GET', `/v1/characters/${otherCharacterId}?projectId=${ids.projectA}`);
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await asAlice(
      'GET', `/v1/characters/00000000-0000-0000-0000-000000000000?projectId=${ids.projectA}`,
    );
    expect(wrongProject.json()).toEqual(unknown.json());

    // Still resolves correctly against the character's own project.
    const rightProject = await asAlice('GET', `/v1/characters/${otherCharacterId}?projectId=${otherProjectId}`);
    expect(rightProject.statusCode, rightProject.body).toBe(200);
    expect(rightProject.json().canonicalName).toBe('Other Character');
  });

  it("refuses to read another project's measurements, identically to a nonexistent character", async () => {
    const wrongProject = await asAlice(
      'GET', `/v1/characters/${otherCharacterId}/measurements?projectId=${ids.projectA}`,
    );
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await asAlice(
      'GET', `/v1/characters/00000000-0000-0000-0000-000000000000/measurements?projectId=${ids.projectA}`,
    );
    expect(wrongProject.json()).toEqual(unknown.json());
  });

  it("refuses to WRITE another project's measurements, identically to a nonexistent character, and the profile is left untouched", async () => {
    // A real profile first, so a successful cross-project write would be
    // visibly destructive, not merely a no-op against an empty one.
    const seed = await asAlice(
      'PUT', `/v1/characters/${otherCharacterId}/measurements?projectId=${otherProjectId}`, { chestCm: 90 },
    );
    expect(seed.statusCode, seed.body).toBe(200);

    const wrongProject = await asAlice(
      'PUT', `/v1/characters/${otherCharacterId}/measurements?projectId=${ids.projectA}`, { chestCm: 999 },
    );
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await asAlice(
      'PUT', `/v1/characters/00000000-0000-0000-0000-000000000000/measurements?projectId=${ids.projectA}`,
      { chestCm: 999 },
    );
    expect(wrongProject.json()).toEqual(unknown.json());

    // Untouched, and still writes correctly against its own project.
    const stillThere = await asAlice(
      'GET', `/v1/characters/${otherCharacterId}/measurements?projectId=${otherProjectId}`,
    );
    expect(stillThere.json().measurements.chestCm).toBe(90);
  });
});

describe('costumes', () => {
  it('creates a look, lists it, and reads it back', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Naval Greatcoat',
      variationLabel: 'Formal',
      sceneId: ids.sceneA,
      config: {
        colors: { primary: '#1c2b3a', secondary: '#8f7a56', accent: 'not-a-colour' },
        fabric: { material: 'Wool', custom: null },
        components: { top: 'Service tunic', bottom: 'Wool trousers', outerwear: 'Greatcoat' },
        accessories: ['Cap', 'Gloves'],
      },
    });
    expect(created.statusCode).toBe(201);
    const costume = created.json();
    expect(costume.name).toBe('Naval Greatcoat');
    expect(costume.config.colors.primary).toBe('#1c2b3a');
    // An unparseable colour is dropped on the way IN, so a reader never has to
    // defend against a value a writer let through.
    expect(costume.config.colors.accent).toBeNull();
    // Every slot is present even though `footwear` was not sent.
    expect(costume.config.components.footwear).toBeNull();
    expect(costume.config.accessories).toEqual(['Cap', 'Gloves']);

    const list = await asAlice('GET', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`);
    expect(list.json().costumes).toHaveLength(1);

    const one = await asAlice('GET', `/v1/costumes/${costume.id}?projectId=${ids.projectA}`);
    expect(one.statusCode).toBe(200);
    expect(one.json().characterId).toBe(ids.viktoriaA);
  });

  it('requires a name', async () => {
    const response = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: '   ',
    });
    expect(response.statusCode).toBe(400);
  });

  it('refuses a scene the character does not appear in', async () => {
    // Storing null silently would produce a costume attached to nothing, with
    // no explanation of why the link the user chose did not stick.
    //
    // Asked with a scene of Alice's own: Beta's is hidden from her by RLS, so
    // refusing it says nothing about whether the route checks the character.
    const response = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Wrong scene', sceneId: ids.sceneWadeOnly,
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('sceneId does not name a scene this character appears in');

    // The same scene is accepted for the character who is in it, so the
    // refusal above is about VIKTORIA and not about the scene.
    const wade = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Right scene', sceneId: ids.sceneWadeOnly,
    });
    expect(wade.statusCode, wade.body).toBe(201);
    expect(wade.json().sceneId).toBe(wadeOnlyKey());

    // Another org's scene is refused in the same words.
    const otherOrg = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Wrong scene', sceneId: ids.sceneB,
    });
    expect(otherOrg.statusCode).toBe(400);
    expect(otherOrg.json().error).toBe('sceneId does not name a scene this character appears in');
  });

  it('allows a costume with no scene at all', async () => {
    const response = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'General look', sceneId: null,
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().sceneId).toBeNull();
  });

  it('patches config wholesale and other fields partially', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Field Dress',
      config: { colors: { primary: '#553311' }, accessories: ['Belt'] },
    });
    const id = created.json().id;

    // Status alone must not blank the name.
    const statusOnly = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, { status: 'approved' });
    expect(statusOnly.statusCode).toBe(200);
    expect(statusOnly.json().status).toBe('approved');
    expect(statusOnly.json().name).toBe('Field Dress');
    expect(statusOnly.json().config.colors.primary).toBe('#553311');

    // config replaces: clearing a colour has to be expressible. THAT is why a
    // merging PATCH was not the answer to the lost update below — a merge
    // cannot express a deletion by omission, and this assertion is what it
    // would have cost.
    const beforeConfig = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    const configPatch = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      version: beforeConfig.json().version,
      config: { colors: { secondary: '#aabbcc' }, accessories: [] },
    });
    expect(configPatch.json().config.colors.primary).toBeNull();
    expect(configPatch.json().config.colors.secondary).toBe('#aabbcc');
    expect(configPatch.json().config.accessories).toEqual([]);
  });

  it('refuses an empty name and an unknown status on PATCH', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, { name: 'Temp' });
    const id = created.json().id;
    expect((await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, { name: '  ' })).statusCode).toBe(400);
    expect((await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, { status: 'sewn' })).statusCode).toBe(400);
  });

  it('deletes, and a second delete is a 404', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Disposable',
    });
    const id = created.json().id;
    expect((await asAlice('DELETE', `/v1/costumes/${id}?projectId=${ids.projectA}`)).statusCode).toBe(204);
    // The caller asked to remove something specific and it was not there.
    expect((await asAlice('DELETE', `/v1/costumes/${id}?projectId=${ids.projectA}`)).statusCode).toBe(404);
  });

  it('counts costumes on the roster', async () => {
    const roster = await asAlice('GET', `/v1/projects/${ids.projectA}/characters`);
    const viktoria = roster.json().characters.find((c: { id: string }) => c.id === ids.viktoriaA);
    expect(viktoria.costumeCount).toBeGreaterThan(0);
  });

  describe('isolation', () => {
    it("cannot list, create, read, patch or delete another org's costumes", async () => {
      const created = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
        name: 'Alpha only',
      });
      const id = created.json().id;

      expect((await asBob('GET', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectB}`)).statusCode).toBe(404);
      expect((await asBob('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectB}`, { name: 'x' }))
        .statusCode).toBe(404);
      expect((await asBob('GET', `/v1/costumes/${id}?projectId=${ids.projectB}`)).statusCode).toBe(404);
      expect((await asBob('PATCH', `/v1/costumes/${id}?projectId=${ids.projectB}`, { name: 'stolen' })).statusCode).toBe(404);
      expect((await asBob('DELETE', `/v1/costumes/${id}?projectId=${ids.projectB}`)).statusCode).toBe(404);

      // Still there, still named what Alice named it.
      const check = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
      expect(check.statusCode).toBe(200);
      expect(check.json().name).toBe('Alpha only');
    });
  });
});

/**
 * PROJECT ISOLATION WITHIN ONE ORG (Phase 20) — every costumes.ts route
 * above is now project-scoped, not only org-scoped (the identical gap
 * Phase 10/18/19 already closed on design-requests.ts and
 * merchandise.ts's own sibling routes). The "isolation" describe above
 * proves the ORG boundary RLS already enforced; a SECOND project in the
 * SAME org as Alice's is the only way to exercise the narrower PROJECT
 * boundary RLS cannot see.
 */
describe('costumes: project isolation within one org (Phase 20)', () => {
  let otherProjectId = '';
  let otherCharacterId = '';

  beforeAll(async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [otherProject] = await owner<{ id: string }[]>`
        insert into projects (org_id, title) values (${ORG_A}, 'A different movie (Phase 20)') returning id`;
      otherProjectId = otherProject?.id ?? '';
      const [otherCharacter] = await owner<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${ORG_A}, ${otherProjectId}::uuid, 'OTHERCHARACTER', 'Other Character') returning id`;
      otherCharacterId = otherCharacter?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('GET/POST .../costumes 400 when projectId is missing', async () => {
    expect((await call(ids.alice, ORG_A, 'GET', `/v1/characters/${ids.viktoriaA}/costumes`)).statusCode).toBe(400);
    expect((await call(ids.alice, ORG_A, 'POST', `/v1/characters/${ids.viktoriaA}/costumes`, { name: 'x' }))
      .statusCode).toBe(400);
  });

  it('GET/PATCH/DELETE /v1/costumes/:id 400 when projectId is missing', async () => {
    const created = await asAlice(
      'POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, { name: 'Needs a project' },
    );
    const id = created.json().id;
    expect((await call(ids.alice, ORG_A, 'GET', `/v1/costumes/${id}`)).statusCode).toBe(400);
    expect((await call(ids.alice, ORG_A, 'PATCH', `/v1/costumes/${id}`, { name: 'x' })).statusCode).toBe(400);
    expect((await call(ids.alice, ORG_A, 'DELETE', `/v1/costumes/${id}`)).statusCode).toBe(400);
  });

  it("refuses to list or create costumes against another project's character, in the SAME org", async () => {
    const asOtherProject = `?projectId=${otherProjectId}`;
    const list = await asAlice('GET', `/v1/characters/${ids.viktoriaA}/costumes${asOtherProject}`);
    expect(list.statusCode).toBe(404);
    const create = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes${asOtherProject}`, { name: 'x' });
    expect(create.statusCode).toBe(404);

    // Still resolves correctly against the character's own, right project.
    const rightProject = await asAlice('GET', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`);
    expect(rightProject.statusCode).toBe(200);
  });

  it("refuses to GET/PATCH/DELETE a real costume through another project in the SAME org, identically to a nonexistent one, and the costume is left untouched", async () => {
    const created = await asAlice(
      'POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, { name: 'Project A only' },
    );
    const id = created.json().id;

    const wrongProject = await asAlice('GET', `/v1/costumes/${id}?projectId=${otherProjectId}`);
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await asAlice(
      'GET', `/v1/costumes/00000000-0000-0000-0000-000000000000?projectId=${otherProjectId}`,
    );
    expect(wrongProject.json()).toEqual(unknown.json());

    const wrongPatch = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${otherProjectId}`, { name: 'Stolen' });
    expect(wrongPatch.statusCode).toBe(404);
    const wrongDelete = await asAlice('DELETE', `/v1/costumes/${id}?projectId=${otherProjectId}`);
    expect(wrongDelete.statusCode).toBe(404);

    // Untouched, and still resolves correctly against its own project.
    const stillThere = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    expect(stillThere.statusCode).toBe(200);
    expect(stillThere.json().name).toBe('Project A only');
  });

  it("a character and costume genuinely belonging to the other project resolve correctly against it", async () => {
    const created = await asAlice(
      'POST', `/v1/characters/${otherCharacterId}/costumes?projectId=${otherProjectId}`, { name: 'Other project own look' },
    );
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().id;

    const fetched = await asAlice('GET', `/v1/costumes/${id}?projectId=${otherProjectId}`);
    expect(fetched.statusCode).toBe(200);

    // And refused against Alice's OTHER project, same org.
    const wrongProject = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    expect(wrongProject.statusCode).toBe(404);
  });
});

/**
 * ── THE ARTWORK KEY, END TO END ──
 *
 * Its own describe, AFTER the costume tests, because these create rows on the
 * same character and one of those tests counts them. The unit tests cover what
 * `normalizeConfig` builds; these cover the ROUTES, where the org and the
 * project are resolved — a normaliser given the right scope proves nothing
 * about a handler that hands it the wrong one.
 */
describe('the embroidery artwork key is derived, never accepted', () => {
  it("derives it from the caller's org and the costume's project", async () => {
    const sha = 'e'.repeat(64);
    const created = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Embroidered Tunic',
      config: { embroidery: { sourceSha256: sha, style: 'satin' } },
    });
    expect(created.statusCode, created.body).toBe(201);
    const key = created.json().config.embroidery.sourceKey as string;
    expect(key).toMatch(new RegExp(`^orgs/${ORG_A}/projects/`));
    expect(key.endsWith(`/${sha}`)).toBe(true);
    expect(key).not.toContain(ORG_B);
  });

  it('refuses a named storage key by its old field name, on create and on update', async () => {
    const named = { sourceKey: `orgs/${ORG_B}/projects/theirs/deadbeef`, style: 'satin' };

    const onCreate = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Named Key', config: { embroidery: named },
    });
    expect(onCreate.statusCode, onCreate.body).toBe(400);
    expect(onCreate.json().error).toMatch(/sourceKey no longer accepted/);

    const ok = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'For Patching',
    });
    expect(ok.statusCode).toBe(201);
    const onUpdate = await asAlice('PATCH', `/v1/costumes/${ok.json().id}?projectId=${ids.projectA}`, {
      /* A current version, so the refusal under test is the sourceKey one and
         not the concurrency precondition in front of it. */
      version: ok.json().version,
      config: { embroidery: named },
    });
    expect(onUpdate.statusCode, onUpdate.body).toBe(400);
    expect(onUpdate.json().error).toMatch(/sourceKey no longer accepted/);
  });
});

describe('config normalisation', () => {
  /*
   * THE SCOPE IS NOT A TEST DETAIL. An artwork key is rebuilt from it, so
   * every call has to name an org and a project — there is no overload that
   * takes only the raw body, which is what stops a caller supplying its own.
   */
  const SCOPE = {
    orgId: 'a1a1a1a1-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    projectId: 'b2b2b2b2-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  };
  /**
   * Unit-level, because the property is about what CANNOT be stored, and the
   * cheapest way to cover the shapes a client can send is directly.
   */
  it('always produces every key, whatever it is given', () => {
    for (const input of [undefined, null, 'string', 42, [], {}]) {
      const config = normalizeConfig(input, SCOPE);
      expect(Object.keys(config.colors).sort()).toEqual(['accent', 'primary', 'secondary']);
      expect(Object.keys(config.components).sort())
        .toEqual(['bottom', 'footwear', 'outerwear', 'top']);
      expect(config.accessories).toEqual([]);
      expect(config.fabric.material).toBeNull();
    }
  });

  it('keeps valid hex in both forms and drops anything else', () => {
    const config = normalizeConfig({
      colors: { primary: '#ABC', secondary: '#1c2b3a', accent: 'rebeccapurple' },
    }, SCOPE);
    expect(config.colors.primary).toBe('#abc');
    expect(config.colors.secondary).toBe('#1c2b3a');
    expect(config.colors.accent).toBeNull();
  });

  it('drops empty accessories and caps the list', () => {
    const config = normalizeConfig({
      accessories: ['Belt', '', '   ', 'Cap', ...Array.from({ length: 80 }, () => 'x')],
    }, SCOPE);
    expect(config.accessories.slice(0, 2)).toEqual(['Belt', 'Cap']);
    expect(config.accessories.length).toBeLessThanOrEqual(50);
  });

  /*
   * THE ARTWORK KEY IS BUILT, NOT COPIED. `sourceKey` used to be stored as
   * sent, so a caller could point a costume's artwork at any object it could
   * name. Nothing dereferenced it yet, which is the only reason it was not
   * already a disclosure — and exactly the argument that let the same defect
   * survive on two other surfaces.
   */
  it('derives the artwork key from the scope and ignores a named one', () => {
    const sha = 'd'.repeat(64);
    const config = normalizeConfig({
      embroidery: { sourceSha256: sha, style: 'satin' },
    }, SCOPE);
    expect(config.embroidery?.sourceKey)
      .toBe(`orgs/${SCOPE.orgId}/projects/${SCOPE.projectId}/${sha}`);

    // A key in the body reaches nothing: the field is not read at all.
    const named = normalizeConfig({
      embroidery: { sourceKey: 'orgs/someone-else/projects/theirs/deadbeef', style: 'satin' },
    }, SCOPE);
    expect(named.embroidery?.sourceKey).toBeNull();
  });

  it('refuses a digest that is not one, rather than storing a key built from junk', () => {
    for (const bad of ['deadbeef', 'z'.repeat(64), 'orgs/x/projects/y/z', '']) {
      const config = normalizeConfig({ embroidery: { sourceSha256: bad } }, SCOPE);
      expect(config.embroidery?.sourceKey, `accepted ${JSON.stringify(bad)}`).toBeNull();
    }
  });
});

/**
 * ══ TWO PEOPLE, ONE COSTUME, AND THE WORK THAT DISAPPEARS ══
 *
 * `PATCH /v1/costumes/:id` replaces `config` wholesale. That is deliberate and
 * is tested above — "clearing a colour has to be expressible", and a merging
 * PATCH could not express a deletion by omission.
 *
 * The cost is a read-modify-write over a shared blob, and TWO SURFACES ALREADY
 * DO IT. `EmbroideryStudio` reads the costume back before writing so it does
 * not erase the colours, and its comment says so. `CostumeEditor` builds its
 * payload from the costume it loaded, and `costumeConfigForWrite` re-sends the
 * EMBROIDERY key along with everything else. So both clients transmit the
 * whole config, each from its own load-time snapshot.
 *
 * When they overlap, one silently drops the other's work and THE SYMPTOM IS AN
 * ABSENCE — nothing errors, and the screen shows a costume that is simply
 * missing something somebody did. This repo has been bitten four times by that
 * shape in the scene-key defects and records it as the dangerous kind.
 *
 * These tests interleave the two writers. The first was written BEFORE the fix
 * and asserted the erasure, so the defect was demonstrated rather than
 * described; it now asserts the refusal, and the erasure it recorded is in the
 * history beside this comment. They are the regression now.
 */
describe('two writers over one costume', () => {
  it('a stale config write is refused, and says what changed under it', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Parade Coat',
      config: { colors: { primary: '#553311' }, accessories: ['Belt'] },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;

    /* ── A reads. The costume editor loads its draft here. ── */
    const readA = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    expect(readA.statusCode).toBe(200);
    const configA = readA.json().config;

    /* ── B reads the same costume, then saves an embroidery design. ── */
    const readB = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    expect(readB.statusCode).toBe(200);
    const wroteB = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      version: readB.json().version,
      config: {
        ...readB.json().config,
        embroidery: {
          sourceSha256: null,
          sourceName: null,
          style: 'satin',
          density: 'medium',
          stitchLength: 'medium',
          thickness: 'standard',
          simplify: 1,
          removeBackground: true,
          threadKeys: [],
          garment: 'tshirt',
          placement: { preset: 'left-chest', x: 0.375, y: 0.335, scale: 0.16, rotation: 0 },
        },
      },
    });
    expect(wroteB.statusCode).toBe(200);
    expect(wroteB.json().config.embroidery, 'B’s design did not save').not.toBeNull();

    /* ── A writes, from the copy it read BEFORE B saved. ── */
    const wroteA = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      version: readA.json().version,
      config: { ...configA, colors: { primary: '#114422' } },
    });

    /*
     * WHAT BECAME IMPOSSIBLE, which is how a race fix is verified — not by
     * what became fast. Before the fix this returned 200 and B's design was
     * gone from the row with nothing saying so.
     */
    expect(wroteA.statusCode, 'a stale config write was allowed').toBe(409);
    expect(wroteA.json().error).toMatch(/changed while you were working/);

    /* The refusal carries what the caller needs to recover, the way the
       cost-ceiling 409s carry spentUsd and ceilingUsd. */
    expect(wroteA.json().currentVersion, 'no current version to recover from').toBeTruthy();
    expect(wroteA.json().currentVersion).not.toBe(readA.json().version);
    expect(wroteA.json().changed, 'the refusal did not say what changed')
      .toContain('embroidery');

    /* ── And nothing was written. ── */
    const after = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    expect(after.json().config.embroidery, 'the design was erased anyway').not.toBeNull();
    expect(after.json().config.colors.primary, 'the refused write landed anyway')
      .toBe('#553311');
  });

  it('a write carrying the current version succeeds, so the refusal is not a wall', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Greatcoat', config: { colors: { primary: '#553311' } },
    });
    const id = created.json().id;

    const read = await asAlice('GET', `/v1/costumes/${id}?projectId=${ids.projectA}`);
    const first = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      version: read.json().version,
      config: { colors: { primary: '#114422' } },
    });
    expect(first.statusCode).toBe(200);

    /* The version MOVES on a write, or a second stale write would be let
       through — the token has to be invalidated by the thing it guards. */
    expect(first.json().version, 'the version did not move').not.toBe(read.json().version);

    const again = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      version: first.json().version,
      config: { colors: { primary: '#aabbcc' } },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().config.colors.primary).toBe('#aabbcc');
  });

  it('a config write with no version is refused, naming what to send', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Cloak', config: { colors: { primary: '#553311' } },
    });
    const id = created.json().id;

    /* OPTIONAL WOULD NOT CLOSE THE HOLE. A version honoured by writers that
       send it and ignored by writers that do not leaves exactly the gap it
       was added for, so its absence is a 400 rather than a silent pass. */
    const response = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      config: { colors: { primary: '#114422' } },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatch(/version is required/);
    expect(response.json().detail, 'the refusal did not say how to recover')
      .toMatch(/Read the costume first/);
  });

  it('fields other than config still patch without a version', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Tunic', config: { colors: { primary: '#553311' } },
    });
    const id = created.json().id;

    /* THE ASYMMETRY IS THE POINT. Every other field is independently
       keep-or-replace, so a write aimed at one cannot carry a stale copy of
       another. Only the blob has that property. */
    const response = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, { status: 'approved' });
    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe('approved');
    expect(response.json().config.colors.primary).toBe('#553311');
  });
});

/**
 * THE KEY A COSTUME READS BACK WITH IS A KEY IT CAN BE SAVED WITH.
 *
 * A costume's `sceneId` on the wire is its stored `p:<fingerprint>` (0075),
 * and the route used to take only a row uuid. So a client sending back what
 * it read — the costume editor on every save after the first, and Duplicate —
 * got a 400. Every test above sends the row uuid exactly once, which is why
 * none of them saw it.
 */
describe('a stored scene key round-trips', () => {
  const keyA = (): string => `p:${sceneFingerprint(ORG_A)}`;
  const LOST = 'u:3f2504e0-4f89-41d3-9a0c-0305e82c3301';

  it('each appearance carries the key a costume stores, beside the row id', async () => {
    const response = await asAlice('GET', `/v1/characters/${ids.viktoriaA}?projectId=${ids.projectA}`);
    expect(response.statusCode).toBe(200);
    const appearances = response.json().appearances as { sceneId: string; sceneKey: string }[];
    expect(appearances.map((a) => [a.sceneId, a.sceneKey])).toEqual([[ids.sceneA, keyA()]]);
  });

  it('a linked costume saves again, and duplicates, with the key it read back', async () => {
    const created = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Court coat', sceneId: ids.sceneA,
    });
    expect(created.statusCode, created.body).toBe(201);
    const read = created.json() as { id: string; sceneId: string | null };
    expect(read.sceneId).toBe(keyA());

    /* What an editor sends on a rename: what it read, the scene included. */
    const renamed = await asAlice('PATCH', `/v1/costumes/${read.id}?projectId=${ids.projectA}`, {
      name: 'Court coat, worn', sceneId: read.sceneId,
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(renamed.json().name).toBe('Court coat, worn');
    expect(renamed.json().sceneId).toBe(keyA());

    /* Duplicate is a POST carrying the same key. */
    const copy = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Court coat (copy)', sceneId: read.sceneId,
    });
    expect(copy.statusCode, copy.body).toBe(201);
    expect(copy.json().sceneId).toBe(keyA());
  });

  it("refuses a key for a scene this character is not in, in words the editor explains", async () => {
    /* A scene Alice can see, with WADE in it and VIKTORIA not. A key from
       Beta's script would be refused whatever the route checked, because RLS
       hides it, so it cannot show that the character is checked. */
    const created = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Wrong scene', sceneId: wadeOnlyKey(),
    });
    expect(created.statusCode, created.body).toBe(400);
    expect(created.json().error).toBe('sceneId does not name a scene this character appears in');

    /* Re-pointing an existing costume at it is refused the same way, and the
       link it had is left as it was. */
    const own = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Coat to re-point', sceneId: ids.sceneA,
    });
    expect(own.statusCode, own.body).toBe(201);
    const ownId = (own.json() as { id: string }).id;
    const repointed = await asAlice('PATCH', `/v1/costumes/${ownId}?projectId=${ids.projectA}`, {
      sceneId: wadeOnlyKey(),
    });
    expect(repointed.statusCode, repointed.body).toBe(400);
    expect(repointed.json().error).toBe('sceneId does not name a scene this character appears in');
    const after = await asAlice('GET', `/v1/costumes/${ownId}?projectId=${ids.projectA}`);
    expect(after.statusCode, after.body).toBe(200);
    expect(after.json().sceneId, 'the refused link was written anyway').toBe(keyA());

    /* WADE is in that scene, so the same key is accepted for him: the refusal
       above is about the character, not about whether the scene is visible. */
    const wade = await asAlice('POST', `/v1/characters/${ids.wadeA}/costumes?projectId=${ids.projectA}`, {
      name: 'Right scene', sceneId: wadeOnlyKey(),
    });
    expect(wade.statusCode, wade.body).toBe(201);
    expect(wade.json().sceneId).toBe(wadeOnlyKey());

    /* And a key from another org's script is refused in the same words. */
    const otherOrg = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Wrong scene', sceneId: `p:${sceneFingerprint(ORG_B)}`,
    });
    expect(otherOrg.statusCode).toBe(400);
    expect(otherOrg.json().error).toBe('sceneId does not name a scene this character appears in');
  });

  it('keeps an unresolvable link through a save that did not change it, and refuses to copy it by name', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let id = '';
    try {
      const [row] = await owner<{ id: string }[]>`
        insert into costumes (org_id, project_id, character_id, scene_key, name, config)
        values (${ORG_A}, ${ids.projectA}::uuid, ${ids.viktoriaA}::uuid, ${LOST}, 'Orphaned look', '{}'::jsonb)
        returning id`;
      id = row?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }
    expect(id, 'no orphaned costume to save').not.toBe('');

    /* Sending back what was read is not a change, so it is not re-validated. */
    const saved = await asAlice('PATCH', `/v1/costumes/${id}?projectId=${ids.projectA}`, {
      name: 'Orphaned look, renamed', sceneId: LOST,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().sceneId).toBe(LOST);

    /* A new costume cannot be linked to a scene nobody can name any more. */
    const copy = await asAlice('POST', `/v1/characters/${ids.viktoriaA}/costumes?projectId=${ids.projectA}`, {
      name: 'Orphaned look (copy)', sceneId: LOST,
    });
    expect(copy.statusCode).toBe(400);
    expect(copy.json().error).toBe('sceneId does not name a scene this character appears in');
  });
});
