/**
 * THE MEASUREMENT LIBRARY AS THE TEACHER DREW IT (27 November 2026, 0142).
 *
 * Pinned here:
 *   - the library is the production's characters, then the studio's actors
 *     and clients, each with measurements (null when never measured), its
 *     size profile and its set count;
 *   - the eight more measurements are kept by the existing measurement
 *     routes, and a save that does not name them leaves them alone;
 *   - a size profile round-trips, and each refusal names what is wrong;
 *   - a project set copies the person's own measurements or starts blank,
 *     refuses a key the library does not have, and never touches the
 *     person's own;
 *   - the studio's size chart and training video, and their refusals;
 *   - an actor added from the library; a client's actor record made once;
 *   - a viewer reads and does not write.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { project: '', lead: '', extra: '', performer: '', client: '' };

const h = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': ORG });
const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

type Person = { kind: string; id: string; name: string; performerId?: string | null; measurements: Record<string, unknown> | null; measuredAt: string | null;
  profile: { role: string | null; gender: string | null; groups: string[]; phone: string | null; city: string | null; groupNotes: Record<string, string> }; setCount: number };
const library = async (): Promise<{ people: Person[]; charts: Record<string, unknown>; trainingVideoId: string | null }> =>
  (await call('designer', 'GET', `/v1/measurement-library?projectId=${ids.project}`)).json();
const find = async (kind: string, id: string): Promise<Person | undefined> => (await library()).people.find((p) => p.kind === kind && p.id === id);

/** A whole measurement form as the screen sends it: every base number, and the library's eight more. */
const FORM = {
  heightCm: 171, weightKg: 68.5, chestCm: 90.5, waistCm: 67, hipsCm: 95, shoulderWidthCm: 41, sleeveLengthCm: 59.5, inseamCm: 75,
  neckCm: 33.5, armLengthCm: 55.5, thighCm: 53, headCm: 55, upperBustCm: 85.5, underBustCm: 78, bicepCm: 25, wristCm: 16.5,
  kneeCm: 37.5, calfCm: 34, ankleCm: 23, backLengthCm: 40.5, outseamCm: 98.5,
  bodyLengthCm: 168, napeToWaistCm: 42, frontWaistLengthCm: 42.5, armholeCm: 45.5, elbowCm: 29, lowerThighCm: 42.5, crotchDepthCm: 25, trouserLengthCm: 101.5,
  shoulderToAnkleCm: 137, highWaistCm: 66, lowWaistCm: 74.5, neckDepthCm: 7, halfCrotchCm: 33,
  notes: 'Prefers a high armhole.',
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Sizing Studio')`;
  for (const [who, role] of [['designer', 'owner'], ['viewer', 'viewer']] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@size.test`}, ${who}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  ids.project = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Feature') returning id`);
  ids.extra = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count) values (${ORG}, ${ids.project}::uuid, 'DRAGUTIN', 'Dragutin', 3, 1) returning id`);
  ids.lead = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count) values (${ORG}, ${ids.project}::uuid, 'VESNA', 'Vesna', 12, 9) returning id`);
  ids.performer = await one(owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Mara Quill', ${users['designer'] ?? ''}::uuid) returning id`);
  ids.client = await one(owner<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'Ilka Rao', ${users['designer'] ?? ''}::uuid) returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the Measurement Library', () => {
  it('lists the production’s characters by how much they speak, then actors, then clients, never measured until they are', async () => {
    expect((await call('designer', 'GET', '/v1/measurement-library')).statusCode).toBe(400);
    const { people, charts, trainingVideoId } = await library();
    expect(people.map((p) => [p.kind, p.name])).toEqual([['character', 'Vesna'], ['character', 'Dragutin'], ['performer', 'Mara Quill'], ['client', 'Ilka Rao']]);
    expect(people.every((p) => p.measurements === null && p.measuredAt === null && p.setCount === 0)).toBe(true);
    expect(people[0]?.profile).toEqual({ role: null, gender: null, groups: [], phone: null, city: null, groupNotes: {} });
    expect(people.find((p) => p.kind === 'client')?.performerId).toBeNull();
    expect(charts).toEqual({});
    expect(trainingVideoId).toBeNull();
    expect((await call('designer', 'GET', `/v1/measurement-library?projectId=${ids.project}`)).json().projectTitle).toEqual(expect.any(String));
  });

  it('keeps the eight more measurements, and a save that does not name them leaves them alone', async () => {
    const r = await call('designer', 'PUT', `/v1/characters/${ids.lead}/measurements?projectId=${ids.project}`, FORM);
    expect(r.statusCode, r.body).toBe(200);
    const m = (await find('character', ids.lead))?.measurements;
    expect(m).toMatchObject({ chestCm: 90.5, bodyLengthCm: 168, napeToWaistCm: 42, frontWaistLengthCm: 42.5, armholeCm: 45.5, elbowCm: 29, lowerThighCm: 42.5, crotchDepthCm: 25, trouserLengthCm: 101.5, notes: 'Prefers a high armhole.' });
    // An older screen, which knows nothing of the eight: they stay.
    const { bodyLengthCm, napeToWaistCm, frontWaistLengthCm, armholeCm, elbowCm, lowerThighCm, crotchDepthCm, trouserLengthCm, ...older } = FORM;
    void bodyLengthCm; void napeToWaistCm; void frontWaistLengthCm; void armholeCm; void elbowCm; void lowerThighCm; void crotchDepthCm; void trouserLengthCm;
    expect((await call('designer', 'PUT', `/v1/characters/${ids.lead}/measurements?projectId=${ids.project}`, { ...older, chestCm: 91 })).statusCode).toBe(200);
    expect((await find('character', ids.lead))?.measurements).toMatchObject({ chestCm: 91, armholeCm: 45.5, trouserLengthCm: 101.5 });
    // Each is bounded by the height, like the body measurements beside it.
    const tooLong = await call('designer', 'PUT', `/v1/characters/${ids.lead}/measurements?projectId=${ids.project}`, { ...FORM, trouserLengthCm: 400 });
    expect(tooLong.statusCode).toBe(400);
    expect(JSON.stringify(tooLong.json())).toContain('trouserLengthCm cannot be more than 171 cm');
    expect((await find('character', ids.lead))?.measuredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('a size profile round-trips, and each refusal names what is wrong', async () => {
    const r = await call('designer', 'PUT', `/v1/measurement-library/character/${ids.lead}/profile`, {
      role: 'Lead', gender: 'female', groups: ['Principal cast', 'Principal cast', 'Coat'], phone: '+91 91000 74174', city: 'Bengaluru', groupNotes: { Body: 'Stands tall', Arms: ' ' },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((await find('character', ids.lead))?.profile).toEqual({ role: 'Lead', gender: 'female', groups: ['Principal cast', 'Coat'], phone: '+91 91000 74174', city: 'Bengaluru', groupNotes: { Body: 'Stands tall' } });
    const bad = async (body: Record<string, unknown>): Promise<string> => (await call('designer', 'PUT', `/v1/measurement-library/character/${ids.lead}/profile`, body)).json().error as string;
    expect(await bad({ gender: 'Women' })).toBe('gender is female, male or not set');
    expect(await bad({ groupNotes: { Feet: 'x' } })).toBe('Feet is not a measurement group');
    expect(await bad({ groups: ['x'.repeat(41)] })).toBe('groups is a list of up to twelve names of 1 to 40 characters');
    expect(await bad({ city: 'x'.repeat(81) })).toBe('The city holds up to 80 characters');
    expect((await call('designer', 'PUT', `/v1/measurement-library/character/00000000-0000-4000-8000-000000000000/profile`, {})).statusCode).toBe(404);
    expect((await call('designer', 'PUT', `/v1/measurement-library/stranger/${ids.lead}/profile`, {})).statusCode).toBe(404);
  });

  it('a project set copies the person’s measurements or starts blank, and never touches the person’s own', async () => {
    const copy = await call('designer', 'POST', `/v1/measurement-library/character/${ids.lead}/sets`, { projectLabel: 'Project 1', movie: 'Act One', scene: 'Scene 14, ballroom', from: 'copy' });
    expect(copy.statusCode, copy.body).toBe(201);
    expect(copy.json().measurements).toMatchObject({ chestCm: 91, armholeCm: 45.5 });
    const blank = await call('designer', 'POST', `/v1/measurement-library/character/${ids.lead}/sets`, { projectLabel: 'Project 2', from: 'blank' });
    expect(blank.json().measurements).toEqual({});
    expect((await call('designer', 'POST', `/v1/measurement-library/character/${ids.lead}/sets`, { projectLabel: ' ' })).json()).toEqual({ error: 'Give the project a name.' });
    const setId = copy.json().id as string;
    expect((await call('designer', 'PATCH', `/v1/measurement-sets/${setId}`, { measurements: { chestCm: 94, waistCm: null }, groupNotes: { 'Upper body': 'Corset fitting' }, note: 'Padded for the ballroom.' })).statusCode).toBe(200);
    expect((await call('designer', 'PATCH', `/v1/measurement-sets/${setId}`, { measurements: { shoeSize: 7 } })).json()).toEqual({ error: 'shoeSize is not one of the library’s measurements' });
    expect((await call('designer', 'PATCH', `/v1/measurement-sets/${setId}`, { measurements: { chestCm: 0 } })).json()).toEqual({ error: 'chestCm must be more than 0 and under 999' });
    const sets = (await call('designer', 'GET', `/v1/measurement-library/character/${ids.lead}/sets`)).json().sets as { id: string; projectLabel: string; measurements: Record<string, number>; groupNotes: Record<string, string>; note: string | null; measuredOn: string | null }[];
    expect(sets.map((s) => s.projectLabel)).toEqual(['Project 1', 'Project 2']);
    expect(sets[0]).toMatchObject({ measurements: { chestCm: 94 }, groupNotes: { 'Upper body': 'Corset fitting' }, note: 'Padded for the ballroom.' });
    expect(sets[0]?.measurements['waistCm']).toBeUndefined();
    expect(sets[1]?.measuredOn).toBeNull();
    expect((await find('character', ids.lead))?.measurements).toMatchObject({ chestCm: 91, waistCm: 67 });
    expect((await find('character', ids.lead))?.setCount).toBe(2);
    expect((await call('designer', 'DELETE', `/v1/measurement-sets/${sets[1]?.id ?? ''}`)).statusCode).toBe(204);
    expect((await find('character', ids.lead))?.setCount).toBe(1);
  });

  it('keeps the studio’s own size chart and training video, and goes back to the generic chart when reset', async () => {
    const row = ['M', '38', '10', '6', '36', 88, 92, 70, 74, 96, 100, 76, 37, 58, 74, 100, 142, 52, 36, 20, 41];
    expect((await call('designer', 'PUT', '/v1/size-charts/female', { rows: [row] })).statusCode).toBe(200);
    expect((await library()).charts).toEqual({ female: [row] });
    expect((await call('designer', 'PUT', '/v1/size-charts/female', { rows: [row.slice(0, 20)] })).json()).toEqual({ error: 'each row has the size, its four names and sixteen measurements' });
    expect((await call('designer', 'PUT', '/v1/size-charts/female', { rows: [] })).json()).toEqual({ error: 'a size chart has one to twelve rows' });
    expect((await call('designer', 'PUT', '/v1/size-charts/child', { rows: [row] })).statusCode).toBe(404);
    expect((await call('designer', 'DELETE', '/v1/size-charts/female')).statusCode).toBe(204);
    expect((await library()).charts).toEqual({});
    expect((await call('designer', 'PUT', '/v1/measurement-library/video', { youtubeId: 'dQw4w9WgXcQ' })).json()).toEqual({ trainingVideoId: 'dQw4w9WgXcQ' });
    expect((await call('designer', 'PUT', '/v1/measurement-library/video', { youtubeId: 'https://youtu.be/x' })).json()).toEqual({ error: 'Paste a YouTube link.' });
    expect((await library()).trainingVideoId).toBe('dQw4w9WgXcQ');
  });

  it('adds an actor from the library, and makes a client’s actor record once', async () => {
    const added = await call('designer', 'POST', '/v1/measurement-library/people', { name: 'Sol Reyes' });
    expect(added.statusCode, added.body).toBe(201);
    expect(added.json().kind).toBe('performer');
    expect((await find('performer', added.json().id as string))?.name).toBe('Sol Reyes');
    expect((await call('designer', 'POST', '/v1/measurement-library/people', { name: ' ' })).json()).toEqual({ error: 'Please enter a name' });
    const first = await call('designer', 'POST', `/v1/measurement-library/client/${ids.client}/actor`);
    expect(first.statusCode).toBe(201);
    const performerId = first.json().performerId as string;
    const again = await call('designer', 'POST', `/v1/measurement-library/client/${ids.client}/actor`);
    expect(again.json()).toEqual({ performerId });
    expect((await find('client', ids.client))?.performerId).toBe(performerId);
    // The record holding the client's measurements is the client's card, never a second card beside it.
    expect(await find('performer', performerId)).toBeUndefined();
  });

  it('a viewer reads the library and writes nothing', async () => {
    expect((await call('viewer', 'GET', `/v1/measurement-library?projectId=${ids.project}`)).statusCode).toBe(200);
    expect((await call('viewer', 'PUT', `/v1/measurement-library/performer/${ids.performer}/profile`, { role: 'Lead' })).statusCode).toBe(403);
    expect((await call('viewer', 'POST', `/v1/measurement-library/performer/${ids.performer}/sets`, { projectLabel: 'X' })).statusCode).toBe(403);
    expect((await call('viewer', 'PUT', '/v1/size-charts/male', { rows: [] })).statusCode).toBe(403);
    expect((await call('viewer', 'PUT', '/v1/measurement-library/video', { youtubeId: null })).statusCode).toBe(403);
    expect((await call('viewer', 'POST', '/v1/measurement-library/people', { name: 'X' })).statusCode).toBe(403);
  });
});
