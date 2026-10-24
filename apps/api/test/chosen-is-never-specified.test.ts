/**
 * ═══════════════════════════════════════════════════════════════════════
 * THIS FILE CARRIES THE PROJECT'S FOUNDING RULE FOR THE IMAGE PATH.
 * ═══════════════════════════════════════════════════════════════════════
 *
 * The rule is: **`specified` is what the script says. `chosen` is a design
 * decision. Nothing may present the second as the first.**
 *
 * ── WHY IT LIVES HERE NOW, AND WHAT IT REPLACED ──
 *
 * It used to live in `prompt-invents-nothing.test.ts`, as: *every attribute
 * word in a prompt came from the garment's own item text*. That was a
 * PROVENANCE claim and it was mechanical — nothing but the script could put an
 * attribute word into a prompt.
 *
 * `chosen` breaks it, necessarily. A garment has to be drawn in some colour
 * whether or not the writer named one, so somebody decides; the point of
 * `chosen` is that the decision is ours, recorded, and editable. Widening that
 * test to "specified OR chosen" keeps its name and loses its meaning: since we
 * write `chosen` ourselves, it becomes a containment check — the words are
 * words we know about — and can no longer tell the writer's from ours.
 *
 * **A widened test that keeps its old name is worse than a deleted one.** So
 * the provenance guarantee moved here, and it is asserted on OUTPUT SURFACES
 * instead of on the prompt: the API, the stored prompt, and the screen.
 *
 * A future reader who sees the widened Test B and concludes the founding rule
 * was relaxed is reading half of it. It was relocated. This is the other half.
 *
 * ── THE FAILURE THIS PREVENTS DOES NOT ARRIVE AS A DECISION ──
 *
 * Nobody will ever propose merging the two sets. It arrives six months on as a
 * convenience field — "so the UI doesn't have to concatenate" — in a commit
 * that reads as tidying, and the day it lands, a costume department can no
 * longer tell what the writer asked for from what we picked. That is why the
 * assertion is mechanical and not a convention.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { aggregationKey } from '@costume/llm';

import { buildServer } from '../src/app.js';
import { attributeBlock, attributeBlockFor } from '../src/images/attribute-block.js';
import { specifiedAttributes } from '../src/images/attributes.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'cc11cc11-cc11-4c11-8c11-cc11cc11cc11';

const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
let costumeKey = '';
// WHERE THE CHANGE BEGINS. Read from the payload, never recomputed here — a
// test that derives its own anchor stops testing the one production uses.
let changeKey = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

/**
 * A garment the script says NOTHING about, and one it specifies.
 *
 * Both are needed: the assertion is that the two sets stay apart, and a fixture
 * where one of them is always empty cannot tell "kept apart" from "never had
 * anything to keep apart".
 */
const UNSPECIFIED_ITEM = 'work trousers';
const SPECIFIED_ITEM = 'Dark burgundy blazer';

interface GarmentView {
  item: string;
  specified?: { kind: string; word: string }[];
  chosen?: { kind: string; word: string }[] | null;
  chosenSource?: string | null;
  [key: string]: unknown;
}

async function budgetGarments(): Promise<GarmentView[]> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${projectId}`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  const body = response.json() as { costumes: { id: string; garments: GarmentView[] }[] };
  const costume = body.costumes.find((c) => c.id === costumeKey);
  expect(costume, 'the seeded costume is not in the budget').toBeDefined();
  return costume?.garments ?? [];
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Chosen Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('chosen@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Chosen') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: STORAGE,
  });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'chosen-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  // A look on EVERY costume, against the keys the API itself reports, so
  // nothing here recomputes a costume key.
  const budget = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${projectId}`, headers: auth(),
  });
  const costumes = (budget.json() as {
    costumes: { id: string; changeKey: string; character: string; sceneRowIds: string[] }[];
  }).costumes;
  expect(costumes.length, 'no costumes derived').toBeGreaterThan(0);
  costumeKey = costumes[0]?.id ?? '';
  changeKey = costumes[0]?.changeKey ?? '';
  expect(changeKey, 'the budget payload must carry the change anchor').toMatch(/^c:.+:[pma]:/);

  const fingerprints = await owner<{ id: string; fingerprint: string }[]>`
    select id::text, fingerprint from scenes where script_id = ${scriptId}::uuid`;
  const byId = new Map(fingerprints.map((r) => [r.id, r.fingerprint]));
  for (const costume of costumes) {
    await owner`
      insert into costume_looks (
        org_id, script_id, costume_key, "character", scene_keys, items,
        provider, model, prompt_version, status, is_current
      ) values (
        ${ORG}, ${scriptId}::uuid, ${costume.id}, ${costume.character},
        ${owner.array(costume.sceneRowIds.map((k) => `p:${byId.get(k) ?? ''}`))},
        ${owner.json([
          { item: UNSPECIFIED_ITEM, layer: 'base' },
          { item: SPECIFIED_ITEM, layer: 'outer' },
        ])},
        'seeded', 'seeded-1', 'look-v5', 'ok', true
      )`;
  }
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the API keeps the two sets apart', () => {
  it('returns specified and chosen as SEPARATE keys, with no field holding both', async () => {
    /*
     * ── THE CHECK IS PER GARMENT, AND THAT MATTERS ──
     *
     * A first version compared one garment's chosen words against ANOTHER
     * garment's specified words, and a deliberately merged `attributes` field
     * sailed straight past it: no single field held both, because the two sets
     * belonged to different rows. The assertion was asleep and looked awake.
     *
     * The leak is per garment: one field, on one garment, holding that
     * garment's specified word beside its chosen one. So the fixture gives the
     * SAME garment both, and the check is scoped to it.
     */
    await app.inject({
      method: 'PUT', url: `/v1/scripts/${scriptId}/choices?projectId=${projectId}`, headers: auth(),
      payload: {
        costumeKey, item: UNSPECIFIED_ITEM,
        chosen: [{ kind: 'colour', word: 'cream' }],
      },
    });
    // The garment that specifies burgundy ALSO gets a chosen material, so a
    // merged field on it would hold one word from each set.
    await app.inject({
      method: 'PUT', url: `/v1/scripts/${scriptId}/choices?projectId=${projectId}`, headers: auth(),
      payload: {
        costumeKey, item: SPECIFIED_ITEM,
        chosen: [{ kind: 'material', word: 'wool' }],
      },
    });

    const garments = await budgetGarments();
    const target = garments.find((g) => g.item === UNSPECIFIED_ITEM);
    expect(target, 'the seeded garment is missing').toBeDefined();
    expect(target?.specified, 'the fixture garment must specify nothing').toEqual([]);
    expect(target?.chosen?.map((c) => c.word)).toEqual(['cream']);

    const both = garments.find((g) => g.item === SPECIFIED_ITEM);
    expect(both?.specified?.length, 'the fixture garment must specify something')
      .toBeGreaterThan(0);
    expect(both?.chosen?.length, 'the fixture garment must also have a choice')
      .toBeGreaterThan(0);

    /*
     * ── THE `specified` ARRAY IS CHECKED AGAINST ITS OWN DERIVATION ──
     *
     * A review mutation found this hole. The loop below SKIPS `specified` and
     * `chosen`, so appending a chosen word to the `specified` array — "so the
     * script's column is complete" — sailed past every one of 317 API tests.
     * That is the realistic shape and the most damaging one: `specified` is the
     * key everything downstream trusts as the writer's.
     *
     * `specifiedAttributes` is a pure function of the item text, so the API's
     * `specified` must equal it EXACTLY. Anything appended, from any source,
     * fails here — which restores the provenance claim rather than merely
     * checking containment.
     */
    for (const garment of garments) {
      expect(
        garment.specified,
        `"${garment.item}": the specified array is not what the item text derives — `
        + 'something has been added to the column labelled as the script\'s',
      ).toEqual(specifiedAttributes(garment.item));
    }

    /*
     * NO OTHER FIELD MAY HOLD BOTH. Checked over the serialised value of every
     * key, so it catches a merged array, a merged string and a nested object.
     */
    for (const garment of garments) {
      const chosenWords = (garment.chosen ?? []).map((c) => c.word);
      const specifiedWords = (garment.specified ?? []).map((c) => c.word);
      if (chosenWords.length === 0 || specifiedWords.length === 0) continue;
      for (const [key, value] of Object.entries(garment)) {
        if (key === 'specified' || key === 'chosen') continue;
        const text = JSON.stringify(value ?? '').toLowerCase();
        const hasChosen = chosenWords.some((w) => text.includes(w));
        const hasSpecified = specifiedWords.some((w) => text.includes(w));
        expect(
          hasChosen && hasSpecified,
          `"${key}" on "${garment.item}" holds a chosen word AND a specified word — `
          + 'the two sets have been merged, and nothing downstream can tell them apart',
        ).toBe(false);
      }
    }
  });

  it('FAILS when the two are merged — the assertion above is not decorative', async () => {
    /*
     * ── THE DELIBERATE BREAK ──
     *
     * A compensating test nobody has watched fail is not compensating for
     * anything. This constructs the exact response shape the rule forbids — one
     * field holding words from both sets — and asserts the check refuses it.
     *
     * The check is re-implemented here rather than extracted, because
     * extracting it would let a change to the shared helper weaken the real
     * assertion and this one together, silently.
     */
    const merged = {
      item: 'a shirt',
      specified: [{ kind: 'colour', word: 'burgundy' }],
      chosen: [{ kind: 'colour', word: 'cream' }],
      // The convenience field. This is what arrives six months on.
      attributes: [{ word: 'burgundy' }, { word: 'cream' }],
    };
    let caught = false;
    for (const [key, value] of Object.entries(merged)) {
      if (key === 'specified' || key === 'chosen') continue;
      const text = JSON.stringify(value ?? '').toLowerCase();
      if (text.includes('cream') && text.includes('burgundy')) caught = true;
    }
    expect(caught, 'the merged field went undetected — the real assertion is asleep')
      .toBe(true);
  });
});

describe('the PROMPT keeps the two sets apart', () => {
  it('introduces them with different sentences, and says the choice was ours', () => {
    /*
     * Not for the renderer — it does not care who decided. It is so the STORED
     * prompt, which is the only record of what was asked, still distinguishes
     * them when read back in a year. An image cannot decline to assert; the
     * text is the only place the distinction can survive.
     */
    const block = attributeBlockFor({
      item: 'a coat',
      specified: [{ kind: 'colour', word: 'burgundy' }],
      chosen: [{ kind: 'material', word: 'wool' }],
    });
    expect(block).toContain('the script specifies');
    expect(block).toContain('we have chosen');
    /*
     * AND THEY ARE ON DIFFERENT LINES. One sentence naming both would put a
     * chosen word inside a clause introduced as the script's.
     */
    const specifiedLine = block.split('\n').find((l) => l.includes('the script specifies'));
    expect(specifiedLine, 'the specified sentence names a chosen word').not.toContain('wool');
  });

  it('says nothing at all when there is nothing to say', () => {
    // The bare case, and the reason Test A still passes: a garment with neither
    // set contributes no text, so the template stays free of attribute words.
    expect(attributeBlockFor({ item: 'a hat', specified: [], chosen: [] })).toBe('');
    expect(attributeBlock([{ item: 'a hat', specified: [], chosen: [] }])).toBe('');
  });
});

describe('the vocabulary is controlled', () => {
  it('refuses a chosen word that is not in the vocabulary', async () => {
    const response = await app.inject({
      method: 'PUT', url: `/v1/scripts/${scriptId}/choices?projectId=${projectId}`, headers: auth(),
      payload: {
        costumeKey, item: UNSPECIFIED_ITEM,
        chosen: [{ kind: 'colour', word: 'oxblood' }],
      },
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/not in the vocabulary/);
  });

  it('accepts it once a designer has ADDED it, as a recorded act', async () => {
    /*
     * THE POINT OF THE TABLE. A closed hardcoded list would mean a costume
     * designer cannot say `oxblood` — a test constraining the product. The term
     * enters by an authored act, with `added_by`, and never as a side effect of
     * a model or a request using it.
     */
    await owner`
      insert into attribute_vocabulary (org_id, word, kind, added_by, source)
      values (${ORG}, 'oxblood', 'colour', ${userId}::uuid, 'designer')`;

    const response = await app.inject({
      method: 'PUT', url: `/v1/scripts/${scriptId}/choices?projectId=${projectId}`, headers: auth(),
      payload: {
        costumeKey, item: UNSPECIFIED_ITEM,
        chosen: [{ kind: 'colour', word: 'oxblood' }],
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().chosenSource).toBe('user_edited');

    const [row] = await owner<{ added_by: string; source: string }[]>`
      select added_by::text, source from attribute_vocabulary
      where org_id = ${ORG} and word = 'oxblood'`;
    expect(row?.added_by, 'a term with no author arrived by accident').toBe(userId);
    expect(row?.source).toBe('designer');
  });

  it('refuses two values for one kind', async () => {
    const response = await app.inject({
      method: 'PUT', url: `/v1/scripts/${scriptId}/choices?projectId=${projectId}`, headers: auth(),
      payload: {
        costumeKey, item: UNSPECIFIED_ITEM,
        chosen: [
          { kind: 'colour', word: 'cream' },
          { kind: 'colour', word: 'oxblood' },
        ],
      },
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/two values for colour/);
  });
});

describe('an edited choice outranks a proposed one', () => {
  it('is not replaced when a proposal runs over it', async () => {
    /*
     * The failure this prevents is a background re-proposal quietly discarding
     * a designer's decision — indistinguishable, afterwards, from the model
     * having agreed with them.
     */
    const key = aggregationKey(UNSPECIFIED_ITEM);
    await owner`
      update garment_choices set chosen = ${owner.json([{ kind: 'colour', word: 'oxblood' }] as never)},
                                 chosen_source = 'user_edited'
      where script_id = ${scriptId}::uuid and change_key = ${changeKey}
        and aggregation_key = ${key}`;

    const { storeProposed } = await import('../src/images/choices-store.js');
    const { withOrgContext } = await import('../src/org-context.js');
    const result = await withOrgContext(owner, userId, ORG, async (tx) =>
      storeProposed(tx, {
        orgId: ORG, scriptId, changeKey,
        outcomes: [{
          key, item: UNSPECIFIED_ITEM, chosen: [{ kind: 'colour', word: 'cream' }],
          rejected: [], repairs: 0,
        }],
      }));

    expect(result.written, 'the proposal overwrote an edited choice').toBe(0);
    expect(result.keptEdited).toBe(1);

    const [row] = await owner<{ chosen: { word: string }[]; chosen_source: string }[]>`
      select chosen, chosen_source from garment_choices
      where script_id = ${scriptId}::uuid and change_key = ${changeKey}
        and aggregation_key = ${key}`;
    expect(row?.chosen.map((c) => c.word)).toEqual(['oxblood']);
    expect(row?.chosen_source).toBe('user_edited');
  });
});
