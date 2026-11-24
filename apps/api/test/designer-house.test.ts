/**
 * DESIGNER HOUSE'S "TO REVIEW" — preview36 completion (23 November 2026).
 *
 * preview36's team-hierarchy cards count each production's looks "In review"
 * or "Changes requested". Pinned here, against looks seeded in every state:
 *
 *   - the count is the reviewer portal's rule, the same function: a look with a
 *     picture whose newest round is not an approval — so a look with no picture
 *     is not counted even after notes, and an approved one is not counted;
 *   - each look carries the same verdict (`awaitingNotes`) on the look-review read;
 *   - the director's "Awaiting your notes" says the same number for the same production;
 *   - `approved` counts the looks whose newest round is an approval, by the
 *     portal's `statusOf` — so a look approved and then sent back is not
 *     approved, and a look with no review is not (preview36's "Looks approved");
 *   - a production with no looks is listed with zeros, never left out;
 *   - another organisation's production and looks are not in the answer (RLS);
 *   - a guest's token is refused with the guest sentence.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { GUEST_REFUSED } from '../src/auth/guests.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
const OTHER_ORG = 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { main: '', second: '', empty: '', elsewhere: '', inReview: '', changes: '', approved: '', unreviewed: '', notesNoPicture: '' };

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
let fileN = 0;
const picture = async (org: string, by: string): Promise<string> => {
  fileN += 1;
  const sha = createHash('sha256').update(`hierarchy-${fileN}`).digest('hex');
  return one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${org}, 'picture', ${`orgs/${org}/org/${sha}`}, ${sha}, 10, 'image/png', 'look.png', ${by}::uuid) returning id`);
};
/** A look in one production, with its review as given: a picture or not, and its rounds in order. */
async function look(org: string, project: string, character: string, name: string, by: string,
  review: { picture: boolean; rounds: ('notes' | 'approved')[] } | null): Promise<string> {
  const costume = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
    values (${org}, ${project}::uuid, ${character}::uuid, ${name}) returning id`);
  if (review === null) return costume;
  const pictureId = review.picture ? await picture(org, by) : null;
  const reviewId = await one(owner<{ id: string }[]>`insert into look_reviews (org_id, costume_id, picture_file_id, created_by)
    values (${org}, ${costume}::uuid, ${pictureId}, ${by}::uuid) returning id`);
  for (const [i, kind] of review.rounds.entries()) {
    await owner`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, note, created_at)
      values (${org}, ${reviewId}::uuid, ${kind}, ${by}::uuid, 'designer', ${kind === 'notes' ? 'Shorter hem.' : null},
              now() - make_interval(mins => ${10 - i}))`;
  }
  return costume;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Hierarchy Studio'), (${OTHER_ORG}, ${OTHER_ORG}, 'Elsewhere Studio')`;
  for (const [who, org, role] of [['designer', ORG, 'owner'], ['director', ORG, 'guest'], ['stranger', OTHER_ORG, 'owner']] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@hierarchy.test`}, ${who}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const by = users['designer'] ?? '';
  ids.main = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Main Film') returning id`);
  ids.second = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Second Film') returning id`);
  ids.empty = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Empty Film') returning id`);
  const vesna = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.main}::uuid, 'VESNA', 'Vesna') returning id`);
  const dragutin = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.second}::uuid, 'DRAGUTIN', 'Dragutin') returning id`);

  ids.inReview = await look(ORG, ids.main, vesna, 'Ball gown', by, { picture: true, rounds: [] });
  ids.changes = await look(ORG, ids.main, vesna, 'Travel coat', by, { picture: true, rounds: ['approved', 'notes'] });
  ids.approved = await look(ORG, ids.main, vesna, 'Wedding sari', by, { picture: true, rounds: ['notes', 'approved'] });
  ids.unreviewed = await look(ORG, ids.main, vesna, 'Nightdress', by, null);
  ids.notesNoPicture = await look(ORG, ids.main, vesna, 'Shawl', by, { picture: false, rounds: ['notes'] });
  await look(ORG, ids.second, dragutin, 'Greatcoat', by, { picture: true, rounds: ['notes'] });

  await owner`insert into project_members (org_id, project_id, user_id, role) values (${ORG}, ${ids.main}::uuid, ${users['director'] ?? ''}::uuid, 'director')`;

  // Another organisation, with a look waiting for review of its own.
  const strangerId = users['stranger'] ?? '';
  ids.elsewhere = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER_ORG}, 'Elsewhere Film') returning id`);
  const milos = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${OTHER_ORG}, ${ids.elsewhere}::uuid, 'MILOS', 'Milos') returning id`);
  await look(OTHER_ORG, ids.elsewhere, milos, 'Hat', strangerId, { picture: true, rounds: [] });

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

interface Counted { projectId: string; looks: number; toReview: number; approved: number }

describe('GET /v1/designer-house/hierarchy', () => {
  it('counts the looks waiting for review by the portal’s rule, per production, and lists an empty one as zeros', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/designer-house/hierarchy', headers: h('designer') });
    expect(r.statusCode, r.body).toBe(200);
    const rows = (r.json() as { productions: Counted[] }).productions;
    expect(rows.map((p) => p.projectId).sort()).toEqual([ids.main, ids.second, ids.empty].sort());
    const of = (id: string): Counted | undefined => rows.find((p) => p.projectId === id);
    // In review (a picture, no round) and changes requested (newest round notes); not the approved,
    // not the one with no review, and not the one with notes but no picture to look at.
    // Approved: only the look whose newest round is an approval — not "Travel coat", approved and then sent back.
    expect(of(ids.main)).toEqual({ projectId: ids.main, looks: 5, toReview: 2, approved: 1 });
    expect(of(ids.second)).toEqual({ projectId: ids.second, looks: 1, toReview: 1, approved: 0 });
    expect(of(ids.empty)).toEqual({ projectId: ids.empty, looks: 0, toReview: 0, approved: 0 });
  });

  it('gives each look the same verdict on the look-review read', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/look-reviews/projects/${ids.main}`, headers: h('designer') });
    expect(r.statusCode, r.body).toBe(200);
    const reviews = (r.json() as { reviews: { costumeId: string; awaitingNotes: boolean }[] }).reviews;
    expect(reviews).toHaveLength(5);
    expect(reviews.filter((x) => x.awaitingNotes).map((x) => x.costumeId).sort()).toEqual([ids.inReview, ids.changes].sort());
  });

  it('agrees with the director’s “Awaiting your notes” for the same production', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/portal/reviews', headers: h('director') });
    expect(r.statusCode, r.body).toBe(200);
    const productions = (r.json() as { productions: { id: string; awaiting: number }[] }).productions;
    expect(productions.find((p) => p.id === ids.main)?.awaiting).toBe(2);
  });

  it('does not reach another organisation’s productions or looks', async () => {
    const mine = await app.inject({ method: 'GET', url: '/v1/designer-house/hierarchy', headers: h('designer') });
    expect((mine.json() as { productions: Counted[] }).productions.some((p) => p.projectId === ids.elsewhere)).toBe(false);
    const theirs = await app.inject({ method: 'GET', url: '/v1/designer-house/hierarchy', headers: h('stranger', OTHER_ORG) });
    expect(theirs.statusCode, theirs.body).toBe(200);
    expect((theirs.json() as { productions: Counted[] }).productions).toEqual([{ projectId: ids.elsewhere, looks: 1, toReview: 1, approved: 0 }]);
  });

  it('refuses a guest with the guest sentence', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/designer-house/hierarchy', headers: h('director') });
    expect(r.statusCode).toBe(403);
    expect((r.json() as { error?: string }).error).toBe(GUEST_REFUSED);
  });
});
