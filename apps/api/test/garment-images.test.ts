/**
 * GARMENT IMAGES: the ceilings, FIRED.
 *
 * §3 — a guard whose only caller is a test harness is a guard that does not
 * exist. `assertUnderCeiling` shipped with exactly one caller, the eval CLI,
 * while every server path spent unguarded. So these tests do not assert that a
 * ceiling exists; they drive spend past it and watch the route refuse.
 *
 * Why this matters more here than anywhere else in the product: an image is
 * **$0.0532**, against $0.0002 for a scene analysis. A costume holds 13.1
 * garments, so one costume is ~$0.70 and a 35-costume feature is ~$24 — three
 * orders of magnitude above every other model call, on a button a person
 * presses.
 *
 * No provider is called. The ceiling arithmetic is pure and the route's
 * refusal happens BEFORE any generation, which is the property under test —
 * a ceiling checked after spending is a receipt.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { ARCHIVED_SENTENCE, buildServer } from '../src/app.js';
import { GUEST_REFUSED } from '../src/auth/guests.js';
import { GARMENT_DRAW_READ_ONLY } from '../src/routes/scripts.js';
import {
  assertUnderImageCeiling, COSTUME_IMAGE_CEILING_USD, ImageSpendCeiling,
  imageCostUsd, IMAGE_QUALITY, promptFor, SCRIPT_IMAGE_CEILING_USD,
} from '../src/images/garment-image.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c';
const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
let userId = '';
let projectId = '';
let scriptId = '';
let owner: postgres.Sql;

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Images Co')`;
  const [u] = await owner<{ id: string }[]>`
    insert into users (email) values ('images@test') returning id`;
  userId = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Images') returning id`;
  projectId = p?.id ?? '';
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version)
    values (${ORG}, ${projectId}, 'sha-images', 'text', '0.4.0') returning id`;
  scriptId = s?.id ?? '';
  // A stored look, because the route refuses to render a garment nobody
  // extracted — spending $0.05 on free text is the invent-an-entity failure
  // with a card attached.
  await owner`
    insert into costume_looks (org_id, script_id, costume_key, character, scene_keys,
                               provider, model, prompt_version, items, status)
    values (${ORG}, ${scriptId}, 'c:alpha', 'VESNA', ${owner.array(['p:s1'])},
            'openai', 'gpt-5-nano', 'look-v4',
            ${owner.json([{ item: 'wool overcoat' }] as never)}, 'ok')`;
  // A SECOND costume, with no images of its own. The script-ceiling test needs
  // a costume that is under ITS ceiling while the script total is over — asking
  // on `c:alpha` would trip the costume ceiling first and prove nothing about
  // the script one.
  await owner`
    insert into costume_looks (org_id, script_id, costume_key, character, scene_keys,
                               provider, model, prompt_version, items, status)
    values (${ORG}, ${scriptId}, 'c:beta', 'DRAGUTIN MILOSAVLJEVIC', ${owner.array(['p:s2'])},
            'openai', 'gpt-5-nano', 'look-v4',
            ${owner.json([{ item: 'canvas work jacket' }] as never)}, 'ok')`;

  // A THIRD costume, for the edited-prompt ceiling test. It drives its own
  // costume past $1.50, which is exactly the state `c:beta` must NOT be in —
  // the script-ceiling test above needs a costume that is under its own
  // ceiling while the script total is over. Sharing one would make whichever
  // test ran second prove something other than what it says.
  await owner`
    insert into costume_looks (org_id, script_id, costume_key, character, scene_keys,
                               provider, model, prompt_version, items, status)
    values (${ORG}, ${scriptId}, 'c:gamma', 'VESNA', ${owner.array(['p:s3'])},
            'openai', 'gpt-5-nano', 'look-v4',
            ${owner.json([{ item: 'linen shirt' }] as never)}, 'ok')`;

  // A FOURTH costume, for the mixed-scope ceiling test, which drives its own
  // total past $1.50 and must not disturb the two above.
  await owner`
    insert into costume_looks (org_id, script_id, costume_key, character, scene_keys,
                               provider, model, prompt_version, items, status)
    values (${ORG}, ${scriptId}, 'c:delta', 'VESNA', ${owner.array(['p:s4'])},
            'openai', 'gpt-5-nano', 'look-v4',
            ${owner.json([
              { item: 'quilted jacket', layer: 'outer' },
              { item: 'plain shirt', layer: 'mid' },
            ] as never)}, 'ok')`;

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 4, storage: STORAGE,
  });
  await app.ready();
}, 120_000);

afterAll(async () => { await app?.close(); await owner?.end({ timeout: 5 }); });

/**
 * The list a seeded costume plate was "asked for".
 *
 * `garment_count` is taken from its length rather than written as 5, because
 * the table now CHECKS that the two agree and a literal here would be a second
 * place to keep them in step.
 */
const SEEDED_LIST = ['shirt', 'trousers', 'coat', 'boots', 'cap'];

/** Pretend N images have already been generated, at the measured price. */
async function seedImages(
  costumeKey: string, count: number, usd: number, scope: 'garment' | 'costume' = 'garment',
): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await owner`
      insert into costume_images (org_id, project_id, script_id, costume_key, item,
                                 storage_key, width, height, provider, model, prompt,
                                 cost_usd, scope, garment_count, garments)
      values (${ORG}, ${projectId}, ${scriptId}, ${costumeKey},
              ${scope === 'costume' ? null : `item ${i}`},
              ${`k/${costumeKey}/${scope}/${i}`}, 1024, 1024, 'openai', 'gpt-image-2',
              ${'p'}, ${usd}, ${scope}, ${scope === 'costume' ? SEEDED_LIST.length : null},
              ${scope === 'costume' ? owner.json(SEEDED_LIST as never) : null})`;
  }
}

describe('the ceiling is ONE sum across both scopes', () => {
  /*
   * TWO SCOPES ON ONE COSTUME IS A NEW WAY TO SPEND.
   *
   * If each scope summed against the per-costume $1.50 separately, a costume
   * could reach $3.00 while both checks honestly reported "under $1.50" — a
   * check faithfully reporting on its own scope, read as reporting on
   * everything. That is the shape this repo keeps finding: conflicts:0, a 200
   * over a rendered error, CORPUS GREEN above a FAIL row.
   *
   * THE MIX IS THE TEST. Either scope alone passes a per-scope check and
   * proves nothing; only a total built from both can tell a single sum from
   * two.
   */
  it('refuses when garment and costume images TOGETHER pass the ceiling', async () => {
    // Neither half alone reaches $1.50; together they exceed it.
    await seedImages('c:delta', 13, 0.06, 'garment');   // $0.78
    await seedImages('c:delta', 13, 0.06, 'costume');   // $0.78  -> $1.56 total

    const r = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: { costumeKey: 'c:delta', scope: 'costume' },
    });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().error).toBe('image_ceiling_reached');
    expect(r.json().scope, 'the COSTUME ceiling, not the script one').toBe('costume');
    expect(
      Number(r.json().spentUsd),
      'the figure must be the total across both scopes, not one of them',
    ).toBeCloseTo(1.56, 2);
  });

  it('a garment request on the same costume is refused by the same total', async () => {
    // Same costume, other scope. A per-scope sum would let this through.
    const r = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: { costumeKey: 'c:delta', item: 'quilted jacket' },
    });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().error).toBe('image_ceiling_reached');
  });
});

describe('an edited prompt', () => {
  /*
   * The edited text is what goes to the provider AND what is stored, so the
   * stored prompt stays true to the image it produced. These assert the
   * VALIDATION and the PROVENANCE — the generation half needs a provider and
   * is covered by the spend path, not here.
   */
  const post = (body: Record<string, unknown>) => app.inject({
    method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(), payload: body,
  });

  it('refuses an empty prompt rather than treating it as "use the generated one"',
    async () => {
      const r = await post({ costumeKey: 'c:alpha', item: 'wool overcoat', prompt: '   ' });
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json().error).toBe('prompt is empty');
      // The remedy is named: send NO prompt, which is a different request.
      expect(r.json().detail).toMatch(/Send no prompt/);
    });

  it('refuses a prompt past the cap, and says what the cap is', async () => {
    const r = await post({
      costumeKey: 'c:alpha', item: 'wool overcoat', prompt: 'x'.repeat(4001),
    });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('prompt too long');
    expect(r.json().detail, 'both figures, so the remedy is arithmetic not guesswork')
      .toMatch(/4000 characters; this one is 4001/);
  });

  /*
   * THE CEILING IS NOT BYPASSED BY EDITING.
   *
   * The check runs before the prompt is read and does not consult it — there
   * is deliberately no branch that treats a user-supplied prompt differently,
   * because that is the branch somebody would find. Asserted by driving the
   * costume past its ceiling and then sending an EDITED prompt: it must be
   * refused by the ceiling, not accepted because a human wrote the text.
   */
  it('goes through the ceiling exactly like a generated one', async () => {
    await seedImages('c:gamma', 30, 0.06);
    const r = await post({
      costumeKey: 'c:gamma', item: 'linen shirt',
      prompt: 'a deliberately hand-written prompt',
    });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().error).toBe('image_ceiling_reached');
    expect(r.json().scope).toBe('costume');
  });
});

describe('the ceiling arithmetic', () => {
  it('passes below, and THROWS at the boundary rather than past it', () => {
    expect(() => assertUnderImageCeiling({
      costumeSpentUsd: COSTUME_IMAGE_CEILING_USD - 0.01,
      scriptSpentUsd: 0, costumeGenerated: 20, scriptGenerated: 20,
    })).not.toThrow();

    // AT the ceiling, not past it: the next image would cross it, and a guard
    // that waits for the crossing has already let it happen.
    expect(() => assertUnderImageCeiling({
      costumeSpentUsd: COSTUME_IMAGE_CEILING_USD,
      scriptSpentUsd: 0, costumeGenerated: 29, scriptGenerated: 29,
    })).toThrow(ImageSpendCeiling);
  });

  it('names WHICH ceiling, because the remedy differs', () => {
    try {
      assertUnderImageCeiling({
        costumeSpentUsd: 0, scriptSpentUsd: SCRIPT_IMAGE_CEILING_USD,
        costumeGenerated: 0, scriptGenerated: 600,
      });
      expect.unreachable('the script ceiling did not fire');
    } catch (error) {
      expect(error).toBeInstanceOf(ImageSpendCeiling);
      expect((error as ImageSpendCeiling).scope).toBe('script');
    }
  });

  it('prices from tokens, and the published table would have been 65% low', () => {
    // Measured on gpt-image-2 medium 1024x1024: 1756 output tokens, not the
    // 1056 the published table implies.
    expect(imageCostUsd(108, 1756)).toBeCloseTo(0.0532, 4);
    expect(imageCostUsd(108, 1056)).toBeCloseTo(0.0322, 4);
  });

  /**
   * THE TIER IS THE ECONOMICS. Measured: low scored identically to medium on
   * both binaries and on whether a department would accept it, at 1/8.3 the
   * price. A change here is a change to what the feature costs and must be
   * deliberate.
   */
  it('defaults to low, which is what the tier spike measured', () => {
    expect(IMAGE_QUALITY).toBe('low');
    expect(imageCostUsd(108, 196)).toBeCloseTo(0.0064, 4);
    // 458 garments on a 35-costume feature.
    expect(imageCostUsd(108, 196) * 458).toBeCloseTo(2.93, 1);
  });
});

describe('the prompt', () => {
  it('is built from the item alone and refuses a wearer in words', () => {
    const prompt = promptFor('wool overcoat');
    expect(prompt).toContain('wool overcoat');
    expect(prompt).toMatch(/no person, no model, no mannequin/);
    expect(prompt).toMatch(/lies completely flat/);
    // NOT from `worn`: the spike measured what positional context does — asked
    // for a badge described by where it sits, the model drew the shirt.
    expect(promptFor('name badge plate')).not.toMatch(/pocket/);
  });
});

describe('the route refuses before it spends', () => {
  /*
   * AN ARCHIVED PRODUCTION, ASKED FIRST. Without the route's own check the
   * request reaches the provider: with none configured it answers 503, and
   * with one (the fake included) it draws, records the spend on its own
   * connection, and only then does the trigger on costume_images refuse the
   * row with this same sentence. So the spend is asserted too, which is what
   * tells the two orders apart whichever provider the run has.
   */
  it('refuses an archived production with the archive\'s own sentence, before anything is drawn', async () => {
    const rows = async (): Promise<string> => (await owner<{ n: string }[]>`
      select count(*)::text as n from costume_images where script_id = ${scriptId}::uuid`)[0]?.n ?? 'unread';
    const spent = async (): Promise<string> => (await owner<{ n: string }[]>`
      select count(*)::text as n from usage_events where org_id = ${ORG}::uuid and kind = 'image'`)[0]?.n ?? 'unread';
    const before = await rows();
    const spentBefore = await spent();
    expect(before, 'the count read nothing').not.toBe('unread');
    expect(spentBefore, 'the spend read nothing').not.toBe('unread');
    let status = 0;
    let body: unknown = null;
    await owner`update projects set archived_at = now() where id = ${projectId}::uuid`;
    try {
      const response = await app.inject({
        method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
        payload: { costumeKey: 'c:gamma', item: 'linen shirt' },
      });
      status = response.statusCode;
      body = response.json();
    } finally {
      await owner`update projects set archived_at = null where id = ${projectId}::uuid`;
    }
    expect(status).toBe(409);
    expect(body).toEqual({ error: ARCHIVED_SENTENCE });
    expect(await rows()).toBe(before);
    expect(await spent(), 'an archived production was charged for a picture').toBe(spentBefore);
  });

  /*
   * A VIEWER OR A GUEST SPENDS NOTHING. The Look studio hides "Draw this
   * garment" from both roles, but a hidden button is not a rule: the route
   * itself refuses, before anything is read or drawn, so no picture is kept
   * and no spend is recorded. The counts are read before and after, because
   * a 403 that arrived after the draw would still have been paid for. A
   * guest never reaches the route at all: the guest allowlist
   * (auth/guests.ts) refuses first, in its own words; the route's own check
   * stands behind it.
   */
  const REFUSALS: [string, Record<string, string>][] = [
    ['viewer', { error: 'read_only', message: GARMENT_DRAW_READ_ONLY }],
    ['guest', { error: GUEST_REFUSED }],
  ];
  it.each(REFUSALS)('refuses a %s with 403, and nothing is drawn, kept or charged', async (role, refusal) => {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`images-${role}@test`}) returning id`;
    const memberId = u?.id ?? '';
    expect(memberId, 'the member was not created').not.toBe('');
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${memberId}::uuid, ${role})`;
    const counts = async (): Promise<string> => (await owner<{ n: string }[]>`
      select (select count(*) from costume_images where script_id = ${scriptId}::uuid)::text || ' pictures, '
          || (select count(*) from usage_events where org_id = ${ORG}::uuid and kind = 'image')::text || ' spends' as n`)[0]?.n ?? 'unread';
    const before = await counts();
    expect(before, 'the counts read nothing').not.toBe('unread');
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: memberId })}`, 'x-org-id': ORG },
      payload: { costumeKey: 'c:beta', item: 'canvas work jacket' },
    });
    expect(response.statusCode, response.body).toBe(403);
    expect(response.json()).toEqual(refusal);
    expect(await counts(), `a ${role} was drawn a picture, or charged for one`).toBe(before);
  });

  it('refuses a garment that is not in the stored look', async () => {
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: { costumeKey: 'c:alpha', item: 'a garment nobody extracted' },
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/no such garment/);
  });

  /**
   * ── A STATE NOBODY CREATED IS THE SAME FAILURE AS A GARMENT NOBODY
   *    EXTRACTED, THROUGH THE DOOR BESIDE IT ──
   *
   * A state name reaches the image prompt, so an unchecked one is free text on
   * its way to a paid endpoint. `c:beta` is used deliberately: it is the
   * costume the script-ceiling test needs kept under its own ceiling, and a
   * refusal here must therefore cost nothing — which is the property being
   * asserted as well as the reason for the choice.
   */
  it('refuses a condition state nobody created, before spending', async () => {
    const before = await owner<{ n: string }[]>`
      select count(*)::text as n from costume_images where costume_key = 'c:beta'`;
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: {
        costumeKey: 'c:beta', item: 'canvas work jacket', stateName: 'bloodied',
      },
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/no such condition state/);
    const after = await owner<{ n: string }[]>`
      select count(*)::text as n from costume_images where costume_key = 'c:beta'`;
    expect(after[0]?.n, 'a refusal must not have stored a row').toBe(before[0]?.n);
  });

  it('refuses a state on a costume plate, which has no single one', async () => {
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: { costumeKey: 'c:beta', scope: 'costume', stateName: 'bloodied' },
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/not of one state/);
  });

  /**
   * THE CEILING, FIRED THROUGH THE ROUTE. No provider is reached — which is
   * the assertion: a ceiling that stops the call is a guard, and one that
   * reports afterwards is a receipt.
   */
  it('refuses with 409 once the COSTUME ceiling is reached, and names the figures', async () => {
    await seedImages('c:alpha', 30, 0.0532);
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: { costumeKey: 'c:alpha', item: 'wool overcoat' },
    });
    expect(response.statusCode, response.body).toBe(409);
    const body = response.json() as {
      error: string; scope: string; spentUsd: number; ceilingUsd: number; generated: number;
    };
    expect(body.error).toBe('image_ceiling_reached');
    expect(body.scope).toBe('costume');
    // WITH THE FIGURES. "It failed" would send somebody to the logs for numbers
    // the response already has.
    expect(body.spentUsd).toBeCloseTo(1.596, 3);
    expect(body.ceilingUsd).toBe(COSTUME_IMAGE_CEILING_USD);
    expect(body.generated).toBe(30);
  });

  it('the SCRIPT ceiling fires across costumes, not just within one', async () => {
    // Spread across many costumes so no single costume ceiling trips first.
    for (let i = 0; i < 20; i += 1) await seedImages(`c:spread-${i}`, 28, 0.0532);
    // Asked on a costume with NO images of its own, so only the script ceiling
    // can be what refuses this.
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
      payload: { costumeKey: 'c:beta', item: 'canvas work jacket' },
    });
    expect(response.statusCode, response.body).toBe(409);
    expect((response.json() as { scope: string }).scope).toBe('script');
  });
});

describe('what has been generated', () => {
  it('lists images with the prompt beside each, and states the ceilings', async () => {
    const response = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/images?projectId=${projectId}`, headers: auth(),
    });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as {
      images: { prompt: string; costUsd: number | null }[];
      ceilings: { costumeUsd: number; scriptUsd: number };
    };
    expect(body.images.length).toBeGreaterThan(0);
    // THE PROMPT TRAVELS WITH THE IMAGE. §9 — an image cannot decline to
    // assert, so the only checkable statement of where the script stopped and
    // the renderer began is the request, kept beside the result.
    expect(body.images.every((i) => i.prompt.length > 0)).toBe(true);
    expect(body.ceilings.costumeUsd).toBe(COSTUME_IMAGE_CEILING_USD);
    expect(body.ceilings.scriptUsd).toBe(SCRIPT_IMAGE_CEILING_USD);
  });
});
