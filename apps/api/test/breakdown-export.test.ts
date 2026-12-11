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
  elementCategories: { key: string; label: string; scenes: number; elements: number }[];
  scenes: {
    id: string;
    key: string;
    elements: { category: string; items: { text: string; propagated: boolean; seq: number }[] }[];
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

/**
 * BREAKDOWN ELEMENTS, THROUGH THE REAL ROUTES — a category other than Music.
 *
 * Music's path was the only one a person could reach before 0195. These drive
 * Props and Vehicles through the same `POST /operations` a click in Scene
 * Studio sends, and read them back from the export the printed sheet renders.
 * Last in the file on purpose: they write tags, and nothing above expects any.
 */
describe('tagged breakdown elements on the export', () => {
  const operation = async (payload: Record<string, unknown>) => app.inject({
    method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`,
    headers: auth(), payload,
  });

  /** A few words from the scene's own first action line — read, never typed in here. */
  async function spanOf(sceneId: string): Promise<string> {
    const listed = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?projectId=${projectId}&limit=200`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const scene = (listed.json() as {
      scenes: { id: string; bodyElements: { type: string; text: string }[] }[];
    }).scenes.find((s) => s.id === sceneId);
    const line = scene?.bodyElements.find((e) => e.type === 'action' && e.text.trim().split(/\s+/).length >= 2);
    expect(line, `scene ${sceneId} has no action line to tag`).toBeDefined();
    return (line?.text ?? '').trim().split(/\s+/).slice(0, 2).join(' ');
  }

  it('offers all thirteen categories, every one of them selectable', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/element-categories', headers: auth() });
    expect(response.statusCode, response.body).toBe(200);
    const { categories } = response.json() as { categories: { key: string; enabled: boolean }[] };
    expect(categories).toHaveLength(13);
    expect(categories.filter((c) => !c.enabled).map((c) => c.key)).toEqual([]);
  });

  it('prints no element column before anybody has tagged anything', async () => {
    const body = await load();
    expect(body.scenes.length, 'no scenes — nothing to assert about').toBeGreaterThan(0);
    expect(body.elementCategories).toEqual([]);
    expect(body.scenes.filter((s) => s.elements.length > 0).map((s) => s.key)).toEqual([]);
  });

  it('a Props tag is recorded with its author, prints under Props only, and replays across a re-parse', async () => {
    const before = await load();
    const first = before.scenes[0];
    const second = before.scenes[1];
    expect(first, 'the fixture needs two scenes').toBeDefined();
    expect(second, 'the fixture needs two scenes').toBeDefined();
    if (first === undefined || second === undefined) return;

    const propsText = await spanOf(first.id);
    const vehicleText = await spanOf(second.id);

    const tagged = await operation({ kind: 'tag', category: 'props', text: propsText, sceneId: first.id });
    expect(tagged.statusCode, tagged.body).toBe(201);
    const vehicle = await operation({ kind: 'tag', category: 'vehicles', text: vehicleText, sceneId: second.id });
    expect(vehicle.statusCode, vehicle.body).toBe(201);
    const vehicleSeq = (vehicle.json() as { operation: { seq: number } }).operation.seq;

    // WHO MADE IT is on the log entry, not inferred.
    const authored = await owner<{ category: string; created_by: string | null }[]>`
      select body->>'category' as category, created_by::text as created_by
      from breakdown_operations where script_id = ${scriptId}::uuid and kind = 'tag'
      order by seq`;
    expect(authored).toEqual([
      { category: 'props', created_by: userId },
      { category: 'vehicles', created_by: userId },
    ]);

    const after = await load();
    expect(after.elementCategories).toEqual([
      { key: 'props', label: 'Props', scenes: 1, elements: 1 },
      { key: 'vehicles', label: 'Vehicles', scenes: 1, elements: 1 },
    ]);
    const row = after.scenes.find((s) => s.key === first.key);
    const propsSeq = (tagged.json() as { operation: { seq: number } }).operation.seq;
    expect(row?.elements).toEqual([
      { category: 'props', items: [{ text: propsText, propagated: false, seq: propsSeq }] },
    ]);

    /*
     * PROPAGATION IS OFFERED FOR A PROP AS FOR A SONG — and only offered.
     * Every scene it names must contain the words, and the scene already
     * tagged is never among them. The count above did not move for it.
     */
    const offer = await app.inject({
      method: 'GET',
      url: `/v1/scripts/${scriptId}/tags/propagate?projectId=${projectId}`
        + `&category=props&text=${encodeURIComponent(propsText)}`,
      headers: auth(),
    });
    expect(offer.statusCode, offer.body).toBe(200);
    const offered = (offer.json() as { sceneIds: string[] }).sceneIds;
    expect(offered).not.toContain(first.id);
    const listed = (await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?projectId=${projectId}&limit=200`, headers: auth(),
    })).json() as { scenes: { id: string; slug: string; body: string }[] };
    for (const id of offered) {
      const s = listed.scenes.find((x) => x.id === id);
      expect(`${s?.slug ?? ''}\n${s?.body ?? ''}`.toUpperCase(), `offered scene ${id}`)
        .toContain(propsText.toUpperCase());
    }

    // UNDO, like every other edit: the Vehicles column goes with its only tag.
    const undone = await operation({ kind: 'undo', undoes: vehicleSeq });
    expect(undone.statusCode, undone.body).toBe(201);
    expect((await load()).elementCategories.map((c) => c.key)).toEqual(['props']);

    /*
     * THE RE-PARSE. Scene rows are deleted and re-inserted, so every scene id
     * changes; the tag holds a fingerprint, so it lands on the scene with the
     * same KEY. Matched by key, never by position.
     */
    const reparsed = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparsed.statusCode, reparsed.body).toBe(200);
    const replayed = await load();
    const again = replayed.scenes.find((s) => s.key === first.key);
    expect(again, 'the tagged scene is gone after the re-parse').toBeDefined();
    expect(again?.id, 'the re-parse did not replace the rows — nothing is being tested').not.toBe(first.id);
    expect(again?.elements).toEqual([
      { category: 'props', items: [{ text: propsText, propagated: false, seq: propsSeq }] },
    ]);
    expect(replayed.elementCategories.map((c) => c.key)).toEqual(['props']);
  });

  it('untagging the last Prop removes the Props column rather than leaving it empty', async () => {
    const body = await load();
    const row = body.scenes.find((s) => s.elements.length > 0);
    const text = row?.elements[0]?.items[0]?.text;
    expect(row, 'the previous test left no tag to remove').toBeDefined();
    if (row === undefined || text === undefined) return;

    const untagged = await operation({ kind: 'untag', category: 'props', text, sceneId: row.id });
    expect(untagged.statusCode, untagged.body).toBe(201);
    const after = await load();
    expect(after.elementCategories).toEqual([]);
    expect(after.scenes.filter((s) => s.elements.length > 0)).toEqual([]);
  });

  it('a category added later is still refused until it is enabled', async () => {
    await owner`insert into element_categories (key, label, description, sort)
                values ('test_unbuilt', 'Unbuilt', 'A category nobody has built.', 999)
                on conflict (key) do nothing`;
    try {
      const body = await load();
      const scene = body.scenes[0];
      expect(scene).toBeDefined();
      const refused = await operation({
        kind: 'tag', category: 'test_unbuilt', text: 'anything', sceneId: scene?.id ?? '',
      });
      expect(refused.statusCode, refused.body).toBe(409);
    } finally {
      await owner`delete from element_categories where key = 'test_unbuilt'`;
    }
  });
});
