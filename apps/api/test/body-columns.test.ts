/**
 * THE BODY NUMBERS (Update 5, Prompt 14b · migration 0131) — over HTTP, against
 * a real Postgres.
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * Four claims:
 *
 *   1. `character_measurements` and `performer_measurements` share EXACTLY the
 *      same body columns, read from the database itself, and the API's shared
 *      list is that set. A column added to one table and not the other fails
 *      here, which is the whole reason the copy routes can say "column for
 *      column".
 *   2. Both measurement routes read and write 0131's fifteen columns, and the
 *      two copy routes move every one of them, in both directions.
 *   3. A typed value outside its range is REFUSED with a sentence naming the
 *      bound — never clamped, never stored.
 *   4. Another organisation's character or actor is a 404, never a 403.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { BODY_NUMERIC_FIELDS, SHARED_COLUMNS, bodyRange } from '../src/body/measurement-columns.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b0d1b0d1-b0d1-4b0d-8b0d-b0d1b0d1b0d1';
const OTHER_ORG = 'b0d2b0d2-b0d2-4b0d-8b0d-b0d2b0d2b0d2';

let app: FastifyInstance;
const ids = { user: '', otherUser: '', project: '', otherProject: '', character: '', second: '', otherCharacter: '' };

const call = (
  method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown, who: 'mine' | 'other' = 'mine',
) => app.inject({
  method, url,
  headers: {
    authorization: `Bearer ${app.jwt.sign({ sub: who === 'mine' ? ids.user : ids.otherUser })}`,
    'x-org-id': who === 'mine' ? ORG : OTHER_ORG,
  },
  ...(payload === undefined ? {} : { payload: payload as object }),
});

/** Every one of 0131's fields at a value inside its range, plus the eleven older numbers. */
const FULL_PROFILE = {
  heightCm: 183, weightKg: 82, chestCm: 102, waistCm: 86, hipsCm: 98, shoulderWidthCm: 47,
  sleeveLengthCm: 64, inseamCm: 82, neckCm: 40, armLengthCm: 62, thighCm: 58,
  headCm: 57.5, upperBustCm: 98, underBustCm: 88, bicepCm: 33, wristCm: 17.5,
  kneeCm: 39, calfCm: 38, ankleCm: 24, backLengthCm: 46, outseamCm: 108,
  bodyType: 'athletic', shoeSize: '44 EU', preferredUnit: 'cm',
  build: 'man', shirtSize: '40', trouserSize: '32/32', measuredOn: '2026-11-12', measuredBy: 'Wardrobe — fitting 2',
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    for (const [org, name] of [[ORG, 'Body Co'], [OTHER_ORG, 'Elsewhere Body Co']] as const) {
      await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
    }
    const [u] = await owner<{ id: string }[]>`insert into users (email) values ('body@test') returning id`;
    const [o] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-body@test') returning id`;
    ids.user = u?.id ?? '';
    ids.otherUser = o?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ids.user}::uuid, 'designer')`;
    await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${ids.otherUser}::uuid, 'designer')`;
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Body') returning id`;
    const [op] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER_ORG}, 'Elsewhere') returning id`;
    ids.project = p?.id ?? '';
    ids.otherProject = op?.id ?? '';
    const character = async (org: string, project: string, name: string): Promise<string> => {
      const [c] = await owner<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${org}, ${project}, ${name.toUpperCase()}, ${name}) returning id`;
      return c?.id ?? '';
    };
    ids.character = await character(ORG, ids.project, 'Vesna');
    ids.second = await character(ORG, ids.project, 'Dragutin Milosavljevic');
    ids.otherCharacter = await character(OTHER_ORG, ids.otherProject, 'Harbour');
  } finally {
    await owner.end({ timeout: 5 });
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
});

describe('the two measurement tables share their body columns, exactly', () => {
  it('the database holds the same body columns on both tables, and the API copies that set', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const columns = async (table: string): Promise<string[]> => (await owner<{ column_name: string }[]>`
        select column_name from information_schema.columns
        where table_schema = 'public' and table_name = ${table} order by column_name`).map((r) => r.column_name);
      const character = await columns('character_measurements');
      const performer = await columns('performer_measurements');
      /* What each table has for itself, by design: its key and owner, the
         copy's own provenance, notes (about a costume on one, a person on the
         other), and who wrote it when. Everything else is the body. */
      const ownCharacter = new Set(['id', 'org_id', 'project_id', 'character_id', 'copied_from_performer_id', 'copied_at', 'notes', 'created_at', 'updated_at', 'updated_by']);
      const ownPerformer = new Set(['performer_id', 'org_id', 'notes', 'updated_at', 'updated_by']);
      const bodyOfCharacter = character.filter((c) => !ownCharacter.has(c));
      const bodyOfPerformer = performer.filter((c) => !ownPerformer.has(c));
      expect(bodyOfCharacter.length, 'no body columns were read at all').toBeGreaterThan(20);
      expect(bodyOfCharacter).toEqual(bodyOfPerformer);
      expect([...SHARED_COLUMNS].sort()).toEqual(bodyOfCharacter);
      // 0131's fifteen, by name, on both.
      for (const c of ['build', 'head_cm', 'upper_bust_cm', 'under_bust_cm', 'bicep_cm', 'wrist_cm', 'knee_cm', 'calf_cm',
        'ankle_cm', 'back_length_cm', 'outseam_cm', 'shirt_size', 'trouser_size', 'measured_on', 'measured_by']) {
        expect(bodyOfCharacter, `character_measurements lacks ${c}`).toContain(c);
      }
      expect(character, 'character_measurements.updated_by is missing').toContain('updated_by');
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});

describe('a character\'s measurements, with 0131\'s columns', () => {
  it('writes and reads every new column, and records who wrote them', async () => {
    const put = await call('PUT', `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`, FULL_PROFILE);
    expect(put.statusCode, put.body).toBe(200);
    const read = await call('GET', `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`);
    expect(read.statusCode, read.body).toBe(200);
    const m = read.json().measurements as Record<string, unknown>;
    for (const [field, value] of Object.entries(FULL_PROFILE)) expect(m[field], field).toEqual(value);
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [row] = await owner<{ updated_by: string | null }[]>`
        select updated_by from character_measurements where character_id = ${ids.character}`;
      expect(row?.updated_by).toBe(ids.user);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('an empty fact is stored as nothing, never as an empty string', async () => {
    const put = await call('PUT', `/v1/characters/${ids.second}/measurements?projectId=${ids.project}`, {
      chestCm: 96, build: '', shirtSize: '   ', measuredBy: '', measuredOn: '',
    });
    expect(put.statusCode, put.body).toBe(200);
    const m = put.json().measurements as Record<string, unknown>;
    expect(m['build']).toBeNull();
    expect(m['shirtSize']).toBeNull();
    expect(m['measuredBy']).toBeNull();
    expect(m['measuredOn']).toBeNull();
  });

  it('refuses each out-of-range value with its sentence, and stores none of the profile', async () => {
    const before = await call('GET', `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`);
    const r = await call('PUT', `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`, {
      ...FULL_PROFILE,
      kneeCm: 0.5,          // under 1 cm
      outseamCm: 190,       // more than this person's 183 cm
      upperBustCm: 49,      // under the engine's 50 cm
      build: 'adult',
      shirtSize: 'x'.repeat(41),
      measuredOn: '2999-01-01',
    });
    expect(r.statusCode).toBe(400);
    const detail = r.json().detail as string[];
    expect(detail).toEqual(expect.arrayContaining([
      'kneeCm must be at least 1 cm — check the unit',
      'outseamCm cannot be more than 183 cm (the height) — check the unit',
      'upperBustCm must be at least 50 cm — check the unit',
      'build must be man, woman or child',
      'shirtSize must be 40 characters or fewer',
      'measuredOn is when the numbers were taken, so it cannot be in the future',
    ]));
    expect(detail).toHaveLength(6);
    const after = await call('GET', `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`);
    expect(after.json()).toEqual(before.json());
  });

  it('with no height in the profile, a length is bounded by the tallest height accepted, not by nothing', () => {
    for (const field of BODY_NUMERIC_FIELDS) {
      const range = bodyRange(field, null);
      expect(range.min, field).toBeGreaterThanOrEqual(1);
      expect(range.max, field).toBeLessThanOrEqual(260);
    }
    expect(bodyRange('kneeCm', 150).max).toBe(150);
    expect(bodyRange('underBustCm', 150)).toMatchObject({ min: 45, max: 180 });
  });

  it('another organisation\'s character is a 404 to read and to write', async () => {
    const read = await call('GET', `/v1/characters/${ids.otherCharacter}/measurements?projectId=${ids.otherProject}`);
    expect(read.statusCode).toBe(404);
    const write = await call('PUT', `/v1/characters/${ids.otherCharacter}/measurements?projectId=${ids.otherProject}`, FULL_PROFILE);
    expect(write.statusCode).toBe(404);
  });
});

describe('the copies move every column, both ways', () => {
  let performerId = '';

  beforeAll(async () => {
    const created = await call('POST', '/v1/performers', { name: 'Vesna, the actor' });
    expect(created.statusCode, created.body).toBe(201);
    performerId = (created.json().performer as { id: string }).id;
  });

  it('an actor\'s saved sizes carry 0131\'s columns', async () => {
    const put = await call('PUT', `/v1/performers/${performerId}/measurements`, { ...FULL_PROFILE, build: 'woman', headCm: 55 });
    expect(put.statusCode, put.body).toBe(200);
    const sizes = (put.json().performer as { savedSizes: Record<string, unknown> }).savedSizes;
    expect(sizes['build']).toBe('woman');
    expect(sizes['headCm']).toBe(55);
    expect(sizes['measuredOn']).toBe('2026-11-12');
  });

  it('copying an actor onto a character moves every shared column, read back column by column', async () => {
    const cast = await call('PUT', `/v1/characters/${ids.second}/performer?projectId=${ids.project}`, { performerId });
    expect(cast.statusCode, cast.body).toBe(200);
    const copy = await call('POST', `/v1/characters/${ids.second}/measurements/copy-from-performer?projectId=${ids.project}`);
    expect(copy.statusCode, copy.body).toBe(200);
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const list = SHARED_COLUMNS.map((c) => (c === 'measured_on' ? 'measured_on::text as measured_on' : c)).join(', ');
      const [fromActor] = await owner.unsafe<Record<string, unknown>[]>(
        `select ${list} from performer_measurements where performer_id = $1`, [performerId]);
      const [onCharacter] = await owner.unsafe<Record<string, unknown>[]>(
        `select ${list}, updated_by from character_measurements where character_id = $1`, [ids.second]);
      expect(fromActor, 'the actor has no saved sizes').toBeDefined();
      expect(onCharacter, 'nothing was copied').toBeDefined();
      for (const column of SHARED_COLUMNS) {
        expect(onCharacter?.[column], `${column} did not travel`).toEqual(fromActor?.[column]);
      }
      expect(onCharacter?.['build']).toBe('woman');
      expect(onCharacter?.['updated_by']).toBe(ids.user);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('saving a character\'s measurements as the actor\'s moves every shared column back', async () => {
    const changed = await call('PUT', `/v1/characters/${ids.second}/measurements?projectId=${ids.project}`, {
      ...FULL_PROFILE, build: 'man', kneeCm: 41, measuredBy: 'Fitting 3',
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const save = await call('POST', `/v1/performers/${performerId}/measurements/from-character?projectId=${ids.project}`, { characterId: ids.second });
    expect(save.statusCode, save.body).toBe(200);
    const sizes = (save.json().performer as { savedSizes: Record<string, unknown> }).savedSizes;
    expect(sizes['build']).toBe('man');
    expect(sizes['kneeCm']).toBe(41);
    expect(sizes['measuredBy']).toBe('Fitting 3');
    for (const [field, value] of Object.entries({ ...FULL_PROFILE, build: 'man', kneeCm: 41, measuredBy: 'Fitting 3' })) {
      expect(sizes[field], field).toEqual(value);
    }
  });

  it('another organisation cannot write this actor\'s sizes', async () => {
    const r = await call('PUT', `/v1/performers/${performerId}/measurements`, FULL_PROFILE, 'other');
    expect(r.statusCode).toBe(404);
  });
});

describe('a save from a screen written before 0131 does not erase what it never showed', () => {
  /* The eleven numbers 0047 shipped and the three texts, exactly what the
     designer's measurement sheet and the families editor send. */
  const OLD_SCREEN = {
    heightCm: 180, weightKg: 80, chestCm: 100, waistCm: 84, hipsCm: 96, shoulderWidthCm: 46,
    sleeveLengthCm: 63, inseamCm: 81, neckCm: 39, armLengthCm: 61, thighCm: 57,
    bodyType: 'athletic', shoeSize: '44 EU', notes: null, preferredUnit: 'cm',
  };
  const KEPT = ['build', 'headCm', 'kneeCm', 'shirtSize', 'trouserSize', 'measuredOn', 'measuredBy'] as const;

  it('a character keeps its build, sizes, provenance and 0131 numbers; the eleven are replaced', async () => {
    const url = `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`;
    const before = await call('PUT', url, FULL_PROFILE);
    expect(before.statusCode, before.body).toBe(200);
    const saved = await call('PUT', url, OLD_SCREEN);
    expect(saved.statusCode, saved.body).toBe(200);
    const m = saved.json().measurements as Record<string, unknown>;
    for (const field of KEPT) expect(m[field], `${field} was erased by a screen that never showed it`).toEqual(FULL_PROFILE[field]);
    expect(m['chestCm']).toBe(100);
    expect(m['heightCm']).toBe(180);
  });

  it('an actor keeps them too, on the update path', async () => {
    const created = await call('POST', '/v1/performers', { name: 'Dragutin Milosavljevic, the actor' });
    const id = (created.json().performer as { id: string }).id;
    const first = await call('PUT', `/v1/performers/${id}/measurements`, FULL_PROFILE);
    expect(first.statusCode, first.body).toBe(200);
    const saved = await call('PUT', `/v1/performers/${id}/measurements`, OLD_SCREEN);
    expect(saved.statusCode, saved.body).toBe(200);
    const sizes = (saved.json().performer as { savedSizes: Record<string, unknown> }).savedSizes;
    for (const field of KEPT) expect(sizes[field], `${field} was erased by a screen that never showed it`).toEqual(FULL_PROFILE[field]);
    expect(sizes['chestCm']).toBe(100);
  });

  it('naming a 0131 field empty still clears it — silence keeps, an empty field clears', async () => {
    const url = `/v1/characters/${ids.character}/measurements?projectId=${ids.project}`;
    const cleared = await call('PUT', url, { ...OLD_SCREEN, build: '', kneeCm: '', measuredBy: null });
    expect(cleared.statusCode, cleared.body).toBe(200);
    const m = cleared.json().measurements as Record<string, unknown>;
    expect(m['build']).toBeNull();
    expect(m['kneeCm']).toBeNull();
    expect(m['measuredBy']).toBeNull();
    expect(m['shirtSize'], 'a field nobody named was cleared with the ones that were').toBe('40');
  });
});
