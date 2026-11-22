/**
 * PROMPTS 15 AND 16, CONNECTED — an archived production is out of Prompt 15's
 * lists, and a disabled person waits for nobody.
 *
 * Pinned, against the same records before and after archiving:
 *   - search (⌘K's server half) offers neither the archived production nor a
 *     record inside it;
 *   - Needs you leaves out an archived production's unmeasured characters;
 *   - a workshop's rail no longer lists the archived production, and an
 *     actor's rail no longer lists the character in it;
 *   - nothing in an archived production has a next step;
 *   - Needs you leaves out an application from a disabled person.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'fcfcfcfc-fcfc-4fcf-8fcf-fcfcfcfcfcfc';
const OTHER = 'fdfdfdfd-fdfd-4fdf-8fdf-fdfdfdfdfdfd';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { owner: '', applicant: '', kept: '', shelved: '', keptCharacter: '', shelvedCharacter: '', vendor: '', performer: '' };

const as = (who: 'owner' | 'applicant', method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[who] })}`, 'x-org-id': who === 'owner' ? STUDIO : OTHER },
  ...(payload === undefined ? {} : { payload }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

async function lists() {
  const search = (await as('owner', 'GET', '/v1/search?q=Mirror')).json() as { groups: { kind: string; items: { id: string }[] }[] };
  const found = search.groups.flatMap((g) => g.items.map((i) => `${g.kind}:${i.id}`));
  const needs = (await as('owner', 'GET', '/v1/needs-me')).json() as { sources: { key: string; items: { id: string | null }[] }[]; failed: string[] };
  expect(needs.failed).toEqual([]);
  const unmeasured = (needs.sources.find((s) => s.key === 'unmeasured')?.items ?? []).map((i) => i.id);
  const vendor = (await as('owner', 'GET', `/v1/connections/vendor/${ids.vendor}`)).json() as { sections: { key: string; items: { id: string }[] }[] };
  const performer = (await as('owner', 'GET', `/v1/connections/performer/${ids.performer}`)).json() as { sections: { key: string; items: { id: string }[] }[] };
  const step = async (kind: string, id: string) => ((await as('owner', 'GET', `/v1/next-step/${kind}/${id}`)).json() as { step: unknown }).step;
  return {
    found,
    unmeasured,
    vendorProductions: (vendor.sections.find((s) => s.key === 'productions')?.items ?? []).map((i) => i.id),
    performerCharacters: (performer.sections.find((s) => s.key === 'characters')?.items ?? []).map((i) => i.id),
    productionStep: await step('production', ids.shelved),
    characterStep: await step('character', ids.shelvedCharacter),
  };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'Lists Studio'), (${OTHER}, ${OTHER}, 'Applicant Studio')`;
  ids.owner = await one(owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at) values ('owner@lists.test', 'Lists Owner', now()) returning id`);
  ids.applicant = await one(owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at) values ('applicant@lists.test', 'An Applicant', now()) returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${STUDIO}, ${ids.owner}::uuid, 'owner'), (${OTHER}, ${ids.applicant}::uuid, 'owner')`;
  ids.kept = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'Mirror Lake') returning id`);
  ids.shelved = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'Mirror Hall') returning id`);
  ids.keptCharacter = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${STUDIO}, ${ids.kept}, 'VESNA MIRROR', 'Vesna Mirror') returning id`);
  ids.shelvedCharacter = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${STUDIO}, ${ids.shelved}, 'DRAGUTIN MIRROR', 'Dragutin Mirror') returning id`);
  ids.vendor = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, kind, created_by) values (${STUDIO}, 'Mirror Tailors', 'tailor', ${ids.owner}) returning id`);
  for (const project of [ids.kept, ids.shelved]) {
    await owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${STUDIO}, ${project}, ${ids.vendor}, 'manual', 'Two coats', 'new', ${ids.owner})`;
  }
  ids.performer = await one(owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${STUDIO}, 'An Actor', ${ids.owner}) returning id`);
  for (const character of [ids.keptCharacter, ids.shelvedCharacter]) {
    await owner`insert into character_performers (org_id, character_id, performer_id, linked_by) values (${STUDIO}, ${character}, ${ids.performer}, ${ids.owner})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('an archived production leaves Prompt 15’s lists', () => {
  it('is in every list while it is active', async () => {
    const before = await lists();
    expect(before.found).toEqual(expect.arrayContaining([`production:${ids.kept}`, `production:${ids.shelved}`, `character:${ids.shelvedCharacter}`]));
    expect(before.unmeasured).toEqual(expect.arrayContaining([ids.keptCharacter, ids.shelvedCharacter]));
    expect(before.vendorProductions.sort()).toEqual([ids.kept, ids.shelved].sort());
    expect(before.performerCharacters.sort()).toEqual([ids.keptCharacter, ids.shelvedCharacter].sort());
    expect(before.productionStep).toMatchObject({ key: 'upload-script' });
    expect(before.characterStep).toMatchObject({ key: 'measure' });
  });

  it('archived, it and what is inside it are in none, and nothing in it has a next step', async () => {
    const r = await as('owner', 'POST', `/v1/projects/${ids.shelved}/archive`);
    expect(r.statusCode, r.body).toBe(200);
    const after = await lists();
    expect(after.found).toContain(`production:${ids.kept}`);
    expect(after.found).not.toContain(`production:${ids.shelved}`);
    expect(after.found).not.toContain(`character:${ids.shelvedCharacter}`);
    expect(after.unmeasured).toContain(ids.keptCharacter);
    expect(after.unmeasured).not.toContain(ids.shelvedCharacter);
    expect(after.vendorProductions).toEqual([ids.kept]);
    expect(after.performerCharacters).toEqual([ids.keptCharacter]);
    expect(after.productionStep).toBeNull();
    expect(after.characterStep).toBeNull();
  });

  it('restored, it is back in every one', async () => {
    expect((await as('owner', 'POST', `/v1/projects/${ids.shelved}/restore`)).statusCode).toBe(200);
    const back = await lists();
    expect(back.found).toContain(`production:${ids.shelved}`);
    expect(back.vendorProductions.sort()).toEqual([ids.kept, ids.shelved].sort());
    expect(back.productionStep).toMatchObject({ key: 'upload-script' });
  });
});

describe('a disabled person waits for nobody', () => {
  it('their application to a lead leaves Needs you; enabled again, it is back', async () => {
    const lead = await as('owner', 'POST', '/v1/leads', {
      title: 'Embroiderer for a short', category: 'Tailors', budget: '₹10,000', neededBy: '2026-12-20', place: 'Pune', brief: 'Two coats.',
      needs: 'Embroidery', deliverables: 'Two coats', contact: { name: 'Owner', role: 'Designer', email: 'owner@lists.test', phone: '+91 22 4000 1234' },
    });
    expect(lead.statusCode, lead.body).toBe(201);
    const publicId = (lead.json() as { publicId: string }).publicId;
    const applied = await as('applicant', 'POST', `/v1/leads/board/${publicId}/apply`, { message: 'I have done this before.' });
    expect(applied.statusCode, applied.body).toBe(201);
    const applications = async () => (((await as('owner', 'GET', '/v1/needs-me')).json() as { sources: { key: string; count: number }[] })
      .sources.find((s) => s.key === 'applications')?.count ?? -1);
    expect(await applications()).toBe(1);
    await owner`update users set disabled_at = now(), disabled_reason = 'Spam applications' where id = ${ids.applicant}::uuid`;
    expect(await applications()).toBe(0);
    await owner`update users set disabled_at = null, disabled_reason = null where id = ${ids.applicant}::uuid`;
    expect(await applications()).toBe(1);
  });
});
