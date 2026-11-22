/**
 * UPDATE 5 · PROMPT 13e — the figures Update 4 left out of the proposal.
 *
 * Pinned here, on a script the parser really read (`pdf-standard.pdf`):
 *   - looks and garments per character are counted from the characters' own
 *     looks and the garments each look's list names;
 *   - per scene, the looks made for that scene, by its derived key;
 *   - cost per character is the budget plan's lines summed PER CURRENCY: two
 *     currencies on one character are two amounts, never one total;
 *   - a line whose costume the script no longer derives is no character's cost;
 *   - a change whose cue no roster character carries is reported as
 *     unmatched, with its amount, not dropped and not guessed onto somebody;
 *   - "to review" is every look not yet approved, by its newest round;
 *   - another organisation's production is 404.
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
import { garmentCount } from '../src/routes/proposal-reads.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');
const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a8a8a8a8-a8a8-4a8a-8a8a-a8a8a8a8a8a8';
const OTHER = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let scriptId = '';
const auth = (who = userId, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: who })}`, 'x-org-id': org });
const planUrl = (suffix = '') => `/v1/scripts/${scriptId}/budget-plan${suffix}?projectId=${projectId}`;

interface Figures {
  scriptId: string | null;
  linesCounted: number;
  characters: {
    characterId: string; looks: number; garments: number; cost: { currency: string; minor: number }[];
    firstLook: { costumeId: string; name: string; pictureFileId: string | null; sketch: { colors: Record<string, string | null>; items: string[] } } | null;
  }[];
  unmatchedCost: { character: string; cost: { currency: string; minor: number }[] }[];
  scenes: { key: string; looks: { costumeId: string; name: string; characterId: string }[]; garments: number }[];
  looks: number;
  garments: number;
  toReview: { costumeId: string; name: string; characterId: string; characterName: string | null; status: string }[];
}

const figures = async (): Promise<Figures> => {
  const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/proposal-figures`, headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Figures;
};

/** The fixture: two characters' costume changes, a look each way, and lines in two currencies. */
const fx = { lead: '', second: '', leadCue: '', secondCue: '', leadKey: '', secondKey: '', sceneKey: '', approved: '', waiting: '', changes: '' };

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Figures Co'], [OTHER, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('figures@test') returning id`;
  userId = u?.id ?? '';
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-figures@test') returning id`;
  otherUserId = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${otherUserId}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Figures') returning id`;
  projectId = p?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  // A real parse: the plan's costume changes are derived from it, never written here.
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({ method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256: digest } });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'figures-1' }, payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  const plan = await app.inject({ method: 'GET', url: planUrl(), headers: auth() });
  expect(plan.statusCode, plan.body).toBe(200);
  const costumes = (plan.json() as { costumes: { changeKey: string; character: string }[] }).costumes;
  const cues = [...new Set(costumes.map((c) => c.character))];
  expect(cues.length, 'the fixture needs two characters with costumes').toBeGreaterThanOrEqual(2);
  fx.leadCue = cues[0] ?? '';
  fx.secondCue = cues[1] ?? '';
  fx.leadKey = costumes.find((c) => c.character === fx.leadCue)?.changeKey ?? '';
  fx.secondKey = costumes.find((c) => c.character === fx.secondCue)?.changeKey ?? '';
  const roster = await owner<{ id: string; normalized: string }[]>`select id, normalized from characters where project_id = ${projectId}::uuid`;
  fx.lead = roster.find((c) => c.normalized.toUpperCase() === fx.leadCue.toUpperCase())?.id ?? '';
  fx.second = roster.find((c) => c.normalized.toUpperCase() === fx.secondCue.toUpperCase())?.id ?? '';
  expect(fx.lead, `no roster character carries ${fx.leadCue}`).not.toBe('');
  expect(fx.second, `no roster character carries ${fx.secondCue}`).not.toBe('');

  // Lines: INR through the API, then a USD line and an orphan written as data, to hold the arithmetic to account.
  const setUp = await app.inject({ method: 'PUT', url: planUrl(), headers: auth(), payload: { currency: 'INR' } });
  expect(setUp.statusCode, setUp.body).toBe(200);
  for (const [changeKey, quantity, unitRateMinor] of [[fx.leadKey, 2, 50000], [fx.secondKey, 1, 30000]] as const) {
    const line = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/budget-lines?projectId=${projectId}`, headers: auth(),
      payload: { changeKey, category: 'material', description: 'Cotton', quantity, unit: 'm', unitRateMinor },
    });
    expect(line.statusCode, line.body).toBe(201);
  }
  await owner`insert into budget_lines (org_id, script_id, change_key, category, description, quantity, unit, unit_rate_minor, currency, created_by)
    values (${ORG}, ${scriptId}::uuid, ${fx.leadKey}, 'tailoring', 'Stitching, billed abroad', 1, 'pc', 2500, 'USD', ${userId}::uuid)`;
  await owner`insert into budget_lines (org_id, script_id, change_key, category, description, quantity, unit, unit_rate_minor, currency, created_by)
    values (${ORG}, ${scriptId}::uuid, ${`c:${fx.leadCue}:p:gone`}, 'material', 'A costume re-cut away', 1, 'm', 99900, 'INR', ${userId}::uuid)`;

  // Looks: the lead has one approved, one with notes, one never reviewed.
  const [scene] = await owner<{ fingerprint: string }[]>`select fingerprint from scenes where script_id = ${scriptId}::uuid order by scene_index limit 1`;
  fx.sceneKey = `p:${scene?.fingerprint ?? ''}`;
  const look = async (name: string, sceneKey: string | null, config: Record<string, unknown>): Promise<string> => {
    const [row] = await owner<{ id: string }[]>`
      insert into costumes (org_id, project_id, character_id, scene_key, name, config)
      values (${ORG}, ${projectId}::uuid, ${fx.lead}::uuid, ${sceneKey}, ${name}, ${JSON.stringify(config)}::text::jsonb) returning id`; // ::text first, or the driver stores a JSON string
    return row?.id ?? '';
  };
  fx.approved = await look('Ivory greatcoat', fx.sceneKey, { components: { top: 'Shirt', bottom: 'Trousers', outerwear: 'Greatcoat', footwear: null }, accessories: ['Scarf', ' '] });
  fx.changes = await look('Night watch layers', null, { components: { top: 'Vest' }, accessories: [] });
  fx.waiting = await look('Undress uniform', null, {});
  for (const [costume, kind] of [[fx.approved, 'approved'], [fx.changes, 'notes']] as const) {
    const [review] = await owner<{ id: string }[]>`insert into look_reviews (org_id, costume_id, created_by) values (${ORG}, ${costume}::uuid, ${userId}::uuid) returning id`;
    await owner`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role) values (${ORG}, ${review?.id ?? ''}::uuid, 'notes', ${userId}::uuid, 'director')`;
    await owner`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, created_at)
      values (${ORG}, ${review?.id ?? ''}::uuid, ${kind}, ${userId}::uuid, 'director', now() + interval '1 minute')`;
  }
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('garmentCount', () => {
  it('counts each filled slot and each accessory, and nothing blank', () => {
    expect(garmentCount({ components: { top: 'Shirt', bottom: ' ', outerwear: null }, accessories: ['Belt', '', 7] })).toBe(2);
    expect(garmentCount({})).toBe(0);
    expect(garmentCount(null)).toBe(0);
  });
});

describe('GET /v1/projects/:id/proposal-figures', () => {
  it('counts each character’s looks and the garments their lists name', async () => {
    const f = await figures();
    expect(f.scriptId).toBe(scriptId);
    const lead = f.characters.find((c) => c.characterId === fx.lead);
    expect(lead?.looks).toBe(3);
    // 3 slots + 1 accessory on the greatcoat, 1 slot on the layers, none on the uniform.
    expect(lead?.garments).toBe(5);
    expect(f.looks).toBe(3);
    expect(f.garments).toBe(5);
  });

  it('carries each character’s first look with what its sketch is drawn from (13h)', async () => {
    const f = await figures();
    const lead = f.characters.find((c) => c.characterId === fx.lead);
    expect(lead?.firstLook).toEqual({
      costumeId: fx.approved, name: 'Ivory greatcoat', pictureFileId: null,
      sketch: { colors: { primary: null, secondary: null, accent: null }, items: ['Shirt', 'Trousers', 'Greatcoat', 'Scarf'] },
    });
    // A character with no look has none: not a borrowed one.
    expect(f.characters.find((c) => c.characterId === fx.second)?.firstLook).toBeNull();
  });

  it('lists the looks made for a scene, by its derived key, with their garments', async () => {
    const f = await figures();
    expect(f.scenes).toEqual([{ key: fx.sceneKey, looks: [{ costumeId: fx.approved, name: 'Ivory greatcoat', characterId: fx.lead }], garments: 4 }]);
  });

  it('sums cost per character PER CURRENCY — two currencies are two amounts, never one total', async () => {
    const f = await figures();
    const lead = f.characters.find((c) => c.characterId === fx.lead);
    // 2 × 50,000 INR minor, and 1 × 2,500 USD minor; the orphan line is no one's.
    expect(lead?.cost).toEqual([{ currency: 'INR', minor: 100000 }, { currency: 'USD', minor: 2500 }]);
    expect(f.characters.find((c) => c.characterId === fx.second)?.cost).toEqual([{ currency: 'INR', minor: 30000 }]);
    expect(f.linesCounted).toBe(3);
    expect(f.unmatchedCost).toEqual([]);
  });

  it('reports a change whose cue no roster character carries as unmatched, with its amount', async () => {
    await owner`update characters set normalized = 'SOMEBODY ELSE' where id = ${fx.second}::uuid`;
    try {
      const f = await figures();
      expect(f.characters.find((c) => c.characterId === fx.second)?.cost).toEqual([]);
      expect(f.unmatchedCost).toEqual([{ character: fx.secondCue, cost: [{ currency: 'INR', minor: 30000 }] }]);
    } finally {
      await owner`update characters set normalized = ${fx.secondCue} where id = ${fx.second}::uuid`;
    }
  });

  it('puts every look not yet approved under "to review", by its newest round', async () => {
    const f = await figures();
    expect(f.toReview.map((r) => [r.costumeId, r.status]).sort()).toEqual([[fx.changes, 'changes'], [fx.waiting, 'waiting']].sort());
    expect(f.toReview.every((r) => r.characterId === fx.lead)).toBe(true);
  });

  it('another organisation’s production is not found', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/proposal-figures`, headers: auth(otherUserId, OTHER) });
    expect(r.statusCode).toBe(404);
  });
});
