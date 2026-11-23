/**
 * UPDATE 5 · PROMPT 15f — the next step is computed from the record, never stored.
 *
 * Each rule of the prompt, walked on one record as it changes:
 *   character: not measured → Measure; measured, no costume → Plan costumes;
 *              with a costume → nothing left here;
 *   costume:   no request names it → Send to a workshop; a request named it →
 *              nothing until delivered; delivered → Review the look; approved
 *              with no actual cost → Record what it cost; paid → nothing;
 *   production: no script → Upload a script; then the first unmeasured
 *              character by NAME (never by list position) → Measure.
 * And another organisation's record is a 404.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { NextStep } from '../src/routes/next-step.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'a8a8a8a8-a8a8-4a8a-8a8a-a8a8a8a8a8a8';
const KEY = `p:${'d'.repeat(32)}`;

let app: FastifyInstance;
let owner: postgres.Sql;
const u: Record<string, string> = {};
const ids: Record<string, string> = {};

const next = async (kind: string, id: string, who = 'alice', org = ORG): Promise<{ status: number; step: NextStep | null }> => {
  const r = await app.inject({ method: 'GET', url: `/v1/next-step/${kind}/${id}`, headers: { authorization: `Bearer ${app.jwt.sign({ sub: u[who] ?? '' })}`, 'x-org-id': org } });
  return { status: r.statusCode, step: r.statusCode === 200 ? (r.json() as { step: NextStep | null }).step : null };
};
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Next Co'), (${OTHER}, ${OTHER}, 'Elsewhere Co')`;
  for (const [who, org] of [['alice', ORG], ['olga', OTHER]] as const) {
    u[who] = await one(owner`insert into users (email) values (${`${who}@next.test`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${u[who] ?? ''}::uuid, 'designer')`;
  }
  ids['project'] = await one(owner`insert into projects (org_id, title) values (${ORG}, 'Next Film') returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the next step follows the record', () => {
  it('a production with no script: Upload a script; then the first unmeasured character by name', async () => {
    expect((await next('production', ids['project'] ?? '')).step?.key).toBe('upload-script');
    await owner`insert into scripts (org_id, project_id, sha256, source_format, parser_version) values (${ORG}, ${ids['project'] ?? ''}, 'sha-next', 'text', '1.0.0')`;
    // Inserted Zoran first, Vesna second: the name decides, not the order of insertion.
    await owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids['project'] ?? ''}, 'ZORAN', 'Zoran')`;
    ids['vesna'] = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids['project'] ?? ''}, 'VESNA', 'Vesna') returning id`);
    const s = (await next('production', ids['project'] ?? '')).step;
    expect([s?.key, s?.label, s?.id]).toEqual(['measure', 'Measure Vesna', ids['vesna']]);
  });

  it('a character: Measure, then Plan their costumes, then nothing', async () => {
    expect((await next('character', ids['vesna'] ?? '')).step?.label).toBe('Measure Vesna');
    await owner`insert into character_measurements (org_id, project_id, character_id, chest_cm) values (${ORG}, ${ids['project'] ?? ''}, ${ids['vesna'] ?? ''}, 96)`;
    expect((await next('character', ids['vesna'] ?? '')).step?.label).toBe('Plan Vesna’s costumes');
    ids['costume'] = await one(owner`insert into costumes (org_id, project_id, character_id, name, scene_key)
      values (${ORG}, ${ids['project'] ?? ''}, ${ids['vesna'] ?? ''}, 'Wedding', ${KEY}) returning id`);
    expect((await next('character', ids['vesna'] ?? '')).step).toBeNull();
  });

  it('a costume: Send to a workshop, Review the look once delivered, Record what it cost once approved', async () => {
    const send = (await next('costume', ids['costume'] ?? '')).step;
    // The form opens with this costume chosen, by its change key (Appendix J, J.1 step 5).
    expect([send?.key, send?.href]).toEqual(['send-to-workshop',
      `/tailor-requests?new=1&character=${ids['vesna'] ?? ''}&costume=${ids['costume'] ?? ''}&change=${encodeURIComponent(`c:VESNA:${KEY}`)}`]);
    const vendor = await one(owner`insert into vendors (org_id, name, created_by) values (${ORG}, 'Next Stitch', ${u['alice'] ?? ''}) returning id`);
    const request = await one(owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${ORG}, ${ids['project'] ?? ''}, ${vendor}, 'looks', 'Wedding', 'new', ${u['alice'] ?? ''}) returning id`);
    await owner`insert into tailor_request_items (org_id, request_id, item_kind, change_key, scene_key, character_id, sort_order)
      values (${ORG}, ${request}, 'costume', ${`c:VESNA:${KEY}`}, ${KEY}, ${ids['vesna'] ?? ''}, 0)`;
    expect((await next('costume', ids['costume'] ?? '')).step, 'a request is out: nothing to do until it is delivered').toBeNull();
    await owner`update tailor_requests set status = 'done' where id = ${request}`;
    const review = (await next('costume', ids['costume'] ?? '')).step;
    expect([review?.key, review?.view, review?.query]).toEqual(['review-look', 'looks', { character: ids['vesna'], look: ids['costume'] }]);
    const file = await one(owner`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/n.png`}, ${'e'.repeat(64)}, 10, 'image/png', 'n.png', ${u['alice'] ?? ''}) returning id`);
    const lr = await one(owner`insert into look_reviews (org_id, costume_id, picture_file_id, created_by) values (${ORG}, ${ids['costume'] ?? ''}, ${file}, ${u['alice'] ?? ''}) returning id`);
    await owner`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role) values (${ORG}, ${lr}, 'approved', ${u['alice'] ?? ''}, 'director')`;
    // Recorded on the costume's own ledger, opened by its change key (J.1 step 9).
    const cost = (await next('costume', ids['costume'] ?? '')).step;
    expect([cost?.key, cost?.href]).toEqual(['record-cost', `/costume?change=${encodeURIComponent(`c:VESNA:${KEY}`)}`]);
    const script = await one(owner`select id from scripts where project_id = ${ids['project'] ?? ''}`);
    await owner`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
      values (${ORG}, ${script}, ${`c:VESNA:${KEY}`}, 50000, 'INR', '2026-11-20', ${u['alice'] ?? ''})`;
    expect((await next('costume', ids['costume'] ?? '')).step).toBeNull();
  });

  it('another organisation’s record is a 404', async () => {
    expect((await next('character', ids['vesna'] ?? '', 'olga', OTHER)).status).toBe(404);
  });
});
