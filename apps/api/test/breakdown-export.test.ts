/**
 * THE EXPORT PAYLOAD'S CONTRACT — the half a rendered page cannot check.
 *
 * ── WHY THIS EXISTS ALONGSIDE THE E2E ──
 *
 * `breakdown-print.spec.ts` drives a browser and asserts what a reader sees.
 * That is the right test for the DOCUMENT, and it is the wrong test for the
 * PAYLOAD: it can only see fields the current page happens to render, so a
 * field the page stops rendering stops being tested, silently, at the moment
 * somebody changes the layout.
 *
 * The obligations here are about the payload. `docs/story-day.md` §8(c) says
 * the heading fraction goes wherever a story day goes — if it is absent from
 * the response, no renderer can put it on the page, and the failure is one
 * layer below anything a screenshot shows.
 *
 * ── AND WHY THE FIXTURE IS THE ONE IT IS ──
 *
 * `text-standard.txt` measures at 5 candidate days with an open `NIGHT ->
 * NIGHT`, taken from the measured table in `docs/story-day.md` §8 rather than
 * guessed — and the first assertion RE-MEASURES it rather than trusting that
 * sentence. A fixture whose properties are assumed is a fixture that quietly
 * stops being the one the test needs.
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
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const EMAIL = 'breakdown-export@test';
const FIXTURE = 'text-standard.txt';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

interface ExportBody {
  scriptId: string;
  headingsTimed: { printed: number; resolved: number; scenes: number };
  storyDayCount: number | null;
  allEighthsMeasured: boolean;
  scenesNotAnalysed: number;
  unresolvableSpanKeys: number;
  scenes: {
    key: string;
    timeOfDay: string | null;
    timeOfDayRaw: string | null;
    identifier: string;
    identifierFrom: 'printed' | 'position';
    pageFrom: 'printed' | 'physical';
    eighths: number;
    storyDay: {
      index: number; provenance: string; openTransitions: number; settledTransitions: number;
    } | null;
    cast: { name: string; speaking: boolean }[];
    costumes: {
      key: string; character: string; ordinal: number; ofTotal: number;
      isFirstScene: boolean; firstSceneIdentifier: string; sceneCount: number;
      question: { fromDay: number; toDay: number; boundary: string; saw: string } | null;
      garments: { item: string; specified: unknown[]; chosen: unknown[] }[];
    }[];
  }[];
}

async function load(): Promise<ExportBody> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/breakdown-export?projectId=${projectId}`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as ExportBody;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Export Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Export') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, FIXTURE)));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256 },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'breakdown-export-1' },
    payload: { sha256, filename: 'SCRIPT-A.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('GET /v1/scripts/:id/breakdown-export', () => {
  it('carries the heading fraction, always, and never a story day without one', async () => {
    const body = await load();

    /*
     * THE FIXTURE, RE-MEASURED. Every assertion below rests on this document
     * having story days at all; taking that from a comment would let the test
     * pass vacuously the day the fixture changes.
     */
    expect(body.scenes.length, 'no scenes — nothing to assert about').toBeGreaterThan(0);
    const withDays = body.scenes.filter((s) => s.storyDay !== null);
    expect(withDays.length, 'no story day in the payload — §8(c) is untested here')
      .toBeGreaterThan(0);

    // docs/story-day.md §8(c). Not optional and not nullable: a renderer that
    // can leave it out is a renderer that will.
    expect(body.headingsTimed).toBeDefined();
    expect(body.headingsTimed.scenes).toBe(body.scenes.length);

    /*
     * THE HEADER FIGURE IS TIED TO THE ROWS IT SUMMARISES.
     *
     * Recounted from the very scenes in this response rather than compared to
     * a literal. Two places reporting one fact is how they diverge, and they
     * DID: the sheet printed `scenesWithTime` (resolved) under a label
     * promising the printed count. On one real script those are 6 and 18; on
     * the other both are 83, which is why it survived.
     *
     * This cannot drift, because the summary and the detail now have to agree
     * inside a single payload.
     */
    const printed = body.scenes.filter((s) => s.timeOfDayRaw !== null).length;
    const resolved = body.scenes.filter((s) => s.timeOfDay !== null).length;
    expect(body.headingsTimed.printed, 'the header disagrees with its own rows').toBe(printed);
    expect(body.headingsTimed.resolved, 'the header disagrees with its own rows').toBe(resolved);

    /*
     * AND THEY NEST. A resolved time is always read off a printed one, so
     * `printed - resolved` is "headings we could not pin to a clock" — a
     * subtraction that is nonsense the moment these stop nesting.
     */
    expect(body.headingsTimed.resolved).toBeLessThanOrEqual(body.headingsTimed.printed);
    expect(body.headingsTimed.printed).toBeLessThanOrEqual(body.headingsTimed.scenes);

    // NON-VACUITY: a fixture with no printed times would satisfy all of the
    // above by having nothing to count.
    expect(printed, 'no heading printed a time — the figures are untested').toBeGreaterThan(0);

    // §8(b). Every day says who decided it, from the closed vocabulary.
    for (const scene of withDays) {
      expect(
        ['observed', 'assumed', 'chosen'],
        `scene ${scene.key} carries a day with provenance ${scene.storyDay?.provenance}`,
      ).toContain(scene.storyDay?.provenance);
    }
  });

  it('says whether an identifier and a page number are the production\'s or ours', async () => {
    const body = await load();

    /*
     * `text-standard.txt` is a spec script: no scene numbers, no printed page
     * numbers. So EVERY row falls back, and every fallback must be labelled —
     * an unlabelled "3" is indistinguishable from a printed page 3, and a
     * reader quoting it to an AD is quoting a number nobody assigned.
     */
    for (const scene of body.scenes) {
      if (scene.identifierFrom === 'position') {
        expect(Number.isNaN(Number.parseInt(scene.identifier, 10))).toBe(false);
      }
      expect(['printed', 'position']).toContain(scene.identifierFrom);
      expect(['printed', 'physical']).toContain(scene.pageFrom);
    }
    // NON-VACUITY: this fixture must actually exercise the fallback, or the
    // loop above asserted a vocabulary against nothing interesting.
    expect(
      body.scenes.some((s) => s.identifierFrom === 'position'),
      'no scene fell back to a positional identifier — the labelling is untested',
    ).toBe(true);
  });

  it('numbers a character\'s costumes without repeating their garments', async () => {
    const body = await load();
    const costumes = body.scenes.flatMap((s) => s.costumes);
    expect(costumes.length, 'no costume spans derived').toBeGreaterThan(0);

    /*
     * EXACTLY ONE first-scene row per costume. This is what stops a span's
     * garments being reprinted on every scene it covers — the defect the first
     * version of the sheet had, where one costume printed seventeen garments
     * eight times.
     */
    const firsts = new Map<string, number>();
    for (const c of costumes) {
      if (c.isFirstScene) firsts.set(c.key, (firsts.get(c.key) ?? 0) + 1);
    }
    const keys = new Set(costumes.map((c) => c.key));
    expect(firsts.size, 'a costume with no first scene has nowhere to print its garments')
      .toBe(keys.size);
    for (const [key, n] of firsts) {
      expect(n, `costume ${key} claims ${n} first scenes`).toBe(1);
    }

    // The ordinal is within the character, and never exceeds their total.
    for (const c of costumes) {
      expect(c.ordinal).toBeGreaterThanOrEqual(1);
      expect(c.ordinal).toBeLessThanOrEqual(c.ofTotal);
    }
  });

  it('takes the spanning question from §5 rather than deciding one itself', async () => {
    const body = await load();

    /*
     * THE ROW THE EXPORT CANNOT PRODUCE if it agrees with §5.
     *
     * `continuityQuestions` emits a question exactly when a span's first and
     * last scenes fall in different story days. So a costume carrying a
     * question whose `fromDay` equals its `toDay` is impossible out of that
     * function — and it is precisely what a locally reinvented "crosses a day"
     * flag would produce. The export throws on disagreement at assembly time;
     * this asserts the shape that reaches a caller.
     */
    const questions = body.scenes
      .flatMap((s) => s.costumes)
      .map((c) => c.question)
      .filter((q): q is NonNullable<typeof q> => q !== null);

    for (const q of questions) {
      expect(q.fromDay, `impossible: §5 asked about day ${q.fromDay} to itself`)
        .not.toBe(q.toDay);
      expect(['settled', 'exposed']).toContain(q.boundary);
      // The EVIDENCE, never a verdict. §5 asserts nothing and neither may this.
      expect(q.saw).toMatch(/no wardrobe line and no time break/);
    }
  });

  it('reports what it could not read instead of letting it read as absence', async () => {
    const body = await load();

    // Both are counts on the interface rather than lines in a log, because the
    // caller is what decides whether the sheet means anything.
    expect(typeof body.scenesNotAnalysed).toBe('number');
    expect(typeof body.unresolvableSpanKeys).toBe('number');
    expect(body.scenesNotAnalysed).toBeLessThanOrEqual(body.scenes.length);

    /*
     * Nothing has analysed this script, so EVERY scene is unanalysed — and the
     * payload has to say so rather than presenting empty briefs. "Nobody asked"
     * and "there was nothing to say" send a person to different places.
     */
    expect(body.scenesNotAnalysed).toBe(body.scenes.length);
  });

  it('404s for a script that does not exist, rather than an empty sheet', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/scripts/deadbeef-0000-4000-8000-000000000000/breakdown-export?projectId=${projectId}`,
      headers: auth(),
    });
    // An empty document and a missing one look identical on paper.
    expect(response.statusCode).toBe(404);
  });
});
