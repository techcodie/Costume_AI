/**
 * EVERY CHECK CONSTRAINT, PROVED TO REJECT SOMETHING.
 *
 * ── THE MECHANISM THIS SUITE EXISTS FOR ──
 *
 * In SQL a CHECK is satisfied by TRUE **and by UNKNOWN**. It fails only on
 * FALSE. So any constraint whose expression can evaluate to NULL is not a
 * constraint on those rows — it is a comment that looks like one.
 *
 * That is not hypothetical here. `breakdown_operations` shipped with
 *
 *     CHECK (body->>'kind' = kind)
 *
 * which reads as "the payload agrees with the column". A driver json-encoded
 * the payload one time too many, the column stored the scalar string
 * `"{\"kind\":\"merge\"}"` instead of an object, `body->>'kind'` returned NULL,
 * `NULL = 'merge'` is NULL, and the row was accepted. The apply path then
 * reported an operation of kind "undefined". The constraint had never rejected
 * anything and nothing said so.
 *
 * ── WHY A TEST AND NOT A READING ──
 *
 * A constraint nobody has watched reject a row is a constraint nobody has
 * tested. Reading the DDL is exactly how the above passed review twice. Every
 * test below inserts the row the constraint is supposed to refuse and asserts
 * the refusal comes from THAT constraint by name — not merely that something
 * threw, which would pass on a typo in the column list.
 *
 * ── AND THE COUPLING NOBODY WOULD NOTICE ──
 *
 * Several constraints here are sound only because a NOT NULL on a different
 * line holds them up. `CHECK (NOT (mood_declined AND mood_tag IS NOT NULL))`
 * is airtight while `mood_declined` is NOT NULL and silently permits the
 * contradictory row the moment it is not. The last block pins that: it asserts
 * those columns are still NOT NULL, so relaxing one fails here rather than in
 * production.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

import { migrate, resetSchema } from '../src/migrate.js';
import { initialOrderKeys } from '../src/order-key.js';
import { APP_URL, OWNER_URL } from './db-url.js';

const ORG = '33333333-3333-4333-8333-333333333333';

let sql: postgres.Sql;
let projectId = '';
let scriptId = '';
let sceneId = '';
let userId = '';
let characterId = '';

/**
 * Assert the write was refused by ONE NAMED CONSTRAINT.
 *
 * SQLSTATE 23514 is check_violation; `constraint_name` says which. Matching on
 * the message text would pass when a different constraint fired, which is the
 * same class of false green this file is about.
 */
async function expectCheckViolation(name: string, run: () => Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught, `the row was ACCEPTED — ${name} did not reject it`).toBeDefined();
  const e = caught as { code?: string; constraint_name?: string; message?: string };
  expect(
    e.code,
    `expected a check violation from ${name}, got ${e.code}: ${e.message}`,
  ).toBe('23514');
  expect(e.constraint_name, `refused, but by a different constraint`).toBe(name);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  // FORCE ROW LEVEL SECURITY applies to the owner too, so the org context is
  // required even here. app.current_org() RAISES when unset — it never returns
  // NULL, which is the reason RLS does not have this file's problem.
  await sql`select set_config('app.current_org', ${ORG}, false)`;
  await sql`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Constraint Co')`;
  const [u] = await sql<{ id: string }[]>`
    insert into users (email) values ('constraints@test') returning id`;
  userId = u?.id ?? '';
  const [p] = await sql<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Checks') returning id`;
  projectId = p?.id ?? '';
  const [s] = await sql<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
    values (${ORG}, ${projectId}, 'sha-checks', 'text', '1.0.0', 3) returning id`;
  scriptId = s?.id ?? '';
  const [sc] = await sql<{ id: string }[]>`
    insert into scenes (
      org_id, project_id, script_id, scene_index, order_key, fingerprint,
      slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id,
      eighths, eighths_source
    ) values (
      ${ORG}, ${projectId}, ${scriptId}, 0, ${initialOrderKeys(1)[0] ?? '1'}, 'fp-0',
      'sfp-0', 0, 'INT. ROOM - NIGHT', ${sql.array(['ROOM'])}, 'body', 'slug.intext.v1',
      8, 'measured'
    ) returning id`;
  sceneId = sc?.id ?? '';
  const [c] = await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}, 'THE CAPTAIN', 'The Captain') returning id`;
  characterId = c?.id ?? '';
}, 60_000);

afterAll(async () => { await sql?.end({ timeout: 5 }); });

/* ────────────────────────────────────────────────────────────────────────────
 * The constraint that had the hole
 * ──────────────────────────────────────────────────────────────────────────*/

describe('breakdown_operations: the body must agree with the column', () => {
  const insert = (kind: string, body: unknown) => () => sql`
    insert into breakdown_operations (org_id, project_id, script_id, seq, kind, body)
    values (${ORG}, ${projectId}, ${scriptId}, ${Math.floor(Math.random() * 1e6) + 1},
            ${kind}, ${sql.json(body as never)})`;

  it('accepts a well-formed entry', async () => {
    await expect(insert('merge', { kind: 'merge', targets: [] })()).resolves.toBeDefined();
  });

  /**
   * THE EXACT ROW THAT GOT IN. A double-encoded payload is a jsonb STRING, so
   * `body->>'kind'` is NULL and the old `= kind` comparison was UNKNOWN.
   */
  it('rejects a double-encoded payload — the row that slipped through before', async () => {
    await expectCheckViolation('breakdown_operations_body_is_object', insert(
      'merge', JSON.stringify({ kind: 'merge', targets: [] }),
    ));
  });

  /**
   * A JSON null, not an SQL NULL. The driver sends SQL NULL for a JS null and
   * that is caught by NOT NULL — a different constraint answering a different
   * question. `'null'::jsonb` is the value that is present, well-formed, and
   * still not an object.
   */
  it('rejects a JSON null body, which is present but not an object', async () => {
    await expectCheckViolation('breakdown_operations_body_is_object', () => sql`
      insert into breakdown_operations (org_id, project_id, script_id, seq, kind, body)
      values (${ORG}, ${projectId}, ${scriptId}, 900001, 'merge', 'null'::jsonb)`);
  });

  it('rejects an object with no kind at all', async () => {
    await expectCheckViolation('breakdown_operations_body_kind_agrees', insert(
      'merge', { targets: [] },
    ));
  });

  it('rejects a body whose kind disagrees with the column', async () => {
    await expectCheckViolation('breakdown_operations_body_kind_agrees', insert(
      'merge', { kind: 'undo', undoes: 1 },
    ));
  });

  it('rejects an unknown kind', async () => {
    await expectCheckViolation('breakdown_operations_kind_valid', insert(
      'obliterate', { kind: 'obliterate' },
    ));
  });

  /*
   * ── 0056: A STORY-DAY CORRECTION IS AUTHORED AND KEYED ──
   *
   * `created_by` is nullable on this table and legitimately so — a `merge`
   * written by a backfill has no user. A story-day operation is different: it
   * exists only because a person overruled the derivation, so a row with no
   * author would be a judgement nobody made.
   *
   * Every case below inserts the row the constraint exists to refuse and
   * requires the refusal back BY NAME. Asserting the constraint exists passes
   * against one that never fires, which is the lesson three CHECK holes taught.
   */
  const storyDay = (over: Record<string, unknown> = {}) => () => {
    const row = {
      kind: 'story_day_start',
      body: { kind: 'story_day_start', sceneKey: 'p:abc123def456' },
      created_by: userId,
      ...over,
    };
    return sql`
      insert into breakdown_operations
        (org_id, project_id, script_id, seq, kind, body, created_by)
      values (${ORG}, ${projectId}, ${scriptId},
              ${Math.floor(Math.random() * 1e6) + 1},
              ${row.kind as string}, ${sql.json(row.body as never)},
              ${row.created_by as string | null}::uuid)`;
  };

  it('accepts an authored story-day start on a derived key', async () => {
    await expect(storyDay()()).resolves.toBeDefined();
  });

  it('accepts the continue kind too — a user must be able to say BOTH', async () => {
    await expect(storyDay({
      kind: 'story_day_continue',
      body: { kind: 'story_day_continue', sceneKey: 'm:9f8e7d6c' },
    })()).resolves.toBeDefined();
  });

  /*
   * ── 0057: THE THIRD KIND ──
   *
   * `story_day_examined` records that a person looked at a transition where the
   * rule proposed NOTHING and found it to be one night. `story_day_continue`
   * cannot carry that: it suppresses a CANDIDATE, and at a NIGHT -> NIGHT
   * transition there is none to suppress.
   *
   * 0057 recreates both CHECKs so they cover it. Which means the two below are
   * not decoration — a `kind_valid` that still listed twelve values would
   * refuse the row, and an authored-and-keyed arm that still named two kinds
   * would let an UNAUTHORED one through. Each failure is invisible in a diff
   * and neither is caught by asserting the constraints exist.
   */
  it('accepts the examined kind — 0057 widened kind_valid', async () => {
    await expect(storyDay({
      kind: 'story_day_examined',
      body: { kind: 'story_day_examined', sceneKey: 'p:0f1e2d3c4b5a' },
    })()).resolves.toBeDefined();
  });

  it('REFUSES an UNAUTHORED examined — the act needs the person who did it', async () => {
    // The sharpest of the three: `story_day_examined` records only that a human
    // looked. With no author it is not a weaker fact, it is the opposite of
    // one. This fails if 0057 recreated kind_valid and forgot the other CHECK.
    await expectCheckViolation(
      'breakdown_operations_story_day_is_authored_and_keyed',
      storyDay({
        kind: 'story_day_examined',
        body: { kind: 'story_day_examined', sceneKey: 'p:0f1e2d3c4b5a' },
        created_by: null,
      }),
    );
  });

  it('REFUSES an examined carrying a row uuid — a re-parse orphans it', async () => {
    await expectCheckViolation(
      'breakdown_operations_story_day_is_authored_and_keyed',
      storyDay({
        kind: 'story_day_examined',
        body: {
          kind: 'story_day_examined',
          sceneKey: '2c97742c-9f71-48d9-a0da-279cb7bebde8',
        },
      }),
    );
  });

  it('REFUSES a fourth story-day kind nobody declared', async () => {
    // The vocabulary is closed. A kind invented at the call site must not
    // arrive as data; that is what kind_valid is for, and it has been
    // recreated twice now.
    await expectCheckViolation('breakdown_operations_kind_valid', insert(
      'story_day_same_night', { kind: 'story_day_same_night' },
    ));
  });

  it('REFUSES a story-day operation with no author', async () => {
    await expectCheckViolation(
      'breakdown_operations_story_day_is_authored_and_keyed',
      storyDay({ created_by: null }),
    );
  });

  it('REFUSES a story-day operation carrying no scene key at all', async () => {
    // `body ->> 'sceneKey'` is NULL here, and NULL ~ '...' is UNKNOWN, which
    // SATISFIES a CHECK. This is the 0039 hole; the IS NOT NULL arm is what
    // stops it, and this is the test that proves the arm fires.
    await expectCheckViolation(
      'breakdown_operations_story_day_is_authored_and_keyed',
      storyDay({ body: { kind: 'story_day_start' } }),
    );
  });

  it('REFUSES a row uuid as the scene key — a re-parse orphans it', async () => {
    await expectCheckViolation(
      'breakdown_operations_story_day_is_authored_and_keyed',
      storyDay({
        body: { kind: 'story_day_start', sceneKey: '2c97742c-9f71-48d9-a0da-279cb7bebde8' },
      }),
    );
  });

  it('REFUSES a scene key with no derived prefix', async () => {
    await expectCheckViolation(
      'breakdown_operations_story_day_is_authored_and_keyed',
      storyDay({ body: { kind: 'story_day_start', sceneKey: 'scene-12' } }),
    );
  });

  it('leaves every OTHER kind free to have no author, as they always were', async () => {
    // The permitted case is its own arm rather than something the others fall
    // through to. A backfilled merge still has no user and must still insert.
    await expect(insert('merge', { kind: 'merge', targets: [] })()).resolves.toBeDefined();
  });

  it('rejects seq 0 — the log is 1-based and dense', async () => {
    await expectCheckViolation('breakdown_operations_seq_positive', () => sql`
      insert into breakdown_operations (org_id, project_id, script_id, seq, kind, body)
      values (${ORG}, ${projectId}, ${scriptId}, 0, 'merge',
              ${sql.json({ kind: 'merge', targets: [] } as never)})`);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * costume_images — the most expensive rows in the schema
 * ──────────────────────────────────────────────────────────────────────────*/

describe('costume_images: an image costs $0.05 and its row must be intact', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      costume_key: 'c:alpha', item: 'wool overcoat', storage_key: 'k/1',
      width: 1024, height: 1024, prompt: 'a wool overcoat, flat', cost_usd: 0.0532,
      scope: 'garment', prompt_source: 'generated', garment_count: null,
      garments: null,
      /*
       * NULL by default, which is what a row generated before the swatch path
       * carries. A test exercising the render-path constraints overrides them;
       * every other test in this file gets the pre-existing shape and is
       * unaffected — which is the point of defaulting them here rather than
       * threading them through forty call sites.
       */
      render_path: null, swatch_hex: null, swatch_source: null,
      /* NULL is the garment itself — every image predating 0046. */
      state_name: null,
      ...over,
    };
    return sql`
      insert into costume_images (org_id, project_id, script_id, costume_key, item,
                                 storage_key, width, height, provider, model, prompt,
                                 cost_usd, scope, prompt_source, garment_count, garments,
                                 render_path, swatch_hex, swatch_source, state_name)
      values (${ORG}, ${projectId}, ${scriptId}, ${row.costume_key as string},
              ${row.item as string | null}, ${row.storage_key as string},
              ${row.width as number}, ${row.height as number}, 'openai', 'gpt-image-2',
              ${row.prompt as string}, ${row.cost_usd as number | null},
              ${row.scope as string}, ${row.prompt_source as string},
              ${row.garment_count as number | null},
              ${row.garments === null ? null : sql.json(row.garments as never)},
              ${row.render_path as string | null}, ${row.swatch_hex as string | null},
              ${row.swatch_source as string | null}, ${row.state_name as string | null})`;
  };

  /**
   * A costume plate's stored list, and its count taken from that list.
   *
   * Spread into an insert so the row under test is valid on every OTHER
   * constraint and the one being exercised is the one that fires. Two earlier
   * sessions here were spent on a constraint test tripping a neighbour.
   */
  const plate = (garments: string[]) => ({
    scope: 'costume', item: null, garments, garment_count: garments.length,
  });

  it('accepts a well-formed image', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /**
   * NULL cost is UNKNOWN — a model with no price on file — and must be allowed.
   * Zero would be a claim that the image was free.
   */
  it('accepts a NULL cost, which is UNKNOWN and not zero', async () => {
    await expect(insert({ cost_usd: null, storage_key: 'k/2' })()).resolves.toBeDefined();
  });

  /*
   * ── SCOPE AND ITEM MUST AGREE, IN BOTH DIRECTIONS ──
   *
   * `item` had to become nullable so a whole-costume image could exist, and a
   * nullable column beside a scope column is the classic shape that permits an
   * impossible row. Both halves are asserted because a one-directional check
   * would pass while still admitting one of them.
   *
   * These assert that the INSERT FAILS. A test that the constraint EXISTS —
   * querying pg_constraint, or reading the migration — proves the DDL ran, not
   * that the database refuses the row, and those are different claims. This
   * schema already has a finding about a CHECK satisfied by UNKNOWN that
   * existed, looked right, and rejected nothing.
   */
  it('accepts a costume-scope image with no item', async () => {
    await expect(
      insert({ ...plate(['shirt', 'coat', 'boots']), storage_key: 'k/scope-ok' })(),
    ).resolves.toBeDefined();
  });

  /*
   * THE COUNT IS A PROPERTY OF THE REQUEST, not of whatever the look says
   * later. Both directions, because a one-way check would admit one of them:
   * a costume plate with no count is unlabelled, and a garment image with one
   * is counting something nobody asked for.
   */
  it('REJECTS a costume-scope image with no garment count', async () => {
    // The LIST is supplied so the row is valid on the list constraints and
    // this is the only thing wrong with it.
    await expectCheckViolation('costume_images_garment_count_matches_scope',
      insert({
        scope: 'costume', item: null, garments: ['shirt'], garment_count: null,
        storage_key: 'k/gc-a',
      }));
  });

  it('REJECTS a garment-scope image that carries a count', async () => {
    await expectCheckViolation('costume_images_garment_count_matches_scope',
      insert({ garment_count: 3, storage_key: 'k/gc-b' }));
  });

  it('rejects a costume plate of zero garments', async () => {
    await expectCheckViolation('costume_images_garment_count_positive',
      insert({ ...plate([]), storage_key: 'k/gc-c' }));
  });

  /*
   * ── THE LIST, WHICH IS WHAT MAKES A PLATE CHECKABLE ──
   *
   * The count on its own is not a check. A reader counting twelve shapes under
   * a caption saying twelve has learned nothing about whether they are the
   * twelve that were asked for — and the one invention found by scoring eight
   * plates was twelve rendered against eleven listed, visible only by reading
   * the list. These assert that the list cannot go missing, cannot appear
   * where it means nothing, and cannot disagree with the count beside it.
   */
  it('REJECTS a costume-scope image with no garment list', async () => {
    // Count supplied, so `garment_count_matches_scope` is satisfied and the
    // list constraint is the one under test.
    await expectCheckViolation('costume_images_garments_matches_scope',
      insert({
        scope: 'costume', item: null, garments: null, garment_count: 3,
        storage_key: 'k/gl-a',
      }));
  });

  it('REJECTS a garment-scope image that carries a list', async () => {
    // A garment image is OF the one item already in `item`. A one-element list
    // there would be a second copy of it, and two copies of one fact are two
    // facts that eventually disagree.
    await expectCheckViolation('costume_images_garments_matches_scope',
      insert({ garments: ['wool overcoat'], storage_key: 'k/gl-b' }));
  });

  it('REJECTS a count that disagrees with the list beside it', async () => {
    /*
     * THE FAILURE THIS EXISTS FOR, exactly. A caption reading "12 garments"
     * over a list of eleven is the shape of the bug the list was added to
     * expose — and it would be OUR bug wearing the renderer's clothes.
     */
    await expectCheckViolation('costume_images_garments_length_matches_count',
      insert({
        scope: 'costume', item: null, garments: ['shirt', 'coat'], garment_count: 3,
        storage_key: 'k/gl-c',
      }));
  });

  it('REJECTS a list that is not an array', async () => {
    // `jsonb_array_length` raises on a non-array rather than returning NULL,
    // so the type is asserted on its own instead of relying on the length
    // constraint to error by accident.
    await expectCheckViolation('costume_images_garments_is_array',
      insert({
        scope: 'costume', item: null, garments: { shirt: true }, garment_count: 1,
        storage_key: 'k/gl-d',
      }));
  });

  /*
   * ── 0046: A STATE IMAGE BELONGS TO A GARMENT ──
   *
   * A condition state is a distinct physical garment, so it gets its own
   * image. NULL is the garment itself — every image predating the column.
   */
  it('accepts a garment image of one condition state', async () => {
    await expect(insert({ state_name: 'bloodied', storage_key: 'k/state-a' })()).resolves
      .toBeDefined();
  });

  it('accepts a garment image with no state, which is the garment itself', async () => {
    await expect(insert({ state_name: null, storage_key: 'k/state-b' })()).resolves
      .toBeDefined();
  });

  it('REJECTS a costume plate that names a state — it has no single one', async () => {
    // The list and count are valid on purpose, so the row is sound on every
    // OTHER constraint and the one named here is the one that fires.
    await expectCheckViolation('costume_images_state_belongs_to_a_garment',
      insert({
        ...plate(['shirt', 'coat', 'boots', 'cap']),
        item: null, state_name: 'bloodied', storage_key: 'k/state-c',
      }));
  });

  it('REJECTS a blank state name, which would read as the default', async () => {
    // Distinct from NULL and meaning the same thing to a reader — which is
    // exactly the ambiguity the column exists to remove.
    await expectCheckViolation('costume_images_state_belongs_to_a_garment',
      insert({ state_name: '   ', storage_key: 'k/state-d' }));
  });

  it('REJECTS a garment-scope image with no item', async () => {
    await expectCheckViolation('costume_images_item_matches_scope',
      insert({ scope: 'garment', item: null, storage_key: 'k/scope-a' }));
  });

  it('REJECTS a costume-scope image that names an item', async () => {
    // The count AND the list are valid here on purpose: without either, the
    // row trips a neighbouring constraint first and this test passes while
    // proving nothing about the one it names. That has now happened twice —
    // once on 0029's count and again on 0030's list — and both times the only
    // reason it was caught is that the harness reports WHICH constraint
    // refused rather than only that something did.
    await expectCheckViolation('costume_images_item_matches_scope',
      insert({
        ...plate(['shirt', 'coat', 'boots', 'cap']),
        item: 'wool overcoat', storage_key: 'k/scope-b',
      }));
  });

  it('rejects a scope outside the vocabulary', async () => {
    /*
     * ISOLATED. An unknown scope is neither 'garment' nor 'costume', so both
     * iff-constraints demand NULL on their side — item AND garment_count.
     * With either set, the row is refused by one of those instead and this
     * test would report a pass for the wrong reason. Two rounds of exactly
     * that is why the harness names the constraint that actually fired.
     */
    await expectCheckViolation('costume_images_scope_valid',
      insert({ scope: 'outfit', item: null, garment_count: null, storage_key: 'k/scope-c' }));
  });

  it('rejects a prompt_source outside the vocabulary', async () => {
    await expectCheckViolation('costume_images_prompt_source_valid',
      insert({ prompt_source: 'invented', storage_key: 'k/src-a' }));
  });

  it('accepts both prompt sources', async () => {
    await expect(insert({ prompt_source: 'generated', storage_key: 'k/src-b' })())
      .resolves.toBeDefined();
    await expect(insert({ prompt_source: 'user_edited', storage_key: 'k/src-c' })())
      .resolves.toBeDefined();
  });

  /*
   * THE CAP IS THE DATABASE'S, not only the API's. An edited prompt is free
   * text bound for a paid endpoint, and a limit enforced solely in a route is
   * a limit that a second caller does not have.
   */
  it('rejects a prompt past the 4000-character cap', async () => {
    await expectCheckViolation('costume_images_prompt_length',
      insert({ prompt: 'x'.repeat(4001), storage_key: 'k/len-a' }));
  });

  /*
   * ── THE RENDER PATH, AND THE NULL HOLE THAT WAS IN IT ──
   *
   * 0039 wrote the swatch constraint as
   * `(render_path = 'swatch' AND swatch_hex ~ '...') OR ...`, which for the
   * row it most needed to refuse — a swatch render with no hex — evaluates to
   * `TRUE AND UNKNOWN` = UNKNOWN, and a CHECK is satisfied by UNKNOWN. The row
   * went in. 0040 puts `IS NOT NULL` first, so the arm is FALSE rather than
   * UNKNOWN.
   *
   * These tests watch it REJECT, which is the part that proves the reasoning
   * instead of restating it.
   */
  it('rejects a render_path outside the vocabulary', async () => {
    await expectCheckViolation('costume_images_render_path_known',
      insert({ render_path: 'guessed', storage_key: 'k/path-a' }));
  });

  it('rejects a swatch render with no hex — the UNKNOWN hole 0039 had', async () => {
    await expectCheckViolation('costume_images_swatch_hex_iff_swatch',
      insert({ render_path: 'swatch', swatch_hex: null, storage_key: 'k/path-b' }));
  });

  it('rejects a swatch render whose hex is not a hex', async () => {
    await expectCheckViolation('costume_images_swatch_hex_iff_swatch',
      insert({ render_path: 'swatch', swatch_hex: 'navy', storage_key: 'k/path-c' }));
  });

  it('rejects a word render carrying a hex it never used', async () => {
    await expectCheckViolation('costume_images_swatch_hex_iff_swatch',
      insert({ render_path: 'word', swatch_hex: '#722f37', storage_key: 'k/path-d' }));
  });

  it('accepts both paths written correctly, and a row that predates them', async () => {
    await expect(insert({
      // 0041 requires a swatch render to say where its hex came from.
      render_path: 'swatch', swatch_hex: '#722f37', swatch_source: 'palette',
      storage_key: 'k/path-e',
    })()).resolves.toBeDefined();
    await expect(insert({
      render_path: 'word', swatch_hex: null, storage_key: 'k/path-f',
    })()).resolves.toBeDefined();
    /*
     * NULL is a real answer: rows generated before the swatch path existed are
     * deliberately not backfilled, because labelling them would assert
     * something about how they were drawn that nobody measured.
     */
    await expect(insert({
      render_path: null, swatch_hex: null, swatch_source: null, storage_key: 'k/path-g',
    })()).resolves.toBeDefined();
  });

  /*
   * ── WHERE THE HEX CAME FROM, AND THE SAME NULL DISCIPLINE ──
   *
   * Written after the rule, so `IS NOT NULL` comes first and the permitted
   * NULL is its own arm. These watch it REJECT, which is the only assertion
   * that distinguishes a working constraint from one that merely exists.
   */
  it('rejects a swatch render that does not say where its hex came from', async () => {
    await expectCheckViolation('costume_images_swatch_source_iff_swatch',
      insert({
        render_path: 'swatch', swatch_hex: '#722f37', swatch_source: null,
        storage_key: 'k/src-x',
      }));
  });

  it('rejects a swatch source outside the vocabulary', async () => {
    await expectCheckViolation('costume_images_swatch_source_iff_swatch',
      insert({
        render_path: 'swatch', swatch_hex: '#722f37', swatch_source: 'guessed',
        storage_key: 'k/src-y',
      }));
  });

  it('rejects a word render claiming a swatch source', async () => {
    await expectCheckViolation('costume_images_swatch_source_iff_swatch',
      insert({
        render_path: 'word', swatch_hex: null, swatch_source: 'palette',
        storage_key: 'k/src-z',
      }));
  });

  it('accepts both swatch sources', async () => {
    for (const [i, source] of ['palette', 'representative'].entries()) {
      await expect(insert({
        render_path: 'swatch', swatch_hex: '#50c878', swatch_source: source,
        storage_key: `k/src-ok-${i}`,
      })()).resolves.toBeDefined();
    }
  });

  it('accepts a prompt exactly at the cap', async () => {
    await expect(insert({ prompt: 'x'.repeat(4000), storage_key: 'k/len-b' })())
      .resolves.toBeDefined();
  });

  it('rejects a negative cost', async () => {
    await expectCheckViolation('costume_images_cost_non_negative',
      insert({ cost_usd: -0.01, storage_key: 'k/3' }));
  });

  it('rejects zero dimensions — an image with no pixels is not an image', async () => {
    await expectCheckViolation('costume_images_dimensions_positive',
      insert({ width: 0, storage_key: 'k/4' }));
  });

  /**
   * THE PROMPT IS THE BOUNDARY between what the script said and what the
   * renderer chose. A row without it is an image nobody can account for, and
   * §9 is the whole reason the column exists.
   */
  it('rejects a blank prompt, because the prompt is the provenance', async () => {
    await expectCheckViolation('costume_images_keys_present',
      insert({ prompt: '   ', storage_key: 'k/5' }));
  });

  it('rejects a blank storage key — bytes nobody can find were still paid for', async () => {
    await expectCheckViolation('costume_images_keys_present',
      insert({ storage_key: '' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * script_parse_events — the OTHER history, and its kind/nullability pact
 * ──────────────────────────────────────────────────────────────────────────*/

describe('script_parse_events: a first parse and a re-parse are different rows', () => {
  const event = (
    kind: string,
    before: { version: string | null; scenes: number | null },
    after: { version: string; scenes: number },
    outcome: unknown = {},
  ) => () => sql`
    insert into script_parse_events (
      org_id, project_id, script_id, kind,
      parser_version_before, parser_version_after,
      scene_count_before, scene_count_after, outcome
    ) values (
      ${ORG}, ${projectId}, ${scriptId}, ${kind},
      ${before.version}, ${after.version},
      ${before.scenes}, ${after.scenes}, ${sql.json(outcome as never)})`;

  it('accepts a first parse, which has nothing before it', async () => {
    await expect(
      event('parse', { version: null, scenes: null }, { version: '0.4.0', scenes: 15 })(),
    ).resolves.toBeDefined();
  });

  it('accepts a re-parse carrying both sides', async () => {
    await expect(
      event('reparse', { version: '0.3.0', scenes: 14 }, { version: '0.4.0', scenes: 15 })(),
    ).resolves.toBeDefined();
  });

  it('rejects an unknown kind', async () => {
    await expectCheckViolation('script_parse_events_kind_valid', event(
      'rewrite', { version: null, scenes: null }, { version: '0.4.0', scenes: 15 },
    ));
  });

  /**
   * THE PACT THE CHECK EXISTS FOR. A `parse` that claims a previous version is
   * describing a re-parse while calling itself a first parse, and the page
   * would render "0.3.0 → 0.4.0" under a heading saying nothing came before.
   */
  it('rejects a first parse that claims a version before it', async () => {
    await expectCheckViolation('script_parse_events_before_matches_kind', event(
      'parse', { version: '0.3.0', scenes: 14 }, { version: '0.4.0', scenes: 15 },
    ));
  });

  it('rejects a re-parse with no version before it', async () => {
    await expectCheckViolation('script_parse_events_before_matches_kind', event(
      'reparse', { version: null, scenes: null }, { version: '0.4.0', scenes: 15 },
    ));
  });

  /**
   * HALF A PAIR IS THE INTERESTING CASE. Version present, count absent — the
   * naive spelling of this constraint compares `parser_version_before` alone
   * and lets this through, and the page then shows a scene delta computed from
   * a NULL.
   */
  it('rejects a re-parse carrying a version but no scene count', async () => {
    await expectCheckViolation('script_parse_events_before_matches_kind', event(
      'reparse', { version: '0.3.0', scenes: null }, { version: '0.4.0', scenes: 15 },
    ));
  });

  it('rejects a JSON null outcome, which is present but not an object', async () => {
    await expectCheckViolation('script_parse_events_outcome_is_object', () => sql`
      insert into script_parse_events (
        org_id, project_id, script_id, kind, parser_version_after, scene_count_after, outcome
      ) values (${ORG}, ${projectId}, ${scriptId}, 'parse', '0.4.0', 15, 'null'::jsonb)`);
  });

  it('rejects a negative scene count', async () => {
    await expectCheckViolation('script_parse_events_counts_non_negative', event(
      'parse', { version: null, scenes: null }, { version: '0.4.0', scenes: -1 },
    ));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * The mood invariant — three states, and no incoherent fourth
 * ──────────────────────────────────────────────────────────────────────────*/

describe('scene_analyses: the three mood states stay three', () => {
  // is_current: false throughout. `scene_analyses_one_current` is a partial
  // unique index over the CURRENT row, and this block inserts many analyses
  // for one scene — colliding on it would report a unique violation where the
  // test is asserting a CHECK violation, which is a green test for the wrong
  // reason in the accept cases and a misleading failure in the reject ones.
  let h = 0;
  const analysis = (over: Record<string, unknown>) => () => {
    h += 1;
    return sql`
      insert into scene_analyses ${sql({
      org_id: ORG,
      /*
       * KEYED ON THE BREAKDOWN SCENE, NOT THE ROW.
       *
       * 0011 said that and then made a parsed scene's key the row uuid, which
       * is not a breakdown identity — it dies on the next re-parse, and it took
       * ~500 analyses with it. 0021/0022 made the parsed form `p:<fingerprint>`
       * so all three forms mean what the sentence always claimed.
       */
      script_id: scriptId,
      breakdown_key: `p:${h.toString(16).padStart(32, '0')}`,
      provider: 'fake',
      model: 'fake-1',
      prompt_version: 'v3',
      input_hash: `h-${h}`,
      is_current: false,
      ...over,
    } as never)}`;
  };

  it('accepts an assigned mood', async () => {
    await expect(analysis({ mood_tag: 'tense' })()).resolves.toBeDefined();
  });

  it('accepts a DECLINED mood — an answer, not an absence', async () => {
    await expect(analysis({ mood_declined: true })()).resolves.toBeDefined();
  });

  it('accepts nothing at all — the analysis failed', async () => {
    await expect(analysis({})()).resolves.toBeDefined();
  });

  // The incoherent fourth state: the model both declined AND named a mood.
  it('rejects declining and assigning at once', async () => {
    await expectCheckViolation(
      'scene_analyses_mood_declined_exclusive',
      analysis({ mood_declined: true, mood_tag: 'tense' }),
    );
  });

  it('rejects a mood on a scene marked not-applicable', async () => {
    await expectCheckViolation(
      'scene_analyses_mood_applicable',
      analysis({ mood_applicable: false, mood_tag: 'tense' }),
    );
  });

  it('rejects a mood outside the closed set of seven', async () => {
    await expectCheckViolation('scene_analyses_mood_tag_valid', analysis({ mood_tag: 'wistful' }));
  });

  /**
   * THE KEY IS ONE OF THREE DERIVED FORMS, all of which survive a re-parse.
   *
   * This constraint used to require a parsed analysis's key to EQUAL its row
   * uuid — which is precisely the property that killed ~500 analyses in one
   * re-parse, because a re-parse makes new rows. The rule and the defect were
   * the same sentence, so the code fix could not land until the rule moved.
   *
   * It now says nothing about `scene_id`, deliberately: that column is nullable
   * and a CHECK over a nullable column is satisfied by UNKNOWN, which is the
   * hole this whole file exists for.
   */
  it('rejects a key in none of the three forms', async () => {
    await expectCheckViolation(
      'scene_analyses_key_shape',
      analysis({ breakdown_key: 'something-else' }),
    );
  });

  it('rejects a bare row uuid — the form that did not survive a re-parse', async () => {
    await expectCheckViolation(
      'scene_analyses_key_shape',
      analysis({ breakdown_key: '11111111-2222-4333-8444-555555555555' }),
    );
  });

  it('rejects a p: key that is not a hex fingerprint', async () => {
    await expectCheckViolation(
      'scene_analyses_key_shape',
      analysis({ breakdown_key: 'p:not-a-hash' }),
    );
  });

  it('accepts a parsed scene keyed on its fingerprint', async () => {
    await expect(
      analysis({ breakdown_key: `p:${'a1b2c3d4'.repeat(4)}` })(),
    ).resolves.toBeDefined();
  });

  /*
   * THE KEY IS THE ONLY IDENTITY, and since 0033 it is the only one stored.
   *
   * `scene_id` used to sit beside it as a "convenience join". It was ON DELETE
   * SET NULL, so a re-parse emptied every one — and the endpoint that joined
   * through it then reported no analyses and no cost over 196 that existed and
   * had been paid for. The column is gone; these rows are what an analysis
   * looks like with nothing but its derived key.
   */
  it('accepts a parsed key whose scene row is gone', async () => {
    await expect(
      analysis({ breakdown_key: `p:${'f0e1d2c3'.repeat(4)}` })(),
    ).resolves.toBeDefined();
  });

  it('accepts a merged scene: an m: key', async () => {
    await expect(analysis({ breakdown_key: 'm:deadbeef' })()).resolves.toBeDefined();
  });

  it('accepts an added scene: an a: key', async () => {
    await expect(analysis({ breakdown_key: 'a:7' })()).resolves.toBeDefined();
  });

  /* jsonb_typeof first, for the same reason as breakdown_operations.body. */
  it('rejects garments that are not an array', async () => {
    await expectCheckViolation(
      'scene_analyses_garments_is_array',
      analysis({ garments: sql.json({ character: 'WYN' } as never) }),
    );
  });

  it('accepts an empty garments array', async () => {
    await expect(analysis({ garments: sql.json([] as never) })()).resolves.toBeDefined();
  });

  it('rejects a confidence outside 0..1', async () => {
    await expectCheckViolation(
      'scene_analyses_confidence_range',
      analysis({ mood_tag: 'tense', mood_confidence: 1.5 }),
    );
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * Scenes — the measurement invariants
 * ──────────────────────────────────────────────────────────────────────────*/

describe('scenes: a length always carries its provenance', () => {
  let n = 100;
  const scene = (over: Record<string, unknown>) => () => {
    n += 1;
    return sql`
      insert into scenes ${sql({
      org_id: ORG,
      project_id: projectId,
      script_id: scriptId,
      scene_index: n,
      order_key: String(n),
      fingerprint: `fp-${n}`,
      slug_fingerprint: `sfp-${n}`,
      slug_occurrence: 0,
      slug: 'INT. ROOM - DAY',
      location_parts: ['ROOM'],
      body: 'b',
      boundary_rule_id: 'slug.intext.v1',
      ...over,
    } as never)}`;
  };

  // An estimate presented as a measurement is a day of shooting nobody costed,
  // so a length without its source must be impossible rather than discouraged.
  it('rejects eighths with no source', async () => {
    await expectCheckViolation(
      'scenes_eighths_needs_source',
      scene({ eighths: 8, eighths_source: null }),
    );
  });

  it('rejects a source with no eighths', async () => {
    await expectCheckViolation(
      'scenes_eighths_needs_source',
      scene({ eighths: null, eighths_source: 'measured' }),
    );
  });

  it('rejects an invented eighths source', async () => {
    await expectCheckViolation(
      'scenes_eighths_source_valid',
      scene({ eighths: 8, eighths_source: 'guessed' }),
    );
  });

  it('rejects zero eighths — every scene occupies at least one', async () => {
    await expectCheckViolation(
      'scenes_eighths_min',
      scene({ eighths: 0, eighths_source: 'measured' }),
    );
  });

  it('rejects an int_ext outside the five normalised values', async () => {
    await expectCheckViolation('scenes_int_ext_valid', scene({ int_ext: 'INSIDE' }));
  });

  it('rejects an unknown scene kind', async () => {
    await expectCheckViolation('scenes_kind_valid', scene({ scene_kind: 'flashback' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * Org scoping
 * ──────────────────────────────────────────────────────────────────────────*/

describe('rate_cards: the only table that holds money', () => {
  let v = 0;
  const card = (over: Record<string, unknown>) => () => {
    v += 1;
    return sql`insert into rate_cards ${sql({
      org_id: ORG, project_id: projectId, version: v, currency: 'INR',
      costume_principal: 6000, costume_supporting: 2500, costume_incidental: 800,
      principal_count: 3,
      buffer_bps: 1500, total_budget: 1000000, ...over,
    } as never)}`;
  };

  it('accepts a well-formed card', async () => {
    await expect(card({})()).resolves.toBeDefined();
  });

  // A guessed currency reads as authoritative. It must look like ISO 4217 or
  // not be stored at all.
  it('rejects a currency that is not three capitals', async () => {
    await expectCheckViolation('rate_cards_currency_shape', card({ currency: 'rupees' }));
  });

  it('rejects a negative rate — zero is legitimate, negative is a typo', async () => {
    await expectCheckViolation('rate_cards_rates_non_negative', card({ costume_supporting: -1 }));
  });

  /*
   * HOW MANY PRINCIPALS IS ENTERED, so it is a number a person can typo. Zero
   * is a real answer — no principals named, everyone recurring is supporting —
   * and negative is not an assignment anybody can read.
   */
  it('rejects a negative principal count', async () => {
    await expectCheckViolation(
      'rate_cards_principal_count_non_negative', card({ principal_count: -1 }),
    );
  });

  it('accepts zero principals, which means none are named', async () => {
    await expect(card({ principal_count: 0 })()).resolves.toBeDefined();
  });

  it('rejects a buffer over 100%', async () => {
    await expectCheckViolation('rate_cards_buffer_range', card({ buffer_bps: 10001 }));
  });

  it('rejects a negative total budget', async () => {
    await expectCheckViolation('rate_cards_total_budget_non_negative', card({ total_budget: -5 }));
  });

  it('rejects version 0 — versions are 1-based and dense', async () => {
    await expectCheckViolation('rate_cards_version_positive', card({ version: 0 }));
  });

  /*
   * A seeded card produces plausible figures nobody entered. That is only
   * tolerable while every surface can say whose figures they are, so the
   * provenance is a closed set rather than free text.
   */
  it('rejects a source outside user|seed', async () => {
    await expectCheckViolation('rate_cards_source_valid', card({ source: 'imported' }));
  });

  it('defaults to user — a card arriving through the API is somebody own figures', async () => {
    await expect(card({})()).resolves.toBeDefined();
    const [row] = await sql<{ source: string }[]>`
      select source from rate_cards where project_id = ${projectId}::uuid order by version desc limit 1`;
    expect(row?.source).toBe('user');
  });
});

describe('costume_looks: one outfit per span', () => {
  let n = 0;
  const look = (over: Record<string, unknown>) => () => {
    n += 1;
    return sql`insert into costume_looks ${sql({
      org_id: ORG, script_id: scriptId, costume_key: `c:WYN:${n}`, character: 'WYN',
      // A DERIVED key, because the column now refuses anything else. `s1` was
      // a row-id-shaped placeholder, which is the shape the constraint exists
      // to reject — the fixture was modelling the bug.
      scene_keys: sql.array(['p:fp-0']), items: sql.json([] as never), provider: 'openai',
      model: 'gpt-5-nano', prompt_version: 'look-v1', ...over,
    } as never)}`;
  };

  it('accepts a well-formed look', async () => {
    await expect(look({})()).resolves.toBeDefined();
  });

  // jsonb_typeof first, same NULL lesson as everywhere else in this file.
  it('rejects items that are not an array', async () => {
    await expectCheckViolation(
      'costume_looks_items_is_array', look({ items: sql.json({ item: 'coat' } as never) }),
    );
  });

  it('rejects an unknown status', async () => {
    await expectCheckViolation('costume_looks_status_valid', look({ status: 'maybe' }));
  });

  it('rejects a confidence outside 0..1', async () => {
    await expectCheckViolation('costume_looks_confidence_range', look({ confidence: 2 }));
  });

  // Truncation is REPORTED, so the count must be a real count.
  it('rejects a negative truncation count', async () => {
    await expectCheckViolation(
      'costume_looks_truncated_non_negative', look({ truncated_chars: -1 }),
    );
  });

  /*
   * A REFUSAL WITHOUT ITS REASON IS A COUNT, NOT AN ANSWER.
   *
   * Same jsonb_typeof-first shape as `items`: an object here would satisfy a
   * naive `violations ? 0` test and then break every reader expecting a list.
   */
  it('rejects violations that are not an array', async () => {
    await expectCheckViolation(
      'costume_looks_violations_is_array',
      look({ violations: sql.json({ code: 'outfit_joined_items' } as never) }),
    );
  });

  /*
   * A PAIR THAT CANNOT BE READ IS WORSE THAN A WRONG NUMBER.
   *
   * "refused 4 of 3" is not a bad measurement, it is one nobody can interpret,
   * and a panel showing it has no correct thing to say. The constraint is on
   * the RELATION between the two columns, which is the only place it can be.
   */
  it('rejects more refusals than draws', async () => {
    await expectCheckViolation(
      'costume_looks_refused_draws_in_range', look({ draws: 3, refused_draws: 4 }),
    );
  });

  it('rejects a negative refusal count', async () => {
    await expectCheckViolation(
      'costume_looks_refused_draws_in_range', look({ draws: 3, refused_draws: -1 }),
    );
  });

  it('rejects an answer that was never asked for', async () => {
    await expectCheckViolation('costume_looks_draws_positive', look({ draws: 0 }));
  });

  it('rejects more accepted draws than draws', async () => {
    await expectCheckViolation(
      'costume_looks_accepted_draws_in_range', look({ draws: 5, accepted_draws: 6 }),
    );
  });

  /*
   * AGREEMENT IS A RATIO AND MUST BE ONE. A value outside 0..1 is not a weak
   * measurement, it is an arithmetic error, and it would render as a confidence
   * of 340% next to somebody's budget.
   */
  it('rejects an agreement outside 0..1', async () => {
    await expectCheckViolation('costume_looks_agreement_range', look({ agreement: 1.5 }));
  });

  /*
   * NULL IS "NOT MEASURED", and it must pass. A look asked once has no
   * agreement — one draw agreeing with itself is not agreement — and storing
   * 1.0 there would claim the strongest possible evidence for the weakest case.
   */
  it('accepts a NULL agreement, which is what "asked once" means', async () => {
    await expect(look({ agreement: null })()).resolves.toBeDefined();
  });

  /*
   * ── SCENE KEYS ARE DERIVED, AND A ROW UUID CAN NEVER BE WRITTEN AGAIN ──
   *
   * This column held `scene.id`. A re-parse replaces every scene row, so after
   * one, 0 of 304 stored keys resolved to a scene — while `scene_analyses`,
   * keyed on `p:<fingerprint>`, came through the same re-parse at 194 of 194.
   *
   * It never errored. Every consumer does `.map(get).filter(defined)`, so an
   * unresolvable key is simply absent and a four-scene span silently becomes a
   * one-scene span. That is the reason the constraint is here rather than a
   * comment: the failure mode is a shorter prompt, not an exception.
   */
  it('accepts every derived prefix, and a marked unresolvable entry', async () => {
    await expect(look({
      scene_keys: sql.array(['p:abc123', 'm:def456', 'a:7', 'u:some-old-value']),
    })()).resolves.toBeDefined();
  });

  it('REJECTS a scene row uuid — the defect, refused at the table', async () => {
    await expectCheckViolation(
      'costume_looks_scene_keys_are_derived',
      look({ scene_keys: sql.array(['3f2504e0-4f89-41d3-9a0c-0305e82c3301']) }),
    );
  });

  it('REJECTS one bad entry among good ones', async () => {
    /*
     * The case a POSITIVE regex would pass. `~` means "matches somewhere", so
     * `'^[pmau]:'` over the joined array is satisfied by a single good element
     * in an array of bad ones. The constraint is written negatively for this
     * row specifically.
     */
    await expectCheckViolation(
      'costume_looks_scene_keys_are_derived',
      look({ scene_keys: sql.array(['p:abc123', '3f2504e0-4f89-41d3-9a0c-0305e82c3301']) }),
    );
  });

  it('REJECTS a NULL element, which array_to_string would have skipped', async () => {
    /*
     * `array_to_string` DROPS NULLs, so `{p:abc, NULL}` joins to `p:abc` and
     * passes the regex. `scene_keys` being NOT NULL says nothing about its
     * elements. The second conjunct is the only thing that refuses this row.
     */
    await expectCheckViolation(
      'costume_looks_scene_keys_are_derived',
      look({ scene_keys: sql.array(['p:abc123', null]) }),
    );
  });

  it('accepts an empty array, which a bare regex would have rejected', async () => {
    // The joined empty array is the empty string, where the negative lookahead
    // matches at position 0. A costume with no scenes is refused elsewhere and
    // this constraint does not relitigate it.
    await expect(look({ scene_keys: sql.array([]) })()).resolves.toBeDefined();
  });

  it('rejects draw_items that are not an array', async () => {
    await expectCheckViolation(
      'costume_looks_draw_items_is_array',
      look({ draw_items: sql.json({ item: 'coat' } as never) }),
    );
  });

  /*
   * ── WHY EACH DRAW WAS REFUSED ──
   *
   * `violations` holds the first draw's, and only when zero were accepted, so
   * on 91 stored looks it is `[]` while `refused_draws` sums to 47. The count
   * was kept and the cause was discarded. `draw_violations` is positional
   * against `draw_items`, which is the only reason entry i means anything.
   */
  it('rejects draw_violations that are not an array', async () => {
    await expectCheckViolation(
      'costume_looks_draw_violations_is_array',
      look({ draws: 1, draw_violations: sql.json({ code: 'x' } as never) }),
    );
  });

  it('rejects a violations array that does not have one entry per draw', async () => {
    /*
     * THE ARRAY IS POSITIONAL AND THAT IS THE WHOLE OF ITS MEANING. A length
     * that disagrees with `draws` means entry i no longer describes draw i,
     * and nothing downstream would notice — it would simply attribute one
     * draw's refusal to another.
     */
    await expectCheckViolation(
      'costume_looks_draw_violations_one_per_draw',
      look({ draws: 5, draw_violations: sql.json([[], []] as never) }),
    );
  });

  it('accepts one entry per draw, empty for the draws that passed', async () => {
    // An accepted draw contributes `[]` rather than being omitted. Compacting
    // the list is exactly how the positions would come apart.
    await expect(look({
      draws: 3,
      draw_violations: sql.json([[], [{ code: 'outfit_duplicate_item', field: 'items[1]', detail: 'x' }], []] as never),
    })()).resolves.toBeDefined();
  });

  it('accepts NULL, which means the row predates the column', async () => {
    /*
     * NOT BACKFILLED FROM A REPLAY. Replaying `checkLook` over `draw_items`
     * recovers the items-based violations and can never recover a
     * `currency_leak` in a draw's notes, because per-draw notes are not
     * stored. Storing that reconstruction here would make an items-only
     * figure indistinguishable from a real recording.
     */
    await expect(look({ draw_violations: null })()).resolves.toBeDefined();
  });

  it('defaults to an empty array, so a reader never meets NULL', async () => {
    n += 1;
    const key = `c:WYN:default:${n}`;
    await sql`insert into costume_looks ${sql({
      org_id: ORG, script_id: scriptId, costume_key: key, character: 'WYN',
      // A DERIVED key, because the column now refuses anything else. `s1` was
      // a row-id-shaped placeholder, which is the shape the constraint exists
      // to reject — the fixture was modelling the bug.
      scene_keys: sql.array(['p:fp-0']), items: sql.json([] as never), provider: 'openai',
      model: 'gpt-5-nano', prompt_version: 'look-v1',
    } as never)}`;
    const [row] = await sql<{ violations: unknown[] }[]>`
      select violations from costume_looks where costume_key = ${key}`;
    expect(row?.violations).toEqual([]);
  });
});

/**
 * THE ELEMENT VOCABULARY IS DATA, and the constraints protect the shape rather
 * than the membership.
 *
 * Thirteen categories exist in the industry and one is enabled. A CHECK on the
 * LIST would make the fourteenth a migration, which is the wrong unit of change
 * for something whose membership is somebody else's decision.
 */
describe('element_categories: a vocabulary, not an enum', () => {
  let n = 0;
  const category = (over: Record<string, unknown>) => () => {
    n += 1;
    return sql`insert into element_categories ${sql({
      key: `test_${n}`, label: 'Test', description: 'A test row.', sort: 900 + n, ...over,
    } as never)}`;
  };

  it('accepts a well-formed category', async () => {
    await expect(category({})()).resolves.toBeDefined();
  });

  /*
   * The key is a stable identifier an operation body stores. Allowing spaces or
   * capitals would make `Set Dressing` and `set_dressing` two categories that
   * render identically, and a tag written against one would not count under the
   * other.
   */
  it('rejects a key that is not a lower_snake identifier', async () => {
    await expectCheckViolation('element_categories_key_shape', category({ key: 'Set Dressing' }));
  });

  // Digits are allowed: `vfx_2d` is a category somebody will want.
  it('accepts a digit in a key', async () => {
    await expect(category({ key: `test_vfx_2d_${n}` })()).resolves.toBeDefined();
  });

  it('rejects a non-positive sort', async () => {
    await expectCheckViolation('element_categories_sort_positive', category({ sort: 0 }));
  });

  // Unbuilt categories are VISIBLE AND UNSELECTABLE, the same rule the sidebar
  // follows for unbuilt pages. Nothing pretends to work.
  it('ships thirteen categories with exactly one enabled', async () => {
    const [row] = await sql<{ total: string; on: string }[]>`
      select count(*)::text as total,
             count(*) filter (where enabled)::text as on
      from element_categories where key !~ '^test_'`;
    expect(row?.total).toBe('13');
    expect(row?.on).toBe('1');
  });

  it('the enabled one is music', async () => {
    const [row] = await sql<{ key: string }[]>`
      select key from element_categories where enabled and key !~ '^test_'`;
    expect(row?.key).toBe('music');
  });
});

/*
 * 0078 · deletion_audit — PROPOSAL. The record of a delete, append-only.
 *
 * Every refusal below is an INSERT of the offending row watched for 23514
 * NAMING the constraint. The privilege tests connect AS costume_app: the
 * append-only promise in 0009 and 0023 was made by GRANT and never held
 * (0001's default privileges had already given the role everything), so this
 * is the test that would have caught that, applied to all three tables.
 */
describe('0078 · deletion_audit refuses what it exists to refuse', () => {
  const base = () => ({
    org: ORG, kind: 'script', target: '99999999-9999-4999-8999-999999999999',
    label: 'proof.pdf', removed: { scenes: 3 }, deleted: 1, kept: 0,
  });

  it('accepts a complete row, so the refusals below are not vacuous', async () => {
    const b = base();
    const [row] = await sql<{ id: string }[]>`
      insert into deletion_audit
        (org_id, kind, target_id, project_id, target_label, rows_removed,
         objects_deleted, objects_kept, reason, created_by)
      values (${b.org}, ${b.kind}, ${b.target}, ${projectId}, ${b.label}, ${sql.json(b.removed)},
              ${b.deleted}, ${b.kept}, null, ${userId})
      returning id`;
    expect(row?.id).toBeDefined();
  });

  it('kind outside the vocabulary is refused by name', async () => {
    const b = base();
    await expectCheckViolation('deletion_audit_kind_valid', () => sql`
      insert into deletion_audit
        (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept, created_by)
      values (${b.org}, 'project', ${b.target}, ${b.label}, ${sql.json(b.removed)}, 0, 0, ${userId})`);
  });

  it('a blank label is refused by name', async () => {
    const b = base();
    await expectCheckViolation('deletion_audit_label_usable', () => sql`
      insert into deletion_audit
        (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept, created_by)
      values (${b.org}, ${b.kind}, ${b.target}, '   ', ${sql.json(b.removed)}, 0, 0, ${userId})`);
  });

  it('rows_removed that is not an object is refused by name', async () => {
    const b = base();
    await expectCheckViolation('deletion_audit_rows_removed_is_object', () => sql`
      insert into deletion_audit
        (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept, created_by)
      values (${b.org}, ${b.kind}, ${b.target}, ${b.label}, '[3]'::jsonb, 0, 0, ${userId})`);
  });

  it('a negative object count is refused by name', async () => {
    const b = base();
    await expectCheckViolation('deletion_audit_objects_non_negative', () => sql`
      insert into deletion_audit
        (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept, created_by)
      values (${b.org}, ${b.kind}, ${b.target}, ${b.label}, ${sql.json(b.removed)}, -1, 0, ${userId})`);
  });

  it('an empty reason is refused by name — NULL is the way to say none', async () => {
    const b = base();
    await expectCheckViolation('deletion_audit_reason_usable', () => sql`
      insert into deletion_audit
        (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept,
         reason, created_by)
      values (${b.org}, ${b.kind}, ${b.target}, ${b.label}, ${sql.json(b.removed)}, 0, 0, '  ', ${userId})`);
  });

  it('a row with no author is refused — created_by is NOT NULL', async () => {
    const b = base();
    let caught: { code?: string; column_name?: string } | undefined;
    try {
      await sql`
        insert into deletion_audit
          (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept)
        values (${b.org}, ${b.kind}, ${b.target}, ${b.label}, ${sql.json(b.removed)}, 0, 0)`;
    } catch (error) {
      caught = error as { code?: string; column_name?: string };
    }
    expect(caught?.code).toBe('23502');
    expect(caught?.column_name).toBe('created_by');
  });

  describe('append-only is a REVOKE, and it holds for the app role', () => {
    let app: postgres.Sql;
    beforeAll(async () => {
      app = postgres(APP_URL, { max: 1, onnotice: () => {} });
      await app`select set_config('app.current_org', ${ORG}, false)`;
    });
    afterAll(async () => { await app?.end({ timeout: 5 }); });

    const expectDenied = async (run: () => Promise<unknown>, what: string): Promise<void> => {
      let caught: { code?: string; message?: string } | undefined;
      try { await run(); } catch (error) { caught = error as { code?: string; message?: string }; }
      expect(caught, `${what} was ALLOWED for costume_app`).toBeDefined();
      expect(caught?.code, `${what}: expected 42501, got ${caught?.code}: ${caught?.message}`).toBe('42501');
    };

    it('costume_app can INSERT an audit row (the one write the table is for)', async () => {
      const [row] = await app<{ id: string }[]>`
        insert into deletion_audit
          (org_id, kind, target_id, target_label, rows_removed, objects_deleted, objects_kept, created_by)
        values (${ORG}, 'script', '99999999-9999-4999-8999-999999999998', 'as-app.pdf',
                '{}'::jsonb, 0, 0, ${userId})
        returning id`;
      expect(row?.id).toBeDefined();
    });

    it('costume_app cannot UPDATE or DELETE deletion_audit', async () => {
      await expectDenied(() => app`update deletion_audit set reason = 'edited'`, 'UPDATE deletion_audit');
      await expectDenied(() => app`delete from deletion_audit`, 'DELETE deletion_audit');
    });

    /*
     * The two tables whose 0009 / 0023 headers promise append-only. Before
     * 0078 both statements below returned a row count, not an error.
     */
    it('costume_app cannot UPDATE or DELETE breakdown_operations', async () => {
      await expectDenied(() => app`update breakdown_operations set seq = seq`, 'UPDATE breakdown_operations');
      await expectDenied(() => app`delete from breakdown_operations`, 'DELETE breakdown_operations');
    });

    it('costume_app cannot UPDATE or DELETE script_parse_events', async () => {
      await expectDenied(() => app`update script_parse_events set kind = kind`, 'UPDATE script_parse_events');
      await expectDenied(() => app`delete from script_parse_events`, 'DELETE script_parse_events');
    });
  });
});

describe('org scoping is not a CHECK, and that is why it has no hole', () => {
  it('orgs.org_id must equal the id it points at', async () => {
    await expectCheckViolation('orgs_org_id_is_self', () => sql`
      insert into orgs (id, org_id, name)
      values ('44444444-4444-4444-8444-444444444444',
              '55555555-5555-4555-8555-555555555555', 'Mismatched')`);
  });

  /*
   * 0077 · orgs.source — the per-org demo marker.
   *
   * A pg_constraint lookup would pass against a constraint that exists and
   * never fires. This inserts the row the constraint exists to refuse and
   * watches 23514 come back NAMING orgs_source_valid; the same shape found the
   * swatch-hex hole the day it was written.
   */
  it('orgs.source is refused outside user|seed|demo', async () => {
    await expectCheckViolation('orgs_source_valid', () => sql`
      insert into orgs (id, org_id, name, source)
      values ('66666666-6666-4666-8666-666666666666',
              '66666666-6666-4666-8666-666666666666', 'Imported Co', 'imported')`);
  });

  it('orgs.source defaults to user — an org nobody marked is a real one', async () => {
    const [row] = await sql<{ source: string }[]>`select source from orgs where id = ${ORG}::uuid`;
    expect(row?.source).toBe('user');
  });

  it('orgs.source accepts demo — the value the seed writes', async () => {
    await sql`
      insert into orgs (id, org_id, name, source)
      values ('77777777-7777-4777-8777-777777777777',
              '77777777-7777-4777-8777-777777777777', 'Sample Co', 'demo')`;
    const [row] = await sql<{ source: string }[]>`
      select source from orgs where id = '77777777-7777-4777-8777-777777777777'::uuid`;
    expect(row?.source).toBe('demo');
  });

  /**
   * RLS AND CHECK DISAGREE ABOUT UNKNOWN, IN OPPOSITE DIRECTIONS.
   *
   * A CHECK permits a row whose expression is UNKNOWN. An RLS policy DENIES a
   * row whose expression is not TRUE. So the isolation guarantee does not have
   * the failure this file documents — and `app.current_org()` raises rather
   * than returning NULL when the context is unset, so the predicate cannot go
   * unknown in the first place. Both facts are asserted rather than assumed.
   */
  it('the org function RAISES when unset — it never yields NULL', async () => {
    const bare = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await expect(bare`select app.current_org()`).rejects.toThrow(/organisation context/i);
    } finally {
      await bare.end({ timeout: 5 });
    }
  });

  it('every org_id column is NOT NULL, so no policy predicate can go unknown', async () => {
    // Tables only. A view (0128's org_usage) has no policy of its own — its rows
    // come through its tables' policies — and Postgres reports every view
    // column as nullable whatever it holds.
    const nullable = await sql<{ table_name: string }[]>`
      select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'org_id' and c.is_nullable = 'YES' and t.table_type = 'BASE TABLE'`;
    expect(nullable.map((r) => r.table_name)).toEqual([]);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0034 — specified is the script's, chosen is ours
 * ──────────────────────────────────────────────────────────────────────────*/

describe('attribute_vocabulary: a term never arrives by accident', () => {
  let v = 0;
  const term = (over: Record<string, unknown> = {}) => () => {
    v += 1;
    return sql`insert into attribute_vocabulary ${sql({
      org_id: ORG, word: `word${v}`, kind: 'colour', added_by: userId, source: 'designer',
      ...over,
    } as never)}`;
  };

  it('accepts a well-formed term', async () => {
    await expect(term()()).resolves.toBeDefined();
  });

  it('rejects a kind outside the six', async () => {
    await expectCheckViolation('attribute_vocabulary_kind_valid', term({ kind: 'vibe' }));
  });

  it('rejects a source outside seed|designer', async () => {
    // The two are different facts and neither is inferable from `added_by`
    // happening to be a service account.
    await expectCheckViolation('attribute_vocabulary_source_valid', term({ source: 'model' }));
  });

  it('rejects a term with a space, which could never be matched', async () => {
    /*
     * The matcher splits on anything that is not a letter, digit or intra-word
     * hyphen. A multi-word term would sit in the vocabulary looking available
     * and never match anything — offered, unusable, and silent about it.
     */
    await expectCheckViolation('attribute_vocabulary_word_shape', term({ word: 'oxblood red' }));
  });

  /*
   * ── 0045: THE ONE EXEMPTION, AND ITS THREE FENCES ──
   *
   * A condition STATE NAME is compared whole against `state_name`, never
   * tokenised, so the reason above does not reach it — and the old rule made
   * `blood stage one` unrepresentable. The exemption is narrow, and each fence
   * is watched refusing a row rather than read off the DDL.
   */
  it('admits a phrase as an unchoosable condition name', async () => {
    await expect(term({
      word: 'blood stage one', kind: 'condition', choosable: false,
    })()).resolves.toBeDefined();
  });

  it('refuses a phrase that is choosable — a prompt scan cannot check one', async () => {
    await expectCheckViolation('attribute_vocabulary_word_shape', term({
      word: 'blood stage two', kind: 'condition', choosable: true,
    }));
  });

  it('refuses a phrase under a kind that IS matched a token at a time', async () => {
    await expectCheckViolation('attribute_vocabulary_word_shape', term({
      word: 'dusty rose', kind: 'colour', choosable: false,
    }));
  });

  it('refuses a five-word phrase — that is a description, not a name', async () => {
    await expectCheckViolation('attribute_vocabulary_word_shape', term({
      word: 'blood stage one after the fight', kind: 'condition', choosable: false,
    }));
  });

  it('refuses punctuation inside a phrase, so two people write it one way', async () => {
    await expectCheckViolation('attribute_vocabulary_word_shape', term({
      word: 'blood, stage one', kind: 'condition', choosable: false,
    }));
  });

  it('rejects an uppercase term, because matching is lowercase', async () => {
    await expectCheckViolation('attribute_vocabulary_word_shape', term({ word: 'Oxblood' }));
  });

  it('accepts a hyphenated term — off-white and knee-length are single words', async () => {
    await expect(term({ word: 'oxblood-dark' })()).resolves.toBeDefined();
  });
});

describe('garment_choices: a decision, and who made it', () => {
  let c = 0;
  const choice = (over: Record<string, unknown> = {}) => () => {
    c += 1;
    return sql`insert into garment_choices ${sql({
      org_id: ORG, script_id: scriptId,
      // Anchored on where the change begins (0064), never on the span's extent.
      change_key: `c:CH:p:${'0'.repeat(4)}${c}`, aggregation_key: 'shirt',
      chosen: sql.json([{ kind: 'colour', word: 'cream' }] as never),
      chosen_source: 'proposed', state: 'chosen',
      ...over,
    } as never)}`;
  };

  it('accepts a well-formed choice', async () => {
    await expect(choice()()).resolves.toBeDefined();
  });

  /*
   * ── THE KEY SHAPE, WATCHED REJECTING EACH THING IT EXISTS TO REFUSE ──
   *
   * 0064 moved this table off the span-extent hash because splitting a span
   * destroyed the designer's choices — measured at 3 rows on one split, with
   * no error anywhere. The constraint is what stops a future writer putting an
   * extent hash or a row uuid back, and each shape gets its own assertion
   * because "something threw" would pass on a typo in the column list.
   */
  it('rejects a SPAN HASH — the key shape this table was moved off', async () => {
    await expectCheckViolation(
      'garment_choices_change_key_is_anchored',
      choice({ change_key: 'c:CH:1cb34db62f6a' }),
    );
  });

  it('rejects a SCENE ROW UUID, the 0021/0032 failure one table over', async () => {
    await expectCheckViolation(
      'garment_choices_change_key_is_anchored',
      choice({ change_key: 'c:CH:98fe6915-692e-4e94-ac56-0ee24ece0954' }),
    );
  });

  it('rejects an anchor with no derived-key prefix', async () => {
    await expectCheckViolation(
      'garment_choices_change_key_is_anchored',
      choice({ change_key: 'c:CH:abc123' }),
    );
  });

  it('accepts every derived scene-key kind — parsed, merged and added', async () => {
    for (const kind of ['p', 'm', 'a']) {
      await expect(
        choice({ change_key: `c:CH:${kind}:9f8e7d6c5b4a` })(),
        `a ${kind}: anchor must be accepted`,
      ).resolves.toBeDefined();
    }
  });

  it('accepts NOT YET PROPOSED — no value, no source', async () => {
    // NULL is nobody has been here. Distinct from `[]`, below.
    await expect(choice({ chosen: null, chosen_source: null })()).resolves.toBeDefined();
  });

  it('accepts CLEARED — an empty array with a source', async () => {
    /*
     * A designer looked and removed everything. Both render no attribute block
     * and they are different facts about who has been here, which is why the
     * schema holds both.
     */
    await expect(choice({ chosen: sql.json([] as never) })()).resolves.toBeDefined();
  });

  it('REJECTS a value with no source — a decision whose author is unknown', async () => {
    await expectCheckViolation(
      'garment_choices_source_matches_chosen', choice({ chosen_source: null }),
    );
  });

  it('REJECTS a source with no value, which describes nothing', async () => {
    await expectCheckViolation(
      'garment_choices_source_matches_chosen', choice({ chosen: null }),
    );
  });

  it('rejects a source outside proposed|user_edited', async () => {
    await expectCheckViolation(
      'garment_choices_source_valid', choice({ chosen_source: 'guessed' }),
    );
  });

  it('rejects a chosen value that is not an array', async () => {
    await expectCheckViolation(
      'garment_choices_chosen_is_array',
      choice({ chosen: sql.json({ kind: 'colour' } as never) }),
    );
  });

  it('rejects an unknown state', async () => {
    // A reason is supplied because any state other than `chosen` now requires
    // one — without it the row trips the neighbouring constraint first and
    // this test passes while proving nothing about the one it names.
    await expectCheckViolation('garment_choices_state_valid', choice({
      state: 'maybe', reason: 'because', chosen: null, chosen_source: null,
    }));
  });

  it('REJECTS not_applicable with no reason — the state without it is a shrug', async () => {
    /*
     * "This entry names more than one garment" is a finding a designer can act
     * on. The bare state is not.
     */
    await expectCheckViolation('garment_choices_reason_matches_state', choice({
      state: 'not_applicable', chosen: null, chosen_source: null, reason: null,
    }));
  });

  it('REJECTS a reason on a normal choice', async () => {
    await expectCheckViolation(
      'garment_choices_reason_matches_state', choice({ reason: 'because' }),
    );
  });

  it('REJECTS not_applicable that also carries a chosen value', async () => {
    // A record claiming an attribute for a garment it has just said cannot
    // hold one.
    await expectCheckViolation('garment_choices_valueless_states_have_no_value', choice({
      state: 'not_applicable', reason: 'more than one garment',
    }));
  });

  it('REJECTS an empty-batch row that carries a value', async () => {
    // `proposal_empty` means nothing was chosen for anything in that call. A
    // value on it would be a record contradicting its own state.
    await expectCheckViolation('garment_choices_valueless_states_have_no_value', choice({
      state: 'proposal_empty', reason: 'the model chose nothing',
    }));
  });

  it('accepts an empty-batch row with no value and a reason', async () => {
    await expect(choice({
      state: 'proposal_empty', reason: 'the model chose nothing for any garment',
      chosen: null, chosen_source: null, repairs: 0,
    })()).resolves.toBeDefined();
  });

  /*
   * ── A REJECTED PROPOSAL KEEPS ITS USABLE HALF ──
   *
   * `proposal_rejected` deliberately does NOT forbid a value. The model asks
   * for `wool` and `chartreuse`; we hold one. Throwing `wool` away because its
   * neighbour failed would be a new silent partial inside the mechanism built
   * to end silent partials.
   */
  it('accepts a rejected proposal that kept part of its answer', async () => {
    await expect(choice({
      state: 'proposal_rejected', reason: 'the model asked for colour:chartreuse',
      chosen_source: 'proposed', repairs: 2,
    })()).resolves.toBeDefined();
  });

  it('REJECTS a rejected proposal with no reason — nobody could act on it', async () => {
    await expectCheckViolation('garment_choices_reason_matches_state', choice({
      state: 'proposal_rejected', reason: null,
    }));
  });

  it('rejects more repairs than the cap allows', async () => {
    /*
     * The cap is 2 and the column holds it. A row saying 5 means a caller
     * looped past the cap, and the RATE is the finding the cap exists for —
     * a retry loop that hides its own rate turns "the prompt is wrong" into
     * "the feature is slow".
     */
    await expectCheckViolation('garment_choices_repairs_in_range', choice({ repairs: 5 }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0037 — the production's colours, and why each one is there
 * ──────────────────────────────────────────────────────────────────────────*/

describe('palette_colours: a colour, and the reason it is in the palette', () => {
  let paletteId = '';
  let p = 0;

  const colour = (over: Record<string, unknown> = {}) => () => {
    p += 1;
    return sql`insert into palette_colours ${sql({
      org_id: ORG, palette_id: paletteId, word: `word${p}`, hex: '#112233',
      role: 'key', reason: 'because the precinct is blue', sort: p,
      ...over,
    } as never)}`;
  };

  beforeAll(async () => {
    const [row] = await sql<{ id: string }[]>`
      insert into palettes (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Test palette', ${userId}::uuid)
      returning id::text`;
    paletteId = row?.id ?? '';
  });

  it('accepts a well-formed colour', async () => {
    await expect(colour()()).resolves.toBeDefined();
  });

  it('accepts a colour with no hex — a script-derived palette has no swatches', async () => {
    // The hex is display only. A palette proposed from the script's own
    // colours has words with nothing behind them, and that is complete.
    await expect(colour({ hex: null })()).resolves.toBeDefined();
  });

  it('REJECTS a blank reason, which NOT NULL alone would have allowed', async () => {
    /*
     * The load-bearing constraint. The craft holds that WHY a colour was chosen
     * carries more than which, and `''` is how a required field becomes
     * optional in practice — the same shape as a CHECK satisfied by UNKNOWN,
     * arriving through a different door.
     */
    await expectCheckViolation('palette_colours_reason_not_blank', colour({ reason: '   ' }));
  });

  it('rejects a role outside key|neutral', async () => {
    await expectCheckViolation('palette_colours_role_valid', colour({ role: 'accent' }));
  });

  it('rejects a word that could never be matched', async () => {
    // A palette colour IS a vocabulary word, so it must be matchable as one.
    await expectCheckViolation('palette_colours_word_shape', colour({ word: 'Oxblood Red' }));
  });

  it('rejects a malformed hex', async () => {
    await expectCheckViolation('palette_colours_hex_shape', colour({ hex: 'blue' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * character_measurements — a body, in centimetres
 * ──────────────────────────────────────────────────────────────────────────*/

describe('character_measurements: eleven columns, all NULL-tolerant on purpose', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { preferred_unit: 'cm', height_cm: 180, chest_cm: null, ...over };
    return sql`
      insert into character_measurements (org_id, project_id, character_id, preferred_unit, height_cm, chest_cm)
      values (${ORG}, ${projectId}, ${characterId}, ${row.preferred_unit as string},
              ${row.height_cm as number | null}, ${row.chest_cm as number | null})`;
  };

  it('accepts a row with most fields left NULL', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** `preferred_unit` is NOT NULL with a default, so `IN (...)` is never UNKNOWN. */
  it('rejects a unit outside cm|in', async () => {
    await expectCheckViolation('character_measurements_unit_valid', insert({ preferred_unit: 'ft' }));
  });

  /**
   * Every one of the eleven disjuncts is written `col IS NULL OR col >= 0` —
   * total regardless of whether the column holds a value, because `IS NULL`
   * itself never yields UNKNOWN. A negative value on a column left NULL in
   * every other test proves the one under test is the one that fires.
   */
  it('rejects a negative height', async () => {
    await expectCheckViolation('character_measurements_nonnegative', insert({ height_cm: -1 }));
  });

  it('rejects a negative value on a column every other test leaves NULL', async () => {
    await expectCheckViolation('character_measurements_nonnegative', insert({ chest_cm: -0.1 }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0091 — performers and families: sizes that outlive one production
 * ──────────────────────────────────────────────────────────────────────────*/

describe('performers and families (0091): a person, their saved sizes, their family', () => {
  let performerId = '';
  let castCharacterId = '';

  beforeAll(async () => {
    const [p] = await sql<{ id: string }[]>`
      insert into performers (org_id, name, created_by)
      values (${ORG}, 'Asha Rao', ${userId}) returning id`;
    performerId = p?.id ?? '';
    // A character of its own: character_measurements is unique per character,
    // and the block above has already used the shared one.
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${projectId}, 'THE PILOT', 'The Pilot') returning id`;
    castCharacterId = c?.id ?? '';
  });

  const performer = (over: Record<string, unknown> = {}) => () => {
    const r = { name: 'Dev Malhotra', notes: null, ...over };
    return sql`
      insert into performers (org_id, name, notes, created_by)
      values (${ORG}, ${r.name as string}, ${r.notes as string | null}, ${userId})`;
  };

  it('accepts a performer known only by name', async () => {
    await expect(performer()()).resolves.toBeDefined();
  });

  it('refuses a blank name', async () => {
    await expectCheckViolation('performers_name_usable', performer({ name: '   ' }));
  });

  it('refuses notes that are only whitespace', async () => {
    await expectCheckViolation('performers_notes_usable', performer({ notes: '  ' }));
  });

  const sizes = (over: Record<string, unknown> = {}) => () => {
    const r = { preferred_unit: 'cm', chest_cm: null, notes: null, ...over };
    return sql`
      insert into performer_measurements
        (performer_id, org_id, preferred_unit, height_cm, chest_cm, notes, updated_by)
      values
        (${performerId}, ${ORG}, ${r.preferred_unit as string}, 172,
         ${r.chest_cm as number | null}, ${r.notes as string | null}, ${userId})`;
  };

  it('refuses a unit outside cm|in', async () => {
    await expectCheckViolation('performer_measurements_unit_valid', sizes({ preferred_unit: 'mm' }));
  });

  /** Every leaf is `col is null or col >= 0`; chest is NULL in the accepted row. */
  it('refuses a negative value on a column the accepted row leaves NULL', async () => {
    await expectCheckViolation('performer_measurements_nonnegative', sizes({ chest_cm: -0.5 }));
  });

  it('refuses notes longer than 2000 characters', async () => {
    await expectCheckViolation('performer_measurements_notes_short',
      sizes({ notes: 'x'.repeat(2001) }));
  });

  it('accepts saved sizes with most fields left NULL', async () => {
    await expect(sizes()()).resolves.toBeDefined();
  });

  const family = (over: Record<string, unknown> = {}) => () => {
    const r = { name: 'Background pool A', description: null, ...over };
    return sql`
      insert into performer_groups (org_id, name, description, created_by)
      values (${ORG}, ${r.name as string}, ${r.description as string | null}, ${userId})`;
  };

  it('accepts a family', async () => {
    await expect(family()()).resolves.toBeDefined();
  });

  it('refuses a family with a blank name', async () => {
    await expectCheckViolation('performer_groups_name_usable', family({ name: ' ' }));
  });

  it('refuses a description that is only whitespace', async () => {
    await expectCheckViolation('performer_groups_description_usable',
      family({ name: 'Regular ensemble', description: '   ' }));
  });

  /**
   * Two families one letter-case apart are one family to the person choosing
   * between them. Refused by the unique index, named, not by a CHECK.
   */
  it('refuses a second family whose name differs only in case and spacing', async () => {
    let caught: unknown;
    try {
      await family({ name: '  background POOL a ' })();
    } catch (error) {
      caught = error;
    }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'the duplicate family was ACCEPTED').toBe('23505');
    expect(e?.constraint_name).toBe('performer_groups_name_unique');
  });

  /** A copied size names a source only together with the moment it was copied. */
  it('refuses a copy source with no date', async () => {
    await expectCheckViolation('character_measurements_copy_is_dated', () => sql`
      insert into character_measurements
        (org_id, project_id, character_id, copied_from_performer_id, copied_at)
      values (${ORG}, ${projectId}, ${castCharacterId}, ${performerId}, null)`);
  });

  /**
   * The other direction is admitted ON PURPOSE: deleting a performer empties
   * the source through the FK, and the measurements stay with their date.
   */
  it('admits a copy date whose source has since been removed', async () => {
    await expect(sql`
      insert into character_measurements
        (org_id, project_id, character_id, copied_from_performer_id, copied_at)
      values (${ORG}, ${projectId}, ${castCharacterId}, null, now())`).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0092 — the budget plan: line items per costume, and the plan's settings
 * ──────────────────────────────────────────────────────────────────────────*/

describe('budget_plans and budget_lines (0092): an estimate a person typed, per costume', () => {
  const plan = (over: Record<string, unknown> = {}) => () => {
    const r = {
      currency: 'INR', wastage_bps: 500, contingency_bps: 1000, tax_bps: 500,
      locked_at: null, locked_by: null, ...over,
    };
    return sql`
      insert into budget_plans
        (script_id, org_id, currency, wastage_bps, contingency_bps, tax_bps,
         locked_at, locked_by, updated_by)
      values
        (${scriptId}, ${ORG}, ${r.currency as string}, ${r.wastage_bps as number},
         ${r.contingency_bps as number}, ${r.tax_bps as number},
         ${r.locked_at as string | null}, ${r.locked_by as string | null}, ${userId})`;
  };

  it('refuses a currency that is not a three-letter code', async () => {
    await expectCheckViolation('budget_plans_currency_shape', plan({ currency: 'rupees' }));
  });

  it('refuses a buffer above 50%', async () => {
    await expectCheckViolation('budget_plans_buffers_in_range', plan({ tax_bps: 5001 }));
  });

  it('refuses a negative buffer', async () => {
    await expectCheckViolation('budget_plans_buffers_in_range', plan({ wastage_bps: -1 }));
  });

  /** A lock is something a PERSON did: both halves or neither. */
  it('refuses a lock nobody signed', async () => {
    await expectCheckViolation('budget_plans_lock_is_attributed',
      plan({ locked_at: '2026-11-06T00:00:00Z', locked_by: null }));
  });

  it('refuses a signature on a plan nobody locked', async () => {
    await expectCheckViolation('budget_plans_lock_is_attributed', plan({ locked_by: userId }));
  });

  it('accepts a plan with buffers and no lock', async () => {
    await expect(plan()()).resolves.toBeDefined();
  });

  const line = (over: Record<string, unknown> = {}) => () => {
    const r = {
      change_key: 'c:THE CAPTAIN:p:0123456789abcdef0123456789abcdef',
      category: 'material', description: 'Handloom cotton, off-white', supplier: null,
      quantity: 4.5, unit: 'm', unit_rate_minor: 120000, currency: 'INR', note: null,
      ...over,
    };
    return sql`
      insert into budget_lines
        (org_id, script_id, change_key, category, description, supplier,
         quantity, unit, unit_rate_minor, currency, note, created_by)
      values
        (${ORG}, ${scriptId}, ${r.change_key as string}, ${r.category as string},
         ${r.description as string}, ${r.supplier as string | null}, ${r.quantity as number},
         ${r.unit as string}, ${r.unit_rate_minor as number}, ${r.currency as string},
         ${r.note as string | null}, ${userId})`;
  };

  it('accepts a real line', async () => {
    await expect(line()()).resolves.toBeDefined();
  });

  /** A scenes row uuid is what a careless writer would store; it is refused. */
  it('refuses an anchor that is a row uuid rather than a derived key', async () => {
    await expectCheckViolation('budget_lines_change_key_is_anchored',
      line({ change_key: sceneId }));
  });

  it('refuses a category outside the four', async () => {
    await expectCheckViolation('budget_lines_category_valid', line({ category: 'catering' }));
  });

  it('refuses a blank description', async () => {
    await expectCheckViolation('budget_lines_description_usable', line({ description: '  ' }));
  });

  it('refuses a supplier that is only whitespace', async () => {
    await expectCheckViolation('budget_lines_supplier_usable', line({ supplier: '   ' }));
  });

  it('refuses a quantity of zero', async () => {
    await expectCheckViolation('budget_lines_quantity_positive', line({ quantity: 0 }));
  });

  it('refuses a unit outside the list', async () => {
    await expectCheckViolation('budget_lines_unit_valid', line({ unit: 'bolt' }));
  });

  it('refuses a negative rate', async () => {
    await expectCheckViolation('budget_lines_rate_non_negative', line({ unit_rate_minor: -1 }));
  });

  it('refuses a currency that is not a three-letter code', async () => {
    await expectCheckViolation('budget_lines_currency_shape', line({ currency: 'Rs' }));
  });

  it('refuses a note that is only whitespace', async () => {
    await expectCheckViolation('budget_lines_note_usable', line({ note: ' ' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * costumes — one row per look
 * ──────────────────────────────────────────────────────────────────────────*/

describe('costumes: draft or approved, nothing else', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { name: 'Interrogation look', status: 'draft', ...over };
    return sql`
      insert into costumes (org_id, project_id, character_id, name, status)
      values (${ORG}, ${projectId}, ${characterId}, ${row.name as string}, ${row.status as string})`;
  };

  it('accepts draft and approved', async () => {
    await expect(insert({ status: 'draft' })()).resolves.toBeDefined();
    await expect(insert({ status: 'approved' })()).resolves.toBeDefined();
  });

  /** `status` is NOT NULL with a default, so `IN (...)` is never UNKNOWN. */
  it('rejects a status outside draft|approved', async () => {
    await expectCheckViolation('costumes_status_valid', insert({ status: 'locked' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * measurement_specifications — a size chart for one garment
 *
 * `sizes_nonempty` and `base_in_sizes` are the two constraints 0055 fixed:
 * `array_length` of an empty array is NULL, not 0, so `> 0` on it was UNKNOWN
 * — satisfied — and `x = ANY(arr)` with a NULL element present is UNKNOWN
 * rather than FALSE when nothing matches. Both are audited here against the
 * FIXED definitions; the tests below are what would have failed against 0049's
 * originals.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('measurement_specifications: the size chart, and the base it grades from', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      name: 'Field jacket', size_labels: ['S', 'M', 'L'], base_size_label: 'M',
      preferred_unit: 'cm', sketch_scale_cm_per_unit: 10, section: null,
      simulation_body_kind: null, status: 'draft',
      garment_type: null, fit_profile: 'regular', scene_key: null,
      ...over,
    };
    return sql`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label, preferred_unit,
         sketch_scale_cm_per_unit, section, simulation_body_kind, status,
         garment_type, fit_profile, scene_key)
      values (${ORG}, ${projectId}, ${row.name as string},
              ${sql.array(row.size_labels as (string | null)[])},
              ${row.base_size_label as string}, ${row.preferred_unit as string},
              ${row.sketch_scale_cm_per_unit as number}, ${row.section as string | null},
              ${row.simulation_body_kind as string | null}, ${row.status as string},
              ${row.garment_type as string | null}, ${row.fit_profile as string},
              ${row.scene_key as string | null})`;
  };

  it('accepts a well-formed size chart', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN. */
  it('rejects a unit outside cm|in', async () => {
    await expectCheckViolation('measurement_specifications_unit_valid', insert({ preferred_unit: 'ft' }));
  });

  /**
   * `sizes_nonempty`'s OWN HOLE cannot be isolated through a live insert on
   * THIS table: `x = ANY(empty_array)` is FALSE, never UNKNOWN — an empty OR
   * is FALSE by identity, with no element to go UNKNOWN over — so
   * `base_in_sizes` independently refuses every empty-array row already, and
   * Postgres reports whichever constraint it evaluates first. That is
   * `base_in_sizes` here, so this test names it truthfully rather than the
   * constraint the test's title would suggest.
   *
   * `sizes_nonempty`'s fix stands on its own regardless: the expression below
   * proves the predicate itself, independent of `base_in_sizes`'s coverage.
   */
  it('rejects an empty size list (via base_in_sizes — see comment)', async () => {
    await expectCheckViolation('measurement_specifications_base_in_sizes', () => sql`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Empty chart', ${sql.array([] as string[])}, 'M')`);
  });

  /**
   * THE PREDICATE 0049's VERSION GOT WRONG, proved directly rather than
   * through an insert — `array_length('{}', 1)` is NULL, not 0, so
   * `NULL > 0` is UNKNOWN, which SATISFIES a CHECK. 0055's `cardinality` is a
   * real 0 on an empty array, so this is FALSE, not UNKNOWN.
   */
  it('the fixed sizes_nonempty predicate is FALSE, not UNKNOWN, on an empty array', async () => {
    const [row] = await sql<{ ok: boolean | null }[]>`
      select cardinality(${sql.array([] as string[])}::text[]) > 0 as ok`;
    expect(row?.ok).toBe(false);
  });

  it('rejects a base size not present in the list', async () => {
    await expectCheckViolation('measurement_specifications_base_in_sizes',
      insert({ base_size_label: 'XL' }));
  });

  /**
   * THE OTHER ROW 0049's VERSION ADMITTED. `'XL' = ANY(ARRAY['S','M',NULL])`
   * is UNKNOWN, not FALSE, once every real element has been ruled out — a
   * base absent from the list slipped in behind a stray NULL entry. 0055
   * refuses any NULL element outright before the membership test runs.
   */
  it('rejects a base absent from a list that also contains a NULL — the row 0049 let through', async () => {
    await expectCheckViolation('measurement_specifications_base_in_sizes', () => sql`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Null-padded chart',
              ${sql.array(['S', 'M', null] as (string | null)[])}, 'XL')`);
  });

  /** NOT NULL with a default, so `> 0` is never UNKNOWN. */
  it('rejects a non-positive sketch scale', async () => {
    await expectCheckViolation('measurement_specifications_scale_positive',
      insert({ sketch_scale_cm_per_unit: 0 }));
  });

  it('accepts a NULL section, and rejects one outside upper|bottom', async () => {
    await expect(insert({ section: null })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_specifications_section_valid', insert({ section: 'full' }));
  });

  it('accepts a NULL body kind, and rejects one outside man|woman|kid', async () => {
    await expect(insert({ simulation_body_kind: null })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_specifications_body_kind_valid',
      insert({ simulation_body_kind: 'unisex' }));
  });

  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN. */
  it('rejects a status outside draft|final', async () => {
    await expectCheckViolation('measurement_specifications_status_valid', insert({ status: 'locked' }));
  });

  /**
   * The NULL arm is what admits every pre-0061 row, and it is the arm that
   * makes the predicate total. `UNKNOWN AND FALSE` is FALSE, so the bad string
   * below loses the conjunction on its own — the arm is not what refuses it.
   * Both halves are asserted, because a constraint that admits the NULL and a
   * constraint that admits everything look the same from one test.
   */
  it('accepts a NULL garment type, and rejects one outside the vocabulary', async () => {
    await expect(insert({ garment_type: null })()).resolves.toBeDefined();
    await expect(insert({ garment_type: 'jacket' })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_specifications_garment_type_valid',
      insert({ garment_type: 'cape' }));
  });

  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN — the soundness
   * of this one rests on that NOT NULL, not on the expression. */
  it('rejects a fit profile outside fitted|regular|relaxed|oversized', async () => {
    await expect(insert({ fit_profile: 'oversized' })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_specifications_fit_profile_valid',
      insert({ fit_profile: 'snug' }));
  });

  /*
   * ── 0070: scene_key, the fix for "scene_id does not survive a re-parse" ──
   *
   * `scene_id` was a bare row uuid, ON DELETE SET NULL, and `scenes` rows are
   * deleted and re-inserted whole on every re-parse — so the link silently
   * went null on the next one. `scene_key` stores the derived `p:<fingerprint>`
   * identity instead. This is the constraint that refuses the exact row that
   * used to be written: a raw uuid in the column a re-parse cannot invalidate,
   * because nothing here has EVER stored one — the vocabulary refuses it.
   */
  it('accepts NULL, and the two derived forms this column actually stores', async () => {
    await expect(insert({ scene_key: null })()).resolves.toBeDefined();
    await expect(insert({ scene_key: `p:${'a'.repeat(32)}` })()).resolves.toBeDefined();
    await expect(insert({ scene_key: 'u:00000000-0000-0000-0000-000000000000' })())
      .resolves.toBeDefined();
  });

  /**
   * THE ROW THE OLD COLUMN ADMITTED, EVERY TIME. A raw scene uuid is exactly
   * what `scene_id` held and exactly what a re-parse could silently orphan —
   * proving this constraint refuses it is proving the regression cannot
   * reappear by a future writer reaching for the obvious column.
   */
  it('rejects a raw scene uuid — the value the old column stored', async () => {
    await expectCheckViolation('measurement_specifications_scene_key_shape',
      insert({ scene_key: sceneId }));
  });

  it('rejects a value in none of the four forms', async () => {
    await expectCheckViolation('measurement_specifications_scene_key_shape',
      insert({ scene_key: 'not-a-key' }));
  });

  /** `m:` and `a:` are accepted even though this table's own write path never
   * produces them yet (only parsed scenes can be linked today) — the CHECK
   * guards the vocabulary every breakdown-scene identity shares, not only the
   * subset one caller currently writes. */
  it('accepts the merged and added forms too, on the general vocabulary', async () => {
    await expect(insert({ scene_key: `m:${'b'.repeat(16)}` })()).resolves.toBeDefined();
    await expect(insert({ scene_key: 'a:5' })()).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * specification_garments — one garment of a costume
 *
 * `sort_order` is NOT NULL with a default, so its CHECK has no NULL to be
 * admitted by. `garment_type` has been nullable since 0062, and `name` and
 * `fit_profile` became nullable in 0063 — for all three the constraint decides
 * the NULL case first, with a total `is null` arm. That is the shape 0061
 * already used for the same column on the specification, and the shape this
 * repository has now had three holes in.
 *
 * 0063's two new constraints are the OTHER kind: they exist because widening
 * those columns admitted a row that must not exist — a garment with no piece
 * to inherit from and no answer of its own.
 *
 * Every test below watches a constraint REJECT a row and names the constraint
 * that did it. A test that queried `pg_constraint` and found the row would pass
 * against a constraint that never fires, which is what two of those three holes
 * looked like.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('specification_garments: one garment of a costume', () => {
  let garmentSpecId = '';
  beforeAll(async () => {
    const rows = await sql<{ id: string }[]>`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Garment rig', ${sql.array(['M'])}, 'M')
      returning id`;
    garmentSpecId = rows[0]?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      name: 'Leather Jacket', garment_type: 'jacket', fit_profile: 'regular', sort_order: 0,
      ...over,
    };
    return sql`
      insert into specification_garments
        (org_id, specification_id, name, garment_type, fit_profile, sort_order)
      values (${ORG}, ${garmentSpecId}::uuid, ${row.name as string},
              ${row.garment_type as string | null}, ${row.fit_profile as string},
              ${row.sort_order as number})
      returning id`;
  };

  it('accepts an ordinary garment', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** NULL is the neutral base layer, exactly as on the specification — a
   * legacy garment whose type nobody ever set has to survive being carried
   * across, and it can only do that if the column admits the same absence. */
  it('accepts a garment with no type, and rejects one outside the vocabulary', async () => {
    await expect(insert({ garment_type: null, name: 'Base layer' })()).resolves.toBeDefined();
    await expectCheckViolation('specification_garments_type_valid',
      insert({ garment_type: 'cape' }));
  });

  it('rejects a blank name and an absurdly long one', async () => {
    await expectCheckViolation('specification_garments_name_present', insert({ name: '' }));
    await expectCheckViolation('specification_garments_name_present', insert({ name: '   ' }));
    await expectCheckViolation('specification_garments_name_present',
      insert({ name: 'x'.repeat(121) }));
  });

  it('rejects a fit profile outside the four', async () => {
    await expectCheckViolation('specification_garments_fit_profile_valid',
      insert({ fit_profile: 'snug' }));
  });

  it('rejects a negative or absurd sort order', async () => {
    await expectCheckViolation('specification_garments_sort_order_sane',
      insert({ sort_order: -1 }));
    await expectCheckViolation('specification_garments_sort_order_sane',
      insert({ sort_order: 1000 }));
  });

  /**
   * THE KEY THAT 0062 MOVED.
   *
   * Before it, one override per region per SPECIFICATION — which is exactly the
   * single-garment assumption, and would refuse a jacket's chest allowance
   * because a shirt already had one. The two partial indexes must admit that
   * pair and still refuse a genuine duplicate on either side.
   */
  it('allows two garments their own allowance for one region, and still refuses a duplicate', async () => {
    const [shirt] = await sql<{ id: string }[]>`
      insert into specification_garments (org_id, specification_id, name, garment_type, fit_profile, sort_order)
      values (${ORG}, ${garmentSpecId}::uuid, 'Shirt', 'top', 'fitted', 10) returning id`;
    const [jacket] = await sql<{ id: string }[]>`
      insert into specification_garments (org_id, specification_id, name, garment_type, fit_profile, sort_order)
      values (${ORG}, ${garmentSpecId}::uuid, 'Jacket', 'jacket', 'regular', 11) returning id`;

    const add = (garmentId: string, cm: number) => sql`
      insert into specification_ease_overrides (org_id, specification_id, garment_id, body_region, ease_cm)
      values (${ORG}, ${garmentSpecId}::uuid, ${garmentId}::uuid, 'chest', ${cm})`;

    await expect(add(shirt?.id ?? '', 5)).resolves.toBeDefined();
    await expect(add(jacket?.id ?? '', 11)).resolves.toBeDefined();
    // Two answers about one chest, which is the whole point — and neither is a
    // duplicate of the other.
    await expect(add(jacket?.id ?? '', 14)).rejects.toMatchObject({ code: '23505' });

    /* And the legacy row — no garment at all — is still unique per region. Its
       index is a DIFFERENT partial one, so this is not the same assertion. */
    await sql`
      insert into specification_ease_overrides (org_id, specification_id, body_region, ease_cm)
      values (${ORG}, ${garmentSpecId}::uuid, 'waist', 4)`;
    await expect(sql`
      insert into specification_ease_overrides (org_id, specification_id, body_region, ease_cm)
      values (${ORG}, ${garmentSpecId}::uuid, 'waist', 6)`)
      .rejects.toMatchObject({ code: '23505' });
  });

  /** Deleting a garment takes its allowances and nothing else — the POMs, the
   * specification and the body it was measured from all survive. */
  it('cascades its allowances away when the garment goes, and leaves the specification', async () => {
    const [g] = await sql<{ id: string }[]>`
      insert into specification_garments (org_id, specification_id, name, garment_type, fit_profile, sort_order)
      values (${ORG}, ${garmentSpecId}::uuid, 'Doomed', 'top', 'regular', 20) returning id`;
    await sql`
      insert into specification_ease_overrides (org_id, specification_id, garment_id, body_region, ease_cm)
      values (${ORG}, ${garmentSpecId}::uuid, ${g?.id ?? ''}::uuid, 'hip', 9)`;
    await sql`delete from specification_garments where id = ${g?.id ?? ''}::uuid`;
    const left = await sql<{ n: number }[]>`
      select count(*)::int as n from specification_ease_overrides
      where garment_id = ${g?.id ?? ''}::uuid`;
    expect(left[0]?.n).toBe(0);
    const spec = await sql<{ n: number }[]>`
      select count(*)::int as n from measurement_specifications where id = ${garmentSpecId}::uuid`;
    expect(spec[0]?.n, 'deleting a garment deleted its specification').toBe(1);
  });

  /*
   * ── 0063: A NULL MUST HAVE SOMEWHERE TO INHERIT FROM ──
   *
   * Widening `name` and `fit_profile` to nullable is what makes a rename
   * impossible to miss — the fitting stores no second spelling to keep in step.
   * It also admits, on its own, a garment that answers nothing and inherits
   * from nowhere. These two watch that row be refused.
   */
  it('refuses a garment with no name and no piece to get one from', async () => {
    await expectCheckViolation('specification_garments_named', insert({ name: null }));
  });

  it('refuses a garment with no fit and no piece to inherit one from', async () => {
    await expectCheckViolation('specification_garments_fit_resolvable',
      insert({ fit_profile: null }));
  });

  /** And with a piece to answer, both absences are legal — which is what a
   * fitting of a recurring costume piece IS. */
  it('accepts a garment that names neither, once it points at a piece', async () => {
    const [piece] = await sql<{ id: string }[]>`
      insert into garment_identities (org_id, project_id, name, garment_type, default_fit_profile)
      values (${ORG}, ${projectId}, 'Wool Coat', 'jacket', 'relaxed') returning id`;
    await expect(sql`
      insert into specification_garments
        (org_id, specification_id, identity_id, name, garment_type, fit_profile, sort_order)
      values (${ORG}, ${garmentSpecId}::uuid, ${piece?.id ?? ''}::uuid, null, null, null, 30)
      returning id`).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * garment_identities — the recurring costume piece (0063)
 *
 * `name` and `default_fit_profile` are NOT NULL, so their CHECKs have no NULL
 * to be admitted by. `garment_type` and `notes` ARE nullable and both
 * constraints decide that case first with a total `is null` arm — NULL is
 * deliberately permitted in both, so the arm is the PERMISSION and not an
 * accident.
 *
 * Each test watches a constraint REJECT a row and names the constraint that did
 * it. A test that found the row in `pg_constraint` would pass against a
 * constraint that never fires.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('garment_identities: a costume piece that recurs', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      name: 'Leather Jacket', garment_type: 'jacket',
      default_fit_profile: 'regular', notes: null, ...over,
    };
    return sql`
      insert into garment_identities
        (org_id, project_id, name, garment_type, default_fit_profile, notes)
      values (${ORG}, ${projectId}, ${row.name as string},
              ${row.garment_type as string | null}, ${row.default_fit_profile as string},
              ${row.notes as string | null})
      returning id`;
  };

  it('accepts an ordinary piece', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a piece nobody has classified, and rejects one outside the vocabulary', async () => {
    await expect(insert({ garment_type: null, name: 'Unlabelled piece' })()).resolves.toBeDefined();
    await expectCheckViolation('garment_identities_type_valid', insert({ garment_type: 'cape' }));
  });

  it('rejects a blank name and an absurdly long one', async () => {
    await expectCheckViolation('garment_identities_name_present', insert({ name: '' }));
    await expectCheckViolation('garment_identities_name_present', insert({ name: '   ' }));
    await expectCheckViolation('garment_identities_name_present',
      insert({ name: 'x'.repeat(121) }));
  });

  it('rejects a default fit outside the four', async () => {
    await expectCheckViolation('garment_identities_fit_profile_valid',
      insert({ default_fit_profile: 'snug' }));
  });

  it('accepts absent notes, and rejects notes too long to be a note', async () => {
    await expect(insert({ notes: null })()).resolves.toBeDefined();
    await expectCheckViolation('garment_identities_notes_short',
      insert({ notes: 'x'.repeat(501) }));
  });

  /**
   * ON DELETE restrict, and it is the whole reason the FK is written that way.
   * A cascade here would delete a jacket out of three scenes at once, and a
   * costume missing from a scene nobody was looking at reads exactly like a
   * costume nobody ever added.
   */
  it('refuses to be deleted while a scene still uses it', async () => {
    const [piece] = await sql<{ id: string }[]>`
      insert into garment_identities (org_id, project_id, name, garment_type, default_fit_profile)
      values (${ORG}, ${projectId}, 'Still worn', 'jacket', 'regular') returning id`;
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Scene using it', ${sql.array(['M'])}, 'M') returning id`;
    await sql`
      insert into specification_garments (org_id, specification_id, identity_id, sort_order)
      values (${ORG}, ${spec?.id ?? ''}::uuid, ${piece?.id ?? ''}::uuid, 0)`;

    await expect(sql`delete from garment_identities where id = ${piece?.id ?? ''}::uuid`)
      .rejects.toMatchObject({ code: '23503' });

    /* And once the last fitting is gone it can be deleted — a restrict that
       never releases would be a piece nobody can retire. */
    await sql`delete from specification_garments where identity_id = ${piece?.id ?? ''}::uuid`;
    await expect(sql`delete from garment_identities where id = ${piece?.id ?? ''}::uuid`)
      .resolves.toBeDefined();
  });

  /** A piece's own allowances: one per region, and gone when the piece is. */
  it('keeps one allowance per region and takes them with it', async () => {
    const [piece] = await sql<{ id: string }[]>`
      insert into garment_identities (org_id, project_id, name, garment_type, default_fit_profile)
      values (${ORG}, ${projectId}, 'Allowanced', 'jacket', 'regular') returning id`;
    const id = piece?.id ?? '';
    const add = (region: string, cm: number) => sql`
      insert into garment_identity_ease (org_id, identity_id, body_region, ease_cm)
      values (${ORG}, ${id}::uuid, ${region}, ${cm})`;

    await expect(add('chest', 13)).resolves.toBeDefined();
    await expect(add('waist', 9)).resolves.toBeDefined();
    await expect(add('chest', 15)).rejects.toMatchObject({ code: '23505' });

    await expectCheckViolation('garment_identity_ease_region_valid', () => add('elbow', 3));
    await expectCheckViolation('garment_identity_ease_in_range', () => add('hip', -1));
    await expectCheckViolation('garment_identity_ease_in_range', () => add('hip', 61));

    await sql`delete from garment_identities where id = ${id}::uuid`;
    const left = await sql<{ n: number }[]>`
      select count(*)::int as n from garment_identity_ease where identity_id = ${id}::uuid`;
    expect(left[0]?.n).toBe(0);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * specification_ease_overrides — one region's allowance, set by hand
 *
 * Both columns are NOT NULL, so neither CHECK here has a NULL to be satisfied
 * by. That is a property of the column definitions rather than of the
 * expressions, which is why it is written down: relaxing either NOT NULL would
 * open a hole in a constraint that still reads as if it were closed.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('specification_ease_overrides: how much room, for one region', () => {
  let specId = '';
  beforeAll(async () => {
    const rows = await sql<{ id: string }[]>`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Ease rig', ${sql.array(['M'])}, 'M')
      returning id`;
    specId = rows[0]?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { body_region: 'chest', ease_cm: 8, ...over };
    return sql`
      insert into specification_ease_overrides (org_id, specification_id, body_region, ease_cm)
      values (${ORG}, ${specId}::uuid, ${row.body_region as string}, ${row.ease_cm as number})
      on conflict (specification_id, body_region) where garment_id is null
        do update set ease_cm = excluded.ease_cm`;
  };

  it('accepts an ordinary override', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** 0060's vocabulary in full — a knee and an ankle are places a hem needs. */
  it('accepts knee and ankle, and rejects a region outside the vocabulary', async () => {
    await expect(insert({ body_region: 'knee' })()).resolves.toBeDefined();
    await expect(insert({ body_region: 'ankle' })()).resolves.toBeDefined();
    await expectCheckViolation('specification_ease_overrides_region_valid',
      insert({ body_region: 'bicep' }));
  });

  /**
   * Zero is a real answer and must go in. Negative is the row this constraint
   * exists for: a garment smaller than the body renders INSIDE the figure, and
   * there is no stretch model here to make that mean anything.
   */
  it('accepts zero ease and rejects a negative allowance', async () => {
    await expect(insert({ body_region: 'waist', ease_cm: 0 })()).resolves.toBeDefined();
    await expectCheckViolation('specification_ease_overrides_in_range',
      insert({ body_region: 'hip', ease_cm: -1 }));
  });

  it('rejects an allowance past the sanity limit', async () => {
    await expectCheckViolation('specification_ease_overrides_in_range',
      insert({ body_region: 'thigh', ease_cm: 61 }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * pom_definitions — the reusable POM library
 * ──────────────────────────────────────────────────────────────────────────*/

describe('pom_definitions: body_region is a small fixed vocabulary, nullable', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { name: 'Across Shoulder', code: `across-shoulder-${Math.random()}`, body_region: null, ...over };
    return sql`
      insert into pom_definitions (org_id, name, code, body_region)
      values (${ORG}, ${row.name as string}, ${row.code as string}, ${row.body_region as string | null})`;
  };

  it('accepts a NULL body region — most POMs are uncategorized', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** Explicitly NULL-tolerant: `body_region IS NULL OR ... IN (...)`. */
  it('rejects a body region outside the fixed vocabulary', async () => {
    await expectCheckViolation('pom_definitions_body_region_valid', insert({ body_region: 'elbow' }));
  });

  /** 0060 widened this in step with `specification_poms`. Asserted on the
   * library table too, because a region a person can tag a MEASUREMENT with
   * but cannot save on the LIBRARY ENTRY that proposes it fails at exactly the
   * moment somebody is tidying up. */
  it('accepts knee and ankle, which 0060 added to both tables at once', async () => {
    await expect(insert({ body_region: 'knee' })()).resolves.toBeDefined();
    await expect(insert({ body_region: 'ankle' })()).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * specification_poms — one measured point, and its optional sketch line
 * ──────────────────────────────────────────────────────────────────────────*/

describe('specification_poms: a base value, and two points or none', () => {
  let specificationId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Trench coat', ${sql.array(['S', 'M', 'L'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      base_value_cm: 50, tolerance_cm: null, view: 'front',
      start_x: null, start_y: null, end_x: null, end_y: null,
      // 0058 semantics. Defaulted to the column's own default and to
      // untagged, so every test above this line keeps inserting the row it
      // always did and only the two new tests vary them.
      measurement_type: 'point_to_point', body_region: null,
      // 0059 actor anchors. Unanchored by default, so every test above keeps
      // inserting the row it always did.
      anchor_ax: null, anchor_ay: null, anchor_bx: null, anchor_by: null,
      ...over,
    };
    return sql`
      insert into specification_poms
        (org_id, specification_id, base_value_cm, tolerance_cm, view, start_x, start_y, end_x, end_y,
         measurement_type, body_region, anchor_ax, anchor_ay, anchor_bx, anchor_by)
      values (${ORG}, ${specificationId}, ${row.base_value_cm as number}, ${row.tolerance_cm as number | null},
              ${row.view as string}, ${row.start_x as number | null}, ${row.start_y as number | null},
              ${row.end_x as number | null}, ${row.end_y as number | null},
              ${row.measurement_type as string}, ${row.body_region as string | null},
              ${row.anchor_ax as number | null}, ${row.anchor_ay as number | null},
              ${row.anchor_bx as number | null}, ${row.anchor_by as number | null})`;
  };

  it('accepts a POM with no sketch line at all', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a fully placed sketch line', async () => {
    await expect(insert({ start_x: 1, start_y: 1, end_x: 4, end_y: 1 })()).resolves.toBeDefined();
  });

  /** NOT NULL, so `>= 0` is never UNKNOWN. */
  it('rejects a negative base value', async () => {
    await expectCheckViolation('specification_poms_base_nonnegative', insert({ base_value_cm: -1 }));
  });

  /** Explicitly NULL-tolerant: `tolerance_cm IS NULL OR ... >= 0`. */
  it('rejects a negative tolerance', async () => {
    await expectCheckViolation('specification_poms_tolerance_nonnegative', insert({ tolerance_cm: -0.5 }));
  });

  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN. */
  it('rejects a view outside front|side|back', async () => {
    await expectCheckViolation('specification_poms_view_valid', insert({ view: 'top' }));
  });

  it('rejects a sketch line placed at only one end', async () => {
    await expectCheckViolation('specification_poms_coords_complete',
      insert({ start_x: 1, start_y: 1, end_x: null, end_y: null }));
  });

  it('rejects a single missing coordinate out of four', async () => {
    await expectCheckViolation('specification_poms_coords_complete',
      insert({ start_x: 1, start_y: 1, end_x: 4, end_y: null }));
  });

  /** 0058. NOT NULL with a default, so `IN (...)` is never UNKNOWN — the
   * same shape as `view` above, and safe for the same reason. */
  it('rejects a measurement type outside point_to_point|circumference', async () => {
    await expectCheckViolation('specification_poms_measurement_type_valid',
      insert({ measurement_type: 'girth' }));
  });

  /**
   * 0058, and the one of the pair that HAS a NULL case to get wrong.
   *
   * `body_region` is nullable on purpose — untagged is a real state — so
   * `body_region in (...)` alone would be UNKNOWN for every untagged row and
   * therefore SATISFIED, admitting anything. The constraint decides NULL
   * first with `is null or`. Both halves are asserted: the bad word is
   * refused, and NULL is still accepted.
   */
  it('rejects a body region outside the landmark vocabulary', async () => {
    await expectCheckViolation('specification_poms_body_region_valid',
      insert({ body_region: 'elbow' }));
  });

  /**
   * 0060. The vocabulary is where a TAPE goes, not what the croquis can
   * RESIZE — those were one list only while the croquis was its only reader.
   *
   * Asserted rather than assumed, because widening a CHECK is the edit most
   * likely to be written and never exercised: `'knee'` reaching the column is
   * the whole of the change, and a migration that dropped and re-added the
   * constraint with the old list would look identical in review.
   */
  it('accepts knee and ankle, which the croquis cannot draw and a tape still reaches', async () => {
    await expect(insert({ body_region: 'knee' })()).resolves.toBeDefined();
    await expect(insert({ body_region: 'ankle' })()).resolves.toBeDefined();
  });

  it('accepts a NULL body region, which is untagged and not invalid', async () => {
    const [row] = await sql<{ id: string }[]>`
      insert into specification_poms (org_id, specification_id, base_value_cm, body_region)
      values (${ORG}, ${specificationId}, 42, null) returning id`;
    expect(row?.id).toBeDefined();
  });

  /* ── 0059: anchors on the actor reference image ── */

  it('accepts a fully anchored measurement', async () => {
    await expect(insert({
      anchor_ax: 0.4, anchor_ay: 0.3, anchor_bx: 0.6, anchor_by: 0.3,
    })()).resolves.toBeDefined();
  });

  it('rejects a point pair anchored at only one end', async () => {
    await expectCheckViolation('specification_poms_anchors_complete',
      insert({ anchor_ax: 0.4, anchor_ay: 0.3, anchor_bx: null, anchor_by: null }));
  });

  it('rejects a single missing anchor out of four', async () => {
    await expectCheckViolation('specification_poms_anchors_complete',
      insert({ anchor_ax: 0.4, anchor_ay: 0.3, anchor_bx: 0.6, anchor_by: null }));
  });

  /**
   * Normalised means [0,1]. The `IS NULL OR` arms are what stop this being
   * UNKNOWN — and therefore satisfied — on the unanchored rows above.
   */
  it('rejects an anchor beyond the right edge of the image', async () => {
    await expectCheckViolation('specification_poms_anchors_in_range',
      insert({ anchor_ax: 1.4, anchor_ay: 0.3, anchor_bx: 0.6, anchor_by: 0.3 }));
  });

  it('rejects a negative anchor', async () => {
    await expectCheckViolation('specification_poms_anchors_in_range',
      insert({ anchor_ax: 0.4, anchor_ay: -0.01, anchor_bx: 0.6, anchor_by: 0.3 }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * specification_calibrations — what one centimetre is, on one photograph
 * ──────────────────────────────────────────────────────────────────────────*/

describe('specification_calibrations: two distinct points and a real distance', () => {
  let specificationId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Calibrated coat', ${sql.array(['M'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { view: 'front', ax: 0.2, ay: 0.2, bx: 0.2, by: 0.8, known_cm: 60, ...over };
    return sql`
      insert into specification_calibrations (org_id, specification_id, view, ax, ay, bx, by, known_cm)
      values (${ORG}, ${specificationId}, ${row.view as string},
              ${row.ax as number}, ${row.ay as number}, ${row.bx as number}, ${row.by as number},
              ${row.known_cm as number})`;
  };

  it('accepts a real calibration', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** NOT NULL, so `IN (...)` is never UNKNOWN. */
  it('rejects a view outside front|side|back', async () => {
    await expectCheckViolation('specification_calibrations_view_valid',
      insert({ view: 'three-quarter', ay: 0.3 }));
  });

  /** A zero or negative reference distance is not a scale. NOT NULL, total. */
  it('rejects a zero known distance', async () => {
    await expectCheckViolation('specification_calibrations_known_positive',
      insert({ view: 'side', known_cm: 0 }));
  });

  it('rejects an out-of-range calibration point', async () => {
    await expectCheckViolation('specification_calibrations_in_range',
      insert({ view: 'back', by: 1.2 }));
  });

  /**
   * THE ONE THAT IS EASY TO MISS. Two identical points have zero distance,
   * and `known_cm / 0` is Infinity — not a bad scale but a value nothing
   * downstream survives. Refused here so no call site has to guard it.
   */
  it('rejects two identical calibration points, which would make the scale infinite', async () => {
    await expectCheckViolation('specification_calibrations_points_distinct',
      insert({ view: 'side', ax: 0.5, ay: 0.5, bx: 0.5, by: 0.5 }));
  });

  it('accepts two points that differ on only one axis', async () => {
    await expect(insert({ view: 'back', ax: 0.5, ay: 0.5, bx: 0.5, by: 0.9 })())
      .resolves.toBeDefined();
  });
});

/*
 * ══ specification_body_curves — 0065 ══
 *
 * One number per curve: how far a designer bent that edge, as a fraction of
 * its own span. Nothing here is a screen quantity, and the constraints refuse
 * the three things that would be invisible until somebody reloaded and found
 * their work missing or wrong.
 */
describe('specification_body_curves: a bend that is a bend, on a curve that exists', () => {
  let specificationId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Shaped bodice', ${sql.array(['M'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { curve_key: 'waist-side', bend: -0.12, ...over };
    return sql`
      insert into specification_body_curves (org_id, specification_id, curve_key, bend)
      values (${ORG}, ${specificationId}, ${row.curve_key as string}, ${row.bend as number})`;
  };

  it('accepts a real bend', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** NOT NULL, so the `in` list is never UNKNOWN. A key outside the catalogue
   * is a stored curve nothing draws. */
  it('rejects a curve key the catalogue does not have', async () => {
    await expectCheckViolation('specification_body_curves_key_valid',
      insert({ curve_key: 'elbow-line' }));
  });

  it('rejects a bend that is not a fraction of a span', async () => {
    await expectCheckViolation('specification_body_curves_bend_in_range',
      insert({ curve_key: 'hip-side', bend: 4 }));
  });

  /**
   * THE SUBSTANTIVE ONE. A curve at rest has no row, so reset DELETES rather
   * than writing a neutral value. Were a zero storable, "returned to its
   * natural shape" and "nobody ever touched this" would read identically, and
   * only one of them is a decision somebody made.
   */
  it('rejects a stored zero, because absence is how a curve rests', async () => {
    await expectCheckViolation('specification_body_curves_bend_not_neutral',
      insert({ curve_key: 'bust-side', bend: 0 }));
  });

  /** One row per curve per specification: a second bend for the same edge
   * would be two answers to one question. */
  it('refuses a second bend for the same curve on the same specification', async () => {
    await expect(insert({ curve_key: 'thigh-side', bend: 0.05 })()).resolves.toBeDefined();
    await expect(insert({ curve_key: 'thigh-side', bend: 0.09 })()).rejects.toThrow();
  });

  /** Both ends of the permitted range are usable. */
  it('accepts a bend at either extreme', async () => {
    await expect(insert({ curve_key: 'shoulder-slope', bend: -1 })()).resolves.toBeDefined();
    await expect(insert({ curve_key: 'seat-line', bend: 1 })()).resolves.toBeDefined();
  });
});

/*
 * ══ THE REGION VOCABULARY, WIDENED — 0068 ══
 *
 * Height and the two bust bands become places a tape goes. The existing tests
 * above prove each region CHECK still REFUSES a word outside the vocabulary;
 * these prove the four tables all ACCEPT the three new ones — because a region
 * a person can pick on a measurement but cannot save on the library entry, or
 * cannot set ease for, reads as an arbitrary failure. Four tables, one list.
 */
describe('0068: height, upper bust and under bust are places a tape goes, everywhere', () => {
  let specificationId = '';
  let identityId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Measured stature', ${sql.array(['M'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
    const [identity] = await sql<{ id: string }[]>`
      insert into garment_identities (org_id, project_id, name, garment_type, default_fit_profile)
      values (${ORG}, ${projectId}, 'Bodice', 'top', 'regular') returning id`;
    identityId = identity?.id ?? '';
  });

  const NEW_REGIONS = ['height', 'upper-bust', 'under-bust'] as const;

  it.each(NEW_REGIONS)('the POM library accepts %s', async (region) => {
    await expect(sql`
      insert into pom_definitions (org_id, name, code, body_region)
      values (${ORG}, ${`Library ${region}`}, ${`L-${region}`}, ${region})`).resolves.toBeDefined();
  });

  it.each(NEW_REGIONS)('a measurement on a specification accepts %s', async (region) => {
    await expect(sql`
      insert into specification_poms (org_id, specification_id, base_value_cm, body_region)
      values (${ORG}, ${specificationId}, 90, ${region})`).resolves.toBeDefined();
  });

  it.each(NEW_REGIONS)('an ease override on the specification accepts %s', async (region) => {
    await expect(sql`
      insert into specification_ease_overrides (org_id, specification_id, body_region, ease_cm)
      values (${ORG}, ${specificationId}, ${region}, 2)`).resolves.toBeDefined();
  });

  /** THE FOURTH TABLE — the one a three-table widening would have missed, and
   * the one the per-garment ease route writes. */
  it.each(NEW_REGIONS)('a garment identity\'s own ease accepts %s', async (region) => {
    await expect(sql`
      insert into garment_identity_ease (org_id, identity_id, body_region, ease_cm)
      values (${ORG}, ${identityId}, ${region}, 2)`).resolves.toBeDefined();
  });

  /** And widening did not loosen: the same word the old tests refuse is still
   * refused, by the same constraint, on the table the widening added. */
  it('still refuses a region outside the vocabulary on the garment identity table', async () => {
    await expectCheckViolation('garment_identity_ease_region_valid', () => sql`
      insert into garment_identity_ease (org_id, identity_id, body_region, ease_cm)
      values (${ORG}, ${identityId}, 'bicep', 2)`);
  });
});

/*
 * ══ specification_landmarks — 0067 ══
 *
 * Where a designer moved one of the body's twenty-two anatomical landmarks.
 * A landmark nobody moved has NO ROW and resolves to the standard position,
 * so the only rows here are deliberate placements.
 *
 * TWO CONSTRAINTS, AND THAT IS THE RIGHT NUMBER. A key outside the catalogue
 * is a landmark nothing draws; a coordinate outside the frame is not a
 * position. Everything else about a landmark — that it is not the default,
 * that a pair stays mirrored — is decided by code that owns the catalogue and
 * the symmetry rule, and freezing either into SQL would re-migrate the schema
 * every time the body model is adjusted.
 */
describe('specification_landmarks: a landmark that exists, inside the frame', () => {
  let specificationId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Placed body', ${sql.array(['M'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { landmark_key: 'waist', x: 0.5, y: 0.42, ...over };
    return sql`
      insert into specification_landmarks (org_id, specification_id, landmark_key, x, y)
      values (${ORG}, ${specificationId}, ${row.landmark_key as string},
              ${row.x as number}, ${row.y as number})`;
  };

  it('accepts a landmark somebody moved', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** Six decimal places is what `movePoint` rounds to, so a stored landmark
   * comes back exactly where it was put rather than near it. */
  it('stores the full precision the renderer rounds to', async () => {
    await expect(insert({ landmark_key: 'neck', x: 0.123456, y: 0.654321 })())
      .resolves.toBeDefined();
    const [row] = await sql<{ x: string; y: string }[]>`
      select x, y from specification_landmarks
      where specification_id = ${specificationId} and landmark_key = 'neck'`;
    expect(Number(row?.x)).toBe(0.123456);
    expect(Number(row?.y)).toBe(0.654321);
  });

  /** NOT NULL, so the `in` list is never UNKNOWN. A key outside the catalogue
   * is a landmark nothing draws — invisible until somebody reloads. */
  it('rejects a landmark the catalogue does not have', async () => {
    await expectCheckViolation('specification_landmarks_key_valid',
      insert({ landmark_key: 'left-eyebrow' }));
  });

  /** The two halves of one claim: the landmark is inside the frame. */
  it('rejects a position off the left of the frame', async () => {
    await expectCheckViolation('specification_landmarks_position_in_range',
      insert({ landmark_key: 'bust', x: -0.2 }));
  });

  it('rejects a position below the frame', async () => {
    await expectCheckViolation('specification_landmarks_position_in_range',
      insert({ landmark_key: 'left-knee', y: 1.4 }));
  });

  /** Both edges are legitimate places to put a landmark. */
  it('accepts a landmark on either edge of the frame', async () => {
    await expect(insert({ landmark_key: 'left-wrist', x: 0, y: 0 })()).resolves.toBeDefined();
    await expect(insert({ landmark_key: 'right-wrist', x: 1, y: 1 })()).resolves.toBeDefined();
  });

  /** One row per landmark per specification: a second waist would be two
   * answers to where the waist is. */
  it('refuses a second row for the same landmark on one specification', async () => {
    await expect(insert({ landmark_key: 'left-hip' })()).resolves.toBeDefined();
    await expect(insert({ landmark_key: 'left-hip', x: 0.2 })()).rejects.toThrow();
  });

  /** The same landmark on ANOTHER specification is a different body. */
  it('accepts the same landmark on a different specification', async () => {
    const [other] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Another body', ${sql.array(['M'])}, 'M') returning id`;
    await expect(sql`
      insert into specification_landmarks (org_id, specification_id, landmark_key, x, y)
      values (${ORG}, ${other?.id ?? ''}, 'waist', 0.31, 0.44)`).resolves.toBeDefined();
  });

  /** Deleting the specification takes its landmarks with it — they describe
   * that body and nothing else. */
  it('a deleted specification takes its landmarks with it', async () => {
    const [doomed] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Doomed body', ${sql.array(['M'])}, 'M') returning id`;
    const id = doomed?.id ?? '';
    await sql`
      insert into specification_landmarks (org_id, specification_id, landmark_key, x, y)
      values (${ORG}, ${id}, 'neck', 0.5, 0.1)`;
    await sql`delete from measurement_specifications where id = ${id}`;
    const left = await sql<{ n: string }[]>`
      select count(*)::text as n from specification_landmarks where specification_id = ${id}`;
    expect(left[0]?.n).toBe('0');
  });
});

/*
 * ══ specification_references / specification_reference_marks — 0069 ══
 *
 * A reference picture per view, and the marks a designer put on THAT picture.
 * The marks hang off the reference row so a replaced picture takes its marks
 * with it — the one invariant the rest of the feature depends on, watched at
 * the end by deleting a reference and counting what is left.
 */
describe('specification_references: one picture per view, a face that is whole or absent', () => {
  let specificationId = '';
  let strictId = '';
  const SHA = 'a'.repeat(64);
  const keyFor = (sha: string): string => `orgs/${ORG}/projects/${projectId}/${sha}`;

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Reference person', ${sql.array(['M'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
    /* A second specification for the refusals, so a refusal can never be the
       unique index answering instead of the CHECK under test. */
    const [strict] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Refused references', ${sql.array(['M'])}, 'M') returning id`;
    strictId = strict?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      specification_id: strictId, view: 'front', image_key: keyFor(SHA), source: 'person',
      face_cx: null, face_cy: null, face_rx: null, face_ry: null, ...over,
    };
    return sql`
      insert into specification_references
        (org_id, specification_id, view, image_key, source, face_cx, face_cy, face_rx, face_ry)
      values (${ORG}, ${row.specification_id as string}, ${row.view as string},
              ${row.image_key as string}, ${row.source as string},
              ${row.face_cx as number | null}, ${row.face_cy as number | null},
              ${row.face_rx as number | null}, ${row.face_ry as number | null})`;
  };

  it('accepts a front reference with the key the API derives', async () => {
    await expect(insert({ specification_id: specificationId })()).resolves.toBeDefined();
  });

  it('accepts a back reference beside it — two pictures, two sets of marks', async () => {
    await expect(insert({ specification_id: specificationId, view: 'back', image_key: keyFor('b'.repeat(64)) })())
      .resolves.toBeDefined();
  });

  /** One picture per view: a second front reference would be two answers to
   * which picture the front marks are on. */
  it('refuses a second front reference on one specification', async () => {
    await expect(insert({ specification_id: specificationId, image_key: keyFor('c'.repeat(64)) })())
      .rejects.toThrow();
  });

  /** The actor has a side photograph; the reference does not — the marks are
   * the front/back landmark model, which has no side. */
  it('rejects a view the reference does not have', async () => {
    await expectCheckViolation('specification_references_view_valid', insert({ view: 'side' }));
  });

  it('rejects a source outside what a person can say the picture is', async () => {
    await expectCheckViolation('specification_references_source_valid', insert({ source: 'scan' }));
  });

  /** The key is the API's derivation and nothing else — not a bare digest,
   * and never a URL, which is an expiry stored as a location. */
  it('rejects a key that is not org-prefixed and content-addressed', async () => {
    await expectCheckViolation('specification_references_image_key_shape', insert({ image_key: SHA }));
    await expectCheckViolation('specification_references_image_key_shape',
      insert({ image_key: `https://example.test/${SHA}` }));
  });

  it('accepts a face given whole, inside the picture', async () => {
    const [fresh] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Faced reference', ${sql.array(['M'])}, 'M') returning id`;
    await expect(insert({
      specification_id: fresh?.id ?? '', face_cx: 0.5, face_cy: 0.12, face_rx: 0.08, face_ry: 0.06,
    })()).resolves.toBeDefined();
  });

  /** Four or none. A face given in part is the NULL hole this file exists to
   * refuse: it must come back FALSE, not UNKNOWN. */
  it('rejects a face given in part', async () => {
    await expectCheckViolation('specification_references_face_complete', insert({ face_cx: 0.5 }));
    await expectCheckViolation('specification_references_face_complete',
      insert({ face_cx: 0.5, face_cy: 0.1, face_rx: 0.08 }));
  });

  it('rejects a face with no size, and one centred off the picture', async () => {
    await expectCheckViolation('specification_references_face_complete',
      insert({ face_cx: 0.5, face_cy: 0.1, face_rx: 0, face_ry: 0.06 }));
    await expectCheckViolation('specification_references_face_complete',
      insert({ face_cx: 1.2, face_cy: 0.1, face_rx: 0.08, face_ry: 0.06 }));
  });

  it('a deleted specification takes its reference with it', async () => {
    const [doomed] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Doomed reference', ${sql.array(['M'])}, 'M') returning id`;
    const id = doomed?.id ?? '';
    await insert({ specification_id: id })();
    await sql`delete from measurement_specifications where id = ${id}`;
    const left = await sql<{ n: string }[]>`
      select count(*)::text as n from specification_references where specification_id = ${id}`;
    expect(left[0]?.n).toBe('0');
  });
});

describe('specification_reference_marks: a place on ONE picture', () => {
  let frontId = '';
  let backId = '';
  const keyFor = (sha: string): string => `orgs/${ORG}/projects/${projectId}/${sha}`;

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Marked reference', ${sql.array(['M'])}, 'M') returning id`;
    const specificationId = spec?.id ?? '';
    const [front] = await sql<{ id: string }[]>`
      insert into specification_references (org_id, specification_id, view, image_key)
      values (${ORG}, ${specificationId}, 'front', ${keyFor('e'.repeat(64))}) returning id`;
    const [back] = await sql<{ id: string }[]>`
      insert into specification_references (org_id, specification_id, view, image_key)
      values (${ORG}, ${specificationId}, 'back', ${keyFor('f'.repeat(64))}) returning id`;
    frontId = front?.id ?? '';
    backId = back?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { reference_id: frontId, mark_key: 'left-shoulder', x: 0.31, y: 0.22, placed: true, ...over };
    return sql`
      insert into specification_reference_marks (org_id, reference_id, mark_key, x, y, placed)
      values (${ORG}, ${row.reference_id as string}, ${row.mark_key as string},
              ${row.x as number | null}, ${row.y as number}, ${row.placed as boolean})`;
  };

  it('accepts a landmark a person placed', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /** Dragging the figure by its axis moves a landmark without placing it —
   * a position that is stored and a fact that says it is not the picture's. */
  it('accepts a landmark moved but not placed', async () => {
    await expect(insert({ mark_key: 'left-wrist', placed: false })()).resolves.toBeDefined();
  });

  it('accepts a level with no x — the crown is a height and nothing else', async () => {
    await expect(insert({ mark_key: 'crown', x: null, y: 0.04 })()).resolves.toBeDefined();
  });

  it('rejects a level given an x', async () => {
    await expectCheckViolation('specification_reference_marks_level_has_no_x',
      insert({ mark_key: 'floor', x: 0.5, y: 0.96 }));
  });

  it('rejects a landmark without an x', async () => {
    await expectCheckViolation('specification_reference_marks_level_has_no_x',
      insert({ mark_key: 'waist', x: null }));
  });

  it('rejects a mark the vocabulary has not got', async () => {
    await expectCheckViolation('specification_reference_marks_key_valid',
      insert({ mark_key: 'left-eyebrow' }));
  });

  it('rejects a position off the picture', async () => {
    await expectCheckViolation('specification_reference_marks_position_in_range',
      insert({ mark_key: 'bust', x: 1.4 }));
    await expectCheckViolation('specification_reference_marks_position_in_range',
      insert({ mark_key: 'left-knee', y: -0.1 }));
  });

  it('refuses a second row for the same mark on one picture', async () => {
    await expect(insert({ x: 0.2 })()).rejects.toThrow();
  });

  it('accepts the same mark on the other picture', async () => {
    await expect(insert({ reference_id: backId })()).resolves.toBeDefined();
  });

  /** THE INVARIANT. A replaced picture is a new row; the old row's marks
   * go with it, in the same statement, so no route can find them later. */
  it('a deleted reference takes its marks with it', async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Replaced reference', ${sql.array(['M'])}, 'M') returning id`;
    const [doomed] = await sql<{ id: string }[]>`
      insert into specification_references (org_id, specification_id, view, image_key)
      values (${ORG}, ${spec?.id ?? ''}, 'front', ${keyFor('0'.repeat(64))}) returning id`;
    const id = doomed?.id ?? '';
    await insert({ reference_id: id })();
    await insert({ reference_id: id, mark_key: 'crown', x: null, y: 0.05 })();
    await sql`delete from specification_references where id = ${id}`;
    const left = await sql<{ n: string }[]>`
      select count(*)::text as n from specification_reference_marks where reference_id = ${id}`;
    expect(left[0]?.n).toBe('0');
  });
});

/*
 * ══ specification_custom_points — 0066 ══
 *
 * A point a designer placed on the body, with the name they gave it and the
 * attachment that keeps it in the same anatomical place on every body and at
 * every window size.
 *
 * WHY THERE ARE NINE CHECKS AND NINE TESTS WATCHING THEM REJECT.
 *
 * `parseCustomPoints` REFUSES a malformed point rather than repairing it —
 * deliberately, because a coordinate moved to 0 is a point in the corner of
 * the frame and nobody can tell that from one somebody put there. So every row
 * shape the reader would refuse is a row that stores fine, loads as nothing,
 * and reads to a designer as work that vanished. These constraints refuse those
 * rows where an error can still be answered. Each test below inserts one and
 * watches the named constraint reject it — the existence of the constraint is
 * not the claim, its firing is.
 */
describe('specification_custom_points: a point the reader will still be able to load', () => {
  let specificationId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Pointed bodice', ${sql.array(['M'])}, 'M') returning id`;
    specificationId = spec?.id ?? '';
  });

  let n = 0;
  /**
   * A point on the waist, left of the axis — the commonest shape there is.
   * `point_key` and `label` default to fresh ones so a test that is not about
   * uniqueness never trips the unique indexes instead of the CHECK it named.
   */
  const insert = (over: Record<string, unknown> = {}) => () => {
    n += 1;
    const row: Record<string, unknown> = {
      point_key: `custom-${String(n).padStart(32, '0')}`,
      label: `Point ${String(n)}`,
      view: 'front',
      symmetry: 'left',
      attach_on: 'body',
      attach_from: 'waist',
      attach_side: null,
      attach_joint: null,
      attach_dx: null,
      attach_dy: null,
      attach_t: 0.4,
      attach_u: null,
      attach_v: -0.7,
      measurement_kind: null,
      measurement_value_cm: null,
      ...over,
    };
    return sql`
      insert into specification_custom_points ${sql({ org_id: ORG, specification_id: specificationId, ...row })}`;
  };

  it('accepts a point attached to the body, on the left of the waist', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a point carried rigidly on the head', async () => {
    await expect(insert({
      symmetry: 'centre', attach_on: 'head', attach_from: null,
      attach_dx: 0, attach_dy: -0.05, attach_t: null, attach_v: null,
    })()).resolves.toBeDefined();
  });

  it('accepts a point on a limb, with the measurement a designer took there', async () => {
    await expect(insert({
      attach_on: 'limb', attach_from: null, attach_side: 'left', attach_joint: 'elbow',
      attach_t: null, attach_u: 0.6, attach_v: 0.2,
      measurement_kind: 'circumference', measurement_value_cm: 28.5,
    })()).resolves.toBeDefined();
  });

  /** NOT NULL, so the match is total. A key of another shape is a point the
   * reader will not load — and its id is what a rename is addressed by. */
  it('rejects an id that is not one the browser minted', async () => {
    await expectCheckViolation('specification_custom_points_key_shape',
      insert({ point_key: 'waist' }));
  });

  it('rejects a name that is blank once trimmed', async () => {
    await expectCheckViolation('specification_custom_points_label_usable',
      insert({ label: '   ' }));
  });

  it('rejects a name longer than the field accepts', async () => {
    await expectCheckViolation('specification_custom_points_label_usable',
      insert({ label: 'x'.repeat(49) }));
  });

  it('rejects a view the sketch does not have', async () => {
    await expectCheckViolation('specification_custom_points_view_valid',
      insert({ view: 'three-quarter' }));
  });

  /**
   * THE NULL HOLE THIS SCHEMA IS MOST EXPOSED TO, and the reason the CASE
   * decides IS NOT NULL before it compares. Five of the attachment columns are
   * nullable because each shape uses only its own, and `attach_from in (...)`
   * over a NULL column is UNKNOWN — not FALSE. Written the obvious way, this
   * row goes in: a body attachment with no level to hang from, which the
   * reader then drops and a designer reads as work that vanished.
   *
   * The rest of the row is deliberately WELL FORMED — `attach_v` is present
   * and on the left, where a left-only point belongs — so that
   * attachment_valid is the only constraint that can reject it. A row that
   * violates two is a test at the mercy of whichever Postgres reports first.
   */
  it('rejects a body attachment with no level, which a NULL-blind CHECK would admit', async () => {
    await expectCheckViolation('specification_custom_points_attachment_valid',
      insert({ attach_from: null }));
  });

  /** The same hole on the other shape: an offset half-given. */
  it('rejects a head attachment carrying only half its offset', async () => {
    await expectCheckViolation('specification_custom_points_attachment_valid',
      insert({
        symmetry: 'centre', attach_on: 'head', attach_from: null,
        attach_dx: 0, attach_dy: null, attach_t: null, attach_v: null,
      }));
  });

  /** One shape at a time. A body attachment carrying a limb's joint is two
   * answers to "where is this point", and the reader takes neither. */
  it('rejects a body attachment wearing a limb\'s columns', async () => {
    await expectCheckViolation('specification_custom_points_attachment_valid',
      insert({ attach_joint: 'elbow' }));
  });

  /** The ankle ends the column and starts no bracket, so it is not a level a
   * point can hang from. On the centre line, so below_hip_is_centre is
   * satisfied and cannot be the constraint that answers. */
  it('rejects a body level the column does not have', async () => {
    await expectCheckViolation('specification_custom_points_attachment_valid',
      insert({ symmetry: 'centre', attach_from: 'left-ankle', attach_v: 0 }));
  });

  it('rejects a limb joint that is not one of the six', async () => {
    await expectCheckViolation('specification_custom_points_attachment_valid',
      insert({
        attach_on: 'limb', attach_from: null, attach_side: 'left', attach_joint: 'shoulder',
        attach_t: null, attach_u: 0.6, attach_v: 0.2,
      }));
  });

  /** The reader's own bounds, to the digit: beyond them it drops the point. */
  it('rejects a coordinate outside what the reader accepts', async () => {
    await expectCheckViolation('specification_custom_points_attachment_in_range',
      insert({ attach_v: -140 }));
  });

  /**
   * Below the hips the body has no width — only legs — so `v` has nothing to
   * be a fraction of, and the only place on "the body" down there is the
   * centre line.
   */
  it('rejects a body point below the hips that is off the centre line', async () => {
    await expectCheckViolation('specification_custom_points_below_hip_is_centre',
      insert({ symmetry: 'left', attach_from: 'left-thigh', attach_v: -0.5 }));
  });

  it('accepts a body point below the hips that is on the centre line', async () => {
    await expect(insert({
      symmetry: 'centre', attach_from: 'left-knee', attach_v: 0,
    })()).resolves.toBeDefined();
  });

  /** A "left only" point attached on the right would be drawn somewhere its
   * own name says it is not. */
  it('rejects a left-only point attached on the right of the axis', async () => {
    await expectCheckViolation('specification_custom_points_symmetry_agrees',
      insert({ symmetry: 'left', attach_v: 0.7 }));
  });

  /** A symmetric point stores its LEFT marker; the right one is the mirror and
   * has no row of its own. */
  it('rejects a symmetric point stored on the right rather than mirrored', async () => {
    await expectCheckViolation('specification_custom_points_symmetry_agrees',
      insert({
        symmetry: 'symmetric', attach_on: 'limb', attach_from: null,
        attach_side: 'right', attach_joint: 'knee',
        attach_t: null, attach_u: 0.5, attach_v: 0.1,
      }));
  });

  it('rejects a centre point that is not on the axis', async () => {
    await expectCheckViolation('specification_custom_points_symmetry_agrees',
      insert({ symmetry: 'centre', attach_v: -0.3 }));
  });

  it('rejects an unknown measurement kind', async () => {
    await expectCheckViolation('specification_custom_points_measurement_readable',
      insert({ measurement_kind: 'girth', measurement_value_cm: 30 }));
  });

  /** A number with nothing to say what it measures is not a measurement. */
  it('rejects a measured value with no kind beside it', async () => {
    await expectCheckViolation('specification_custom_points_measurement_readable',
      insert({ measurement_kind: null, measurement_value_cm: 30 }));
  });

  it('rejects a measurement no body or garment could have', async () => {
    await expectCheckViolation('specification_custom_points_measurement_readable',
      insert({ measurement_kind: 'vertical', measurement_value_cm: 0.2 }));
  });

  /** A kind with no value yet is a REAL state — "this is a vertical distance
   * and nobody has taken it" — and is not the same fact as zero. */
  it('accepts a kind with no value taken yet', async () => {
    await expect(insert({
      measurement_kind: 'vertical', measurement_value_cm: null,
    })()).resolves.toBeDefined();
  });

  /** One row per point per specification. A second row for one id would be two
   * answers to where that point is. */
  it('refuses a second row for the same point on the same specification', async () => {
    const key = 'custom-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    await expect(insert({ point_key: key })()).resolves.toBeDefined();
    await expect(insert({ point_key: key })()).rejects.toThrow();
  });

  /**
   * The panel refuses a duplicate name case-insensitively and so does the
   * reader — which means a stored pair would lose the SECOND point silently.
   * Refused here instead, where it can be answered.
   */
  it('refuses two points with the same name on one view, whatever the case', async () => {
    await expect(insert({ label: 'Pocket opening' })()).resolves.toBeDefined();
    await expect(insert({ label: 'POCKET OPENING' })()).rejects.toThrow();
  });

  /** A front pocket and a back pocket are different points and may share a
   * name, which is the rule `labelProblem` states. */
  it('accepts the same name on a different view', async () => {
    await expect(insert({ view: 'front', label: 'Dart apex' })()).resolves.toBeDefined();
    await expect(insert({ view: 'back', label: 'Dart apex' })()).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * specification_pom_values — one cell: this POM, at this size
 * ──────────────────────────────────────────────────────────────────────────*/

describe('specification_pom_values: calculated or override, never negative', () => {
  let specificationPomId = '';

  beforeAll(async () => {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Grading test spec', ${sql.array(['S', 'M', 'L'])}, 'M') returning id`;
    const [pom] = await sql<{ id: string }[]>`
      insert into specification_poms (org_id, specification_id, base_value_cm)
      values (${ORG}, ${spec?.id ?? ''}, 50) returning id`;
    specificationPomId = pom?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { size_label: 'S', value_cm: 46, source: 'calculated', ...over };
    return sql`
      insert into specification_pom_values (org_id, specification_pom_id, size_label, value_cm, source)
      values (${ORG}, ${specificationPomId}, ${row.size_label as string}, ${row.value_cm as number},
              ${row.source as string})`;
  };

  it('accepts a calculated cell and an override', async () => {
    await expect(insert({ size_label: 'S', source: 'calculated' })()).resolves.toBeDefined();
    await expect(insert({ size_label: 'M', source: 'override' })()).resolves.toBeDefined();
  });

  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN. */
  it('rejects a source outside calculated|override', async () => {
    await expectCheckViolation('specification_pom_values_source_valid',
      insert({ size_label: 'L', source: 'guessed' }));
  });

  /** NOT NULL, so `>= 0` is never UNKNOWN. */
  it('rejects a negative value', async () => {
    await expectCheckViolation('specification_pom_values_nonnegative',
      insert({ size_label: 'L', value_cm: -2 }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * The coupling that holds the rest up
 * ──────────────────────────────────────────────────────────────────────────*/

/**
 * WARDROBE SPEND — what a production actually paid. Migration 0071.
 *
 * PROPOSAL: this table lives in packages/**, which is Ritik's area.
 *
 * Every CHECK here is proved by an INSERT that comes back REJECTED, naming the
 * constraint that rejected it. A test that queried `pg_constraint` and found
 * the row would pass against every version of the NULL-hole bug — the
 * constraint existed in all three sightings and simply did not fire.
 */
describe('wardrobe_spend: what a production actually paid', () => {
  /** A row that must be ACCEPTED, so every refusal below is about one field. */
  const ok = (): Record<string, unknown> => ({
    kind: 'invoice',
    change_key: `c:VESNA:p:${'a'.repeat(32)}`,
    amount_minor: 5_000_000,
    currency: 'INR',
    payee: 'Atelier Ltd',
    reference: null,
    incurred_on: '2026-09-30',
    note: null,
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const r = { ...ok(), ...over };
    return sql`
      insert into wardrobe_spend
        (org_id, script_id, kind, change_key, amount_minor, currency,
         payee, reference, incurred_on, note, created_by)
      values
        (${ORG}, ${scriptId}, ${r['kind'] as string}, ${r['change_key'] as string},
         ${r['amount_minor'] as number}, ${r['currency'] as string},
         ${r['payee'] as string | null}, ${r['reference'] as string | null},
         ${r['incurred_on'] as string}, ${r['note'] as string | null}, ${userId})`;
  };

  it('accepts a real invoice', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  /**
   * THE STRUCTURAL HALF OF THE V1 DECISION.
   *
   * A commitment and a payment are refused by the database, not discouraged by
   * a comment. With one permitted kind there is nothing for SUM(amount_minor)
   * to cross, so the double count is ABSENT rather than mitigated. When this
   * widens it widens in a migration somebody wrote on purpose.
   */
  it('refuses a kind other than invoice — the double count is closed at the column', async () => {
    await expectCheckViolation('wardrobe_spend_kind_valid', insert({ kind: 'payment' }));
    await expectCheckViolation('wardrobe_spend_kind_valid', insert({ kind: 'commitment' }));
  });

  it('refuses a currency that is not a currency', async () => {
    await expectCheckViolation('wardrobe_spend_currency_shape', insert({ currency: 'rupees' }));
  });

  /**
   * Zero is ACCEPTED — a donated or borrowed costume is a real entry at 0, and
   * refusing it would push somebody to omit the row, losing the fact that the
   * costume was sourced at all. Negative is refused: a correction is a new row,
   * and a negative amount is the shape that would bypass the chain.
   */
  it('accepts zero and refuses a negative amount', async () => {
    await expect(insert({ amount_minor: 0 })()).resolves.toBeDefined();
    await expectCheckViolation('wardrobe_spend_amount_non_negative',
      insert({ amount_minor: -1 }));
  });

  /**
   * THE ANCHOR. A bare `scenes` row uuid is the defect this schema has now met
   * four times; the column refuses it rather than trusting the next writer.
   */
  it('refuses a scenes row uuid in place of a derived key', async () => {
    await expectCheckViolation('wardrobe_spend_change_key_is_anchored',
      insert({ change_key: sceneId }));
  });

  it('refuses a change key outside the p/m/a vocabulary', async () => {
    await expectCheckViolation('wardrobe_spend_change_key_is_anchored',
      insert({ change_key: 'c:VESNA:x:abcdef' }));
  });

  /**
   * WIDTH-AGNOSTIC ON PURPOSE. `p:` is 32 hex and `m:` is 16, so a pattern
   * pinning {32} would refuse a legitimate merged-scene anchor. The CHECK's job
   * is to refuse a uuid and pin the vocabulary, not to validate a digest length.
   */
  it('accepts a 16-hex merged anchor and an added-scene anchor, not only 32-hex', async () => {
    await expect(insert({ change_key: `c:DRAGUTIN:m:${'b'.repeat(16)}` })())
      .resolves.toBeDefined();
    await expect(insert({ change_key: 'c:DRAGUTIN:a:42' })()).resolves.toBeDefined();
  });

  /**
   * THE NULLABLE ARMS. Each is `col IS NULL OR <pred>`, so an absent value is
   * admitted and a present one genuinely evaluated. Written as a PAIR — null
   * accepted, blank refused — because a test that only checked the blank would
   * pass against `btrim(col) <> ''` alone, which is the NULL hole itself.
   */
  it('accepts a null payee and refuses a blank one', async () => {
    await expect(insert({ payee: null })()).resolves.toBeDefined();
    await expectCheckViolation('wardrobe_spend_payee_usable', insert({ payee: '   ' }));
  });

  it('accepts a null reference and refuses a blank one', async () => {
    await expect(insert({ reference: null })()).resolves.toBeDefined();
    await expectCheckViolation('wardrobe_spend_reference_usable', insert({ reference: '' }));
  });

  it('accepts a null note and refuses one over 500 characters', async () => {
    await expect(insert({ note: null })()).resolves.toBeDefined();
    await expectCheckViolation('wardrobe_spend_note_short',
      insert({ note: 'x'.repeat(501) }));
  });

  it('accepts a real voided reason and refuses a blank one', async () => {
    await expect(sql`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on,
         voided_reason, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 1000, 'INR',
              '2026-09-30', 'entered against the wrong costume', ${userId})`)
      .resolves.toBeDefined();

    await expectCheckViolation('wardrobe_spend_voided_reason_usable', () => sql`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on,
         voided_reason, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 1000, 'INR',
              '2026-09-30', '  ', ${userId})`);
  });

  /**
   * SUPERSEDED AND VOIDED ARE DIFFERENT FACTS. A corrected invoice and a
   * withdrawn one mean different things to anybody reconciling against a
   * supplier's ledger, and a row claiming both leaves a reader to guess.
   */
  it('refuses a row that is both superseded and voided', async () => {
    const [first] = await sql<{ id: string }[]>`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 2000, 'INR',
              '2026-09-30', ${userId})
      returning id`;
    const target = first?.id ?? '';
    expect(target, 'the row to supersede must exist').not.toBe('');

    await expectCheckViolation('wardrobe_spend_not_both_ended', () => sql`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on,
         superseded_by, voided_reason, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 2000, 'INR',
              '2026-09-30', ${target}, 'withdrawn', ${userId})`);
  });

  /**
   * A ROW CANNOT SUPERSEDE ITSELF. `id` defaults, so the id is supplied
   * explicitly to make the self-reference expressible at all — without that the
   * constraint could never be shown to fire, which is the shape this file
   * exists to refuse.
   */
  it('refuses a row that supersedes itself', async () => {
    const selfId = '44444444-4444-4444-8444-444444444444';
    await expectCheckViolation('wardrobe_spend_supersedes_not_self', () => sql`
      insert into wardrobe_spend
        (id, org_id, script_id, change_key, amount_minor, currency, incurred_on,
         supersedes, created_by)
      values (${selfId}, ${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 3000,
              'INR', '2026-09-30', ${selfId}, ${userId})`);
  });

  it('refuses a row superseded by itself', async () => {
    const selfId = '55555555-5555-4555-8555-555555555555';
    await expectCheckViolation('wardrobe_spend_superseded_by_not_self', () => sql`
      insert into wardrobe_spend
        (id, org_id, script_id, change_key, amount_minor, currency, incurred_on,
         superseded_by, created_by)
      values (${selfId}, ${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 3000,
              'INR', '2026-09-30', ${selfId}, ${userId})`);
  });

  /**
   * NOT NULL, NOT A CHECK — so this asserts 23502 directly rather than going
   * through `expectCheckViolation`, which would fail for the right reason with
   * the wrong message. "Nothing enters a number without a human behind it"
   * (architecture.md §4.4b) is enforced by the column's nullability.
   */
  it('refuses a money row with no human behind it', async () => {
    let caught: unknown;
    try {
      await sql`
        insert into wardrobe_spend
          (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
        values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 4000, 'INR',
                '2026-09-30', null)`;
    } catch (error) { caught = error; }
    expect(caught, 'a money row with a null author was ACCEPTED').toBeDefined();
    expect((caught as { code?: string }).code, 'expected not_null_violation').toBe('23502');
  });

  /**
   * A CORRECTION DOES NOT LOSE THE ORIGINAL. This is the property the
   * append-only shape exists for, and the one `garment_choices` cannot offer.
   */
  it('a superseded row keeps its original amount and the chain is traversable', async () => {
    const [original] = await sql<{ id: string }[]>`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 7_700_000, 'INR',
              '2026-09-30', ${userId})
      returning id`;
    const originalId = original?.id ?? '';
    expect(originalId, 'the original must exist').not.toBe('');

    const [correction] = await sql<{ id: string }[]>`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on,
         supersedes, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 8_100_000, 'INR',
              '2026-09-30', ${originalId}, ${userId})
      returning id`;
    const correctionId = correction?.id ?? '';
    expect(correctionId, 'the correction must exist').not.toBe('');

    await sql`
      update wardrobe_spend set superseded_by = ${correctionId} where id = ${originalId}`;

    const [back] = await sql<{ amount_minor: string; superseded_by: string | null }[]>`
      select amount_minor, superseded_by from wardrobe_spend where id = ${originalId}`;
    expect(Number(back?.amount_minor), 'the original amount was lost').toBe(7_700_000);
    expect(back?.superseded_by, 'the chain does not point forward').toBe(correctionId);
  });

  /**
   * A ROW MAY BE SUPERSEDED BY AT MOST ONE OTHER. Without the partial unique
   * index a correction could FORK — two rows both claiming to replace one
   * original — and "which is current" would have two answers.
   */
  it('refuses a second correction of the same row', async () => {
    const [original] = await sql<{ id: string }[]>`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 1_000_000, 'INR',
              '2026-09-30', ${userId})
      returning id`;
    const originalId = original?.id ?? '';
    expect(originalId, 'the original must exist').not.toBe('');

    await expect(sql`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency, incurred_on,
         supersedes, created_by)
      values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 1_100_000, 'INR',
              '2026-09-30', ${originalId}, ${userId})`).resolves.toBeDefined();

    let caught: unknown;
    try {
      await sql`
        insert into wardrobe_spend
          (org_id, script_id, change_key, amount_minor, currency, incurred_on,
           supersedes, created_by)
        values (${ORG}, ${scriptId}, ${ok()['change_key'] as string}, 1_200_000, 'INR',
                '2026-09-30', ${originalId}, ${userId})`;
    } catch (error) { caught = error; }
    expect(caught, 'a forked correction was ACCEPTED').toBeDefined();
    expect((caught as { code?: string }).code, 'expected unique_violation').toBe('23505');
  });
});

/**
 * THE TAILOR NETWORK — the directory and the assignment. Migration 0072.
 *
 * PROPOSAL; `packages/**` is Ritik's area.
 *
 * Every CHECK is proved by an INSERT that comes back REJECTED, naming the
 * constraint that rejected it. A `pg_constraint` lookup passes against every
 * version of the NULL-hole bug — the constraint existed in all three sightings
 * and simply did not fire.
 *
 * The nullable arms are tested as PAIRS — null accepted, blank refused —
 * because a test that only checked the blank would pass against
 * `btrim(col) <> ''` alone, which IS the hole.
 */
describe('vendors: the directory a production keeps', () => {
  const ok = (): Record<string, unknown> => ({
    name: 'Kalyani Tailoring Works',
    kind: 'tailor',
    contact_name: 'R. Kalyani',
    phone: '+91 22 5550 1234',
    email: 'orders@kalyani.example',
    city: 'Mumbai',
    notes: null,
    standing: 'none',
    standing_note: null,
    standing_set_by: null,
    standing_set_at: null,
    retired_at: null,
    retired_reason: null,
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const r = { ...ok(), ...over };
    return sql`
      insert into vendors
        (org_id, name, kind, contact_name, phone, email, city, notes,
         standing, standing_note, standing_set_by, standing_set_at,
         retired_at, retired_reason, created_by)
      values
        (${ORG}, ${r['name'] as string}, ${r['kind'] as string},
         ${r['contact_name'] as string | null}, ${r['phone'] as string | null},
         ${r['email'] as string | null}, ${r['city'] as string | null},
         ${r['notes'] as string | null}, ${r['standing'] as string},
         ${r['standing_note'] as string | null},
         ${r['standing_set_by'] as string | null},
         ${r['standing_set_at'] as string | null},
         ${r['retired_at'] as string | null},
         ${r['retired_reason'] as string | null}, ${userId})`;
  };

  it('accepts a real vendor', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a vendor known only by name — contact details are optional', async () => {
    await expect(insert({
      name: 'The workshop behind the market',
      contact_name: null, phone: null, email: null, city: null,
    })()).resolves.toBeDefined();
  });

  it('refuses a blank name', async () => {
    await expectCheckViolation('vendors_name_usable', insert({ name: '   ' }));
  });

  it('refuses a kind outside the vocabulary', async () => {
    await expectCheckViolation('vendors_kind_valid', insert({ kind: 'sorcerer' }));
  });

  /**
   * THERE IS NO `verified` STANDING, AND THAT IS THE POINT.
   *
   * This product has no verification mechanism, no credential and nobody to do
   * any verifying, so the value a prototype badge would need is refused by the
   * database rather than left available for somebody to start writing.
   */
  it("refuses a 'verified' standing — there is no such thing here", async () => {
    await expectCheckViolation('vendors_standing_valid', insert({
      standing: 'verified',
      standing_set_by: userId,
      standing_set_at: '2026-09-30T00:00:00Z',
    }));
  });

  /**
   * AN ASSERTION MUST NAME ITS AUTHOR AND ITS DATE.
   *
   * A `preferred` with no author is an opinion presented as a property of the
   * business. Both directions are tested: an unattributed assertion is refused,
   * and an attribution with nothing asserted is refused too — the second is
   * what stops the columns drifting into meaning something on their own.
   */
  it('refuses a standing nobody signed', async () => {
    await expectCheckViolation('vendors_standing_is_attributed', insert({
      standing: 'preferred', standing_set_by: null, standing_set_at: null,
    }));
  });

  it('refuses an attribution with no standing to attribute', async () => {
    await expectCheckViolation('vendors_standing_is_attributed', insert({
      standing: 'none',
      standing_set_by: userId,
      standing_set_at: '2026-09-30T00:00:00Z',
    }));
  });

  it('accepts a standing that names who said so and when', async () => {
    await expect(insert({
      name: 'Preferred Workshop',
      standing: 'preferred',
      standing_note: 'Turned around the principal coat in four days.',
      standing_set_by: userId,
      standing_set_at: '2026-09-30T00:00:00Z',
    })()).resolves.toBeDefined();
  });

  /* ── the nullable arms, each as a pair ── */

  it('accepts a null contact name and refuses a blank one', async () => {
    await expect(insert({ contact_name: null })()).resolves.toBeDefined();
    await expectCheckViolation('vendors_contact_name_usable',
      insert({ contact_name: '  ' }));
  });

  it('accepts a null phone and refuses a blank one', async () => {
    await expect(insert({ phone: null })()).resolves.toBeDefined();
    await expectCheckViolation('vendors_phone_usable', insert({ phone: '' }));
  });

  it('accepts a null email and refuses something that is not an address', async () => {
    await expect(insert({ email: null })()).resolves.toBeDefined();
    await expectCheckViolation('vendors_email_shape', insert({ email: 'call them' }));
  });

  it('accepts a null city and refuses a blank one', async () => {
    await expect(insert({ city: null })()).resolves.toBeDefined();
    await expectCheckViolation('vendors_city_usable', insert({ city: '   ' }));
  });

  it('accepts a null note and refuses one over 2000 characters', async () => {
    await expect(insert({ notes: null })()).resolves.toBeDefined();
    await expectCheckViolation('vendors_notes_short',
      insert({ notes: 'x'.repeat(2001) }));
  });

  it('accepts a null standing note and refuses a blank one', async () => {
    await expect(insert({ standing_note: null })()).resolves.toBeDefined();
    await expectCheckViolation('vendors_standing_note_usable',
      insert({ standing_note: '   ' }));
  });

  /**
   * A REASON NEEDS SOMETHING TO EXPLAIN. Both arms open on IS NULL, so a vendor
   * that was never retired cannot carry a retirement reason and neither column
   * can go UNKNOWN.
   */
  it('refuses a retirement reason with no retirement', async () => {
    await expectCheckViolation('vendors_retired_reason_needs_retirement',
      insert({ retired_at: null, retired_reason: 'moved away' }));
  });

  it('accepts a retirement with its reason', async () => {
    await expect(insert({
      name: 'Closed Workshop',
      retired_at: '2026-09-30T00:00:00Z',
      retired_reason: 'The workshop closed.',
    })()).resolves.toBeDefined();
  });

  /**
   * NOT NULL, NOT A CHECK — so this asserts 23502 directly. Nothing enters a
   * claim about a real business without a human behind it.
   */
  it('refuses a vendor with no human behind it', async () => {
    let caught: unknown;
    try {
      await sql`
        insert into vendors (org_id, name, created_by)
        values (${ORG}, 'Anonymous Entry', null)`;
    } catch (error) { caught = error; }
    expect(caught, 'a vendor with a null author was ACCEPTED').toBeDefined();
    expect((caught as { code?: string }).code, 'expected not_null_violation').toBe('23502');
  });
});

describe('costume_vendor_assignments: who is making what', () => {
  let vendorId = '';
  const ANCHOR = `c:VESNA:p:${'a'.repeat(32)}`;

  const assign = (over: Record<string, unknown> = {}) => () => {
    const r = { change_key: ANCHOR, role: 'making', note: null, ...over };
    return sql`
      insert into costume_vendor_assignments
        (org_id, script_id, change_key, vendor_id, role, note, created_by)
      values (${ORG}, ${scriptId}, ${r['change_key'] as string}, ${vendorId},
              ${r['role'] as string}, ${r['note'] as string | null}, ${userId})`;
  };

  beforeAll(async () => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, created_by)
      values (${ORG}, 'Assignment Test Workshop', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    expect(vendorId, 'the fixture vendor was not created').not.toBe('');
  });

  it('accepts an assignment on a derived change key', async () => {
    await expect(assign()()).resolves.toBeDefined();
  });

  /**
   * THE ANCHOR. A `scenes` row uuid is the defect this schema has met FOUR
   * times — rows are deleted and reinserted on every re-parse — and the column
   * refuses it rather than trusting the next writer.
   */
  it('refuses a raw scenes row uuid as the change key', async () => {
    await expectCheckViolation('cva_change_key_is_anchored',
      assign({ change_key: sceneId }));
  });

  it('refuses a bare uuid of any kind', async () => {
    await expectCheckViolation('cva_change_key_is_anchored',
      assign({ change_key: '11111111-1111-4111-8111-111111111111' }));
  });

  it('refuses a change key outside the p/m/a vocabulary', async () => {
    await expectCheckViolation('cva_change_key_is_anchored',
      assign({ change_key: 'c:VESNA:x:abcdef' }));
  });

  /**
   * WIDTH-AGNOSTIC ON PURPOSE. `p:` is 32 hex and `m:` is 16, so a pattern
   * pinning {32} would refuse a legitimate merged-scene anchor. The CHECK's job
   * is to refuse a uuid and pin the vocabulary, not to validate a digest.
   */
  it('accepts a 16-hex merged anchor and an added-scene anchor', async () => {
    await expect(assign({
      change_key: `c:DRAGUTIN:m:${'b'.repeat(16)}`,
    })()).resolves.toBeDefined();
    await expect(assign({
      change_key: 'c:DRAGUTIN:a:42',
    })()).resolves.toBeDefined();
  });

  it('refuses a role outside the vocabulary', async () => {
    await expectCheckViolation('cva_role_valid', assign({ role: 'vibes' }));
  });

  it('accepts a null note and refuses a blank one', async () => {
    await expect(assign({ change_key: 'c:NOTE:a:1', note: null })())
      .resolves.toBeDefined();
    await expectCheckViolation('cva_note_short',
      assign({ change_key: 'c:NOTE:a:2', note: '   ' }));
  });

  /**
   * SEVERAL VENDORS MAY WORK ON ONE COSTUME — a maker and a supplier are both
   * real — so only the same vendor in the same role twice is a double entry.
   */
  it('allows one vendor in two roles, and refuses the same role twice', async () => {
    const key = 'c:ROLES:a:7';
    await expect(assign({ change_key: key, role: 'making' })()).resolves.toBeDefined();
    await expect(assign({ change_key: key, role: 'altering' })()).resolves.toBeDefined();

    let caught: unknown;
    try { await assign({ change_key: key, role: 'making' })(); }
    catch (error) { caught = error; }
    expect(caught, 'a duplicate vendor+role assignment was ACCEPTED').toBeDefined();
    expect((caught as { code?: string }).code, 'expected unique_violation').toBe('23505');
  });

  /**
   * A VENDOR CARRYING ASSIGNMENTS CANNOT BE DELETED OUT FROM UNDER THEM.
   *
   * CASCADE here would silently erase who made a costume. The FK is RESTRICT,
   * and the API offers retirement instead — "no longer used" and "never
   * existed" are different statements.
   */
  it('refuses to delete a vendor that is making something', async () => {
    let caught: unknown;
    try { await sql`delete from vendors where id = ${vendorId}`; }
    catch (error) { caught = error; }
    expect(caught, 'a vendor with assignments was DELETED').toBeDefined();
    expect((caught as { code?: string }).code, 'expected foreign_key_violation')
      .toBe('23503');
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * moodboards / moodboard_images — 0073
 *
 * A board attaches to EXACTLY one of a character or a costume, never neither
 * and never both — `moodboards_subject_matches_kind`, proved from all four
 * wrong shapes below, not just one. `moodboards_costume_key_shape` is proved
 * against the exact row the wrong design would have written: a raw uuid,
 * which is what a scene row id looks like and exactly what this column must
 * never hold.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('moodboards: a board attaches to a character or a costume, never neither, never both', () => {
  const VALID_COSTUME_KEY = `c:VIKTORIA:p:${'a'.repeat(32)}`;

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      subject_kind: 'character', character_id: characterId, script_id: null, costume_key: null,
      name: 'Viktoria — Act One',
      ...over,
    };
    return sql`
      insert into moodboards
        (org_id, project_id, subject_kind, character_id, script_id, costume_key, name, created_by)
      values (${ORG}, ${projectId}, ${row.subject_kind as string},
              ${row.character_id as string | null}, ${row.script_id as string | null},
              ${row.costume_key as string | null}, ${row.name as string}, ${userId}::uuid)`;
  };

  it('accepts a well-formed character board', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a well-formed costume board', async () => {
    await expect(insert({
      subject_kind: 'costume', character_id: null, script_id: scriptId, costume_key: VALID_COSTUME_KEY,
    })()).resolves.toBeDefined();
  });

  it('rejects a subject_kind outside character|costume', async () => {
    await expectCheckViolation('moodboards_subject_kind_valid', insert({ subject_kind: 'garment' }));
  });

  it('rejects a character board with no character_id', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind',
      insert({ character_id: null }));
  });

  it('rejects a character board that ALSO carries a costume_key', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind',
      insert({ costume_key: VALID_COSTUME_KEY }));
  });

  it('rejects a costume board with no costume_key', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind',
      insert({ subject_kind: 'costume', character_id: null, script_id: scriptId }));
  });

  it('rejects a costume board with no script_id', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind',
      insert({ subject_kind: 'costume', character_id: null, costume_key: VALID_COSTUME_KEY }));
  });

  it('rejects a costume board that ALSO carries a character_id', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind', insert({
      subject_kind: 'costume', script_id: scriptId, costume_key: VALID_COSTUME_KEY,
      character_id: characterId,
    }));
  });

  /**
   * THE ROW THE WRONG DESIGN WOULD HAVE WRITTEN. A scene row uuid is exactly
   * what this column must never hold — that defect has been found four times
   * in this schema — so proving the shape check refuses one is proving the
   * regression cannot reappear through this column.
   */
  it('rejects a raw uuid as a costume_key', async () => {
    await expectCheckViolation('moodboards_costume_key_shape', insert({
      subject_kind: 'costume', character_id: null, script_id: scriptId, costume_key: sceneId,
    }));
  });

  it('rejects a costume_key missing the p|m|a segment', async () => {
    await expectCheckViolation('moodboards_costume_key_shape', insert({
      subject_kind: 'costume', character_id: null, script_id: scriptId,
      costume_key: `c:VIKTORIA:${'a'.repeat(12)}`,
    }));
  });

  it('accepts the merged and added forms too, on the general vocabulary', async () => {
    await expect(insert({
      subject_kind: 'costume', character_id: null, script_id: scriptId,
      costume_key: `c:VIKTORIA:m:${'b'.repeat(16)}`,
    })()).resolves.toBeDefined();
    await expect(insert({
      subject_kind: 'costume', character_id: null, script_id: scriptId,
      costume_key: 'c:VIKTORIA:a:7',
    })()).resolves.toBeDefined();
  });

  it('rejects a blank name', async () => {
    await expectCheckViolation('moodboards_name_present', insert({ name: '   ' }));
  });
});

/**
 * 0085 — THE STUDENTS WORKSPACE'S OWN BOARD.
 *
 * Two families of refusal, and both matter. A study board must not borrow a
 * production subject (that would make it show up as a character's board), and
 * a production board must not carry study fields (that would make the two
 * kinds of board quietly one kind). The array checks are proved against the
 * exact rows `array_to_string` would otherwise wave through: a NULL element,
 * and one element posing as two lines.
 */
describe('moodboards: a study board (0085) has no production subject, and only it carries study fields', () => {
  const VALID_COSTUME_KEY = `c:VIKTORIA:p:${'c'.repeat(32)}`;

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      subject_kind: 'study', character_id: null, script_id: null, costume_key: null,
      name: 'Bengal 1920s — silhouettes', brief: null, sources: null,
      keywords: [] as (string | null)[], palette: [] as (string | null)[],
      ...over,
    };
    return sql`
      insert into moodboards
        (org_id, project_id, subject_kind, character_id, script_id, costume_key, name,
         brief, sources, keywords, palette, created_by)
      values (${ORG}, ${projectId}, ${row.subject_kind as string},
              ${row.character_id as string | null}, ${row.script_id as string | null},
              ${row.costume_key as string | null}, ${row.name as string},
              ${row.brief as string | null}, ${row.sources as string | null},
              ${sql.array(row.keywords as (string | null)[])},
              ${sql.array(row.palette as (string | null)[])}, ${userId}::uuid)`;
  };

  it('accepts a bare study board — no subject columns, no study fields yet', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a full study board at every limit', async () => {
    await expect(insert({
      brief: 'b'.repeat(1000),
      sources: 's'.repeat(2000),
      keywords: Array.from({ length: 12 }, (_, i) => `${String(i).padStart(2, '0')}${'k'.repeat(30)}`),
      palette: Array.from({ length: 12 }, (_, i) => `#${i.toString(16).padStart(6, '0')}`),
    })()).resolves.toBeDefined();
  });

  it('a production board still defaults to no keywords and no palette', async () => {
    const [row] = await sql<{ keywords: string[]; palette: string[] }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}, 'Defaults', ${userId}::uuid)
      returning keywords, palette`;
    expect(row?.keywords).toEqual([]);
    expect(row?.palette).toEqual([]);
  });

  it('rejects a study board that borrows a character', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind', insert({ character_id: characterId }));
  });

  it('rejects a study board that borrows a costume', async () => {
    await expectCheckViolation('moodboards_subject_matches_kind', insert({
      script_id: scriptId, costume_key: VALID_COSTUME_KEY,
    }));
  });

  it('rejects a brief on a character board', async () => {
    await expectCheckViolation('moodboards_brief_shape', insert({
      subject_kind: 'character', character_id: characterId, brief: 'Why this board exists',
    }));
  });

  it('rejects a blank brief and an over-long one', async () => {
    await expectCheckViolation('moodboards_brief_shape', insert({ brief: '   ' }));
    await expectCheckViolation('moodboards_brief_shape', insert({ brief: 'b'.repeat(1001) }));
  });

  it('rejects sources on a costume board, and blank sources anywhere', async () => {
    await expectCheckViolation('moodboards_sources_shape', insert({
      subject_kind: 'costume', script_id: scriptId, costume_key: VALID_COSTUME_KEY, sources: 'A museum',
    }));
    await expectCheckViolation('moodboards_sources_shape', insert({ sources: '  ' }));
    await expectCheckViolation('moodboards_sources_shape', insert({ sources: 's'.repeat(2001) }));
  });

  it('rejects keywords on a character board', async () => {
    await expectCheckViolation('moodboards_keywords_shape', insert({
      subject_kind: 'character', character_id: characterId, keywords: ['opulent'],
    }));
  });

  it('rejects a thirteenth keyword', async () => {
    await expectCheckViolation('moodboards_keywords_shape', insert({
      keywords: Array.from({ length: 13 }, (_, i) => `word${i}`),
    }));
  });

  /** THE ROW `array_to_string` WOULD WAVE THROUGH: it skips NULL elements. */
  it('rejects a NULL keyword', async () => {
    await expectCheckViolation('moodboards_keywords_shape', insert({ keywords: ['faded', null] }));
  });

  it('rejects an empty, padded or over-long keyword', async () => {
    await expectCheckViolation('moodboards_keywords_shape', insert({ keywords: ['faded', ''] }));
    await expectCheckViolation('moodboards_keywords_shape', insert({ keywords: [' faded'] }));
    await expectCheckViolation('moodboards_keywords_shape', insert({ keywords: ['faded '] }));
    await expectCheckViolation('moodboards_keywords_shape', insert({ keywords: ['k'.repeat(33)] }));
  });

  /** ONE ELEMENT POSING AS TWO LINES: each half would pass the per-line regex. */
  it('rejects a keyword containing a newline', async () => {
    await expectCheckViolation('moodboards_keywords_shape', insert({ keywords: ['faded\nopulent'] }));
  });

  it('rejects a palette on a costume board', async () => {
    await expectCheckViolation('moodboards_palette_shape', insert({
      subject_kind: 'costume', script_id: scriptId, costume_key: VALID_COSTUME_KEY, palette: ['#aa3322'],
    }));
  });

  it('rejects a colour that is not lowercase #rrggbb', async () => {
    await expectCheckViolation('moodboards_palette_shape', insert({ palette: ['#AA3322'] }));
    await expectCheckViolation('moodboards_palette_shape', insert({ palette: ['red'] }));
    await expectCheckViolation('moodboards_palette_shape', insert({ palette: ['#aa33'] }));
    await expectCheckViolation('moodboards_palette_shape', insert({ palette: ['#aa3322', ''] }));
  });

  it('rejects a NULL colour, a thirteenth colour, and two colours in one element', async () => {
    await expectCheckViolation('moodboards_palette_shape', insert({ palette: ['#aa3322', null] }));
    await expectCheckViolation('moodboards_palette_shape', insert({
      palette: Array.from({ length: 13 }, (_, i) => `#${i.toString(16).padStart(6, '0')}`),
    }));
    await expectCheckViolation('moodboards_palette_shape', insert({ palette: ['#aa3322\n#bb4433'] }));
  });
});

describe('moodboard_images: derived key, observed size, closed media types', () => {
  let boardId = '';
  beforeAll(async () => {
    const rows = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, 'Image rig', ${userId}::uuid)
      returning id`;
    boardId = rows[0]?.id ?? '';
  });

  const HASH = 'f'.repeat(64);
  // A FUNCTION, NOT A CONSTANT: `projectId` is populated by the file's own
  // `beforeAll`, which runs after `describe` bodies are collected. A `const`
  // computed here would close over the empty string it started as — this
  // table's own bug, in its own test, if it were not lazy.
  const key = (): string => `orgs/${ORG}/projects/${projectId}/${HASH}`;

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row: {
      storage_key: string; content_hash: string; byte_size: number; media_type: string;
      category: string | undefined; note: string | null | undefined;
    } = {
      storage_key: key(), content_hash: HASH, byte_size: 40_000, media_type: 'image/jpeg',
      category: undefined, note: undefined,
      ...over,
    };
    return sql`
      insert into moodboard_images (
        org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by
        ${row.category === undefined ? sql`` : sql`, category`}
        ${row.note === undefined ? sql`` : sql`, note`}
      )
      values (
        ${ORG}, ${boardId}::uuid, ${row.storage_key}, ${row.content_hash},
        ${row.byte_size}, ${row.media_type}, ${userId}::uuid
        ${row.category === undefined ? sql`` : sql`, ${row.category}`}
        ${row.note === undefined ? sql`` : sql`, ${row.note}`}
      )`;
  };

  it('accepts a well-formed image row', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('rejects a content_hash that is not 64 hex characters', async () => {
    await expectCheckViolation('moodboard_images_content_hash_shape',
      insert({ content_hash: 'not-a-hash' }));
  });

  /**
   * ENDS WITH `/` + HASH ON PURPOSE, so `..._key_ends_with_hash` is satisfied
   * and this row trips ONLY the shape check. A malformed key that also fails
   * to end in the claimed hash would be refused by the neighbouring
   * constraint instead, reporting a pass for the wrong reason — the exact
   * failure mode two earlier rounds here were lost to.
   */
  it('rejects a storage_key outside the orgs/.../projects/.../<hash> shape', async () => {
    await expectCheckViolation('moodboard_images_storage_key_shape',
      insert({ storage_key: `reference/whatever/${HASH}` }));
  });

  /**
   * THE ROW A DERIVATION BUG WOULD WRITE: a key derived from one hash sitting
   * beside a DIFFERENT claimed hash. Both are individually well-formed, which
   * is exactly why they need their own constraint rather than relying on the
   * two shape checks above to catch it by coincidence.
   */
  it('rejects a storage_key whose tail does not match content_hash', async () => {
    await expectCheckViolation('moodboard_images_key_ends_with_hash', insert({
      storage_key: `orgs/${ORG}/projects/${projectId}/${'0'.repeat(64)}`,
      content_hash: HASH,
    }));
  });

  it('rejects a zero or negative byte_size', async () => {
    await expectCheckViolation('moodboard_images_byte_size_sane', insert({ byte_size: 0 }));
  });

  it('rejects a byte_size over 25 MiB', async () => {
    await expectCheckViolation('moodboard_images_byte_size_sane', insert({ byte_size: 26_214_401 }));
  });

  it('rejects a media type outside the closed raster-image list', async () => {
    await expectCheckViolation('moodboard_images_media_type_valid',
      insert({ media_type: 'video/mp4' }));
    await expectCheckViolation('moodboard_images_media_type_valid',
      insert({ media_type: 'image/svg+xml' }));
  });

  // 0079
  it('defaults an unspecified category to other, not to NULL', async () => {
    const hash = '1'.repeat(64);
    const [row] = await sql<{ category: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${boardId}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning category`;
    expect(row?.category).toBe('other');
  });

  it('rejects a category outside the eight-value vocabulary', async () => {
    const hash = '3'.repeat(64);
    await expectCheckViolation('moodboard_images_category_valid', insert({
      category: 'mood', content_hash: hash, storage_key: `orgs/${ORG}/projects/${projectId}/${hash}`,
    }));
  });

  it('rejects an empty-string note — NULL means "nothing written", not this', async () => {
    const hash = '4'.repeat(64);
    await expectCheckViolation('moodboard_images_note_shape', insert({
      note: '', content_hash: hash, storage_key: `orgs/${ORG}/projects/${projectId}/${hash}`,
    }));
  });

  it('rejects a note over 500 characters', async () => {
    const hash = '5'.repeat(64);
    await expectCheckViolation('moodboard_images_note_shape', insert({
      note: 'x'.repeat(501), content_hash: hash, storage_key: `orgs/${ORG}/projects/${projectId}/${hash}`,
    }));
  });

  it('accepts a NULL note', async () => {
    const hash = '2'.repeat(64);
    await expect(insert({
      note: null, content_hash: hash, storage_key: `orgs/${ORG}/projects/${projectId}/${hash}`,
    })()).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * moodboard_images source columns — 0085
 *
 * A Pinterest import stores a CANONICAL link and a named confirmation; every
 * test below inserts the row its constraint exists to refuse and names the
 * constraint that refused it. Each row gets its own hash so a neighbouring
 * unique index can never be what fired.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('moodboard_images sources: canonical link, confirmed rights (0085)', () => {
  let boardId = '';
  beforeAll(async () => {
    const rows = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, 'Source rig', ${userId}::uuid)
      returning id`;
    boardId = rows[0]?.id ?? '';
  });

  let n = 0;
  const PIN = 'https://www.pinterest.com/pin/123456789/';
  const insert = (over: Record<string, unknown> = {}) => () => {
    n += 1;
    const hash = n.toString(16).padStart(64, 'a');
    const row = {
      source_kind: 'pinterest_link' as string, source_url: PIN as string | null,
      source_title: null as string | null, source_author: null as string | null,
      rights_confirmed_by: userId as string | null, rights_confirmed_at: new Date() as Date | null,
      ...over,
    };
    return sql`
      insert into moodboard_images (
        org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by,
        source_kind, source_url, source_title, source_author, rights_confirmed_by, rights_confirmed_at
      ) values (
        ${ORG}, ${boardId}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
        'image/jpeg', ${userId}::uuid, ${row.source_kind}, ${row.source_url}, ${row.source_title},
        ${row.source_author}, ${row.rights_confirmed_by}::uuid, ${row.rights_confirmed_at}
      )`;
  };

  it('accepts a canonical pin link and a canonical image address', async () => {
    await expect(insert()()).resolves.toBeDefined();
    await expect(insert({
      source_url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123.jpg',
      source_title: 'Red floral dress', source_author: 'A Creator',
    })()).resolves.toBeDefined();
  });

  it('defaults an existing-style row to upload, with no source fields', async () => {
    const hash = 'b'.repeat(64);
    const [row] = await sql<{ source_kind: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${boardId}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning source_kind`;
    expect(row?.source_kind).toBe('upload');
  });

  it('rejects a source_kind outside the closed list', async () => {
    await expectCheckViolation('moodboard_images_source_kind_valid', insert({ source_kind: 'scraped' }));
  });

  it('rejects a pinterest_link row with NO url — the NULL the regex alone would admit', async () => {
    await expectCheckViolation('moodboard_images_pinterest_source_url_canonical', insert({ source_url: null }));
  });

  it('rejects the pasted share link, which carries an invite code', async () => {
    await expectCheckViolation('moodboard_images_pinterest_source_url_canonical', insert({
      source_url: 'https://www.pinterest.com/pin/123456789/sent/?invite_code=abc&sender=999',
    }));
  });

  it('rejects a regional host and a titled pin path — only the rewritten form is stored', async () => {
    await expectCheckViolation('moodboard_images_pinterest_source_url_canonical', insert({
      source_url: 'https://in.pinterest.com/pin/123456789/',
    }));
    await expectCheckViolation('moodboard_images_pinterest_source_url_canonical', insert({
      source_url: 'https://www.pinterest.com/pin/red-dress--123456789/',
    }));
  });

  it('rejects an image address with a query string', async () => {
    await expectCheckViolation('moodboard_images_pinterest_source_url_canonical', insert({
      source_url: 'https://i.pinimg.com/736x/ab/cd/x.jpg?track=1',
    }));
  });

  it('rejects a pinterest_link row with no confirmation', async () => {
    await expectCheckViolation('moodboard_images_pinterest_rights_confirmed', insert({
      rights_confirmed_by: null, rights_confirmed_at: null,
    }));
  });

  it('rejects half a confirmation on any row — who without when, when without who', async () => {
    await expectCheckViolation('moodboard_images_rights_pair', insert({
      source_kind: 'upload', source_url: null, rights_confirmed_at: null,
    }));
    await expectCheckViolation('moodboard_images_rights_pair', insert({
      source_kind: 'upload', source_url: null, rights_confirmed_by: null,
    }));
  });

  it('rejects an empty or over-long title', async () => {
    await expectCheckViolation('moodboard_images_source_title_shape', insert({ source_title: '   ' }));
    await expectCheckViolation('moodboard_images_source_title_shape', insert({ source_title: 'x'.repeat(301) }));
  });

  it('rejects an empty or over-long creator', async () => {
    await expectCheckViolation('moodboard_images_source_author_shape', insert({ source_author: '' }));
    await expectCheckViolation('moodboard_images_source_author_shape', insert({ source_author: 'x'.repeat(201) }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * moodboard_images back view — 0086
 *
 * The CHECK is proved like every other one here. The unique index and the
 * composite foreign key are proved the same way — the offending row is
 * INSERTed and the refusal must name the constraint — because "the index
 * exists" passes whether or not it refuses the row it is for.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('moodboard_images back view: same board, one per front, never itself (0086)', () => {
  let boardA = '';
  let boardB = '';
  let n = 0;
  beforeAll(async () => {
    const make = async (name: string) => (await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, ${name}, ${userId}::uuid)
      returning id`)[0]?.id ?? '';
    boardA = await make('Back rig A');
    boardB = await make('Back rig B');
  });

  const image = async (board: string, backOf: string | null = null): Promise<string> => {
    n += 1;
    const hash = n.toString(16).padStart(64, 'c');
    const [row] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by, back_of_image_id)
      values (${ORG}, ${board}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000, 'image/png',
              ${userId}::uuid, ${backOf}::uuid)
      returning id`;
    return row?.id ?? '';
  };

  async function refusedBy(name: string, code: string, run: () => Promise<unknown>): Promise<void> {
    let caught: unknown;
    try { await run(); } catch (error) { caught = error; }
    expect(caught, `the row was ACCEPTED — ${name} did not refuse it`).toBeDefined();
    const e = caught as { code?: string; constraint_name?: string };
    expect(e.code).toBe(code);
    expect(e.constraint_name).toBe(name);
  }

  it('accepts a back on the same board, and an image with no back', async () => {
    const front = await image(boardA);
    await expect(image(boardA, front)).resolves.toBeDefined();
  });

  it('refuses an image that is its own back', async () => {
    const id = await image(boardA);
    await expectCheckViolation('moodboard_images_back_not_self', () => sql`
      update moodboard_images set back_of_image_id = id where id = ${id}::uuid`);
  });

  it('refuses a back whose front is on another board', async () => {
    const front = await image(boardA);
    await refusedBy('moodboard_images_back_of_same_board_fk', '23503', () => image(boardB, front));
  });

  it('refuses a second back for the same front', async () => {
    const front = await image(boardA);
    await image(boardA, front);
    await refusedBy('moodboard_images_back_of_unique', '23505', () => image(boardA, front));
  });

  it('deleting a front deletes its back view too', async () => {
    const front = await image(boardA);
    const back = await image(boardA, front);
    await sql`delete from moodboard_images where id = ${front}::uuid`;
    const left = await sql`select 1 from moodboard_images where id = ${back}::uuid`;
    expect(left).toHaveLength(0);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * moodboard_image_edits — 0087
 *
 * Every CHECK refuses its row by name; the composite foreign key refuses a
 * base from another image; the two unique constraints refuse a repeated seq
 * and a repeated Idempotency-Key on one image.
 * ──────────────────────────────────────────────────────────────────────────*/

describe('moodboard_image_edits: append-only versions of a reference (0087)', () => {
  let imageA = '';
  let imageB = '';
  let n = 0;
  beforeAll(async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, 'Edit rig', ${userId}::uuid) returning id`;
    const image = async (hash: string) => (await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? ''}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 100, 'image/png', ${userId}::uuid)
      returning id`)[0]?.id ?? '';
    imageA = await image('d'.repeat(64));
    imageB = await image('9'.repeat(64));
  });

  const row = (over: Record<string, unknown> = {}) => {
    n += 1;
    const hash = n.toString(16).padStart(64, '7');
    return {
      moodboard_image_id: imageA, seq: 100 + n, base_edit_id: null as string | null, request_key: `key-${n}`,
      prompt: 'Edit this photo of a garment.', pins_snapshot: [{ id: 'p', label: 'Collar' }] as unknown,
      storage_key: `orgs/${ORG}/projects/${projectId}/${hash}`, content_hash: hash, byte_size: 500,
      media_type: 'image/png', width: 256, height: 256, provider: 'fake', model: 'gpt-image-2',
      input_tokens: 10, output_tokens: 196, cost_usd: '0.00593' as string | null,
      ...over,
    };
  };
  const insert = (over: Record<string, unknown> = {}) => async (): Promise<string> => {
    const r = row(over);
    const [inserted] = await sql<{ id: string }[]>`
      insert into moodboard_image_edits
        (org_id, project_id, moodboard_image_id, run_id, seq, base_edit_id, request_key, prompt, pins_snapshot,
         storage_key, content_hash, byte_size, media_type, width, height, provider, model, input_tokens, output_tokens,
         cost_usd, created_by)
      values (${ORG}, ${projectId}, ${r.moodboard_image_id}::uuid, gen_random_uuid(), ${r.seq}, ${r.base_edit_id}::uuid,
              ${r.request_key}, ${r.prompt}, ${sql.json(r.pins_snapshot as never)}, ${r.storage_key}, ${r.content_hash},
              ${r.byte_size}, ${r.media_type}, ${r.width}, ${r.height}, ${r.provider}, ${r.model},
              ${r.input_tokens}, ${r.output_tokens}, ${r.cost_usd}, ${userId}::uuid)
      returning id`;
    return inserted?.id ?? '';
  };

  async function refusedBy(name: string, code: string, run: () => Promise<unknown>): Promise<void> {
    let caught: unknown;
    try { await run(); } catch (error) { caught = error; }
    expect(caught, `ACCEPTED — ${name} did not refuse it`).toBeDefined();
    const e = caught as { code?: string; constraint_name?: string };
    expect(e.code).toBe(code);
    expect(e.constraint_name).toBe(name);
  }

  it('accepts a well-formed edit, and an unknown cost as NULL', async () => {
    await expect(insert()()).resolves.toBeDefined();
    await expect(insert({ cost_usd: null })()).resolves.toBeDefined();
  });

  it.each([
    ['moodboard_image_edits_seq_positive', { seq: 0 }],
    ['moodboard_image_edits_request_key_present', { request_key: '   ' }],
    ['moodboard_image_edits_prompt_present', { prompt: ' ' }],
    ['moodboard_image_edits_pins_snapshot_shape', { pins_snapshot: [] }],
    ['moodboard_image_edits_pins_snapshot_shape', { pins_snapshot: { id: 'not-an-array' } }],
    ['moodboard_image_edits_media_type_png', { media_type: 'image/jpeg' }],
    ['moodboard_image_edits_dimensions_positive', { width: 0 }],
    ['moodboard_image_edits_provider_valid', { provider: 'midjourney' }],
    ['moodboard_image_edits_model_present', { model: '' }],
    ['moodboard_image_edits_tokens_non_negative', { input_tokens: -1 }],
    ['moodboard_image_edits_cost_non_negative', { cost_usd: '-0.01' }],
    ['moodboard_image_edits_byte_size_sane', { byte_size: 0 }],
  ])('%s refuses %o', async (name, over) => {
    await expectCheckViolation(name, insert(over));
  });

  it('refuses a malformed hash, a malformed key, and a key that does not end with its hash', async () => {
    await expectCheckViolation('moodboard_image_edits_content_hash_shape', insert({ content_hash: 'x' }));
    const h = 'e'.repeat(64);
    await expectCheckViolation('moodboard_image_edits_storage_key_shape', insert({ storage_key: `elsewhere/${h}`, content_hash: h }));
    await expectCheckViolation('moodboard_image_edits_key_ends_with_hash', insert({
      storage_key: `orgs/${ORG}/projects/${projectId}/${'f'.repeat(64)}`, content_hash: h,
    }));
  });

  it('refuses a base edit from another image, by the composite foreign key', async () => {
    const onB = await insert({ moodboard_image_id: imageB })();
    await refusedBy('moodboard_image_edits_base_same_image_fk', '23503', insert({ base_edit_id: onB }));
    const onA = await insert()();
    await expect(insert({ base_edit_id: onA })()).resolves.toBeDefined();
  });

  it('refuses a repeated seq and a repeated Idempotency-Key on one image', async () => {
    await insert({ seq: 900, request_key: 'same-click' })();
    await refusedBy('moodboard_image_edits_seq_unique', '23505', insert({ seq: 900 }));
    await refusedBy('moodboard_image_edits_request_key_unique', '23505', insert({ request_key: 'same-click' }));
    // The same key on ANOTHER image is the other half of the same click.
    await expect(insert({ request_key: 'same-click', moodboard_image_id: imageB })()).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * moodboard comments — 0088
 * ──────────────────────────────────────────────────────────────────────────*/

describe('moodboard comment threads and comments (0088)', () => {
  let imageId = '';
  let pinId = '';
  let editId = '';
  beforeAll(async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, 'Comment rig', ${userId}::uuid) returning id`;
    const hash = '8'.repeat(64);
    imageId = (await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? ''}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 100, 'image/png', ${userId}::uuid)
      returning id`)[0]?.id ?? '';
    pinId = (await sql<{ id: string }[]>`
      insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
      values (${ORG}, ${imageId}::uuid, 'detail', 'Collar', 'Widen it', 0.5, 0.5, ${userId}::uuid) returning id`)[0]?.id ?? '';
    const eh = '6'.repeat(64);
    editId = (await sql<{ id: string }[]>`
      insert into moodboard_image_edits (org_id, project_id, moodboard_image_id, run_id, seq, request_key, prompt, pins_snapshot,
        storage_key, content_hash, byte_size, media_type, width, height, provider, model, input_tokens, output_tokens, created_by)
      values (${ORG}, ${projectId}, ${imageId}::uuid, gen_random_uuid(), 1, 'c', 'p', ${sql.json([{ id: 'x' }])},
        ${`orgs/${ORG}/projects/${projectId}/${eh}`}, ${eh}, 1, 'image/png', 1, 1, 'fake', 'gpt-image-2', 1, 1, ${userId}::uuid)
      returning id`)[0]?.id ?? '';
  });

  const thread = (over: Record<string, unknown> = {}) => () => {
    const r = {
      anchor_kind: 'image', annotation_id: null as string | null, pin_label_snapshot: null as string | null,
      point_x: null as number | null, point_y: null as number | null, edit_id: null as string | null,
      status: 'open', resolved_by: null as string | null, resolved_at: null as Date | null, ...over,
    };
    return sql<{ id: string }[]>`
      insert into moodboard_comment_threads (org_id, project_id, moodboard_image_id, anchor_kind, annotation_id,
        pin_label_snapshot, point_x, point_y, edit_id, status, resolved_by, resolved_at, created_by)
      values (${ORG}, ${projectId}, ${imageId}::uuid, ${r.anchor_kind}, ${r.annotation_id}::uuid, ${r.pin_label_snapshot},
        ${r.point_x}, ${r.point_y}, ${r.edit_id}::uuid, ${r.status}, ${r.resolved_by}::uuid, ${r.resolved_at}, ${userId}::uuid)
      returning id`;
  };

  it('accepts one well-formed thread of every kind', async () => {
    await expect(thread()()).resolves.toHaveLength(1);
    await expect(thread({ anchor_kind: 'pin', annotation_id: pinId, pin_label_snapshot: 'Collar' })()).resolves.toHaveLength(1);
    await expect(thread({ anchor_kind: 'point', point_x: 0.1, point_y: 0.9 })()).resolves.toHaveLength(1);
    await expect(thread({ anchor_kind: 'edit', edit_id: editId })()).resolves.toHaveLength(1);
    await expect(thread({ anchor_kind: 'edit', edit_id: editId, point_x: 0.2, point_y: 0.3 })()).resolves.toHaveLength(1);
  });

  it.each([
    ['moodboard_comment_threads_anchor_kind_valid', { anchor_kind: 'scene' }],
    ['moodboard_comment_threads_anchor_matches_kind', { anchor_kind: 'image', point_x: 0.5, point_y: 0.5 }],
    ['moodboard_comment_threads_anchor_matches_kind', { anchor_kind: 'pin' }],
    ['moodboard_comment_threads_anchor_matches_kind', { anchor_kind: 'pin', pin_label_snapshot: 'Collar', point_x: 0.1, point_y: 0.1 }],
    ['moodboard_comment_threads_anchor_matches_kind', { anchor_kind: 'point' }],
    ['moodboard_comment_threads_anchor_matches_kind', { anchor_kind: 'point', point_x: 0.1, point_y: 0.1, edit_id: 'EDIT' }],
    ['moodboard_comment_threads_anchor_matches_kind', { anchor_kind: 'edit' }],
    ['moodboard_comment_threads_point_pair', { anchor_kind: 'edit', edit_id: 'EDIT', point_x: 0.5 }],
    ['moodboard_comment_threads_point_x_range', { anchor_kind: 'point', point_x: 1.5, point_y: 0.5 }],
    ['moodboard_comment_threads_point_y_range', { anchor_kind: 'point', point_x: 0.5, point_y: -0.1 }],
    ['moodboard_comment_threads_snapshot_shape', { anchor_kind: 'pin', pin_label_snapshot: '  ' }],
    ['moodboard_comment_threads_status_valid', { status: 'archived' }],
    ['moodboard_comment_threads_resolution_matches_status', { status: 'resolved' }],
    ['moodboard_comment_threads_resolution_matches_status', { resolved_by: 'USER', resolved_at: new Date() }],
    ['moodboard_comment_threads_resolved_pair', { status: 'resolved', resolved_by: 'USER' }],
  ])('%s refuses %o', async (name, over) => {
    const resolved = Object.fromEntries(Object.entries(over).map(([k, v]) => [k, v === 'EDIT' ? editId : v === 'USER' ? userId : v]));
    await expectCheckViolation(name, thread(resolved));
  });

  it('a pin thread outlives its pin: the annotation goes NULL, the snapshot stays', async () => {
    const pin2 = (await sql<{ id: string }[]>`
      insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
      values (${ORG}, ${imageId}::uuid, 'detail', 'Hem', 'Shorten', 0.5, 0.9, ${userId}::uuid) returning id`)[0]?.id ?? '';
    const [t] = await thread({ anchor_kind: 'pin', annotation_id: pin2, pin_label_snapshot: 'Hem' })();
    await sql`delete from moodboard_image_annotations where id = ${pin2}::uuid`;
    const [after] = await sql<{ annotation_id: string | null; pin_label_snapshot: string }[]>`
      select annotation_id, pin_label_snapshot from moodboard_comment_threads where id = ${t?.id ?? ''}::uuid`;
    expect(after).toEqual({ annotation_id: null, pin_label_snapshot: 'Hem' });
  });

  it('a deleted comment holds no text; a live one holds 1 to 4,000 characters', async () => {
    const [t] = await thread()();
    const insert = (body: string, deleted: boolean) => () => sql`
      insert into moodboard_comments (org_id, thread_id, author_id, body, deleted_at)
      values (${ORG}, ${t?.id ?? ''}::uuid, ${userId}::uuid, ${body}, ${deleted ? new Date() : null})`;
    await expect(insert('Looks right to me', false)()).resolves.toBeDefined();
    await expect(insert('', true)()).resolves.toBeDefined();
    await expectCheckViolation('moodboard_comments_body_matches_deleted', insert('still here', true));
    await expectCheckViolation('moodboard_comments_body_matches_deleted', insert('   ', false));
    await expectCheckViolation('moodboard_comments_body_matches_deleted', insert('x'.repeat(4001), false));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * pinterest connections and oauth states — 0089
 * ──────────────────────────────────────────────────────────────────────────*/

describe('pinterest connections: encrypted tokens, one per person (0089)', () => {
  const ENC = 'v1:bm9uY2U=:Y2lwaGVy:dGFn';
  let other = '';
  beforeAll(async () => {
    other = (await sql<{ id: string }[]>`insert into users (email) values ('pinterest-other@test') returning id`)[0]?.id ?? '';
  });
  const connection = (over: Record<string, unknown> = {}) => () => {
    const r = { user_id: userId, access: ENC, refresh: ENC, status: 'active', username: 'maker' as string | null, ...over };
    return sql`
      insert into pinterest_connections (org_id, user_id, access_token_enc, refresh_token_enc, access_expires_at,
        refresh_expires_at, scopes, pinterest_username, status)
      values (${ORG}, ${r.user_id}::uuid, ${r.access}, ${r.refresh}, now(), now(), 'boards:read', ${r.username}, ${r.status})`;
  };

  it('accepts an encrypted connection, and refuses a second one for the same person', async () => {
    await expect(connection()()).resolves.toBeDefined();
    let caught: unknown;
    try { await connection()(); } catch (error) { caught = error; }
    expect((caught as { constraint_name?: string }).constraint_name).toBe('pinterest_connections_user_unique');
  });

  it('refuses a plaintext token in either column', async () => {
    await expectCheckViolation('pinterest_connections_access_encrypted', connection({ user_id: other, access: 'pina_plaintexttoken' }));
    await expectCheckViolation('pinterest_connections_refresh_encrypted', connection({ user_id: other, refresh: 'pinr_plaintexttoken' }));
  });

  it('refuses an unknown status and an empty username', async () => {
    await expectCheckViolation('pinterest_connections_status_valid', connection({ user_id: other, status: 'expired' }));
    await expectCheckViolation('pinterest_connections_username_shape', connection({ user_id: other, username: ' ' }));
  });

  it('refuses a state that is not 64 hex characters', async () => {
    await expectCheckViolation('pinterest_oauth_states_state_shape', () => sql`
      insert into pinterest_oauth_states (state, org_id, user_id, expires_at) values ('short', ${ORG}, ${userId}::uuid, now())`);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * moodboard_images stock source — 0090
 * ──────────────────────────────────────────────────────────────────────────*/

describe('moodboard_images stock photos: credited, linked (0090)', () => {
  let boardId = '';
  let n = 0;
  beforeAll(async () => {
    boardId = (await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, 'Stock rig', ${userId}::uuid) returning id`)[0]?.id ?? '';
  });
  const insert = (over: Record<string, unknown> = {}) => () => {
    n += 1;
    const hash = n.toString(16).padStart(64, '5');
    const r = {
      source_kind: 'stock', source_url: 'https://www.pexels.com/photo/coat-1/' as string | null,
      source_author: 'Ana' as string | null, source_author_url: 'https://www.pexels.com/@ana' as string | null, ...over,
    };
    return sql`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by,
        source_kind, source_url, source_author, source_author_url)
      values (${ORG}, ${boardId}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 100, 'image/jpeg',
        ${userId}::uuid, ${r.source_kind}, ${r.source_url}, ${r.source_author}, ${r.source_author_url})`;
  };

  it('accepts a credited stock photo', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it.each([
    [{ source_url: null }],
    [{ source_url: 'https://www.pinterest.com/pin/1/' }],
    [{ source_author: null }],
    [{ source_author_url: null }],
    [{ source_author_url: 'https://evil.example/@ana' }],
  ])('refuses a stock row missing its credit or link: %o', async (over) => {
    await expectCheckViolation('moodboard_images_stock_credited', insert(over));
  });

  it('refuses an author link that is not https or is too long, on any row', async () => {
    await expectCheckViolation('moodboard_images_source_author_url_shape', insert({ source_kind: 'upload', source_url: null, source_author_url: 'http://x.example/' }));
    await expectCheckViolation('moodboard_images_source_author_url_shape', insert({ source_kind: 'upload', source_url: null, source_author_url: `https://${'x'.repeat(500)}` }));
  });

  it('still refuses a source kind outside the list', async () => {
    await expectCheckViolation('moodboard_images_source_kind_valid', insert({ source_kind: 'unsplash' }));
  });
});

describe('merchandise_collections: named, project-scoped', () => {
  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { name: 'Launch Collection', description: null as string | null, ...over };
    return sql`
      insert into merchandise_collections (org_id, project_id, name, description, created_by)
      values (${ORG}, ${projectId}::uuid, ${row.name as string}, ${row.description as string | null},
              ${userId}::uuid)`;
  };

  it('accepts a well-formed collection', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('rejects a blank name', async () => {
    await expectCheckViolation('merchandise_collections_name_present', insert({ name: '   ' }));
  });

  it('rejects a description over 2000 characters', async () => {
    await expectCheckViolation('merchandise_collections_description_shape',
      insert({ description: 'x'.repeat(2001) }));
  });

  it('accepts a NULL description', async () => {
    await expect(insert({ description: null })()).resolves.toBeDefined();
  });
});

describe('merchandise_products: a closed catalogue, a sane pack size', () => {
  let collectionId = '';
  beforeAll(async () => {
    const rows = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Product rig', ${userId}::uuid)
      returning id`;
    collectionId = rows[0]?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { product_type: 'tshirt', name: 'Classic Tee', pack_size: 1, ...over };
    return sql`
      insert into merchandise_products (org_id, collection_id, product_type, name, pack_size, created_by)
      values (${ORG}, ${collectionId}::uuid, ${row.product_type as string}, ${row.name as string},
              ${row.pack_size as number}, ${userId}::uuid)`;
  };

  it('accepts a well-formed product', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  // 0135 added preview36's caps, mugs and posters, so the refused type is one no
  // migration has named — 'cap' was this test's example until it became real.
  it('rejects a product type outside the catalogue', async () => {
    await expectCheckViolation('merchandise_products_type_valid', insert({ product_type: 'jacket' }));
  });

  it('accepts the three types 0135 added: cap, mug, poster', async () => {
    for (const productType of ['cap', 'mug', 'poster']) {
      await expect(insert({ product_type: productType, name: `A ${productType}` })()).resolves.toBeDefined();
    }
  });

  it('rejects a blank name', async () => {
    await expectCheckViolation('merchandise_products_name_present', insert({ name: '' }));
  });

  it('rejects a zero pack size — a pack of nothing is not a product', async () => {
    await expectCheckViolation('merchandise_products_pack_size_positive', insert({ pack_size: 0 }));
  });

  it('rejects a pack size over 24', async () => {
    await expectCheckViolation('merchandise_products_pack_size_positive', insert({ pack_size: 25 }));
  });

  it('defaults an unspecified pack size to 1', async () => {
    const [row] = await sql<{ pack_size: number }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'hoodie', 'Default pack', ${userId}::uuid)
      returning pack_size`;
    expect(row?.pack_size).toBe(1);
  });
});

describe('merchandise_bundles: named, collection-scoped (0084)', () => {
  let collectionId = '';
  beforeAll(async () => {
    const rows = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Bundle rig', ${userId}::uuid)
      returning id`;
    collectionId = rows[0]?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { name: 'Launch Pack', description: null as string | null, ...over };
    return sql`
      insert into merchandise_bundles (org_id, collection_id, name, description, created_by)
      values (${ORG}, ${collectionId}::uuid, ${row.name as string}, ${row.description}, ${userId}::uuid)`;
  };

  it('accepts a well-formed bundle, with a null description', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a bundle with a real description', async () => {
    await expect(insert({ description: 'The three launch-weekend items.' })()).resolves.toBeDefined();
  });

  it('rejects a blank name', async () => {
    await expectCheckViolation('merchandise_bundles_name_present', insert({ name: '' }));
  });

  it('rejects a name over 120 characters', async () => {
    await expectCheckViolation('merchandise_bundles_name_present', insert({ name: 'x'.repeat(121) }));
  });

  it('rejects a description over 2000 characters', async () => {
    await expectCheckViolation('merchandise_bundles_description_shape', insert({ description: 'x'.repeat(2001) }));
  });

  it('cascades to its own items, never to the member products, when the bundle is deleted', async () => {
    const [bundle] = await sql<{ id: string }[]>`
      insert into merchandise_bundles (org_id, collection_id, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'Disposable bundle', ${userId}::uuid) returning id`;
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'tshirt', 'Bundle member tee', ${userId}::uuid) returning id`;
    await sql`
      insert into merchandise_bundle_items (org_id, bundle_id, product_id, position)
      values (${ORG}, ${bundle?.id ?? null}::uuid, ${product?.id ?? null}::uuid, 0)`;

    await sql`delete from merchandise_bundles where id = ${bundle?.id ?? null}::uuid`;

    const [items] = await sql<{ n: number }[]>`
      select count(*)::int as n from merchandise_bundle_items where bundle_id = ${bundle?.id ?? null}::uuid`;
    expect(items?.n).toBe(0);
    const [stillProduct] = await sql<{ n: number }[]>`
      select count(*)::int as n from merchandise_products where id = ${product?.id ?? null}::uuid`;
    expect(stillProduct?.n).toBe(1);
  });
});

describe('merchandise_bundle_items: a product in a bundle, never duplicated, never a quantity', () => {
  let collectionId = '';
  let bundleId = '';
  let productId = '';
  beforeAll(async () => {
    const [collection] = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Bundle item rig', ${userId}::uuid) returning id`;
    collectionId = collection?.id ?? '';
    const [bundle] = await sql<{ id: string }[]>`
      insert into merchandise_bundles (org_id, collection_id, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'Item rig bundle', ${userId}::uuid) returning id`;
    bundleId = bundle?.id ?? '';
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'hoodie', 'Item rig hoodie', ${userId}::uuid) returning id`;
    productId = product?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = { bundle_id: bundleId, product_id: productId, position: 0, ...over };
    return sql`
      insert into merchandise_bundle_items (org_id, bundle_id, product_id, position)
      values (${ORG}, ${row.bundle_id as string}::uuid, ${row.product_id as string}::uuid, ${row.position as number})`;
  };

  it('accepts a well-formed membership row', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('rejects a negative position — display order only, never a quantity', async () => {
    await expectCheckViolation('merchandise_bundle_items_position_non_negative', insert({ position: -1 }));
  });

  it('refuses the SAME product twice in the SAME bundle', async () => {
    const [freshProduct] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'tshirt', 'Fresh for the duplicate test', ${userId}::uuid)
      returning id`;
    const freshProductId = freshProduct?.id ?? '';
    await insert({ product_id: freshProductId })();
    await expect(insert({ product_id: freshProductId })()).rejects.toMatchObject({ code: '23505' });
  });

  it('allows the SAME product in a DIFFERENT bundle — the uniqueness is per-bundle, not global', async () => {
    const [freshProduct] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'tshirt', 'Fresh for the cross-bundle test', ${userId}::uuid)
      returning id`;
    const freshProductId = freshProduct?.id ?? '';
    await insert({ product_id: freshProductId })();
    const [otherBundle] = await sql<{ id: string }[]>`
      insert into merchandise_bundles (org_id, collection_id, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'A second bundle, same product', ${userId}::uuid) returning id`;
    await expect(insert({ bundle_id: otherBundle?.id ?? '', product_id: freshProductId })()).resolves.toBeDefined();
  });

  it('removes only ITS OWN membership row, never the product itself, when the product is deleted', async () => {
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'bag', 'Disposable bundle member', ${userId}::uuid) returning id`;
    await insert({ product_id: product?.id ?? '' })();

    // No DELETE route exists for a product today (see merchandise.ts's own
    // route list) — this proves the CONSTRAINT's own honest answer, the
    // same discipline every other "what happens if this is ever deleted"
    // test in this file already follows for a row nothing can delete yet.
    await sql`delete from merchandise_products where id = ${product?.id ?? null}::uuid`;

    const [items] = await sql<{ n: number }[]>`
      select count(*)::int as n from merchandise_bundle_items where product_id = ${product?.id ?? null}::uuid`;
    expect(items?.n).toBe(0);
    const [stillBundle] = await sql<{ n: number }[]>`
      select count(*)::int as n from merchandise_bundles where id = ${bundleId}::uuid`;
    expect(stillBundle?.n).toBe(1);
  });
});

describe('merchandise_designs: a derived print-source FK, a bounded colour, an object config', () => {
  let productId = '';
  let imageId = '';
  let conceptId = '';
  beforeAll(async () => {
    const [collection] = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Design rig', ${userId}::uuid)
      returning id`;
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collection?.id ?? null}::uuid, 'tshirt', 'Design rig tee', ${userId}::uuid)
      returning id`;
    productId = product?.id ?? '';

    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Design rig board', ${userId}::uuid)
      returning id`;
    const hash = 'a'.repeat(64);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    imageId = image?.id ?? '';

    const [request] = await sql<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${image?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;
    const conceptHash = 'd4'.repeat(32);
    const [concept] = await sql<{ id: string }[]>`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt, created_by)
      values (${ORG}, ${request?.id ?? null}::uuid, ${`orgs/${ORG}/design-requests/${request?.id}/${conceptHash}.png`},
              1024, 1024, 'openai', 'gpt-image-2', 'A design rig concept.', ${userId}::uuid)
      returning id`;
    conceptId = concept?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row: {
      name: string; garment_color_hex: string; print_source_kind: string | null;
      print_source_moodboard_image_id: string | null; print_source_design_request_concept_id: string | null;
      back_print_source_kind: string | null;
      back_print_source_moodboard_image_id: string | null;
      back_print_source_design_request_concept_id: string | null;
      config: unknown;
    } = {
      name: 'First pass', garment_color_hex: '#1c1814',
      print_source_kind: null, print_source_moodboard_image_id: null, print_source_design_request_concept_id: null,
      back_print_source_kind: null, back_print_source_moodboard_image_id: null,
      back_print_source_design_request_concept_id: null,
      config: {},
      ...over,
    };
    return sql`
      insert into merchandise_designs
        (org_id, product_id, name, garment_color_hex, print_source_kind,
         print_source_moodboard_image_id, print_source_design_request_concept_id,
         back_print_source_kind, back_print_source_moodboard_image_id,
         back_print_source_design_request_concept_id, config, created_by)
      values (${ORG}, ${productId}::uuid, ${row.name}, ${row.garment_color_hex}, ${row.print_source_kind},
              ${row.print_source_moodboard_image_id}, ${row.print_source_design_request_concept_id},
              ${row.back_print_source_kind}, ${row.back_print_source_moodboard_image_id},
              ${row.back_print_source_design_request_concept_id},
              ${sql.json(row.config as never)}, ${userId}::uuid)`;
  };

  it('accepts a well-formed design with no print source', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a design naming a real moodboard image as its print source', async () => {
    await expect(insert({
      print_source_kind: 'moodboard_image', print_source_moodboard_image_id: imageId,
    })()).resolves.toBeDefined();
  });

  it('accepts a design naming a real generated concept as its print source (0082)', async () => {
    await expect(insert({
      print_source_kind: 'design_request_concept', print_source_design_request_concept_id: conceptId,
    })()).resolves.toBeDefined();
  });

  it('rejects an unrecognised print source kind', async () => {
    await expectCheckViolation('merchandise_designs_print_source_kind_valid',
      insert({ print_source_kind: 'uploaded_file' }));
  });

  it('rejects a moodboard-kind row that also carries a concept id', async () => {
    await expectCheckViolation('merchandise_designs_print_source_matches_kind', insert({
      print_source_kind: 'moodboard_image',
      print_source_moodboard_image_id: imageId,
      print_source_design_request_concept_id: conceptId,
    }));
  });

  it('rejects a concept-kind row that also carries a moodboard image id', async () => {
    await expectCheckViolation('merchandise_designs_print_source_matches_kind', insert({
      print_source_kind: 'design_request_concept',
      print_source_moodboard_image_id: imageId,
      print_source_design_request_concept_id: conceptId,
    }));
  });

  it('rejects a kind-less row that still carries a moodboard image id', async () => {
    await expectCheckViolation('merchandise_designs_print_source_matches_kind',
      insert({ print_source_moodboard_image_id: imageId }));
  });

  it('rejects a kind-less row that still carries a concept id', async () => {
    await expectCheckViolation('merchandise_designs_print_source_matches_kind',
      insert({ print_source_design_request_concept_id: conceptId }));
  });

  it('rejects a blank name', async () => {
    await expectCheckViolation('merchandise_designs_name_present', insert({ name: ' ' }));
  });

  it('rejects a malformed colour', async () => {
    await expectCheckViolation('merchandise_designs_color_shape', insert({ garment_color_hex: 'oxblood' }));
    await expectCheckViolation('merchandise_designs_color_shape', insert({ garment_color_hex: '#fff' }));
  });

  it('rejects a config that is not a json object', async () => {
    await expectCheckViolation('merchandise_designs_config_is_object', insert({ config: [] }));
    await expectCheckViolation('merchandise_designs_config_is_object', insert({ config: 'print' }));
  });

  it('defaults an unspecified config to an empty object, never NULL', async () => {
    const [row] = await sql<{ config: Record<string, unknown> }[]>`
      insert into merchandise_designs (org_id, product_id, name, created_by)
      values (${ORG}, ${productId}::uuid, 'Default config', ${userId}::uuid)
      returning config`;
    expect(row?.config).toEqual({});
  });

  /**
   * THE LINK SURVIVES THE REFERENCE IT POINTED TO BEING DELETED.
   *
   * Not a restrict, not a cascade: deleting the moodboard image a design once
   * printed from must neither block that delete nor take the design down with
   * it. This is the one assertion that proves `ON DELETE SET NULL` is wired,
   * not merely declared in the migration's prose.
   */
  it('keeps the design when its print-source image is deleted, with the reference cleared', async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Deleted-source rig', ${userId}::uuid)
      returning id`;
    const hash = 'b'.repeat(64);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    const [design] = await sql<{ id: string }[]>`
      insert into merchandise_designs (org_id, product_id, name, print_source_kind, print_source_moodboard_image_id, created_by)
      values (${ORG}, ${productId}::uuid, 'Soon-orphaned print', 'moodboard_image', ${image?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;

    await sql`delete from moodboard_images where id = ${image?.id ?? null}::uuid`;

    const [after] = await sql<{ print_source_kind: string | null; print_source_moodboard_image_id: string | null }[]>`
      select print_source_kind, print_source_moodboard_image_id from merchandise_designs where id = ${design?.id ?? null}::uuid`;
    // THE KIND SURVIVES, NEVER SILENTLY RESET — "collect, do not apply",
    // same rule `design_requests.targetOrphaned` already follows for its own
    // merchandise arm (0081).
    expect(after?.print_source_kind).toBe('moodboard_image');
    expect(after?.print_source_moodboard_image_id).toBeNull();
  });

  /** Same shape, for the generated-concept side of the pair (0082) — a
   * concept can be deleted (it is append-only, not immutable-forever; see
   * 0081's own GRANT comment), and a design that once printed from it must
   * survive that exactly the way it survives a deleted moodboard image. */
  it('keeps the design when its print-source concept is deleted, with the reference cleared', async () => {
    const [request] = await sql<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${imageId}::uuid, ${userId}::uuid)
      returning id`;
    const conceptHash = 'e5'.repeat(32);
    const [concept] = await sql<{ id: string }[]>`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt, created_by)
      values (${ORG}, ${request?.id ?? null}::uuid, ${`orgs/${ORG}/design-requests/${request?.id}/${conceptHash}.png`},
              1024, 1024, 'openai', 'gpt-image-2', 'A soon-deleted concept.', ${userId}::uuid)
      returning id`;
    const [design] = await sql<{ id: string }[]>`
      insert into merchandise_designs
        (org_id, product_id, name, print_source_kind, print_source_design_request_concept_id, created_by)
      values (${ORG}, ${productId}::uuid, 'Soon-orphaned concept print', 'design_request_concept',
              ${concept?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;

    await sql`delete from design_request_concepts where id = ${concept?.id ?? null}::uuid`;

    const [after] = await sql<{
      print_source_kind: string | null; print_source_design_request_concept_id: string | null;
    }[]>`
      select print_source_kind, print_source_design_request_concept_id
      from merchandise_designs where id = ${design?.id ?? null}::uuid`;
    expect(after?.print_source_kind).toBe('design_request_concept');
    expect(after?.print_source_design_request_concept_id).toBeNull();
  });

  /**
   * THE BACK VIEW'S PRINT SOURCE (0083) — the identical discriminated pair,
   * independent of the front's. A design can print a different image on
   * each side; neither column set constrains the other.
   */
  it('accepts independent front and back print sources on the same design', async () => {
    await expect(insert({
      print_source_kind: 'moodboard_image', print_source_moodboard_image_id: imageId,
      back_print_source_kind: 'design_request_concept', back_print_source_design_request_concept_id: conceptId,
    })()).resolves.toBeDefined();
  });

  it('accepts a back print source with no front one set', async () => {
    await expect(insert({
      back_print_source_kind: 'moodboard_image', back_print_source_moodboard_image_id: imageId,
    })()).resolves.toBeDefined();
  });

  it('rejects an unrecognised back print source kind', async () => {
    await expectCheckViolation('merchandise_designs_back_print_source_kind_valid',
      insert({ back_print_source_kind: 'uploaded_file' }));
  });

  it('rejects a back moodboard-kind row that also carries a back concept id', async () => {
    await expectCheckViolation('merchandise_designs_back_print_source_matches_kind', insert({
      back_print_source_kind: 'moodboard_image',
      back_print_source_moodboard_image_id: imageId,
      back_print_source_design_request_concept_id: conceptId,
    }));
  });

  it('rejects a back concept-kind row that also carries a back moodboard image id', async () => {
    await expectCheckViolation('merchandise_designs_back_print_source_matches_kind', insert({
      back_print_source_kind: 'design_request_concept',
      back_print_source_moodboard_image_id: imageId,
      back_print_source_design_request_concept_id: conceptId,
    }));
  });

  it('rejects a kind-less back row that still carries a back moodboard image id', async () => {
    await expectCheckViolation('merchandise_designs_back_print_source_matches_kind',
      insert({ back_print_source_moodboard_image_id: imageId }));
  });

  it('rejects a kind-less back row that still carries a back concept id', async () => {
    await expectCheckViolation('merchandise_designs_back_print_source_matches_kind',
      insert({ back_print_source_design_request_concept_id: conceptId }));
  });

  it('keeps the design when its BACK print-source image is deleted, with the reference cleared and the front untouched', async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Back-source rig', ${userId}::uuid)
      returning id`;
    const frontHash = 'f6'.repeat(32);
    const backHash = 'c7'.repeat(32);
    const [frontImage] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${frontHash}`}, ${frontHash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    const [backImage] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${backHash}`}, ${backHash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    const [design] = await sql<{ id: string }[]>`
      insert into merchandise_designs
        (org_id, product_id, name, print_source_kind, print_source_moodboard_image_id,
         back_print_source_kind, back_print_source_moodboard_image_id, created_by)
      values (${ORG}, ${productId}::uuid, 'Front survives, back orphans', 'moodboard_image', ${frontImage?.id ?? null}::uuid,
              'moodboard_image', ${backImage?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;

    await sql`delete from moodboard_images where id = ${backImage?.id ?? null}::uuid`;

    const [after] = await sql<{
      print_source_moodboard_image_id: string | null;
      back_print_source_kind: string | null; back_print_source_moodboard_image_id: string | null;
    }[]>`
      select print_source_moodboard_image_id, back_print_source_kind, back_print_source_moodboard_image_id
      from merchandise_designs where id = ${design?.id ?? null}::uuid`;
    expect(after?.print_source_moodboard_image_id).toBe(frontImage?.id);
    expect(after?.back_print_source_kind).toBe('moodboard_image');
    expect(after?.back_print_source_moodboard_image_id).toBeNull();
  });
});

describe('moodboard_image_annotations: a point, a closed vocabulary, a required instruction', () => {
  let imageId = '';
  beforeAll(async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Annotation rig', ${userId}::uuid)
      returning id`;
    const hash = '7'.repeat(64);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    imageId = image?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      type: 'neckline', label: 'Neckline', comment: 'Convert this into a round neckline.',
      x: 0.5, y: 0.2, ...over,
    };
    return sql`
      insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
      values (${ORG}, ${imageId}::uuid, ${row.type as string}, ${row.label as string}, ${row.comment as string},
              ${row.x as number}, ${row.y as number}, ${userId}::uuid)`;
  };

  it('accepts a well-formed annotation', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('rejects a type outside the ten-value vocabulary', async () => {
    await expectCheckViolation('moodboard_image_annotations_type_valid', insert({ type: 'mood' }));
  });

  it('rejects a blank label', async () => {
    await expectCheckViolation('moodboard_image_annotations_label_present', insert({ label: '   ' }));
  });

  it('rejects a blank comment — a marker with no instruction is not a complete annotation', async () => {
    await expectCheckViolation('moodboard_image_annotations_comment_present', insert({ comment: '' }));
  });

  it('rejects a comment over 1000 characters', async () => {
    await expectCheckViolation('moodboard_image_annotations_comment_present', insert({ comment: 'x'.repeat(1001) }));
  });

  it('rejects coordinates outside 0..1', async () => {
    await expectCheckViolation('moodboard_image_annotations_x_in_range', insert({ x: -0.01 }));
    await expectCheckViolation('moodboard_image_annotations_x_in_range', insert({ x: 1.01 }));
    await expectCheckViolation('moodboard_image_annotations_y_in_range', insert({ y: -0.01 }));
    await expectCheckViolation('moodboard_image_annotations_y_in_range', insert({ y: 1.01 }));
  });

  it('accepts the boundary values 0 and 1', async () => {
    await expect(insert({ x: 0, y: 0 })()).resolves.toBeDefined();
    await expect(insert({ x: 1, y: 1 })()).resolves.toBeDefined();
  });
});

describe('design_requests: a discriminated target, the same shape moodboards already uses', () => {
  let imageId = '';
  let collectionId = '';
  let productId = '';
  beforeAll(async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Design request rig', ${userId}::uuid)
      returning id`;
    const hash = '8'.repeat(64);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    imageId = image?.id ?? '';

    const [collection] = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Design request rig', ${userId}::uuid)
      returning id`;
    collectionId = collection?.id ?? '';
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${collectionId}::uuid, 'tshirt', 'Design request rig tee', ${userId}::uuid)
      returning id`;
    productId = product?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      moodboard_image_id: imageId as string | null,
      requested_changes: 'Use a round neckline and reduce the embroidery density.',
      target_kind: 'unset', target_merchandise_product_id: null as string | null,
      target_script_id: null as string | null, target_costume_key: null as string | null,
      ...over,
    };
    return sql`
      insert into design_requests
        (org_id, project_id, moodboard_image_id, requested_changes, target_kind,
         target_merchandise_product_id, target_script_id, target_costume_key, created_by)
      values (${ORG}, ${projectId}::uuid, ${row.moodboard_image_id}, ${row.requested_changes as string},
              ${row.target_kind as string}, ${row.target_merchandise_product_id},
              ${row.target_script_id}, ${row.target_costume_key}, ${userId}::uuid)`;
  };

  it('accepts a well-formed unset-target request', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a merchandise-target request', async () => {
    await expect(insert({ target_kind: 'merchandise', target_merchandise_product_id: productId })()).resolves.toBeDefined();
  });

  it('accepts a costume-target request', async () => {
    const costumeKey = `c:ANNOTATOR:p:${'d'.repeat(32)}`;
    await expect(insert({
      target_kind: 'costume', target_script_id: scriptId, target_costume_key: costumeKey,
    })()).resolves.toBeDefined();
  });

  it('rejects a target kind outside the three-value vocabulary', async () => {
    await expectCheckViolation('design_requests_target_kind_valid', insert({ target_kind: 'costume_plot' }));
  });

  // NOT a rejection case, deliberately: a 'merchandise' request with no
  // product id is exactly the ORPHANED shape `target_merchandise_product_id`'s
  // own `ON DELETE SET NULL` produces once the targeted product is deleted —
  // see `design_requests_target_matches_kind`'s own comment. Demanding a
  // product id here would make that delete fail. Covered by the "orphans a
  // merchandise target" test below, via the real delete path rather than a
  // row inserted directly in this shape.
  it('accepts a merchandise target with no product id — the orphaned shape, reachable by a real delete, not refused', async () => {
    await expect(insert({ target_kind: 'merchandise' })()).resolves.toBeDefined();
  });

  it('rejects an unset target that still names a product', async () => {
    await expectCheckViolation('design_requests_target_matches_kind',
      insert({ target_kind: 'unset', target_merchandise_product_id: productId }));
  });

  it('rejects a costume target missing either half of the pair', async () => {
    await expectCheckViolation('design_requests_target_matches_kind',
      insert({ target_kind: 'costume', target_script_id: scriptId }));
    await expectCheckViolation('design_requests_target_matches_kind',
      insert({ target_kind: 'costume', target_costume_key: `c:X:p:${'e'.repeat(32)}` }));
  });

  it('rejects a costume target naming both a product and a costume key', async () => {
    await expectCheckViolation('design_requests_target_matches_kind', insert({
      target_kind: 'costume', target_script_id: scriptId,
      target_costume_key: `c:X:p:${'f'.repeat(32)}`, target_merchandise_product_id: productId,
    }));
  });

  it('rejects a malformed costume key — a span-extent hash or a scene row uuid, the two shapes that have destroyed records in this schema before', async () => {
    await expectCheckViolation('design_requests_costume_key_shape', insert({
      target_kind: 'costume', target_script_id: scriptId,
      target_costume_key: '11111111-2222-3333-4444-555555555555',
    }));
  });

  it('rejects requested_changes over 4000 characters', async () => {
    await expectCheckViolation('design_requests_requested_changes_shape',
      insert({ requested_changes: 'x'.repeat(4001) }));
  });

  it('defaults an unspecified requested_changes to empty, and target_kind to unset', async () => {
    const [row] = await sql<{ requested_changes: string; target_kind: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${imageId}::uuid, ${userId}::uuid)
      returning requested_changes, target_kind`;
    expect(row?.requested_changes).toBe('');
    expect(row?.target_kind).toBe('unset');
  });

  it('keeps the request when its reference image is deleted, with the reference cleared', async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Deleted-reference rig', ${userId}::uuid)
      returning id`;
    const hash = '9'.repeat(64);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    const [request] = await sql<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${image?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;

    await sql`delete from moodboard_images where id = ${image?.id ?? null}::uuid`;

    const [after] = await sql<{ moodboard_image_id: string | null }[]>`
      select moodboard_image_id from design_requests where id = ${request?.id ?? null}::uuid`;
    expect(after?.moodboard_image_id).toBeNull();
  });

  it('ORPHANS a merchandise target when its product is deleted — the kind survives, never dropped or re-keyed', async () => {
    const [disposableCollection] = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'Disposable rig', ${userId}::uuid)
      returning id`;
    const [disposableProduct] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${ORG}, ${disposableCollection?.id ?? null}::uuid, 'bag', 'Disposable bag', ${userId}::uuid)
      returning id`;
    const [request] = await sql<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, target_kind, target_merchandise_product_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${imageId}::uuid, 'merchandise', ${disposableProduct?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;

    // THE DELETE ITSELF MUST SUCCEED — proof the SET NULL it triggers does
    // not then fail the row's own CHECK (the exact mistake the migration's
    // comment on this constraint describes and this test exists to pin).
    await expect(
      sql`delete from merchandise_products where id = ${disposableProduct?.id ?? null}::uuid`,
    ).resolves.toBeDefined();

    const [after] = await sql<{ target_kind: string; target_merchandise_product_id: string | null }[]>`
      select target_kind, target_merchandise_product_id from design_requests where id = ${request?.id ?? null}::uuid`;
    // NEVER DROPPED, NEVER RE-KEYED: `target_kind` still says 'merchandise' —
    // this is an ORPHANED target, a fact for the API to report, not a reason
    // to silently fall back to 'unset'.
    expect(after?.target_kind).toBe('merchandise');
    expect(after?.target_merchandise_product_id).toBeNull();
  });
});

describe('design_request_annotations: a join, scoped and cascading', () => {
  it('links a request to an annotation, and both sides cascade on delete', async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Join rig', ${userId}::uuid)
      returning id`;
    const hash = 'a1'.repeat(32);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    const [annotation] = await sql<{ id: string }[]>`
      insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
      values (${ORG}, ${image?.id ?? null}::uuid, 'sleeve', 'Sleeve', 'Use this sleeve shape.', 0.3, 0.4, ${userId}::uuid)
      returning id`;
    const [request] = await sql<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${image?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;

    await sql`
      insert into design_request_annotations (org_id, design_request_id, annotation_id)
      values (${ORG}, ${request?.id ?? null}::uuid, ${annotation?.id ?? null}::uuid)`;

    const [linked] = await sql<{ n: number }[]>`
      select count(*)::int as n from design_request_annotations where design_request_id = ${request?.id ?? null}::uuid`;
    expect(linked?.n).toBe(1);

    await sql`delete from moodboard_image_annotations where id = ${annotation?.id ?? null}::uuid`;
    const [afterAnnotationDelete] = await sql<{ n: number }[]>`
      select count(*)::int as n from design_request_annotations where design_request_id = ${request?.id ?? null}::uuid`;
    expect(afterAnnotationDelete?.n).toBe(0);
  });
});

describe('design_request_concepts: append-only, a bounded cost, positive dimensions', () => {
  let requestId = '';
  beforeAll(async () => {
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Concept rig', ${userId}::uuid)
      returning id`;
    const hash = 'b2'.repeat(32);
    const [image] = await sql<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? null}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 40000,
              'image/jpeg', ${userId}::uuid)
      returning id`;
    const [request] = await sql<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, created_by)
      values (${ORG}, ${projectId}::uuid, ${image?.id ?? null}::uuid, ${userId}::uuid)
      returning id`;
    requestId = request?.id ?? '';
  });

  const insert = (over: Record<string, unknown> = {}) => () => {
    const row = {
      storage_key: `orgs/${ORG}/design-requests/${requestId}/${'c3'.repeat(32)}.png`,
      width: 1024, height: 1024, provider: 'openai', model: 'gpt-image-2',
      prompt: 'A round neckline, reduced embroidery density.',
      input_tokens: 42, output_tokens: 196, cost_usd: 0.006, ...over,
    };
    return sql`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt,
         input_tokens, output_tokens, cost_usd, created_by)
      values (${ORG}, ${requestId}::uuid, ${row.storage_key as string}, ${row.width as number},
              ${row.height as number}, ${row.provider as string}, ${row.model as string}, ${row.prompt as string},
              ${row.input_tokens as number}, ${row.output_tokens as number}, ${row.cost_usd as number | null},
              ${userId}::uuid)`;
  };

  it('accepts a well-formed concept', async () => {
    await expect(insert()()).resolves.toBeDefined();
  });

  it('accepts a NULL cost — unknown, never assumed zero', async () => {
    await expect(insert({ cost_usd: null })()).resolves.toBeDefined();
  });

  it('rejects non-positive dimensions', async () => {
    await expectCheckViolation('design_request_concepts_dimensions_positive', insert({ width: 0 }));
    await expectCheckViolation('design_request_concepts_dimensions_positive', insert({ height: -1 }));
  });

  it('rejects a blank prompt', async () => {
    await expectCheckViolation('design_request_concepts_prompt_present', insert({ prompt: '   ' }));
  });

  it('rejects a negative cost', async () => {
    await expectCheckViolation('design_request_concepts_cost_non_negative', insert({ cost_usd: -0.01 }));
  });

  it('two attempts for the same request are both kept — append-only, never an overwrite', async () => {
    await insert()();
    await insert()();
    const [row] = await sql<{ n: number }[]>`
      select count(*)::int as n from design_request_concepts where design_request_id = ${requestId}::uuid`;
    expect(row?.n).toBeGreaterThanOrEqual(2);
  });
});

describe('costumes.scene_key: the fourth sighting, refused at the table', () => {
  const costume = (over: Record<string, unknown> = {}) => (): Promise<unknown> => {
    const row = { scene_key: 'p:' + 'a'.repeat(32), ...over };
    return sql`
      insert into costumes (org_id, project_id, character_id, scene_key, name, config)
      values (${ORG}, ${projectId}::uuid, ${characterId}::uuid,
              ${row['scene_key'] as string | null}, 'Court jacket', ${sql.json({} as never)})
      returning id`;
  };

  it('accepts a parsed scene key', async () => {
    await expect(costume()()).resolves.toBeDefined();
  });

  it('accepts a merged key, an added key, and an unresolvable mark', async () => {
    await expect(costume({ scene_key: 'm:' + 'b'.repeat(16) })()).resolves.toBeDefined();
    await expect(costume({ scene_key: 'a:7' })()).resolves.toBeDefined();
    await expect(costume({ scene_key: 'u:3f2504e0-4f89-41d3-9a0c-0305e82c3301' })())
      .resolves.toBeDefined();
  });

  /**
   * NULL IS A DIFFERENT FACT FROM UNRESOLVABLE. A costume may hang off no scene
   * at all — a character's general look — and that is NULL. `u:` means "this
   * costume named a scene we can no longer name", which is what a re-parse
   * before 0075 produced. The CHECK decides the NULL case first and totally,
   * so this row is accepted rather than slipping through as UNKNOWN.
   */
  it('accepts NULL — a costume may belong to no scene', async () => {
    await expect(costume({ scene_key: null })()).resolves.toBeDefined();
  });

  /** THE DEFECT ITSELF, refused by the column rather than by a convention. */
  it('REJECTS a raw scenes row uuid — the thing a re-parse empties', async () => {
    await expectCheckViolation('costumes_scene_key_shape',
      costume({ scene_key: sceneId }));
  });

  it('REJECTS a bare uuid of any kind', async () => {
    await expectCheckViolation('costumes_scene_key_shape',
      costume({ scene_key: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }));
  });

  it('REJECTS a fingerprint of the wrong width', async () => {
    await expectCheckViolation('costumes_scene_key_shape',
      costume({ scene_key: 'p:' + 'a'.repeat(31) }));
  });

  it('REJECTS a key outside the p/m/a/u vocabulary', async () => {
    await expectCheckViolation('costumes_scene_key_shape',
      costume({ scene_key: 'scene-12' }));
  });
});

describe('production_houses: a house is an entity, and retiring is not deleting', () => {
  let houseId = '';

  const house = (over: Record<string, unknown> = {}) => (): Promise<unknown> => {
    const row = {
      org_id: ORG, name: 'Backlot Films', created_by: userId,
      retired_at: null as string | null, ...over,
    };
    return sql`
      insert into production_houses (org_id, name, created_by, retired_at)
      values (${row['org_id'] as string}, ${row['name'] as string},
              ${row['created_by'] as string}, ${row['retired_at'] as string | null})
      returning id`;
  };

  it('accepts a named house asserted by a person', async () => {
    const rows = await house({ name: 'Accepted House' })() as { id: string }[];
    houseId = rows[0]?.id ?? '';
    expect(houseId, 'the fixture house was not created').not.toBe('');
  });

  it('refuses a blank name', async () => {
    await expectCheckViolation('production_houses_name_usable', house({ name: '   ' }));
  });

  it('refuses a name of nothing at all', async () => {
    await expectCheckViolation('production_houses_name_usable', house({ name: '' }));
  });

  it('refuses a name past 200 characters', async () => {
    await expectCheckViolation('production_houses_name_usable',
      house({ name: 'H'.repeat(201) }));
  });

  /**
   * THE NULL HOLE, ON THE ONE COLUMN HERE THAT HAS ONE.
   *
   * `retired_at` is nullable — most houses are not retired — so
   * `retired_at >= created_at` alone would be UNKNOWN for every live house and
   * UNKNOWN is not FALSE. The constraint is written `IS NULL OR ...` so the
   * NULL case is decided first by a total predicate, and these two tests are
   * what distinguish a constraint that fires from one that merely exists.
   */
  it('accepts a NULL retired_at — a live house is the common case', async () => {
    await expect(house({ name: 'Still Working', retired_at: null })())
      .resolves.toBeDefined();
  });

  it('refuses a retirement that predates the house', async () => {
    await expectCheckViolation('production_houses_retired_after_created',
      house({ name: 'Backwards House', retired_at: '1999-01-01T00:00:00Z' }));
  });

  /**
   * CASE AND WHITESPACE ARE ONE HOUSE. ANYTHING ELSE IS TWO.
   *
   * This is the line 0074 draws and the reason it is a unique INDEX rather
   * than a merge in the backfill: a total normalisation cannot be wrong about
   * a pair it collapses, and everything beyond it needs a person. The second
   * test here is the important one — it asserts the schema does NOT merge a
   * plausible duplicate, because a wrong merge is indistinguishable from an
   * intended one afterwards.
   */
  it('refuses the same house differing only by case and padding', async () => {
    await expect(house({ name: 'Folded Pictures' })()).resolves.toBeDefined();
    let caught: unknown;
    try {
      await house({ name: '  folded PICTURES ' })();
    } catch (error) { caught = error; }
    const e = caught as { code?: string } | undefined;
    expect(e?.code, 'a case variant was accepted as a second house').toBe('23505');
  });

  it('keeps two plausibly-same houses as two rows, and merges nothing', async () => {
    await expect(house({ name: 'Dharma Productions' })()).resolves.toBeDefined();
    await expect(house({ name: 'Dharma Prod.' })()).resolves.toBeDefined();
    const [n] = await sql<{ c: string }[]>`
      select count(*)::text as c from production_houses
      where org_id = ${ORG} and name like 'Dharma%'`;
    expect(n?.c, 'the schema merged a suggestion it should only have reported').toBe('2');
  });

  /** created_by is NOT NULL: a house is somebody's assertion that it exists. */
  it('refuses a house nobody asserted', async () => {
    let caught: unknown;
    try {
      await sql`
        insert into production_houses (org_id, name, created_by)
        values (${ORG}, 'Unattributed House', null)`;
    } catch (error) { caught = error; }
    const e = caught as { code?: string } | undefined;
    expect(e?.code, 'an unattributed house was accepted').toBe('23502');
  });

  it('is linkable from a project, and retiring does not unlink it', async () => {
    await sql`update projects set production_house_id = ${houseId} where id = ${projectId}`;
    await sql`update production_houses set retired_at = now() where id = ${houseId}`;
    const [p] = await sql<{ production_house_id: string | null }[]>`
      select production_house_id from projects where id = ${projectId}`;
    expect(p?.production_house_id, 'retiring a house emptied the link').toBe(houseId);
    await sql`update production_houses set retired_at = null where id = ${houseId}`;
  });
});

describe('content_types: a vocabulary, with the same shape rules as element_categories', () => {
  const type = (over: Record<string, unknown> = {}) => (): Promise<unknown> => {
    const row = { key: 'web_short', label: 'Web Short', description: 'A short made for a feed.', sort: 60, ...over };
    return sql`
      insert into content_types (key, label, description, sort)
      values (${row['key'] as string}, ${row['label'] as string},
              ${row['description'] as string}, ${row['sort'] as number})`;
  };

  /* 0074 shipped five; 0136 adds the four more that preview36's Content Types lists, sorted so
     the design's eight read in its order with Short Film after them. */
  it('ships the sixteen, all enabled, because the picker that reads them ships too', async () => {
    const rows = await sql<{ key: string; enabled: boolean }[]>`
      select key, enabled from content_types order by sort`;
    // 0074 and 0136's nine, then 0148's seven from the teacher's "What are you working on today?", after them.
    expect(rows.map((r) => r.key))
      .toEqual(['feature', 'series', 'ad_film', 'ott', 'music_video', 'reality_show', 'theatre', 'documentary', 'short',
        'web_series', 'tv_commercial', 'fashion_shoot', 'social_film', 'live_concert', 'events', 'wedding']);
    expect(rows.every((r) => r.enabled), 'a seeded type is not selectable').toBe(true);
  });

  it('accepts a sixth type as a row, which is the point of a table', async () => {
    await expect(type()()).resolves.toBeDefined();
  });

  it('refuses a key that is not a lower_snake identifier', async () => {
    await expectCheckViolation('content_types_key_shape', type({ key: 'Ad Film' }));
  });

  it('refuses a key starting with a digit', async () => {
    await expectCheckViolation('content_types_key_shape', type({ key: '2d_animation' }));
  });

  it('refuses a non-positive sort, so order stays insertable-between', async () => {
    await expectCheckViolation('content_types_sort_positive', type({ key: 'zero_sort', sort: 0 }));
  });

  it('refuses a blank label', async () => {
    await expectCheckViolation('content_types_label_present',
      type({ key: 'blank_label', label: '  ' }));
  });

  /**
   * A project's content type is CONSTRAINED to the vocabulary. This is what
   * `projects.format` never was: free text, written once by the dev seed, read
   * by nothing.
   */
  it('refuses a project content_type outside the vocabulary', async () => {
    let caught: unknown;
    try {
      await sql`update projects set content_type = 'feature_flim' where id = ${projectId}`;
    } catch (error) { caught = error; }
    const e = caught as { code?: string } | undefined;
    expect(e?.code, 'a project took a content type that does not exist').toBe('23503');
  });

  it('accepts a project content_type that is in the vocabulary', async () => {
    await sql`update projects set content_type = 'feature' where id = ${projectId}`;
    const [p] = await sql<{ content_type: string | null }[]>`
      select content_type from projects where id = ${projectId}`;
    expect(p?.content_type).toBe('feature');
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0093 — projects.director: the name as the team writes it
 * ──────────────────────────────────────────────────────────────────────────*/

describe('projects.director (0093): nullable, never blank, bounded', () => {
  const setDirector = (value: string | null) => () => sql`
    update projects set director = ${value} where id = ${projectId}`;

  it('admits no director at all — null is "nobody said"', async () => {
    await expect(setDirector(null)()).resolves.toBeDefined();
  });

  it('admits a director', async () => {
    await expect(setDirector('R. Okafor-Lind')()).resolves.toBeDefined();
  });

  it('refuses a blank director, so "not recorded" has one spelling', async () => {
    await expectCheckViolation('projects_director_usable', setDirector('   '));
  });

  it('refuses a director over 120 characters', async () => {
    await expectCheckViolation('projects_director_usable', setDirector('d'.repeat(121)));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0094–0098 — the Tailor Network, part 1
 * ──────────────────────────────────────────────────────────────────────────*/

describe('the Tailor Network tables (0094–0098): every CHECK refuses its bad row, by name', () => {
  let vendorId = '';
  let poId = '';
  const SHA = 'a'.repeat(64);

  beforeAll(async () => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row', ${userId})
      returning id`;
    vendorId = v?.id ?? '';
    const [po] = await sql<{ id: string }[]>`
      insert into purchase_orders (org_id, project_id, vendor_id, title, ordered_on, currency, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'Coat', '2026-10-01', 'INR', ${userId}) returning id`;
    poId = po?.id ?? '';
  });

  const setVendor = (column: string, value: unknown) => () =>
    sql.unsafe(`update vendors set "${column}" = $1 where id = $2`, [value as string, vendorId]);

  it('the extended kinds list still admits every kind 0072 allowed, and the two new ones', async () => {
    for (const kind of ['tailor', 'fabric', 'rental', 'embroidery', 'dyer', 'other', 'raw_material', 'factory']) {
      await expect(setVendor('kind', kind)()).resolves.toBeDefined();
    }
    await expectCheckViolation('vendors_kind_valid', setVendor('kind', 'verified_workshop'));
    await setVendor('kind', 'tailor')();
  });

  it('refuses blank or over-long workshop text', async () => {
    await expectCheckViolation('vendors_tagline_usable', setVendor('tagline', ' '));
    await expectCheckViolation('vendors_tagline_usable', setVendor('tagline', 't'.repeat(121)));
    await expectCheckViolation('vendors_speciality_usable', setVendor('speciality', 's'.repeat(1001)));
    await expectCheckViolation('vendors_master_tailor_usable', setVendor('master_tailor', ''));
    await expectCheckViolation('vendors_address_usable', setVendor('address', 'a'.repeat(301)));
  });

  it('refuses an impossible team size or founding year', async () => {
    await expectCheckViolation('vendors_team_size_in_range', setVendor('team_size', 0));
    await expectCheckViolation('vendors_founded_year_in_range', setVendor('founded_year', 1799));
  });

  it('refuses a website that is not https', async () => {
    await expectCheckViolation('vendors_website_is_https', setVendor('website', 'http://example.test'));
  });

  it('refuses a video link with no author, or not https', async () => {
    await expectCheckViolation('vendors_video_is_https_and_attributed', setVendor('video_url', 'https://v.test/1'));
    await expectCheckViolation('vendors_video_is_https_and_attributed', () => sql`
      update vendors set video_url = 'http://v.test/1', video_set_by = ${userId}, video_set_at = now()
      where id = ${vendorId}`);
    await expect(sql`
      update vendors set video_url = 'https://v.test/1', video_set_by = ${userId}, video_set_at = now()
      where id = ${vendorId}`).resolves.toBeDefined();
  });

  it('refuses a half-recorded cover image', async () => {
    await expectCheckViolation('vendors_cover_is_whole', setVendor('cover_storage_key', 'orgs/x/y'));
    await expectCheckViolation('vendors_cover_is_whole', () => sql`
      update vendors set cover_storage_key = 'k', cover_sha256 = ${SHA}, cover_media_type = 'image/svg+xml'
      where id = ${vendorId}`);
  });

  it('branches and tags refuse blank labels', async () => {
    await expectCheckViolation('vendor_branches_label_usable', () => sql`
      insert into vendor_branches (org_id, vendor_id, label, created_by) values (${ORG}, ${vendorId}, ' ', ${userId})`);
    await expectCheckViolation('vendor_branches_address_usable', () => sql`
      insert into vendor_branches (org_id, vendor_id, label, address, created_by)
      values (${ORG}, ${vendorId}, 'North', '', ${userId})`);
    // 0112 made `kind` NOT NULL with no default, so every insert here names it.
    await expectCheckViolation('vendor_tags_tag_usable', () => sql`
      insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
      values (${ORG}, ${vendorId}, 'category', ${'x'.repeat(41)}, ${userId})`);
  });

  it('a tag is unique per vendor and kind, case-insensitively', async () => {
    await sql`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by) values (${ORG}, ${vendorId}, 'category', 'Military', ${userId})`;
    await expect(sql`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
      values (${ORG}, ${vendorId}, 'category', 'military', ${userId})`).rejects.toMatchObject({ code: '23505' });
  });

  it('reviews need a subject, a rating from 1 to 5, and a usable comment', async () => {
    // 0109 replaced reviews_subject_is_set with reviews_subject_is_one; neither subject is still refused.
    await expectCheckViolation('reviews_subject_is_one', () => sql`
      insert into reviews (org_id, rating, created_by) values (${ORG}, 4, ${userId})`);
    await expectCheckViolation('reviews_rating_in_range', () => sql`
      insert into reviews (org_id, vendor_id, rating, created_by) values (${ORG}, ${vendorId}, 6, ${userId})`);
    await expectCheckViolation('reviews_comment_usable', () => sql`
      insert into reviews (org_id, vendor_id, rating, comment, created_by) values (${ORG}, ${vendorId}, 4, ' ', ${userId})`);
  });

  it('one review per member per vendor', async () => {
    await sql`insert into reviews (org_id, vendor_id, rating, created_by) values (${ORG}, ${vendorId}, 4, ${userId})`;
    await expect(sql`insert into reviews (org_id, vendor_id, rating, created_by)
      values (${ORG}, ${vendorId}, 5, ${userId})`).rejects.toMatchObject({ code: '23505' });
  });

  const order = (over: Record<string, unknown>) => () => {
    const r = { title: 'Coat', change_key: null, status: 'draft', ordered_on: '2026-10-01',
      due_on: null, delivered_on: null, currency: 'INR', note: null, ...over };
    return sql`
      insert into purchase_orders (org_id, project_id, vendor_id, title, change_key, status,
        ordered_on, due_on, delivered_on, currency, note, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, ${r.title as string}, ${r.change_key as string | null},
        ${r.status as string}, ${r.ordered_on as string}, ${r.due_on as string | null},
        ${r.delivered_on as string | null}, ${r.currency as string}, ${r.note as string | null}, ${userId})`;
  };

  it('purchase orders refuse each bad row by the constraint that owns it', async () => {
    await expectCheckViolation('purchase_orders_title_usable', order({ title: '  ' }));
    await expectCheckViolation('purchase_orders_change_key_is_anchored', order({ change_key: 'scene-uuid' }));
    await expectCheckViolation('purchase_orders_status_valid', order({ status: 'shipped' }));
    await expectCheckViolation('purchase_orders_delivery_is_dated', order({ status: 'delivered' }));
    await expectCheckViolation('purchase_orders_due_after_order', order({ due_on: '2026-09-01' }));
    await expectCheckViolation('purchase_orders_delivered_after_order', order({ delivered_on: '2026-09-01' }));
    await expectCheckViolation('purchase_orders_currency_shape', order({ currency: 'rupees' }));
    await expectCheckViolation('purchase_orders_note_usable', order({ note: '' }));
  });

  it('admits a delivered order that says when, and a derived change key', async () => {
    await expect(order({ status: 'delivered', delivered_on: '2026-10-20',
      change_key: 'c:VESNA:p:abc123' })()).resolves.toBeDefined();
  });

  const line = (over: Record<string, unknown>) => () => {
    const r = { description: 'Wool, 3 m', quantity: '3', unit: 'm', rate_minor: 120000, ...over };
    return sql`
      insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, created_by)
      values (${ORG}, ${poId}, ${r.description as string}, ${r.quantity as string}, ${r.unit as string},
        ${r.rate_minor as number}, ${userId})`;
  };

  it('order lines refuse a blank description, a non-positive quantity, an unknown unit and a negative rate', async () => {
    await expectCheckViolation('purchase_order_lines_description_usable', line({ description: '' }));
    await expectCheckViolation('purchase_order_lines_quantity_positive', line({ quantity: '0' }));
    await expectCheckViolation('purchase_order_lines_unit_valid', line({ unit: 'yard' }));
    await expectCheckViolation('purchase_order_lines_rate_non_negative', line({ rate_minor: -1 }));
  });

  it('other clients refuse a blank name, an unknown kind and a blank note', async () => {
    const client = (name: string, kind: string, note: string | null) => () => sql`
      insert into vendor_clients (org_id, vendor_id, name, kind, note, created_by)
      values (${ORG}, ${vendorId}, ${name}, ${kind}, ${note}, ${userId})`;
    await expectCheckViolation('vendor_clients_name_usable', client(' ', 'other', null));
    await expectCheckViolation('vendor_clients_kind_valid', client('Okafor Bridal', 'celebrity', null));
    await expectCheckViolation('vendor_clients_note_usable', client('Okafor Bridal', 'personal', ''));
  });

  it('a document has exactly one source, an https link or a whole stored file', async () => {
    const doc = (url: string | null, key: string | null, sha: string | null, size: number | null) => () => sql`
      insert into vendor_documents (org_id, vendor_id, title, url, storage_key, sha256, byte_size, created_by)
      values (${ORG}, ${vendorId}, 'Guide', ${url}, ${key}, ${sha}, ${size}, ${userId})`;
    await expectCheckViolation('vendor_documents_has_one_source', doc(null, null, null, null));
    await expectCheckViolation('vendor_documents_has_one_source', doc('https://d.test/a.pdf', 'k', SHA, 10));
    await expectCheckViolation('vendor_documents_has_one_source', doc(null, 'k', SHA, null));
    await expectCheckViolation('vendor_documents_url_is_https', doc('ftp://d.test/a.pdf', null, null, null));
    await expectCheckViolation('vendor_documents_title_usable', () => sql`
      insert into vendor_documents (org_id, vendor_id, title, url, created_by)
      values (${ORG}, ${vendorId}, '', 'https://d.test', ${userId})`);
    await expectCheckViolation('vendor_documents_filename_usable', () => sql`
      insert into vendor_documents (org_id, vendor_id, title, url, filename, created_by)
      values (${ORG}, ${vendorId}, 'Guide', 'https://d.test', ' ', ${userId})`);
    await expectCheckViolation('vendor_documents_note_usable', () => sql`
      insert into vendor_documents (org_id, vendor_id, title, url, note, created_by)
      values (${ORG}, ${vendorId}, 'Guide', 'https://d.test', '', ${userId})`);
    await expect(doc('https://d.test/a.pdf', null, null, null)()).resolves.toBeDefined();
    await expect(doc(null, 'orgs/x/projects/y/z', SHA, 2048)()).resolves.toBeDefined();
  });

  it('library items refuse an unknown library, a missing owner and a half image', async () => {
    const item = (over: Record<string, unknown>) => () => {
      const r = { library: 'vendor_work', vendor_id: vendorId, title: 'Frock coat', category: null,
        year: null, note: null, storage_key: null, sha256: null, media_type: null, byte_size: null, ...over };
      return sql`
        insert into library_items (org_id, library, vendor_id, title, category, year, note,
          storage_key, sha256, media_type, byte_size, created_by)
        values (${ORG}, ${r.library as string}, ${r.vendor_id as string | null}, ${r.title as string},
          ${r.category as string | null}, ${r.year as number | null}, ${r.note as string | null},
          ${r.storage_key as string | null}, ${r.sha256 as string | null}, ${r.media_type as string | null},
          ${r.byte_size as number | null}, ${userId})`;
    };
    await expectCheckViolation('library_items_library_valid', item({ library: 'stock_photos' }));
    await expectCheckViolation('library_items_owner_matches_library', item({ vendor_id: null }));
    await expectCheckViolation('library_items_owner_matches_library', item({ library: 'vendor_capability', vendor_id: null }));
    await expectCheckViolation('library_items_title_usable', item({ title: ' ' }));
    await expectCheckViolation('library_items_category_usable', item({ category: '' }));
    await expectCheckViolation('library_items_year_in_range', item({ year: 3000 }));
    await expectCheckViolation('library_items_note_usable', item({ note: '' }));
    await expectCheckViolation('library_items_image_is_whole', item({ storage_key: 'k' }));
    await expectCheckViolation('library_items_image_is_whole', item({
      storage_key: 'k', sha256: SHA, media_type: 'image/svg+xml', byte_size: 10 }));
    await expect(item({ storage_key: 'k', sha256: SHA, media_type: 'image/png', byte_size: 10 })())
      .resolves.toBeDefined();
    await expect(item({ library: 'vendor_capability' })()).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0099–0103 — the Tailor Network, part 2
 * ──────────────────────────────────────────────────────────────────────────*/

describe('the Tailor Network tables, part 2 (0099–0103): every CHECK refuses its bad row, by name', () => {
  let vendorId = '';
  let requestId = '';
  let threadId = '';
  let quoteId = '';
  const SHA = 'b'.repeat(64);

  /** One row into `table`: a valid base, with `over` applied. Column names are this file's constants. */
  const row = (table: string, base: Record<string, unknown>, over: Record<string, unknown> = {}) => () => {
    const r = { org_id: ORG, created_by: userId, ...base, ...over };
    const cols = Object.keys(r);
    return sql.unsafe(
      `insert into "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(r) as never[]);
  };

  beforeAll(async () => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, created_by) values (${ORG}, 'Bolt and Bale', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [r] = await sql<{ id: string }[]>`
      insert into material_requests (org_id, project_id, vendor_id, title, direction, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'Wool', 'arrange', ${userId}) returning id`;
    requestId = r?.id ?? '';
    const [t] = await sql<{ id: string }[]>`
      insert into message_threads (org_id, kind, vendor_id, created_by) values (${ORG}, 'vendor', ${vendorId}, ${userId}) returning id`;
    threadId = t?.id ?? '';
    const [q] = await sql<{ id: string }[]>`
      insert into style_quotes (org_id, project_id, vendor_id, title, currency, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'Greatcoat', 'INR', ${userId}) returning id`;
    quoteId = q?.id ?? '';
  });

  const PATTERN = () => ({ name: 'Greatcoat block', garment: 'coat', file_storage_key: 'k', file_sha256: SHA,
    file_media_type: 'application/pdf', file_byte_size: 1000, file_name: 'coat.pdf' });

  it('patterns refuse each bad row', async () => {
    await expect(row('patterns', PATTERN())()).resolves.toBeDefined();
    await expect(row('patterns', PATTERN(), { file_media_type: 'application/dxf', file_name: 'coat.dxf' })()).resolves.toBeDefined();
    await expectCheckViolation('patterns_name_usable', row('patterns', PATTERN(), { name: ' ' }));
    await expectCheckViolation('patterns_garment_valid', row('patterns', PATTERN(), { garment: 'saree' }));
    await expectCheckViolation('patterns_version_usable', row('patterns', PATTERN(), { version_label: 'v'.repeat(21) }));
    await expectCheckViolation('patterns_file_is_allowed', row('patterns', PATTERN(), { file_media_type: 'text/html' }));
    await expectCheckViolation('patterns_file_is_allowed', row('patterns', PATTERN(), { file_byte_size: 20971521 }));
    await expectCheckViolation('patterns_file_name_usable', row('patterns', PATTERN(), { file_name: '' }));
    await expectCheckViolation('patterns_preview_image_is_whole', row('patterns', PATTERN(), { preview_storage_key: 'k' }));
    await expectCheckViolation('patterns_note_usable', row('patterns', PATTERN(), { note: '' }));
  });

  // 0113 made `direction` NOT NULL with no default, so the base row names it.
  const REQUEST = () => ({ project_id: projectId, vendor_id: vendorId, title: 'Brass buttons', direction: 'arrange' });

  it('material requests refuse each bad row, and a scene row id in place of a derived key', async () => {
    await expect(row('material_requests', REQUEST(), { scene_key: 'p:abc123', urgency: 'urgent' })()).resolves.toBeDefined();
    await expectCheckViolation('material_requests_title_usable', row('material_requests', REQUEST(), { title: '' }));
    await expectCheckViolation('material_requests_scene_key_is_derived',
      row('material_requests', REQUEST(), { scene_key: '3f2a9c1e-0000-4000-8000-000000000000' }));
    await expectCheckViolation('material_requests_quantity_usable', row('material_requests', REQUEST(), { quantity: 'q'.repeat(61) }));
    await expectCheckViolation('material_requests_urgency_valid', row('material_requests', REQUEST(), { urgency: 'asap' }));
    await expectCheckViolation('material_requests_spec_usable', row('material_requests', REQUEST(), { spec: ' ' }));
    await expectCheckViolation('material_requests_status_valid', row('material_requests', REQUEST(), { status: 'lost' }));
  });

  it('threads: a vendor thread names its vendor, a group thread has a title and no vendor', async () => {
    await expect(row('message_threads', { kind: 'group', title: 'Fittings' })()).resolves.toBeDefined();
    await expectCheckViolation('message_threads_kind_valid', row('message_threads', { kind: 'broadcast' }));
    await expectCheckViolation('message_threads_subject_matches_kind', row('message_threads', { kind: 'vendor' }));
    await expectCheckViolation('message_threads_subject_matches_kind',
      row('message_threads', { kind: 'group', title: 'X', vendor_id: vendorId }));
    await expectCheckViolation('message_threads_group_is_titled', row('message_threads', { kind: 'group' }));
    await expectCheckViolation('message_threads_title_usable', row('message_threads', { kind: 'vendor', vendor_id: vendorId, title: ' ' }));
  });

  it('a vendor has one thread', async () => {
    await expect(row('message_threads', { kind: 'vendor', vendor_id: vendorId })()).rejects.toMatchObject({ code: '23505' });
  });

  it('messages refuse an empty body and a half image', async () => {
    await expect(row('messages', { thread_id: threadId, body: 'Samples arrive Friday', request_id: requestId })()).resolves.toBeDefined();
    await expectCheckViolation('messages_body_usable', row('messages', { thread_id: threadId, body: '  ' }));
    await expectCheckViolation('messages_image_is_whole', row('messages', { thread_id: threadId, body: 'x', image_sha256: SHA }));
  });

  it('a request reference photo needs its request; every earlier library still passes', async () => {
    await expect(row('library_items', { library: 'request_ref', request_id: requestId, title: 'Swatch' })()).resolves.toBeDefined();
    await expect(row('library_items', { library: 'vendor_work', vendor_id: vendorId, title: 'Coat' })()).resolves.toBeDefined();
    await expect(row('library_items', { library: 'vendor_capability', vendor_id: vendorId, title: 'Buttons' })()).resolves.toBeDefined();
    await expectCheckViolation('library_items_owner_matches_library', row('library_items', { library: 'request_ref', title: 'Swatch' }));
  });

  const ITEM = () => ({ name: 'Charcoal wool', category: 'fabric', unit: 'm', on_hand: '12.5' });

  it('inventory refuses each bad row', async () => {
    await expect(row('inventory_items', ITEM(), { reorder_level: '5', vendor_id: vendorId })()).resolves.toBeDefined();
    await expectCheckViolation('inventory_items_name_usable', row('inventory_items', ITEM(), { name: '' }));
    await expectCheckViolation('inventory_items_category_valid', row('inventory_items', ITEM(), { category: 'misc' }));
    await expectCheckViolation('inventory_items_unit_valid', row('inventory_items', ITEM(), { unit: 'yard' }));
    await expectCheckViolation('inventory_items_on_hand_non_negative', row('inventory_items', ITEM(), { on_hand: '-1' }));
    await expectCheckViolation('inventory_items_received_non_negative', row('inventory_items', ITEM(), { received: '-1' }));
    await expectCheckViolation('inventory_items_reorder_non_negative', row('inventory_items', ITEM(), { reorder_level: '-1' }));
    await expectCheckViolation('inventory_items_location_usable', row('inventory_items', ITEM(), { location_note: ' ' }));
    await expectCheckViolation('inventory_items_image_is_whole', row('inventory_items', ITEM(), { storage_key: 'k' }));
    await expectCheckViolation('inventory_items_note_usable', row('inventory_items', ITEM(), { note: '' }));
  });

  const QUOTE = () => ({ project_id: projectId, vendor_id: vendorId, title: 'Cape', currency: 'INR' });

  it('quotes refuse each bad row', async () => {
    await expectCheckViolation('style_quotes_title_usable', row('style_quotes', QUOTE(), { title: '' }));
    await expectCheckViolation('style_quotes_change_key_is_anchored', row('style_quotes', QUOTE(), { change_key: 'row-id' }));
    await expectCheckViolation('style_quotes_status_valid', row('style_quotes', QUOTE(), { status: 'sent' }));
    await expectCheckViolation('style_quotes_currency_shape', row('style_quotes', QUOTE(), { currency: 'rs' }));
    await expectCheckViolation('style_quotes_budget_non_negative', row('style_quotes', QUOTE(), { approved_budget_minor: -1 }));
  });

  const LINE = () => ({ quote_id: quoteId, section: 'labor', label: 'Cutting', amount_minor: 120000 });

  it('quote lines refuse each bad row', async () => {
    await expect(row('style_quote_lines', LINE(), { hours: '4', rate_minor: 30000 })()).resolves.toBeDefined();
    await expectCheckViolation('style_quote_lines_section_valid', row('style_quote_lines', LINE(), { section: 'tax' }));
    await expectCheckViolation('style_quote_lines_label_usable', row('style_quote_lines', LINE(), { label: '' }));
    await expectCheckViolation('style_quote_lines_hours_positive', row('style_quote_lines', LINE(), { hours: '0' }));
    await expectCheckViolation('style_quote_lines_quantity_usable', row('style_quote_lines', LINE(), { quantity_note: '' }));
    await expectCheckViolation('style_quote_lines_rate_non_negative', row('style_quote_lines', LINE(), { rate_minor: -1 }));
    await expectCheckViolation('style_quote_lines_amount_non_negative', row('style_quote_lines', LINE(), { amount_minor: -1 }));
  });

  it('couriers refuse each bad row, including money with no currency', async () => {
    await expect(row('couriers', { name: 'Swift Parcel', usual_cost_minor: 25000, currency: 'INR',
      tracking_url_pattern: 'https://track.example/{ref}' })()).resolves.toBeDefined();
    await expectCheckViolation('couriers_name_usable', row('couriers', { name: '' }));
    await expectCheckViolation('couriers_service_usable', row('couriers', { name: 'A', service: ' ' }));
    await expectCheckViolation('couriers_usual_days_usable', row('couriers', { name: 'A', usual_days: '' }));
    await expectCheckViolation('couriers_cost_is_money', row('couriers', { name: 'A', usual_cost_minor: 100 }));
    await expectCheckViolation('couriers_tracking_pattern_shape', row('couriers', { name: 'A', tracking_url_pattern: 'https://track.example/' }));
    await expectCheckViolation('couriers_note_usable', row('couriers', { name: 'A', note: '' }));
  });

  const SHIP = () => ({ project_id: projectId, title: 'Fittings to set', from_label: 'Workshop', to_label: 'Stage 4' });

  it('shipments refuse each bad row', async () => {
    await expect(row('shipments', SHIP(), { status: 'delivered', delivered_on: '2026-10-10' })()).resolves.toBeDefined();
    await expectCheckViolation('shipments_title_usable', row('shipments', SHIP(), { title: '' }));
    await expectCheckViolation('shipments_from_usable', row('shipments', SHIP(), { from_label: ' ' }));
    await expectCheckViolation('shipments_to_usable', row('shipments', SHIP(), { to_label: ' ' }));
    await expectCheckViolation('shipments_tracking_ref_usable', row('shipments', SHIP(), { tracking_ref: '' }));
    await expectCheckViolation('shipments_cost_is_money', row('shipments', SHIP(), { currency: 'INR' }));
    await expectCheckViolation('shipments_status_valid', row('shipments', SHIP(), { status: 'lost' }));
    await expectCheckViolation('shipments_delivery_is_dated', row('shipments', SHIP(), { status: 'delivered' }));
    await expectCheckViolation('shipments_due_after_shipped', row('shipments', SHIP(), { shipped_on: '2026-10-10', due_on: '2026-10-01' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0104 — Designer Home, part 1
 * ──────────────────────────────────────────────────────────────────────────*/

describe('Designer Home tables (0104): every CHECK refuses its bad row, by name', () => {
  const row = (table: string, base: Record<string, unknown>, over: Record<string, unknown> = {}) => () => {
    const r: Record<string, unknown> = { org_id: ORG, created_by: userId, ...base, ...over };
    const cols = Object.keys(r);
    const marks = cols.map((c, i) => (Array.isArray(r[c]) ? `$${i + 1}::text[]` : `$${i + 1}`));
    return sql.unsafe(
      `insert into "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) values (${marks.join(', ')})`,
      Object.values(r) as never[]);
  };
  const many = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);

  it('research notes', async () => {
    await expect(row('research_notes', { title: 'Naval insignia, 1812', sources: ['https://a.example'], tags: ['period'] })()).resolves.toBeDefined();
    await expectCheckViolation('research_notes_title_usable', row('research_notes', { title: ' ' }));
    await expectCheckViolation('research_notes_body_usable', row('research_notes', { title: 'T', body: '' }));
    await expectCheckViolation('research_notes_sources_bounded', row('research_notes', { title: 'T', sources: many(21) }));
    await expectCheckViolation('research_notes_tags_bounded', row('research_notes', { title: 'T', tags: ['ok', ''] }));
  });

  it('personal clients', async () => {
    await expect(row('personal_clients', { name: 'A. Okafor', email: 'a@okafor.example' })()).resolves.toBeDefined();
    await expectCheckViolation('personal_clients_name_usable', row('personal_clients', { name: '' }));
    await expectCheckViolation('personal_clients_focus_usable', row('personal_clients', { name: 'A', focus: ' ' }));
    await expectCheckViolation('personal_clients_city_usable', row('personal_clients', { name: 'A', city: '' }));
    await expectCheckViolation('personal_clients_email_shape', row('personal_clients', { name: 'A', email: 'not an address' }));
    await expectCheckViolation('personal_clients_phone_usable', row('personal_clients', { name: 'A', phone: '' }));
    await expectCheckViolation('personal_clients_note_usable', row('personal_clients', { name: 'A', note: '' }));
  });

  it('brands', async () => {
    await expect(row('brands', { name: 'Loom & Lantern', categories: ['bridal'], favourite: true })()).resolves.toBeDefined();
    await expectCheckViolation('brands_name_usable', row('brands', { name: '' }));
    await expectCheckViolation('brands_city_usable', row('brands', { name: 'B', city: ' ' }));
    await expectCheckViolation('brands_since_in_range', row('brands', { name: 'B', since_year: 1700 }));
    await expectCheckViolation('brands_description_usable', row('brands', { name: 'B', description: '' }));
    await expectCheckViolation('brands_categories_bounded', row('brands', { name: 'B', categories: many(13) }));
    await expectCheckViolation('brands_logo_is_whole', row('brands', { name: 'B', storage_key: 'k' }));
  });

  it('shop bookmarks', async () => {
    await expect(row('shop_bookmarks', { name: 'Thread Street', url: 'https://thread-street.example' })()).resolves.toBeDefined();
    await expectCheckViolation('shop_bookmarks_name_usable', row('shop_bookmarks', { name: '', url: 'https://x.example' }));
    await expectCheckViolation('shop_bookmarks_url_is_https', row('shop_bookmarks', { name: 'S', url: 'http://x.example' }));
    await expectCheckViolation('shop_bookmarks_description_usable', row('shop_bookmarks', { name: 'S', url: 'https://x.example', description: '' }));
    await expectCheckViolation('shop_bookmarks_tags_bounded', row('shop_bookmarks', { name: 'S', url: 'https://x.example', tags: many(13) }));
  });

  it('saved articles', async () => {
    const A = { title: 'Ageing wool by hand', url: 'https://notes.example/ageing' };
    await expect(row('saved_articles', A, { read_minutes: 9 })()).resolves.toBeDefined();
    await expectCheckViolation('saved_articles_title_usable', row('saved_articles', A, { title: '' }));
    await expectCheckViolation('saved_articles_url_is_https', row('saved_articles', A, { url: 'ftp://notes.example' }));
    await expectCheckViolation('saved_articles_publisher_usable', row('saved_articles', A, { publisher: ' ' }));
    await expectCheckViolation('saved_articles_read_minutes_in_range', row('saved_articles', A, { read_minutes: 0 }));
    await expectCheckViolation('saved_articles_note_usable', row('saved_articles', A, { note: '' }));
    await expectCheckViolation('saved_articles_tags_bounded', row('saved_articles', A, { tags: [''] }));
  });

  it('the closet joins library_items with its own categories; every earlier library still passes', async () => {
    await expect(row('library_items', { library: 'closet', title: 'Linen overshirt', brand: 'Loom & Lantern', category: 'top' })()).resolves.toBeDefined();
    await expectCheckViolation('library_items_closet_category_valid', row('library_items', { library: 'closet', title: 'X', category: 'coat' }));
    await expectCheckViolation('library_items_brand_usable', row('library_items', { library: 'closet', title: 'X', brand: '' }));
    await expectCheckViolation('library_items_library_valid', row('library_items', { library: 'wardrobe', title: 'X' }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0105 — billing: sales bills
 * ──────────────────────────────────────────────────────────────────────────*/

describe('sales bills (0105): every CHECK refuses its bad row, by name', () => {
  let houseId = '';
  let clientId = '';
  let billId = '';
  beforeAll(async () => {
    const [h] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures', ${userId}) returning id`;
    houseId = h?.id ?? '';
    const [c] = await sql<{ id: string }[]>`
      insert into personal_clients (org_id, name, created_by) values (${ORG}, 'A. Okafor', ${userId}) returning id`;
    clientId = c?.id ?? '';
    const [b] = await sql<{ id: string }[]>`
      insert into sales_bills (org_id, production_house_id, issued_on, currency, created_by)
      values (${ORG}, ${houseId}, '2026-10-01', 'INR', ${userId}) returning id`;
    billId = b?.id ?? '';
  });
  const bill = (over: Record<string, unknown>) => () => {
    const r = { production_house_id: houseId, personal_client_id: null, issued_on: '2026-10-01', due_on: null,
      paid_on: null, status: 'draft', currency: 'INR', note: null, ...over };
    return sql`
      insert into sales_bills (org_id, production_house_id, personal_client_id, issued_on, due_on, paid_on, status, currency, note, created_by)
      values (${ORG}, ${r.production_house_id as string | null}, ${r.personal_client_id as string | null}, ${r.issued_on as string},
        ${r.due_on as string | null}, ${r.paid_on as string | null}, ${r.status as string}, ${r.currency as string},
        ${r.note as string | null}, ${userId})`;
  };

  it('a bill is to a house or to a personal client, exactly one', async () => {
    await expect(bill({ production_house_id: null, personal_client_id: clientId })()).resolves.toBeDefined();
    await expectCheckViolation('sales_bills_client_is_one', bill({ personal_client_id: clientId }));
    await expectCheckViolation('sales_bills_client_is_one', bill({ production_house_id: null }));
  });

  it('refuses each other bad row by the constraint that owns it', async () => {
    await expectCheckViolation('sales_bills_status_valid', bill({ status: 'overdue' }));
    await expectCheckViolation('sales_bills_paid_is_dated', bill({ status: 'paid' }));
    await expectCheckViolation('sales_bills_due_after_issue', bill({ due_on: '2026-09-01' }));
    await expectCheckViolation('sales_bills_currency_shape', bill({ currency: 'rs' }));
    await expectCheckViolation('sales_bills_note_usable', bill({ note: '' }));
  });

  it('lines refuse a blank description, a non-positive quantity and a negative rate', async () => {
    const line = (description: string, quantity: string, rate: number) => () => sql`
      insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
      values (${ORG}, ${billId}, ${description}, ${quantity}, ${rate}, ${userId})`;
    await expect(line('Costume design, 10 days', '10', 1500000)()).resolves.toBeDefined();
    await expectCheckViolation('sales_bill_lines_description_usable', line('', '1', 1));
    await expectCheckViolation('sales_bill_lines_quantity_positive', line('X', '0', 1));
    await expectCheckViolation('sales_bill_lines_rate_non_negative', line('X', '1', -1));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0106 — Designer Home's Create section
 * ──────────────────────────────────────────────────────────────────────────*/

describe('designer create (0106): every CHECK refuses its bad row, by name', () => {
  let performerId = '';
  let clientId = '';
  let vendorId = '';
  let packId = '';
  const SHA = 'a'.repeat(64);
  beforeAll(async () => {
    const [pf] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Mara Quill', ${userId}) returning id`;
    performerId = pf?.id ?? '';
    const [c] = await sql<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'B. Asante', ${userId}) returning id`;
    clientId = c?.id ?? '';
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Sheet Row', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [t] = await sql<{ id: string }[]>`insert into tech_packs (org_id, project_id, title, created_by) values (${ORG}, ${projectId}, 'Lead coat', ${userId}) returning id`;
    packId = t?.id ?? '';
  });

  const item = (over: Record<string, unknown>) => () => {
    const r = { library: 'm2m', performer_id: performerId, personal_client_id: null, storage_key: null, sha256: null, media_type: null,
      byte_size: null, garment: null, colour_hex: null, opacity_pct: null, styling_mode: null, ...over };
    return sql`
      insert into library_items (org_id, library, title, performer_id, personal_client_id, storage_key, sha256, media_type, byte_size,
        garment, colour_hex, opacity_pct, styling_mode, created_by)
      values (${ORG}, ${r.library as string}, 'Ref', ${r.performer_id as string | null}, ${r.personal_client_id as string | null},
        ${r.storage_key as string | null}, ${r.sha256 as string | null}, ${r.media_type as string | null}, ${r.byte_size as number | null},
        ${r.garment as string | null}, ${r.colour_hex as string | null}, ${r.opacity_pct as number | null}, ${r.styling_mode as string | null}, ${userId})`;
  };
  const img = { storage_key: `orgs/${ORG}/projects/x/${SHA}`, sha256: SHA, media_type: 'image/png', byte_size: 10 };

  it('m2m: an actor or a client, exactly one; no other list may carry either', async () => {
    await expect(item({})()).resolves.toBeDefined();
    await expect(item({ performer_id: null, personal_client_id: clientId })()).resolves.toBeDefined();
    await expectCheckViolation('library_items_owner_matches_library', item({ personal_client_id: clientId }));
    await expectCheckViolation('library_items_owner_matches_library', item({ performer_id: null }));
    await expectCheckViolation('library_items_owner_matches_library', item({ library: 'closet' }));
  });

  it('styling: whole or refused — image, mode, garment; a try-on has colour and opacity, a print has neither', async () => {
    const tryon = { library: 'styling', performer_id: null, ...img, garment: 'hoodie', styling_mode: 'tryon', colour_hex: '#6b2d2a', opacity_pct: 80 };
    await expect(item(tryon)()).resolves.toBeDefined();
    await expect(item({ ...tryon, styling_mode: 'print', colour_hex: null, opacity_pct: null })()).resolves.toBeDefined();
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, colour_hex: null }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, opacity_pct: null }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, opacity_pct: 101 }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, colour_hex: '#ZZZZZZ' }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, garment: null }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, garment: 'cape' }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, styling_mode: null }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, storage_key: null, sha256: null, media_type: null, byte_size: null }));
    await expectCheckViolation('library_items_styling_is_whole', item({ ...tryon, styling_mode: 'print' }));
    await expectCheckViolation('library_items_styling_is_whole', item({ garment: 'hoodie' }));
  });

  it('vendor_documents: an app path is a third source, exactly one, of the sheet shape only', async () => {
    const doc = (url: string | null, path: string | null) => () => sql`
      insert into vendor_documents (org_id, vendor_id, title, url, app_path, created_by)
      values (${ORG}, ${vendorId}, 'Measurements', ${url}, ${path}, ${userId})`;
    await expect(doc(null, `/designer/measurements/sheet?performer=${performerId}`)()).resolves.toBeDefined();
    await expectCheckViolation('vendor_documents_has_one_source', doc('https://x.example/a', `/designer/measurements/sheet?performer=${performerId}`));
    await expectCheckViolation('vendor_documents_has_one_source', doc(null, '/settings'));
    await expectCheckViolation('vendor_documents_has_one_source', doc(null, null));
  });

  it('tech packs refuse each bad row by the constraint that owns it', async () => {
    const pack = (over: Record<string, unknown>) => () => {
      const r = { title: 'Coat', category: null, quantity: 1, fabric_spec: null, notes: null, priority: 'standard', status: 'draft', sent_at: null, ...over };
      return sql`
        insert into tech_packs (org_id, project_id, title, category, quantity, fabric_spec, notes, priority, status, sent_at, created_by)
        values (${ORG}, ${projectId}, ${r.title as string}, ${r.category as string | null}, ${r.quantity as number}, ${r.fabric_spec as string | null},
          ${r.notes as string | null}, ${r.priority as string}, ${r.status as string}, ${r.sent_at as string | null}, ${userId})`;
    };
    await expect(pack({ status: 'sent', sent_at: '2026-11-01T10:00:00Z' })()).resolves.toBeDefined();
    await expectCheckViolation('tech_packs_title_usable', pack({ title: ' ' }));
    await expectCheckViolation('tech_packs_category_usable', pack({ category: '' }));
    await expectCheckViolation('tech_packs_quantity_positive', pack({ quantity: 0 }));
    await expectCheckViolation('tech_packs_fabric_usable', pack({ fabric_spec: '' }));
    await expectCheckViolation('tech_packs_notes_usable', pack({ notes: '' }));
    await expectCheckViolation('tech_packs_priority_valid', pack({ priority: 'asap' }));
    await expectCheckViolation('tech_packs_status_valid', pack({ status: 'approved', sent_at: '2026-11-01T10:00:00Z' }));
    await expectCheckViolation('tech_packs_sent_is_dated', pack({ status: 'sent' }));
  });

  it('a tech pack item is a moodboard image or a library item, exactly one', async () => {
    const [li] = await sql<{ id: string }[]>`insert into library_items (org_id, library, title, performer_id, created_by)
      values (${ORG}, 'm2m', 'Ref', ${performerId}, ${userId}) returning id`;
    const add = (library: string | null, image: string | null) => () => sql`
      insert into tech_pack_items (org_id, tech_pack_id, library_item_id, moodboard_image_id, created_by)
      values (${ORG}, ${packId}, ${library}, ${image}, ${userId})`;
    await expect(add(li?.id ?? '', null)()).resolves.toBeDefined();
    await expectCheckViolation('tech_pack_items_source_is_one', add(null, null));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0107 — character profiles, palettes, hair & makeup, actor contact
 * ──────────────────────────────────────────────────────────────────────────*/

describe('characters (0107): every CHECK refuses its bad row, by name', () => {
  let characterId = '';
  let otherCharacterId = '';
  let paletteId = '';
  beforeAll(async () => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'ALEXEI', 'Alexei') returning id`;
    characterId = c?.id ?? '';
    const [c2] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'MARIA', 'Maria') returning id`;
    otherCharacterId = c2?.id ?? '';
    const [pal] = await sql<{ id: string }[]>`insert into character_palettes (org_id, character_id, name, created_by) values (${ORG}, ${characterId}, 'Personal', ${userId}) returning id`;
    paletteId = pal?.id ?? '';
  });

  it('profiles refuse each bad row by name', async () => {
    const profile = (over: Record<string, unknown>) => () => {
      const r = { character_id: otherCharacterId, age_text: null, gender: null, role_note: null, bio: null, tags: [] as string[],
        photo_storage_key: null, photo_sha256: null, photo_media_type: null, photo_byte_size: null, ...over };
      return sql`
        insert into character_profiles (character_id, org_id, age_text, gender, role_note, bio, tags, photo_storage_key, photo_sha256, photo_media_type, photo_byte_size, updated_by)
        values (${r.character_id as string}, ${ORG}, ${r.age_text as string | null}, ${r.gender as string | null}, ${r.role_note as string | null},
          ${r.bio as string | null}, ${sql.array(r.tags as string[])}, ${r.photo_storage_key as string | null}, ${r.photo_sha256 as string | null},
          ${r.photo_media_type as string | null}, ${r.photo_byte_size as number | null}, ${userId})`;
    };
    await expectCheckViolation('character_profiles_age_usable', profile({ age_text: ' ' }));
    await expectCheckViolation('character_profiles_gender_valid', profile({ gender: 'unknown' }));
    await expectCheckViolation('character_profiles_role_usable', profile({ role_note: '' }));
    await expectCheckViolation('character_profiles_bio_usable', profile({ bio: '' }));
    await expectCheckViolation('character_profiles_tags_bounded', profile({ tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }));
    await expectCheckViolation('character_profiles_photo_is_whole', profile({ photo_storage_key: 'k' }));
    await expect(profile({ age_text: '40s', gender: 'female' })()).resolves.toBeDefined();
  });

  it('palettes: name, kind, and a scene key only on a scene palette and only derived', async () => {
    const palette = (kind: string, sceneKey: string | null, name = 'Act one') => () => sql`
      insert into character_palettes (org_id, character_id, name, kind, scene_key, created_by)
      values (${ORG}, ${characterId}, ${name}, ${kind}, ${sceneKey}, ${userId})`;
    await expect(palette('scene', 'p:abc123')()).resolves.toBeDefined();
    await expectCheckViolation('character_palettes_name_usable', palette('film', null, ''));
    await expectCheckViolation('character_palettes_kind_valid', palette('mood', null));
    await expectCheckViolation('character_palettes_scene_key_derived', palette('film', 'p:abc123'));
    await expectCheckViolation('character_palettes_scene_key_derived', palette('scene', '6f1c2d3e-0000-4000-8000-000000000000'));
  });

  it('swatches are lower-case hex', async () => {
    const swatch = (hex: string) => () => sql`insert into palette_swatches (org_id, palette_id, hex) values (${ORG}, ${paletteId}, ${hex})`;
    await expect(swatch('#6b2d2a')()).resolves.toBeDefined();
    await expectCheckViolation('palette_swatches_hex_shape', swatch('#6B2D2A'));
    await expectCheckViolation('palette_swatches_hex_shape', swatch('red'));
  });

  it('hair & makeup: whole, sectioned, and only hair is chosen — once per character', async () => {
    const item = (library: string, character: string | null, section: string | null, chosen = false) => () => sql`
      insert into library_items (org_id, library, title, character_id, hm_section, chosen, created_by)
      values (${ORG}, ${library}, 'Ref', ${character}, ${section}, ${chosen}, ${userId})`;
    await expect(item('hair_makeup', characterId, 'hair', true)()).resolves.toBeDefined();
    await expect(item('hair_makeup', characterId, 'lips')()).resolves.toBeDefined();
    await expectCheckViolation('library_items_hair_makeup_is_whole', item('hair_makeup', null, 'hair'));
    await expectCheckViolation('library_items_hair_makeup_is_whole', item('hair_makeup', characterId, null));
    await expectCheckViolation('library_items_hair_makeup_is_whole', item('hair_makeup', characterId, 'ears'));
    await expectCheckViolation('library_items_hair_makeup_is_whole', item('hair_makeup', characterId, 'lips', true));
    await expectCheckViolation('library_items_hair_makeup_is_whole', item('closet', characterId, null));
    await expect(item('hair_makeup', characterId, 'hair', true)()).rejects.toMatchObject({ constraint_name: 'library_items_one_chosen_hair' });
  });

  it('an actor’s contact fields refuse blanks and a malformed email', async () => {
    const actor = (phone: string | null, email: string | null, agent: string | null) => () => sql`
      insert into performers (org_id, name, phone, email, agent, created_by) values (${ORG}, 'Contact Test', ${phone}, ${email}, ${agent}, ${userId})`;
    await expect(actor('+91 98200 00000', 'a@agency.example', 'North Star Talent')()).resolves.toBeDefined();
    await expectCheckViolation('performers_phone_usable', actor(' ', null, null));
    await expectCheckViolation('performers_email_shape', actor(null, 'not-an-email', null));
    await expectCheckViolation('performers_agent_usable', actor(null, null, ''));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0108 — the Students workspace
 * ──────────────────────────────────────────────────────────────────────────*/

describe('students (0108): every CHECK refuses its bad row, by name', () => {
  let assignmentId = '';
  let otherUser = '';
  beforeAll(async () => {
    const [a] = await sql<{ id: string }[]>`insert into assignments (org_id, title, created_by) values (${ORG}, 'Period silhouettes', ${userId}) returning id`;
    assignmentId = a?.id ?? '';
    const [u] = await sql<{ id: string }[]>`insert into users (email) values (${`student-${assignmentId}@test.example`}) returning id`;
    otherUser = u?.id ?? '';
  });

  it('assignments refuse a blank title, oversized text and non-positive marks', async () => {
    const make = (title: string, subject: string | null, marks: number | null, instructions: string | null) => () => sql`
      insert into assignments (org_id, title, subject, marks, instructions, created_by) values (${ORG}, ${title}, ${subject}, ${marks}, ${instructions}, ${userId})`;
    await expectCheckViolation('assignments_title_usable', make(' ', null, null, null));
    await expectCheckViolation('assignments_subject_usable', make('X', '', null, null));
    await expectCheckViolation('assignments_marks_positive', make('X', null, 0, null));
    await expectCheckViolation('assignments_instructions_usable', make('X', null, null, ''));
  });

  it('submissions: dated once submitted, whole when graded, a whole file of an accepted type', async () => {
    const sub = (over: Record<string, unknown>) => () => {
      const r = { status: 'in_progress', submitted_at: null, grade: null, graded_by: null, graded_at: null, feedback: null,
        file_storage_key: null, file_sha256: null, file_media_type: null, file_byte_size: null, file_name: null, student: otherUser, ...over };
      return sql`
        insert into assignment_submissions (org_id, assignment_id, student_id, status, submitted_at, grade, graded_by, graded_at, feedback,
          file_storage_key, file_sha256, file_media_type, file_byte_size, file_name)
        values (${ORG}, ${assignmentId}, ${r.student as string}, ${r.status as string}, ${r.submitted_at as string | null}, ${r.grade as string | null},
          ${r.graded_by as string | null}, ${r.graded_at as string | null}, ${r.feedback as string | null}, ${r.file_storage_key as string | null},
          ${r.file_sha256 as string | null}, ${r.file_media_type as string | null}, ${r.file_byte_size as number | null}, ${r.file_name as string | null})`;
    };
    const now = '2026-11-01T10:00:00Z';
    await expectCheckViolation('assignment_submissions_status_valid', sub({ status: 'late', submitted_at: now }));
    await expectCheckViolation('assignment_submissions_submitted_is_dated', sub({ status: 'submitted' }));
    await expectCheckViolation('assignment_submissions_graded_is_whole', sub({ status: 'graded', submitted_at: now, grade: 'A' }));
    await expectCheckViolation('assignment_submissions_graded_is_whole', sub({ grade: 'A' }));
    await expectCheckViolation('assignment_submissions_grade_usable', sub({ status: 'graded', submitted_at: now, grade: '', graded_by: userId, graded_at: now }));
    await expectCheckViolation('assignment_submissions_feedback_usable', sub({ feedback: '' }));
    await expectCheckViolation('assignment_submissions_file_is_whole', sub({ file_storage_key: 'k' }));
    await expectCheckViolation('assignment_submissions_file_is_whole', sub({ file_storage_key: 'k', file_sha256: 'a'.repeat(64), file_media_type: 'text/plain', file_byte_size: 3, file_name: 'x.txt' }));
    await expect(sub({ status: 'graded', submitted_at: now, grade: 'A-', graded_by: userId, graded_at: now, feedback: 'Strong research.' })()).resolves.toBeDefined();
  });

  it('community: names, descriptions, kinds, bodies and whole images', async () => {
    await expectCheckViolation('community_groups_name_usable', () => sql`insert into community_groups (org_id, name, created_by) values (${ORG}, '', ${userId})`);
    await expectCheckViolation('community_groups_description_usable', () => sql`insert into community_groups (org_id, name, description, created_by) values (${ORG}, 'G', '', ${userId})`);
    const post = (kind: string, body: string, key: string | null) => () => sql`
      insert into community_posts (org_id, kind, body, image_storage_key, created_by) values (${ORG}, ${kind}, ${body}, ${key}, ${userId})`;
    await expectCheckViolation('community_posts_kind_valid', post('rant', 'x', null));
    await expectCheckViolation('community_posts_body_usable', post('question', ' ', null));
    await expectCheckViolation('community_posts_image_is_whole', post('showcase', 'x', 'k'));
    const [p] = await sql<{ id: string }[]>`insert into community_posts (org_id, kind, body, created_by) values (${ORG}, 'question', 'Which interlining?', ${userId}) returning id`;
    await expectCheckViolation('post_comments_body_usable', () => sql`insert into post_comments (org_id, post_id, body, created_by) values (${ORG}, ${p?.id ?? ''}, '', ${userId})`);
  });

  it('law articles: jurisdiction, topics, year, summary and an https source', async () => {
    const law = (over: Record<string, unknown>) => () => {
      const r = { title: 'Copyright Act', jurisdiction: 'india', topics: ['ip'], year: 1957, summary: null, source_url: 'https://www.indiacode.nic.in/', ...over };
      return sql`insert into law_articles (org_id, title, jurisdiction, topics, year, summary, source_url, created_by)
        values (${ORG}, ${r.title as string}, ${r.jurisdiction as string}, ${sql.array(r.topics as string[])}, ${r.year as number | null},
          ${r.summary as string | null}, ${r.source_url as string}, ${userId})`;
    };
    await expect(law({})()).resolves.toBeDefined();
    await expectCheckViolation('law_articles_title_usable', law({ title: '' }));
    await expectCheckViolation('law_articles_jurisdiction_valid', law({ jurisdiction: 'mars' }));
    await expectCheckViolation('law_articles_topics_valid', law({ topics: ['ip', 'fashion'] }));
    await expectCheckViolation('law_articles_year_in_range', law({ year: 1500 }));
    await expectCheckViolation('law_articles_summary_usable', law({ summary: ' ' }));
    await expectCheckViolation('law_articles_source_is_https', law({ source_url: 'http://example.org' }));
  });

  it('threads: an assignment thread names a submission, a direct thread two members low-first, and nothing else', async () => {
    const [s1] = await sql<{ id: string }[]>`select id from assignment_submissions limit 1`;
    const [lo, hi] = [userId, otherUser].sort();
    const thread = (kind: string, submission: string | null, a: string | null, b: string | null) => () => sql`
      insert into message_threads (org_id, kind, submission_id, direct_a, direct_b, created_by) values (${ORG}, ${kind}, ${submission}, ${a}, ${b}, ${userId})`;
    await expect(thread('assignment', s1?.id ?? '', null, null)()).resolves.toBeDefined();
    await expect(thread('direct', null, lo ?? '', hi ?? '')()).resolves.toBeDefined();
    await expectCheckViolation('message_threads_subject_matches_kind', thread('direct', null, hi ?? '', lo ?? ''));
    await expectCheckViolation('message_threads_subject_matches_kind', thread('assignment', null, null, null));
    await expectCheckViolation('message_threads_subject_matches_kind', thread('direct', s1?.id ?? '', lo ?? '', hi ?? ''));
    await expectCheckViolation('message_threads_kind_valid', thread('broadcast', null, null, null));
  });

  it('student library fields refuse blanks; a member’s school and programme too', async () => {
    await expectCheckViolation('library_items_study_fields_usable', () => sql`insert into library_items (org_id, library, title, era, created_by) values (${ORG}, 'print', 'Ikat', '', ${userId})`);
    await expect(sql`insert into library_items (org_id, library, title, technique, era, region, created_by) values (${ORG}, 'print', 'Ikat', 'Resist dye', '19th century', 'Gujarat', ${userId})`).resolves.toBeDefined();
    await expectCheckViolation('member_profiles_school_usable', () => sql`insert into member_profiles (org_id, user_id, school) values (${ORG}, ${otherUser}, ' ')`);
    await expectCheckViolation('member_profiles_programme_usable', () => sql`insert into member_profiles (org_id, user_id, programme) values (${ORG}, ${otherUser}, '')`);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0109 — creative talent and the Marketplace
 * ──────────────────────────────────────────────────────────────────────────*/

describe('talent and marketplace (0109): every CHECK refuses its bad row, by name', () => {
  let talentId = '';
  let vendorId = '';
  let listingId = '';
  beforeAll(async () => {
    const [t] = await sql<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by) values (${ORG}, 'Wren Hollis', 'surface_design', ${userId}) returning id`;
    talentId = t?.id ?? '';
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Review Row', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [l] = await sql<{ id: string }[]>`insert into market_listings (org_id, title, price_minor, currency, category, created_by)
      values (${ORG}, 'Brocade waistcoat', 450000, 'INR', 'period', ${userId}) returning id`;
    listingId = l?.id ?? '';
  });

  it('a review is of a vendor or a talent profile — exactly one; every existing review shape still passes', async () => {
    const review = (vendor: string | null, talent: string | null) => () => sql`
      insert into reviews (org_id, vendor_id, talent_id, rating, created_by) values (${ORG}, ${vendor}, ${talent}, 4, ${userId})`;
    await expect(review(vendorId, null)()).resolves.toBeDefined();
    await expect(review(null, talentId)()).resolves.toBeDefined();
    await expectCheckViolation('reviews_subject_is_one', review(vendorId, talentId));
    await expectCheckViolation('reviews_subject_is_one', review(null, null));
    const [bad] = await sql<{ n: string }[]>`select count(*)::text as n from reviews where (vendor_id is null) = (talent_id is null)`;
    expect(bad?.n).toBe('0');
  });

  it('talent profiles and jobs refuse each bad row by name', async () => {
    const talent = (over: Record<string, unknown>) => () => {
      const r = { name: 'X', role: 'other', headline: null, skills: [] as string[], rate_note: null, city: null, email: null, phone: null, ...over };
      return sql`insert into talent_profiles (org_id, name, role, headline, skills, rate_note, city, email, phone, created_by)
        values (${ORG}, ${r.name as string}, ${r.role as string}, ${r.headline as string | null}, ${sql.array(r.skills as string[])},
          ${r.rate_note as string | null}, ${r.city as string | null}, ${r.email as string | null}, ${r.phone as string | null}, ${userId})`;
    };
    await expectCheckViolation('talent_profiles_name_usable', talent({ name: ' ' }));
    await expectCheckViolation('talent_profiles_role_valid', talent({ role: 'wizard' }));
    await expectCheckViolation('talent_profiles_headline_usable', talent({ headline: '' }));
    await expectCheckViolation('talent_profiles_skills_bounded', talent({ skills: Array.from({ length: 13 }, (_, i) => `s${i}`) }));
    await expectCheckViolation('talent_profiles_rate_usable', talent({ rate_note: '' }));
    await expectCheckViolation('talent_profiles_city_usable', talent({ city: '' }));
    await expectCheckViolation('talent_profiles_email_shape', talent({ email: 'nope' }));
    await expectCheckViolation('talent_profiles_phone_usable', talent({ phone: '' }));
    const job = (over: Record<string, unknown>) => () => {
      const r = { title: 'Poster', brief: null, role: 'graphic_design', budget_note: null, status: 'open', talent_id: null, ...over };
      return sql`insert into talent_jobs (org_id, title, brief, role, budget_note, status, talent_id, created_by)
        values (${ORG}, ${r.title as string}, ${r.brief as string | null}, ${r.role as string}, ${r.budget_note as string | null},
          ${r.status as string}, ${r.talent_id as string | null}, ${userId})`;
    };
    await expectCheckViolation('talent_jobs_title_usable', job({ title: '' }));
    await expectCheckViolation('talent_jobs_brief_usable', job({ brief: ' ' }));
    await expectCheckViolation('talent_jobs_role_valid', job({ role: 'x' }));
    await expectCheckViolation('talent_jobs_budget_usable', job({ budget_note: '' }));
    await expectCheckViolation('talent_jobs_status_valid', job({ status: 'paused' }));
    await expectCheckViolation('talent_jobs_in_progress_has_talent', job({ status: 'in_progress' }));
    await expect(job({ status: 'in_progress', talent_id: talentId })()).resolves.toBeDefined();
  });

  it('listings, enquiries and image owners refuse each bad row by name', async () => {
    const listing = (over: Record<string, unknown>) => () => {
      const r = { title: 'X', description: null, maker: null, material: null, price_minor: 100, currency: 'INR', sizes: [] as string[], category: 'modern', badge: null, status: 'draft', ...over };
      return sql`insert into market_listings (org_id, title, description, maker, material, price_minor, currency, sizes, category, badge, status, created_by)
        values (${ORG}, ${r.title as string}, ${r.description as string | null}, ${r.maker as string | null}, ${r.material as string | null},
          ${r.price_minor as number}, ${r.currency as string}, ${sql.array(r.sizes as string[])}, ${r.category as string}, ${r.badge as string | null},
          ${r.status as string}, ${userId})`;
    };
    await expectCheckViolation('market_listings_title_usable', listing({ title: '' }));
    await expectCheckViolation('market_listings_description_usable', listing({ description: ' ' }));
    await expectCheckViolation('market_listings_maker_usable', listing({ maker: '' }));
    await expectCheckViolation('market_listings_material_usable', listing({ material: '' }));
    await expectCheckViolation('market_listings_price_non_negative', listing({ price_minor: -1 }));
    await expectCheckViolation('market_listings_currency_shape', listing({ currency: 'rs' }));
    await expectCheckViolation('market_listings_sizes_bounded', listing({ sizes: Array.from({ length: 21 }, (_, i) => `${i}`) }));
    await expectCheckViolation('market_listings_category_valid', listing({ category: 'vintage' }));
    await expectCheckViolation('market_listings_badge_valid', listing({ badge: 'verified' }));
    await expectCheckViolation('market_listings_status_valid', listing({ status: 'pending' }));
    const enquiry = (over: Record<string, unknown>) => () => {
      const r = { kind: 'buy', message: 'Is it available?', contact_name: 'A. Buyer', contact_email: 'a@b.example', status: 'new', ...over };
      return sql`insert into market_enquiries (org_id, listing_id, kind, message, contact_name, contact_email, status, created_by)
        values (${ORG}, ${listingId}, ${r.kind as string}, ${r.message as string}, ${r.contact_name as string}, ${r.contact_email as string}, ${r.status as string}, ${userId})`;
    };
    await expectCheckViolation('market_enquiries_kind_valid', enquiry({ kind: 'rent' }));
    await expectCheckViolation('market_enquiries_message_usable', enquiry({ message: ' ' }));
    await expectCheckViolation('market_enquiries_contact_usable', enquiry({ contact_name: '' }));
    await expectCheckViolation('market_enquiries_email_shape', enquiry({ contact_email: 'x' }));
    await expectCheckViolation('market_enquiries_status_valid', enquiry({ status: 'spam' }));
    const image = (library: string, talent: string | null, listingRef: string | null) => () => sql`
      insert into library_items (org_id, library, title, talent_id, listing_id, created_by) values (${ORG}, ${library}, 'Img', ${talent}, ${listingRef}, ${userId})`;
    await expect(image('portfolio', talentId, null)()).resolves.toBeDefined();
    await expect(image('listing', null, listingId)()).resolves.toBeDefined();
    await expectCheckViolation('library_items_talent_listing_owner', image('portfolio', null, null));
    await expectCheckViolation('library_items_talent_listing_owner', image('listing', null, null));
    await expectCheckViolation('library_items_talent_listing_owner', image('closet', talentId, null));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0110 — the remaining sections
 * ──────────────────────────────────────────────────────────────────────────*/

describe('sections (0110): every CHECK refuses its bad row, by name', () => {
  it('a production’s status and whole-or-none cover; a house’s city and year; a usable logline', async () => {
    await expectCheckViolation('projects_status_valid', () => sql`update projects set status = 'released' where id = ${projectId}`);
    await expectCheckViolation('projects_cover_is_whole', () => sql`update projects set cover_storage_key = 'k' where id = ${projectId}`);
    await expect(sql`update projects set status = 'shooting' where id = ${projectId}`).resolves.toBeDefined();
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Sections House', ${userId}) returning id`;
    await expectCheckViolation('production_houses_city_usable', () => sql`update production_houses set city = ' ' where id = ${h?.id ?? ''}`);
    await expectCheckViolation('production_houses_founded_in_range', () => sql`update production_houses set founded_year = 1700 where id = ${h?.id ?? ''}`);
    const [s1] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${ORG}, ${projectId}, ${'e'.repeat(64)}, 'fountain', 'test') returning id`;
    await expectCheckViolation('script_loglines_logline_usable', () => sql`
      insert into script_loglines (script_id, org_id, logline, updated_by) values (${s1?.id ?? ''}, ${ORG}, ' ', ${userId})`);
    await expect(sql`insert into script_loglines (script_id, org_id, logline, updated_by) values (${s1?.id ?? ''}, ${ORG}, 'A widow returns home.', ${userId})`).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0111–0113 — the Tailor Network as preview25 draws it (Update 3, Prompt 3b)
 * ──────────────────────────────────────────────────────────────────────────*/

describe('the Tailor Network as preview25 draws it (0111–0114): every CHECK refuses its bad row, by name', () => {
  let vendorId = '';
  let requestId = '';
  let messageId = '';
  let guideId = '';
  const SHA = 'c'.repeat(64);
  const CHANGE = 'c:THE CAPTAIN:p:0123456789abcdef';
  const ROW_ID = '3f2a9c1e-0000-4000-8000-000000000001';

  /** One row into `table`: `base` with `over` applied. Only org_id is added — not every table here has created_by. */
  const row = (table: string, base: Record<string, unknown>, over: Record<string, unknown> = {}) => () => {
    const r = { org_id: ORG, ...base, ...over };
    const cols = Object.keys(r);
    return sql.unsafe(
      `insert into "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(r) as never[]);
  };

  beforeAll(async () => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, created_by) values (${ORG}, 'Hem and Hollow', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [r] = await sql<{ id: string }[]>`
      insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'manual', 'Coat fitting', 'new', ${userId}) returning id`;
    requestId = r?.id ?? '';
    const [m] = await sql<{ id: string }[]>`
      insert into tailor_request_messages (org_id, request_id, body, author_user_id)
      values (${ORG}, ${requestId}, 'Fitting on Friday', ${userId}) returning id`;
    messageId = m?.id ?? '';
    const [g] = await sql<{ id: string }[]>`
      insert into measurement_guides (org_id, project_id, vendor_id, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, ${userId}) returning id`;
    guideId = g?.id ?? '';
  });

  /* 0111 — requests, their items, messages and files. */

  const REQ = () => ({ project_id: projectId, vendor_id: vendorId, kind: 'pattern', subject: 'Greatcoat block',
    status: 'new', created_by: userId });

  it('a request names its kind, a subject, a status and exactly one author', async () => {
    await expect(row('tailor_requests', REQ(), { note: 'Two sizes', due_on: '2026-12-01', quantity: 3,
      budget_minor: 450000, currency: 'INR' })()).resolves.toBeDefined();
    // A job the workshop added itself (Prompt 4b): no member author, and the row says so.
    await expect(row('tailor_requests', REQ(), { created_by: null, created_by_vendor: true })()).resolves.toBeDefined();
    await expectCheckViolation('tailor_requests_kind_valid', row('tailor_requests', REQ(), { kind: 'letter' }));
    await expectCheckViolation('tailor_requests_subject_usable', row('tailor_requests', REQ(), { subject: ' ' }));
    await expectCheckViolation('tailor_requests_subject_usable', row('tailor_requests', REQ(), { subject: 's'.repeat(201) }));
    await expectCheckViolation('tailor_requests_note_usable', row('tailor_requests', REQ(), { note: '' }));
    await expectCheckViolation('tailor_requests_status_valid', row('tailor_requests', REQ(), { status: 'sent' }));
    await expectCheckViolation('tailor_requests_quantity_positive', row('tailor_requests', REQ(), { quantity: 0 }));
    await expectCheckViolation('tailor_requests_budget_is_money', row('tailor_requests', REQ(), { budget_minor: 1000 }));
    await expectCheckViolation('tailor_requests_budget_is_money', row('tailor_requests', REQ(), { currency: 'INR' }));
    await expectCheckViolation('tailor_requests_budget_is_money',
      row('tailor_requests', REQ(), { budget_minor: -1, currency: 'INR' }));
    await expectCheckViolation('tailor_requests_budget_is_money',
      row('tailor_requests', REQ(), { budget_minor: 1000, currency: 'inr' }));
    await expectCheckViolation('tailor_requests_one_author', row('tailor_requests', REQ(), { created_by: null }));
    await expectCheckViolation('tailor_requests_one_author', row('tailor_requests', REQ(), { created_by_vendor: true }));
  });

  it('a request has no default status: a writer that forgets it is refused', async () => {
    await expect(sql`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'manual', 'Buttons', ${userId})`)
      .rejects.toMatchObject({ code: '23502', column_name: 'status' });
  });

  const ITEM = () => ({ request_id: requestId, item_kind: 'pattern', ref_id: ROW_ID, sort_order: 0 });

  it('a request item carries what its kind needs, and refuses a row id where a derived key belongs', async () => {
    await expect(row('tailor_request_items', ITEM(), { caption: 'Greatcoat block' })()).resolves.toBeDefined();
    await expect(row('tailor_request_items', { request_id: requestId, item_kind: 'costume', change_key: CHANGE,
      scene_key: 'p:0123456789abcdef', sort_order: 1 })()).resolves.toBeDefined();
    await expect(row('tailor_request_items', { request_id: requestId, item_kind: 'character',
      character_id: characterId, sort_order: 2 })()).resolves.toBeDefined();
    await expectCheckViolation('tailor_request_items_kind_valid', row('tailor_request_items', ITEM(), { item_kind: 'scene' }));
    await expectCheckViolation('tailor_request_items_kind_has_its_reference',
      row('tailor_request_items', ITEM(), { ref_id: null }));
    await expectCheckViolation('tailor_request_items_kind_has_its_reference',
      row('tailor_request_items', ITEM(), { item_kind: 'costume' }));
    await expectCheckViolation('tailor_request_items_kind_has_its_reference',
      row('tailor_request_items', ITEM(), { item_kind: 'character' }));
    await expectCheckViolation('tailor_request_items_change_key_is_derived',
      row('tailor_request_items', ITEM(), { item_kind: 'costume', change_key: ROW_ID }));
    await expectCheckViolation('tailor_request_items_scene_key_is_derived',
      row('tailor_request_items', ITEM(), { scene_key: sceneId }));
    await expectCheckViolation('tailor_request_items_caption_usable', row('tailor_request_items', ITEM(), { caption: ' ' }));
    await expectCheckViolation('tailor_request_items_sort_non_negative', row('tailor_request_items', ITEM(), { sort_order: -1 }));
  });

  it('a message has a body and exactly one author — a member or the workshop', async () => {
    await expect(row('tailor_request_messages', { request_id: requestId, body: 'Received, thank you',
      author_vendor_id: vendorId })()).resolves.toBeDefined();
    await expectCheckViolation('tailor_request_messages_body_usable',
      row('tailor_request_messages', { request_id: requestId, body: ' ', author_user_id: userId }));
    await expectCheckViolation('tailor_request_messages_one_author',
      row('tailor_request_messages', { request_id: requestId, body: 'x', author_user_id: userId, author_vendor_id: vendorId }));
    await expectCheckViolation('tailor_request_messages_one_author',
      row('tailor_request_messages', { request_id: requestId, body: 'x' }));
  });

  const FILE = () => ({ message_id: messageId, storage_key: 'k', sha256: SHA, media_type: 'application/pdf',
    byte_size: 1000, file_name: 'guide.pdf' });

  it('an attachment is whole: a hash, at most 20 MB, an image or a PDF, and a name', async () => {
    await expect(row('tailor_request_files', FILE())()).resolves.toBeDefined();
    await expect(row('tailor_request_files', FILE(), { media_type: 'image/jpeg', file_name: 'fit.jpg' })()).resolves.toBeDefined();
    await expectCheckViolation('tailor_request_files_is_whole', row('tailor_request_files', FILE(), { media_type: 'text/html' }));
    await expectCheckViolation('tailor_request_files_is_whole', row('tailor_request_files', FILE(), { byte_size: 20971521 }));
    await expectCheckViolation('tailor_request_files_is_whole', row('tailor_request_files', FILE(), { sha256: 'abc' }));
    await expectCheckViolation('tailor_request_files_is_whole', row('tailor_request_files', FILE(), { storage_key: ' ' }));
    await expectCheckViolation('tailor_request_files_name_usable', row('tailor_request_files', FILE(), { file_name: ' ' }));
  });

  /* 0112 — catalogue fields, tag kinds, garment types, guides and charts. */

  const WORK = () => ({ library: 'vendor_work', vendor_id: vendorId, title: 'Greatcoat', created_by: userId });

  it("catalogue facts sit only on a workshop's own work, and its money is money", async () => {
    await expect(row('library_items', WORK(), { made_for: 'Film', made_for_name: 'SCRIPT-A',
      consumption: '3.5 m wool', cost_minor: 800000, price_minor: 1200000, currency: 'INR' })()).resolves.toBeDefined();
    await expect(row('library_items', WORK(), { price_minor: 1200000, currency: 'INR' })()).resolves.toBeDefined();
    await expectCheckViolation('library_items_catalogue_only_on_work', row('library_items',
      { library: 'vendor_capability', vendor_id: vendorId, title: 'Buttons', created_by: userId }, { made_for: 'Film' }));
    await expectCheckViolation('library_items_made_for_usable', row('library_items', WORK(), { made_for: ' ' }));
    await expectCheckViolation('library_items_made_for_name_usable', row('library_items', WORK(), { made_for_name: '' }));
    await expectCheckViolation('library_items_consumption_usable', row('library_items', WORK(), { consumption: ' ' }));
    await expectCheckViolation('library_items_catalogue_money', row('library_items', WORK(), { cost_minor: 1000 }));
    await expectCheckViolation('library_items_catalogue_money', row('library_items', WORK(), { currency: 'INR' }));
    await expectCheckViolation('library_items_catalogue_money',
      row('library_items', WORK(), { price_minor: -1, currency: 'INR' }));
    await expectCheckViolation('library_items_catalogue_money',
      row('library_items', WORK(), { cost_minor: 1000, currency: 'rs' }));
  });

  it('a tag is a category or a service, named by every writer, and unique per kind', async () => {
    await expect(sql`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
      values (${ORG}, ${vendorId}, 'category', 'Embroidery', ${userId})`).resolves.toBeDefined();
    // The design lists "Embroidery" as both a category and a service.
    await expect(sql`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
      values (${ORG}, ${vendorId}, 'service', 'Embroidery', ${userId})`).resolves.toBeDefined();
    await expect(sql`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
      values (${ORG}, ${vendorId}, 'service', 'embroidery', ${userId})`).rejects.toMatchObject({ code: '23505' });
    await expectCheckViolation('vendor_tags_kind_valid', () => sql`
      insert into vendor_tags (org_id, vendor_id, kind, tag, created_by) values (${ORG}, ${vendorId}, 'colour', 'Red', ${userId})`);
    // No default: a writer that forgets the kind is refused, not quietly filed as a category.
    await expect(sql`insert into vendor_tags (org_id, vendor_id, tag, created_by)
      values (${ORG}, ${vendorId}, 'Tailoring', ${userId})`).rejects.toMatchObject({ code: '23502', column_name: 'kind' });
  });

  it("an org's own garment type has a name and one to twenty-four usable points", async () => {
    const add = (name: string, points: (string | null)[]) => () => sql`
      insert into garment_measure_types (org_id, name, points, created_by)
      values (${ORG}, ${name}, ${sql.array(points as string[])}, ${userId})`;
    await expect(add('Kurta', ['Chest', 'Length', 'Sleeve'])()).resolves.toBeDefined();
    await expect(add('kurta', ['Chest'])()).rejects.toMatchObject({ code: '23505' });
    await expectCheckViolation('garment_measure_types_name_usable', add(' ', ['Chest']));
    await expectCheckViolation('garment_measure_types_points_counted', add('Sherwani', []));
    await expectCheckViolation('garment_measure_types_points_counted',
      add('Sherwani', Array.from({ length: 25 }, (_, i) => `Point ${i + 1}`)));
    await expectCheckViolation('garment_measure_types_points_usable', add('Sherwani', ['Chest', ' ']));
    await expectCheckViolation('garment_measure_types_points_usable', add('Sherwani', ['Chest', null]));
    await expectCheckViolation('garment_measure_types_points_usable', add('Sherwani', ['Chest', 'x'.repeat(41)]));
  });

  it('a guide names its scene by derived key, and a shot if it has one', async () => {
    const guide = (over: Record<string, unknown>) => row('measurement_guides',
      { project_id: projectId, vendor_id: vendorId, created_by: userId }, over);
    await expect(guide({ scene_key: 'p:0123456789abcdef', shot: 'Wide, walking' })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_guides_scene_key_is_derived', guide({ scene_key: sceneId }));
    await expectCheckViolation('measurement_guides_shot_usable', guide({ shot: ' ' }));
  });

  const VALUE = () => ({ guide_id: guideId, character_id: characterId, garment_type: 'Trouser', point: 'Waist',
    value_text: '32 in', source: 'typed' });

  it('a guide value is kept as typed, says where it came from, and is one per point', async () => {
    await expect(row('measurement_guide_values', VALUE())()).resolves.toBeDefined();
    await expect(row('measurement_guide_values', VALUE(),
      { point: 'Inseam', value_text: '81.3', source: 'size_chart' })()).resolves.toBeDefined();
    await expect(row('measurement_guide_values', VALUE(), { value_text: '33 in' })()).rejects.toMatchObject({ code: '23505' });
    await expectCheckViolation('measurement_guide_values_garment_usable',
      row('measurement_guide_values', VALUE(), { garment_type: ' ' }));
    await expectCheckViolation('measurement_guide_values_point_usable', row('measurement_guide_values', VALUE(), { point: '' }));
    await expectCheckViolation('measurement_guide_values_value_usable',
      row('measurement_guide_values', VALUE(), { value_text: ' ' }));
    await expectCheckViolation('measurement_guide_values_value_usable',
      row('measurement_guide_values', VALUE(), { value_text: '9'.repeat(21) }));
    await expectCheckViolation('measurement_guide_values_source_valid',
      row('measurement_guide_values', VALUE(), { source: 'guessed' }));
  });

  const IMAGE = () => ({ guide_id: guideId, character_id: characterId, storage_key: 'k', sha256: SHA,
    media_type: 'image/png', byte_size: 100 });

  it('a guide image is a whole image, one per character', async () => {
    await expectCheckViolation('measurement_guide_images_is_whole',
      row('measurement_guide_images', IMAGE(), { media_type: 'application/pdf' }));
    await expectCheckViolation('measurement_guide_images_is_whole', row('measurement_guide_images', IMAGE(), { sha256: 'abc' }));
    await expectCheckViolation('measurement_guide_images_is_whole', row('measurement_guide_images', IMAGE(), { byte_size: 0 }));
    await expect(row('measurement_guide_images', IMAGE())()).resolves.toBeDefined();
    await expect(row('measurement_guide_images', IMAGE(), { storage_key: 'k2' })()).rejects.toMatchObject({ code: '23505' });
  });

  it('a measurement chart is a whole image', async () => {
    const CHART = () => ({ storage_key: 'k', sha256: SHA, media_type: 'image/jpeg', byte_size: 10, created_by: userId });
    await expect(row('measurement_charts', CHART())()).resolves.toBeDefined();
    await expectCheckViolation('measurement_charts_is_whole', row('measurement_charts', CHART(), { byte_size: 0 }));
    await expectCheckViolation('measurement_charts_is_whole', row('measurement_charts', CHART(), { media_type: 'image/svg+xml' }));
  });

  /* 0113 — what the other tabs send. */

  it('a pattern may name its production and the sizes it covers', async () => {
    const PATTERN = () => ({ name: 'Greatcoat block', garment: 'coat', file_storage_key: 'k', file_sha256: SHA,
      file_media_type: 'application/pdf', file_byte_size: 1000, file_name: 'coat.pdf', created_by: userId });
    await expect(row('patterns', PATTERN(), { project_id: projectId, sizes: 'S to XL' })()).resolves.toBeDefined();
    await expectCheckViolation('patterns_sizes_usable', row('patterns', PATTERN(), { sizes: ' ' }));
    await expectCheckViolation('patterns_sizes_usable', row('patterns', PATTERN(), { sizes: 's'.repeat(41) }));
  });

  const RAW = () => ({ project_id: projectId, vendor_id: vendorId, title: 'Charcoal wool', direction: 'send',
    created_by: userId });

  it('a raw-material row is on one of two lists, named by every writer', async () => {
    await expect(row('material_requests', RAW(), { unit: 'm', supplier_name: 'Mill Road Fabrics' })()).resolves.toBeDefined();
    await expect(row('material_requests', RAW(), { direction: 'arrange' })()).resolves.toBeDefined();
    await expectCheckViolation('material_requests_direction_valid', row('material_requests', RAW(), { direction: 'both' }));
    await expectCheckViolation('material_requests_unit_usable', row('material_requests', RAW(), { unit: ' ' }));
    await expectCheckViolation('material_requests_supplier_usable', row('material_requests', RAW(), { supplier_name: '' }));
    // No default: a writer that forgets the list is refused, not quietly filed as "arrange".
    await expect(sql`insert into material_requests (org_id, project_id, vendor_id, title, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'Buttons', ${userId})`)
      .rejects.toMatchObject({ code: '23502', column_name: 'direction' });
  });

  it('an inventory dispatch has a workshop it went to', async () => {
    const STOCK = () => ({ name: 'Charcoal wool', category: 'fabric', unit: 'm', on_hand: '12.5', created_by: userId });
    await expect(row('inventory_items', STOCK(), { dispatch_vendor_id: vendorId })()).resolves.toBeDefined();
    await expect(row('inventory_items', STOCK(),
      { dispatch_vendor_id: vendorId, dispatched_at: '2026-11-14T10:00:00Z' })()).resolves.toBeDefined();
    await expectCheckViolation('inventory_items_dispatch_has_a_workshop',
      row('inventory_items', STOCK(), { dispatched_at: '2026-11-14T10:00:00Z' }));
  });

  const LINE = () => ({ project_id: projectId, vendor_id: vendorId, scene_key: 'p:0123456789abcdef',
    character_id: characterId, garments: 2, per_garment_minor: 150000, currency: 'INR', created_by: userId });

  it('a budget line names its scene by derived key, and its money is money', async () => {
    await expect(row('tailor_budget_lines', LINE(), { change_key: CHANGE })()).resolves.toBeDefined();
    await expectCheckViolation('tailor_budget_lines_scene_key_is_derived',
      row('tailor_budget_lines', LINE(), { scene_key: sceneId }));
    await expectCheckViolation('tailor_budget_lines_change_key_is_derived',
      row('tailor_budget_lines', LINE(), { change_key: 'row-id' }));
    await expectCheckViolation('tailor_budget_lines_garments_positive', row('tailor_budget_lines', LINE(), { garments: 0 }));
    await expectCheckViolation('tailor_budget_lines_budget_non_negative',
      row('tailor_budget_lines', LINE(), { per_garment_minor: -1 }));
    await expectCheckViolation('tailor_budget_lines_currency_shape', row('tailor_budget_lines', LINE(), { currency: 'Rs' }));
  });

  it("a shipment's box and pickup are usable when given", async () => {
    const SHIP = () => ({ project_id: projectId, title: 'Fittings to set', from_label: 'Workshop', to_label: 'Stage 4',
      created_by: userId });
    await expect(row('shipments', SHIP(), { length_cm: '60.0', width_cm: '40.0', height_cm: '30.5', weight_kg: '4.25',
      pickup_on: '2026-11-20', pickup_slot: '10:00 to 13:00', pickup_address: 'Workshop, Unit 4',
      deliver_address: 'Stage 4, gate 2' })()).resolves.toBeDefined();
    await expectCheckViolation('shipments_box_non_negative', row('shipments', SHIP(), { length_cm: '-1' }));
    await expectCheckViolation('shipments_box_non_negative', row('shipments', SHIP(), { weight_kg: '-0.5' }));
    await expectCheckViolation('shipments_pickup_slot_usable', row('shipments', SHIP(), { pickup_slot: ' ' }));
    await expectCheckViolation('shipments_pickup_address_usable', row('shipments', SHIP(), { pickup_address: '' }));
    await expectCheckViolation('shipments_deliver_address_usable', row('shipments', SHIP(), { deliver_address: ' ' }));
  });

  /* 0114 — a rendered look as an item, and the raw-material share log. */

  it('a rendered look is a request item of its own kind, and still needs its row', async () => {
    await expect(row('tailor_request_items', ITEM(), { item_kind: 'costume_image' })()).resolves.toBeDefined();
    await expectCheckViolation('tailor_request_items_kind_has_its_reference',
      row('tailor_request_items', ITEM(), { item_kind: 'costume_image', ref_id: null }));
  });

  it('a raw-material share names its audience, its members only for a team, and where it landed', async () => {
    const [t] = await sql<{ id: string }[]>`
      insert into message_threads (org_id, kind, vendor_id, created_by) values (${ORG}, 'vendor', ${vendorId}, ${userId}) returning id`;
    const [m] = await sql<{ id: string }[]>`
      insert into messages (org_id, thread_id, body, created_by) values (${ORG}, ${t?.id ?? ''}, 'For records', ${userId}) returning id`;
    const messageId2 = m?.id ?? '';
    const share = (audience: string, members: (string | null)[], over: { request_id?: string | null; message_id?: string | null }) => () => sql`
      insert into raw_material_shares (org_id, project_id, vendor_id, audience, member_ids, request_id, message_id, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, ${audience}, ${sql.array(members as string[], 2950)},
        ${over.request_id ?? null}, ${over.message_id ?? null}, ${userId})`;
    await expect(share('tailor', [], { request_id: requestId })()).resolves.toBeDefined();
    await expect(share('admin', [], { message_id: messageId2 })()).resolves.toBeDefined();
    await expect(share('team', [userId], { message_id: messageId2 })()).resolves.toBeDefined();
    await expectCheckViolation('raw_material_shares_audience_valid', share('everyone', [], { message_id: messageId2 }));
    await expectCheckViolation('raw_material_shares_members_match', share('team', [], { message_id: messageId2 }));
    await expectCheckViolation('raw_material_shares_members_match', share('team', [userId, null], { message_id: messageId2 }));
    await expectCheckViolation('raw_material_shares_members_match', share('admin', [userId], { message_id: messageId2 }));
    await expectCheckViolation('raw_material_shares_lands_somewhere', share('tailor', [], { message_id: messageId2 }));
    await expectCheckViolation('raw_material_shares_lands_somewhere', share('admin', [], { request_id: requestId }));
    await expectCheckViolation('raw_material_shares_lands_somewhere',
      share('team', [userId], { request_id: requestId, message_id: messageId2 }));
  });
});

describe("the workshop's own desk (0115–0117): every CHECK refuses its bad row, by name", () => {
  let vendorId = '';
  let requestId = '';
  let proposalId = '';
  let sheetId = '';
  let links = 0;
  /** A different SHA-256 for every link: the column is unique. */
  const sha = (): string => { links += 1; return links.toString(16).padStart(64, '0'); };
  const CHANGE = 'c:THE CAPTAIN:p:0123456789abcdef';

  /** One row into `table`: `base` with `over` applied, and org_id. */
  const row = (table: string, base: Record<string, unknown>, over: Record<string, unknown> = {}) => () => {
    const r = { org_id: ORG, ...base, ...over };
    const cols = Object.keys(r);
    return sql.unsafe(
      `insert into "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(r) as never[]);
  };

  beforeAll(async () => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, created_by) values (${ORG}, 'Stitch Lane', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [r] = await sql<{ id: string }[]>`
      insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'manual', 'Waistcoats', 'new', ${userId}) returning id`;
    requestId = r?.id ?? '';
    const [p] = await sql<{ id: string }[]>`
      insert into vendor_proposals (org_id, vendor_id, title, client_name, delivery_days, status)
      values (${ORG}, ${vendorId}, 'Waistcoats for the ball', 'A designer', 10, 'draft') returning id`;
    proposalId = p?.id ?? '';
    const [s] = await sql<{ id: string }[]>`
      insert into vendor_cost_sheets (org_id, vendor_id, request_id) values (${ORG}, ${vendorId}, ${requestId}) returning id`;
    sheetId = s?.id ?? '';
  });

  /* 0115 — the access link, and what a workshop says about itself. */

  const LINK = () => ({ vendor_id: vendorId, token_sha256: sha(), label: 'Sent to the master tailor', created_by: userId });

  it('an access link stores a SHA-256, a usable label, and a revocation whole or not at all', async () => {
    await expect(row('vendor_access_links', LINK())()).resolves.toBeDefined();
    await expect(row('vendor_access_links', LINK(), { revoked_at: new Date(), revoked_by: userId })()).resolves.toBeDefined();
    await expectCheckViolation('vendor_access_links_sha256_shape', row('vendor_access_links', LINK(), { token_sha256: 'A'.repeat(64) }));
    await expectCheckViolation('vendor_access_links_sha256_shape', row('vendor_access_links', LINK(), { token_sha256: 'abc' }));
    await expectCheckViolation('vendor_access_links_label_usable', row('vendor_access_links', LINK(), { label: '  ' }));
    await expectCheckViolation('vendor_access_links_label_usable', row('vendor_access_links', LINK(), { label: 'l'.repeat(81) }));
    await expectCheckViolation('vendor_access_links_revoked_whole', row('vendor_access_links', LINK(), { revoked_at: new Date() }));
    await expectCheckViolation('vendor_access_links_revoked_whole', row('vendor_access_links', LINK(), { revoked_by: userId }));
  });

  it("a workshop's about is up to 1,000 characters, or nothing", async () => {
    await expect(sql`update vendors set about = 'Period coats since 1998' where id = ${vendorId}`).resolves.toBeDefined();
    await expectCheckViolation('vendors_about_usable', () => sql`update vendors set about = ' ' where id = ${vendorId}`);
    await expectCheckViolation('vendors_about_usable', () => sql`update vendors set about = ${'a'.repeat(1001)} where id = ${vendorId}`);
  });

  /* 0116 — the workshop's own tables. */

  it('a team member, a contact and a private client have usable names, and a client\'s money is whole', async () => {
    const TEAM = () => ({ vendor_id: vendorId, name: 'Master Iqbal' });
    await expect(row('vendor_team_members', TEAM(), { skill: 'Cutting', phone: '+91 98200 11111' })()).resolves.toBeDefined();
    await expectCheckViolation('vendor_team_members_name_usable', row('vendor_team_members', TEAM(), { name: ' ' }));
    await expectCheckViolation('vendor_team_members_name_usable', row('vendor_team_members', TEAM(), { name: 'n'.repeat(121) }));
    await expectCheckViolation('vendor_team_members_skill_usable', row('vendor_team_members', TEAM(), { skill: '' }));
    await expectCheckViolation('vendor_team_members_phone_usable', row('vendor_team_members', TEAM(), { phone: '9'.repeat(41) }));

    const CONTACT = () => ({ vendor_id: vendorId, name: 'Mill Road Fabrics', relation: 'buy_from' });
    await expect(row('vendor_contacts', CONTACT(), { items: 'Wool, lining', phone: '+91 22 0000 0000', city: 'Mumbai' })())
      .resolves.toBeDefined();
    await expect(row('vendor_contacts', CONTACT(), { relation: 'sell_to' })()).resolves.toBeDefined();
    await expectCheckViolation('vendor_contacts_name_usable', row('vendor_contacts', CONTACT(), { name: ' ' }));
    await expectCheckViolation('vendor_contacts_relation_valid', row('vendor_contacts', CONTACT(), { relation: 'friend' }));
    await expectCheckViolation('vendor_contacts_items_usable', row('vendor_contacts', CONTACT(), { items: '' }));
    await expectCheckViolation('vendor_contacts_phone_usable', row('vendor_contacts', CONTACT(), { phone: ' ' }));
    await expectCheckViolation('vendor_contacts_city_usable', row('vendor_contacts', CONTACT(), { city: '' }));

    const CLIENT = () => ({ vendor_id: vendorId, name: 'A wedding party', orders: 2 });
    await expect(row('vendor_private_clients', CLIENT(), { kind: 'Wedding', phone: '+91 98200 22222', city: 'Pune',
      value_minor: 1200000, currency: 'INR' })()).resolves.toBeDefined();
    await expectCheckViolation('vendor_private_clients_name_usable', row('vendor_private_clients', CLIENT(), { name: ' ' }));
    await expectCheckViolation('vendor_private_clients_kind_usable', row('vendor_private_clients', CLIENT(), { kind: '' }));
    await expectCheckViolation('vendor_private_clients_phone_usable', row('vendor_private_clients', CLIENT(), { phone: '' }));
    await expectCheckViolation('vendor_private_clients_city_usable', row('vendor_private_clients', CLIENT(), { city: ' ' }));
    await expectCheckViolation('vendor_private_clients_orders_non_negative', row('vendor_private_clients', CLIENT(), { orders: -1 }));
    await expectCheckViolation('vendor_private_clients_value_is_money', row('vendor_private_clients', CLIENT(), { value_minor: 1000 }));
    await expectCheckViolation('vendor_private_clients_value_is_money', row('vendor_private_clients', CLIENT(), { currency: 'INR' }));
    await expectCheckViolation('vendor_private_clients_value_is_money',
      row('vendor_private_clients', CLIENT(), { value_minor: -1, currency: 'INR' }));
    await expectCheckViolation('vendor_private_clients_value_is_money',
      row('vendor_private_clients', CLIENT(), { value_minor: 1000, currency: 'inr' }));
  });

  it("a private client's order count has no default: a writer that forgets it is refused", async () => {
    await expect(sql`insert into vendor_private_clients (org_id, vendor_id, name) values (${ORG}, ${vendorId}, 'Walk-in')`)
      .rejects.toMatchObject({ code: '23502', column_name: 'orders' });
  });

  it('a note has a usable title and body, names a scene by its derived key, and a locked note has something in it', async () => {
    const NOTE = () => ({ vendor_id: vendorId });
    await expect(row('vendor_notes', NOTE(), { title: 'Cutting list', body: 'Two waistcoats, then the coat.',
      project_id: projectId, scene_key: 'p:0123456789abcdef', character_id: characterId })()).resolves.toBeDefined();
    await expect(row('vendor_notes', NOTE(), { body: 'Locked for the record.', locked_at: new Date() })()).resolves.toBeDefined();
    await expect(row('vendor_notes', NOTE())()).resolves.toBeDefined();
    await expectCheckViolation('vendor_notes_title_usable', row('vendor_notes', NOTE(), { title: ' ' }));
    await expectCheckViolation('vendor_notes_title_usable', row('vendor_notes', NOTE(), { title: 't'.repeat(201) }));
    await expectCheckViolation('vendor_notes_body_usable', row('vendor_notes', NOTE(), { body: '  ' }));
    await expectCheckViolation('vendor_notes_body_usable', row('vendor_notes', NOTE(), { body: 'b'.repeat(20001) }));
    await expectCheckViolation('vendor_notes_scene_key_is_derived', row('vendor_notes', NOTE(), { scene_key: sceneId }));
    await expectCheckViolation('vendor_notes_locked_has_content', row('vendor_notes', NOTE(), { locked_at: new Date() }));
  });

  it('a proposal is a draft with no sent time or sent with one, and its lines are whole', async () => {
    const PROPOSAL = () => ({ vendor_id: vendorId, title: 'Ball waistcoats', client_name: 'A designer', delivery_days: 12, status: 'draft' });
    await expect(row('vendor_proposals', PROPOSAL(), { terms: 'Half on order.', project_id: projectId })()).resolves.toBeDefined();
    await expect(row('vendor_proposals', PROPOSAL(), { status: 'sent', sent_at: new Date(), request_id: requestId })()).resolves.toBeDefined();
    await expectCheckViolation('vendor_proposals_title_usable', row('vendor_proposals', PROPOSAL(), { title: ' ' }));
    await expectCheckViolation('vendor_proposals_client_usable', row('vendor_proposals', PROPOSAL(), { client_name: '' }));
    await expectCheckViolation('vendor_proposals_days_positive', row('vendor_proposals', PROPOSAL(), { delivery_days: 0 }));
    await expectCheckViolation('vendor_proposals_terms_usable', row('vendor_proposals', PROPOSAL(), { terms: ' ' }));
    await expectCheckViolation('vendor_proposals_status_valid', row('vendor_proposals', PROPOSAL(), { status: 'accepted' }));
    await expectCheckViolation('vendor_proposals_sent_whole', row('vendor_proposals', PROPOSAL(), { status: 'sent' }));
    await expectCheckViolation('vendor_proposals_sent_whole', row('vendor_proposals', PROPOSAL(), { sent_at: new Date() }));

    const LINE = () => ({ vendor_id: vendorId, proposal_id: proposalId, style: 'Waistcoat', quantity: 4, rate_minor: 250000,
      currency: 'INR', sort_order: 0 });
    await expect(row('vendor_proposal_lines', LINE())()).resolves.toBeDefined();
    await expectCheckViolation('vendor_proposal_lines_style_usable', row('vendor_proposal_lines', LINE(), { style: ' ' }));
    await expectCheckViolation('vendor_proposal_lines_quantity_positive', row('vendor_proposal_lines', LINE(), { quantity: 0 }));
    await expectCheckViolation('vendor_proposal_lines_rate_non_negative', row('vendor_proposal_lines', LINE(), { rate_minor: -1 }));
    await expectCheckViolation('vendor_proposal_lines_currency_valid', row('vendor_proposal_lines', LINE(), { currency: 'inr' }));
    await expectCheckViolation('vendor_proposal_lines_sort_non_negative', row('vendor_proposal_lines', LINE(), { sort_order: -1 }));
  });

  it('a proposal has no default status: a writer that forgets it is refused', async () => {
    await expect(sql`insert into vendor_proposals (org_id, vendor_id, title, client_name, delivery_days)
      values (${ORG}, ${vendorId}, 'Capes', 'A designer', 5)`)
      .rejects.toMatchObject({ code: '23502', column_name: 'status' });
  });

  it('a cost line: every figure 0 or more or not entered, days 0 or more, and a derived costume key', async () => {
    const COST = () => ({ vendor_id: vendorId, sheet_id: sheetId, label: 'Waistcoat', currency: 'INR', sort_order: 0 });
    await expect(row('vendor_cost_lines', COST(), { sub: 'Wool, lined', change_key: CHANGE, budget_minor: 100000,
      master_minor: 50000, stitching_minor: 0, days: 3 })()).resolves.toBeDefined();
    await expectCheckViolation('vendor_cost_lines_label_usable', row('vendor_cost_lines', COST(), { label: ' ' }));
    await expectCheckViolation('vendor_cost_lines_sub_usable', row('vendor_cost_lines', COST(), { sub: '' }));
    await expectCheckViolation('vendor_cost_lines_change_key_is_derived', row('vendor_cost_lines', COST(), { change_key: sceneId }));
    await expectCheckViolation('vendor_cost_lines_figures_non_negative', row('vendor_cost_lines', COST(), { stitching_minor: -1 }));
    await expectCheckViolation('vendor_cost_lines_figures_non_negative', row('vendor_cost_lines', COST(), { other_minor: -5 }));
    await expectCheckViolation('vendor_cost_lines_figures_non_negative', row('vendor_cost_lines', COST(), { budget_minor: -1 }));
    await expectCheckViolation('vendor_cost_lines_days_non_negative', row('vendor_cost_lines', COST(), { days: -1 }));
    await expectCheckViolation('vendor_cost_lines_currency_valid', row('vendor_cost_lines', COST(), { currency: 'rupees' }));
    await expectCheckViolation('vendor_cost_lines_sort_non_negative', row('vendor_cost_lines', COST(), { sort_order: -1 }));
  });

  /* 0117 — what a workshop writes in two shared tables. */

  it('a workshop authors its own gallery piece and its tags, and every other row keeps its member author', async () => {
    const PIECE = () => ({ library: 'vendor_work', vendor_id: vendorId, title: 'Frock coat' });
    await expect(row('library_items', PIECE(), { created_by: userId })()).resolves.toBeDefined();
    await expect(row('library_items', PIECE(), { created_by: null, created_by_vendor: true })()).resolves.toBeDefined();
    await expectCheckViolation('library_items_one_author', row('library_items', PIECE(), { created_by: null }));
    await expectCheckViolation('library_items_one_author', row('library_items', PIECE(), { created_by: userId, created_by_vendor: true }));
    // Only its gallery: a capability reference is a member's record of the workshop.
    await expectCheckViolation('library_items_one_author',
      row('library_items', PIECE(), { library: 'vendor_capability', created_by: null, created_by_vendor: true }));

    const TAG = () => ({ vendor_id: vendorId, tag: 'Coats', kind: 'category' });
    await expect(row('vendor_tags', TAG(), { created_by: userId })()).resolves.toBeDefined();
    await expect(row('vendor_tags', TAG(), { tag: 'Stitching', kind: 'service', created_by: null, created_by_vendor: true })())
      .resolves.toBeDefined();
    await expectCheckViolation('vendor_tags_one_author', row('vendor_tags', TAG(), { created_by: null }));
    await expectCheckViolation('vendor_tags_one_author', row('vendor_tags', TAG(), { created_by: userId, created_by_vendor: true }));
  });
});

describe('files, the audit log and the mail outbox (0118–0119): every CHECK refuses its bad row, by name', () => {
  const SHA = 'a'.repeat(64);
  it('org_files refuses each bad row by name', async () => {
    const file = (over: Record<string, unknown>) => () => {
      const r = { kind: 'picture', storage_key: `orgs/${ORG}/projects/org/${SHA}`, sha256: SHA, byte_size: 10, content_type: 'image/png', original_name: 'swatch.png', ...over };
      return sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${ORG}, ${r.kind as string}, ${r.storage_key as string}, ${r.sha256 as string}, ${r.byte_size as number}, ${r.content_type as string}, ${r.original_name as string}, ${userId})`;
    };
    await expect(file({})()).resolves.toBeDefined();
    await expectCheckViolation('org_files_kind_valid', file({ kind: 'spreadsheet' }));
    await expectCheckViolation('org_files_sha_shape', file({ sha256: 'ABC' }));
    await expectCheckViolation('org_files_size_positive', file({ byte_size: 0 }));
    await expectCheckViolation('org_files_size_positive', file({ byte_size: 524288001 }));
    await expectCheckViolation('org_files_name_usable', file({ original_name: ' ' }));
    await expectCheckViolation('org_files_type_usable', file({ content_type: '' }));
    await expectCheckViolation('org_files_key_usable', file({ storage_key: '' }));
  });

  it('audit_events refuses blank fields by name, and refuses UPDATE and DELETE by its trigger', async () => {
    const event = (over: Record<string, unknown>) => () => {
      const r = { action: 'file.kyc.url', target_kind: 'org_file', target_id: 'x', ...over };
      return sql`insert into audit_events (org_id, actor_user_id, action, target_kind, target_id)
        values (${ORG}, ${userId}, ${r.action as string}, ${r.target_kind as string}, ${r.target_id as string}) returning id`;
    };
    const [row] = (await event({})()) as unknown as { id: string }[];
    await expectCheckViolation('audit_events_action_usable', event({ action: ' ' }));
    await expectCheckViolation('audit_events_target_kind_usable', event({ target_kind: '' }));
    await expectCheckViolation('audit_events_target_id_usable', event({ target_id: '' }));
    await expectCheckViolation('audit_events_append_only', () => sql`update audit_events set action = 'tidied' where id = ${row?.id ?? ''}`);
    await expectCheckViolation('audit_events_append_only', () => sql`delete from audit_events where id = ${row?.id ?? ''}`);
  });

  it('mail_outbox refuses each bad row by name; sent_at goes with status sent, both ways', async () => {
    const mail = (over: Record<string, unknown>) => () => {
      const r = { to_email: 'wardrobe@example.test', reply_to: null, subject: 'Fitting', text_body: 'Hello', html_body: null, attachments: '[]', kind: 'notify', status: 'queued', attempts: 0, last_error: null, sent_at: null, ...over };
      return sql`insert into mail_outbox (org_id, to_email, reply_to, subject, text_body, html_body, attachments, kind, status, attempts, last_error, sent_at, created_by)
        values (${ORG}, ${r.to_email as string}, ${r.reply_to as string | null}, ${r.subject as string}, ${r.text_body as string}, ${r.html_body as string | null},
                ${r.attachments as string}::text::jsonb, ${r.kind as string}, ${r.status as string}, ${r.attempts as number}, ${r.last_error as string | null}, ${r.sent_at as string | null}, ${userId})`;
    };
    await expect(mail({})()).resolves.toBeDefined();
    await expect(mail({ status: 'sent', sent_at: new Date().toISOString() })()).resolves.toBeDefined();
    await expectCheckViolation('mail_outbox_to_shape', mail({ to_email: 'nobody' }));
    await expectCheckViolation('mail_outbox_reply_to_shape', mail({ reply_to: 'nope' }));
    await expectCheckViolation('mail_outbox_subject_usable', mail({ subject: ' ' }));
    await expectCheckViolation('mail_outbox_text_usable', mail({ text_body: '' }));
    await expectCheckViolation('mail_outbox_html_usable', mail({ html_body: '' }));
    await expectCheckViolation('mail_outbox_attachments_array', mail({ attachments: '{}' }));
    await expectCheckViolation('mail_outbox_kind_valid', mail({ kind: 'spam' }));
    await expectCheckViolation('mail_outbox_status_valid', mail({ status: 'lost' }));
    await expectCheckViolation('mail_outbox_attempts_bounded', mail({ attempts: 6 }));
    await expectCheckViolation('mail_outbox_error_usable', mail({ last_error: 'x'.repeat(2001) }));
    await expectCheckViolation('mail_outbox_sent_iff', mail({ status: 'sent', sent_at: null }));
    await expectCheckViolation('mail_outbox_sent_iff', mail({ status: 'queued', sent_at: new Date().toISOString() }));
  });
});

describe("a production's records (0120): every CHECK refuses its bad row, by name", () => {
  let memberId = '';
  let proposalId = '';
  let imageId = '';
  let n = 0;
  const cid = () => `c-${(n += 1)}-${Math.random().toString(36).slice(2)}`;
  // JSON values are wrapped and converted at run time: `sql` is assigned in beforeAll, after these cases are collected.
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, created_by: userId, ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  beforeAll(async () => {
    const [m] = await sql<{ id: string }[]>`insert into project_team_members (org_id, project_id, client_id, name, created_by)
      values (${ORG}, ${projectId}, 'base-member', 'Ira Menon', ${userId}) returning id`;
    memberId = m?.id ?? '';
    const [pr] = await sql<{ id: string }[]>`insert into proposals (org_id, project_id, created_by) values (${ORG}, ${projectId}, ${userId}) returning id`;
    proposalId = pr?.id ?? '';
    const [b] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${characterId}::uuid, 'Proposal refs', ${userId}::uuid) returning id`;
    const hash = '9'.repeat(64);
    const [img] = await sql<{ id: string }[]>`insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${b?.id ?? ''}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 1000, 'image/jpeg', ${userId}::uuid) returning id`;
    imageId = img?.id ?? '';
  });

  const long = (k: number) => 'x'.repeat(k + 1);
  const base: Record<string, () => Record<string, unknown>> = {
    project_details: () => ({ project_id: projectId }),
    project_team_members: () => ({ project_id: projectId, client_id: cid(), name: 'Ravi Kale' }),
    project_locations: () => ({ project_id: projectId, client_id: cid(), name: 'Old mill' }),
    project_songs: () => ({ project_id: projectId, client_id: cid(), title: 'Monsoon song' }),
    merch_plan_items: () => ({ project_id: projectId, client_id: cid() }),
    brand_deals: () => ({ project_id: projectId, client_id: cid(), brand: 'Tea Co' }),
    project_terms: () => ({ project_id: projectId, client_id: cid(), word: `term-${cid()}` }),
    proposal_timeline_steps: () => ({ proposal_id: proposalId, client_id: cid() }),
    proposal_versions: () => ({ proposal_id: proposalId, snapshot: J({ intro: 'x' }), sent_at: new Date() }),
    planned_scenes: () => ({ project_id: projectId, client_id: cid(), title: 'Opening' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['project_details_season_usable', 'project_details', { season: ' ' }],
    ['project_details_episodes_range', 'project_details', { episodes: 0 }],
    ['project_details_runtime_range', 'project_details', { runtime_minutes: 1441 }],
    ['project_details_language_usable', 'project_details', { language: '' }],
    ['project_details_setting_usable', 'project_details', { setting: long(200) }],
    ['project_details_shoot_ordered', 'project_details', { shoot_start: '2026-12-10', shoot_end: '2026-12-01' }],
    ['project_details_logline_usable', 'project_details', { logline: ' ' }],
    ['project_details_producer_usable', 'project_details', { producer: '' }],
    ['project_details_currency_shape', 'project_details', { currency: 'inr' }],
    ['project_details_movie_budget_minor_non_negative', 'project_details', { movie_budget_minor: -1 }],
    ['project_details_designer_fee_minor_non_negative', 'project_details', { designer_fee_minor: -1 }],
    ['project_details_team_fee_minor_non_negative', 'project_details', { team_fee_minor: -1 }],
    ['project_details_gst_range', 'project_details', { gst_percent: 29 }],
    ['project_details_draft_usable', 'project_details', { draft: '' }],
    ['project_team_members_client_id_usable', 'project_team_members', { client_id: ' ' }],
    ['project_team_members_position_non_negative', 'project_team_members', { position: -1 }],
    ['project_team_members_name_usable', 'project_team_members', { name: ' ' }],
    ['project_team_members_role_usable', 'project_team_members', { role: '' }],
    ['project_team_members_department_valid', 'project_team_members', { department: 'Catering' }],
    ['project_team_members_mobile_usable', 'project_team_members', { mobile: '' }],
    ['project_team_members_email_shape', 'project_team_members', { email: 'nope' }],
    ['project_team_members_city_usable', 'project_team_members', { city: '' }],
    ['project_team_members_dates_ordered', 'project_team_members', { from_on: '2026-12-10', to_on: '2026-12-01' }],
    ['project_locations_client_id_usable', 'project_locations', { client_id: '' }],
    ['project_locations_position_non_negative', 'project_locations', { position: -1 }],
    ['project_locations_name_usable', 'project_locations', { name: '' }],
    ['project_locations_address_usable', 'project_locations', { address: ' ' }],
    ['project_locations_int_ext_valid', 'project_locations', { int_ext: 'OUTSIDE' }],
    ['project_locations_scenes_note_usable', 'project_locations', { scenes_note: '' }],
    ['project_songs_client_id_usable', 'project_songs', { client_id: '' }],
    ['project_songs_position_non_negative', 'project_songs', { position: -1 }],
    ['project_songs_title_usable', 'project_songs', { title: ' ' }],
    ['project_songs_scene_key_is_derived', 'project_songs', { scene_key: '4b1d0e9e-0000-4000-8000-000000000000' }],
    ['project_songs_singer_usable', 'project_songs', { singer: '' }],
    ['project_songs_choreographer_usable', 'project_songs', { choreographer: '' }],
    ['project_songs_looks_note_usable', 'project_songs', { looks_note: '' }],
    ['project_songs_youtube_https', 'project_songs', { youtube_url: 'http://youtube.example/x' }],
    ['project_songs_audio_name_usable', 'project_songs', { audio_name: '' }],
    ['merch_plan_items_client_id_usable', 'merch_plan_items', { client_id: '' }],
    ['merch_plan_items_position_non_negative', 'merch_plan_items', { position: -1 }],
    ['merch_plan_items_category_valid', 'merch_plan_items', { category: 'Umbrella' }],
    ['merch_plan_items_for_whom_usable', 'merch_plan_items', { for_whom: '' }],
    ['merch_plan_items_name_usable', 'merch_plan_items', { name: '' }],
    ['merch_plan_items_colour_usable', 'merch_plan_items', { colour: '' }],
    ['merch_plan_items_graphics_usable', 'merch_plan_items', { graphics: '' }],
    ['merch_plan_items_embroidery_usable', 'merch_plan_items', { embroidery: '' }],
    ['merch_plan_items_sizes_object', 'merch_plan_items', { sizes: J([1, 2]) }],
    ['merch_plan_items_unit_budget_minor_non_negative', 'merch_plan_items', { unit_budget_minor: -5 }],
    ['merch_plan_items_currency_shape', 'merch_plan_items', { currency: 'RUPEE' }],
    ['merch_plan_items_review_valid', 'merch_plan_items', { review: 'Maybe' }],
    ['brand_deals_client_id_usable', 'brand_deals', { client_id: '' }],
    ['brand_deals_position_non_negative', 'brand_deals', { position: -1 }],
    ['brand_deals_brand_usable', 'brand_deals', { brand: ' ' }],
    ['brand_deals_product_usable', 'brand_deals', { product: '' }],
    ['brand_deals_scene_key_is_derived', 'brand_deals', { scene_key: 'scene-4' }],
    ['brand_deals_dialogue_usable', 'brand_deals', { dialogue: '' }],
    ['brand_deals_deal_type_usable', 'brand_deals', { deal_type: '' }],
    ['brand_deals_value_minor_non_negative', 'brand_deals', { value_minor: -1 }],
    ['brand_deals_currency_shape', 'brand_deals', { currency: 'X' }],
    ['brand_deals_contact_name_usable', 'brand_deals', { contact_name: '' }],
    ['brand_deals_phone_usable', 'brand_deals', { phone: '' }],
    ['brand_deals_email_shape', 'brand_deals', { email: 'nobody' }],
    ['brand_deals_status_valid', 'brand_deals', { status: 'Maybe' }],
    ['project_terms_client_id_usable', 'project_terms', { client_id: '' }],
    ['project_terms_position_non_negative', 'project_terms', { position: -1 }],
    ['project_terms_word_usable', 'project_terms', { word: ' ' }],
    ['project_terms_meaning_usable', 'project_terms', { meaning: '' }],
    ['proposal_timeline_steps_client_id_usable', 'proposal_timeline_steps', { client_id: '' }],
    ['proposal_timeline_steps_position_non_negative', 'proposal_timeline_steps', { position: -1 }],
    ['proposal_timeline_steps_when_text_usable', 'proposal_timeline_steps', { when_text: '' }],
    ['proposal_timeline_steps_what_usable', 'proposal_timeline_steps', { what: '' }],
    ['proposal_timeline_steps_detail_usable', 'proposal_timeline_steps', { detail: '' }],
    ['proposal_versions_snapshot_object', 'proposal_versions', { snapshot: J('a string') }],
    ['planned_scenes_client_id_usable', 'planned_scenes', { client_id: '' }],
    ['planned_scenes_position_non_negative', 'planned_scenes', { position: -1 }],
    ['planned_scenes_number_label_usable', 'planned_scenes', { number_label: long(20) }],
    ['planned_scenes_title_usable', 'planned_scenes', { title: '' }],
    ['planned_scenes_characters_bounded', 'planned_scenes', { characters: Array.from({ length: 51 }, (_, i) => `C${i}`) }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    // project_details is one per production; each case runs on a fresh one.
    if (table === 'project_details') await sql`delete from project_details where project_id = ${projectId}`;
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) {
      if (table === 'project_details') await sql`delete from project_details where project_id = ${projectId}`;
      await expect(insert(table, make())()).resolves.toBeDefined();
    }
  });

  it('team members: a member cannot manage themself, a reporting cycle is refused by its trigger, and KYC kinds are closed', async () => {
    await expectCheckViolation('project_team_members_not_own_manager', () => sql`update project_team_members set reports_to = id where id = ${memberId}`);
    const [b] = await sql<{ id: string }[]>`insert into project_team_members (org_id, project_id, client_id, name, reports_to, created_by)
      values (${ORG}, ${projectId}, ${cid()}, 'Under Ira', ${memberId}, ${userId}) returning id`;
    await expectCheckViolation('project_team_members_no_cycle', () => sql`update project_team_members set reports_to = ${b?.id ?? ''} where id = ${memberId}`);
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'kyc', ${`orgs/${ORG}/projects/org/${'7'.repeat(64)}`}, ${'7'.repeat(64)}, 10, 'application/pdf', 'id.pdf', ${userId}) returning id`;
    await expectCheckViolation('team_member_documents_kind_valid', insert('team_member_documents', { member_id: memberId, kind: 'passport', file_id: f?.id, consent_at: new Date() }));
  });

  it('proposals: sent iff not draft, decided as a whole, known sections; versions are never edited; refs order is non-negative', async () => {
    const [p2] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Proposal rig') returning id`;
    const prop = (over: Record<string, unknown>) => insert('proposals', { project_id: p2?.id, ...over });
    await expectCheckViolation('proposals_intro_usable', prop({ intro: '' }));
    await expectCheckViolation('proposals_sections_known', prop({ sections_off: ['cover', 'gossip'] }));
    await expectCheckViolation('proposals_status_valid', prop({ status: 'lost', sent_at: new Date() }));
    await expectCheckViolation('proposals_sent_iff', prop({ status: 'sent' }));
    await expectCheckViolation('proposals_sent_iff', prop({ status: 'draft', sent_at: new Date() }));
    await expectCheckViolation('proposals_decided_whole', prop({ status: 'accepted', sent_at: new Date() }));
    await expectCheckViolation('proposals_decided_whole', prop({ status: 'sent', sent_at: new Date(), decided_at: new Date(), decided_by: userId }));
    await expectCheckViolation('proposal_refs_position_non_negative', insert('proposal_refs', { proposal_id: proposalId, moodboard_image_id: imageId, position: -1 }));
    const [v] = await sql<{ id: string }[]>`insert into proposal_versions (org_id, proposal_id, snapshot, sent_at, created_by)
      values (${ORG}, ${proposalId}, ${sql.json({ intro: 'v1' })}, now(), ${userId}) returning id`;
    await expectCheckViolation('proposal_versions_unedited', () => sql`update proposal_versions set sent_at = now() where id = ${v?.id ?? ''}`);
  });
});

describe('knowledge, library and inspiration (0121): every CHECK refuses its bad row, by name', () => {
  let folderId = '';
  let videoFolderId = '';
  let pictureId = '';
  let videoId = '';
  let n = 0;
  const cid = () => `k-${(n += 1)}-${Math.random().toString(36).slice(2)}`;
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, created_by: userId, ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const file = async (kind: string): Promise<string> => {
    const sha = Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, ${kind}, ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, ${kind === 'video' ? 'video/mp4' : 'image/png'}, 'f', ${userId}) returning id`;
    return f?.id ?? '';
  };
  beforeAll(async () => {
    const [f] = await sql<{ id: string }[]>`insert into kb_folders (org_id, client_id, name, created_by) values (${ORG}, ${cid()}, 'Draping', ${userId}) returning id`;
    folderId = f?.id ?? '';
    const [v] = await sql<{ id: string }[]>`insert into video_folders (org_id, client_id, name, created_by) values (${ORG}, ${cid()}, 'Talks', ${userId}) returning id`;
    videoFolderId = v?.id ?? '';
    pictureId = await file('picture');
    videoId = await file('video');
  });

  const long = (k: number) => 'x'.repeat(k + 1);
  const OWN = 'o:5f0c6a52-6b0e-4d7c-9a51-3b8f2c1d4e6a';
  const base: Record<string, () => Record<string, unknown>> = {
    kb_folders: () => ({ client_id: cid(), name: 'Period' }),
    kb_articles: () => ({ folder_id: folderId, client_id: cid(), title: 'Kalidar cuts' }),
    glossary_terms: () => ({ client_id: cid(), term: 'Angrakha' }),
    glossary_notes: () => ({ client_id: cid(), term_key: `s:${cid()}`, note: 'Ask the cutter' }),
    glossary_pictures: () => ({ client_id: cid(), term_key: OWN, file_id: pictureId }),
    video_folders: () => ({ client_id: cid(), name: 'Embroidery' }),
    saved_videos: () => ({ folder_id: videoFolderId, client_id: cid(), title: 'Zardozi', video_url: 'https://www.youtube.com/watch?v=abcdefghijk' }),
    reference_pictures: () => ({ client_id: cid(), title: 'Collar', file_id: pictureId }),
    inspiration_items: () => ({ client_id: cid(), url: 'https://example.test/a', category: 'Styling', platform: 'Other' }),
    user_preferences: () => ({ user_id: userId, key: `research.${cid().replace(/[^a-z]/g, '')}`, value: J({ folderId: 'x' }) }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['kb_folders_client_id_usable', 'kb_folders', { client_id: ' ' }],
    ['kb_folders_position_non_negative', 'kb_folders', { position: -1 }],
    ['kb_folders_name_usable', 'kb_folders', { name: '' }],
    ['kb_folders_category_usable', 'kb_folders', { category: ' ' }],
    ['kb_articles_client_id_usable', 'kb_articles', { client_id: long(200) }],
    ['kb_articles_position_non_negative', 'kb_articles', { position: -1 }],
    ['kb_articles_title_usable', 'kb_articles', { title: ' ' }],
    ['kb_articles_body_usable', 'kb_articles', { body: long(100000) }],
    ['kb_articles_tags_bounded', 'kb_articles', { tags: Array.from({ length: 31 }, (_, i) => `t${i}`) }],
    ['glossary_terms_client_id_usable', 'glossary_terms', { client_id: '' }],
    ['glossary_terms_position_non_negative', 'glossary_terms', { position: -1 }],
    ['glossary_terms_term_usable', 'glossary_terms', { term: long(120) }],
    ['glossary_terms_category_valid', 'glossary_terms', { category: 'Shoes' }],
    ['glossary_terms_definition_usable', 'glossary_terms', { definition: '' }],
    ['glossary_terms_on_set_usable', 'glossary_terms', { on_set: ' ' }],
    ['glossary_notes_client_id_usable', 'glossary_notes', { client_id: ' ' }],
    ['glossary_notes_position_non_negative', 'glossary_notes', { position: -1 }],
    ['glossary_notes_term_key_shape', 'glossary_notes', { term_key: 'o:not-a-uuid' }],
    ['glossary_notes_note_usable', 'glossary_notes', { note: ' ' }],
    ['glossary_pictures_client_id_usable', 'glossary_pictures', { client_id: '' }],
    ['glossary_pictures_position_non_negative', 'glossary_pictures', { position: -1 }],
    ['glossary_pictures_term_key_shape', 'glossary_pictures', { term_key: 'Khadi' }],
    ['video_folders_client_id_usable', 'video_folders', { client_id: '' }],
    ['video_folders_position_non_negative', 'video_folders', { position: -1 }],
    ['video_folders_name_usable', 'video_folders', { name: ' ' }],
    ['saved_videos_client_id_usable', 'saved_videos', { client_id: ' ' }],
    ['saved_videos_position_non_negative', 'saved_videos', { position: -1 }],
    ['saved_videos_title_usable', 'saved_videos', { title: '' }],
    ['saved_videos_video_url_shape', 'saved_videos', { video_url: 'ftp://example.test/v' }],
    ['saved_videos_file_name_usable', 'saved_videos', { file_name: ' ' }],
    ['saved_videos_note_usable', 'saved_videos', { note: '' }],
    ['saved_videos_one_source', 'saved_videos', { file_id: null, video_url: null }],
    ['reference_pictures_client_id_usable', 'reference_pictures', { client_id: '' }],
    ['reference_pictures_position_non_negative', 'reference_pictures', { position: -1 }],
    ['reference_pictures_title_usable', 'reference_pictures', { title: ' ' }],
    ['reference_pictures_note_usable', 'reference_pictures', { note: '' }],
    ['inspiration_items_client_id_usable', 'inspiration_items', { client_id: ' ' }],
    ['inspiration_items_position_non_negative', 'inspiration_items', { position: -1 }],
    ['inspiration_items_url_shape', 'inspiration_items', { url: 'javascript:alert(1)' }],
    ['inspiration_items_caption_usable', 'inspiration_items', { caption: ' ' }],
    ['inspiration_items_category_usable', 'inspiration_items', { category: ' ' }],
    ['inspiration_items_platform_valid', 'inspiration_items', { platform: 'MySpace' }],
    ['inspiration_items_has_source', 'inspiration_items', { url: null, file_id: null }],
    ['user_preferences_key_shape', 'user_preferences', { key: 'Research..folder' }],
    ['user_preferences_value_bounded', 'user_preferences', { value: J({ big: 'x'.repeat(10001) }) }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) await expect(insert(table, make())()).resolves.toBeDefined();
  });

  it('a saved video has exactly one source: both is refused as firmly as neither', async () => {
    await expectCheckViolation('saved_videos_one_source', insert('saved_videos', { ...base['saved_videos']?.(), file_id: videoId }));
    await expect(insert('saved_videos', { ...base['saved_videos']?.(), video_url: null, file_id: videoId, file_name: 'zardozi.mp4' })()).resolves.toBeDefined();
  });
});

describe('operations, houses, people, the cart, briefs and transcripts (0122): every CHECK refuses its bad row, by name', () => {
  const ids = { design: '', house: '', talent: '', item: '', file: '', brief: '', transcript: '' };
  let n = 0;
  const cid = () => `o5-${(n += 1)}-${Math.random().toString(36).slice(2)}`;
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, created_by: userId, ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  beforeAll(async () => {
    const collection = await one(sql`insert into merchandise_collections (org_id, project_id, name, created_by) values (${ORG}, ${projectId}::uuid, 'Prompt 5 merch', ${userId}::uuid) returning id`);
    const product = await one(sql`insert into merchandise_products (org_id, collection_id, product_type, name, pack_size, created_by) values (${ORG}, ${collection}::uuid, 'tshirt', 'Tee', 1, ${userId}::uuid) returning id`);
    ids.design = await one(sql`insert into merchandise_designs (org_id, product_id, name, created_by) values (${ORG}, ${product}::uuid, 'Launch', ${userId}::uuid) returning id`);
    ids.house = await one(sql`insert into production_houses (org_id, name, created_by) values (${ORG}, ${`House ${cid()}`}, ${userId}) returning id`);
    ids.talent = await one(sql`insert into talent_profiles (org_id, name, role, created_by) values (${ORG}, 'Ira Sen', 'surface_design', ${userId}) returning id`);
    const vendor = await one(sql`insert into vendors (org_id, name, created_by) values (${ORG}, ${`Workshop ${cid()}`}, ${userId}) returning id`);
    ids.item = await one(sql`insert into library_items (org_id, library, vendor_id, title, created_by) values (${ORG}, 'vendor_work', ${vendor}, 'Angrakha', ${userId}) returning id`);
    const sha = Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
    ids.file = await one(sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'document', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'application/pdf', 'bill.pdf', ${userId}) returning id`);
    ids.brief = await one(sql`insert into image_briefs (org_id, client_id, created_by) values (${ORG}, ${cid()}, ${userId}) returning id`);
    ids.transcript = await one(sql`insert into transcripts (org_id, client_id, title, created_by) values (${ORG}, ${cid()}, 'Fitting talk', ${userId}) returning id`);
  });

  let marker = 0;
  const base: Record<string, () => Record<string, unknown>> = {
    paper_bills: () => ({ client_id: cid(), kind: 'purchase' }),
    bank_statements: () => ({ client_id: cid(), bank: 'Harbour Bank' }),
    merch_design_production: () => ({ client_id: cid(), design_id: ids.design }),
    house_profiles: () => ({ client_id: cid(), house_id: ids.house }),
    talent_documents: () => ({ client_id: cid(), talent_id: ids.talent, file_id: ids.file }),
    talent_notes: () => ({ client_id: cid(), talent_id: ids.talent, body: 'Prefers morning fittings.' }),
    talent_charges: () => ({ client_id: cid(), talent_id: ids.talent, service: 'Draping' }),
    shop_saves: () => ({ client_id: cid(), user_id: userId, item_id: ids.item }),
    shop_cart_items: () => ({ client_id: cid(), user_id: userId, item_id: ids.item, quantity: 1 }),
    image_briefs: () => ({ client_id: cid() }),
    image_brief_markers: () => ({ client_id: cid(), brief_id: ids.brief, n: (marker += 1), x: 10, y: 20 }),
    transcript_videos: () => ({ client_id: cid(), title: 'Talk', video_url: 'https://video.example/talk' }),
    transcripts: () => ({ client_id: cid(), title: 'Talk' }),
    transcript_lines: () => ({ client_id: cid(), transcript_id: ids.transcript, text: 'Pin the hem first.' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['paper_bills_client_id_usable', 'paper_bills', { client_id: ' ' }],
    ['paper_bills_position_non_negative', 'paper_bills', { position: -1 }],
    ['paper_bills_kind_valid', 'paper_bills', { kind: 'nope' }],
    ['paper_bills_party_usable', 'paper_bills', { party: ' ' }],
    ['paper_bills_reference_usable', 'paper_bills', { reference: ' ' }],
    ['paper_bills_amount_minor_non_negative', 'paper_bills', { amount_minor: -1 }],
    ['paper_bills_currency_shape', 'paper_bills', { currency: 'inr' }],
    ['paper_bills_category_valid', 'paper_bills', { category: 'nope' }],
    ['paper_bills_pay_mode_valid', 'paper_bills', { pay_mode: 'nope' }],
    ['paper_bills_paid_by_usable', 'paper_bills', { paid_by: ' ' }],
    ['paper_bills_note_usable', 'paper_bills', { note: ' ' }],
    ['paper_bills_scene_key_is_derived', 'paper_bills', { scene_key: 'P:Bad!' }],
    ['paper_bills_file_name_usable', 'paper_bills', { file_name: ' ' }],
    ['bank_statements_client_id_usable', 'bank_statements', { client_id: ' ' }],
    ['bank_statements_position_non_negative', 'bank_statements', { position: -1 }],
    ['bank_statements_bank_usable', 'bank_statements', { bank: ' ' }],
    ['bank_statements_last4_shape', 'bank_statements', { last4: '12345' }],
    ['bank_statements_file_name_usable', 'bank_statements', { file_name: ' ' }],
    ['bank_statements_ordered', 'bank_statements', { from_on: '2026-02-01', to_on: '2026-01-01' }],
    ['merch_design_production_client_id_usable', 'merch_design_production', { client_id: ' ' }],
    ['merch_design_production_position_non_negative', 'merch_design_production', { position: -1 }],
    ['merch_design_production_print_type_usable', 'merch_design_production', { print_type: ' ' }],
    ['merch_design_production_scene_key_is_derived', 'merch_design_production', { scene_key: 'P:Bad!' }],
    ['merch_design_production_sizes_object', 'merch_design_production', { sizes: J([]) }],
    ['merch_design_production_unit_cost_minor_non_negative', 'merch_design_production', { unit_cost_minor: -1 }],
    ['merch_design_production_currency_shape', 'merch_design_production', { currency: 'inr' }],
    ['merch_design_production_lead_time_text_usable', 'merch_design_production', { lead_time_text: ' ' }],
    ['merch_design_production_notes_usable', 'merch_design_production', { notes: ' ' }],
    ['house_profiles_client_id_usable', 'house_profiles', { client_id: ' ' }],
    ['house_profiles_position_non_negative', 'house_profiles', { position: -1 }],
    ['house_profiles_about_usable', 'house_profiles', { about: ' ' }],
    ['house_profiles_contact_name_usable', 'house_profiles', { contact_name: ' ' }],
    ['house_profiles_contact_role_usable', 'house_profiles', { contact_role: ' ' }],
    ['house_profiles_email_shape', 'house_profiles', { email: 'nobody' }],
    ['house_profiles_phone_usable', 'house_profiles', { phone: ' ' }],
    ['house_profiles_website_shape', 'house_profiles', { website: 'http://house.example' }],
    ['house_profiles_formats_bounded', 'house_profiles', { formats: Array.from({ length: 31 }, (_, i) => `f${i}`) }],
    ['talent_documents_client_id_usable', 'talent_documents', { client_id: ' ' }],
    ['talent_documents_position_non_negative', 'talent_documents', { position: -1 }],
    ['talent_documents_file_name_usable', 'talent_documents', { file_name: ' ' }],
    ['talent_notes_client_id_usable', 'talent_notes', { client_id: ' ' }],
    ['talent_notes_position_non_negative', 'talent_notes', { position: -1 }],
    ['talent_notes_body_usable', 'talent_notes', { body: ' ' }],
    ['talent_charges_client_id_usable', 'talent_charges', { client_id: ' ' }],
    ['talent_charges_position_non_negative', 'talent_charges', { position: -1 }],
    ['talent_charges_service_usable', 'talent_charges', { service: ' ' }],
    ['talent_charges_unit_usable', 'talent_charges', { unit: ' ' }],
    ['talent_charges_charge_text_usable', 'talent_charges', { charge_text: ' ' }],
    ['shop_saves_client_id_usable', 'shop_saves', { client_id: ' ' }],
    ['shop_saves_position_non_negative', 'shop_saves', { position: -1 }],
    ['shop_cart_items_client_id_usable', 'shop_cart_items', { client_id: ' ' }],
    ['shop_cart_items_position_non_negative', 'shop_cart_items', { position: -1 }],
    ['shop_cart_items_quantity_positive', 'shop_cart_items', { quantity: 0 }],
    ['image_briefs_client_id_usable', 'image_briefs', { client_id: ' ' }],
    ['image_briefs_position_non_negative', 'image_briefs', { position: -1 }],
    ['image_briefs_reference_name_usable', 'image_briefs', { reference_name: ' ' }],
    ['image_briefs_prompt_usable', 'image_briefs', { prompt: ' ' }],
    ['image_briefs_size_valid', 'image_briefs', { size: 'nope' }],
    ['image_briefs_highest_marker_non_negative', 'image_briefs', { highest_marker: -1 }],
    ['image_brief_markers_client_id_usable', 'image_brief_markers', { client_id: ' ' }],
    ['image_brief_markers_position_non_negative', 'image_brief_markers', { position: -1 }],
    ['image_brief_markers_n_positive', 'image_brief_markers', { n: 0 }],
    ['image_brief_markers_x_range', 'image_brief_markers', { x: 101 }],
    ['image_brief_markers_y_range', 'image_brief_markers', { y: 101 }],
    ['image_brief_markers_note_usable', 'image_brief_markers', { note: ' ' }],
    ['transcript_videos_client_id_usable', 'transcript_videos', { client_id: ' ' }],
    ['transcript_videos_position_non_negative', 'transcript_videos', { position: -1 }],
    ['transcript_videos_title_usable', 'transcript_videos', { title: ' ' }],
    ['transcript_videos_video_url_shape', 'transcript_videos', { video_url: 'ftp://x.example/v' }],
    ['transcript_videos_one_source', 'transcript_videos', { video_url: null, file_id: null }],
    ['transcripts_client_id_usable', 'transcripts', { client_id: ' ' }],
    ['transcripts_position_non_negative', 'transcripts', { position: -1 }],
    ['transcripts_title_usable', 'transcripts', { title: ' ' }],
    ['transcripts_folder_usable', 'transcripts', { folder: ' ' }],
    ['transcripts_transcribed_by_shape', 'transcripts', { transcribed_by: 'a robot' }],
    ['transcript_lines_client_id_usable', 'transcript_lines', { client_id: ' ' }],
    ['transcript_lines_position_non_negative', 'transcript_lines', { position: -1 }],
    ['transcript_lines_at_text_shape', 'transcript_lines', { at_text: '99' }],
    ['transcript_lines_text_usable', 'transcript_lines', { text: ' ' }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) await expect(insert(table, make())()).resolves.toBeDefined();
  });

  it('a transcript outlives its video: removing the video empties the reference, it does not take the transcript', async () => {
    const video = await one(sql`insert into transcript_videos (org_id, client_id, title, video_url, created_by) values (${ORG}, ${cid()}, 'To go', 'https://video.example/x', ${userId}) returning id`);
    const t = await one(sql`insert into transcripts (org_id, client_id, video_id, title, created_by) values (${ORG}, ${cid()}, ${video}::uuid, 'Kept', ${userId}) returning id`);
    await sql`delete from transcript_videos where id = ${video}::uuid`;
    const [row] = await sql<{ video_id: string | null }[]>`select video_id from transcripts where id = ${t}::uuid`;
    expect(row).toEqual({ video_id: null });
  });
});

describe('accounts (0123): every CHECK refuses its bad row, by name', () => {
  const hex = (c: string) => c.repeat(64);
  let n = 0;
  const next = () => (n += 1);
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  let person = '';
  beforeAll(async () => {
    const [u] = await sql<{ id: string }[]>`insert into users (email) values (${`acct-${Date.now()}@accounts.test`}) returning id`;
    person = u?.id ?? '';
  });
  const later = () => new Date(Date.now() + 86_400_000);
  const base: Record<string, () => Record<string, unknown>> = {
    user_credentials: () => ({ user_id: person, password_hash: '$argon2id$v=19$m=19456,t=2,p=1$x$y' }),
    sessions: () => ({ user_id: person, org_id: ORG, secret_hash: hex(String(next() % 10)), expires_at: later() }),
    email_tokens: () => ({ user_id: person, kind: 'verify', token_hash: `${hex('a').slice(0, 56)}${String(next()).padStart(8, '0')}`, expires_at: later() }),
    user_profile_answers: () => ({ user_id: person, persona: 'designer', question_key: `q${next()}`, answer: J('Studio Nila') }),
    invitations: () => ({ org_id: ORG, project_id: projectId, email: 'cast@accounts.test', persona: 'cast', project_role: 'crew', token_hash: `${hex('b').slice(0, 56)}${String(next()).padStart(8, '0')}`, invited_by: userId, expires_at: later() }),
    project_members: () => ({ org_id: ORG, project_id: projectId, user_id: person, role: 'crew' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['user_credentials_password_hash_argon2id', 'user_credentials', { password_hash: '$2b$10$bcrypt' }],
    ['sessions_expiry_after_start', 'sessions', { expires_at: new Date(Date.now() - 1000) }],
    ['sessions_secret_hash_shape', 'sessions', { secret_hash: 'plain-secret' }],
    ['sessions_user_agent_bounded', 'sessions', { user_agent: 'x'.repeat(301) }],
    ['email_tokens_kind_valid', 'email_tokens', { kind: 'login' }],
    ['email_tokens_token_hash_shape', 'email_tokens', { token_hash: 'the-token-itself' }],
    ['email_tokens_expiry_after_start', 'email_tokens', { expires_at: new Date(Date.now() - 1000) }],
    ['user_profile_answers_persona_valid', 'user_profile_answers', { persona: 'agent' }],
    ['user_profile_answers_question_key_shape', 'user_profile_answers', { question_key: 'drop table' }],
    ['user_profile_answers_answer_shape', 'user_profile_answers', { answer: J({ nested: true }) }],
    ['invitations_email_shape', 'invitations', { email: 'nobody' }],
    ['invitations_persona_valid', 'invitations', { persona: 'agent' }],
    ['invitations_project_role_valid', 'invitations', { project_role: 'mascot' }],
    ['invitations_cast_has_character', 'invitations', { project_role: 'cast' }],
    ['invitations_token_hash_shape', 'invitations', { token_hash: 'the-token-itself' }],
    ['invitations_expiry_after_start', 'invitations', { expires_at: new Date(Date.now() - 1000) }],
    ['invitations_accepted_whole', 'invitations', { accepted_at: new Date() }],
    ['project_members_role_valid', 'project_members', { role: 'mascot' }],
    ['project_members_cast_has_character', 'project_members', { role: 'cast' }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) await expect(insert(table, make())()).resolves.toBeDefined();
  });

  it('a persona is one of the eight roles, and a membership may now be a guest', async () => {
    await expectCheckViolation('users_persona_valid', () => sql`insert into users (email, persona) values (${`p-${next()}@accounts.test`}, 'agent')`);
    await expectCheckViolation('memberships_role_valid', () => sql`insert into memberships (org_id, user_id, role) values (${ORG}, ${person}, 'superuser')`);
    await expect(sql`insert into memberships (org_id, user_id, role) values (${ORG}, ${person}, 'guest')`).resolves.toBeDefined();
  });
});

describe('messaging (0124): every CHECK refuses its bad row, by name', () => {
  const ids = { group: '', message: '', talent: '' };
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, ...row };
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  beforeAll(async () => {
    ids.group = await one(sql`insert into discussion_groups (org_id, project_id, name, created_by) values (${ORG}, ${projectId}, 'Costume team', ${userId}) returning id`);
    ids.message = await one(sql`insert into discussion_messages (org_id, group_id, author_id, body) values (${ORG}, ${ids.group}, ${userId}, 'First look') returning id`);
    ids.talent = await one(sql`insert into talent_profiles (org_id, name, role, created_by) values (${ORG}, 'Wren Hollis', 'surface_design', ${userId}) returning id`);
  });
  const base: Record<string, () => Record<string, unknown>> = {
    discussion_groups: () => ({ project_id: projectId, name: 'Directors', created_by: userId }),
    discussion_members: () => ({ group_id: ids.group, email: `m${Math.random().toString(36).slice(2)}@room.test`, display_name: 'Ravi Kale', created_by: userId }),
    discussion_messages: () => ({ group_id: ids.group, author_id: userId, body: 'Collar fixed' }),
    discussion_decisions: () => ({ message_id: ids.message, state: 'approved', by_user: userId }),
    discussion_comments: () => ({ message_id: ids.message, by_user: userId, body: 'Looks right' }),
    notifications: () => ({ user_id: userId, kind: 'discussion', title: 'A new message' }),
    notification_prefs: () => ({ user_id: userId, kind: `k${Math.random().toString(36).slice(2, 8).replace(/[0-9]/g, 'x')}`, email: true }),
    talent_messages: () => ({ talent_id: ids.talent, author_id: userId, body: 'Swatches by Friday?' }),
    call_requests: () => ({ user_id: userId, topic: 'Support', on_date: '2026-12-01', at_time: '11:30', minutes: 30, time_zone: 'Asia/Kolkata', name: 'Ira Sen', email: 'ira@care.test' }),
    care_messages: () => ({ user_id: userId, subject: 'Help', body: 'The print looks off.' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['discussion_groups_client_id_usable', 'discussion_groups', { client_id: ' ' }],
    ['discussion_groups_name_usable', 'discussion_groups', { name: ' ' }],
    ['discussion_groups_kind_valid', 'discussion_groups', { kind: 'nope' }],
    ['discussion_members_reachable', 'discussion_members', { user_id: null, email: null }],
    ['discussion_members_email_shape', 'discussion_members', { email: 'nobody' }],
    ['discussion_members_display_name_usable', 'discussion_members', { display_name: ' ' }],
    ['discussion_members_kind_valid', 'discussion_members', { kind: 'nope' }],
    ['discussion_messages_client_id_usable', 'discussion_messages', { client_id: ' ' }],
    ['discussion_messages_body_usable', 'discussion_messages', { body: ' ' }],
    ['discussion_messages_has_content', 'discussion_messages', { body: null, file_id: null }],
    ['discussion_decisions_state_valid', 'discussion_decisions', { state: 'maybe' }],
    ['discussion_comments_body_usable', 'discussion_comments', { body: ' ' }],
    ['notifications_kind_shape', 'notifications', { kind: 'Bad Kind' }],
    ['notifications_title_usable', 'notifications', { title: ' ' }],
    ['notifications_body_usable', 'notifications', { body: '' }],
    ['notifications_link_in_app', 'notifications', { link: 'https://elsewhere.example/x' }],
    ['notification_prefs_kind_shape', 'notification_prefs', { kind: 'Bad Kind' }],
    ['talent_messages_client_id_usable', 'talent_messages', { client_id: ' ' }],
    ['talent_messages_body_usable', 'talent_messages', { body: ' ' }],
    ['call_requests_topic_valid', 'call_requests', { topic: 'Gossip' }],
    ['call_requests_at_time_shape', 'call_requests', { at_time: '25:00' }],
    ['call_requests_minutes_valid', 'call_requests', { minutes: 20 }],
    ['call_requests_time_zone_usable', 'call_requests', { time_zone: ' ' }],
    ['call_requests_name_usable', 'call_requests', { name: ' ' }],
    ['call_requests_email_shape', 'call_requests', { email: 'nobody' }],
    ['call_requests_page_usable', 'call_requests', { page: ' ' }],
    ['care_messages_subject_usable', 'care_messages', { subject: ' ' }],
    ['care_messages_body_usable', 'care_messages', { body: ' ' }],
    ['care_messages_contact_usable', 'care_messages', { contact: ' ' }],
    ['care_messages_page_usable', 'care_messages', { page: '' }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) await expect(insert(table, make())()).resolves.toBeDefined();
  });

  it('a decision is never edited or removed, but goes with its message', async () => {
    const m = await one(sql`insert into discussion_messages (org_id, group_id, author_id, body) values (${ORG}, ${ids.group}, ${userId}, 'Second look') returning id`);
    const d = await one(sql`insert into discussion_decisions (org_id, message_id, state, by_user) values (${ORG}, ${m}, 'approved', ${userId}) returning id`);
    await expectCheckViolation('discussion_decisions_append_only', () => sql`update discussion_decisions set state = 'rejected' where id = ${d}::uuid`);
    await expectCheckViolation('discussion_decisions_append_only', () => sql`delete from discussion_decisions where id = ${d}::uuid`);
    await sql`delete from discussion_messages where id = ${m}::uuid`;
    expect((await sql`select id from discussion_decisions where id = ${d}::uuid`).length).toBe(0);
  });

  it('0140: a group may be any of the design\'s five types, and 0124\'s older kinds still hold', async () => {
    for (const kind of ['scene', 'department', 'cast', 'costume', 'custom', 'director', 'producer', 'tailors']) {
      await expect(insert('discussion_groups', { ...base['discussion_groups']?.(), kind })()).resolves.toBeDefined();
    }
    await expectCheckViolation('discussion_groups_kind_valid', insert('discussion_groups', { ...base['discussion_groups']?.(), kind: 'Department' }));
  });

  it('0140: what a person has read is kept once per group, and goes with the group', async () => {
    const g = await one(sql`insert into discussion_groups (org_id, project_id, name, created_by) values (${ORG}, ${projectId}, 'Fittings', ${userId}) returning id`);
    await sql`insert into discussion_reads (org_id, group_id, user_id, read_at) values (${ORG}, ${g}, ${userId}, now())`;
    let caught: { code?: string; constraint_name?: string } | undefined;
    try {
      await sql`insert into discussion_reads (org_id, group_id, user_id, read_at) values (${ORG}, ${g}, ${userId}, now())`;
    } catch (error) {
      caught = error as { code?: string; constraint_name?: string };
    }
    expect(caught?.code, 'a second read row for one person in one group was ACCEPTED').toBe('23505');
    expect(caught?.constraint_name).toBe('discussion_reads_once');
    await sql`delete from discussion_groups where id = ${g}::uuid`;
    expect((await sql`select id from discussion_reads where group_id = ${g}::uuid`).length).toBe(0);
  });
});

describe('the People pages (0177): every CHECK refuses its bad row, by name', () => {
  const OTHER = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c7c7';
  const ids = { group: '', query: '', post: '', lead: '' };
  const insert = (table: string, row: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(row as Record<string, string>)}`;
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  const fresh = (): string => globalThis.crypto.randomUUID();
  beforeAll(async () => {
    await sql`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Other People Studio') on conflict do nothing`;
    ids.group = await one(sql`insert into discussion_groups (org_id, project_id, name, created_by) values (${ORG}, ${projectId}, 'Studio huddle', ${userId}) returning id`);
    ids.query = await one(sql`insert into discussion_queries (org_id, group_id, title, created_by) values (${ORG}, ${ids.group}, 'Where is the steamer?', ${userId}) returning id`);
    ids.post = await one(sql`insert into forum_posts (country, poster_org_id, author_user_id, author_name, title) values ('IN', ${ORG}, ${userId}, 'Vesna', 'Zari in small lots') returning id`);
    ids.lead = await one(sql`insert into leads (org_id, title, category, created_by) values (${ORG}, 'Dressers for a shoot', 'Other', ${userId}) returning id`);
  });
  const base: Record<string, () => Record<string, unknown>> = {
    discussion_groups: () => ({ org_id: ORG, project_id: projectId, name: 'Fittings', created_by: userId }),
    discussion_messages: () => ({ org_id: ORG, group_id: ids.group, author_id: userId, body: 'Fittings at eleven' }),
    discussion_queries: () => ({ org_id: ORG, group_id: ids.group, title: 'Who has the cuff notes?', created_by: userId }),
    discussion_query_replies: () => ({ org_id: ORG, query_id: ids.query, body: 'On the rail', by_user: userId }),
    forum_posts: () => ({ country: 'IN', poster_org_id: ORG, author_user_id: userId, author_name: 'Vesna', title: 'A topic' }),
    forum_replies: () => ({ post_id: ids.post, poster_org_id: OTHER, author_user_id: userId, author_name: 'Vesna', body: 'Following' }),
    leads: () => ({ org_id: ORG, title: 'A requirement', category: 'Other', created_by: userId }),
    public_leads: () => ({ poster_org_id: ORG, poster_name: 'Studio', title: 'A requirement', category: 'Other', status: 'open' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['discussion_groups_description_usable', 'discussion_groups', { description: ' ' }],
    ['discussion_messages_moodboard_named', 'discussion_messages', { moodboard_id: fresh() }],
    ['discussion_messages_moodboard_title_usable', 'discussion_messages', { moodboard_title: ' ' }],
    ['discussion_messages_has_content', 'discussion_messages', { body: null }],
    ['discussion_queries_title_usable', 'discussion_queries', { title: ' ' }],
    ['discussion_queries_body_usable', 'discussion_queries', { body: '' }],
    ['discussion_queries_state_valid', 'discussion_queries', { state: 'closed' }],
    ['discussion_queries_answered_dated', 'discussion_queries', { state: 'answered' }],
    ['discussion_queries_moodboard_named', 'discussion_queries', { moodboard_id: fresh() }],
    ['discussion_queries_moodboard_title_usable', 'discussion_queries', { moodboard_title: ' ' }],
    ['discussion_query_replies_body_usable', 'discussion_query_replies', { body: ' ' }],
    ['forum_posts_country_valid', 'forum_posts', { country: 'XX' }],
    ['forum_posts_author_name_usable', 'forum_posts', { author_name: ' ' }],
    ['forum_posts_author_role_usable', 'forum_posts', { author_role: ' ' }],
    ['forum_posts_title_usable', 'forum_posts', { title: ' ' }],
    ['forum_posts_body_usable', 'forum_posts', { body: '' }],
    ['forum_replies_author_name_usable', 'forum_replies', { author_name: ' ' }],
    ['forum_replies_body_usable', 'forum_replies', { body: ' ' }],
    ['leads_role_valid', 'leads', { role: 'Juggler' }],
    ['leads_engagement_valid', 'leads', { engagement: 'Per hour' }],
    ['leads_crew_range', 'leads', { crew: 0 }],
    ['leads_duration_usable', 'leads', { duration_text: ' ' }],
    ['leads_start_usable', 'leads', { start_text: '' }],
    ['leads_skills_bounded', 'leads', { skills: Array.from({ length: 13 }, (_, i) => `s${i}`) }],
    ['leads_whatsapp_shape', 'leads', { whatsapp: '98765 43210' }],
    ['public_leads_role_valid', 'public_leads', { role: 'Juggler' }],
    ['public_leads_engagement_valid', 'public_leads', { engagement: 'Per hour' }],
    ['public_leads_crew_range', 'public_leads', { crew: 501 }],
    ['public_leads_duration_usable', 'public_leads', { duration_text: ' ' }],
    ['public_leads_start_usable', 'public_leads', { start_text: ' ' }],
    ['public_leads_skills_bounded', 'public_leads', { skills: Array.from({ length: 13 }, (_, i) => `s${i}`) }],
    ['public_leads_whatsapp_shape', 'public_leads', { whatsapp: '+0123456789' }],
    ['public_leads_poster_kind_valid', 'public_leads', { poster_kind: 'Circus' }],
    ['public_leads_pictures_bounded', 'public_leads', { picture_keys: ['a', 'b', 'c'] }],
  ];

  /** A public copy needs a lead of its own: one copy per lead. */
  const withLead = async (table: string, row: Record<string, unknown>): Promise<Record<string, unknown>> => (table === 'public_leads'
    ? { ...row, lead_id: await one(sql`insert into leads (org_id, title, category, created_by) values (${ORG}, 'Fresh', 'Other', ${userId}) returning id`) }
    : row);

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, await withLead(table, { ...make(), ...over })));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) await expect(insert(table, await withLead(table, make()))()).resolves.toBeDefined();
  });

  it('a NULL decides nothing it should not: each nullable column is accepted empty, and a whole row is accepted', async () => {
    // Every new column is nullable or defaulted, so a lead and a message written before 0177 still stand.
    await expect(insert('leads', { ...base['leads']?.(), role: null, engagement: null, crew: null, duration_text: null, start_text: null, whatsapp: null })()).resolves.toBeDefined();
    await expect(insert('leads', { ...base['leads']?.(), role: 'Dresser', engagement: 'Per day', crew: 6, duration_text: '3 days', start_text: 'Next week',
      skills: ['Fast changes'], whatsapp: '+919876543210' })()).resolves.toBeDefined();
    await expect(insert('leads', { ...base['leads']?.(), whatsapp: '00919876543210' })()).resolves.toBeDefined();
    await expect(insert('discussion_messages', { ...base['discussion_messages']?.(), body: null, moodboard_title: 'Haveli at dusk' })()).resolves.toBeDefined();
  });

  it('a query is answered exactly when it says when', async () => {
    await expect(insert('discussion_queries', { ...base['discussion_queries']?.(), state: 'answered', answered_at: new Date() })()).resolves.toBeDefined();
    await expectCheckViolation('discussion_queries_answered_dated', insert('discussion_queries', { ...base['discussion_queries']?.(), state: 'open', answered_at: new Date() }));
  });

  it('a like, a mute and a saved requirement are each kept once per person', async () => {
    const pub = await one(sql`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status)
      values (${ids.lead}::uuid, ${ORG}, 'Studio', 'Dressers', 'Other', 'open') returning id`);
    for (const [table, row, unique] of [
      ['discussion_query_likes', { org_id: ORG, query_id: ids.query, user_id: userId }, 'discussion_query_likes_once'],
      ['discussion_mutes', { org_id: ORG, group_id: ids.group, user_id: userId }, 'discussion_mutes_once'],
      ['forum_likes', { org_id: ORG, post_id: ids.post, user_id: userId }, 'forum_likes_once'],
      ['gig_saves', { org_id: ORG, user_id: userId, public_lead_id: pub }, 'gig_saves_once'],
    ] as const) {
      await insert(table, row)();
      let caught: { code?: string; constraint_name?: string } | undefined;
      try {
        await insert(table, row)();
      } catch (error) {
        caught = error as { code?: string; constraint_name?: string };
      }
      expect(caught?.code, `a second ${table} row for one person was ACCEPTED`).toBe('23505');
      expect(caught?.constraint_name).toBe(unique);
    }
  });
});

describe('portals (0125): every CHECK refuses its bad row, by name', () => {
  const ids = { costume: '', review: '', round: '', file: '', board: '' };
  let n = 0;
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  beforeAll(async () => {
    ids.costume = await one(sql`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${projectId}, ${characterId}, 'Ball gown') returning id`);
    ids.review = await one(sql`insert into look_reviews (org_id, costume_id, created_by) values (${ORG}, ${ids.costume}::uuid, ${userId}) returning id`);
    ids.round = await one(sql`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role) values (${ORG}, ${ids.review}::uuid, 'notes', ${userId}, 'designer') returning id`);
    const sha = 'f'.repeat(63) + '1';
    ids.file = await one(sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'p.png', ${userId}) returning id`);
    ids.board = await one(sql`insert into personal_boards (org_id, user_id, name) values (${ORG}, ${userId}, 'Mine') returning id`);
  });
  const base: Record<string, () => Record<string, unknown>> = {
    look_reviews: () => ({ costume_id: ids.costume, created_by: userId }),
    look_review_rounds: () => ({ review_id: ids.review, kind: 'notes', by_user: userId, as_role: 'director', to_roles: ['designer'] }),
    look_review_markers: () => ({ round_id: ids.round, review_id: ids.review, n: (n += 1), x: 10, y: 20, note: 'Collar' }),
    cast_measurement_sets: () => ({ user_id: userId, kind: 'custom', name: 'Heels', values: J({ chest: '36' }) }),
    cast_gallery_items: () => ({ user_id: userId, file_id: ids.file, kind: 'My role' }),
    personal_boards: () => ({ user_id: userId, name: 'Favourites' }),
    personal_board_images: () => ({ board_id: ids.board, file_id: ids.file, position_key: 'a0' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['look_reviews_highest_marker_non_negative', 'look_reviews', { highest_marker: -1 }],
    ['look_review_rounds_kind_valid', 'look_review_rounds', { kind: 'maybe' }],
    ['look_review_rounds_as_role_valid', 'look_review_rounds', { as_role: 'mascot' }],
    ['look_review_rounds_to_roles_known', 'look_review_rounds', { to_roles: ['designer', 'mascot'] }],
    ['look_review_rounds_note_usable', 'look_review_rounds', { note: ' ' }],
    ['look_review_rounds_approver', 'look_review_rounds', { kind: 'approved', as_role: 'cast' }],
    ['look_review_markers_n_positive', 'look_review_markers', { n: 0 }],
    ['look_review_markers_x_range', 'look_review_markers', { x: 101 }],
    ['look_review_markers_y_range', 'look_review_markers', { y: -1 }],
    ['look_review_markers_note_usable', 'look_review_markers', { note: ' ' }],
    ['cast_measurement_sets_kind_valid', 'cast_measurement_sets', { kind: 'nope' }],
    ['cast_measurement_sets_project_iff', 'cast_measurement_sets', { kind: 'project', project_id: null }],
    ['cast_measurement_sets_name_usable', 'cast_measurement_sets', { name: ' ' }],
    ['cast_measurement_sets_values_object', 'cast_measurement_sets', { values: J([]) }],
    ['cast_gallery_items_kind_valid', 'cast_gallery_items', { kind: 'Selfie' }],
    ['cast_gallery_items_movie_usable', 'cast_gallery_items', { movie: ' ' }],
    ['cast_gallery_items_scene_usable', 'cast_gallery_items', { scene: '' }],
    ['cast_gallery_items_role_usable', 'cast_gallery_items', { role: ' ' }],
    ['cast_gallery_items_tags_bounded', 'cast_gallery_items', { tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }],
    ['cast_gallery_items_note_usable', 'cast_gallery_items', { note: ' ' }],
    ['personal_boards_name_usable', 'personal_boards', { name: ' ' }],
    ['personal_board_images_caption_usable', 'personal_board_images', { caption: ' ' }],
    ['personal_board_images_position_key_shape', 'personal_board_images', { position_key: 'a b' }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    // One review per costume: a fresh costume for each look_reviews case.
    if (table === 'look_reviews') over = { costume_id: await one(sql`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${projectId}, ${characterId}, 'Fresh') returning id`), ...over };
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) {
      const row = table === 'look_reviews'
        ? { ...make(), costume_id: await one(sql`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${projectId}, ${characterId}, 'Base') returning id`) }
        : make();
      await expect(insert(table, row)()).resolves.toBeDefined();
    }
  });
});

describe('shared across studios (0126): every CHECK refuses its bad row, by name', () => {
  const OTHER = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
  const ids = { lead: '', publicLead: '', file: '' };
  const insert = (table: string, row: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(row as Record<string, string>)}`;
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  beforeAll(async () => {
    await sql`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Other Studio') on conflict do nothing`;
    ids.lead = await one(sql`insert into leads (org_id, title, category, created_by) values (${ORG}, 'Pattern maker for a period film', 'Pattern makers', ${userId}) returning id`);
    ids.publicLead = await one(sql`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status) values (${ids.lead}::uuid, ${ORG}, 'Studio', 'Pattern maker', 'Pattern makers', 'open') returning id`);
    const sha = 'e'.repeat(63) + '2';
    ids.file = await one(sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'p.png', ${userId}) returning id`);
  });
  const base: Record<string, () => Record<string, unknown>> = {
    leads: () => ({ org_id: ORG, title: 'A lead', category: 'Tailors', created_by: userId }),
    lead_pictures: () => ({ org_id: ORG, lead_id: ids.lead, file_id: ids.file }),
    public_leads: () => ({ lead_id: ids.lead, poster_org_id: ORG, poster_name: 'Studio', title: 'A lead', category: 'Tailors', status: 'open' }),
    lead_applications: () => ({ public_lead_id: ids.publicLead, poster_org_id: ORG, applicant_org_id: OTHER, applicant_user_id: userId, applicant_name: 'Asha', lead_title: 'A lead', message: 'I can do this' }),
    hire_requests: () => ({ poster_org_id: ORG, requester_org_id: OTHER, requester_user_id: userId, requester_name: 'Asha', profile_name: 'Rafiq', message: 'Are you free?' }),
    listing_enquiries: () => ({ poster_org_id: ORG, enquirer_org_id: OTHER, enquirer_user_id: userId, listing_title: 'Sherwani', kind: 'buy', message: 'Still for sale?', contact_name: 'Asha', contact_email: 'asha@studio.test' }),
    moderation_reports: () => ({ reporter_org_id: OTHER, reporter_user_id: userId, target_kind: 'lead', target_id: ids.publicLead, reason: 'spam' }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['leads_title_usable', 'leads', { title: ' ' }],
    ['leads_category_valid', 'leads', { category: 'Jugglers' }],
    ['leads_budget_usable', 'leads', { budget_text: ' ' }],
    ['leads_place_usable', 'leads', { place: '' }],
    ['leads_brief_usable', 'leads', { brief: ' ' }],
    ['leads_lists_bounded', 'leads', { needs: Array.from({ length: 31 }, (_, i) => `n${i}`) }],
    ['leads_contact_name_usable', 'leads', { contact_name: ' ' }],
    ['leads_contact_role_usable', 'leads', { contact_role: ' ' }],
    ['leads_contact_email_shape', 'leads', { contact_email: 'not-an-email' }],
    ['leads_contact_phone_usable', 'leads', { contact_phone: ' ' }],
    ['leads_status_valid', 'leads', { status: 'paused' }],
    ['lead_pictures_position_non_negative', 'lead_pictures', { position: -1 }],
    ['public_leads_status_valid', 'public_leads', { status: 'paused' }],
    ['lead_applications_message_usable', 'lead_applications', { message: ' ' }],
    ['lead_applications_portfolio_https', 'lead_applications', { portfolio_url: 'http://plain.example' }],
    ['lead_applications_status_valid', 'lead_applications', { status: 'maybe' }],
    ['lead_applications_not_own', 'lead_applications', { applicant_org_id: ORG }],
    ['hire_requests_message_usable', 'hire_requests', { message: ' ' }],
    ['hire_requests_status_valid', 'hire_requests', { status: 'maybe' }],
    ['hire_requests_not_own', 'hire_requests', { requester_org_id: ORG }],
    ['listing_enquiries_kind_valid', 'listing_enquiries', { kind: 'swap' }],
    ['listing_enquiries_message_usable', 'listing_enquiries', { message: ' ' }],
    ['listing_enquiries_contact_usable', 'listing_enquiries', { contact_name: ' ' }],
    ['listing_enquiries_email_shape', 'listing_enquiries', { contact_email: 'nope' }],
    ['listing_enquiries_status_valid', 'listing_enquiries', { status: 'lost' }],
    ['listing_enquiries_not_own', 'listing_enquiries', { enquirer_org_id: ORG }],
    ['moderation_reports_kind_valid', 'moderation_reports', { target_kind: 'scene' }],
    ['moderation_reports_reason_valid', 'moderation_reports', { reason: 'boring' }],
    ['moderation_reports_note_usable', 'moderation_reports', { note: ' ' }],
    ['moderation_reports_status_valid', 'moderation_reports', { status: 'pending', resolved_by: 'ACTOR', resolved_at: new Date() }],
    ['moderation_reports_resolved_iff', 'moderation_reports', { status: 'hidden' }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    // One public copy per lead and one application per person: a fresh lead where the base would collide.
    if (table === 'public_leads') over = { lead_id: await one(sql`insert into leads (org_id, title, category, created_by) values (${ORG}, 'Fresh', 'Tailors', ${userId}) returning id`), ...over };
    // A resolver named in the table is the seeded user, known only once beforeAll has run.
    if (over['resolved_by'] === 'ACTOR') over = { ...over, resolved_by: userId };
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) {
      const row = table === 'public_leads'
        ? { ...make(), lead_id: await one(sql`insert into leads (org_id, title, category, created_by) values (${ORG}, 'Base', 'Tailors', ${userId}) returning id`) }
        : make();
      await expect(insert(table, row)()).resolves.toBeDefined();
    }
  });
});

describe('the AI features (0127): every CHECK refuses its bad row, by name', () => {
  const ids = { file: '', brief: '', transcript: '' };
  const insert = (table: string, row: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(row as Record<string, string>)}`;
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  let n = 0;
  /** A fresh org_files row each time: a stock licence is one per file. */
  const file = async (): Promise<string> => {
    const sha = `${'a'.repeat(56)}${String((n += 1)).padStart(8, '0')}`;
    return one(sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'p.png', ${userId}) returning id`);
  };
  beforeAll(async () => {
    ids.file = await file();
    ids.brief = await one(sql`insert into image_briefs (org_id, client_id, created_by) values (${ORG}, 'ai-brief', ${userId}) returning id`);
    ids.transcript = await one(sql`insert into transcripts (org_id, client_id, title, created_by) values (${ORG}, 'ai-transcript', 'Fitting', ${userId}) returning id`);
  });
  const base: Record<string, () => Record<string, unknown>> = {
    image_generations: () => ({ org_id: ORG, brief_id: ids.brief, file_id: ids.file, model: 'gpt-image-2', size: '1024', prompt: 'An ivory coat', created_by: userId }),
    org_ai_budgets: () => ({ org_id: ORG, month: '2026-11-01', text_cap_usd: 10, created_by: userId }),
    stock_licences: () => ({ org_id: ORG, file_id: 'FILE', source: 'pexels', source_id: '123', page_url: 'https://www.pexels.com/photo/123/', licence_name: 'Pexels licence', created_by: userId }),
    transcription_jobs: () => ({ org_id: ORG, transcript_id: ids.transcript, provider: 'openai', model: 'whisper-1', status: 'failed', error: 'stopped', finished_at: new Date(), created_by: userId }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['image_generations_model_usable', 'image_generations', { model: ' ' }],
    ['image_generations_size_valid', 'image_generations', { size: '4096' }],
    ['image_generations_prompt_usable', 'image_generations', { prompt: ' ' }],
    ['image_generations_tokens_non_negative', 'image_generations', { output_tokens: -1 }],
    ['image_generations_cost_non_negative', 'image_generations', { cost_usd: -0.01 }],
    ['org_ai_budgets_month_first_day', 'org_ai_budgets', { month: '2026-11-02' }],
    ['org_ai_budgets_cap_range', 'org_ai_budgets', { text_cap_usd: -1 }],
    ['stock_licences_source_valid', 'stock_licences', { source: 'envato' }],
    ['stock_licences_source_id_usable', 'stock_licences', { source_id: ' ' }],
    ['stock_licences_page_url_https', 'stock_licences', { page_url: 'http://www.pexels.com/photo/123/' }],
    ['stock_licences_licence_name_usable', 'stock_licences', { licence_name: '' }],
    ['stock_licences_licence_url_https', 'stock_licences', { licence_url: 'ftp://licence.example' }],
    ['stock_licences_author_usable', 'stock_licences', { author: ' ' }],
    ['stock_licences_author_url_https', 'stock_licences', { author_url: 'not a link' }],
    ['transcription_jobs_provider_valid', 'transcription_jobs', { provider: 'youtube' }],
    ['transcription_jobs_model_usable', 'transcription_jobs', { model: ' ' }],
    ['transcription_jobs_status_valid', 'transcription_jobs', { status: 'paused', finished_at: null, error: null }],
    ['transcription_jobs_chunks_valid', 'transcription_jobs', { chunks_total: 2, chunks_done: 3 }],
    ['transcription_jobs_counts_non_negative', 'transcription_jobs', { audio_seconds: -1 }],
    ['transcription_jobs_cost_non_negative', 'transcription_jobs', { cost_usd: -0.5 }],
    ['transcription_jobs_error_usable', 'transcription_jobs', { error: ' ' }],
    // A running job that claims a finish time: the iff is FALSE, not UNKNOWN.
    ['transcription_jobs_finished_iff', 'transcription_jobs', { status: 'running', error: null }],
    ['transcription_jobs_failure_says_why', 'transcription_jobs', { error: null }],
    // Done with a chunk still outstanding.
    ['transcription_jobs_done_is_whole', 'transcription_jobs', { status: 'done', error: null, chunks_total: 3, chunks_done: 2, lines_written: 10, segments_skipped: 0 }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    const row = { ...make(), ...over };
    if (row['file_id'] === 'FILE') row['file_id'] = await file();
    await expectCheckViolation(name, insert(table, row));
  });

  it('done with NO chunk count is refused too — FALSE AND UNKNOWN is FALSE', async () => {
    await expectCheckViolation('transcription_jobs_done_is_whole', insert('transcription_jobs', {
      ...base['transcription_jobs']?.(), status: 'done', error: null, chunks_total: null, lines_written: 0, segments_skipped: 0,
    }));
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) {
      const row = make();
      if (row['file_id'] === 'FILE') row['file_id'] = await file();
      await expect(insert(table, row)()).resolves.toBeDefined();
    }
  });

  it('one job at a time per transcript: a second active job is refused by the partial unique index', async () => {
    const active = { org_id: ORG, transcript_id: ids.transcript, provider: 'fake', model: 'fake-transcriber', created_by: userId };
    await insert('transcription_jobs', { ...active, status: 'queued' })();
    let caught: unknown;
    try { await insert('transcription_jobs', { ...active, status: 'running' })(); } catch (error) { caught = error; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'a second active job was ACCEPTED').toBe('23505');
    expect(e?.constraint_name).toBe('transcription_jobs_one_active');
  });
});

describe('plans, payments and limits (0128): every CHECK refuses its bad row, by name', () => {
  const insert = (table: string, row: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(row as Record<string, string>)}`;
  const setting = (key: string, value: unknown) => () => sql`update platform_settings set value = ${sql.json(value as string)} where key = ${key}`;
  const subscription = (over: Record<string, unknown>) => () => sql`update subscriptions set ${sql(over as Record<string, string>)} where org_id = ${ORG}`;
  const GSTIN = '27AAACC1234F1Z5';
  const base: Record<string, () => Record<string, unknown>> = {
    billing_profiles: () => ({ org_id: ORG, legal_name: 'Paying Co LLP', address_line1: '7 Linking Road', city: 'Mumbai', state: '27', pin: '400050', updated_by: userId }),
    invoice_sequences: () => ({ financial_year: '2031-32', last_number: 1 }),
    invoices: () => ({
      org_id: ORG, number: 'CAI/2026-27/0001', plan: 'plus', period_start: new Date('2026-11-01T00:00:00Z'), period_end: new Date('2026-12-01T00:00:00Z'),
      subtotal_minor: 99900, cgst_minor: 8991, sgst_minor: 8991, igst_minor: 0, total_minor: 117882,
      bill_to_name: 'Paying Co LLP', place_of_supply: '27', supplier_name: 'Costume AI Studio Pvt Ltd', supplier_gstin: GSTIN, supplier_state: '27',
    }),
    billing_events: () => ({ event_id: 'evt_constraints', event: 'subscription.charged', matched_org_id: ORG, outcome: 'applied' }),
  };
  const ROWS: [string, string, Record<string, unknown>][] = [
    ['billing_profiles_legal_name_usable', 'billing_profiles', { legal_name: ' ' }],
    ['billing_profiles_gstin_shape', 'billing_profiles', { gstin: '27-not-a-gstin' }],
    // A real-shaped GSTIN from Karnataka (29) on a Maharashtra (27) address.
    ['billing_profiles_gstin_in_state', 'billing_profiles', { gstin: '29AAACC1234F1Z5' }],
    ['billing_profiles_address_usable', 'billing_profiles', { address_line2: ' ' }],
    ['billing_profiles_city_usable', 'billing_profiles', { city: '' }],
    ['billing_profiles_state_valid', 'billing_profiles', { state: '25' }],
    ['billing_profiles_pin_shape', 'billing_profiles', { pin: '040005' }],
    ['invoice_sequences_year_shape', 'invoice_sequences', { financial_year: '2026-2027' }],
    ['invoice_sequences_number_range', 'invoice_sequences', { last_number: 10000 }],
    // 17 characters: GST allows 16.
    ['invoices_number_shape', 'invoices', { number: 'CAI/2026-27/10000' }],
    ['invoices_plan_valid', 'invoices', { plan: 'student' }],
    ['invoices_period_ordered', 'invoices', { period_end: new Date('2026-11-01T00:00:00Z') }],
    ['invoices_amounts_non_negative', 'invoices', { subtotal_minor: -1, total_minor: 17981 }],
    ['invoices_total_adds_up', 'invoices', { total_minor: 117881 }],
    // Both kinds of GST on one invoice: CGST + SGST and IGST.
    ['invoices_one_kind_of_gst', 'invoices', { igst_minor: 17982, total_minor: 135864 }],
    // Outside the company's state: IGST, never CGST + SGST.
    ['invoices_gst_follows_place', 'invoices', { place_of_supply: '29' }],
    ['invoices_currency_inr', 'invoices', { currency: 'USD' }],
    ['invoices_parties_usable', 'invoices', { bill_to_name: ' ' }],
    ['invoices_gstins_shape', 'invoices', { bill_to_gstin: 'not-a-gstin' }],
    ['invoices_states_shape', 'invoices', { place_of_supply: 'MH', supplier_state: 'MH' }],
    ['invoices_payment_shape', 'invoices', { razorpay_payment_id: 'payment-1' }],
    ['billing_events_event_id_usable', 'billing_events', { event_id: ' ' }],
    ['billing_events_event_usable', 'billing_events', { event: 'charged' }],
    ['billing_events_outcome_valid', 'billing_events', { outcome: 'done' }],
    // A delivery for an organisation is never "unmatched".
    ['billing_events_unmatched_iff_no_org', 'billing_events', { outcome: 'unmatched' }],
  ];

  it.each(ROWS)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, { ...make(), ...over }));
  });

  // Lazy: `sql` exists only once beforeAll has run, and a JSON value needs it.
  const SUBSCRIPTION: [string, () => Record<string, unknown>][] = [
    ['subscriptions_plan_valid', () => ({ plan: 'free' })],
    ['subscriptions_status_valid', () => ({ status: 'paused' })],
    ['subscriptions_trial_has_end', () => ({ status: 'trialing', trial_ends_at: null })],
    ['subscriptions_period_whole', () => ({ current_period_start: new Date('2026-11-01T00:00:00Z'), current_period_end: null })],
    ['subscriptions_enterprise_iff_limits', () => ({ plan: 'enterprise', custom_limits: null })],
    ['subscriptions_custom_limits_valid', () => ({ plan: 'enterprise', status: 'active', custom_limits: sql.json({ storageGb: 'lots', generations: 1, scripts: 1, productions: 1 } as never) })],
    ['subscriptions_scheduled_plan_valid', () => ({ scheduled_plan: 'plus' })],
    ['subscriptions_razorpay_ids_shape', () => ({ razorpay_subscription_id: 'subscription-1' })],
    ['subscriptions_student_free', () => ({ plan: 'student', status: 'trialing' })],
  ];

  it.each(SUBSCRIPTION)('%s refuses its bad row', async (name, over) => {
    await expectCheckViolation(name, subscription(over()));
  });

  it('a period with an end before its start is refused too — the second arm, not only the pairing', async () => {
    await expectCheckViolation('subscriptions_period_whole', subscription({
      current_period_start: new Date('2026-12-01T00:00:00Z'), current_period_end: new Date('2026-11-01T00:00:00Z'),
    }));
  });

  it('Enterprise limits with a key missing, or a fifth key, are refused — the function decides, never NULL', async () => {
    for (const limits of [{ storageGb: 1, generations: 1, scripts: 1 }, { storageGb: 1, generations: 1, scripts: 1, productions: 1, seats: 9 }, { storageGb: 1.5, generations: 1, scripts: 1, productions: 1 }]) {
      await expectCheckViolation('subscriptions_custom_limits_valid', subscription({ plan: 'enterprise', status: 'active', custom_limits: sql.json(limits as never) }));
    }
    const [answer] = await sql<{ v: boolean | null }[]>`select app.plan_limits_valid('{"storageGb": null, "generations": 1, "scripts": 1, "productions": 1}'::jsonb) as v`;
    expect(answer?.v, 'a JSON null limit must be FALSE, not NULL').toBe(false);
  });

  const SETTINGS: [string, () => () => Promise<unknown>][] = [
    ['platform_settings_key_shape', () => () => sql`insert into platform_settings (key, value) values ('Not A Key', null)`],
    ['platform_settings_company_name', () => setting('company.legalName', ' ')],
    ['platform_settings_company_gstin', () => setting('company.gstin', '27AAACC1234F1Z')],
    ['platform_settings_company_state', () => setting('company.state', '28')],
    ['platform_settings_company_address', () => setting('company.address', '')],
    ['platform_settings_legal_text', () => setting('legal.terms', ' ')],
  ];

  it.each(SETTINGS)('%s refuses its bad value', async (name, make) => {
    await expectCheckViolation(name, make());
  });

  it('a setting of the wrong JSON kind is refused: a number is not a GSTIN', async () => {
    await expectCheckViolation('platform_settings_company_gstin', () => sql`update platform_settings set value = '27'::jsonb where key = 'company.gstin'`);
  });

  it('orgs.plan names a plan', async () => {
    await expectCheckViolation('orgs_plan_valid', () => sql`update orgs set plan = 'free' where id = ${ORG}`);
  });

  it('a valid base row is accepted for every table, and a valid subscription and setting too, so each refusal above is the CHECK', async () => {
    for (const [table, make] of Object.entries(base)) await expect(insert(table, make())()).resolves.toBeDefined();
    await expect(subscription({ plan: 'enterprise', status: 'active', trial_ends_at: null, custom_limits: sql.json({ storageGb: 200, generations: 5000, scripts: 500, productions: 50 } as never) })()).resolves.toBeDefined();
    await expect(setting('company.gstin', GSTIN)()).resolves.toBeDefined();
    await expect(setting('company.state', '27')()).resolves.toBeDefined();
    // Put the organisation back as every other block found it.
    await subscription({ plan: 'plus', status: 'trialing', trial_ends_at: new Date(Date.now() + 14 * 86_400_000), custom_limits: null })();
  });

  it('one invoice per payment and one number per series: the unique indexes refuse a second', async () => {
    const row = { ...base['invoices']?.(), number: 'CAI/2026-27/0002', razorpay_payment_id: 'pay_Constraints01' };
    await insert('invoices', row)();
    for (const [over, index] of [[{ number: 'CAI/2026-27/0003' }, 'invoices_payment_once'], [{ razorpay_payment_id: 'pay_Constraints02' }, 'invoices_number_once']] as const) {
      let caught: unknown;
      try { await insert('invoices', { ...row, ...over })(); } catch (error) { caught = error; }
      const e = caught as { code?: string; constraint_name?: string } | undefined;
      expect(e?.code, `a second invoice was ACCEPTED past ${index}`).toBe('23505');
      expect(e?.constraint_name).toBe(index);
    }
  });
});

describe('customer care and training videos (0129): every CHECK refuses its bad row, by name', () => {
  const setting = (key: string, value: unknown) => () => sql`update platform_settings set value = ${sql.json(value as string)} where key = ${key}`;
  const cleared = (key: string) => () => sql`update platform_settings set value = null where key = ${key}`;
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  let n = 0;
  /** A fresh video in org_files each time: one training video per file. */
  const video = async (): Promise<string> => {
    const sha = `${'c'.repeat(56)}${String((n += 1)).padStart(8, '0')}`;
    return one(sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'video', ${`orgs/${ORG}/projects/org/${sha}`}, ${sha}, 1000, 'video/mp4', 'walkthrough.mp4', ${userId}) returning id`);
  };
  const training = (over: Record<string, unknown>) => async () => sql`insert into training_videos ${sql({
    file_id: await video(), title: 'Getting started', duration_seconds: '260.040000', position_key: 'p000000', created_by: userId, updated_by: userId, ...over,
  } as Record<string, string>)}`;

  it('seeds the four care keys with the design’s values, and the phone as SQL NULL — not a JSON null', async () => {
    const rows = await sql<{ key: string; value: unknown; is_sql_null: boolean }[]>`
      select key, value, value is null as is_sql_null from platform_settings where key like 'care.%' order by key`;
    expect(rows.map((r) => [r.key, r.value, r.is_sql_null])).toEqual([
      ['care.emailDesigner', 'help@costumedesigner.live', false],
      ['care.emailSoftware', 'help@costumeai.studio', false],
      ['care.hours', 'Mon–Sat · 10 am – 7 pm IST', false],
      ['care.phone', null, true],
    ]);
  });

  const SETTINGS: [string, () => () => Promise<unknown>][] = [
    // An address has a value always (Appendix F asks to confirm or replace it, never to remove it).
    ['platform_settings_care_email_software', () => cleared('care.emailSoftware')],
    ['platform_settings_care_email_designer', () => setting('care.emailDesigner', 'help at costumedesigner.live')],
    // A local number with no country code: a tel: link from abroad would not dial it.
    ['platform_settings_care_phone', () => setting('care.phone', '022 4000 1234')],
    ['platform_settings_care_hours', () => cleared('care.hours')],
  ];

  it.each(SETTINGS)('%s refuses its bad value', async (name, make) => {
    await expectCheckViolation(name, make());
  });

  it('a JSON null is not "absent": it is refused for the phone too, where SQL NULL is allowed', async () => {
    await expectCheckViolation('platform_settings_care_phone', () => sql`update platform_settings set value = 'null'::jsonb where key = 'care.phone'`);
    await expectCheckViolation('platform_settings_care_email_designer', () => sql`update platform_settings set value = 'null'::jsonb where key = 'care.emailDesigner'`);
  });

  it('each care CHECK refuses the other arms too: the wrong JSON kind, too many digits, untrimmed hours', async () => {
    await expectCheckViolation('platform_settings_care_email_software', () => sql`update platform_settings set value = '42'::jsonb where key = 'care.emailSoftware'`);
    await expectCheckViolation('platform_settings_care_phone', setting('care.phone', '+91 98200 0000000000'));
    await expectCheckViolation('platform_settings_care_phone', setting('care.phone', '+91  98200 00000'));
    await expectCheckViolation('platform_settings_care_hours', setting('care.hours', ' Mon–Fri '));
  });

  it('valid values are accepted, so each refusal above is the CHECK — then the design’s values are put back', async () => {
    await expect(setting('care.phone', '+91 22 4000 1234')()).resolves.toBeDefined();
    await expect(cleared('care.phone')()).resolves.toBeDefined();
    await expect(setting('care.emailDesigner', 'care@studio.example')()).resolves.toBeDefined();
    await expect(setting('care.hours', 'Mon–Fri · 9 am – 6 pm IST')()).resolves.toBeDefined();
    await setting('care.emailDesigner', 'help@costumedesigner.live')();
    await setting('care.hours', 'Mon–Sat · 10 am – 7 pm IST')();
  });

  const VIDEOS: [string, Record<string, unknown>][] = [
    ['training_videos_title_usable', { title: '  ' }],
    ['training_videos_description_usable', { description: ' ' }],
    // Measured, so never zero — a length nobody measured is not stored as one.
    ['training_videos_duration_measured', { duration_seconds: '0' }],
    ['training_videos_position_key_shape', { position_key: '7' }],
  ];

  it.each(VIDEOS)('%s refuses its bad row', async (name, over) => {
    await expectCheckViolation(name, training(over));
  });

  it('a valid training video is accepted, so each refusal above is the CHECK; and one file is one video', async () => {
    const file = await video();
    const row = { file_id: file, title: 'Getting started', duration_seconds: '260.04', position_key: 'p000001', created_by: userId, updated_by: userId };
    await expect(sql`insert into training_videos ${sql(row as Record<string, string>)}`).resolves.toBeDefined();
    let caught: unknown;
    try { await sql`insert into training_videos ${sql({ ...row, position_key: 'p000002' } as Record<string, string>)}`; } catch (error) { caught = error; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'a second training video for one file was ACCEPTED').toBe('23505');
    expect(e?.constraint_name).toBe('training_videos_file_once');
    // A file in use cannot vanish under its video.
    let restricted: unknown;
    try { await sql`delete from org_files where id = ${file}`; } catch (error) { restricted = error; }
    expect((restricted as { code?: string } | undefined)?.code, 'the video’s file was DELETED from under it').toBe('23503');
    await sql`delete from training_videos where file_id = ${file}`;
  });
});

describe('research tags (0130): every CHECK refuses its bad row, by name', () => {
  let articleId = '';
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  const insert = (row: Record<string, unknown>) => () => sql`insert into research_tags ${sql(row as Record<string, string>)}`;
  const page = (): Record<string, unknown> => ({ org_id: ORG, article_id: articleId, tag_kind: 'menu', tag_ref: 'projects', created_by: userId });
  const production = (): Record<string, unknown> => ({ org_id: ORG, article_id: articleId, tag_kind: 'project', tag_ref: projectId, project_id: projectId, created_by: userId });
  beforeAll(async () => {
    const folder = await one(sql`insert into kb_folders (org_id, client_id, name, created_by) values (${ORG}, 'rt-folder', 'Costume AI Research', ${userId}) returning id`);
    articleId = await one(sql`insert into kb_articles (org_id, folder_id, client_id, title, created_by) values (${ORG}, ${folder}, 'rt-article', 'Khadi on screen', ${userId}) returning id`);
  });

  it('research_tags_kind_valid refuses a kind that is neither a page nor a production', async () => {
    await expectCheckViolation('research_tags_kind_valid', insert({ ...page(), tag_kind: 'person' }));
  });

  it.each([
    // NULL first: a production tag with no production id is FALSE AND UNKNOWN = FALSE.
    ['a production tag with no production id', { project_id: null }],
    ['a production tag whose ref is not its production', { tag_ref: 'not-the-id' }],
    ['a page tag that names a production', { tag_kind: 'menu', tag_ref: 'projects' }],
    ['a page tag whose key is not a nav key', { tag_kind: 'menu', tag_ref: 'Projects page', project_id: null }],
    ['a page tag with an empty key', { tag_kind: 'menu', tag_ref: '', project_id: null }],
  ] as const)('research_tags_ref_matches_kind refuses %s', async (_what, over) => {
    await expectCheckViolation('research_tags_ref_matches_kind', insert({ ...production(), ...over }));
  });

  it('a page tag and a production tag are accepted, so each refusal above is the CHECK and not the base', async () => {
    await expect(insert(page())()).resolves.toBeDefined();
    await expect(insert(production())()).resolves.toBeDefined();
  });

  it('a tag once per article: the same place twice is refused by the unique index', async () => {
    let caught: unknown;
    try { await insert(page())(); } catch (error) { caught = error; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'the same tag was ACCEPTED twice').toBe('23505');
    expect(e?.constraint_name).toBe('research_tags_once_per_article');
  });

  it('removing the article removes its tags with it', async () => {
    const before = await sql<{ n: number }[]>`select count(*)::int as n from research_tags where article_id = ${articleId}`;
    expect(before[0]?.n).toBe(2);
    await sql`delete from kb_articles where id = ${articleId}`;
    const after = await sql<{ n: number }[]>`select count(*)::int as n from research_tags where article_id = ${articleId}`;
    expect(after[0]?.n).toBe(0);
  });
});

describe('the body (0131): every CHECK refuses its bad row, by name, and a snapshot never changes', () => {
  const ids = { character: '', otherCharacter: '', performer: '', spec: '', vendor: '', request: '' };
  /* `returning *`, not `returning id`: performer_measurements is keyed on its
     performer and has no id column of its own. */
  const insert = (table: string, row: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(row as Record<string, string>)} returning *`;
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  /** A character of its own each time: character_measurements is one row per character. */
  let n = 0;
  const character = async (): Promise<string> => one(sql`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}, ${`BODY ${String((n += 1))}`}, ${`Body ${String(n)}`}) returning id`);
  /** A performer of its own each time: performer_measurements is keyed on the performer. */
  const performer = async (): Promise<string> => one(sql`
    insert into performers (org_id, name, created_by) values (${ORG}, ${`Body actor ${String((n += 1))}`}, ${userId}) returning id`);

  beforeAll(async () => {
    ids.character = await character();
    ids.otherCharacter = await character();
    ids.performer = await performer();
    ids.spec = await one(sql`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${ORG}, ${projectId}, 'Body sources', ${sql.array(['M'])}, 'M') returning id`);
    ids.vendor = await one(sql`insert into vendors (org_id, name, created_by) values (${ORG}, 'Body Stitch', ${userId}) returning id`);
    ids.request = await one(sql`
      insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${ORG}, ${projectId}, ${ids.vendor}, 'manual', 'Blouse for a fitting', 'new', ${userId}) returning id`);
  });

  const base: Record<string, () => Promise<Record<string, unknown>>> = {
    character_measurements: async () => ({ org_id: ORG, project_id: projectId, character_id: await character(), chest_cm: 96 }),
    performer_measurements: async () => ({ org_id: ORG, performer_id: await performer(), chest_cm: 96, updated_by: userId }),
    specification_poms: async () => ({ org_id: ORG, specification_id: ids.spec, base_value_cm: 42 }),
    tailor_request_measurements: async () => ({
      org_id: ORG, request_id: ids.request, character_id: ids.character, character_name: 'Body 1',
      numbers: sql.json({ chestCm: 96 }), captured_by: userId,
    }),
  };
  const CASES: [string, string, Record<string, unknown>][] = [
    ['character_measurements_build_valid', 'character_measurements', { build: 'adult' }],
    ['character_measurements_shirt_size_usable', 'character_measurements', { shirt_size: '  ' }],
    ['character_measurements_trouser_size_usable', 'character_measurements', { trouser_size: 'x'.repeat(41) }],
    ['character_measurements_measured_by_usable', 'character_measurements', { measured_by: ' ' }],
    // A new column, on a row whose other numbers are fine: this leaf is what fires.
    ['character_measurements_nonnegative', 'character_measurements', { knee_cm: -1 }],
    ['performer_measurements_build_valid', 'performer_measurements', { build: 'kid' }],
    ['performer_measurements_shirt_size_usable', 'performer_measurements', { shirt_size: '' }],
    ['performer_measurements_trouser_size_usable', 'performer_measurements', { trouser_size: ' ' }],
    ['performer_measurements_measured_by_usable', 'performer_measurements', { measured_by: 'x'.repeat(121) }],
    ['performer_measurements_nonnegative', 'performer_measurements', { head_cm: -2 }],
    ['specification_poms_value_source_valid', 'specification_poms', { value_source: 'guessed' }],
    ['specification_poms_tolerance_source_valid', 'specification_poms', { tolerance_source: 'vibes' }],
    ['trm_build_valid', 'tailor_request_measurements', { build: 'adult' }],
    ['trm_name_usable', 'tailor_request_measurements', { character_name: '  ' }],
    ['trm_measured_by_usable', 'tailor_request_measurements', { measured_by: ' ' }],
  ];

  it.each(CASES)('%s refuses its bad row', async (name, table, over) => {
    const make = base[table];
    if (make === undefined) throw new Error(`no base row for ${table}`);
    await expectCheckViolation(name, insert(table, { ...(await make()), ...over }));
  });

  it('a snapshot\'s numbers must be an object: a list and a bare number are both refused', async () => {
    const make = base['tailor_request_measurements'];
    if (make === undefined) throw new Error('no base snapshot row');
    await expectCheckViolation('trm_numbers_object', insert('tailor_request_measurements', { ...(await make()), numbers: sql.json([96]) }));
    await expectCheckViolation('trm_numbers_object', insert('tailor_request_measurements', { ...(await make()), numbers: sql.json(96) }));
  });

  it('every NULL the new columns allow is admitted by its own arm, not by an UNKNOWN', async () => {
    const make = base['character_measurements'];
    if (make === undefined) throw new Error('no base row');
    await expect(insert('character_measurements', {
      ...(await make()), build: null, shirt_size: null, trouser_size: null, measured_on: null, measured_by: null, knee_cm: null,
    })()).resolves.toBeDefined();
    await expect(insert('specification_poms', { org_id: ORG, specification_id: ids.spec, base_value_cm: 40, value_source: null, tolerance_source: null })())
      .resolves.toBeDefined();
  });

  it('a valid base row is accepted for every table, so each refusal above is the CHECK and not the base', async () => {
    for (const [table, make] of Object.entries(base)) {
      await expect(insert(table, {
        ...(await make()),
        ...(table.endsWith('_measurements') && table !== 'tailor_request_measurements'
          ? { build: 'woman', shirt_size: '38', trouser_size: '30/32', measured_on: '2026-11-12', measured_by: 'Wardrobe — fitting 2', knee_cm: 38.5 }
          : {}),
        ...(table === 'specification_poms' ? { value_source: 'projection', tolerance_source: 'fitting' } : {}),
      })()).resolves.toBeDefined();
    }
  });

  it('a snapshot is never edited: an UPDATE is refused by tailor_request_measurements_append_only', async () => {
    const make = base['tailor_request_measurements'];
    if (make === undefined) throw new Error('no base snapshot row');
    const [row] = (await insert('tailor_request_measurements', { ...(await make()), character_id: ids.otherCharacter })()) as unknown as { id: string }[];
    const id = row?.id ?? '';
    await expectCheckViolation('tailor_request_measurements_append_only',
      () => sql`update tailor_request_measurements set numbers = ${sql.json({ chestCm: 104 })} where id = ${id}`);
    // Clearing the character by hand is an edit too: only the foreign key may do it, and only alone.
    await expectCheckViolation('tailor_request_measurements_append_only',
      () => sql`update tailor_request_measurements set character_id = null, character_name = 'Someone else' where id = ${id}`);
  });

  it('removing the character keeps the snapshot, with the character emptied by its foreign key and the name as sent', async () => {
    const make = base['tailor_request_measurements'];
    if (make === undefined) throw new Error('no base snapshot row');
    const doomed = await character();
    const [row] = (await insert('tailor_request_measurements', { ...(await make()), character_id: doomed, character_name: 'Body doomed' })()) as unknown as { id: string }[];
    await sql`delete from characters where id = ${doomed}`;
    const [kept] = await sql<{ character_id: string | null; character_name: string; numbers: { chestCm: number } }[]>`
      select character_id, character_name, numbers from tailor_request_measurements where id = ${row?.id ?? ''}`;
    expect(kept, 'the snapshot went with the character').toBeDefined();
    expect(kept?.character_id).toBeNull();
    expect(kept?.character_name).toBe('Body doomed');
    expect(kept?.numbers.chestCm).toBe(96);
  });
});

describe('activity (0132): every CHECK refuses its bad row, by name, and the log is append-only', () => {
  const insert = (row: Record<string, unknown>) => () => sql`insert into activity_events ${sql(row as Record<string, string>)} returning id`;
  const base = (): Record<string, unknown> => ({
    org_id: ORG, project_id: projectId, actor_user_id: userId, verb: 'measured',
    entity_kind: 'character', entity_identity: characterId, summary: 'Measured VESNA: chest 102 cm',
  });

  it.each([
    ['activity_events_verb_valid', { verb: 'archived' }],
    ['activity_events_kind_shape', { entity_kind: 'Character' }],
    ['activity_events_identity_shape', { entity_identity: 'VESNA' }],
    ['activity_events_identity_shape', { entity_identity: '3' }],
    ['activity_events_summary_usable', { summary: '   ' }],
    ['activity_events_summary_usable', { summary: 'x'.repeat(201) }],
  ] as const)('%s refuses %j', async (name, over) => {
    await expectCheckViolation(name, insert({ ...base(), ...over }));
  });

  it('a uuid and a scene key are both identities, so each refusal above is the CHECK and not the base', async () => {
    await expect(insert(base())()).resolves.toBeDefined();
    await expect(insert({ ...base(), entity_kind: 'scene', entity_identity: 'p:0123456789abcdef0123456789abcdef' })()).resolves.toBeDefined();
  });

  it('an UPDATE and a DELETE are refused by activity_events_append_only', async () => {
    const [row] = (await insert(base())()) as unknown as { id: string }[];
    const id = row?.id ?? '';
    await expectCheckViolation('activity_events_append_only', () => sql`update activity_events set summary = 'rewritten' where id = ${id}`);
    await expectCheckViolation('activity_events_append_only', () => sql`delete from activity_events where id = ${id}`);
    const [kept] = await sql<{ summary: string }[]>`select summary from activity_events where id = ${id}`;
    expect(kept?.summary).toBe('Measured VESNA: chest 102 cm');
  });

  it('removing the organisation removes its log with it — the one delete that is not refused', async () => {
    const doomed = '44444444-4444-4444-8444-444444444444';
    await sql`select set_config('app.current_org', ${doomed}, false)`;
    try {
      await sql`insert into orgs (id, org_id, name) values (${doomed}, ${doomed}, 'Closing Co')`;
      await sql`insert into activity_events (org_id, actor_user_id, verb, entity_kind, entity_identity, summary)
        values (${doomed}, ${userId}, 'created', 'production', ${projectId}, 'Created a production')`;
      await sql`delete from orgs where id = ${doomed}`;
      const [left] = await sql<{ n: number }[]>`select count(*)::int as n from activity_events where org_id = ${doomed}`;
      expect(left?.n).toBe(0);
    } finally {
      await sql`select set_config('app.current_org', ${ORG}, false)`;
    }
  });
});

describe('the operations console (0133): every CHECK refuses its bad row, by name; the audit log never changes', () => {
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  const insert = (table: string, row: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(row as Record<string, string>)}`;
  const audit = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    actor_user_id: userId, action: 'org.plan.set', target_kind: 'org', target_id: ORG, reason: 'Agreed on the phone', ...over,
  });
  const check = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ check_key: 'redis', ok: false, state: 'failing', ...over });
  const incident = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ check_key: 'storage', opened_at: '2026-11-20T10:00:00Z', ...over });
  const backup = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ started_at: '2026-11-20T01:00:00Z', ...over });
  const exportRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ org_id: ORG, requested_by: userId, ...over });
  const closure = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    org_id: '44444444-4444-4444-8444-444444444444', org_name: 'Closing Co', requested_by: userId, reason: 'We are done',
    requested_at: '2026-11-20T10:00:00Z', scheduled_for: '2026-12-04T10:00:00Z', ...over,
  });
  let otherUser = '';
  beforeAll(async () => {
    otherUser = await one(sql`insert into users (email) values ('successor@test') returning id`);
  });
  const transfer = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    org_id: ORG, from_user_id: userId, to_user_id: otherUser, token_hash: 'a'.repeat(64),
    created_at: '2026-11-20T10:00:00Z', expires_at: '2026-11-27T10:00:00Z', ...over,
  });

  it('users_disabled_whole refuses a time with no reason, a reason with no time, and an empty reason', async () => {
    await expectCheckViolation('users_disabled_whole', () => sql`update users set disabled_at = now() where id = ${userId}`);
    await expectCheckViolation('users_disabled_whole', () => sql`update users set disabled_reason = 'Spam' where id = ${userId}`);
    await expectCheckViolation('users_disabled_whole', () => sql`update users set disabled_at = now(), disabled_reason = '   ' where id = ${userId}`);
    // Both, or neither: accepted, so each refusal above is the CHECK.
    await expect(sql`update users set disabled_at = now(), disabled_reason = 'Spam' where id = ${userId}`).resolves.toBeDefined();
    await expect(sql`update users set disabled_at = null, disabled_reason = null where id = ${userId}`).resolves.toBeDefined();
  });

  it('orgs_printed_name_usable refuses an empty printed name, and NULL is its own arm', async () => {
    await expectCheckViolation('orgs_printed_name_usable', () => sql`update orgs set printed_name = '  ' where id = ${ORG}`);
    await expect(sql`update orgs set printed_name = 'Constraint Costumes' where id = ${ORG}`).resolves.toBeDefined();
    await expect(sql`update orgs set printed_name = null where id = ${ORG}`).resolves.toBeDefined();
  });

  it('a handled care message or call request names who handled it, both or neither', async () => {
    const care = await one(sql`insert into care_messages (org_id, user_id, subject, body) values (${ORG}, ${userId}, 'Help', 'Please') returning id`);
    await expectCheckViolation('care_messages_handled_whole', () => sql`update care_messages set handled_at = now() where id = ${care}`);
    await expectCheckViolation('care_messages_handled_whole', () => sql`update care_messages set handled_by = ${userId} where id = ${care}`);
    await expect(sql`update care_messages set handled_at = now(), handled_by = ${userId} where id = ${care}`).resolves.toBeDefined();
    const call = await one(sql`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email)
      values (${ORG}, ${userId}, 'Support', '2026-12-01', '10:30', 30, 'Asia/Kolkata', 'Asha', 'asha@studio.test') returning id`);
    await expectCheckViolation('call_requests_handled_whole', () => sql`update call_requests set handled_at = now() where id = ${call}`);
    await expect(sql`update call_requests set handled_at = now(), handled_by = ${userId} where id = ${call}`).resolves.toBeDefined();
  });

  const AUDIT: [string, Record<string, unknown>][] = [
    ['admin_audit_action_shape', { action: 'Set Plan' }],
    ['admin_audit_target_kind_valid', { target_kind: 'scene' }],
    ['admin_audit_target_id_usable', { target_id: ' ' }],
    // Three characters after trimming: "ok" with spaces round it is not a reason.
    ['admin_audit_reason_given', { reason: '  ok  ' }],
    ['admin_audit_snapshots_bounded', { before: JSON.stringify({ v: 'x'.repeat(20001) }) }],
  ];
  it.each(AUDIT)('%s refuses its bad row', async (name, over) => {
    const row = { ...audit(), ...over };
    if ('before' in over) {
      await expectCheckViolation(name, () => sql`insert into admin_audit (actor_user_id, action, target_kind, target_id, reason, before)
        values (${userId}, 'org.plan.set', 'org', ${ORG}, 'Agreed on the phone', ${over['before'] as string}::jsonb)`);
      return;
    }
    await expectCheckViolation(name, insert('admin_audit', row));
  });

  it('admin_audit refuses UPDATE and DELETE, by its trigger’s name — and a valid row is accepted first', async () => {
    const id = await one(sql`insert into admin_audit ${sql(audit() as Record<string, string>)} returning id`);
    expect(id).not.toBe('');
    await expectCheckViolation('admin_audit_append_only', () => sql`update admin_audit set reason = 'Rewritten later' where id = ${id}`);
    await expectCheckViolation('admin_audit_append_only', () => sql`delete from admin_audit where id = ${id}`);
    const [kept] = await sql<{ reason: string }[]>`select reason from admin_audit where id = ${id}`;
    expect(kept?.reason).toBe('Agreed on the phone');
  });

  const HEALTH: [string, string, Record<string, unknown>][] = [
    ['health_checks_key_valid', 'health_checks', check({ check_key: 'printer' })],
    ['health_checks_state_valid', 'health_checks', check({ state: 'unknown', ok: false })],
    // `ok` is the state, not a second opinion about it.
    ['health_checks_ok_is_state', 'health_checks', check({ state: 'not_set_up', ok: true })],
    ['health_checks_latency_range', 'health_checks', check({ latency_ms: -1 })],
    ['health_checks_detail_usable', 'health_checks', check({ detail: 'x'.repeat(501) })],
    ['health_incidents_key_valid', 'health_incidents', incident({ check_key: 'printer' })],
    ['health_incidents_closed_after_opened', 'health_incidents', incident({ closed_at: '2026-11-20T09:00:00Z' })],
    ['health_incidents_closed_mail_needs_close', 'health_incidents', incident({ closed_mailed_at: '2026-11-20T11:00:00Z' })],
    ['health_incidents_detail_usable', 'health_incidents', incident({ last_detail: ' ' })],
    // Finished needs both a time and a result; a result alone is not a finished run.
    ['backup_runs_finished_whole', 'backup_runs', backup({ ok: true, byte_size: 10, storage_key: 'backups/a.dump' })],
    ['backup_runs_ok_has_file', 'backup_runs', backup({ finished_at: '2026-11-20T01:30:00Z', ok: true })],
    ['backup_runs_failure_says_why', 'backup_runs', backup({ finished_at: '2026-11-20T01:30:00Z', ok: false })],
    ['backup_runs_byte_size_non_negative', 'backup_runs', backup({ byte_size: -1 })],
    ['backup_runs_storage_key_usable', 'backup_runs', backup({ storage_key: ' ' })],
    ['backup_runs_detail_usable', 'backup_runs', backup({ detail: '' })],
  ];
  it.each(HEALTH)('%s refuses its bad row', async (name, table, row) => {
    await expectCheckViolation(name, insert(table, row));
  });

  it('a finished backup that failed before it started is refused; valid rows of each table are accepted', async () => {
    await expectCheckViolation('backup_runs_finished_whole', insert('backup_runs', backup({ finished_at: '2026-11-20T00:30:00Z', ok: false, detail: 'clock' })));
    await expect(insert('health_checks', check())()).resolves.toBeDefined();
    await expect(insert('health_checks', check({ check_key: 'smtp', ok: false, state: 'not_set_up' }))()).resolves.toBeDefined();
    await expect(insert('backup_runs', backup({ finished_at: '2026-11-20T01:30:00Z', ok: true, byte_size: 2048, storage_key: 'backups/2026-11-20.dump' }))()).resolves.toBeDefined();
    await expect(insert('backup_runs', backup({ finished_at: '2026-11-20T01:30:00Z', ok: false, detail: 'pg_dump exited 1' }))()).resolves.toBeDefined();
  });

  it('at most one incident is open per check: a second open one is refused by the partial unique index', async () => {
    await expect(insert('health_incidents', incident({ check_key: 'jobs' }))()).resolves.toBeDefined();
    let caught: unknown;
    try { await insert('health_incidents', incident({ check_key: 'jobs', opened_at: '2026-11-21T10:00:00Z' }))(); } catch (error) { caught = error; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'a second open incident for one check was ACCEPTED').toBe('23505');
    expect(e?.constraint_name).toBe('health_incidents_one_open');
    // A closed one beside it is history, not a second incident.
    await expect(insert('health_incidents', incident({ check_key: 'jobs', closed_at: '2026-11-20T12:00:00Z' }))()).resolves.toBeDefined();
  });

  const EXPORTS: [string, Record<string, unknown>][] = [
    ['org_exports_status_valid', ({ status: 'done', started_at: '2026-11-20T10:00:00Z' })],
    ['org_exports_ready_has_file', ({ status: 'ready', started_at: '2026-11-20T10:00:00Z' })],
    ['org_exports_file_only_when_ready', ({ status: 'building', started_at: '2026-11-20T10:00:00Z', storage_key: `orgs/${ORG}/exports/${ORG}.zip` })],
    // NULL first: failed with no error is FALSE = FALSE … refused because failed = true and error IS NOT NULL = false.
    ['org_exports_failed_iff_error', ({ status: 'failed', started_at: '2026-11-20T10:00:00Z' })],
    ['org_exports_expired_has_end', ({ status: 'expired', started_at: '2026-11-20T10:00:00Z' })],
    ['org_exports_started_unless_queued', ({ status: 'building' })],
    ['org_exports_error_usable', ({ status: 'failed', started_at: '2026-11-20T10:00:00Z', error: ' ' })],
    ['org_exports_byte_size_non_negative', ({ byte_size: -5 })],
    ['org_exports_storage_key_shape', ({ status: 'ready', started_at: '2026-11-20T10:00:00Z', storage_key: 'somewhere/else.zip', byte_size: 1, expires_at: '2026-11-21T10:00:00Z', manifest: '{}' })],
  ];
  it.each(EXPORTS)('%s refuses its bad row', async (name, row) => {
    await expectCheckViolation(name, insert('org_exports', exportRow(row)));
  });

  it('an error on an export that has not failed is refused too, and each status’s valid row is accepted', async () => {
    await expectCheckViolation('org_exports_failed_iff_error', insert('org_exports', exportRow({ error: 'stray' })));
    await expect(insert('org_exports', exportRow())()).resolves.toBeDefined();
    await expect(insert('org_exports', exportRow({ status: 'ready', started_at: '2026-11-20T10:00:00Z', storage_key: `orgs/${ORG}/exports/${ORG}.zip`, byte_size: 10, expires_at: '2026-11-21T10:00:00Z', manifest: '{"tables": 1}' }))()).resolves.toBeDefined();
    await expect(insert('org_exports', exportRow({ status: 'failed', started_at: '2026-11-20T10:00:00Z', error: 'storage refused it' }))()).resolves.toBeDefined();
    await expect(insert('org_exports', exportRow({ status: 'expired', started_at: '2026-11-20T10:00:00Z', expires_at: '2026-11-21T10:00:00Z', byte_size: 10 }))()).resolves.toBeDefined();
  });

  const CLOSURES: [string, Record<string, unknown>][] = [
    ['org_closures_org_name_usable', ({ org_name: ' ' })],
    ['org_closures_reason_given', ({ reason: 'no' })],
    // Exactly fourteen days: thirteen is refused.
    ['org_closures_fourteen_days', ({ scheduled_for: '2026-12-03T10:00:00Z' })],
    ['org_closures_cancelled_whole', ({ cancelled_at: '2026-11-21T10:00:00Z' })],
    ['org_closures_cancelled_or_completed', ({ cancelled_at: '2026-11-21T10:00:00Z', cancelled_by: 'requester', completed_at: '2026-12-04T10:00:00Z', removed: '{}' })],
    ['org_closures_completed_says_what', ({ completed_at: '2026-12-04T10:00:00Z' })],
    ['org_closures_purged_after_completed', ({ purged_at: '2026-12-05T10:00:00Z' })],
  ];
  it.each(CLOSURES)('%s refuses its bad row', async (name, row) => {
    await expectCheckViolation(name, insert('org_closures', closure(row.cancelled_by === 'requester' ? { ...row, cancelled_by: userId } : row)));
  });

  it('a valid closure is accepted, and a second one for the same studio is refused by org_closures_org_once', async () => {
    await expect(insert('org_closures', closure())()).resolves.toBeDefined();
    let caught: unknown;
    try { await insert('org_closures', closure({ reason: 'Asked again' }))(); } catch (error) { caught = error; }
    expect((caught as { constraint_name?: string } | undefined)?.constraint_name).toBe('org_closures_org_once');
  });

  const TRANSFERS: [string, Record<string, unknown>][] = [
    ['ownership_transfers_token_hash_shape', ({ token_hash: 'not-a-hash' })],
    ['ownership_transfers_expiry_after_start', ({ expires_at: '2026-11-20T10:00:00Z' })],
    ['ownership_transfers_settled_once', ({ accepted_at: '2026-11-21T10:00:00Z', cancelled_at: '2026-11-21T11:00:00Z' })],
  ];
  it.each(TRANSFERS)('%s refuses its bad row', async (name, row) => {
    await expectCheckViolation(name, insert('ownership_transfers', transfer(row)));
  });

  it('ownership_transfers_not_to_self refuses handing a studio to yourself; a valid hand-over is accepted', async () => {
    await expectCheckViolation('ownership_transfers_not_to_self', insert('ownership_transfers', transfer({ to_user_id: userId })));
    await expect(insert('ownership_transfers', transfer())()).resolves.toBeDefined();
  });

  it('every switch is seeded on, and a switch is a boolean or nothing at all is refused', async () => {
    const rows = await sql<{ key: string; value: unknown }[]>`select key, value from platform_settings where key like 'feature.%' order by key`;
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ['feature.aiImages', true], ['feature.aiText', true], ['feature.emailSending', true], ['feature.payments', true],
      ['feature.publicBoards', true], ['feature.signUps', true], ['feature.transcription', true],
    ]);
    await expectCheckViolation('platform_settings_feature_switch', () => sql`update platform_settings set value = null where key = 'feature.aiText'`);
    await expectCheckViolation('platform_settings_feature_switch', () => sql`update platform_settings set value = '"off"'::jsonb where key = 'feature.aiText'`);
    await expect(sql`update platform_settings set value = 'false'::jsonb where key = 'feature.aiText'`).resolves.toBeDefined();
    await sql`update platform_settings set value = 'true'::jsonb where key = 'feature.aiText'`;
  });

  it('platform_settings_announcement refuses a malformed banner; nothing at all is its own arm', async () => {
    const good = { id: '55555555-5555-4555-8555-555555555555', text: 'Maintenance on Sunday', level: 'info', from: '2026-12-01', until: '2026-12-07' };
    const set = (v: unknown) => () => sql`update platform_settings set value = ${sql.json(v as string)} where key = 'announcement.banner'`;
    for (const bad of [
      { ...good, text: 'x'.repeat(201) },
      { ...good, text: ' padded ' },
      { ...good, level: 'urgent' },
      { ...good, from: '2026-12-08' },
      { ...good, until: '2026-02-30' },
      { ...good, extra: true },
      { text: good.text, level: good.level, from: good.from, until: good.until },
    ]) {
      await expectCheckViolation('platform_settings_announcement', set(bad));
    }
    await expect(set(good)()).resolves.toBeDefined();
    await expect(sql`update platform_settings set value = null where key = 'announcement.banner'`).resolves.toBeDefined();
  });

  it('every table with a project_id refuses a write to an archived production, by one constraint name; restoring lifts it', async () => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Shelved') returning id`;
    const shelved = p?.id ?? '';
    await sql`update projects set archived_at = now() where id = ${shelved}`;
    let caught: unknown;
    try {
      await sql`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${shelved}, 'VESNA', 'Vesna')`;
    } catch (error) { caught = error; }
    const e = caught as { code?: string; constraint_name?: string; message?: string } | undefined;
    expect(e?.code, 'a write to an archived production was ACCEPTED').toBe('55000');
    expect(e?.constraint_name).toBe('production_archived');
    expect(e?.message).toBe('This production is archived — restore it to change it.');
    // The production's own row: a rename is refused, restoring is not.
    let renamed: unknown;
    try { await sql`update projects set title = 'Renamed' where id = ${shelved}`; } catch (error) { renamed = error; }
    expect((renamed as { constraint_name?: string } | undefined)?.constraint_name).toBe('production_archived');
    await sql`update projects set archived_at = null where id = ${shelved}`;
    await expect(sql`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${shelved}, 'VESNA', 'Vesna')`).resolves.toBeDefined();
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0134 — Billing's create forms (preview36 completion, Operations & money)
 * ──────────────────────────────────────────────────────────────────────────*/

describe("billing's create forms (0134): every CHECK refuses its bad row, by name", () => {
  let vendorId = '';
  let billId = '';
  let mailId = '';
  beforeAll(async () => {
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row (0134)', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures (0134)', ${userId}) returning id`;
    const [b] = await sql<{ id: string }[]>`
      insert into sales_bills (org_id, production_house_id, issued_on, currency, created_by) values (${ORG}, ${h?.id ?? ''}, '2026-11-01', 'INR', ${userId}) returning id`;
    billId = b?.id ?? '';
    const [m] = await sql<{ id: string }[]>`
      insert into mail_outbox (org_id, to_email, subject, text_body, kind, created_by)
      values (${ORG}, 'accounts@lantern.test', 'Bill', 'The bill.', 'notify', ${userId}) returning id`;
    mailId = m?.id ?? '';
  });

  const expense = (over: Record<string, unknown>) => () => {
    const r = { place: null, vendor_name: 'Stall 14', purpose: null, category: 'Trims', quantity: null, amount_minor: 34000, currency: 'INR',
      paid_by: 'Cash', description: null, project_id: projectId, scene_key: null, character_id: null, ...over };
    return sql`
      insert into cash_expenses (org_id, spent_on, place, vendor_name, purpose, category, quantity, amount_minor, currency, paid_by,
        description, project_id, scene_key, character_id, created_by)
      values (${ORG}, '2026-11-10', ${r.place as string | null}, ${r.vendor_name as string}, ${r.purpose as string | null},
        ${r.category as string}, ${r.quantity as string | null}, ${r.amount_minor as number}, ${r.currency as string}, ${r.paid_by as string},
        ${r.description as string | null}, ${r.project_id as string | null}, ${r.scene_key as string | null}, ${r.character_id as string | null}, ${userId})`;
  };

  it('a cash expense: a whole row goes in, and each bad one is refused by the constraint that owns it', async () => {
    await expect(expense({ place: 'A market, Mumbai', purpose: 'Trims for the gown', quantity: '2.5', scene_key: 'p:abc123', character_id: characterId })()).resolves.toBeDefined();
    await expectCheckViolation('cash_expenses_place_usable', expense({ place: ' ' }));
    await expectCheckViolation('cash_expenses_vendor_name_usable', expense({ vendor_name: '  ' }));
    await expectCheckViolation('cash_expenses_purpose_usable', expense({ purpose: '' }));
    await expectCheckViolation('cash_expenses_category_valid', expense({ category: 'Catering' }));
    await expectCheckViolation('cash_expenses_quantity_positive', expense({ quantity: '0' }));
    await expectCheckViolation('cash_expenses_amount_non_negative', expense({ amount_minor: -1 }));
    await expectCheckViolation('cash_expenses_currency_shape', expense({ currency: 'rs' }));
    // The design's expense form offers Cash, UPI, Card and Company account — not a bank transfer.
    await expectCheckViolation('cash_expenses_paid_by_valid', expense({ paid_by: 'Bank transfer' }));
    await expectCheckViolation('cash_expenses_description_usable', expense({ description: ' ' }));
    // A scenes row id is exactly what a re-parse destroys: refused.
    await expectCheckViolation('cash_expenses_scene_key_is_derived', expense({ scene_key: sceneId }));
    await expectCheckViolation('cash_expenses_tag_has_production', expense({ project_id: null, scene_key: 'p:abc123' }));
    await expectCheckViolation('cash_expenses_tag_has_production', expense({ project_id: null, character_id: characterId }));
  });

  const voucher = (over: Record<string, unknown>) => () => {
    const r = { paid_to: 'Auto-rickshaw, fabric run', amount_minor: 6500, currency: 'INR', pay_mode: 'Cash', purpose: 'Auto fare; no bill is given',
      approved_by: null, project_id: projectId, scene_key: null, character_id: null, ...over };
    return sql`
      insert into cash_vouchers (org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, approved_by, project_id, scene_key, character_id, created_by)
      values (${ORG}, '2026-11-09', ${r.paid_to as string}, ${r.amount_minor as number}, ${r.currency as string}, ${r.pay_mode as string},
        ${r.purpose as string}, ${r.approved_by as string | null}, ${r.project_id as string | null}, ${r.scene_key as string | null},
        ${r.character_id as string | null}, ${userId})`;
  };

  it('a voucher with no bill: a whole row goes in, and each bad one is refused by name', async () => {
    await expect(voucher({ approved_by: 'Lead Designer', character_id: characterId })()).resolves.toBeDefined();
    await expectCheckViolation('cash_vouchers_paid_to_usable', voucher({ paid_to: ' ' }));
    await expectCheckViolation('cash_vouchers_amount_non_negative', voucher({ amount_minor: -5 }));
    await expectCheckViolation('cash_vouchers_currency_shape', voucher({ currency: 'INRS' }));
    // The voucher's modes are Cash, UPI, Card and Bank transfer.
    await expectCheckViolation('cash_vouchers_pay_mode_valid', voucher({ pay_mode: 'Company account' }));
    await expectCheckViolation('cash_vouchers_purpose_usable', voucher({ purpose: '' }));
    await expectCheckViolation('cash_vouchers_approved_by_usable', voucher({ approved_by: ' ' }));
    await expectCheckViolation('cash_vouchers_scene_key_is_derived', voucher({ scene_key: 'scene 4' }));
    await expectCheckViolation('cash_vouchers_tag_has_production', voucher({ project_id: null, character_id: characterId }));
  });

  const order = (over: Record<string, unknown>) => () => {
    const r = { vendor_id: null, party_name: 'R. Iyer', issued_to: 'freelancer', issued_category: null, scene_key: null, ...over };
    return sql`
      insert into purchase_orders (org_id, project_id, vendor_id, title, issued_to, issued_category, party_name, scene_key, ordered_on, currency, created_by)
      values (${ORG}, ${projectId}, ${r.vendor_id as string | null}, 'Hand embroidery', ${r.issued_to as string | null},
        ${r.issued_category as string | null}, ${r.party_name as string | null}, ${r.scene_key as string | null}, '2026-11-05', 'INR', ${userId})`;
  };

  it('a purchase order is to a workshop or to a named party — exactly one — and names a category only when issued to one', async () => {
    await expect(order({})()).resolves.toBeDefined();
    await expect(order({ vendor_id: vendorId, party_name: null, issued_to: null })()).resolves.toBeDefined();
    await expect(order({ issued_to: 'category', issued_category: 'Jewellers' })()).resolves.toBeDefined();
    await expectCheckViolation('purchase_orders_counterparty_is_one', order({ vendor_id: vendorId }));
    await expectCheckViolation('purchase_orders_counterparty_is_one', order({ party_name: null }));
    await expectCheckViolation('purchase_orders_counterparty_is_one', order({ issued_to: null }));
    await expectCheckViolation('purchase_orders_counterparty_is_one', order({ party_name: '  ' }));
    await expectCheckViolation('purchase_orders_issued_to_valid', order({ issued_to: 'cousin' }));
    await expectCheckViolation('purchase_orders_category_named', order({ issued_to: 'category' }));
    await expectCheckViolation('purchase_orders_category_named', order({ issued_category: 'Jewellers' }));
    await expectCheckViolation('purchase_orders_scene_key_is_derived', order({ scene_key: sceneId }));
  });

  it('a bill’s send names an address', async () => {
    const send = (to: string) => () => sql`
      insert into sales_bill_sends (org_id, sales_bill_id, mail_id, to_email, created_by) values (${ORG}, ${billId}, ${mailId}, ${to}, ${userId})`;
    await expect(send('accounts@lantern.test')()).resolves.toBeDefined();
    await expectCheckViolation('sales_bill_sends_to_shape', send('not an address'));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0176 — sir's 7 December Operations: his Inventory sheet and his Billing app
 * ──────────────────────────────────────────────────────────────────────────*/

describe("sir's 7 December Operations (0176): every CHECK refuses its bad row, by name", () => {
  let houseId = '';
  let vendorId = '';
  let fileId = '';
  let productId = '';
  let documentId = '';
  let voucherId = '';
  beforeAll(async () => {
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures (0176)', ${userId}) returning id`;
    houseId = h?.id ?? '';
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row (0176)', ${userId}) returning id`;
    vendorId = v?.id ?? '';
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/0176-front.png`}, ${'d'.repeat(64)}, 10, 'image/png', 'front.png', ${userId}) returning id`;
    fileId = f?.id ?? '';
    const [p] = await sql<{ id: string }[]>`insert into catalogue_products (org_id, position, name, currency, created_by) values (${ORG}, 0, 'Raw silk', 'INR', ${userId}) returning id`;
    productId = p?.id ?? '';
    const [d] = await sql<{ id: string }[]>`
      insert into bill_documents (org_id, doc_type, number, issued_on, gst_mode, round_off, ship_minor, discount_minor, template, status, currency, created_by)
      values (${ORG}, 'invoice', 'INV-0176-0001', '2026-12-01', 'intra', true, 0, 0, 'reg', 'draft', 'INR', ${userId}) returning id`;
    documentId = d?.id ?? '';
    const [vc] = await sql<{ id: string }[]>`
      insert into cash_vouchers (org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, created_by)
      values (${ORG}, '2026-12-01', 'Courier', 50000, 'INR', 'Cheque', 'From an expense', ${userId}) returning id`;
    voucherId = vc?.id ?? '';
  });

  const product = (over: Record<string, unknown>) => () => {
    const r = { position: 1, category: 'Fabric', name: 'Cotton mulmul', brand: null, sku: null, hsn: '5208', quantity: '260', unit: 'mtr',
      sizes: null, color: null, supplier: null, location: null, moq: '60', rate_minor: 14000, currency: 'INR', gst_rate: '5',
      description: null, extra: '{}', ...over };
    return sql`
      insert into catalogue_products (org_id, position, category, name, brand, sku, hsn, quantity, unit, sizes, color, supplier, location, moq,
        rate_minor, currency, gst_rate, description, extra, created_by)
      values (${ORG}, ${r.position as number}, ${r.category as string | null}, ${r.name as string | null}, ${r.brand as string | null},
        ${r.sku as string | null}, ${r.hsn as string | null}, ${r.quantity as string | null}, ${r.unit as string | null}, ${r.sizes as string | null},
        ${r.color as string | null}, ${r.supplier as string | null}, ${r.location as string | null}, ${r.moq as string | null},
        ${r.rate_minor as number | null}, ${r.currency as string}, ${r.gst_rate as string | null}, ${r.description as string | null},
        ${r.extra as string}::text::jsonb, ${userId})`;
  };

  it('a catalogue row: a blank row of the sheet goes in, a whole one goes in, and each bad one is refused by name', async () => {
    // His "+ Add row": every cell empty, which a sheet allows.
    await expect(product({ category: null, name: null, hsn: null, quantity: null, unit: null, moq: null, rate_minor: null, gst_rate: null })()).resolves.toBeDefined();
    await expect(product({ sku: 'FAB-MUL-0176', extra: '{"x_0a1b2c3d":"44 in"}' })()).resolves.toBeDefined();
    await expectCheckViolation('catalogue_products_position_valid', product({ position: -1 }));
    await expectCheckViolation('catalogue_products_name_usable', product({ name: '  ' }));
    await expectCheckViolation('catalogue_products_labels_usable', product({ category: ' ' }));
    await expectCheckViolation('catalogue_products_labels_usable', product({ supplier: '' }));
    await expectCheckViolation('catalogue_products_labels_usable', product({ sku: 'S'.repeat(61) }));
    await expectCheckViolation('catalogue_products_hsn_shape', product({ hsn: '52O8' }));
    await expectCheckViolation('catalogue_products_hsn_shape', product({ hsn: '1' }));
    await expectCheckViolation('catalogue_products_quantity_valid', product({ quantity: '-1' }));
    await expectCheckViolation('catalogue_products_moq_valid', product({ moq: '-0.5' }));
    await expectCheckViolation('catalogue_products_rate_valid', product({ rate_minor: -100 }));
    await expectCheckViolation('catalogue_products_currency_shape', product({ currency: 'inr' }));
    await expectCheckViolation('catalogue_products_gst_valid', product({ gst_rate: '101' }));
    await expectCheckViolation('catalogue_products_gst_valid', product({ gst_rate: '-5' }));
    await expectCheckViolation('catalogue_products_description_usable', product({ description: ' ' }));
    await expectCheckViolation('catalogue_products_extra_object', product({ extra: '[]' }));
    await expectCheckViolation('catalogue_products_extra_object', product({ extra: '"text"' }));
  });

  it("a product's picture is one of his five views", async () => {
    const image = (view: string) => () => sql`
      insert into catalogue_product_images (org_id, product_id, view, file_id, created_by) values (${ORG}, ${productId}, ${view}, ${fileId}, ${userId})`;
    await expect(image('front')()).resolves.toBeDefined();
    await expectCheckViolation('catalogue_product_images_view_valid', image('Front'));
  });

  it("the sheet's layout: his keys or a minted one, his kinds, a usable label", async () => {
    const column = (over: Record<string, unknown>) => () => {
      const r = { col_key: 'brand', label: 'Brand', kind: 't', width: 130, position: 2, ...over };
      return sql`insert into catalogue_columns (org_id, col_key, label, kind, width, position)
        values (${ORG}, ${r.col_key as string}, ${r.label as string}, ${r.kind as string}, ${r.width as number}, ${r.position as number})`;
    };
    await expect(column({})()).resolves.toBeDefined();
    await expect(column({ col_key: 'x_0a1b2c3d', label: 'Fabric width', kind: 'n' })()).resolves.toBeDefined();
    await expectCheckViolation('catalogue_columns_key_shape', column({ col_key: 'colour' }));
    await expectCheckViolation('catalogue_columns_key_shape', column({ col_key: 'x_ZZ' }));
    await expectCheckViolation('catalogue_columns_kind_valid', column({ col_key: 'sku', kind: 'z' }));
    // A column a person adds is text or a number; a GST or computed column is his alone.
    await expectCheckViolation('catalogue_columns_added_kind', column({ col_key: 'x_11111111', kind: 'g' }));
    await expectCheckViolation('catalogue_columns_label_usable', column({ col_key: 'sku', label: ' ' }));
    await expectCheckViolation('catalogue_columns_width_valid', column({ col_key: 'sku', width: 10 }));
    await expectCheckViolation('catalogue_columns_position_valid', column({ col_key: 'sku', position: -1 }));
  });

  it('a locked sheet says when; an unlocked one names nobody', async () => {
    const sheet = (locked: boolean, by: string | null, at: string | null) => async () => {
      await sql`delete from catalogue_sheets where org_id = ${ORG}`;
      return sql`insert into catalogue_sheets (org_id, locked, locked_by, locked_at) values (${ORG}, ${locked}, ${by}, ${at})`;
    };
    await expect(sheet(true, userId, '2026-12-08T10:00:00Z')()).resolves.toBeDefined();
    await expect(sheet(false, null, null)()).resolves.toBeDefined();
    await expectCheckViolation('catalogue_sheets_lock_is_whole', sheet(true, userId, null));
    await expectCheckViolation('catalogue_sheets_lock_is_whole', sheet(false, userId, null));
    await expectCheckViolation('catalogue_sheets_lock_is_whole', sheet(false, null, '2026-12-08T10:00:00Z'));
  });

  const doc = (over: Record<string, unknown>) => () => {
    const r = { doc_type: 'invoice', number: `INV-T-${Math.random().toString(36).slice(2, 8)}`, issued_on: '2026-12-01', due_on: '2026-12-31',
      reference: null, production_house_id: null, personal_client_id: null, vendor_id: null, party_name: 'Lantern Pictures',
      party_person: null, party_email: null, party_phone: null, party_address: null, party_gstin: null, gst_mode: 'intra', round_off: true,
      ship_label: null, ship_minor: 0, discount_minor: 0, notes: null, terms: null, bank_account_name: null, bank_branch: null,
      bank_account_number: null, bank_ifsc: null, bank_upi: null, template: 'reg', status: 'sent', currency: 'INR', ...over };
    return sql`
      insert into bill_documents (org_id, doc_type, number, issued_on, due_on, reference, production_house_id, personal_client_id, vendor_id,
        party_name, party_person, party_email, party_phone, party_address, party_gstin, gst_mode, round_off, ship_label, ship_minor, discount_minor,
        notes, terms, bank_account_name, bank_branch, bank_account_number, bank_ifsc, bank_upi, template, status, currency, created_by)
      values (${ORG}, ${r.doc_type as string}, ${r.number as string}, ${r.issued_on as string}, ${r.due_on as string | null}, ${r.reference as string | null},
        ${r.production_house_id as string | null}, ${r.personal_client_id as string | null}, ${r.vendor_id as string | null},
        ${r.party_name as string | null}, ${r.party_person as string | null}, ${r.party_email as string | null}, ${r.party_phone as string | null},
        ${r.party_address as string | null}, ${r.party_gstin as string | null}, ${r.gst_mode as string}, ${r.round_off as boolean},
        ${r.ship_label as string | null}, ${r.ship_minor as number}, ${r.discount_minor as number}, ${r.notes as string | null}, ${r.terms as string | null},
        ${r.bank_account_name as string | null}, ${r.bank_branch as string | null}, ${r.bank_account_number as string | null},
        ${r.bank_ifsc as string | null}, ${r.bank_upi as string | null}, ${r.template as string}, ${r.status as string}, ${r.currency as string}, ${userId})`;
  };

  it('a document: a whole one goes in, and each bad one is refused by the constraint that owns it', async () => {
    await expect(doc({ production_house_id: houseId, party_gstin: '27AABCM1234F1Z5', party_email: 'accounts@lantern.test',
      bank_account_number: '50100012345678', bank_ifsc: 'HDFC0000123', bank_upi: 'studio@hdfcbank', ship_label: 'Shipping & handling' })()).resolves.toBeDefined();
    await expect(doc({ doc_type: 'purchase', vendor_id: vendorId })()).resolves.toBeDefined();
    // A draft need not name anybody yet.
    await expect(doc({ status: 'draft', party_name: null })()).resolves.toBeDefined();
    await expectCheckViolation('bill_documents_type_valid', doc({ doc_type: 'receipt' }));
    await expectCheckViolation('bill_documents_number_usable', doc({ number: ' ' }));
    await expectCheckViolation('bill_documents_due_after_issue', doc({ due_on: '2026-11-30' }));
    await expectCheckViolation('bill_documents_reference_usable', doc({ reference: '' }));
    await expectCheckViolation('bill_documents_party_is_one', doc({ production_house_id: houseId, vendor_id: vendorId }));
    // A sale is never to a workshop, a purchase never from a house.
    await expectCheckViolation('bill_documents_party_side', doc({ vendor_id: vendorId }));
    await expectCheckViolation('bill_documents_party_side', doc({ doc_type: 'debit', production_house_id: houseId }));
    await expectCheckViolation('bill_documents_party_usable', doc({ party_name: '  ' }));
    await expectCheckViolation('bill_documents_party_usable', doc({ party_address: ' ' }));
    await expectCheckViolation('bill_documents_party_email_shape', doc({ party_email: 'accounts at lantern' }));
    await expectCheckViolation('bill_documents_party_gstin_shape', doc({ party_gstin: '27AABCM1234F1Z' }));
    await expectCheckViolation('bill_documents_sent_names_party', doc({ party_name: null }));
    await expectCheckViolation('bill_documents_gst_mode_valid', doc({ gst_mode: 'vat' }));
    await expectCheckViolation('bill_documents_amounts_valid', doc({ ship_minor: -1 }));
    await expectCheckViolation('bill_documents_amounts_valid', doc({ discount_minor: -1 }));
    await expectCheckViolation('bill_documents_footer_usable', doc({ notes: ' ' }));
    await expectCheckViolation('bill_documents_footer_usable', doc({ bank_account_number: '12 34' }));
    await expectCheckViolation('bill_documents_footer_usable', doc({ bank_upi: 'no-at-sign' }));
    await expectCheckViolation('bill_documents_ifsc_shape', doc({ bank_ifsc: 'HDFC1000123' }));
    await expectCheckViolation('bill_documents_template_valid', doc({ template: 'gold' }));
    await expectCheckViolation('bill_documents_status_valid', doc({ status: 'paid' }));
    await expectCheckViolation('bill_documents_currency_shape', doc({ currency: '₹' }));
  });

  it("a document's line says what it is or what it costs, with rates as entered", async () => {
    let position = 0;
    const line = (over: Record<string, unknown>) => () => {
      position += 1;
      const r: Record<string, unknown> = { position, name: 'Raw silk (per metre)', hsn: '5007', description: null, quantity: '60', unit: 'mtr',
        rate_minor: 78000, discount_pct: '0', tax_pct: '5', ...over };
      return sql`
        insert into bill_document_lines (org_id, document_id, position, name, hsn, description, quantity, unit, rate_minor, discount_pct, tax_pct)
        values (${ORG}, ${documentId}, ${r['position'] as number}, ${r['name'] as string | null}, ${r['hsn'] as string | null},
          ${r['description'] as string | null}, ${r['quantity'] as string}, ${r['unit'] as string | null}, ${r['rate_minor'] as number},
          ${r['discount_pct'] as string}, ${r['tax_pct'] as string | null})`;
    };
    await expect(line({})()).resolves.toBeDefined();
    // No rate of tax given is a fact of its own, not a zero.
    await expect(line({ tax_pct: null, name: null, rate_minor: 120000 })()).resolves.toBeDefined();
    await expectCheckViolation('bill_document_lines_position_valid', line({ position: -1 }));
    await expectCheckViolation('bill_document_lines_text_usable', line({ name: ' ' }));
    await expectCheckViolation('bill_document_lines_text_usable', line({ unit: '' }));
    await expectCheckViolation('bill_document_lines_hsn_shape', line({ hsn: 'HSN5007' }));
    await expectCheckViolation('bill_document_lines_amounts_valid', line({ quantity: '-1' }));
    await expectCheckViolation('bill_document_lines_amounts_valid', line({ rate_minor: -1 }));
    await expectCheckViolation('bill_document_lines_discount_valid', line({ discount_pct: '120' }));
    await expectCheckViolation('bill_document_lines_tax_valid', line({ tax_pct: '-1' }));
    await expectCheckViolation('bill_document_lines_not_blank', line({ name: null, rate_minor: 0 }));
  });

  it('a bank account keeps four digits and an IFSC; a statement line is money in or out; a payment is above zero', async () => {
    const account = (over: Record<string, unknown>) => () => {
      const r = { name: 'Current account', account_last4: '5678', ifsc: 'HDFC0000123', ...over };
      return sql`insert into bank_accounts (org_id, name, account_last4, ifsc, created_by)
        values (${ORG}, ${r.name as string}, ${r.account_last4 as string | null}, ${r.ifsc as string | null}, ${userId})`;
    };
    await expect(account({})()).resolves.toBeDefined();
    await expectCheckViolation('bank_accounts_name_usable', account({ name: ' ' }));
    await expectCheckViolation('bank_accounts_last4_shape', account({ account_last4: '50100012345678' }));
    await expectCheckViolation('bank_accounts_ifsc_shape', account({ ifsc: 'hdfc0000123' }));

    const stmt = (over: Record<string, unknown>) => () => {
      const r = { description: 'NEFT · LANTERN PICTURES', money_in_minor: 6000000, money_out_minor: 0, currency: 'INR', ...over };
      return sql`insert into bank_statement_lines (org_id, line_on, description, money_in_minor, money_out_minor, currency, created_by)
        values (${ORG}, '2026-12-04', ${r.description as string}, ${r.money_in_minor as number}, ${r.money_out_minor as number}, ${r.currency as string}, ${userId})
        returning id`;
    };
    const [made] = await stmt({})();
    await expect(stmt({ money_in_minor: 0, money_out_minor: 35400 })()).resolves.toBeDefined();
    await expectCheckViolation('bank_statement_lines_description_usable', stmt({ description: ' ' }));
    await expectCheckViolation('bank_statement_lines_one_way', stmt({ money_in_minor: 100, money_out_minor: 100 }));
    await expectCheckViolation('bank_statement_lines_one_way', stmt({ money_in_minor: 0, money_out_minor: 0 }));
    await expectCheckViolation('bank_statement_lines_currency_shape', stmt({ currency: 'Rs' }));

    const pay = (amount: number) => () => sql`insert into bill_payments (org_id, document_id, amount_minor, paid_on, bank_line_id, created_by)
      values (${ORG}, ${documentId}, ${amount}, '2026-12-04', ${(made as { id?: string } | undefined)?.id ?? null}, ${userId})`;
    await expectCheckViolation('bill_payments_amount_positive', pay(0));
    await expect(pay(6000000)()).resolves.toBeDefined();
  });

  it("his Add Expense: his categories and modes join 0134's, and his new fields are refused by name", async () => {
    const expense = (over: Record<string, unknown>) => () => {
      const r = { category: 'Travel', paid_by: 'Bank Transfer', production_house_id: null, vendor_id: null, gstin: null, department: null,
        expense_type: null, gst_rate: null, ...over };
      return sql`
        insert into cash_expenses (org_id, spent_on, spent_at, vendor_name, category, amount_minor, currency, paid_by, production_house_id, vendor_id,
          gstin, department, expense_type, gst_rate, voucher_id, created_by)
        values (${ORG}, '2026-12-06', '14:30', 'Taxi to the fitting', ${r.category as string}, 120000, 'INR', ${r.paid_by as string},
          ${r.production_house_id as string | null}, ${r.vendor_id as string | null}, ${r.gstin as string | null}, ${r.department as string | null},
          ${r.expense_type as string | null}, ${r.gst_rate as string | null}, ${voucherId}, ${userId})`;
    };
    await expect(expense({ vendor_id: vendorId, gstin: '27AAHFM2345R1Z6', department: 'Wardrobe', expense_type: 'Fitting runs', gst_rate: '18' })()).resolves.toBeDefined();
    await expect(expense({ category: 'Miscellaneous', paid_by: 'Cheque' })()).resolves.toBeDefined();
    await expect(expense({ category: 'Fabric', paid_by: 'Other' })()).resolves.toBeDefined();
    await expectCheckViolation('cash_expenses_category_valid', expense({ category: 'Catering' }));
    await expectCheckViolation('cash_expenses_paid_by_valid', expense({ paid_by: 'Crypto' }));
    await expectCheckViolation('cash_expenses_party_is_one', expense({ production_house_id: houseId, vendor_id: vendorId }));
    await expectCheckViolation('cash_expenses_gstin_shape', expense({ gstin: 'GSTIN' }));
    await expectCheckViolation('cash_expenses_extra_usable', expense({ department: ' ' }));
    await expectCheckViolation('cash_expenses_extra_usable', expense({ expense_type: '' }));
    await expectCheckViolation('cash_expenses_gst_rate_valid', expense({ gst_rate: '-1' }));
  });

  it("a voucher made from his expense takes his modes", async () => {
    const voucher = (mode: string) => () => sql`
      insert into cash_vouchers (org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, created_by)
      values (${ORG}, '2026-12-06', 'Courier', 50000, 'INR', ${mode}, 'From an expense', ${userId})`;
    await expect(voucher('Other')()).resolves.toBeDefined();
    await expectCheckViolation('cash_vouchers_pay_mode_valid', voucher('Bank Transfer'));
  });
});

describe('Design Studio (0135): every CHECK refuses its bad row, by name', () => {
  let performerId = '';
  let clientId = '';
  beforeAll(async () => {
    const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Pin Order Actor', ${userId}::uuid) returning id`;
    performerId = p?.id ?? '';
    const [c] = await sql<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'Pin Order Client', ${userId}::uuid) returning id`;
    clientId = c?.id ?? '';
  });

  const order = (row: { character?: string | null; performer?: string | null; client?: string | null; pins?: string }) => () => sql`
    insert into m2m_pin_orders (org_id, character_id, performer_id, personal_client_id, pin_ids, updated_by)
    values (${ORG}, ${row.character ?? null}, ${row.performer ?? null}, ${row.client ?? null},
            ${row.pins ?? '{}'}::uuid[], ${userId}::uuid)`;
  const uuids = (n: number): string => `{${Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`).join(',')}}`;

  it('accepts one person with their pins in order', async () => {
    await expect(order({ client: clientId, pins: uuids(3) })()).resolves.toBeDefined();
  });

  it('refuses an order that names no person', async () => {
    await expectCheckViolation('m2m_pin_orders_one_person', order({}));
  });

  it('refuses an order that names two people', async () => {
    await expectCheckViolation('m2m_pin_orders_one_person', order({ character: characterId, performer: performerId }));
  });

  it('refuses a NULL among the pins — a hole in an order is not an identity', async () => {
    await expectCheckViolation('m2m_pin_orders_pins_usable', order({ performer: performerId, pins: '{NULL}' }));
  });

  it('refuses more than 500 pins', async () => {
    await expectCheckViolation('m2m_pin_orders_pins_usable', order({ performer: performerId, pins: uuids(501) }));
  });

  it('keeps one order per person (the partial unique index, by name)', async () => {
    let caught: unknown;
    try { await order({ client: clientId, pins: uuids(1) })(); } catch (error) { caught = error; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'a second order for the same client was ACCEPTED').toBe('23505');
    expect(e?.constraint_name).toBe('m2m_pin_orders_client_once');
  });
});

describe("Courier Partners' Shiprocket connection (0138): every CHECK refuses its bad row, by name", () => {
  const ENC = 'v1:bm9uY2U=:Y2lwaGVy:dGFn';
  let shipmentId = '';
  let otherShipmentId = '';
  beforeAll(async () => {
    const [s] = await sql<{ id: string }[]>`insert into shipments (org_id, project_id, title, from_label, to_label, created_by)
      values (${ORG}, ${projectId}, 'Capes to set', 'Workshop', 'Stage 4', ${userId}::uuid) returning id`;
    shipmentId = s?.id ?? '';
    const [o] = await sql<{ id: string }[]>`insert into shipments (org_id, project_id, title, from_label, to_label, created_by)
      values (${ORG}, ${projectId}, 'Toiles back', 'Stage 4', 'Workshop', ${userId}::uuid) returning id`;
    otherShipmentId = o?.id ?? '';
  });

  type ConnectionRow = { secret?: string | null; session?: string | null; expires?: string | null; hmac?: string | null; status?: string | null };

  /* Each refusal runs in its own transaction, so the one row a studio may hold never blocks the next case. */
  const refusedConnection = (name: string, row: ConnectionRow) =>
    expectCheckViolation(name, () => sql.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG}, true)`;
      await tx`insert into shiprocket_connections (org_id, login_secret_enc, session_token_enc, session_expires_at, updates_token_hmac, status, connected_by)
        values (${ORG}, ${row.secret === undefined ? ENC : row.secret}, ${row.session ?? null}, ${row.expires ?? null}::timestamptz,
                ${row.hmac ?? null}, ${row.status === undefined ? 'active' : row.status}, ${userId}::uuid)`;
      throw new Error('accepted');
    }));

  it('accepts a connection whose secret and token are in the encrypted shape', async () => {
    const held = await sql.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG}, true)`;
      await tx`insert into shiprocket_connections (org_id, login_secret_enc, session_token_enc, session_expires_at, updates_token_hmac, connected_by)
        values (${ORG}, ${ENC}, ${ENC}, now() + interval '9 days', ${'a'.repeat(64)}, ${userId}::uuid)`;
      const [n] = await tx<{ n: number }[]>`select count(*)::int as n from shiprocket_connections where org_id = ${ORG}`;
      await tx`delete from shiprocket_connections where org_id = ${ORG}`;
      return n?.n ?? -1;
    });
    expect(held).toBe(1);
  });

  it('refuses a secret in the clear', async () => {
    await refusedConnection('shiprocket_connections_secret_encrypted', { secret: 'api-user@studio.test:hunter22' });
  });

  it('refuses a token without its expiry, and a token in the clear', async () => {
    await refusedConnection('shiprocket_connections_session_whole', { session: ENC, expires: null });
    await refusedConnection('shiprocket_connections_session_whole', { session: null, expires: '2026-12-01T00:00:00Z' });
    await refusedConnection('shiprocket_connections_session_whole', { session: 'eyJhbGciOi.plain.jwt', expires: '2026-12-01T00:00:00Z' });
  });

  it('refuses an update token kept as anything but a 64-hex HMAC', async () => {
    await refusedConnection('shiprocket_connections_updates_hmac_shape', { hmac: 'the-token-itself' });
  });

  it('refuses a status outside the two', async () => {
    await refusedConnection('shiprocket_connections_status_valid', { status: 'connected' });
  });

  interface Booking {
    order?: number | null; ship?: number | null; awb?: string | null; courier?: string | null; pickup?: string | null; reference?: string | null;
    manifest?: string | null; label?: string | null; code?: number | null; status?: string | null; etd?: string | null; activities?: string | null;
    tracked?: string | null; error?: string | null; step?: string | null; errorAt?: string | null; shipment?: string;
  }
  const booking = (row: Booking) => () => sql`
    insert into shiprocket_bookings (org_id, shipment_id, sr_order_id, sr_shipment_id, awb_code, courier_name, pickup_scheduled_for,
      pickup_reference, manifest_url, label_url, status_code, status_label, etd, activities, tracked_at, last_error, last_error_step,
      last_error_at, booked_by)
    values (${ORG}, ${row.shipment ?? otherShipmentId}, ${row.order ?? null}, ${row.ship ?? null}, ${row.awb ?? null}, ${row.courier ?? null},
      ${row.pickup ?? null}, ${row.reference ?? null}, ${row.manifest ?? null}, ${row.label ?? null}, ${row.code ?? null},
      ${row.status ?? null}, ${row.etd ?? null}, (${row.activities ?? null}::text)::jsonb, ${row.tracked ?? null}::timestamptz,
      ${row.error ?? null}, ${row.step ?? null}, ${row.errorAt ?? null}::timestamptz, ${userId}::uuid)`;
  const booked = { order: 101, ship: 201, awb: 'AWB1001' };

  it('accepts a whole booking: ids, AWB, courier, pickup, label, tracking', async () => {
    await expect(booking({
      ...booked, shipment: shipmentId, courier: 'Test Courier Surface', pickup: '2026-11-24 12:00:00', reference: 'Reference No: 1',
      manifest: 'https://example.test/manifest.pdf', label: 'https://example.test/label.pdf', code: 18, status: 'IN TRANSIT',
      etd: '2026-11-27 18:00:00', activities: '[]', tracked: '2026-11-23T10:00:00Z',
    })()).resolves.toBeDefined();
  });

  it('refuses one Shiprocket id without the other', async () => {
    await expectCheckViolation('shiprocket_bookings_ids_whole', booking({ order: 101 }));
    await expectCheckViolation('shiprocket_bookings_ids_whole', booking({ ship: 201 }));
    await expectCheckViolation('shiprocket_bookings_ids_whole', booking({ order: 0, ship: 201 }));
  });

  it('refuses an AWB before there is a Shiprocket shipment, and a malformed one', async () => {
    await expectCheckViolation('shiprocket_bookings_awb_after_order', booking({ awb: 'AWB1002' }));
    await expectCheckViolation('shiprocket_bookings_awb_after_order', booking({ order: 102, ship: 202, awb: 'AWB 10 02' }));
  });

  it('refuses a courier, a pickup, a label or tracking before the AWB', async () => {
    const ordered = { order: 103, ship: 203 };
    await expectCheckViolation('shiprocket_bookings_courier_usable', booking({ ...ordered, courier: 'Test Courier' }));
    await expectCheckViolation('shiprocket_bookings_courier_usable', booking({ order: 104, ship: 204, awb: 'AWB1004', courier: '  ' }));
    await expectCheckViolation('shiprocket_bookings_pickup_usable', booking({ ...ordered, pickup: '2026-11-24 12:00:00' }));
    await expectCheckViolation('shiprocket_bookings_pickup_reference_usable', booking({ ...ordered, reference: 'Reference No: 2' }));
    await expectCheckViolation('shiprocket_bookings_manifest_url_shape', booking({ ...ordered, manifest: 'https://example.test/m.pdf' }));
    await expectCheckViolation('shiprocket_bookings_manifest_url_shape', booking({ order: 105, ship: 205, awb: 'AWB1005', manifest: 'file:///etc/passwd' }));
    await expectCheckViolation('shiprocket_bookings_label_url_shape', booking({ ...ordered, label: 'https://example.test/l.pdf' }));
    await expectCheckViolation('shiprocket_bookings_label_url_shape', booking({ order: 106, ship: 206, awb: 'AWB1006', label: 'javascript:alert(1)' }));
    await expectCheckViolation('shiprocket_bookings_status_code_range', booking({ ...ordered, code: 7 }));
    await expectCheckViolation('shiprocket_bookings_status_code_range', booking({ order: 107, ship: 207, awb: 'AWB1007', code: 1000 }));
    await expectCheckViolation('shiprocket_bookings_status_label_usable', booking({ ...ordered, status: 'DELIVERED' }));
    await expectCheckViolation('shiprocket_bookings_etd_usable', booking({ ...ordered, etd: '2026-11-27 18:00:00' }));
    await expectCheckViolation('shiprocket_bookings_activities_array', booking({ ...ordered, activities: '[]' }));
    await expectCheckViolation('shiprocket_bookings_activities_array', booking({ order: 108, ship: 208, awb: 'AWB1008', activities: '{"date":"x"}' }));
    await expectCheckViolation('shiprocket_bookings_tracked_after_awb', booking({ ...ordered, tracked: '2026-11-23T10:00:00Z' }));
  });

  it('refuses a refusal that is not whole: no words, no step, no time, or a step that is not one of the four', async () => {
    const at = '2026-11-23T10:00:00Z';
    await expectCheckViolation('shiprocket_bookings_error_whole', booking({ error: 'Oops! Invalid Data.', step: null, errorAt: at }));
    await expectCheckViolation('shiprocket_bookings_error_whole', booking({ error: 'Oops! Invalid Data.', step: 'book', errorAt: null }));
    await expectCheckViolation('shiprocket_bookings_error_whole', booking({ error: null, step: 'book', errorAt: at }));
    await expectCheckViolation('shiprocket_bookings_error_whole', booking({ error: '   ', step: 'book', errorAt: at }));
    await expectCheckViolation('shiprocket_bookings_error_whole', booking({ error: 'Oops!', step: 'cancel', errorAt: at }));
  });

  it('keeps one booking per shipment, and one AWB per studio (the unique constraints, by name)', async () => {
    const unique = async (name: string, run: () => Promise<unknown>) => {
      let caught: unknown;
      try { await run(); } catch (error) { caught = error; }
      const e = caught as { code?: string; constraint_name?: string } | undefined;
      expect(e?.code, `${name}: the duplicate was ACCEPTED`).toBe('23505');
      expect(e?.constraint_name).toBe(name);
    };
    await unique('shiprocket_bookings_shipment_once', booking({ shipment: shipmentId, order: 109, ship: 209 }));
    await unique('shiprocket_bookings_awb_once', booking({ ...booked, order: 110, ship: 210 }));
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 0139 — an assignment's working draft, its scenes and the costume plan
 * (the students section as preview36 draws it)
 * ──────────────────────────────────────────────────────────────────────────*/

describe("an assignment's draft and plan (0139): every CHECK refuses its bad row, by name", () => {
  const KEY = `s:${'a'.repeat(32)}:0`;
  let assignmentId = '';
  let studentId = '';
  beforeAll(async () => {
    const [a] = await sql<{ id: string }[]>`insert into assignments (org_id, title, created_by) values (${ORG}, 'Draft and plan', ${userId}) returning id`;
    assignmentId = a?.id ?? '';
    const [u] = await sql<{ id: string }[]>`insert into users (email) values (${`drafter-${assignmentId}@test.example`}) returning id`;
    studentId = u?.id ?? '';
  });

  it('a draft: lines are a bounded array, and the parse is whole or absent', async () => {
    const draft = (lines: string, scenes: string | null, parsedAt: string | null, version: string | null) => () => sql`
      insert into assignment_drafts (org_id, assignment_id, student_id, lines, scenes, parsed_at, parser_version)
      values (${ORG}, ${assignmentId}, ${studentId}, ${lines}::text::jsonb, ${scenes}::text::jsonb, ${parsedAt}, ${version})`;
    // Through text: postgres.js sends a JS string bound to a jsonb parameter as a JSON STRING, so `'[]'` would never be an array.
    const now = '2026-11-23T10:00:00Z';
    await expectCheckViolation('assignment_drafts_lines_array', draft('{}', null, null, null));
    await expectCheckViolation('assignment_drafts_lines_bounded', draft(JSON.stringify([{ type: 'action', text: 'x'.repeat(400_001) }]), null, null, null));
    // Scenes with no date or version: the NULL arm must not let a half-parse through.
    await expectCheckViolation('assignment_drafts_parse_is_whole', draft('[]', '[]', null, null));
    await expectCheckViolation('assignment_drafts_parse_is_whole', draft('[]', null, now, '0.6.0'));
    await expectCheckViolation('assignment_drafts_parse_is_whole', draft('[]', '{}', now, '0.6.0'));
    await expectCheckViolation('assignment_drafts_parse_is_whole', draft('[]', '[]', now, ' '));
    await expect(sql.begin(async (tx) => {
      await tx`insert into assignment_drafts (org_id, assignment_id, student_id, lines, scenes, parsed_at, parser_version)
        values (${ORG}, ${assignmentId}, ${studentId}, '[]'::jsonb, '[]'::jsonb, ${now}, '0.6.0')`;
      throw new Error('rolled back on purpose');
    })).rejects.toThrow('rolled back on purpose');
  });

  it('a scene plan: the key is a slug identity, the plan usable text', async () => {
    const plan = (key: string, text: string | null) => () => sql`
      insert into assignment_scene_plans (org_id, assignment_id, student_id, scene_key, plan) values (${ORG}, ${assignmentId}, ${studentId}, ${key}, ${text})`;
    await expectCheckViolation('assignment_scene_plans_key_is_slug_identity', plan('p:0123456789abcdef0123456789abcdef', null));
    await expectCheckViolation('assignment_scene_plans_key_is_slug_identity', plan(`s:${'a'.repeat(32)}`, null));
    await expectCheckViolation('assignment_scene_plans_plan_usable', plan(KEY, ' '));
    await expectCheckViolation('assignment_scene_plans_plan_usable', plan(KEY, 'x'.repeat(4001)));
  });

  it('a character plan: a named character, 0 to 99 changes, usable garments and idea', async () => {
    const row = (over: Record<string, unknown>) => () => {
      const r = { key: KEY, character: 'VESNA', changes: 1, garments: null, idea: null, ...over };
      return sql`insert into assignment_character_plans (org_id, assignment_id, student_id, scene_key, character, changes, garments, idea)
        values (${ORG}, ${assignmentId}, ${studentId}, ${r.key as string}, ${r.character as string}, ${r.changes as number},
          ${r.garments as string | null}, ${r.idea as string | null})`;
    };
    await expectCheckViolation('assignment_character_plans_key_is_slug_identity', row({ key: 'uuid-shaped-key' }));
    await expectCheckViolation('assignment_character_plans_character_usable', row({ character: '  ' }));
    await expectCheckViolation('assignment_character_plans_changes_range', row({ changes: -1 }));
    await expectCheckViolation('assignment_character_plans_changes_range', row({ changes: 100 }));
    await expectCheckViolation('assignment_character_plans_garments_usable', row({ garments: '' }));
    await expectCheckViolation('assignment_character_plans_idea_usable', row({ idea: ' ' }));
  });
});

/*
 * 0141 — Made to Measure and reference boards as the teacher drew them. Each
 * CHECK is watched refusing the one row it exists to refuse, by name, from a
 * base row that is accepted on its own.
 */
describe('Made to Measure and reference boards (0141): every CHECK refuses its bad row, by name', () => {
  const ids = { file: '', board: '' };
  let n = 0;
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const client = async (): Promise<string> => {
    n += 1;
    const [c] = await sql<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, ${`Fitting Client ${n}`}, ${userId}) returning id`;
    return c?.id ?? '';
  };
  beforeAll(async () => {
    const sha = 'ab'.repeat(32);
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'swatch.png', ${userId}) returning id`;
    ids.file = f?.id ?? '';
    const [b] = await sql<{ id: string }[]>`insert into reference_boards (org_id, name, created_by) values (${ORG}, 'Day wear', ${userId}) returning id`;
    ids.board = b?.id ?? '';
  });
  const profile = async (over: Record<string, unknown>) => insert('made_to_measure_profiles', {
    client_id: await client(), unit: 'cm', garments_top: [], garments_bottom: [], custom_top: [], custom_bottom: [], advance_pct: 50, created_by: userId, ...over,
  });
  const item = (over: Record<string, unknown>) => insert('reference_board_items', {
    board_id: ids.board, kind: 'image', file_id: ids.file, category: 'costume', points: J([]),
    brightness: 100, contrast: 100, saturation: 100, grayscale: false, created_by: userId, ...over,
  });
  const PIN = { kind: 'pin', file_id: null, pin_url: 'https://pin.it/a1b2', pin_consented_at: new Date() };

  it('a client profile: valid as written, and each CHECK refuses its own bad row', async () => {
    await expect((await profile({ gender: 'female', role: 'Lead · Film', top_chest_cm: 96, fit: 'relaxed', fabric_inr: 9000 }))()).resolves.toBeDefined();
    await expectCheckViolation('made_to_measure_profiles_gender_valid', await profile({ gender: 'other' }));
    await expectCheckViolation('made_to_measure_profiles_role_usable', await profile({ role: ' ' }));
    await expectCheckViolation('made_to_measure_profiles_unit_valid', await profile({ unit: 'mm' }));
    await expectCheckViolation('made_to_measure_profiles_garments_bounded', await profile({ garments_top: ['Shirt', null] }));
    await expectCheckViolation('made_to_measure_profiles_garments_bounded', await profile({ custom_bottom: Array.from({ length: 41 }, (_, i) => `G${i}`) }));
    await expectCheckViolation('made_to_measure_profiles_measurements_range', await profile({ top_chest_cm: 0 }));
    await expectCheckViolation('made_to_measure_profiles_measurements_range', await profile({ bottom_rise_cm: 300 }));
    await expectCheckViolation('made_to_measure_profiles_advance_range', await profile({ advance_pct: 101 }));
    await expectCheckViolation('made_to_measure_profiles_money_range', await profile({ fabric_inr: -1 }));
    await expectCheckViolation('made_to_measure_profiles_fit_valid', await profile({ fit: 'Slim' }));
    await expectCheckViolation('made_to_measure_profiles_brief_usable', await profile({ notes: ' ' }));
  });

  it('a client reference: a caption is words or nothing, and one picture is a client’s reference once', async () => {
    const c = await client();
    await expect(insert('made_to_measure_refs', { client_id: c, file_id: ids.file, caption: null, created_by: userId })()).resolves.toBeDefined();
    let caught: { code?: string; constraint_name?: string } | undefined;
    try {
      await insert('made_to_measure_refs', { client_id: c, file_id: ids.file, caption: 'Again', created_by: userId })();
    } catch (error) {
      caught = error as { code?: string; constraint_name?: string };
    }
    expect(caught?.code, 'the same picture was ACCEPTED twice for one client').toBe('23505');
    expect(caught?.constraint_name).toBe('made_to_measure_refs_once');
    await expectCheckViolation('made_to_measure_refs_caption_usable', insert('made_to_measure_refs', { client_id: await client(), file_id: ids.file, caption: ' ', created_by: userId }));
  });

  it('a reference board: a name of up to 60 characters, and tags that are words or nothing', async () => {
    await expect(insert('reference_boards', { name: 'Lead — palette', project_label: 'Feature', movie: null, scene: 'Scene 4', created_by: userId })()).resolves.toBeDefined();
    await expectCheckViolation('reference_boards_name_usable', insert('reference_boards', { name: ' ', created_by: userId }));
    await expectCheckViolation('reference_boards_name_usable', insert('reference_boards', { name: 'x'.repeat(61), created_by: userId }));
    await expectCheckViolation('reference_boards_tags_usable', insert('reference_boards', { name: 'Ok', movie: ' ', created_by: userId }));
  });

  it('a board item: a picture has its file, a pin its link and consent, and the rest is in range', async () => {
    await expect(item({})()).resolves.toBeDefined();
    // A pin may wait for its picture.
    await expect(item({ ...PIN })()).resolves.toBeDefined();
    await expectCheckViolation('reference_board_items_kind_valid', item({ kind: 'video' }));
    await expectCheckViolation('reference_board_items_image_has_file', item({ file_id: null }));
    await expectCheckViolation('reference_board_items_pin_link_iff', item({ pin_url: 'https://pin.it/a1b2' }));
    await expectCheckViolation('reference_board_items_pin_consent_iff', item({ ...PIN, pin_consented_at: null }));
    await expectCheckViolation('reference_board_items_pin_url_shape', item({ ...PIN, pin_url: 'https://elsewhere.example/pin/1' }));
    await expectCheckViolation('reference_board_items_category_valid', item({ category: 'Costume' }));
    await expectCheckViolation('reference_board_items_text_usable', item({ caption: '' }));
    await expectCheckViolation('reference_board_items_points_shape', item({ points: J({ x: 1 }) }));
    await expectCheckViolation('reference_board_items_points_shape', item({ points: J(Array.from({ length: 31 }, () => ({ x: 1, y: 1, note: '' }))) }));
    await expectCheckViolation('reference_board_items_look_range', item({ brightness: 151 }));
    await expectCheckViolation('reference_board_items_look_range', item({ saturation: 201 }));
  });
});

/*
 * 0142 — the Measurement Library as the teacher drew it. The eight new
 * measurements join the nonnegative CHECK on both tables, and each new CHECK
 * is watched refusing its own bad row, by name.
 */
describe('the Measurement Library (0142): every CHECK refuses its bad row, by name', () => {
  const ids = { character: '', performer: '', client: '' };
  let n = 0;
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { org_id: ORG, ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const freshCharacter = async (): Promise<string> => {
    n += 1;
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${projectId}, ${`SIZED ${n}`}, ${`Sized ${n}`}) returning id`;
    return c?.id ?? '';
  };
  beforeAll(async () => {
    ids.character = await freshCharacter();
    const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Sized Performer', ${userId}) returning id`;
    ids.performer = p?.id ?? '';
    const [c] = await sql<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'Sized Client', ${userId}) returning id`;
    ids.client = c?.id ?? '';
  });
  const profile = (over: Record<string, unknown>) => insert('size_profiles', { groups: [], group_notes: J({}), created_by: userId, ...over });
  const set = (over: Record<string, unknown>) => insert('measurement_sets', {
    performer_id: ids.performer, project_label: 'Feature', measurements: J({}), group_notes: J({}), created_by: userId, ...over,
  });

  it('the eight new measurements are kept, and none may be negative, on either table', async () => {
    const c = await freshCharacter();
    await expect(insert('character_measurements', { project_id: projectId, character_id: c, body_length_cm: 168, trouser_length_cm: 101.5 })()).resolves.toBeDefined();
    await expectCheckViolation('character_measurements_nonnegative', insert('character_measurements', { project_id: projectId, character_id: await freshCharacter(), crotch_depth_cm: -1 }));
    await expect(insert('performer_measurements', { performer_id: ids.performer, preferred_unit: 'cm', elbow_cm: 27, updated_by: userId })()).resolves.toBeDefined();
    const [p2] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Second Sized', ${userId}) returning id`;
    await expectCheckViolation('performer_measurements_nonnegative', insert('performer_measurements', { performer_id: p2?.id ?? '', preferred_unit: 'cm', armhole_cm: -0.5, updated_by: userId }));
  });

  it('a size profile belongs to exactly one person, and its words, groups and notes are in shape', async () => {
    await expect(profile({ character_id: ids.character, role: 'Lead', gender: 'female', groups: ['Principal cast'], phone: '+91 98100 00000', city: 'Mumbai', group_notes: J({ Body: 'Stands tall' }) })()).resolves.toBeDefined();
    await expectCheckViolation('size_profiles_one_subject', profile({}));
    await expectCheckViolation('size_profiles_one_subject', profile({ performer_id: ids.performer, personal_client_id: ids.client }));
    await expectCheckViolation('size_profiles_gender_valid', profile({ performer_id: ids.performer, gender: 'Women' }));
    await expectCheckViolation('size_profiles_text_usable', profile({ performer_id: ids.performer, city: ' ' }));
    await expectCheckViolation('size_profiles_groups_bounded', profile({ performer_id: ids.performer, groups: ['Coat', null] }));
    await expectCheckViolation('size_profiles_groups_bounded', profile({ performer_id: ids.performer, groups: Array.from({ length: 13 }, (_, i) => `G${i}`) }));
    await expectCheckViolation('size_profiles_group_notes_object', profile({ performer_id: ids.performer, group_notes: J(['Body']) }));
  });

  it('a measurement set belongs to exactly one person, is named by its project, and keeps JSON objects', async () => {
    await expect(set({ movie: 'Act One', scene: 'Scene 14, ballroom', measurements: J({ chest: 96 }) })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_sets_one_subject', set({ performer_id: null }));
    await expectCheckViolation('measurement_sets_labels_usable', set({ project_label: ' ' }));
    await expectCheckViolation('measurement_sets_labels_usable', set({ scene: '' }));
    await expectCheckViolation('measurement_sets_json_objects', set({ measurements: J([96]) }));
  });

  it('a size chart is women’s or men’s and holds one to twelve rows; a training video is a YouTube id', async () => {
    await expect(insert('size_charts', { gender: 'female', rows: J([['XS', '34', '6', '2', '32']]), updated_by: userId })()).resolves.toBeDefined();
    await expectCheckViolation('size_charts_gender_valid', insert('size_charts', { gender: 'child', rows: J([['XS']]), updated_by: userId }));
    await expectCheckViolation('size_charts_rows_shape', insert('size_charts', { gender: 'male', rows: J([]), updated_by: userId }));
    await expectCheckViolation('size_charts_rows_shape', insert('size_charts', { gender: 'male', rows: J({ XS: 1 }), updated_by: userId }));
    await expect(insert('measurement_library_settings', { training_video_id: 'dQw4w9WgXcQ', updated_by: userId })()).resolves.toBeDefined();
    await expectCheckViolation('measurement_library_settings_video_shape', insert('measurement_library_settings', { training_video_id: 'https://youtu.be/x', updated_by: userId }));
  });
});

/*
 * 0143 — the teacher's Community: freelancers' own portfolios, the requests and
 * reviews studios send them. Each CHECK is watched refusing its own bad row, by name.
 */
describe('the Community (0143): every CHECK refuses its bad row, by name', () => {
  const OTHER = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
  const ids = { portfolio: '', file: '', published: '' };
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const portfolio = (over: Record<string, unknown>) => insert('freelancer_portfolios', {
    org_id: ORG, user_id: userId, name: 'Vesna Petrovic', role: 'Costume Illustrator', category: 'illustration', updated_by: userId, ...over,
  });
  const work = (over: Record<string, unknown>) => insert('portfolio_works', {
    org_id: ORG, portfolio_id: ids.portfolio, file_id: ids.file, title: 'Ball gown', created_by: userId, ...over,
  });
  const request = (over: Record<string, unknown>) => insert('portfolio_requests', {
    poster_org_id: ORG, requester_org_id: OTHER, requester_user_id: userId, requester_name: 'Asha', freelancer_name: 'Vesna',
    kind: 'message', message: 'Are you free in March?', ...over,
  });
  const review = (over: Record<string, unknown>) => insert('portfolio_reviews', {
    public_portfolio_id: ids.published, poster_org_id: ORG, reviewer_org_id: OTHER, reviewer_user_id: userId, reviewer_name: 'Asha', stars: 5, ...over,
  });
  beforeAll(async () => {
    await sql`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Other Studio') on conflict do nothing`;
    const [p] = await sql<{ id: string }[]>`insert into freelancer_portfolios (org_id, user_id, name, role, category, city, caption, years, rate_text, rate_per,
        instagram, tags, skills, jobs, showreel_id, email, updated_by)
      values (${ORG}, ${userId}, 'Vesna Petrovic', 'Costume Illustrator', 'illustration', 'Mumbai', 'Period croquis and colour keys.', 9, '₹3,500', '/ design',
        'vesna.draws', ${['Croquis']}, ${sql.json([{ name: 'Gouache', level: 80 }])}, ${sql.json([{ title: 'A feature', detail: 'Feature · 2025' }])},
        'dQw4w9WgXcQ', 'vesna@studio.test', ${userId})
      on conflict (user_id) do update set name = excluded.name returning id`;
    ids.portfolio = p?.id ?? '';
    const sha = 'f'.repeat(63) + '3';
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'w.png', ${userId}) returning id`;
    ids.file = f?.id ?? '';
    const [pub] = await sql<{ id: string }[]>`insert into public_portfolios (portfolio_id, poster_org_id, user_id, name, role, category, available, email_verified, is_sample)
      values (${ids.portfolio}, ${ORG}, ${userId}, 'Vesna Petrovic', 'Costume Illustrator', 'illustration', true, false, false) returning id`;
    ids.published = pub?.id ?? '';
  });

  it('a portfolio is a named freelancer in one of six crafts, with its words, numbers, links and lists in shape', async () => {
    expect(ids.portfolio).not.toBe('');
    await expectCheckViolation('freelancer_portfolios_name_usable', portfolio({ name: ' ' }));
    await expectCheckViolation('freelancer_portfolios_role_usable', portfolio({ role: '' }));
    await expectCheckViolation('freelancer_portfolios_category_valid', portfolio({ category: 'juggling' }));
    await expectCheckViolation('freelancer_portfolios_text_usable', portfolio({ city: ' ' }));
    await expectCheckViolation('freelancer_portfolios_text_usable', portfolio({ caption: 'x'.repeat(161) }));
    await expectCheckViolation('freelancer_portfolios_years_range', portfolio({ years: -1 }));
    await expectCheckViolation('freelancer_portfolios_instagram_shape', portfolio({ instagram: '@vesna draws' }));
    await expectCheckViolation('freelancer_portfolios_email_shape', portfolio({ email: 'not-an-email' }));
    await expectCheckViolation('freelancer_portfolios_videos_shape', portfolio({ showreel_id: 'https://youtu.be/dQw4w9WgXcQ' }));
    await expectCheckViolation('freelancer_portfolios_lists_bounded', portfolio({ tags: Array.from({ length: 9 }, (_, i) => `t${i}`) }));
    await expectCheckViolation('freelancer_portfolios_json_arrays', portfolio({ skills: J({ Gouache: 80 }) }));
    await expectCheckViolation('freelancer_portfolios_json_arrays', portfolio({ jobs: J(Array.from({ length: 9 }, (_, i) => ({ title: `j${i}` }))) }));
  });

  it('a work is titled, its tag is words, and its place is 0 to 99', async () => {
    await expect(work({ tag: 'Croquis', position: 0 })()).resolves.toBeDefined();
    await expectCheckViolation('portfolio_works_title_usable', work({ title: ' ' }));
    await expectCheckViolation('portfolio_works_tag_usable', work({ tag: '' }));
    await expectCheckViolation('portfolio_works_position_range', work({ position: 100 }));
  });

  it('a request is a hire naming its production or a message saying something, from another studio, in shape', async () => {
    await expect(request({})()).resolves.toBeDefined();
    await expect(request({ kind: 'hire', production: 'A feature', message: null, budget: 'Open to quote', scope: 'One character', needed_from: '2026-12-01', deadline: '2026-12-20' })()).resolves.toBeDefined();
    await expectCheckViolation('portfolio_requests_kind_valid', request({ kind: 'offer' }));
    await expectCheckViolation('portfolio_requests_status_valid', request({ status: 'maybe' }));
    await expectCheckViolation('portfolio_requests_not_own', request({ requester_org_id: ORG }));
    await expectCheckViolation('portfolio_requests_hire_has_production', request({ kind: 'hire', production: null }));
    await expectCheckViolation('portfolio_requests_hire_has_production', request({ kind: 'hire', production: ' ' }));
    await expectCheckViolation('portfolio_requests_message_has_words', request({ message: null }));
    await expectCheckViolation('portfolio_requests_message_has_words', request({ message: '  ' }));
    await expectCheckViolation('portfolio_requests_text_usable', request({ scene: 'x'.repeat(121) }));
    await expectCheckViolation('portfolio_requests_budget_valid', request({ budget: 'A lot' }));
    await expectCheckViolation('portfolio_requests_scope_valid', request({ scope: 'Everything' }));
    await expectCheckViolation('portfolio_requests_dates_ordered', request({ needed_from: '2026-12-20', deadline: '2026-12-01' }));
  });

  it('a review is one to five stars, and its words are words', async () => {
    await expectCheckViolation('portfolio_reviews_stars_range', review({ stars: 6 }));
    await expectCheckViolation('portfolio_reviews_stars_range', review({ stars: 0 }));
    await expectCheckViolation('portfolio_reviews_body_usable', review({ body: ' ' }));
    await expect(review({ body: 'Twelve croquis, on time.' })()).resolves.toBeDefined();
  });
});

/*
 * 0144 — the folder card's five more measurements join the nonnegative CHECK on
 * both tables, watched refusing a negative one, by name.
 */
describe('the Measurement Library folder card (0144): five more measurements, none negative', () => {
  it('high point shoulder to ankle, high and low waist, neck depth and half crotch are kept, and none may be negative, on either table', async () => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${projectId}, 'FOLDER ONE', 'Folder One') returning id`;
    const [c2] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${projectId}, 'FOLDER TWO', 'Folder Two') returning id`;
    await expect(sql`insert into character_measurements (org_id, project_id, character_id, shoulder_to_ankle_cm, high_waist_cm, low_waist_cm, neck_depth_cm, half_crotch_cm)
      values (${ORG}, ${projectId}, ${c?.id ?? ''}, 137, 66, 74.5, 7, 33)`).resolves.toBeDefined();
    await expectCheckViolation('character_measurements_nonnegative', () => sql`insert into character_measurements (org_id, project_id, character_id, neck_depth_cm)
      values (${ORG}, ${projectId}, ${c2?.id ?? ''}, -1)`);
    const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Folder Performer', ${userId}) returning id`;
    await expectCheckViolation('performer_measurements_nonnegative', () => sql`insert into performer_measurements (performer_id, org_id, preferred_unit, half_crotch_cm, updated_by)
      values (${p?.id ?? ''}, ${ORG}, 'cm', -0.5, ${userId})`);
  });
});

/*
 * 0145 — THE BUDGET WORKSPACE. Each CHECK watched refusing the row it exists to
 * refuse, by name; each NULL hole a careless form would open, tested directly.
 */
describe('the budget workspace (0145): what the teacher\'s Budgeting holds', () => {
  const CHANGE = 'c:THE CAPTAIN:p:0123456789abcdef0123456789abcdef';
  const settings = (over: Record<string, unknown> = {}) => async () => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Budget settings') returning id`;
    const r = { price_tier: null, savings_goal_bps: null, start_month: null, months: null, phase_bps: [] as number[],
      alloc_costumes_bps: null, ...over };
    return sql`insert into budget_settings (project_id, org_id, price_tier, savings_goal_bps, start_month, months, phase_bps, alloc_costumes_bps, updated_by)
      values (${p?.id ?? ''}, ${ORG}, ${r.price_tier as string | null}, ${r.savings_goal_bps as number | null},
        ${r.start_month as string | null}, ${r.months as number | null}, ${sql.array(r.phase_bps as number[])}::integer[],
        ${r.alloc_costumes_bps as number | null}, ${userId})`;
  };
  it('keeps a production with nothing set: every setting NULL until a person sets it', async () => {
    await expect(settings()()).resolves.toBeDefined();
  });
  it('refuses a tier that is not Economy, Standard or Premium', async () => {
    await expectCheckViolation('budget_settings_price_tier_valid', settings({ price_tier: 'luxury' }));
  });
  it('refuses a savings goal over 100%', async () => {
    await expectCheckViolation('budget_settings_savings_goal_in_range', settings({ savings_goal_bps: 10001 }));
  });
  it('refuses a start that is not the first of a month', async () => {
    await expectCheckViolation('budget_settings_start_is_a_month', settings({ start_month: '2027-01-15' }));
  });
  it('refuses a plan of no months', async () => {
    await expectCheckViolation('budget_settings_months_in_range', settings({ months: 0 }));
  });
  it('refuses a phasing with a NULL month, which ALL() would let through', async () => {
    await expectCheckViolation('budget_settings_phase_usable', () => sql`insert into budget_settings (project_id, org_id, phase_bps, updated_by)
      select id, ${ORG}, array[1000, null, 2000]::integer[], ${userId} from projects where org_id = ${ORG} and title = 'Checks'`);
  });
  it('refuses a negative month in the phasing', async () => {
    await expectCheckViolation('budget_settings_phase_usable', settings({ phase_bps: [5000, -1] }));
  });
  it('refuses an allocation over 100%', async () => {
    await expectCheckViolation('budget_settings_alloc_in_range', settings({ alloc_costumes_bps: 12000 }));
  });
  const overrun = (status: string | null, approved: number | null, approver: string | null, reason: string | null) => async () => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Overrun') returning id`;
    return sql`insert into budget_settings (project_id, org_id, overrun_status, overrun_approved_minor, overrun_approver, overrun_reason, updated_by)
      values (${p?.id ?? ''}, ${ORG}, ${status}, ${approved}, ${approver}, ${reason}, ${userId})`;
  };
  it('keeps an approved overrun with who approved it and why', async () => {
    await expect(overrun('approved', 50000000, 'Line producer', 'Two more period coats in Sc 12')()).resolves.toBeDefined();
  });
  it('refuses an overrun status that is not one of his four', async () => {
    await expectCheckViolation('budget_settings_overrun_status_valid', overrun('waived', null, null, null));
  });
  it('refuses a negative approved extra', async () => {
    await expectCheckViolation('budget_settings_overrun_approved_non_negative', overrun('approved', -1, null, null));
  });
  const money = (currency: string | null, target: number | null, lockedAt: string | null, lockedBy: string | null) => async () => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Settings money') returning id`;
    return sql`insert into budget_settings (project_id, org_id, currency, target_minor, locked_at, locked_by, updated_by)
      values (${p?.id ?? ''}, ${ORG}, ${currency}, ${target}, ${lockedAt}, ${lockedBy}, ${userId})`;
  };
  it('keeps a target in its currency, locked by a person', async () => {
    await expect(money('INR', 400000000, '2026-12-02T10:00:00Z', userId)()).resolves.toBeDefined();
  });
  it('refuses a currency that is not a code, and a negative target', async () => {
    await expectCheckViolation('budget_settings_currency_shape', money('rupees', null, null, null));
    await expectCheckViolation('budget_settings_target_non_negative', money('INR', -1, null, null));
  });
  it('refuses a target with no currency: money is always in one', async () => {
    await expectCheckViolation('budget_settings_target_has_currency', money(null, 100, null, null));
  });
  it('refuses a lock nobody signed, and a signature on no lock', async () => {
    await expectCheckViolation('budget_settings_lock_is_attributed', money(null, null, '2026-12-02T10:00:00Z', null));
    await expectCheckViolation('budget_settings_lock_is_attributed', money(null, null, null, userId));
  });
  it('refuses a blank approver and a blank reason', async () => {
    await expectCheckViolation('budget_settings_overrun_text_usable', overrun('open', null, '  ', null));
    await expectCheckViolation('budget_settings_overrun_text_usable', overrun('open', null, null, ''));
  });

  const garment = (over: Record<string, unknown> = {}) => () => {
    const r = { name: `Coat ${Math.random()}`, kind: 'Outer', currency: 'INR', material_minor: 1400000, pieces: 1, position: 0, ...over };
    return sql`insert into budget_garments (org_id, name, kind, currency, material_minor, tailoring_minor, sourcing_minor, overhead_minor, pieces, position, created_by)
      values (${ORG}, ${r.name as string}, ${r.kind as string}, ${r.currency as string}, ${r.material_minor as number}, 900000, 300000, 100000,
        ${r.pieces as number}, ${r.position as number}, ${userId}) returning id`;
  };
  it('keeps a garment a person priced', async () => {
    await expect(garment()()).resolves.toBeDefined();
  });
  it('refuses a blank garment name', async () => {
    await expectCheckViolation('budget_garments_name_usable', garment({ name: '   ' }));
  });
  it('refuses a blank kind', async () => {
    await expectCheckViolation('budget_garments_kind_usable', garment({ kind: '' }));
  });
  it('refuses a currency that is not a code', async () => {
    await expectCheckViolation('budget_garments_currency_shape', garment({ currency: 'Rs' }));
  });
  it('refuses a negative rate', async () => {
    await expectCheckViolation('budget_garments_rates_non_negative', garment({ material_minor: -1 }));
  });
  it('refuses a garment of no pieces', async () => {
    await expectCheckViolation('budget_garments_pieces_in_range', garment({ pieces: 0 }));
  });
  it('refuses a negative position', async () => {
    await expectCheckViolation('budget_garments_position_non_negative', garment({ position: -1 }));
  });

  const costume = (over: Record<string, unknown> = {}) => () => {
    const r = { change_key: null, character_name: 'SOLDIERS', label: 'Soldier kit (sets)', quantity: 40, scene_keys: ['p:abc123'], ...over };
    return sql`insert into budget_costumes (org_id, project_id, script_id, change_key, character_name, label, quantity, scene_keys, created_by)
      values (${ORG}, ${projectId}, ${scriptId}, ${r.change_key as string | null}, ${r.character_name as string | null},
        ${r.label as string | null}, ${r.quantity as number}, ${sql.array(r.scene_keys as string[])}::text[], ${userId}) returning id`;
  };
  it('keeps a costume a person added for a group, and a garment on one the script derived', async () => {
    await expect(costume()()).resolves.toBeDefined();
    await expect(costume({ change_key: CHANGE, character_name: null, label: null, quantity: 1, scene_keys: [] })()).resolves.toBeDefined();
  });
  it('refuses a costume with neither shape: no change key and no character', async () => {
    await expectCheckViolation('budget_costumes_one_shape', costume({ character_name: null }));
  });
  it('refuses a derived costume that also names its own scenes', async () => {
    await expectCheckViolation('budget_costumes_one_shape', costume({ change_key: CHANGE, character_name: null, scene_keys: ['p:abc'] }));
  });
  it('refuses a change key that is a row id', async () => {
    await expectCheckViolation('budget_costumes_change_key_is_anchored',
      costume({ change_key: '8f14e45f-ceea-467f-a0e6-0123456789ab', character_name: null, scene_keys: [] }));
  });
  it('refuses a blank character or group name', async () => {
    await expectCheckViolation('budget_costumes_character_usable', costume({ character_name: '  ' }));
  });
  it('refuses a blank label', async () => {
    await expectCheckViolation('budget_costumes_label_usable', costume({ label: ' ' }));
  });
  it('refuses a costume of no sets', async () => {
    await expectCheckViolation('budget_costumes_quantity_in_range', costume({ quantity: 0 }));
  });
  it('refuses a scene stored by row id', async () => {
    await expectCheckViolation('budget_costumes_scene_keys_derived', costume({ scene_keys: ['p:abc', '8f14e45f-ceea-467f-a0e6-0123456789ab'] }));
  });
  it('refuses a NULL scene, which array_to_string would skip', async () => {
    await expectCheckViolation('budget_costumes_scene_keys_derived', () => sql`insert into budget_costumes
      (org_id, project_id, script_id, character_name, scene_keys, created_by)
      values (${ORG}, ${projectId}, ${scriptId}, 'CROWD', array['p:abc', null]::text[], ${userId})`);
  });

  it('a line belongs to exactly one costume: the script\'s, or one a person added', async () => {
    const [added] = await costume({ label: 'Crowd sets' })();
    const line = (changeKey: string | null, costumeId: string | null) => () => sql`insert into budget_lines
      (org_id, script_id, change_key, budget_costume_id, category, description, quantity, unit, unit_rate_minor, currency, created_by)
      values (${ORG}, ${scriptId}, ${changeKey}, ${costumeId}, 'material', 'Khaki drill', 40, 'm', 18000, 'INR', ${userId})`;
    await expect(line(null, added?.id ?? '')()).resolves.toBeDefined();
    await expectCheckViolation('budget_lines_change_key_is_anchored', line(null, null));
    await expectCheckViolation('budget_lines_change_key_is_anchored', line(CHANGE, added?.id ?? ''));
  });

  const team = (over: Record<string, unknown> = {}) => () => {
    const r = { role: 'Tailors', head_count: 4, pay: 'month', rate_minor: 2800000, days: null, allocation_bps: 10000, from_month: 2, to_month: 5,
      currency: 'INR', position: 0, ...over };
    return sql`insert into budget_team (org_id, project_id, role, head_count, pay, rate_minor, days, allocation_bps, from_month, to_month, currency, position, created_by)
      values (${ORG}, ${projectId}, ${r.role as string}, ${r.head_count as number}, ${r.pay as string}, ${r.rate_minor as number},
        ${r.days as number | null}, ${r.allocation_bps as number}, ${r.from_month as number}, ${r.to_month as number},
        ${r.currency as string}, ${r.position as number}, ${userId})`;
  };
  it('keeps a monthly role and a day-rate role', async () => {
    await expect(team()()).resolves.toBeDefined();
    await expect(team({ role: 'On-set dressers', pay: 'day', rate_minor: 180000, days: 36 })()).resolves.toBeDefined();
  });
  it('refuses a blank role', async () => {
    await expectCheckViolation('budget_team_role_usable', team({ role: '' }));
  });
  it('refuses a role of nobody', async () => {
    await expectCheckViolation('budget_team_head_count_in_range', team({ head_count: 0 }));
  });
  it('refuses a day rate with no days, which would cost nothing and look complete', async () => {
    await expectCheckViolation('budget_team_pay_shape', team({ pay: 'day', days: null }));
  });
  it('refuses days on a monthly role', async () => {
    await expectCheckViolation('budget_team_pay_shape', team({ days: 10 }));
  });
  it('refuses a negative rate', async () => {
    await expectCheckViolation('budget_team_rate_non_negative', team({ rate_minor: -1 }));
  });
  it('refuses an allocation over 100%', async () => {
    await expectCheckViolation('budget_team_allocation_in_range', team({ allocation_bps: 10001 }));
  });
  it('refuses months that end before they start', async () => {
    await expectCheckViolation('budget_team_months_ordered', team({ from_month: 4, to_month: 2 }));
  });
  it('refuses a currency that is not a code', async () => {
    await expectCheckViolation('budget_team_currency_shape', team({ currency: 'rupees' }));
  });
  it('refuses a negative position', async () => {
    await expectCheckViolation('budget_team_position_non_negative', team({ position: -1 }));
  });

  const misc = (over: Record<string, unknown> = {}) => () => {
    const r = { month: 2, category: 'courier', description: 'Period boots by courier', vendor: null, amount_minor: 480000, currency: 'INR', ...over };
    return sql`insert into budget_misc (org_id, project_id, month, category, description, vendor, amount_minor, currency, created_by)
      values (${ORG}, ${projectId}, ${r.month as number}, ${r.category as string}, ${r.description as string}, ${r.vendor as string | null},
        ${r.amount_minor as number}, ${r.currency as string}, ${userId})`;
  };
  it('keeps a month\'s courier', async () => {
    await expect(misc()()).resolves.toBeDefined();
  });
  it('refuses month zero', async () => {
    await expectCheckViolation('budget_misc_month_in_range', misc({ month: 0 }));
  });
  it('refuses a category that is not one of his eight', async () => {
    await expectCheckViolation('budget_misc_category_valid', misc({ category: 'catering' }));
  });
  it('refuses a blank description', async () => {
    await expectCheckViolation('budget_misc_description_usable', misc({ description: ' ' }));
  });
  it('refuses a blank vendor', async () => {
    await expectCheckViolation('budget_misc_vendor_usable', misc({ vendor: '  ' }));
  });
  it('refuses a negative amount', async () => {
    await expectCheckViolation('budget_misc_amount_non_negative', misc({ amount_minor: -5 }));
  });
  it('refuses a currency that is not a code', async () => {
    await expectCheckViolation('budget_misc_currency_shape', misc({ currency: 'inr' }));
  });

  const lever = (over: Record<string, unknown> = {}) => () => {
    const r = { name: 'Bulk fabric purchase', applies_to: 'material', saving_bps: 800, position: 0, ...over };
    return sql`insert into budget_levers (org_id, project_id, name, applies_to, saving_bps, position, created_by)
      values (${ORG}, ${projectId}, ${r.name as string}, ${r.applies_to as string}, ${r.saving_bps as number}, ${r.position as number}, ${userId})`;
  };
  it('keeps a lever, off until a person turns it on', async () => {
    await expect(lever()()).resolves.toBeDefined();
  });
  it('refuses a blank lever', async () => {
    await expectCheckViolation('budget_levers_name_usable', lever({ name: '' }));
  });
  it('refuses a head that does not exist', async () => {
    await expectCheckViolation('budget_levers_applies_to_valid', lever({ applies_to: 'catering' }));
  });
  it('refuses a saving over 100%', async () => {
    await expectCheckViolation('budget_levers_saving_in_range', lever({ saving_bps: 10001 }));
  });
  it('refuses a negative position', async () => {
    await expectCheckViolation('budget_levers_position_non_negative', lever({ position: -2 }));
  });
});

/*
 * 0146 — THE HOUSE DIRECTORY. Tier, reliability, payment days and tags: each
 * what a person typed, each watched refusing a value that is not one.
 */
describe('the production house directory (0146)', () => {
  const house = (over: Record<string, unknown> = {}) => () => {
    const r = { tier: null, rating: null, pay_days: null, tags: [] as string[], ...over };
    return sql`insert into production_houses (org_id, name, tier, rating, pay_days, tags, created_by)
      values (${ORG}, ${`House ${Math.random()}`}, ${r.tier as string | null}, ${r.rating as number | null}, ${r.pay_days as number | null},
        ${sql.array(r.tags as string[])}::text[], ${userId})`;
  };
  it('keeps a house with nothing typed, and one with all four', async () => {
    await expect(house()()).resolves.toBeDefined();
    await expect(house({ tier: 'studio', rating: 4.5, pay_days: 28, tags: ['Period drama', 'Repeat client'] })()).resolves.toBeDefined();
  });
  it('refuses a tier that is not one of his four', async () => {
    await expectCheckViolation('production_houses_tier_valid', house({ tier: 'major' }));
  });
  it('refuses a rating that is not in halves, and one over five', async () => {
    await expectCheckViolation('production_houses_rating_in_halves', house({ rating: 3.7 }));
    await expectCheckViolation('production_houses_rating_in_halves', house({ rating: 5.5 }));
  });
  it('refuses a payment time of no days', async () => {
    await expectCheckViolation('production_houses_pay_days_in_range', house({ pay_days: 0 }));
  });
  it('refuses a blank tag, a tag over 60 characters, and a NULL one', async () => {
    await expectCheckViolation('production_houses_tags_usable', house({ tags: ['OTT', '  '] }));
    await expectCheckViolation('production_houses_tags_usable', house({ tags: ['x'.repeat(61)] }));
    await expectCheckViolation('production_houses_tags_usable', () => sql`insert into production_houses (org_id, name, tags, created_by)
      values (${ORG}, 'Null Tag House', array['OTT', null]::text[], ${userId})`);
  });
});

/*
 * 0147 — THE SIZE CHARTS. A chart per country, gender and category; each cell
 * a body measurement in centimetres, typed or started from the template.
 */
describe('the size charts (0147)', () => {
  const chart = (over: Record<string, unknown> = {}) => () => {
    const r = { country: 'IN', gender: 'women', category: `Tops ${Math.random()}`, title: null, brand: null, theme: null,
      measures: null as string[] | null, size_from: 0, size_to: 7, ...over };
    return sql`insert into size_universe_charts (org_id, country, gender, category, title, brand, theme, measures, size_from, size_to, created_by)
      values (${ORG}, ${r.country as string}, ${r.gender as string}, ${r.category as string}, ${r.title as string | null}, ${r.brand as string | null},
        ${r.theme as string | null}, ${r.measures === null ? null : sql.array(r.measures)}::text[], ${r.size_from as number}, ${r.size_to as number}, ${userId}) returning id`;
  };
  it('keeps a chart with nothing chosen, and one with all of it', async () => {
    await expect(chart()()).resolves.toBeDefined();
    await expect(chart({ title: 'Lead cast tops', brand: 'House', theme: '#4a3a8a', measures: ['bust', 'waist'], size_from: 1, size_to: 5 })()).resolves.toBeDefined();
  });
  it('refuses a country, a gender and a blank category it does not know', async () => {
    await expectCheckViolation('size_universe_charts_country_valid', chart({ country: 'FR' }));
    await expectCheckViolation('size_universe_charts_gender_valid', chart({ gender: 'unisex' }));
    await expectCheckViolation('size_universe_charts_category_usable', chart({ category: '  ' }));
  });
  it('refuses a blank title or brand, and a colour that is not a hex', async () => {
    await expectCheckViolation('size_universe_charts_text_usable', chart({ title: ' ' }));
    await expectCheckViolation('size_universe_charts_text_usable', chart({ brand: '' }));
    await expectCheckViolation('size_universe_charts_theme_shape', chart({ theme: 'purple' }));
  });
  it('refuses a measurement that is not one of his, and a NULL one', async () => {
    await expectCheckViolation('size_universe_charts_measures_known', chart({ measures: ['bust', 'wingspan'] }));
    await expectCheckViolation('size_universe_charts_measures_known', () => sql`insert into size_universe_charts (org_id, country, gender, category, measures, created_by)
      values (${ORG}, 'IN', 'men', 'Null Measure', array['chest', null]::text[], ${userId})`);
  });
  it('refuses a size range that runs backwards or off the end', async () => {
    await expectCheckViolation('size_universe_charts_range_ordered', chart({ size_from: 5, size_to: 2 }));
    await expectCheckViolation('size_universe_charts_range_ordered', chart({ size_to: 8 }));
  });
  it('keeps a typed cell and a started one, and refuses what is not a body measurement', async () => {
    const [c] = await chart()();
    const cell = (measure: string, size: number, cm: number, source: string) => () => sql`insert into size_universe_values
      (chart_id, org_id, measure, size_index, value_cm, source, updated_by) values (${c?.id ?? ''}, ${ORG}, ${measure}, ${size}, ${cm}, ${source}, ${userId})`;
    await expect(cell('bust', 2, 90, 'typed')()).resolves.toBeDefined();
    await expect(cell('waist', 2, 72, 'start')()).resolves.toBeDefined();
    await expectCheckViolation('size_universe_values_measure_known', cell('wingspan', 2, 90, 'typed'));
    await expectCheckViolation('size_universe_values_size_in_range', cell('bust', 8, 90, 'typed'));
    await expectCheckViolation('size_universe_values_cm_plausible', cell('hip', 2, 0, 'typed'));
    await expectCheckViolation('size_universe_values_cm_plausible', cell('hip', 3, 900, 'typed'));
    await expectCheckViolation('size_universe_values_source_valid', cell('neck', 2, 35, 'model'));
  });
});

/*
 * 0148 — A PRODUCTION'S BRIEF, as the teacher's new-project wizard asks it, and
 * the star cast as planned (never merged into the parsed roster).
 */
describe('a production\'s brief and its planned star cast (0148)', () => {
  const project = async (): Promise<string> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Brief') returning id`;
    return p?.id ?? '';
  };
  const brief = (over: Record<string, unknown> = {}) => async () => {
    const id = await project();
    const r: Record<string, unknown> = { genre: null, category: null, contact_email: null, contact_phone: null, contact_whatsapp: null,
      costume_lead: null, team_size: null, cast_size: null, script_count: null, planned_scenes: null, shoot_days: null,
      location_count: null, remarks: null, wardrobe_percent: null,
      mix_rent: null, mix_buy: null, mix_mtm: null, mix_inhouse: null, mix_upcycle: null, ...over };
    const v = (k: string): string | number | null => r[k] as string | number | null;
    return sql`insert into project_details (org_id, project_id, created_by, genre, category, contact_email, contact_phone, contact_whatsapp,
        costume_lead, team_size, cast_size, script_count, planned_scenes, shoot_days, location_count, remarks, wardrobe_percent,
        mix_rent, mix_buy, mix_mtm, mix_inhouse, mix_upcycle)
      values (${ORG}, ${id}, ${userId}, ${v('genre')}, ${v('category')}, ${v('contact_email')}, ${v('contact_phone')}, ${v('contact_whatsapp')},
        ${v('costume_lead')}, ${v('team_size')}, ${v('cast_size')}, ${v('script_count')}, ${v('planned_scenes')}, ${v('shoot_days')},
        ${v('location_count')}, ${v('remarks')}, ${v('wardrobe_percent')},
        ${v('mix_rent')}, ${v('mix_buy')}, ${v('mix_mtm')}, ${v('mix_inhouse')}, ${v('mix_upcycle')})`;
  };
  const mix = { mix_rent: 30, mix_buy: 25, mix_mtm: 30, mix_inhouse: 10, mix_upcycle: 5 };
  it('keeps a brief with nothing answered, and one with every answer', async () => {
    await expect(brief()()).resolves.toBeDefined();
    await expect(brief({ genre: 'Period drama', category: 'Sangeet', contact_email: 'desk@studio.example', contact_phone: '+91 98200 00000',
      contact_whatsapp: '+91 98200 00001', costume_lead: 'A. Rao', team_size: 11, cast_size: 4, script_count: 2, planned_scenes: 96,
      shoot_days: 40, location_count: 6, remarks: 'Period accuracy first.', wardrobe_percent: 12.5, ...mix })()).resolves.toBeDefined();
  });
  it('refuses blank text and an email that is not one', async () => {
    await expectCheckViolation('project_details_genre_usable', brief({ genre: '  ' }));
    await expectCheckViolation('project_details_category_usable', brief({ category: '' }));
    await expectCheckViolation('project_details_contact_email_shape', brief({ contact_email: 'studio at example' }));
    await expectCheckViolation('project_details_contact_phone_usable', brief({ contact_phone: ' ' }));
    await expectCheckViolation('project_details_contact_whatsapp_usable', brief({ contact_whatsapp: '' }));
    await expectCheckViolation('project_details_costume_lead_usable', brief({ costume_lead: ' ' }));
    await expectCheckViolation('project_details_remarks_usable', brief({ remarks: '   ' }));
  });
  it('refuses a negative size or count, and a share outside 0 to 100', async () => {
    await expectCheckViolation('project_details_team_size_range', brief({ team_size: -1 }));
    await expectCheckViolation('project_details_cast_size_range', brief({ cast_size: -2 }));
    await expectCheckViolation('project_details_script_count_range', brief({ script_count: 1001 }));
    await expectCheckViolation('project_details_planned_scenes_range', brief({ planned_scenes: -5 }));
    await expectCheckViolation('project_details_shoot_days_range', brief({ shoot_days: -1 }));
    await expectCheckViolation('project_details_location_count_range', brief({ location_count: -1 }));
    await expectCheckViolation('project_details_wardrobe_percent_range', brief({ wardrobe_percent: 101 }));
  });
  it('refuses a sourcing mix with a weight missing — the NULL is decided, not let through — or out of range', async () => {
    await expectCheckViolation('project_details_mix_all_or_none', brief({ ...mix, mix_upcycle: null }));
    await expectCheckViolation('project_details_mix_all_or_none', brief({ mix_rent: 30 }));
    await expectCheckViolation('project_details_mix_all_or_none', brief({ ...mix, mix_buy: 120 }));
    await expectCheckViolation('project_details_mix_all_or_none', brief({ ...mix, mix_mtm: -1 }));
  });
  const cast = (over: Record<string, unknown> = {}) => async () => {
    const id = await project();
    const r: Record<string, unknown> = { client_id: `c-${Math.random()}`, position: 0, actor: 'Rohan Mehta', character_name: 'ALEXEI', billing: 'Lead', ...over };
    return sql`insert into project_star_cast (org_id, project_id, client_id, position, actor, character_name, billing, created_by)
      values (${ORG}, ${id}, ${r['client_id'] as string}, ${r['position'] as number}, ${r['actor'] as string}, ${r['character_name'] as string},
        ${r['billing'] as string | null}, ${userId})`;
  };
  it('keeps a planned star, with or without a billing', async () => {
    await expect(cast()()).resolves.toBeDefined();
    await expect(cast({ billing: null })()).resolves.toBeDefined();
  });
  it('refuses a planned star with no actor, no character, a billing it does not know, or a blank client id', async () => {
    await expectCheckViolation('project_star_cast_actor_usable', cast({ actor: ' ' }));
    await expectCheckViolation('project_star_cast_character_name_usable', cast({ character_name: '' }));
    await expectCheckViolation('project_star_cast_billing_valid', cast({ billing: 'Extra' }));
    await expectCheckViolation('project_star_cast_client_id_usable', cast({ client_id: '  ' }));
    await expectCheckViolation('project_star_cast_position_non_negative', cast({ position: -1 }));
  });
});

/*
 * 0149 — A CHARACTER'S PROFILE AS THE TEACHER DRAWS IT: identity and costume
 * questions, the gallery, hair and makeup looks, suit and avoid colours, and
 * the moodboard reference details and markers.
 */
describe('a character\'s profile tabs (0149)', () => {
  const character = async (): Promise<string> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Profile tabs') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized)
      values (${ORG}, ${p?.id ?? ''}, 'VESNA', ${`VESNA ${Math.random()}`}) returning id`;
    return c?.id ?? '';
  };
  const identity = (over: Record<string, unknown> = {}) => async () => {
    const id = await character();
    const r: Record<string, unknown> = { full_name: null, email: null, q_layers: null, q_action: null, q_own_pieces: null, q_skin: null, phone: null, ...over };
    const v = (k: string): string | null => r[k] as string | null;
    return sql`insert into character_identity (character_id, org_id, full_name, email, q_layers, q_action, q_own_pieces, q_skin, phone, updated_by)
      values (${id}, ${ORG}, ${v('full_name')}, ${v('email')}, ${v('q_layers')}, ${v('q_action')}, ${v('q_own_pieces')}, ${v('q_skin')}, ${v('phone')}, ${userId})`;
  };
  it('keeps an identity with nothing answered, and one with his answers', async () => {
    await expect(identity()()).resolves.toBeDefined();
    await expect(identity({ full_name: 'Anika Rao', email: 'anika@agency.example', q_layers: 'With breaks', q_action: 'Maybe', q_own_pieces: 'No', q_skin: 'Wool scratches' })()).resolves.toBeDefined();
  });
  it('refuses an answer that is not one of his, blank text and a bad email', async () => {
    await expectCheckViolation('character_identity_q_layers_valid', identity({ q_layers: 'Sometimes' }));
    await expectCheckViolation('character_identity_q_action_valid', identity({ q_action: 'Yes please' }));
    await expectCheckViolation('character_identity_q_own_pieces_valid', identity({ q_own_pieces: 'Maybe' }));
    await expectCheckViolation('character_identity_short_text_usable', identity({ full_name: '  ' }));
    await expectCheckViolation('character_identity_short_text_usable', identity({ phone: '' }));
    await expectCheckViolation('character_identity_long_text_usable', identity({ q_skin: ' ' }));
    await expectCheckViolation('character_identity_email_shape', identity({ email: 'anika at agency' }));
  });
  const photo = (over: Record<string, unknown> = {}) => async () => {
    const id = await character();
    const r: Record<string, unknown> = { caption: null, sha: 'a'.repeat(64), media: 'image/png', size: 10, position: 0, ...over };
    return sql`insert into character_gallery (org_id, character_id, caption, storage_key, sha256, media_type, byte_size, position, created_by)
      values (${ORG}, ${id}, ${r['caption'] as string | null}, 'k', ${r['sha'] as string}, ${r['media'] as string}, ${r['size'] as number}, ${r['position'] as number}, ${userId}) returning id`;
  };
  it('keeps a gallery photo, and refuses one that is not a whole image, a blank caption or a negative position', async () => {
    await expect(photo()()).resolves.toBeDefined();
    await expectCheckViolation('character_gallery_image_whole', photo({ sha: 'not-a-digest' }));
    await expectCheckViolation('character_gallery_image_whole', photo({ media: 'application/pdf' }));
    await expectCheckViolation('character_gallery_image_whole', photo({ size: 0 }));
    await expectCheckViolation('character_gallery_caption_usable', photo({ caption: ' ' }));
    await expectCheckViolation('character_gallery_position_non_negative', photo({ position: -1 }));
  });
  it('keeps a look with its notes, and refuses a blank name or blank notes', async () => {
    const id = await character();
    const look = (name: string | null, wig: string | null) => () => sql`insert into character_looks (org_id, character_id, name, wig, created_by)
      values (${ORG}, ${id}, ${name}, ${wig}, ${userId})`;
    await expect(look('Day office', 'No')()).resolves.toBeDefined();
    await expect(look(null, null)()).resolves.toBeDefined();
    await expectCheckViolation('character_looks_name_usable', look('  ', null));
    await expectCheckViolation('character_looks_notes_usable', look('Night', ' '));
  });
  it('keeps one suit and one avoid palette per character, and refuses a second', async () => {
    const id = await character();
    const pal = (kind: string) => () => sql`insert into character_palettes (org_id, character_id, name, kind, created_by) values (${ORG}, ${id}, ${kind}, ${kind}, ${userId})`;
    await expect(pal('suit')()).resolves.toBeDefined();
    await expect(pal('avoid')()).resolves.toBeDefined();
    await expect(pal('personal')()).resolves.toBeDefined();
    await expect(pal('personal')()).resolves.toBeDefined();
    await expect(pal('suit')()).rejects.toMatchObject({ code: '23505', constraint_name: 'character_palettes_one_suit_one_avoid' });
    await expectCheckViolation('character_palettes_kind_valid', pal('maybe'));
  });
  it('refuses reference details that are not his: negative money, unusable tags, blank notes, half an edited image', async () => {
    const id = await character();
    const [board] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      select ${ORG}, project_id, 'character', id, 'Refs', ${userId} from characters where id = ${id} returning id`;
    const [pj] = await sql<{ project_id: string }[]>`select project_id from characters where id = ${id}`;
    const hash = 'b'.repeat(64);
    const [img] = await sql<{ id: string }[]>`insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG}, ${board?.id ?? ''}, ${`orgs/${ORG}/projects/${pj?.project_id ?? ''}/${hash}`}, ${hash}, 10, 'image/png', ${userId}) returning id`;
    const set = (frag: ReturnType<typeof sql>) => () => sql`update moodboard_images set ${frag} where id = ${img?.id ?? ''}`;
    await expect(set(sql`price_minor = 450000, tags = array['coat','wool'], scene_label = '3, 5', change_note = 'Shorten the hem'`)()).resolves.toBeDefined();
    await expectCheckViolation('moodboard_images_price_non_negative', set(sql`price_minor = -1`));
    await expectCheckViolation('moodboard_images_tags_usable', set(sql`tags = array['coat', null]`));
    await expectCheckViolation('moodboard_images_tags_usable', set(sql`tags = array['coat', '']`));
    await expectCheckViolation('moodboard_images_scene_label_usable', set(sql`scene_label = ' '`));
    await expectCheckViolation('moodboard_images_change_note_usable', set(sql`change_note = ''`));
    await expectCheckViolation('moodboard_images_edited_whole', set(sql`edited_storage_key = 'k2'`));
    await expect(set(sql`edited_storage_key = 'k2', edited_sha256 = ${'c'.repeat(64)}, edited_media_type = 'image/jpeg', edited_byte_size = 5`)()).resolves.toBeDefined();
    const [pin] = await sql<{ id: string }[]>`insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
      values (${ORG}, ${img?.id ?? ''}, 'garment', 'Coat', 'Shorten', 0.5, 0.5, ${userId}) returning id`;
    const mark = (frag: ReturnType<typeof sql>) => () => sql`update moodboard_image_annotations set ${frag} where id = ${pin?.id ?? ''}`;
    await expect(mark(sql`scene_label = '5', location = 'War room', cost_minor = 120000`)()).resolves.toBeDefined();
    await expectCheckViolation('moodboard_image_annotations_scene_label_usable', mark(sql`scene_label = ''`));
    await expectCheckViolation('moodboard_image_annotations_location_usable', mark(sql`location = ' '`));
    await expectCheckViolation('moodboard_image_annotations_cost_non_negative', mark(sql`cost_minor = -5`));
  });
});

/*
 * 0150 — THE TEACHER'S COMPONENTS ENCYCLOPEDIA: a picture of one of his types,
 * and the saves of a picture or of a type with no picture yet. Each refusal is
 * an INSERT of the offending row, named by the constraint that refused it.
 */
describe('the components encyclopedia (0150)', () => {
  const HASH = (c: string) => c.repeat(64);
  const picture = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = {
      subject: 'garments', category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Anarkali',
      caption: null, tags: [], sha: HASH('a'), media: 'image/png', size: 10, key: null, ...over,
    };
    const sha = r['sha'] as string;
    return sql<{ id: string }[]>`insert into component_pictures (org_id, subject, category, tab, type, caption, tags, storage_key, sha256, media_type, byte_size, created_by)
      values (${ORG}, ${r['subject'] as string}, ${r['category'] as string}, ${r['tab'] as string}, ${r['type'] as string}, ${r['caption'] as string | null},
              ${r['tags'] as string[]}, ${(r['key'] as string | null) ?? `orgs/${ORG}/projects/x/${sha}`}, ${sha}, ${r['media'] as string}, ${r['size'] as number}, ${userId})
      returning id`;
  };
  it('keeps a picture of a type, with a caption and tags', async () => {
    await expect(picture({ sha: HASH('1'), caption: 'Mirror-work yoke', tags: ['festive', 'cotton'] })()).resolves.toBeDefined();
  });
  it('refuses a picture outside his subjects, with a blank path, caption or tag, not a whole image, or a key that is not its hash', async () => {
    await expectCheckViolation('component_pictures_subject_valid', picture({ subject: 'hats', sha: HASH('2') }));
    await expectCheckViolation('component_pictures_path_usable', picture({ type: '  ', sha: HASH('3') }));
    await expectCheckViolation('component_pictures_caption_usable', picture({ caption: ' ', sha: HASH('4') }));
    await expectCheckViolation('component_pictures_tags_usable', picture({ tags: ['silk', null], sha: HASH('5') }));
    await expectCheckViolation('component_pictures_tags_usable', picture({ tags: ['silk', ''], sha: HASH('6') }));
    await expectCheckViolation('component_pictures_image_whole', picture({ sha: 'not-a-digest', key: 'orgs/x/not-a-digest' }));
    await expectCheckViolation('component_pictures_image_whole', picture({ media: 'application/pdf', sha: HASH('7') }));
    await expectCheckViolation('component_pictures_image_whole', picture({ size: 0, sha: HASH('8') }));
    await expectCheckViolation('component_pictures_key_ends_with_hash', picture({ sha: HASH('9'), key: `orgs/${ORG}/projects/x/${HASH('0')}` }));
  });
  it('keeps the same picture under one type once', async () => {
    await expect(picture({ sha: HASH('b') })()).resolves.toBeDefined();
    await expect(picture({ sha: HASH('b') })()).rejects.toMatchObject({ code: '23505', constraint_name: 'component_pictures_one_per_type' });
    await expect(picture({ sha: HASH('b'), type: 'Kurti' })()).resolves.toBeDefined();
  });

  const context = async (): Promise<{ project: string; character: string; pic: string }> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Components') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized)
      values (${ORG}, ${p?.id ?? ''}, 'VESNA', ${`VESNA ${Math.random()}`}) returning id`;
    const [pic] = await picture({ sha: Math.random().toString(16).slice(2, 10).padEnd(64, 'c') })();
    return { project: p?.id ?? '', character: c?.id ?? '', pic: pic?.id ?? '' };
  };
  const save = (over: Record<string, unknown> = {}) => async () => {
    const ctx = await context();
    const r: Record<string, unknown> = {
      picture: ctx.pic, subject: 'garments', category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Anarkali',
      destinations: ['personal'], project: null, sceneKey: null, sceneLabel: null, character: null, billing: null,
      note: null, visibility: 'me', members: [], ...over,
    };
    const v = (k: string): string | null => {
      const x = r[k];
      return x === 'CTX_PROJECT' ? ctx.project : x === 'CTX_CHARACTER' ? ctx.character : (x as string | null);
    };
    return sql`insert into component_saves (org_id, user_id, picture_id, subject, category, tab, type, destinations, project_id, scene_key, scene_label,
        character_id, billing, note, visibility, members)
      values (${ORG}, ${userId}, ${v('picture')}, ${r['subject'] as string}, ${r['category'] as string}, ${r['tab'] as string}, ${r['type'] as string},
              ${r['destinations'] as string[]}, ${v('project')}, ${v('sceneKey')}, ${v('sceneLabel')}, ${v('character')}, ${v('billing')},
              ${v('note')}, ${r['visibility'] as string}, ${r['members'] as string[]}::uuid[])`;
  };
  const SCENE = `p:${'d'.repeat(32)}`;
  it('keeps a save for personal use, and one for a production, a scene, a character and a billing, shared with the team', async () => {
    await expect(save()()).resolves.toBeDefined();
    await expect(save({
      destinations: ['project', 'scene', 'character', 'starcast'], project: 'CTX_PROJECT', sceneKey: SCENE, sceneLabel: 'INT. WAR ROOM - NIGHT',
      character: 'CTX_CHARACTER', billing: 'Lead', visibility: 'team', note: 'Mirror-work border for the night scenes',
    })()).resolves.toBeDefined();
    // A type saved before any picture of it exists.
    await expect(save({ picture: null, type: 'Kurti', destinations: ['reference'] })()).resolves.toBeDefined();
  });
  it('refuses a save with no destination, one he does not offer, or a NULL one', async () => {
    await expectCheckViolation('component_saves_destinations_valid', save({ destinations: [] }));
    await expectCheckViolation('component_saves_destinations_valid', save({ destinations: ['wardrobe'] }));
    await expectCheckViolation('component_saves_destinations_valid', save({ destinations: ['personal', null] }));
  });
  it('refuses "for the production" with no production, and a scene, character or billing that is half there', async () => {
    await expectCheckViolation('component_saves_project_named', save({ destinations: ['project'] }));
    await expectCheckViolation('component_saves_scene_iff', save({ destinations: ['scene'], project: 'CTX_PROJECT' }));
    await expectCheckViolation('component_saves_scene_iff', save({ destinations: ['personal'], project: 'CTX_PROJECT', sceneKey: SCENE, sceneLabel: 'X' }));
    await expectCheckViolation('component_saves_scene_iff', save({ destinations: ['scene'], project: 'CTX_PROJECT', sceneKey: SCENE }));
    await expectCheckViolation('component_saves_scene_iff', save({ destinations: ['scene'], sceneKey: SCENE, sceneLabel: 'X' }));
    await expectCheckViolation('component_saves_character_iff', save({ destinations: ['character'], project: 'CTX_PROJECT' }));
    await expectCheckViolation('component_saves_character_iff', save({ destinations: ['personal'], project: 'CTX_PROJECT', character: 'CTX_CHARACTER' }));
    await expectCheckViolation('component_saves_billing_iff', save({ destinations: ['starcast'], project: 'CTX_PROJECT' }));
    await expectCheckViolation('component_saves_billing_iff', save({ destinations: ['starcast'], project: 'CTX_PROJECT', billing: 'Hero' }));
    await expectCheckViolation('component_saves_billing_iff', save({ destinations: ['starcast'], billing: 'Lead' }));
  });
  it('refuses a scene that is a row id rather than its derived key, and a blank scene label', async () => {
    await expectCheckViolation('component_saves_scene_key_shape', save({
      destinations: ['scene'], project: 'CTX_PROJECT', sceneKey: 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', sceneLabel: 'X' }));
    await expectCheckViolation('component_saves_scene_key_shape', save({ destinations: ['scene'], project: 'CTX_PROJECT', sceneKey: 'p:abc', sceneLabel: 'X' }));
    await expectCheckViolation('component_saves_scene_label_usable', save({ destinations: ['scene'], project: 'CTX_PROJECT', sceneKey: 'a:3', sceneLabel: ' ' }));
  });
  it('refuses a blank note, a visibility he does not offer, and members that do not match "Selected members"', async () => {
    await expectCheckViolation('component_saves_note_usable', save({ note: '  ' }));
    await expectCheckViolation('component_saves_visibility_valid', save({ visibility: 'public' }));
    await expectCheckViolation('component_saves_members_match', save({ visibility: 'selected' }));
    await expectCheckViolation('component_saves_members_match', save({ visibility: 'team', members: [userId] }));
    await expectCheckViolation('component_saves_members_match', save({ visibility: 'selected', members: [null] }));
    await expect(save({ visibility: 'selected', members: [userId] })()).resolves.toBeDefined();
  });
  it('refuses a save of a picture under another type than the picture\'s own', async () => {
    await expect(save({ type: 'Kurti' })()).rejects.toMatchObject({ code: '23503', constraint_name: 'component_saves_picture_fk' });
  });
  it('keeps one save per person per picture', async () => {
    const ctx = await context();
    const one = () => sql`insert into component_saves (org_id, user_id, picture_id, subject, category, tab, type, destinations)
      values (${ORG}, ${userId}, ${ctx.pic}, 'garments', 'Fashion Ethnic', 'Women ethnic', 'Anarkali', ${['personal']})`;
    await expect(one()).resolves.toBeDefined();
    await expect(one()).rejects.toMatchObject({ code: '23505', constraint_name: 'component_saves_one_per_picture' });
  });
});

/**
 * 0154 — WRITE YOUR OWN SCENES: a production's own scenes, a heading whole or
 * absent, elements of five kinds, and a record of each send to Scene Studio.
 * Each refusal is an INSERT of the offending row, named by the constraint.
 */
describe('written scenes (0154)', () => {
  const production = async (): Promise<string> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Written scenes') returning id`;
    return p?.id ?? '';
  };
  const scene = (over: Record<string, unknown> = {}) => async () => {
    const project = (over['project'] as string | undefined) ?? await production();
    const r: Record<string, unknown> = { order: 1000, intExt: 'INT', location: 'WAR ROOM', time: 'NIGHT', ...over };
    return sql<{ id: string; project_id: string }[]>`insert into written_scenes (org_id, project_id, order_key, int_ext, location, time_of_day, created_by)
      values (${ORG}, ${project}, ${r['order'] as number}, ${r['intExt'] as string | null}, ${r['location'] as string | null}, ${r['time'] as string | null}, ${userId})
      returning id, project_id`;
  };
  it('keeps a scene with a whole heading, one with no time of day, and one with no heading yet', async () => {
    await expect(scene()()).resolves.toBeDefined();
    await expect(scene({ intExt: 'INT/EXT', time: null })()).resolves.toBeDefined();
    await expect(scene({ intExt: null, location: null, time: null })()).resolves.toBeDefined();
  });
  it('refuses a negative order, a heading he does not offer, half a heading, and a location or time that is blank or two lines', async () => {
    await expectCheckViolation('written_scenes_order_key_non_negative', scene({ order: -1 }));
    await expectCheckViolation('written_scenes_int_ext_valid', scene({ intExt: 'EST' }));
    await expectCheckViolation('written_scenes_heading_whole', scene({ location: null }));
    await expectCheckViolation('written_scenes_heading_whole', scene({ intExt: null, location: null }));
    await expectCheckViolation('written_scenes_location_usable', scene({ location: '  ' }));
    await expectCheckViolation('written_scenes_location_usable', scene({ location: 'WAR ROOM\nINT. CORRIDOR' }));
    await expectCheckViolation('written_scenes_time_usable', scene({ time: ' ' }));
    await expectCheckViolation('written_scenes_time_usable', scene({ time: 'NIGHT\nDAY' }));
  });

  const element = (over: Record<string, unknown> = {}) => async () => {
    const [s] = await scene()();
    const r: Record<string, unknown> = { position: 0, kind: 'action', text: 'VESNA studies the map.', extension: null, ...over };
    return sql`insert into written_scene_elements (id, org_id, project_id, scene_id, position, kind, text, extension)
      values (gen_random_uuid(), ${ORG}, ${s?.project_id ?? ''}, ${s?.id ?? ''}, ${r['position'] as number}, ${r['kind'] as string},
              ${r['text'] as string}, ${r['extension'] as string | null})`;
  };
  it('keeps each of the five kinds, and a cue with its extension', async () => {
    for (const kind of ['action', 'parenthetical', 'dialogue']) await expect(element({ kind })()).resolves.toBeDefined();
    await expect(element({ kind: 'character', text: 'VESNA', extension: 'V.O.' })()).resolves.toBeDefined();
    await expect(element({ kind: 'character', text: 'DRAGUTIN MILOSAVLJEVIC', extension: "CONT'D" })()).resolves.toBeDefined();
    await expect(element({ kind: 'transition', text: 'CUT TO:' })()).resolves.toBeDefined();
  });
  it('refuses a negative position, a kind he does not write, blank text, a cue on two lines, and an extension that is not one or not on a cue', async () => {
    await expectCheckViolation('written_scene_elements_position_non_negative', element({ position: -1 }));
    await expectCheckViolation('written_scene_elements_kind_valid', element({ kind: 'shot' }));
    await expectCheckViolation('written_scene_elements_text_usable', element({ text: '   ' }));
    await expectCheckViolation('written_scene_elements_one_line', element({ kind: 'character', text: 'VESNA\nALEXEI' }));
    await expectCheckViolation('written_scene_elements_one_line', element({ kind: 'transition', text: 'CUT\nTO:' }));
    await expectCheckViolation('written_scene_elements_extension_valid', element({ kind: 'character', text: 'VESNA', extension: 'OFF' }));
    await expectCheckViolation('written_scene_elements_extension_valid', element({ kind: 'dialogue', extension: 'V.O.' }));
  });
  it('refuses an element whose production is not its scene’s', async () => {
    const [s] = await scene()();
    const other = await production();
    await expect(sql`insert into written_scene_elements (id, org_id, project_id, scene_id, position, kind, text)
      values (gen_random_uuid(), ${ORG}, ${other}, ${s?.id ?? ''}, 0, 'action', 'VESNA waits.')`)
      .rejects.toMatchObject({ code: '23503', constraint_name: 'written_scene_elements_scene_fk' });
  });
  it('keeps one element per place in a scene', async () => {
    const [s] = await scene()();
    const one = () => sql`insert into written_scene_elements (id, org_id, project_id, scene_id, position, kind, text)
      values (gen_random_uuid(), ${ORG}, ${s?.project_id ?? ''}, ${s?.id ?? ''}, 0, 'action', 'VESNA waits.')`;
    await expect(one()).resolves.toBeDefined();
    await expect(one()).rejects.toMatchObject({ code: '23505', constraint_name: 'written_scene_elements_position_once' });
  });

  const send = (over: Record<string, unknown> = {}) => async () => {
    const [s] = await scene()();
    const r: Record<string, unknown> = { filename: 'written-scenes.fountain', sha: 'e'.repeat(64), scenes: [s?.id ?? ''], ...over };
    return sql`insert into written_scene_sends (org_id, project_id, filename, sha256, scene_ids, created_by)
      values (${ORG}, ${s?.project_id ?? ''}, ${r['filename'] as string}, ${r['sha'] as string}, ${r['scenes'] as string[]}::uuid[], ${userId})`;
  };
  it('keeps a send naming its scenes', async () => {
    await expect(send()()).resolves.toBeDefined();
  });
  it('refuses a blank file name, a digest that is not one, and a send of no scenes or a NULL one', async () => {
    await expectCheckViolation('written_scene_sends_filename_usable', send({ filename: ' ' }));
    await expectCheckViolation('written_scene_sends_sha_shape', send({ sha: 'not-a-digest' }));
    await expectCheckViolation('written_scene_sends_scenes_named', send({ scenes: [] }));
    await expectCheckViolation('written_scene_sends_scenes_named', send({ scenes: [null] }));
  });
});

describe('consult requests and call decisions (0152)', () => {
  const consult = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = {
      service: 'ask', production: null, contentType: null, startOn: null, budget: null, message: 'Can you help with a period wedding?',
      details: {}, name: 'Ira Sen', email: 'ira@consult.test', phone: null, page: null, status: 'new', changedAt: null, changedBy: null, ...over,
    };
    return sql`insert into consult_requests (org_id, user_id, service, production_name, content_type, start_on, budget, message, details,
        contact_name, contact_email, contact_phone, page, status, status_changed_at, status_changed_by)
      values (${ORG}, ${userId}, ${r['service'] as string}, ${r['production'] as string | null}, ${r['contentType'] as string | null},
              ${r['startOn'] as string | null}, ${r['budget'] as string | null}, ${r['message'] as string}, ${sql.json(r['details'] as postgres.JSONValue)},
              ${r['name'] as string}, ${r['email'] as string}, ${r['phone'] as string | null}, ${r['page'] as string | null},
              ${r['status'] as string}, ${r['changedAt'] as string | null}, ${r['changedBy'] as string | null})`;
  };
  it('keeps a request for each of his five services, with the answers each asks', async () => {
    await expect(consult()()).resolves.toBeDefined();
    await expect(consult({ service: 'design', production: 'Monsoon Sangeet', contentType: 'feature', startOn: '2027-01-10', budget: '₹25–30 lakh',
      details: { characters: 14, shootDays: 32 } })()).resolves.toBeDefined();
    await expect(consult({ service: 'merchandise', details: { items: 'Tote bags and tees', pieces: 1200, deliverBy: '2027-03-01' } })()).resolves.toBeDefined();
    await expect(consult({ service: 'scripts', details: { scripts: 6, pages: 640, deadline: '2027-02-15' } })()).resolves.toBeDefined();
    await expect(consult({ service: 'ai', details: { services: ['research', 'breakdown'] } })()).resolves.toBeDefined();
    await expect(consult({ phone: '+91 22 4000 1234', page: '/consult/ask' })()).resolves.toBeDefined();
  });
  it('refuses a service he does not offer, and answers that are not that service\'s', async () => {
    await expectCheckViolation('consult_requests_service_valid', consult({ service: 'casting' }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'ask', details: { pieces: 3 } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'merchandise', details: { items: 'Tees' } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'merchandise', details: { items: 'Tees', pieces: 0 } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'merchandise', details: { items: 'Tees', pieces: 1.5 } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'merchandise', details: { items: 'Tees', pieces: '12' } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'merchandise', details: { items: '  ', pieces: 12 } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'merchandise', details: { items: 'Tees', pieces: 12, deliverBy: '2027-02-30' } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'scripts', details: { scripts: 501 } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'ai', details: { services: [] } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'ai', details: { services: ['magic'] } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'ai', details: { services: ['images', 'images'] } }));
    await expectCheckViolation('consult_requests_details_valid', consult({ service: 'design', details: [] }));
  });
  it('refuses blank answers, a contact that cannot be written to, a phone that is not one, and a status he does not have', async () => {
    await expectCheckViolation('consult_requests_production_usable', consult({ production: '  ' }));
    await expectCheckViolation('consult_requests_budget_usable', consult({ budget: ' ' }));
    await expectCheckViolation('consult_requests_message_usable', consult({ message: '   ' }));
    await expectCheckViolation('consult_requests_contact_usable', consult({ email: 'nobody' }));
    await expectCheckViolation('consult_requests_contact_usable', consult({ name: ' ' }));
    await expectCheckViolation('consult_requests_phone_shape', consult({ phone: 'call me' }));
    await expectCheckViolation('consult_requests_page_usable', consult({ page: ' ' }));
    await expectCheckViolation('consult_requests_status_valid', consult({ status: 'lost' }));
    await expectCheckViolation('consult_requests_status_change_whole', consult({ status: 'answered', changedAt: '2026-12-03T10:00:00Z' }));
  });

  const call = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { minutes: 30, decision: null, decidedAt: null, decidedBy: null, handledAt: null, handledBy: null, ...over };
    return sql`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email, decision, decided_at, decided_by, handled_at, handled_by)
      values (${ORG}, ${userId}, 'Support', '2026-12-10', '11:30', ${r['minutes'] as number}, 'Asia/Kolkata', 'Ira Sen', 'ira@care.test',
              ${r['decision'] as string | null}, ${r['decidedAt'] as string | null}, ${r['decidedBy'] as string | null},
              ${r['handledAt'] as string | null}, ${r['handledBy'] as string | null})`;
  };
  it('keeps a 15-minute call, and a confirmed one that is handled', async () => {
    await expect(call({ minutes: 15 })()).resolves.toBeDefined();
    const at = '2026-12-03T10:00:00Z';
    await expect(call({ decision: 'confirmed', decidedAt: at, decidedBy: userId, handledAt: at, handledBy: userId })()).resolves.toBeDefined();
  });
  it('refuses a decision it does not know, a decision without who and when, and a decided call left open', async () => {
    const at = '2026-12-03T10:00:00Z';
    await expectCheckViolation('call_requests_minutes_valid', call({ minutes: 20 }));
    await expectCheckViolation('call_requests_decision_valid', call({ decision: 'maybe', decidedAt: at, decidedBy: userId, handledAt: at, handledBy: userId }));
    await expectCheckViolation('call_requests_decision_whole', call({ decision: 'confirmed', handledAt: at, handledBy: userId }));
    await expectCheckViolation('call_requests_decision_whole', call({ decidedAt: at, decidedBy: userId, handledAt: at, handledBy: userId }));
    await expectCheckViolation('call_requests_decision_handled', call({ decision: 'declined', decidedAt: at, decidedBy: userId }));
  });
});

describe('the notepad (0153)', () => {
  const note = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { project: null, title: 'Fitting notes', body: '', ...over };
    return sql`insert into notepad_notes (org_id, user_id, project_id, title, body)
      values (${ORG}, ${userId}, ${r['project'] as string | null}, ${r['title'] as string | null}, ${r['body'] as string})`;
  };
  it('keeps a titled note, a note that is only a body, and one filed under a production', async () => {
    await expect(note()()).resolves.toBeDefined();
    await expect(note({ title: null, body: 'Call the dyer about the indigo batch.' })()).resolves.toBeDefined();
    await expect(note({ project: projectId, body: 'Buttons for the second act.' })()).resolves.toBeDefined();
  });
  it('refuses a blank title, a body past its length, and a note that says nothing', async () => {
    await expectCheckViolation('notepad_notes_title_usable', note({ title: '   ' }));
    await expectCheckViolation('notepad_notes_body_bounded', note({ body: 'x'.repeat(20001) }));
    await expectCheckViolation('notepad_notes_not_empty', note({ title: null, body: '   ' }));
  });
});

describe('design mapping (0163)', () => {
  const KEY = `p:${'b'.repeat(32)}`;
  const production = async (): Promise<string> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Design mapping') returning id`;
    return p?.id ?? '';
  };
  const answer = (over: Record<string, string>) => async () => {
    const r = { key: KEY, question: 'purpose', answer: 'Show that he is alone in uniform.', ...over };
    return sql`insert into design_answers (org_id, project_id, scene_key, question, answer)
      values (${ORG}, ${await production()}, ${r.key}, ${r.question}, ${r.answer})`;
  };
  const tick = (activity: string) => async () => sql`
    insert into design_process (org_id, project_id, activity) values (${ORG}, ${await production()}, ${activity})`;
  const segment = (over: Record<string, unknown>) => async () => {
    const r: Record<string, unknown> = { genre: 'Action', segment: 0, name: null, note: 'Practical, worn.', weight: null, colour: null, ...over };
    return sql`insert into design_anatomy (org_id, project_id, genre, segment, name, note, weight, colour)
      values (${ORG}, ${await production()}, ${r['genre'] as string}, ${r['segment'] as number}, ${r['name'] as string | null}, ${r['note'] as string | null},
        ${r['weight'] as number | null}, ${r['colour'] as string | null})`;
  };
  it('keeps an answer to each of his seven questions, a tick on each stage, and a rewritten segment', async () => {
    for (const q of ['purpose', 'audience', 'problem', 'message', 'context', 'constraints', 'success']) {
      await expect(answer({ question: q })()).resolves.toBeDefined();
    }
    for (const a of ['emp0', 'def1', 'ide2', 'pro3', 'tes0']) await expect(tick(a)()).resolves.toBeDefined();
    await expect(segment({})()).resolves.toBeDefined();
    await expect(segment({ genre: 'Period drama', segment: 5, name: 'Coda', note: null })()).resolves.toBeDefined();
    await expect(segment({ note: null, weight: 41, colour: '#b8c7d9' })()).resolves.toBeDefined();
  });
  it('refuses an answer by row id, an eighth question, a blank answer, and a sprawling one', async () => {
    await expectCheckViolation('design_answers_key_shape', answer({ key: '7b6f1f0e-0000-4000-8000-000000000000' }));
    await expectCheckViolation('design_answers_question_valid', answer({ question: 'budget' }));
    await expectCheckViolation('design_answers_answer_usable', answer({ answer: '   ' }));
    await expectCheckViolation('design_answers_answer_usable', answer({ answer: 'x'.repeat(2001) }));
  });
  it('refuses an activity he does not list', async () => {
    await expectCheckViolation('design_process_activity_valid', tick('emp4'));
    await expectCheckViolation('design_process_activity_valid', tick('ship0'));
  });
  it('refuses a genre he does not draw, a segment past his seventh, blank words, and a row that keeps both of his', async () => {
    await expectCheckViolation('design_anatomy_genre_valid', segment({ genre: 'Western' }));
    await expectCheckViolation('design_anatomy_segment_range', segment({ segment: 7 }));
    await expectCheckViolation('design_anatomy_segment_range', segment({ segment: -1 }));
    await expectCheckViolation('design_anatomy_name_usable', segment({ name: '  ' }));
    await expectCheckViolation('design_anatomy_note_usable', segment({ note: '  ' }));
    await expectCheckViolation('design_anatomy_weight_range', segment({ weight: 1 }));
    await expectCheckViolation('design_anatomy_weight_range', segment({ weight: 42 }));
    await expectCheckViolation('design_anatomy_colour_hex', segment({ colour: 'blue' }));
    await expectCheckViolation('design_anatomy_says_something', segment({ name: null, note: null }));
  });
});

describe('the design map (0184): a ray around a character or a scene refuses its bad rows, by name', () => {
  const KEY = `p:${'c'.repeat(32)}`;
  const SHA = 'd'.repeat(64);
  let n = 0;
  /** A fresh production with one character for each case. */
  const film = async (): Promise<{ projectId: string; characterId: string }> => {
    n += 1;
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${`Design map rig ${n}`}) returning id`;
    const projectId = p?.id ?? '';
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
    return { projectId, characterId: c?.id ?? '' };
  };
  const ray = (over: Record<string, unknown>) => async () => {
    const f = await film();
    const r: Record<string, unknown> = {
      kind: 'character', character: f.characterId, scene: null, position: 0, idea: 'Colour story', colour: '#4a3a8a',
      marker: 'dot', length: 2, palette: ['#4a3a8a', '#b9822a'], images: [{ sha256: SHA, mediaType: 'image/png' }], note: 'Cold blues until the thaw.',
      ...over,
    };
    return sql`insert into design_map_rays (id, org_id, project_id, centre_kind, character_id, scene_key, position, idea, colour, marker, length, palette, images, note)
      values (gen_random_uuid(), ${ORG}, ${f.projectId}, ${r['kind'] as string}, ${r['character'] as string | null}, ${r['scene'] as string | null},
        ${r['position'] as number}, ${r['idea'] as string}, ${r['colour'] as string}, ${r['marker'] as string}, ${r['length'] as number},
        ${sql.array(r['palette'] as string[])}::text[], ${JSON.stringify(r['images'])}::text::jsonb, ${r['note'] as string})`;
  };

  it('keeps a whole ray around a character and one around a scene, with no colours and no pictures too', async () => {
    await expect(ray({})()).resolves.toBeDefined();
    await expect(ray({ kind: 'scene', character: null, scene: KEY, marker: 'star', length: 4, palette: [], images: [], note: '' })()).resolves.toBeDefined();
    await expect(ray({ scene: null, idea: 'Wear and age', position: 15, length: 1, marker: 'arrow' })()).resolves.toBeDefined();
  });
  it('refuses a centre of another kind, a ray with no centre, with both, and a scene named by row id', async () => {
    await expectCheckViolation('design_map_rays_centre_kind_valid', ray({ kind: 'location' }));
    await expectCheckViolation('design_map_rays_centre_whole', ray({ character: null }));
    await expectCheckViolation('design_map_rays_centre_whole', ray({ scene: KEY }));
    await expectCheckViolation('design_map_rays_centre_whole', ray({ kind: 'scene', character: null, scene: null }));
    await expectCheckViolation('design_map_rays_centre_whole', ray({ kind: 'scene', character: null, scene: '7b6f1f0e-0000-4000-8000-000000000000' }));
  });
  it('refuses a place past sixteen rays, blank or sprawling words, a colour that is not hex, a marker and a length he does not draw', async () => {
    await expectCheckViolation('design_map_rays_position_range', ray({ position: 16 }));
    await expectCheckViolation('design_map_rays_position_range', ray({ position: -1 }));
    await expectCheckViolation('design_map_rays_idea_usable', ray({ idea: '   ' }));
    await expectCheckViolation('design_map_rays_idea_usable', ray({ idea: 'x'.repeat(61) }));
    await expectCheckViolation('design_map_rays_colour_hex', ray({ colour: 'blue' }));
    await expectCheckViolation('design_map_rays_colour_hex', ray({ colour: '#4A3A8A' }));
    await expectCheckViolation('design_map_rays_marker_valid', ray({ marker: 'heart' }));
    await expectCheckViolation('design_map_rays_length_range', ray({ length: 0 }));
    await expectCheckViolation('design_map_rays_length_range', ray({ length: 5 }));
    await expectCheckViolation('design_map_rays_note_bounded', ray({ note: 'x'.repeat(2001) }));
  });
  it('refuses a ninth colour, a colour that is not hex, and a NULL among them', async () => {
    await expectCheckViolation('design_map_rays_palette_valid', ray({ palette: Array.from({ length: 9 }, () => '#123456') }));
    await expectCheckViolation('design_map_rays_palette_valid', ray({ palette: ['#123456', 'teal'] }));
    await expectCheckViolation('design_map_rays_palette_valid', ray({ palette: ['#123456', null] }));
  });
  it('refuses a fourth picture, a picture that is not a sha256 and an image type, extra keys, and pictures that are not a list', async () => {
    const pic = { sha256: SHA, mediaType: 'image/png' };
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: [pic, pic, pic, pic] }));
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: [{ sha256: 'abc', mediaType: 'image/png' }] }));
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: [{ sha256: SHA, mediaType: 'text/html' }] }));
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: [{ sha256: SHA }] }));
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: [{ ...pic, url: 'https://example.com/x.png' }] }));
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: ['orgs/x/y'] }));
    await expectCheckViolation('design_map_rays_images_valid', ray({ images: pic }));
  });
});

describe('sir’s CMS, the overview and system (0172, 0173)', () => {
  it('a notes limit, extra storage and a backup request each refuse what cannot be one', async () => {
    const id = (await sql<{ id: string }[]>`insert into users (email) values ('limits-check@test') returning id`)[0]?.id ?? '';
    await expectCheckViolation('users_notes_limit_range', () => sql`update users set notes_limit = -1 where id = ${id}`);
    await expectCheckViolation('subscriptions_extra_storage_range', () => sql`update subscriptions set extra_storage_gb = 0 where org_id = ${ORG}`);
    await expectCheckViolation('platform_settings_backup_request', () => sql`update platform_settings set value = '"tomorrow"'::jsonb where key = 'backup.requestedAt'`);
    await expect(sql`update platform_settings set value = '"2026-12-07T10:00:00Z"'::jsonb where key = 'backup.requestedAt'`).resolves.toBeDefined();
    await sql`update platform_settings set value = null where key = 'backup.requestedAt'`;
  });
});

describe('sir’s CMS, the people pages (0170)', () => {
  it('orgs_house_type_valid and orgs_founded_year_range refuse what his table cannot show', async () => {
    await expectCheckViolation('orgs_house_type_valid', () => sql`update orgs set house_type = 'Bakery' where id = ${ORG}`);
    await expectCheckViolation('orgs_founded_year_range', () => sql`update orgs set founded_year = 1066 where id = ${ORG}`);
    await expect(sql`update orgs set house_type = null, founded_year = null where id = ${ORG}`).resolves.toBeDefined();
  });
});

describe('sir’s CMS, commerce and growth (0168)', () => {
  const tag = (): string => Math.random().toString(36).slice(2, 10);
  const brandId = async (): Promise<string> => (await sql<{ id: string }[]>`
    insert into cms_brands (name, kind, created_by) values (${`Brand ${tag()}`}, 'brand', ${userId}) returning id`)[0]?.id ?? '';

  it.each([
    ['cms_brands_name_usable', { name: '  ' }],
    ['cms_brands_city_usable', { city: ' ' }],
    ['cms_brands_kind_valid', { kind: 'shop' }],
    ['cms_brands_status_valid', { status: 'live' }],
  ] as [string, Record<string, string>][])('%s refuses its bad brand', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_brands ${sql({ name: `Brand ${tag()}`, kind: 'brand', created_by: userId, ...over })}`);
  });

  it.each([
    ['cms_shop_products_name_usable', { name: ' ' }],
    ['cms_shop_products_category_valid', { category: 'Hats' }],
    ['cms_shop_products_price_valid', { price_minor: '-1' }],
    ['cms_shop_products_stock_valid', { stock: '-1' }],
    ['cms_shop_products_sold_valid', { sold: '-3' }],
    ['cms_shop_products_fulfilment_valid', { fulfilment: 'drone' }],
    ['cms_shop_products_status_valid', { status: 'sold' }],
    ['cms_shop_products_description_usable', { description: '   ' }],
  ] as [string, Record<string, string>][])('%s refuses its bad product', async (name, over) => {
    const brand = await brandId();
    await expectCheckViolation(name, () => sql`insert into cms_shop_products ${sql({
      brand_id: brand, name: 'Hand-block kurta', category: 'Ethnic', price_minor: '120000', fulfilment: 'ready_to_ship', created_by: userId, ...over })}`);
  });

  const order = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = {
      customer: 'Asha Rao', source: 'shop', items: [{ name: 'Kurta', qty: 2, priceMinor: 1500 }], amount: 3000, mode: 'cod', status: 'pending',
      deliverTo: '12 Hill Road, Bandra', phone: null, paidAt: null, shippedAt: null, deliveredAt: null, refundedAt: null, failedAt: null, ...over,
    };
    return sql`insert into cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, status, deliver_to, phone,
        paid_at, shipped_at, delivered_at, refunded_at, failed_at)
      values (${ORG}, ${userId}, ${r['customer'] as string}, ${r['source'] as string}, ${sql.json(r['items'] as postgres.JSONValue)}, ${r['amount'] as number},
        ${r['mode'] as string}, ${r['status'] as string}, ${r['deliverTo'] as string}, ${r['phone'] as string | null},
        ${r['paidAt'] as string | null}, ${r['shippedAt'] as string | null}, ${r['deliveredAt'] as string | null},
        ${r['refundedAt'] as string | null}, ${r['failedAt'] as string | null})`;
  };
  it('keeps a well-formed order, and makes its lead', async () => {
    const before = Number((await sql<{ n: string }[]>`select count(*)::text as n from cms_leads where origin_kind = 'order'`)[0]?.n ?? '-1');
    await expect(order()()).resolves.toBeDefined();
    await expect(order({ status: 'delivered', paidAt: '2026-12-01T10:00:00Z', shippedAt: '2026-12-02T10:00:00Z', deliveredAt: '2026-12-03T10:00:00Z' })()).resolves.toBeDefined();
    expect(Number((await sql<{ n: string }[]>`select count(*)::text as n from cms_leads where origin_kind = 'order'`)[0]?.n ?? '-1')).toBe(before + 2);
  });
  it('refuses an order that is not whole', async () => {
    await expectCheckViolation('cms_orders_customer_usable', order({ customer: ' ' }));
    await expectCheckViolation('cms_orders_source_valid', order({ source: 'bazaar' }));
    await expectCheckViolation('cms_orders_items_valid', order({ items: [], amount: 0 }));
    await expectCheckViolation('cms_orders_items_valid', order({ items: [{ name: 'Kurta', qty: 0, priceMinor: 1500 }], amount: 0 }));
    await expectCheckViolation('cms_orders_items_valid', order({ items: [{ name: 'Kurta', qty: 1, priceMinor: 1500, colour: 'red' }], amount: 1500 }));
    await expectCheckViolation('cms_orders_items_valid', order({ items: [{ name: 'Kurta', qty: 1, priceMinor: 1500, productId: 'not-an-id' }], amount: 1500 }));
    await expectCheckViolation('cms_orders_amount_is_items', order({ amount: 2999 }));
    await expectCheckViolation('cms_orders_mode_valid', order({ mode: 'barter' }));
    await expectCheckViolation('cms_orders_status_valid', order({ status: 'lost' }));
    await expectCheckViolation('cms_orders_deliver_to_usable', order({ deliverTo: '  ' }));
    await expectCheckViolation('cms_orders_phone_shape', order({ phone: 'call me' }));
    // Each status carries its time, and a refund was of money that was paid.
    await expectCheckViolation('cms_orders_status_has_its_time', order({ status: 'paid' }));
    await expectCheckViolation('cms_orders_status_has_its_time', order({ status: 'shipped', paidAt: '2026-12-01T10:00:00Z' }));
    await expectCheckViolation('cms_orders_status_has_its_time', order({ status: 'delivered', shippedAt: '2026-12-02T10:00:00Z', deliveredAt: '2026-12-03T10:00:00Z' }));
    await expectCheckViolation('cms_orders_status_has_its_time', order({ status: 'refunded', refundedAt: '2026-12-03T10:00:00Z' }));
    await expectCheckViolation('cms_orders_status_has_its_time', order({ status: 'failed' }));
  });

  it.each([
    ['cms_leads_name_usable', { name: ' ' }],
    ['cms_leads_organisation_usable', { organisation: '' }],
    ['cms_leads_kind_valid', { kind: 'casting' }],
    ['cms_leads_source_valid', { source: 'billboard' }],
    ['cms_leads_stage_valid', { stage: 'maybe' }],
    ['cms_leads_value_valid', { value_minor: '-1' }],
    ['cms_leads_budget_usable', { budget_text: ' ' }],
    ['cms_leads_city_usable', { city: ' ' }],
    ['cms_leads_phone_shape', { phone: 'call me' }],
    ['cms_leads_email_shape', { email: 'nobody' }],
    ['cms_leads_origin_valid', { origin_kind: 'billboard' }],
  ] as [string, Record<string, string>][])('%s refuses its bad lead', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_leads ${sql({
      name: 'Asha Rao', kind: 'costume_supply', source: 'shop', origin_kind: 'order', origin_id: randomUUID(), ...over })}`);
  });

  it('a listing is rent or sell, in a usable city, with views never below nothing', async () => {
    const [l] = await sql<{ id: string }[]>`insert into market_listings (org_id, title, price_minor, currency, category, created_by)
      values (${ORG}, 'Court lehenga', 450000, 'INR', 'bridal', ${userId}) returning id`;
    const id = l?.id ?? '';
    await expectCheckViolation('market_listings_offer_valid', () => sql`update market_listings set offer = 'swap' where id = ${id}`);
    await expectCheckViolation('market_listings_city_usable', () => sql`update market_listings set city = '  ' where id = ${id}`);
    await expectCheckViolation('market_listings_views_valid', () => sql`update market_listings set views = -1 where id = ${id}`);
    const [pl] = await sql<{ id: string }[]>`insert into public_listings (listing_id, poster_org_id, poster_name, title, price_minor, currency, category)
      values (${id}, ${ORG}, 'Constraint Co', 'Court lehenga', 450000, 'INR', 'bridal') returning id`;
    const pub = pl?.id ?? '';
    await expectCheckViolation('public_listings_offer_valid', () => sql`update public_listings set offer = 'swap' where id = ${pub}`);
    await expectCheckViolation('public_listings_city_usable', () => sql`update public_listings set city = '' where id = ${pub}`);
    await expectCheckViolation('public_listings_review_valid', () => sql`update public_listings set review = 'maybe' where id = ${pub}`);
    // Who reviewed it and when: both or neither.
    await expectCheckViolation('public_listings_reviewed_whole', () => sql`update public_listings set reviewed_at = now() where id = ${pub}`);
  });

  it('platform_settings_market_review takes true or false and nothing else', async () => {
    await expectCheckViolation('platform_settings_market_review', () => sql`update platform_settings set value = '"on"'::jsonb where key = 'market.reviewListings'`);
    await expectCheckViolation('platform_settings_market_review', () => sql`update platform_settings set value = null where key = 'market.reviewListings'`);
  });

  it('a consult request and a call say how updates go, and a call has his statuses only', async () => {
    const [r] = await sql<{ id: string }[]>`insert into consult_requests (org_id, user_id, service, message, contact_name, contact_email)
      values (${ORG}, ${userId}, 'ask', 'Can you help?', 'Ira Sen', 'ira@consult.test') returning id`;
    await expectCheckViolation('consult_requests_updates_via_valid', () => sql`update consult_requests set updates_via = 'Pigeon' where id = ${r?.id ?? ''}`);
    const [c] = await sql<{ id: string }[]>`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email)
      values (${ORG}, ${userId}, 'Product demo', '2026-12-10', '11:30', 15, 'Asia/Kolkata', 'Ira Sen', 'ira@care.test') returning id`;
    await expectCheckViolation('call_requests_status_valid', () => sql`update call_requests set status = 'answered' where id = ${c?.id ?? ''}`);
    await expectCheckViolation('call_requests_updates_via_valid', () => sql`update call_requests set updates_via = 'Fax' where id = ${c?.id ?? ''}`);
    // The call about a demo is a lead; nothing is lost by refusing a status.
    expect((await sql<{ n: string }[]>`select count(*)::text as n from cms_leads where origin_kind = 'call_request' and origin_id = ${c?.id ?? ''}`)[0]?.n).toBe('1');
  });

  it('proposals_viewed_after_sent: nothing is viewed before it is sent', async () => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Viewed proposal') returning id`;
    const [pr] = await sql<{ id: string }[]>`insert into proposals (org_id, project_id, created_by) values (${ORG}, ${p?.id ?? ''}, ${userId}) returning id`;
    await expectCheckViolation('proposals_viewed_after_sent', () => sql`update proposals set viewed_at = now() where id = ${pr?.id ?? ''}`);
  });
});

describe('sir’s CMS, messaging (0166)', () => {
  it.each([
    ['cms_message_templates_key_shape', { key: 'Has Spaces' }],
    ['cms_message_templates_name_usable', { name: ' ' }],
    ['cms_message_templates_event_usable', { event: '' }],
    ['cms_message_templates_body_usable', { body: '   ' }],
  ] as [string, Record<string, string>][])('%s refuses its bad template', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_message_templates ${sql({ key: 'test_tpl', name: 'Test', event: 'System', body: 'Hello', ...over })}`);
  });

  const msg = (over: Record<string, string | null>) => () => sql`insert into cms_messages ${sql({ channel: 'SMS', template: 'Manual message', to_label: 'Asha', body: 'Hi', status: 'Failed', error: 'SMS is not connected yet.', ...over })}`;
  it.each([
    ['cms_messages_channel_valid', { channel: 'Pigeon' }],
    ['cms_messages_template_usable', { template: ' ' }],
    ['cms_messages_to_label_usable', { to_label: '' }],
    ['cms_messages_body_usable', { body: '  ' }],
    ['cms_messages_status_valid', { status: 'Delivered', error: null }],
    // Failed says why; nothing else does.
    ['cms_messages_failed_says_why', { status: 'Failed', error: null }],
    ['cms_messages_failed_says_why', { channel: 'Email', status: 'Queued', error: 'oops' }],
    ['cms_messages_mail_is_email', { mail_id: '00000000-0000-4000-8000-000000000001' }],
  ] as [string, Record<string, string | null>][])('%s refuses its bad message', async (name, over) => {
    await expectCheckViolation(name, msg(over));
  });
});

describe('sir’s CMS, our content (0167)', () => {
  type Over = Record<string, string | number | boolean | null>;
  const sha = (c: string): string => c.repeat(64);

  it.each([
    ['cms_images_sha_shape', { sha256: 'not-a-sha' }],
    ['cms_images_type_valid', { content_type: 'image/gif' }],
    ['cms_images_size_valid', { byte_size: 0 }],
    ['cms_images_size_valid', { byte_size: 8388609 }],
    ['cms_images_purpose_shape', { purpose: 'Has Spaces' }],
  ] as [string, Over][])('%s refuses its bad image', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_images ${sql({ sha256: sha('1'), content_type: 'image/png', byte_size: 1000, purpose: 'design', ...over })}`);
  });

  it('keeps a design that is free and one that is paid', async () => {
    await expect(sql`insert into cms_designs (title, category, price_rupees, status) values ('Court lehenga', 'Pattern', 0, 'Published')`).resolves.toBeDefined();
    await expect(sql`insert into cms_designs (title, category, price_rupees, status) values ('Greatcoat', 'Tech pack', 4500, 'In review')`).resolves.toBeDefined();
  });
  it.each([
    ['cms_designs_title_usable', { title: '   ' }],
    ['cms_designs_title_usable', { title: 'x'.repeat(121) }],
    ['cms_designs_category_valid', { category: 'Sketch' }],
    ['cms_designs_price_range', { price_rupees: -1 }],
    ['cms_designs_status_valid', { status: 'Live' }],
  ] as [string, Over][])('%s refuses its bad design', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_designs ${sql({ title: 'Royal bandhgala', category: 'Fit sheet', price_rupees: 0, status: 'Draft', ...over })}`);
  });

  it('keeps merchandise at ₹2,000 exactly', async () => {
    await expect(sql`insert into cms_merch_products (name, product_type, price_rupees, moq, template) values ('Poster', 'Poster', 2000, 25, 'Flat mockup')`).resolves.toBeDefined();
  });
  it.each([
    ['cms_merch_products_name_usable', { name: '' }],
    ['cms_merch_products_type_valid', { product_type: 'Sticker' }],
    // His rule: merchandise prices start at ₹2,000.
    ['cms_merch_products_price_floor', { price_rupees: 1999 }],
    ['cms_merch_products_moq_range', { moq: 0 }],
    ['cms_merch_products_stock_range', { stock: -1 }],
    ['cms_merch_products_sold_counted', { sold: -1 }],
    ['cms_merch_products_template_valid', { template: 'Photoshop' }],
    ['cms_merch_products_status_valid', { status: 'Published' }],
  ] as [string, Over][])('%s refuses its bad product', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_merch_products ${sql({ name: 'Film T-shirt', product_type: 'T-shirt', price_rupees: 2100, moq: 25, template: 'Fabric.js canvas', ...over })}`);
  });

  it('keeps a component with no region', async () => {
    await expect(sql`insert into cms_components (name, group_name, era, region) values ('Zardozi', 'Embroideries', 'Mughal', null)`).resolves.toBeDefined();
  });
  it.each([
    ['cms_components_name_usable', { name: ' ' }],
    ['cms_components_group_valid', { group_name: 'Footwear' }],
    ['cms_components_era_valid', { era: 'Victorian' }],
    ['cms_components_region_usable', { region: '  ' }],
    ['cms_components_status_valid', { status: 'In review' }],
  ] as [string, Over][])('%s refuses its bad component', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_components ${sql({ name: 'Ajrakh', group_name: 'Prints', era: 'Regional', region: 'Kutch', ...over })}`);
  });

  const chart = (over: { name?: string; unit?: string; note?: string; headers?: unknown; sizes?: unknown }) => () => sql`
    insert into cms_size_charts (name, unit, note, headers, sizes) values (
      ${over.name ?? `Chart ${Math.random().toString(36).slice(2)}`}, ${over.unit ?? 'cm'}, ${over.note ?? ''},
      ${sql.json((over.headers ?? ['Size', 'Chest', 'Waist']) as never)}, ${sql.json((over.sizes ?? [['S', 86, null], ['M', 91.5, 77]]) as never)})`;
  it('keeps a chart with an empty cell and a chart with no sizes yet', async () => {
    await expect(chart({})()).resolves.toBeDefined();
    await expect(chart({ sizes: [] })()).resolves.toBeDefined();
  });
  it('refuses a blank name, a unit he does not offer and a sprawling note', async () => {
    await expectCheckViolation('cms_size_charts_name_usable', chart({ name: '  ' }));
    await expectCheckViolation('cms_size_charts_unit_valid', chart({ unit: 'mm' }));
    await expectCheckViolation('cms_size_charts_note_bounded', chart({ note: 'x'.repeat(1001) }));
  });
  it.each([
    ['a lone label column', { headers: ['Size'], sizes: [] }],
    ['an unnamed column', { headers: ['Size', ' '] }],
    ['a column named twice', { headers: ['Size', 'Chest', 'chest'] }],
    ['a size shorter than the titles', { sizes: [['S', 86]] }],
    ['a size with no label', { sizes: [['', 86, 70]] }],
    ['a size named twice', { sizes: [['S', 86, 70], ['s', 90, 74]] }],
    ['a cell that is words', { sizes: [['S', 'large', 70]] }],
    ['a cell past 999', { sizes: [['S', 1000, 70]] }],
    ['a negative cell', { sizes: [['S', -1, 70]] }],
    ['titles that are not a list', { headers: { a: 'Size' } }],
  ] as [string, { headers?: unknown; sizes?: unknown }][])('cms_size_charts_shape refuses %s', async (_what, over) => {
    await expectCheckViolation('cms_size_charts_shape', chart(over));
  });

  it.each([
    ['cms_measurements_name_usable', { name: '' }],
    ['cms_measurements_area_valid', { body_area: 'Torso' }],
    ['cms_measurements_unit_valid', { unit: 'mm' }],
    ['cms_measurements_how_bounded', { how: 'x'.repeat(1001) }],
    ['cms_measurements_status_valid', { status: 'Live' }],
  ] as [string, Over][])('%s refuses its bad measurement', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_measurements ${sql({ name: `Measure ${Math.random().toString(36).slice(2)}`, body_area: 'Upper body', position: 99, ...over })}`);
  });
  it('his 22 definitions are there, word for word, ten of them required', async () => {
    const rows = await sql<{ name: string; required: boolean; how: string }[]>`select name, required, how from cms_measurements where position between 1 and 22 order by position`;
    expect(rows).toHaveLength(22);
    expect(rows.filter((r) => r.required).map((r) => r.name)).toEqual(['Chest', 'Bust', 'Under bust', 'Waist', 'Shoulder', 'Across back', 'Sleeve length', 'Armhole', 'Bicep', 'Height']);
    expect(rows.find((r) => r.name === 'Head circumference')?.how).toBe('Around the forehead, above the ears (for pagdi and caps).');
  });

  it('refuses an event he does not count, and one that names the wrong item', async () => {
    const [d] = await sql<{ id: string }[]>`insert into cms_designs (title, category) values ('Waistcoat set', 'Style board') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into cms_components (name, group_name, era) values ('Bandhani', 'Prints', 'Regional') returning id`;
    await expect(sql`insert into cms_content_events (kind, design_id) values ('design_download', ${d?.id ?? ''})`).resolves.toBeDefined();
    await expectCheckViolation('cms_content_events_kind_valid', () => sql`insert into cms_content_events (kind, design_id) values ('design_view', ${d?.id ?? ''})`);
    await expectCheckViolation('cms_content_events_names_its_item', () => sql`insert into cms_content_events (kind, component_id) values ('design_download', ${c?.id ?? ''})`);
    await expectCheckViolation('cms_content_events_names_its_item', () => sql`insert into cms_content_events (kind) values ('component_save')`);
    await expectCheckViolation('cms_content_events_names_its_item', () => sql`insert into cms_content_events (kind, design_id, component_id) values ('component_save', ${d?.id ?? ''}, ${c?.id ?? ''})`);
  });

  const card = (over: { kind?: string; item?: string; style?: unknown }) => () => sql`
    insert into cms_card_styles (kind, item_id, style) values (${over.kind ?? 'ds'}, ${over.item ?? `item-${Math.random().toString(36).slice(2)}`},
      ${sql.json((over.style ?? { accent: '#6a4fd0', rad: 16, sB: true, img: '' }) as never)})`;
  it('keeps his card style, and an empty one', async () => {
    await expect(card({ style: { sub: 'For the court scenes', desc: '', tag: 'Bestseller', badge: '', btn: 'View details', icon: 'pen', accent: '#6a4fd0',
      auto: true, hover: '#6a4fd0', bg: '#ffffff', rad: 16, img: sha('b'), sB: true, sP: true, sM: true, sT: true, sD: true, sBtn: true } })()).resolves.toBeDefined();
    await expect(card({ style: {} })()).resolves.toBeDefined();
  });
  it('refuses a kind he does not edit and an item named by anything but its identity', async () => {
    await expectCheckViolation('cms_card_styles_kind_valid', card({ kind: 'blog' }));
    await expectCheckViolation('cms_card_styles_item_shape', card({ item: 'row 3' }));
  });
  it.each([
    ['a list', ['accent']],
    ['a key he does not have', { glow: true }],
    ['a colour that is a word', { accent: 'purple' }],
    ['roundness past his slider', { rad: 29 }],
    ['half a pixel of roundness', { rad: 3.5 }],
    ['an icon he does not offer', { icon: 'rocket' }],
    ['a switch that is a word', { sB: 'yes' }],
    ['an image that is a path', { img: 'cms/../orgs/x' }],
    ['a description past its length', { desc: 'x'.repeat(401) }],
  ] as [string, unknown][])('cms_card_styles_style_valid refuses %s', async (_what, style) => {
    await expectCheckViolation('cms_card_styles_style_valid', card({ style }));
  });
});

describe('sir’s CMS, the site (0169)', () => {
  let n = 0;
  const slug = (): string => { n += 1; return `check-page-${n}`; };
  const page = (over: Record<string, unknown>) => () => sql`insert into cms_pages ${sql({ title: 'A page', slug: slug(), status: 'draft', ...over } as Record<string, string>)}`;

  it('takes a draft, and a published page that says when', async () => {
    await expect(page({})()).resolves.toBeDefined();
    await expect(page({ status: 'published', published_at: new Date().toISOString(), seo: 'A page | CostumeAI Studio' })()).resolves.toBeDefined();
  });
  it.each([
    ['cms_pages_title_usable', { title: '  ' }],
    ['cms_pages_title_usable', { title: 'x'.repeat(121) }],
    ['cms_pages_slug_shape', { slug: 'About Us' }],
    ['cms_pages_slug_shape', { slug: '/about-us' }],
    ['cms_pages_slug_shape', { slug: 'about--us' }],
    ['cms_pages_seo_usable', { seo: '   ' }],
    ['cms_pages_status_valid', { status: 'live', published_at: '2026-12-07T10:00:00Z' }],
    ['cms_pages_views_counted', { views: '-1' }],
    // Published, and never said when.
    ['cms_pages_published_dated', { status: 'published' }],
  ] as [string, Record<string, string>][])('%s refuses its bad page', async (name, over) => {
    await expectCheckViolation(name, page(over));
  });
  it('cms_pages_blocks_list refuses an object, and a list past sixty sections', async () => {
    await expectCheckViolation('cms_pages_blocks_list', () => sql`insert into cms_pages (title, slug, blocks) values ('A page', ${slug()}, '{"t":"hero"}'::jsonb)`);
    const many = Array.from({ length: 61 }, () => ({ t: 'text', h: 'H', body: 'B' }));
    await expectCheckViolation('cms_pages_blocks_list', () => sql`insert into cms_pages (title, slug, blocks) values ('A page', ${slug()}, ${sql.json(many)})`);
  });

  const item = (over: Record<string, unknown>) => () => sql`insert into cms_menu_items ${sql({ menu: 'top', code_key: 'abt', position: '0', ...over } as Record<string, string>)}`;
  it('takes a code item, an added one, and a group with an item under it', async () => {
    await expect(item({ code_key: 'check-top' })()).resolves.toBeDefined();
    await expect(item({ code_key: null, label: 'Lookbook' })()).resolves.toBeDefined();
    const [g] = await sql<{ id: string }[]>`insert into cms_menu_items (menu, code_key, position) values ('side', 'check-group', 0) returning id`;
    await expect(item({ menu: 'side', parent_id: g?.id ?? '', code_key: 'check-item' })()).resolves.toBeDefined();
  });
  it.each([
    ['cms_menu_items_menu_valid', { menu: 'footer' }],
    ['cms_menu_items_key_shape', { code_key: 'Has Space' }],
    ['cms_menu_items_key_shape', { code_key: '9lives' }],
    ['cms_menu_items_label_usable', { label: '   ' }],
    ['cms_menu_items_label_usable', { label: 'x'.repeat(81) }],
    // An added item with no name says nothing.
    ['cms_menu_items_says_what', { code_key: null, label: null }],
    // Only a code item is kept as removed.
    // (A real boolean: postgres.js writes any string to a boolean column as false.)
    ['cms_menu_items_removed_is_code', { code_key: null, label: 'Lookbook', removed: true }],
  ] as [string, Record<string, string | boolean | null>][])('%s refuses its bad menu item', async (name, over) => {
    await expectCheckViolation(name, item(over));
  });
  it('cms_menu_items_parent_in_side refuses a parent in the top menu; cms_menu_items_page_is_added refuses a page on a code item', async () => {
    const [g] = await sql<{ id: string }[]>`insert into cms_menu_items (menu, code_key, position) values ('side', 'check-parent', 0) returning id`;
    await expectCheckViolation('cms_menu_items_parent_in_side', item({ code_key: 'check-child', parent_id: g?.id ?? '' }));
    const [p] = await sql<{ id: string }[]>`insert into cms_pages (title, slug) values ('Linked', ${slug()}) returning id`;
    await expectCheckViolation('cms_menu_items_page_is_added', item({ code_key: 'check-linked', page_id: p?.id ?? '' }));
  });

  const banner = (over: Record<string, string>) => () => sql`insert into cms_banners ${sql({ title: 'Plan a movie', text: 'Inside your budget.', tint: '#8b6cf0', position: '0', ...over })}`;
  it.each([
    ['cms_banners_page_valid', { page: 'home' }],
    ['cms_banners_title_usable', { title: ' ' }],
    ['cms_banners_text_bounded', { text: 'x'.repeat(301) }],
    ['cms_banners_tint_hex', { tint: 'purple' }],
    ['cms_banners_tint_hex', { tint: '#8B6CF0' }],
  ] as [string, Record<string, string>][])('%s refuses its bad banner', async (name, over) => {
    await expectCheckViolation(name, banner(over));
  });

  const notice = (over: Record<string, string | null>) => () => sql`insert into cms_notices ${sql({ title: 'New: Consult us', text: '', kind: 'New', position: '0', ...over })}`;
  it('takes a notice with no dates, with one open end, and with both in order', async () => {
    await expect(notice({})()).resolves.toBeDefined();
    await expect(notice({ shows_until: '2026-12-31' })()).resolves.toBeDefined();
    await expect(notice({ shows_from: '2026-12-01', shows_until: '2026-12-31' })()).resolves.toBeDefined();
  });
  it.each([
    ['cms_notices_kind_valid', { kind: 'Warning' }],
    ['cms_notices_title_usable', { title: '  ' }],
    ['cms_notices_text_bounded', { text: 'x'.repeat(301) }],
    ['cms_notices_dates_ordered', { shows_from: '2026-02-01', shows_until: '2026-01-01' }],
  ] as [string, Record<string, string | null>][])('%s refuses its bad notice', async (name, over) => {
    await expectCheckViolation(name, notice(over));
  });
});

describe('sir’s CMS, the people (0165)', () => {
  const person = async (email: string): Promise<string> => (await sql<{ id: string }[]>`insert into users (email) values (${email}) returning id`)[0]?.id ?? '';

  it.each([
    ['users_phone_usable', { phone: 'call me' }],
    ['users_place_usable', { city: '   ' }],
    ['users_place_usable', { country: 'x'.repeat(81) }],
    ['users_approval_valid', { approval: 'maybe' }],
    ['users_kyc_status_valid', { kyc_status: 'done' }],
  ] as [string, Record<string, string>][])('%s refuses its bad value', async (name, over) => {
    const id = await person(`people-${name}-${Object.keys(over)[0] ?? ''}-${Math.random().toString(36).slice(2)}@test`);
    await expectCheckViolation(name, () => sql`update users set ${sql(over)} where id = ${id}`);
  });

  /* 0181 · sir's "What should we call you?": a blank name greets nobody and is refused; NULL is "not set". */
  it.each([
    ['users_call_name_usable', '   '],
    ['users_call_name_usable', 'x'.repeat(61)],
  ])('%s refuses %j', async (name, value) => {
    const id = await person(`call-${value.length}-${Math.random().toString(36).slice(2)}@test`);
    await expectCheckViolation(name, () => sql`update users set call_name = ${value} where id = ${id}`);
  });
  it('users_call_name_usable takes a short name, and NULL for none', async () => {
    const id = await person(`call-ok-${Math.random().toString(36).slice(2)}@test`);
    await sql`update users set call_name = 'Anu' where id = ${id}`;
    await sql`update users set call_name = null where id = ${id}`;
    expect((await sql<{ call_name: string | null }[]>`select call_name from users where id = ${id}`)[0]?.call_name).toBeNull();
  });

  it('platform_settings_signups_approval takes true or false and nothing else', async () => {
    await expectCheckViolation('platform_settings_signups_approval', () => sql`update platform_settings set value = '"yes"'::jsonb where key = 'signups.needApproval'`);
    await expectCheckViolation('platform_settings_signups_approval', () => sql`update platform_settings set value = null where key = 'signups.needApproval'`);
  });

  it.each([
    ['user_kyc_documents_kind_valid', { kind: 'passport' }],
    ['user_kyc_documents_key_shape', { storage_key: 'orgs/x/kyc.png' }],
    ['user_kyc_documents_sha_shape', { sha256: 'abc' }],
    ['user_kyc_documents_size_valid', { byte_size: '0' }],
    ['user_kyc_documents_type_valid', { content_type: 'image/gif' }],
  ] as [string, Record<string, string>][])('%s refuses its bad row', async (name, over) => {
    const id = await person(`kyc-${name}@test`);
    const sha = 'a'.repeat(64);
    await expectCheckViolation(name, () => sql`insert into user_kyc_documents ${sql({ user_id: id, kind: 'pan', storage_key: `kyc/${id}/${sha}`, sha256: sha, byte_size: '1000', content_type: 'image/png', ...over })}`);
  });

  it.each([
    ['login_events_device_shape', { device: 'Mozilla/5.0 (X11)' }],
  ] as [string, Record<string, string>][])('%s refuses free text as a device', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into login_events ${sql({ ok: 'true', device: 'Chrome · Windows', ...over })}`);
  });

  it('login_events_place_needs_person: a failed sign-in for nobody names no place', async () => {
    await expectCheckViolation('login_events_place_needs_person', () => sql`insert into login_events (user_id, ok, device, city) values (null, false, 'Chrome · Windows', 'Mumbai')`);
    await expect(sql`insert into login_events (user_id, ok, device) values (null, false, 'Chrome · Windows')`).resolves.toBeDefined();
  });

  it.each([
    ['user_events_module_usable', { module: ' ' }],
    ['user_events_action_usable', { action: '' }],
    ['user_events_item_usable', { item: '  ' }],
    ['user_events_path_shape', { path: 'home' }],
    ['user_events_level_valid', { level: 'debug' }],
    ['user_events_device_shape', { device: 'curl/8.0' }],
    ['user_events_ms_range', { ms: '-1' }],
  ] as [string, Record<string, string>][])('%s refuses its bad row', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into user_events ${sql({ user_id: userId, module: 'Notepad', action: 'Opened Notepad', device: 'Chrome · Mac', ...over })}`);
  });
});

describe('the CMS foundation (0164)', () => {
  /*
   * Sir's admin panel: which admin (users.admin_role, kept in step with
   * is_platform_admin by a trigger), invitations to his Admin team, his Roles
   * and permissions, and the audit log's reason, which his panel does not ask
   * for — so NULL is allowed, and decided first, while a reason that IS given
   * must still be a real one.
   */
  it('users_admin_role_valid refuses a role that is not one of his six', async () => {
    const id = await (async () => (await sql<{ id: string }[]>`insert into users (email) values ('role-check@test') returning id`)[0]?.id ?? '')();
    await expectCheckViolation('users_admin_role_valid', () => sql`update users set is_platform_admin = true, admin_role = 'boss' where id = ${id}`);
  });

  it('users_admin_role_iff_admin refuses a role without the flag — watched with the trigger that prevents it turned off', async () => {
    const id = (await sql<{ id: string }[]>`insert into users (email) values ('iff-check@test') returning id`)[0]?.id ?? '';
    // The trigger repairs both halves on every write, so the CHECK is the floor beneath it: proved by lifting the trigger.
    await sql`alter table users disable trigger users_admin_role_follows`;
    try {
      await expectCheckViolation('users_admin_role_iff_admin', () => sql`update users set admin_role = 'support' where id = ${id}`);
      await expectCheckViolation('users_admin_role_iff_admin', () => sql`update users set is_platform_admin = true where id = ${id}`);
    } finally {
      await sql`alter table users enable trigger users_admin_role_follows`;
    }
  });

  it('the trigger makes every older path that sets the flag a Super admin, and clearing it clears the role', async () => {
    const id = (await sql<{ id: string }[]>`insert into users (email, is_platform_admin) values ('flag-check@test', true) returning id`)[0]?.id ?? '';
    expect((await sql<{ r: string | null }[]>`select admin_role as r from users where id = ${id}`)[0]?.r).toBe('super_admin');
    await sql`update users set is_platform_admin = false where id = ${id}`;
    expect((await sql<{ r: string | null }[]>`select admin_role as r from users where id = ${id}`)[0]?.r).toBeNull();
  });

  const invite = (over: Record<string, unknown>) => () => sql`insert into cms_admin_invites ${sql({ email: 'team@costume.test', role: 'support', invited_by: userId, ...over } as Record<string, string>)}`;
  it.each([
    ['cms_admin_invites_email_shape', { email: 'Not An Email' }],
    ['cms_admin_invites_email_shape', { email: 'Upper@Costume.Test' }],
    ['cms_admin_invites_role_valid', { role: 'boss' }],
    ['cms_admin_invites_name_usable', { name: '   ' }],
  ] as [string, Record<string, unknown>][])('%s refuses its bad row', async (name, over) => {
    await expectCheckViolation(name, invite(over));
  });

  it.each([
    // Super admin is every module and is never stored: a row for it is refused.
    ['cms_role_permissions_role_valid', { role: 'super_admin' }],
    ['cms_role_permissions_module_valid', { module: 'Everything' }],
  ] as [string, Record<string, unknown>][])('%s refuses its bad row', async (name, over) => {
    await expectCheckViolation(name, () => sql`insert into cms_role_permissions ${sql({ role: 'analyst', module: 'Users', allowed: true, ...over } as Record<string, string | boolean>)}`);
  });

  it('admin_audit takes a NULL reason (none was asked) and still refuses one that is not a reason', async () => {
    await expect(sql`insert into admin_audit (actor_user_id, action, target_kind, target_id, reason) values (${userId}, 'design.publish', 'design', 'x', null)`).resolves.toBeDefined();
    await expectCheckViolation('admin_audit_reason_given', () => sql`insert into admin_audit (actor_user_id, action, target_kind, target_id, reason) values (${userId}, 'design.publish', 'design', 'x', '  ok  ')`);
    await expectCheckViolation('admin_audit_target_kind_valid', () => sql`insert into admin_audit (actor_user_id, action, target_kind, target_id) values (${userId}, 'design.publish', 'spaceship', 'x')`);
  });
});

describe('the notepad’s forms and tags (0161)', () => {
  const note = async (): Promise<string> => (await sql<{ id: string }[]>`
    insert into notepad_notes (org_id, user_id, title, body) values (${ORG}, ${userId}, 'Tagged', 'x') returning id`)[0]?.id ?? '';
  const tag = (noteId: string, over: Record<string, string | null>) => async () => sql`
    insert into notepad_note_tags (org_id, note_id, project_id, character_id, moodboard_id)
    values (${ORG}, ${noteId}, ${over['project'] ?? null}, ${over['character'] ?? null}, ${over['moodboard'] ?? null})`;
  it('keeps a note in each of its three forms, and a tag on a production or a character', async () => {
    for (const f of ['bullets', 'checklist', 'document']) {
      await expect(sql`insert into notepad_notes (org_id, user_id, body, format) values (${ORG}, ${userId}, 'x', ${f})`).resolves.toBeDefined();
    }
    const n = await note();
    await expect(tag(n, { project: projectId })()).resolves.toBeDefined();
    await expect(tag(n, { character: characterId })()).resolves.toBeDefined();
  });
  it('refuses a form a model would have to write, and a tag on nothing or on two things', async () => {
    await expectCheckViolation('notepad_notes_format_valid', async () => sql`insert into notepad_notes (org_id, user_id, body, format) values (${ORG}, ${userId}, 'x', 'summary')`);
    const n = await note();
    await expectCheckViolation('notepad_note_tags_one_target', tag(n, {}));
    await expectCheckViolation('notepad_note_tags_one_target', tag(n, { project: projectId, character: characterId }));
  });
});

describe('plan a collection (0160)', () => {
  const ctx = async (): Promise<{ project: string; other: string; vesna: string; elsewhere: string }> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Collection') returning id`;
    const [o] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Another film') returning id`;
    const project = p?.id ?? '';
    const other = o?.id ?? '';
    const ch = async (proj: string, name: string) => (await sql<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized)
      values (${ORG}, ${proj}, ${name}, ${`${name} ${Math.random()}`}) returning id`)[0]?.id ?? '';
    return { project, other, vesna: await ch(project, 'VESNA'), elsewhere: await ch(other, 'VESNA') };
  };
  const plan = (project: string, over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { budget: null, notes: null, ...over };
    return sql`insert into collection_plans (project_id, org_id, budget_minor, notes, updated_by)
      values (${project}, ${ORG}, ${r['budget'] as number | null}, ${r['notes'] as string | null}, ${userId})`;
  };
  const look = (c: { project: string }, over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { character: null, scene: null, description: null, garments: 1, cost: 0, status: 'idea', position: 0, ...over };
    return sql`insert into collection_looks (org_id, project_id, character_id, scene, description, garments, cost_minor, status, position, created_by)
      values (${ORG}, ${c.project}, ${r['character'] as string | null}, ${r['scene'] as string | null}, ${r['description'] as string | null},
              ${r['garments'] as number}, ${r['cost'] as number}, ${r['status'] as string}, ${r['position'] as number}, ${userId})`;
  };
  it('keeps a plan with nothing set and one with a budget and notes; a look for a character and one for the ensemble', async () => {
    const c = await ctx();
    await expect(plan(c.project)()).resolves.toBeDefined();
    await expect(plan(c.other, { budget: 180000000, notes: 'Wool, fur and one ember accent.' })()).resolves.toBeDefined();
    await expect(look(c, { character: c.vesna, scene: 'Sc 12', description: 'Officer greatcoat', garments: 3, cost: 8600000, status: 'sourcing' })()).resolves.toBeDefined();
    await expect(look(c, { position: 1 })()).resolves.toBeDefined();
  });
  it('refuses a negative or impossible budget and blank or overlong notes', async () => {
    const c = await ctx();
    await expectCheckViolation('collection_plans_budget_valid', plan(c.project, { budget: -1 }));
    await expectCheckViolation('collection_plans_budget_valid', plan(c.project, { budget: 1000000000000001 }));
    await expectCheckViolation('collection_plans_notes_usable', plan(c.project, { notes: '   ' }));
    await expectCheckViolation('collection_plans_notes_usable', plan(c.project, { notes: 'x'.repeat(4001) }));
  });
  it('refuses a blank scene or look, garments or cost out of range, an unknown status and a negative position', async () => {
    const c = await ctx();
    await expectCheckViolation('collection_looks_scene_usable', look(c, { scene: '  ' }));
    await expectCheckViolation('collection_looks_scene_usable', look(c, { scene: 'x'.repeat(61) }));
    await expectCheckViolation('collection_looks_description_usable', look(c, { description: ' ' }));
    await expectCheckViolation('collection_looks_description_usable', look(c, { description: 'x'.repeat(301) }));
    await expectCheckViolation('collection_looks_garments_valid', look(c, { garments: -1 }));
    await expectCheckViolation('collection_looks_garments_valid', look(c, { garments: 501 }));
    await expectCheckViolation('collection_looks_cost_valid', look(c, { cost: -1 }));
    await expectCheckViolation('collection_looks_status_valid', look(c, { status: 'done' }));
    await expectCheckViolation('collection_looks_position_valid', look(c, { position: -1 }));
  });
  it('refuses a look whose character belongs to another production', async () => {
    const c = await ctx();
    let caught: { code?: string; constraint_name?: string } | undefined;
    try { await look(c, { character: c.elsewhere })(); } catch (error) { caught = error as { code?: string; constraint_name?: string }; }
    expect(caught?.code, 'the other film\u2019s character was ACCEPTED').toBe('23503');
    expect(caught?.constraint_name).toBe('collection_looks_character_fk');
  });
});

/*
 * 0151 — SCHEDULES AND CALL SHEETS: a production's fittings, shoot days and
 * meetings; the costumes a fitting is for and the scenes a shoot day shoots;
 * one call sheet per shoot day, its per-character calls, and who it was sent
 * to (or not, and why). Each refusal is an INSERT of the offending row, named
 * by the constraint that refused it.
 */
describe('schedules and call sheets (0151)', () => {
  const KEY = `p:${'e'.repeat(32)}`;
  const ctx = async (): Promise<{ project: string; other: string; vesna: string; drag: string; elsewhere: string; coat: string; dragCoat: string }> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Schedules') returning id`;
    const [o] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Elsewhere') returning id`;
    const project = p?.id ?? '';
    const other = o?.id ?? '';
    const ch = async (proj: string, name: string) => (await sql<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized)
      values (${ORG}, ${proj}, ${name}, ${`${name} ${Math.random()}`}) returning id`)[0]?.id ?? '';
    const vesna = await ch(project, 'VESNA');
    const drag = await ch(project, 'DRAGUTIN MILOSAVLJEVIC');
    const elsewhere = await ch(other, 'VESNA');
    const co = async (c: string) => (await sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
      values (${ORG}, ${project}, ${c}, 'Greatcoat') returning id`)[0]?.id ?? '';
    return { project, other, vesna, drag, elsewhere, coat: await co(vesna), dragCoat: await co(drag) };
  };
  const event = (c: { project: string }, over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { kind: 'shoot', title: null, date: '2027-01-10', starts: '07:00', ends: null, place: null, character: null, notes: null, status: 'planned', ...over };
    return sql<{ id: string }[]>`insert into schedule_events (org_id, project_id, kind, title, on_date, starts_at, ends_at, place, character_id, notes, status, created_by)
      values (${ORG}, ${(r['project'] as string | undefined) ?? c.project}, ${r['kind'] as string}, ${r['title'] as string | null}, ${r['date'] as string},
              ${r['starts'] as string | null}, ${r['ends'] as string | null}, ${r['place'] as string | null}, ${r['character'] as string | null},
              ${r['notes'] as string | null}, ${r['status'] as string}, ${userId}) returning id`;
  };

  it('keeps a fitting with its costumes, a shoot day with its scenes in order, and a meeting', async () => {
    const c = await ctx();
    const [fit] = await event(c, { kind: 'fitting', character: c.vesna, starts: '10:00', ends: '11:30', place: 'Wardrobe room' })();
    await expect(sql`insert into schedule_event_costumes (org_id, project_id, event_id, character_id, costume_id)
      values (${ORG}, ${c.project}, ${fit?.id ?? ''}, ${c.vesna}, ${c.coat})`).resolves.toBeDefined();
    const [day] = await event(c, { place: 'Unit base, Studio 4', notes: 'Rain cover on standby' })();
    await expect(sql`insert into schedule_event_scenes (org_id, project_id, event_id, scene_key, scene_label, sort)
      values (${ORG}, ${c.project}, ${day?.id ?? ''}, ${KEY}, 'INT. WAR ROOM - NIGHT', 0)`).resolves.toBeDefined();
    await expect(sql`insert into schedule_event_scenes (org_id, project_id, event_id, scene_key, scene_label, sort)
      values (${ORG}, ${c.project}, ${day?.id ?? ''}, 'a:4', 'EXT. HARBOUR - DAY', 1)`).resolves.toBeDefined();
    await expect(event(c, { kind: 'other', title: 'Look review with the director', starts: null })()).resolves.toBeDefined();
  });

  it('refuses a kind or status it does not know, a fitting with no character, and a character on anything else', async () => {
    const c = await ctx();
    await expectCheckViolation('schedule_events_kind_valid', event(c, { kind: 'rehearsal' }));
    await expectCheckViolation('schedule_events_status_valid', event(c, { status: 'maybe' }));
    await expectCheckViolation('schedule_events_fitting_names_character', event(c, { kind: 'fitting' }));
    await expectCheckViolation('schedule_events_fitting_names_character', event(c, { character: c.vesna }));
  });

  it('refuses a meeting with no title, and a blank title, place or note', async () => {
    const c = await ctx();
    await expectCheckViolation('schedule_events_other_titled', event(c, { kind: 'other' }));
    await expectCheckViolation('schedule_events_title_usable', event(c, { title: '  ' }));
    await expectCheckViolation('schedule_events_place_usable', event(c, { place: ' ' }));
    await expectCheckViolation('schedule_events_notes_usable', event(c, { notes: '' }));
  });

  it('refuses an end with no start, an end at the minute it starts, and a date no production keeps', async () => {
    const c = await ctx();
    await expectCheckViolation('schedule_events_times_ordered', event(c, { starts: null, ends: '09:00' }));
    // 0159: an end equal to the start is a zero-length or a 24-hour booking — neither is meant.
    await expectCheckViolation('schedule_events_times_ordered', event(c, { starts: '10:00', ends: '10:00' }));
    await expectCheckViolation('schedule_events_date_sane', event(c, { date: '1899-12-31' }));
  });

  it('keeps a night shoot: an end earlier than the start is the next day (0159)', async () => {
    const c = await ctx();
    await expect(event(c, { starts: '18:00', ends: '02:00' })()).resolves.toHaveLength(1);
    await expect(event(c, { starts: '10:00', ends: '09:00' })()).resolves.toHaveLength(1);
  });

  it('refuses a fitting for a character of another production', async () => {
    const c = await ctx();
    await expect(event(c, { kind: 'fitting', character: c.elsewhere })()).rejects.toMatchObject({ code: '23503', constraint_name: 'schedule_events_character_fk' });
  });

  it('refuses a costume on a shoot day, and a costume of another character than the fitting\'s', async () => {
    const c = await ctx();
    const [day] = await event(c)();
    await expectCheckViolation('schedule_event_costumes_on_a_fitting', () => sql`insert into schedule_event_costumes (org_id, project_id, event_id, event_kind, character_id, costume_id)
      values (${ORG}, ${c.project}, ${day?.id ?? ''}, 'shoot', ${c.vesna}, ${c.coat})`);
    await expect(sql`insert into schedule_event_costumes (org_id, project_id, event_id, character_id, costume_id)
      values (${ORG}, ${c.project}, ${day?.id ?? ''}, ${c.vesna}, ${c.coat})`).rejects.toMatchObject({ code: '23503', constraint_name: 'schedule_event_costumes_event_fk' });
    const [fit] = await event(c, { kind: 'fitting', character: c.vesna })();
    await expect(sql`insert into schedule_event_costumes (org_id, project_id, event_id, character_id, costume_id)
      values (${ORG}, ${c.project}, ${fit?.id ?? ''}, ${c.drag}, ${c.dragCoat})`).rejects.toMatchObject({ code: '23503', constraint_name: 'schedule_event_costumes_character_fk' });
    await expect(sql`insert into schedule_event_costumes (org_id, project_id, event_id, character_id, costume_id)
      values (${ORG}, ${c.project}, ${fit?.id ?? ''}, ${c.vesna}, ${c.dragCoat})`).rejects.toMatchObject({ code: '23503', constraint_name: 'schedule_event_costumes_costume_fk' });
  });

  it('refuses a scene that is a row id rather than its derived key, a blank label, an order out of range, and a scene on a fitting', async () => {
    const c = await ctx();
    const [day] = await event(c)();
    const scene = (key: string, label: string, sort: number, kind = 'shoot', id = day?.id ?? '') => () => sql`insert into schedule_event_scenes (org_id, project_id, event_id, event_kind, scene_key, scene_label, sort)
      values (${ORG}, ${c.project}, ${id}, ${kind}, ${key}, ${label}, ${sort})`;
    await expectCheckViolation('schedule_event_scenes_key_shape', scene('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'X', 0));
    await expectCheckViolation('schedule_event_scenes_key_shape', scene('p:abc', 'X', 0));
    await expectCheckViolation('schedule_event_scenes_label_usable', scene(KEY, ' ', 0));
    await expectCheckViolation('schedule_event_scenes_sort_valid', scene(KEY, 'X', -1));
    await expectCheckViolation('schedule_event_scenes_on_a_shoot_day', scene(KEY, 'X', 0, 'fitting'));
    const [fit] = await event(c, { kind: 'fitting', character: c.vesna })();
    await expect(scene(KEY, 'X', 0, 'shoot', fit?.id ?? '')()).rejects.toMatchObject({ code: '23503', constraint_name: 'schedule_event_scenes_event_fk' });
  });

  it('keeps one call sheet per shoot day, refuses one for a fitting, and a blank note', async () => {
    const c = await ctx();
    const [day] = await event(c)();
    const sheet = (id: string, kind = 'shoot', notes: string | null = null) => () => sql`insert into call_sheets (org_id, project_id, event_id, event_kind, notes)
      values (${ORG}, ${c.project}, ${id}, ${kind}, ${notes})`;
    await expect(sheet(day?.id ?? '', 'shoot', 'Breakfast from 06:30')()).resolves.toBeDefined();
    await expect(sheet(day?.id ?? '')()).rejects.toMatchObject({ code: '23505', constraint_name: 'call_sheets_one_per_day' });
    const [other] = await event(c)();
    await expectCheckViolation('call_sheets_notes_usable', sheet(other?.id ?? '', 'shoot', '  '));
    await expectCheckViolation('call_sheets_for_a_shoot_day', sheet(other?.id ?? '', 'fitting'));
    const [fit] = await event(c, { kind: 'fitting', character: c.vesna })();
    await expect(sheet(fit?.id ?? '')()).rejects.toMatchObject({ code: '23503', constraint_name: 'call_sheets_event_fk' });
  });

  const withSheet = async () => {
    const c = await ctx();
    const [day] = await event(c)();
    const [sh] = await sql<{ id: string }[]>`insert into call_sheets (org_id, project_id, event_id) values (${ORG}, ${c.project}, ${day?.id ?? ''}) returning id`;
    return { ...c, sheet: sh?.id ?? '' };
  };

  it('keeps a character\'s own call, refuses one that says nothing, a blank note, and a character of another production', async () => {
    const c = await withSheet();
    const call = (character: string, time: string | null, notes: string | null) => () => sql`insert into call_sheet_calls (org_id, project_id, sheet_id, character_id, call_time, notes)
      values (${ORG}, ${c.project}, ${c.sheet}, ${character}, ${time}, ${notes})`;
    await expect(call(c.vesna, '06:15', 'Straight to wardrobe')()).resolves.toBeDefined();
    await expectCheckViolation('call_sheet_calls_says_something', call(c.drag, null, null));
    await expectCheckViolation('call_sheet_calls_notes_usable', call(c.drag, '07:00', ' '));
    await expect(call(c.elsewhere, '07:00', null)()).rejects.toMatchObject({ code: '23503', constraint_name: 'call_sheet_calls_character_fk' });
  });

  it('keeps who a sheet was sent to and who it could not reach, and refuses a send that contradicts its outcome', async () => {
    const c = await withSheet();
    const [m] = await sql<{ id: string }[]>`insert into mail_outbox (org_id, to_email, subject, text_body, kind, created_by)
      values (${ORG}, 'anika@cast.test', 'Call sheet', 'Your call.', 'notify', ${userId}) returning id`;
    const mail = m?.id ?? '';
    const send = (over: Record<string, unknown>) => () => {
      const r: Record<string, unknown> = { name: 'VESNA', performer: 'Anika Rao', email: 'anika@cast.test', outcome: 'queued', mail, ...over };
      return sql`insert into call_sheet_sends (org_id, project_id, sheet_id, batch_id, character_id, character_name, performer_name, to_email, outcome, mail_id, sent_by)
        values (${ORG}, ${c.project}, ${c.sheet}, ${'44444444-4444-4444-8444-444444444444'}, ${c.vesna}, ${r['name'] as string}, ${r['performer'] as string | null},
                ${r['email'] as string | null}, ${r['outcome'] as string}, ${r['mail'] as string | null}, ${userId})`;
    };
    await expect(send({})()).resolves.toBeDefined();
    await expect(send({ performer: null, email: null, outcome: 'no_actor', mail: null })()).resolves.toBeDefined();
    await expect(send({ email: null, outcome: 'no_email', mail: null })()).resolves.toBeDefined();
    await expectCheckViolation('call_sheet_sends_outcome_valid', send({ outcome: 'bounced' }));
    await expectCheckViolation('call_sheet_sends_queued_has_mail', send({ mail: null }));
    await expectCheckViolation('call_sheet_sends_queued_has_mail', send({ outcome: 'no_email' }));
    await expectCheckViolation('call_sheet_sends_no_actor_iff', send({ outcome: 'no_actor', email: null, mail: null }));
    await expectCheckViolation('call_sheet_sends_no_actor_iff', send({ performer: null }));
    await expectCheckViolation('call_sheet_sends_names_usable', send({ name: ' ' }));
    await expectCheckViolation('call_sheet_sends_names_usable', send({ performer: '' }));
    await expectCheckViolation('call_sheet_sends_email_shape', send({ email: 'not an address' }));
  });
});

/*
 * 0156 — THE RESEARCH BOX'S DOCUMENTS: a file kept for research (an attachment
 * or a book), what its text came to, and its passages. Each refusal is an
 * INSERT of the offending row, named by the constraint that refused it.
 */
describe('research documents (0156)', () => {
  const file = async (): Promise<string> => {
    const sha = `${Math.random().toString(16).slice(2)}${'f'.repeat(64)}`.slice(0, 64);
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'document', ${`orgs/${ORG}/projects/org/${sha}`}, ${sha}, 10, 'application/pdf', 'book.pdf', ${userId}) returning id`;
    return f?.id ?? '';
  };
  const doc = (over: Record<string, unknown> = {}, fileId?: string) => async () => {
    const r: Record<string, unknown> = { kind: 'book', title: 'Costume through the ages', type: 'application/pdf', pagesKnown: true, count: 1, state: 'text', ...over };
    const f = fileId ?? await file();
    return sql<{ id: string }[]>`insert into research_documents (org_id, file_id, kind, title, content_type, pages_known, passage_count, text_state, created_by)
      values (${ORG}, ${f}, ${r['kind'] as string}, ${r['title'] as string}, ${r['type'] as string}, ${r['pagesKnown'] as boolean},
              ${r['count'] as number}, ${r['state'] as string}, ${userId}) returning id`;
  };
  it('keeps a book whose text was read, and an attachment with none to read', async () => {
    await expect(doc()()).resolves.toBeDefined();
    await expect(doc({ kind: 'attachment', type: 'image/png', pagesKnown: false, count: 0, state: 'no_text' })()).resolves.toBeDefined();
    await expect(doc({ kind: 'attachment', pagesKnown: false, count: 0, state: 'unreadable' })()).resolves.toBeDefined();
  });
  it('refuses another kind, a blank title or type, an unknown state, and passages that do not match what was read', async () => {
    await expectCheckViolation('research_documents_kind_valid', doc({ kind: 'magazine' }));
    await expectCheckViolation('research_documents_title_usable', doc({ title: ' ' }));
    await expectCheckViolation('research_documents_type_usable', doc({ type: '' }));
    // count 0: a state that is not 'text' with no passages leaves passages_match satisfied, so only the state is wrong.
    await expectCheckViolation('research_documents_state_valid', doc({ state: 'guessed', count: 0 }));
    await expectCheckViolation('research_documents_passages_match', doc({ state: 'text', count: 0 }));
    await expectCheckViolation('research_documents_passages_match', doc({ state: 'no_text', count: 3 }));
    await expectCheckViolation('research_documents_passages_match', doc({ count: -1 }));
  });
  it('reads one file once per use, and the reading goes when the file goes', async () => {
    const f = await file();
    const [d] = await doc({}, f)();
    await expect(doc({}, f)()).rejects.toMatchObject({ code: '23505', constraint_name: 'research_documents_one_per_file' });
    await expect(doc({ kind: 'attachment' }, f)()).resolves.toBeDefined();
    await sql`insert into research_document_passages (org_id, document_id, page_no, seq, text) values (${ORG}, ${d?.id ?? ''}, 1, 1, 'Ruffs were starched stiff.')`;
    await sql`delete from org_files where id = ${f}`;
    const left = await sql<{ n: number }[]>`select count(*)::int as n from research_documents where file_id = ${f}`;
    const passages = await sql<{ n: number }[]>`select count(*)::int as n from research_document_passages where document_id = ${d?.id ?? ''}`;
    expect([left[0]?.n, passages[0]?.n]).toEqual([0, 0]);
  });
  const passage = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { page: 12, seq: 1, text: 'The farthingale held the skirt out from the hips.', ...over };
    const [d] = await doc()();
    return sql`insert into research_document_passages (org_id, document_id, page_no, seq, text)
      values (${ORG}, ${d?.id ?? ''}, ${r['page'] as number | null}, ${r['seq'] as number}, ${r['text'] as string})`;
  };
  it('keeps a passage on a page, and one with no page', async () => {
    await expect(passage()()).resolves.toBeDefined();
    await expect(passage({ page: null })()).resolves.toBeDefined();
  });
  it('refuses a page or place below one, and blank or over-long text', async () => {
    await expectCheckViolation('research_document_passages_page_positive', passage({ page: 0 }));
    await expectCheckViolation('research_document_passages_seq_positive', passage({ seq: 0 }));
    await expectCheckViolation('research_document_passages_text_usable', passage({ text: '   ' }));
    await expectCheckViolation('research_document_passages_text_usable', passage({ text: 'x'.repeat(1501) }));
  });
  it('keeps one passage per place in a document', async () => {
    const [d] = await doc()();
    const put = () => sql`insert into research_document_passages (org_id, document_id, page_no, seq, text) values (${ORG}, ${d?.id ?? ''}, 1, 1, 'Once.')`;
    await expect(put()).resolves.toBeDefined();
    await expect(put()).rejects.toMatchObject({ code: '23505', constraint_name: 'research_document_passages_one_per_seq' });
  });
});

/**
 * 0157 — SCENE RESEARCH: a designer's word on a production's scenes (by derived key), its story, its costumes
 * (by change key) and its characters' skin tones. Every column is NULL until set; each refusal is an INSERT of
 * the offending row, named by the constraint that refused it.
 */
describe('scene research (0157)', () => {
  const KEY = `p:${'a'.repeat(32)}`;
  const production = async (): Promise<string> => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Scene research') returning id`;
    return p?.id ?? '';
  };
  const character = async (project: string, name: string): Promise<string> => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${project}, ${name}, ${name}) returning id`;
    return c?.id ?? '';
  };
  const scene = (over: Record<string, unknown> = {}) => async () => {
    const project = (over['project'] as string | undefined) ?? await production();
    const r: Record<string, unknown> = { key: KEY, light: null, colour: null, tension: null, action: null, dialogue: null, emotion: null, intent: null,
      focal: null, drama: null, takeaway: null, stage: null, who: null, what: null, why: null, ...over };
    return sql`insert into scene_research_scenes (org_id, project_id, scene_key, light, set_colour, tension, action, dialogue, emotion, intent,
        focal_character_id, drama, takeaway, pixar_stage, statement_who, statement_what, statement_why)
      values (${ORG}, ${project}, ${r['key'] as string}, ${r['light'] as string | null}, ${r['colour'] as string | null}, ${r['tension'] as number | null},
        ${r['action'] as number | null}, ${r['dialogue'] as string | null}, ${r['emotion'] as string | null}, ${r['intent'] as string | null},
        ${r['focal'] as string | null}, ${r['drama'] as string | null}, ${r['takeaway'] as string | null}, ${r['stage'] as number | null},
        ${r['who'] as string | null}, ${r['what'] as string | null}, ${r['why'] as string | null})`;
  };
  it('keeps a scene nobody has said anything about, and one fully described', async () => {
    await expect(scene()()).resolves.toBeDefined();
    const p = await production();
    const vesna = await character(p, 'VESNA');
    await expect(scene({ project: p, key: `m:${'b'.repeat(16)}`, light: 'Low-key lamp light', colour: '#2a2d33', tension: 9, action: 2, dialogue: 'heavy',
      emotion: 'betrayal', intent: 'reveal', focal: vesna, drama: 'VESNA is exposed.', takeaway: 'The decision point.', stage: 5,
      who: 'VESNA', what: 'Pale shirtsleeves', why: 'feel betrayal' })()).resolves.toBeDefined();
    await expect(scene({ project: p, key: 'a:7' })()).resolves.toBeDefined();
  });
  it('refuses a row id for a scene, and every value outside his scales and words', async () => {
    await expectCheckViolation('scene_research_scenes_key_shape', scene({ key: '11111111-1111-4111-8111-111111111111' }));
    await expectCheckViolation('scene_research_scenes_key_shape', scene({ key: 'p:short' }));
    await expectCheckViolation('scene_research_scenes_light_usable', scene({ light: '   ' }));
    await expectCheckViolation('scene_research_scenes_set_colour_hex', scene({ colour: '#2A2D33' }));
    await expectCheckViolation('scene_research_scenes_set_colour_hex', scene({ colour: 'charcoal' }));
    await expectCheckViolation('scene_research_scenes_tension_range', scene({ tension: 11 }));
    await expectCheckViolation('scene_research_scenes_tension_range', scene({ tension: -1 }));
    await expectCheckViolation('scene_research_scenes_action_range', scene({ action: 11 }));
    await expectCheckViolation('scene_research_scenes_dialogue_valid', scene({ dialogue: 'loud' }));
    await expectCheckViolation('scene_research_scenes_emotion_valid', scene({ emotion: 'joy' }));
    await expectCheckViolation('scene_research_scenes_intent_valid', scene({ intent: 'montage' }));
    await expectCheckViolation('scene_research_scenes_pixar_stage_range', scene({ stage: 7 }));
    await expectCheckViolation('scene_research_scenes_pixar_stage_range', scene({ stage: 0 }));
    await expectCheckViolation('scene_research_scenes_drama_usable', scene({ drama: ' ' }));
    await expectCheckViolation('scene_research_scenes_takeaway_usable', scene({ takeaway: ' ' }));
    await expectCheckViolation('scene_research_scenes_statement_usable', scene({ why: ' ' }));
  });
  it('refuses a focal character of another production', async () => {
    const elsewhere = await character(await production(), 'VESNA');
    await expect(scene({ focal: elsewhere })()).rejects.toMatchObject({ code: '23503', constraint_name: 'scene_research_scenes_focal_fk' });
  });
  it('removing the focal character clears only the focal, and keeps the scene\'s other words', async () => {
    const p = await production();
    const vesna = await character(p, 'VESNA');
    await scene({ project: p, focal: vesna, tension: 6 })();
    await sql`delete from characters where id = ${vesna}`;
    expect(await sql`select focal_character_id, tension from scene_research_scenes where project_id = ${p}`).toEqual([{ focal_character_id: null, tension: 6 }]);
  });

  const story = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { hinge: null, shape: null, culture: 'global', ...over };
    return sql`insert into scene_research_story (project_id, org_id, hinge_key, shape, culture)
      values (${await production()}, ${ORG}, ${r['hinge'] as string | null}, ${r['shape'] as string | null}, ${r['culture'] as string})`;
  };
  it('keeps a story with nothing set, and one with a hinge and a shape', async () => {
    await expect(story()()).resolves.toBeDefined();
    await expect(story({ hinge: KEY, shape: 'mystery', culture: 'india' })()).resolves.toBeDefined();
  });
  it('refuses a hinge that is not a scene key, a shape he does not draw, and a colour layer he does not offer', async () => {
    await expectCheckViolation('scene_research_story_keys_shape', story({ hinge: 'scene 9' }));
    await expectCheckViolation('scene_research_story_shape_valid', story({ shape: 'tragedy' }));
    await expectCheckViolation('scene_research_story_culture_valid', story({ culture: 'france' }));
  });

  const step = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { step: 1, answer: null, note: null, ...over };
    return sql`insert into scene_research_system (project_id, org_id, step, answer, note)
      values (${await production()}, ${ORG}, ${r['step'] as number}, ${r['answer'] as string | null}, ${r['note'] as string | null})`;
  };
  it('keeps a step unanswered, and one answered with a note', async () => {
    await expect(step()()).resolves.toBeDefined();
    await expect(step({ step: 7, answer: 'no', note: 'Breakdown sheets first.' })()).resolves.toBeDefined();
  });
  it('refuses an eighth step, an answer that is not yes or no, and a blank note', async () => {
    await expectCheckViolation('scene_research_system_step_range', step({ step: 8 }));
    await expectCheckViolation('scene_research_system_step_range', step({ step: 0 }));
    await expectCheckViolation('scene_research_system_answer_valid', step({ answer: 'maybe' }));
    await expectCheckViolation('scene_research_system_note_usable', step({ note: '  ' }));
  });

  const look = (over: Record<string, unknown> = {}) => async () => {
    const r: Record<string, unknown> = { key: `c:VESNA:${KEY}`, colour: null, accent: null, silhouette: null, texture: null, motif: null, fabric: null, ...over };
    return sql`insert into scene_research_looks (org_id, project_id, change_key, colour, accent, silhouette, texture, motif, fabric)
      values (${ORG}, ${await production()}, ${r['key'] as string}, ${r['colour'] as string | null}, ${r['accent'] as string | null},
        ${r['silhouette'] as string | null}, ${r['texture'] as number | null}, ${r['motif'] as string | null}, ${r['fabric'] as string | null})`;
  };
  it('keeps a costume nobody has described, and one described in full', async () => {
    await expect(look()()).resolves.toBeDefined();
    await expect(look({ key: `c:DRAGUTIN MILOSAVLJEVIC:a:3`, colour: '#3b4a3a', accent: '#b9822a', silhouette: 'structured', texture: 5, motif: 'brass button', fabric: 'wool gabardine' })()).resolves.toBeDefined();
  });
  it('refuses a costume named by anything but its change key, and every value outside his scales and words', async () => {
    await expectCheckViolation('scene_research_looks_key_shape', look({ key: 'c:VESNA:x' }));
    await expectCheckViolation('scene_research_looks_key_shape', look({ key: '11111111-1111-4111-8111-111111111111' }));
    await expectCheckViolation('scene_research_looks_colours_hex', look({ colour: 'olive' }));
    await expectCheckViolation('scene_research_looks_colours_hex', look({ accent: '#B9822A' }));
    await expectCheckViolation('scene_research_looks_silhouette_valid', look({ silhouette: 'boxy' }));
    await expectCheckViolation('scene_research_looks_texture_range', look({ texture: 11 }));
    await expectCheckViolation('scene_research_looks_words_usable', look({ motif: '  ' }));
    await expectCheckViolation('scene_research_looks_words_usable', look({ fabric: ' ' }));
  });

  it('keeps a skin tone on his scale or none, refuses a seventh, and refuses a character of another production', async () => {
    const p = await production();
    const vesna = await character(p, 'VESNA');
    const alexei = await character(p, 'ALEXEI');
    const other = await character(await production(), 'VESNA');
    const tone = (c: string, t: number | null, project = p) => async () =>
      sql`insert into scene_research_characters (character_id, org_id, project_id, skin_tone) values (${c}, ${ORG}, ${project}, ${t})`;
    await expect(tone(vesna, 3)()).resolves.toBeDefined();
    await expect(tone(alexei, null)()).resolves.toBeDefined();
    await expectCheckViolation('scene_research_characters_skin_tone_range', tone(await character(p, 'NADIA'), 7));
    await expect(tone(other, 2)()).rejects.toMatchObject({ code: '23503', constraint_name: 'scene_research_characters_character_fk' });
  });
});

/*
 * 0178 · SIR'S 7 DECEMBER STUDIO, COMMERCE: what a listing says, a rental
 * booking's dates and money, an enquiry's kinds, how a brand sells, My
 * Library's saved items, a saved collection, a pin's remark and plan slot.
 * Each refusal is the offending row, named by the constraint that refused it;
 * each block first shows a good row going in, so the refusal is the CHECK.
 */
describe('sir’s 7 December commerce (0178)', () => {
  const OTHER = '44444444-4444-4444-8444-444444444178';
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const ids = { listing: '', project: '', board: '', file: '' };
  beforeAll(async () => {
    await sql`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Booking Studio') on conflict do nothing`;
    const [l] = await sql<{ id: string }[]>`insert into market_listings (org_id, title, price_minor, currency, category, created_by, offer, deposit_minor, status)
      values (${ORG}, 'Officer greatcoat', 150000, 'INR', 'period', ${userId}, 'rent', 800000, 'listed') returning id`;
    ids.listing = l?.id ?? '';
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Saved collection') returning id`;
    ids.project = p?.id ?? '';
    const sha = 'cd'.repeat(32);
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'pin.png', ${userId}) returning id`;
    ids.file = f?.id ?? '';
    const [b] = await sql<{ id: string }[]>`insert into reference_boards (org_id, name, created_by) values (${ORG}, 'Frost palette', ${userId}) returning id`;
    ids.board = b?.id ?? '';
  });

  const listing = (over: Record<string, unknown>) => insert('market_listings', {
    org_id: ORG, title: 'Court angarkha', price_minor: 220000, currency: 'INR', category: 'royal', created_by: userId, ...over });

  it('a listing that is rent and sell carries both prices, and each of its words is checked', async () => {
    await expect(listing({ offer: 'both', sale_price_minor: 2600000, deposit_minor: 900000, condition: 'like_new', era: 'Mughal era', pieces: 5,
      past_use: 'Feature film, 2024', seller_kind: 'rental_house', shop_name: 'Kalakar Costumes', instagram: 'kalakar.costumes',
      facebook: 'facebook.com/kalakar', youtube: 'youtube.com/@kalakar', website: 'https://kalakar.example' })()).resolves.toBeDefined();
    await expectCheckViolation('market_listings_offer_valid', listing({ offer: 'swap' }));
    await expectCheckViolation('market_listings_category_valid', listing({ category: 'vintage' }));
    // Both needs its price to buy; rent or sell alone carries none.
    await expectCheckViolation('market_listings_sale_price_valid', listing({ offer: 'both' }));
    await expectCheckViolation('market_listings_sale_price_valid', listing({ offer: 'sell', sale_price_minor: 100 }));
    await expectCheckViolation('market_listings_sale_price_valid', listing({ offer: 'both', sale_price_minor: -1 }));
    // A deposit is held on a rental, never on a piece only for sale.
    await expectCheckViolation('market_listings_deposit_valid', listing({ offer: 'sell', deposit_minor: 500000 }));
    await expectCheckViolation('market_listings_deposit_valid', listing({ offer: 'rent', deposit_minor: -1 }));
    await expectCheckViolation('market_listings_condition_valid', listing({ condition: 'mint' }));
    await expectCheckViolation('market_listings_words_usable', listing({ era: '  ' }));
    await expectCheckViolation('market_listings_words_usable', listing({ past_use: 'x'.repeat(201) }));
    await expectCheckViolation('market_listings_words_usable', listing({ shop_name: ' ' }));
    await expectCheckViolation('market_listings_pieces_valid', listing({ pieces: 0 }));
    await expectCheckViolation('market_listings_seller_kind_valid', listing({ seller_kind: 'reseller' }));
    await expectCheckViolation('market_listings_instagram_shape', listing({ instagram: '@kalakar costumes' }));
    await expectCheckViolation('market_listings_links_usable', listing({ website: 'my site' }));
    await expectCheckViolation('market_listings_links_usable', listing({ facebook: 'x' }));
  });

  it('a published copy may be rent and sell too, and nothing else new', async () => {
    const [pl] = await sql<{ id: string }[]>`insert into public_listings (listing_id, poster_org_id, poster_name, title, price_minor, currency, category, offer, sale_price_minor)
      values (${ids.listing}, ${ORG}, 'Constraint Co', 'Officer greatcoat', 150000, 'INR', 'period', 'both', 2600000)
      on conflict (listing_id) do update set offer = 'both' returning id`;
    await expectCheckViolation('public_listings_offer_valid', () => sql`update public_listings set offer = 'swap' where id = ${pl?.id ?? ''}`);
  });

  const booking = (over: Record<string, unknown>) => insert('listing_bookings', {
    listing_id: ids.listing, poster_org_id: ORG, booker_org_id: OTHER, booker_user_id: userId, listing_title: 'Officer greatcoat',
    starts_on: '2027-01-10', ends_on: '2027-01-12', days: 3, day_rate_minor: 150000, deposit_minor: 800000,
    cover: true, cover_minor: 27000, fee_minor: 450000, total_minor: 1277000, currency: 'INR', ...over });

  it('a booking: its days are the dates named and its money adds up', async () => {
    await expect(booking({})()).resolves.toBeDefined();
    await expect(booking({ cover: false, cover_minor: 0, total_minor: 1250000, status: 'accepted', decided_at: new Date() })()).resolves.toBeDefined();
    await expectCheckViolation('listing_bookings_days_match', booking({ days: 2 }));
    await expectCheckViolation('listing_bookings_days_match', booking({ starts_on: '2027-01-12', ends_on: '2027-01-10', days: -1 }));
    // The fee is the days at the day rate; untaken cover is nothing; the total is fee, cover and deposit.
    await expectCheckViolation('listing_bookings_money_adds_up', booking({ fee_minor: 400000, total_minor: 1227000 }));
    await expectCheckViolation('listing_bookings_money_adds_up', booking({ cover: false }));
    await expectCheckViolation('listing_bookings_money_adds_up', booking({ total_minor: 1 }));
    await expectCheckViolation('listing_bookings_money_adds_up', booking({ deposit_minor: -1, total_minor: 476999 }));
    await expectCheckViolation('listing_bookings_currency_shape', booking({ currency: 'rupees' }));
    await expectCheckViolation('listing_bookings_title_usable', booking({ listing_title: ' ' }));
    await expectCheckViolation('listing_bookings_message_usable', booking({ message: '  ' }));
    await expectCheckViolation('listing_bookings_status_valid', booking({ status: 'paid', decided_at: new Date() }));
    // A request is undecided; an answer has its time.
    await expectCheckViolation('listing_bookings_decided_whole', booking({ decided_at: new Date() }));
    await expectCheckViolation('listing_bookings_decided_whole', booking({ status: 'declined' }));
  });

  it('an enquiry may be a message or an offer, and nothing else new', async () => {
    await expect(insert('listing_enquiries', { poster_org_id: ORG, enquirer_org_id: OTHER, enquirer_user_id: userId, listing_title: 'Greatcoat',
      kind: 'offer', message: 'Offer: ₹20,000', contact_name: 'Asha', contact_email: 'asha@studio.test' })()).resolves.toBeDefined();
    await expectCheckViolation('listing_enquiries_kind_valid', insert('listing_enquiries', { poster_org_id: ORG, enquirer_org_id: OTHER,
      enquirer_user_id: userId, listing_title: 'Greatcoat', kind: 'barter', message: 'Swap?', contact_name: 'Asha', contact_email: 'asha@studio.test' }));
    await expect(insert('market_enquiries', { org_id: ORG, listing_id: ids.listing, kind: 'message', message: 'Is the hem original?',
      contact_name: 'Asha', contact_email: 'asha@studio.test', created_by: userId })()).resolves.toBeDefined();
    await expectCheckViolation('market_enquiries_kind_valid', insert('market_enquiries', { org_id: ORG, listing_id: ids.listing, kind: 'barter',
      message: 'Swap?', contact_name: 'Asha', contact_email: 'asha@studio.test', created_by: userId }));
  });

  it('a brand sells from its storefront or on Instagram, and an Instagram seller has its handle', async () => {
    const brand = (over: Record<string, unknown>) => insert('cms_brands', { name: `Atelier ${Math.random().toString(36).slice(2, 9)}`, kind: 'brand', created_by: userId, ...over });
    await expect(brand({ channel: 'instagram', instagram: 'loom.and.lore' })()).resolves.toBeDefined();
    await expectCheckViolation('cms_brands_channel_valid', brand({ channel: 'tiktok' }));
    await expectCheckViolation('cms_brands_instagram_shape', brand({ instagram: 'loom & lore' }));
    await expectCheckViolation('cms_brands_instagram_seller_handle', brand({ channel: 'instagram' }));
  });

  it('a saved item is in one of his areas, in a named folder, with what it was called', async () => {
    const save = (over: Record<string, unknown>) => insert('library_saves', { org_id: ORG, area: 'products', folder: 'Wishlist', kind: 'shop_product',
      ref_id: randomUUID(), title: 'Zardozi panel', saved_by: userId, ...over });
    await expect(save({ subtitle: 'Rangrez · ₹7,800', price_minor: 780000 })()).resolves.toBeDefined();
    await expectCheckViolation('library_saves_area_valid', save({ area: 'attic' }));
    await expectCheckViolation('library_saves_kind_valid', save({ kind: 'scene' }));
    await expectCheckViolation('library_saves_folder_usable', save({ folder: '  ' }));
    await expectCheckViolation('library_saves_folder_usable', save({ folder: 'x'.repeat(41) }));
    await expectCheckViolation('library_saves_text_usable', save({ title: ' ' }));
    await expectCheckViolation('library_saves_text_usable', save({ subtitle: ' ' }));
    await expectCheckViolation('library_saves_price_valid', save({ price_minor: -1 }));
  });

  it('a saved collection is named, its budget sane and its looks a list', async () => {
    const version = (over: Record<string, unknown>) => insert('collection_plan_versions', { org_id: ORG, project_id: ids.project, name: 'First pass',
      looks: J([{ character: 'VESNA', description: 'Greatcoat' }]), created_by: userId, ...over });
    await expect(version({ budget_minor: 180000000 })()).resolves.toBeDefined();
    await expectCheckViolation('collection_plan_versions_name_usable', version({ name: ' ' }));
    await expectCheckViolation('collection_plan_versions_budget_valid', version({ budget_minor: -1 }));
    await expectCheckViolation('collection_plan_versions_looks_list', version({ looks: J([]) }));
    await expectCheckViolation('collection_plan_versions_looks_list', version({ looks: J({ character: 'VESNA' }) }));
  });

  it('a pin’s remark is words or nothing, and its plan slot one of four', async () => {
    const pin = (over: Record<string, unknown>) => insert('reference_board_items', { org_id: ORG, board_id: ids.board, kind: 'image', file_id: ids.file,
      category: 'costume', points: J([]), brightness: 100, contrast: 100, saturation: 100, grayscale: false, created_by: userId, ...over });
    await expect(pin({ remark: 'Keep this collar, narrower cuff.', plan_slot: 1 })()).resolves.toBeDefined();
    await expectCheckViolation('reference_board_items_remark_usable', pin({ remark: '   ' }));
    await expectCheckViolation('reference_board_items_plan_slot_valid', pin({ plan_slot: 5 }));
    await expectCheckViolation('reference_board_items_plan_slot_valid', pin({ plan_slot: 0 }));
  });
});

/*
 * 0180 · SIR'S 7 DECEMBER "DESIGN CUSTOMIZATIONS AND STYLING": what a
 * customisable product's card prints, a saved customisation, and the heart's
 * new kind of saved item. Each block first shows a good row going in, so each
 * refusal is the CHECK named, not a neighbour.
 */
describe('sir’s 7 December design customizations (0180)', () => {
  const J = (value: unknown) => ({ __json: value });
  const insert = (table: string, row: Record<string, unknown>) => () => {
    const full: Record<string, unknown> = { ...row };
    for (const [k, v] of Object.entries(full)) {
      if (v !== null && typeof v === 'object' && '__json' in v) full[k] = sql.json((v as { __json: never }).__json);
      else if (Array.isArray(v)) full[k] = sql.array(v as string[]);
    }
    return sql`insert into ${sql(table)} ${sql(full as Record<string, string>)}`;
  };
  const ids = { project: '', character: '', product: '' };
  beforeAll(async () => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Customised') returning id`;
    ids.project = p?.id ?? '';
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}, 'VESNA', 'Vesna') returning id`;
    ids.character = c?.id ?? '';
    const [d] = await sql<{ id: string }[]>`insert into cms_designs (title, category, price_rupees, status) values ('Mesh football tee', 'Design customization', 2290, 'Published') returning id`;
    ids.product = d?.id ?? '';
  });

  const product = (over: Record<string, unknown>) => insert('cms_designs', { title: 'Contrast-trim polo', category: 'Design customization', price_rupees: 2390, status: 'Draft', ...over });

  it('a product carries a description, its sizes, its five options, its fabrics and a minimum, each checked', async () => {
    await expect(product({ description: 'Clean white polo with a coloured trim', sizes: ['S', 'M', 'L', 'XL'],
      customise_with: ['Print', 'Embroidery', 'Text', 'Colours', 'Fabric'], fabrics: ['Cotton jersey', 'Linen canvas'], min_pieces: 1 })()).resolves.toBeDefined();
    await expectCheckViolation('cms_designs_description_usable', product({ description: '   ' }));
    await expectCheckViolation('cms_designs_description_usable', product({ description: 'x'.repeat(301) }));
    await expectCheckViolation('cms_designs_sizes_valid', product({ sizes: [] }));
    await expectCheckViolation('cms_designs_sizes_valid', product({ sizes: ['S', 's'] }));
    await expectCheckViolation('cms_designs_sizes_valid', product({ sizes: [' M'] }));
    await expectCheckViolation('cms_designs_sizes_valid', product({ sizes: ['x'.repeat(13)] }));
    await expectCheckViolation('cms_designs_fabrics_valid', product({ fabrics: ['Cotton jersey', ''] }));
    await expectCheckViolation('cms_designs_customise_with_valid', product({ customise_with: ['Print', 'Sequins'] }));
    await expectCheckViolation('cms_designs_customise_with_valid', product({ customise_with: ['Print', 'Print'] }));
    await expectCheckViolation('cms_designs_min_pieces_range', product({ min_pieces: 0 }));
    // A NULL element is refused, not let through as UNKNOWN.
    await expectCheckViolation('cms_designs_sizes_valid', () => sql`insert into cms_designs (title, category, sizes) values ('Polo', 'Design customization', array['S', null]::text[])`);
    await expectCheckViolation('cms_designs_customise_with_valid', () => sql`insert into cms_designs (title, category, customise_with) values ('Polo', 'Design customization', array['Print', null]::text[])`);
  });

  const items = { front: [{ id: 1, k: 'art', a: 'star', x: 100, y: 92, s: 1.1, r: 0, m: 'print', c: '#e2703a' },
    { id: 2, k: 'text', t: 'VESNA', f: 'serif', x: 100, y: 110, s: 1, r: -8, m: 'emb', c: '#1b3a5c' }],
  back: [{ id: 3, k: 'img', file: '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f', ar: 0.75, x: 100, y: 90, s: 1.4, r: 0, m: 'print' }] };
  const design = (over: Record<string, unknown>) => insert('design_customizations', { org_id: ORG, product_id: ids.product, product_title: 'Mesh football tee',
    name: 'Mesh football tee design', items: J(items), made_for: 'general', created_by: userId, updated_by: userId, ...over });

  it('a saved customisation names itself, its colour, fabric, print and items, and who it is made for', async () => {
    await expect(design({ garment_hex: '#7a1d3d', fabric: 'Wool melton', pattern: 'dots', pattern_hex: '#1b3a5c', made_for: 'character',
      project_id: ids.project, character_id: ids.character, scene: 'Sc 12, frozen lake' })()).resolves.toBeDefined();
    await expect(design({ items: J({ front: [], back: [] }) })()).resolves.toBeDefined();
    await expectCheckViolation('design_customizations_name_usable', design({ name: '  ' }));
    await expectCheckViolation('design_customizations_name_usable', design({ name: 'x'.repeat(121) }));
    await expectCheckViolation('design_customizations_product_title_usable', design({ product_title: ' ' }));
    await expectCheckViolation('design_customizations_garment_hex_shape', design({ garment_hex: 'teal' }));
    await expectCheckViolation('design_customizations_fabric_usable', design({ fabric: ' ' }));
    // Both or neither: a print with no colour, a colour with no print, and a print he never drew.
    await expectCheckViolation('design_customizations_pattern_whole', design({ pattern: 'dots' }));
    await expectCheckViolation('design_customizations_pattern_whole', design({ pattern_hex: '#1b3a5c' }));
    await expectCheckViolation('design_customizations_pattern_whole', design({ pattern: 'paisley', pattern_hex: '#1b3a5c' }));
    await expectCheckViolation('design_customizations_made_for_valid', design({ made_for: 'everyone' }));
    await expectCheckViolation('design_customizations_character_made_for', design({ made_for: 'general', project_id: ids.project, character_id: ids.character }));
    await expectCheckViolation('design_customizations_scene_usable', design({ scene: '   ' }));
  });

  it('items are his kinds on his stage, each id once, and nothing else', async () => {
    const bad = (doc: unknown) => design({ items: J(doc) });
    await expectCheckViolation('design_customizations_items_valid', bad([]));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [], back: [], sleeve: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[0], k: 'sticker' }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[0], a: 'skull' }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[0], m: 'foil' }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[0], s: 9 }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[0], c: 'orange' }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[1], t: 'x'.repeat(31) }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[1], f: 'gothic' }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [], back: [{ ...items.back[0], file: 'orgs/x/y' }] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [], back: [{ ...items.back[0], ar: 0 }] }));
    // A missing key is refused, not compared as UNKNOWN and admitted.
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ id: 1, k: 'art', a: 'star', y: 92, s: 1.1, r: 0, m: 'print' }], back: [] }));
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [{ ...items.front[0], extra: 1 }], back: [] }));
    // The same id on the front and the back is two items with one name.
    await expectCheckViolation('design_customizations_items_valid', bad({ front: [items.front[0]], back: [{ ...items.back[0], id: 1 }] }));
  });

  it('a product kept with the heart is a saved item of its own kind', async () => {
    await expect(insert('library_saves', { org_id: ORG, area: 'products', folder: 'Favourites', kind: 'design_product', ref_id: ids.product,
      title: 'Mesh football tee', saved_by: userId })()).resolves.toBeDefined();
  });
});

describe('the NOT NULLs these constraints silently depend on', () => {
  /**
   * Each of these constraints is written as plain boolean logic over a column.
   * That is only sound while the column cannot be NULL: `NOT (mood_declined AND
   * mood_tag IS NOT NULL)` is UNKNOWN — and therefore satisfied — the moment
   * `mood_declined` is NULL.
   *
   * Dropping one of these NOT NULLs would not fail any existing test and would
   * not change any query plan. It would quietly turn a guarantee into a
   * suggestion. This is the test that notices.
   */
  const LOAD_BEARING: readonly (readonly [string, string, string])[] = [
    // 0163: an answer's key, question and words, an activity, a genre and a segment are read bare.
    ['design_answers', 'scene_key', 'design_answers_key_shape'],
    ['design_answers', 'question', 'design_answers_question_valid'],
    ['design_answers', 'answer', 'design_answers_answer_usable'],
    ['design_process', 'activity', 'design_process_activity_valid'],
    ['design_anatomy', 'genre', 'design_anatomy_genre_valid'],
    ['design_anatomy', 'segment', 'design_anatomy_segment_range'],
    // 0157: a scene's key, a costume's change key, a system step and the colour layer are read bare.
    ['scene_research_scenes', 'scene_key', 'scene_research_scenes_key_shape'],
    ['scene_research_looks', 'change_key', 'scene_research_looks_key_shape'],
    ['scene_research_system', 'step', 'scene_research_system_step_range'],
    ['scene_research_story', 'culture', 'scene_research_story_culture_valid'],
    // 0152: bare predicates over a consult request's service, answers, message, contact and status.
    ['consult_requests', 'service', 'consult_requests_service_valid'],
    ['consult_requests', 'details', 'consult_requests_details_valid'],
    ['consult_requests', 'message', 'consult_requests_message_usable'],
    ['consult_requests', 'contact_name', 'consult_requests_contact_usable'],
    ['consult_requests', 'contact_email', 'consult_requests_contact_usable'],
    ['consult_requests', 'status', 'consult_requests_status_valid'],
    // 0153: a note's body is read bare by two CHECKs.
    ['notepad_notes', 'body', 'notepad_notes_body_bounded'],
    ['notepad_notes', 'body', 'notepad_notes_not_empty'],
    // 0064: the CHECK is a bare regex, sound only while this cannot be NULL.
    ['garment_choices', 'change_key', 'garment_choices_change_key_is_anchored'],
    // 0151: bare predicates over the kind, status, date, scene key and label, order, and a send's outcome and name.
    ['schedule_events', 'kind', 'schedule_events_fitting_names_character'],
    ['schedule_events', 'status', 'schedule_events_status_valid'],
    ['schedule_events', 'on_date', 'schedule_events_date_sane'],
    ['schedule_event_costumes', 'event_kind', 'schedule_event_costumes_on_a_fitting'],
    ['schedule_event_scenes', 'event_kind', 'schedule_event_scenes_on_a_shoot_day'],
    ['schedule_event_scenes', 'scene_key', 'schedule_event_scenes_key_shape'],
    ['schedule_event_scenes', 'scene_label', 'schedule_event_scenes_label_usable'],
    ['schedule_event_scenes', 'sort', 'schedule_event_scenes_sort_valid'],
    ['call_sheets', 'event_kind', 'call_sheets_for_a_shoot_day'],
    ['call_sheet_sends', 'outcome', 'call_sheet_sends_queued_has_mail'],
    ['call_sheet_sends', 'character_name', 'call_sheet_sends_names_usable'],
    // 0154: written scenes — bare predicates over the order key, an element's kind, text and position, and a send's arrays.
    ['written_scenes', 'order_key', 'written_scenes_order_key_non_negative'],
    ['written_scene_elements', 'position', 'written_scene_elements_position_non_negative'],
    ['written_scene_elements', 'kind', 'written_scene_elements_kind_valid'],
    ['written_scene_elements', 'text', 'written_scene_elements_text_usable'],
    ['written_scene_elements', 'kind', 'written_scene_elements_one_line'],
    ['written_scene_elements', 'text', 'written_scene_elements_one_line'],
    ['written_scene_elements', 'kind', 'written_scene_elements_extension_valid'],
    ['written_scene_sends', 'filename', 'written_scene_sends_filename_usable'],
    ['written_scene_sends', 'sha256', 'written_scene_sends_sha_shape'],
    ['written_scene_sends', 'scene_ids', 'written_scene_sends_scenes_named'],
    // 0150: bare predicates over the type path, the tags, the image and the save's arrays and visibility.
    ['component_pictures', 'subject', 'component_pictures_subject_valid'],
    ['component_pictures', 'category', 'component_pictures_path_usable'],
    ['component_pictures', 'tab', 'component_pictures_path_usable'],
    ['component_pictures', 'type', 'component_pictures_path_usable'],
    ['component_pictures', 'tags', 'component_pictures_tags_usable'],
    ['component_pictures', 'sha256', 'component_pictures_image_whole'],
    ['component_pictures', 'byte_size', 'component_pictures_image_whole'],
    ['component_pictures', 'media_type', 'component_pictures_image_whole'],
    ['component_pictures', 'storage_key', 'component_pictures_key_ends_with_hash'],
    ['component_saves', 'subject', 'component_saves_subject_valid'],
    ['component_saves', 'category', 'component_saves_path_usable'],
    ['component_saves', 'tab', 'component_saves_path_usable'],
    ['component_saves', 'type', 'component_saves_path_usable'],
    ['component_saves', 'destinations', 'component_saves_destinations_valid'],
    ['component_saves', 'visibility', 'component_saves_members_match'],
    ['component_saves', 'members', 'component_saves_members_match'],
    // 0149: cardinality and array_position over the tags, sound only while the array itself cannot be NULL.
    ['moodboard_images', 'tags', 'moodboard_images_tags_usable'],
    // 0073: bare comparisons, sound only while the column they read is NOT
    // NULL. `moodboards_costume_key_shape` is deliberately absent — it is
    // written `is null or ...` because costume_key IS nullable on a character
    // board, so it tolerates that explicitly rather than depending on it.
    ['moodboards', 'subject_kind', 'moodboards_subject_kind_valid'],
    ['moodboards', 'subject_kind', 'moodboards_subject_matches_kind'],
    ['moodboards', 'name', 'moodboards_name_present'],
    ['moodboard_images', 'content_hash', 'moodboard_images_content_hash_shape'],
    ['moodboard_images', 'storage_key', 'moodboard_images_storage_key_shape'],
    ['moodboard_images', 'storage_key', 'moodboard_images_key_ends_with_hash'],
    ['moodboard_images', 'content_hash', 'moodboard_images_key_ends_with_hash'],
    ['moodboard_images', 'byte_size', 'moodboard_images_byte_size_sane'],
    ['moodboard_images', 'media_type', 'moodboard_images_media_type_valid'],
    // 0072: bare predicates over NOT NULL columns. `standing` is the
    // load-bearing one — it is the CASE discriminant in _standing_is_attributed,
    // and a NULL there makes every arm UNKNOWN, admitting an unsigned assertion
    // about a real business.
    ['vendors', 'standing', 'vendors_standing_is_attributed'],
    ['vendors', 'name', 'vendors_name_usable'],
    ['vendors', 'kind', 'vendors_kind_valid'],
    ['vendors', 'created_by', 'vendors_standing_is_attributed'],
    ['costume_vendor_assignments', 'change_key', 'cva_change_key_is_anchored'],
    ['costume_vendor_assignments', 'role', 'cva_role_valid'],
    ['costume_vendor_assignments', 'created_by', 'cva_role_valid'],
    // 0071: all four are bare predicates over NOT NULL columns. `kind` is the
    // load-bearing one — `kind = 'invoice'` goes UNKNOWN on a NULL and admits
    // the row, which would reopen the double count the CHECK exists to close.
    ['wardrobe_spend', 'kind', 'wardrobe_spend_kind_valid'],
    ['wardrobe_spend', 'change_key', 'wardrobe_spend_change_key_is_anchored'],
    ['wardrobe_spend', 'currency', 'wardrobe_spend_currency_shape'],
    ['wardrobe_spend', 'amount_minor', 'wardrobe_spend_amount_non_negative'],
    ['wardrobe_spend', 'created_by', 'wardrobe_spend_kind_valid'],
    ['scene_analyses', 'mood_declined', 'scene_analyses_mood_declined_exclusive'],
    ['scene_analyses', 'mood_applicable', 'scene_analyses_mood_applicable'],
    ['scene_analyses', 'status', 'scene_analyses_status_valid'],
    ['scene_analyses', 'breakdown_key', 'scene_analyses_key_shape'],
    ['scene_analyses', 'script_id', 'scene_analyses_key_shape'],
    ['scene_analyses', 'garments', 'scene_analyses_garments_is_array'],
    ['rate_cards', 'currency', 'rate_cards_currency_shape'],
    ['rate_cards', 'buffer_bps', 'rate_cards_buffer_range'],
    ['rate_cards', 'version', 'rate_cards_version_positive'],
    ['rate_cards', 'source', 'rate_cards_source_valid'],
    // 0077: a bare `in (...)` over a NOT NULL column. Total only because the
    // column cannot be NULL; this pin is what keeps that true.
    ['orgs', 'source', 'orgs_source_valid'],
    ['rate_cards', 'principal_count', 'rate_cards_principal_count_non_negative'],
    ['scenes', 'scene_kind', 'scenes_kind_valid'],
    ['scenes', 'status', 'scenes_status_valid'],
    ['scripts', 'status', 'scripts_status_valid'],
    ['scripts', 'source_format', 'scripts_source_format_valid'],
    ['memberships', 'role', 'memberships_role_valid'],
    ['scene_characters', 'source', 'scene_characters_source_valid'],
    ['character_aliases', 'source', 'character_aliases_source_valid'],
    ['breakdown_operations', 'kind', 'breakdown_operations_kind_valid'],
    ['breakdown_operations', 'body', 'breakdown_operations_body_is_object'],
    ['breakdown_operations', 'seq', 'breakdown_operations_seq_positive'],
    ['costume_images', 'prompt', 'costume_images_keys_present'],
    ['costume_images', 'storage_key', 'costume_images_keys_present'],
    ['costume_images', 'width', 'costume_images_dimensions_positive'],
    ['script_parse_events', 'kind', 'script_parse_events_kind_valid'],
    ['script_parse_events', 'kind', 'script_parse_events_before_matches_kind'],
    ['script_parse_events', 'parser_version_after', 'script_parse_events_before_matches_kind'],
    ['script_parse_events', 'scene_count_after', 'script_parse_events_counts_non_negative'],
    ['script_parse_events', 'outcome', 'script_parse_events_outcome_is_object'],
    ['costume_looks', 'violations', 'costume_looks_violations_is_array'],
    ['costume_looks', 'draws', 'costume_looks_draws_positive'],
    ['costume_looks', 'refused_draws', 'costume_looks_refused_draws_in_range'],
    ['costume_looks', 'accepted_draws', 'costume_looks_accepted_draws_in_range'],
    ['costume_looks', 'draw_items', 'costume_looks_draw_items_is_array'],
    // `draw_violations` is deliberately absent: it is NULLABLE, because NULL
    // means "not recorded". Its constraints tolerate that explicitly rather
    // than depending on a NOT NULL that does not exist.
    ['costume_looks', 'draws', 'costume_looks_draw_violations_one_per_draw'],
    ['costume_looks', 'scene_keys', 'costume_looks_scene_keys_are_derived'],
    // 0078: bare predicates over NOT NULL columns. `deletion_audit_reason_usable`
    // is deliberately absent — it is written `is null or ...` because reason IS
    // nullable, so it tolerates that explicitly rather than depending on it.
    ['deletion_audit', 'kind', 'deletion_audit_kind_valid'],
    ['deletion_audit', 'target_label', 'deletion_audit_label_usable'],
    ['deletion_audit', 'rows_removed', 'deletion_audit_rows_removed_is_object'],
    ['deletion_audit', 'objects_deleted', 'deletion_audit_objects_non_negative'],
    ['deletion_audit', 'objects_kept', 'deletion_audit_objects_non_negative'],
    // 0074: bare predicates over NOT NULL columns.
    // `production_houses_retired_after_created` is deliberately ABSENT — it is
    // written `is null or ...` because retired_at IS nullable, so it tolerates
    // that explicitly rather than depending on a NOT NULL that does not exist.
    ['production_houses', 'name', 'production_houses_name_usable'],
    ['content_types', 'key', 'content_types_key_shape'],
    ['content_types', 'sort', 'content_types_sort_positive'],
    ['content_types', 'label', 'content_types_label_present'],
    // 0079: NOT NULL with a default, so the bare `in (...)` is total.
    // `note` is deliberately absent — nullable on purpose, and its own CHECK
    // puts `is null` first rather than depending on a NOT NULL that is not there.
    ['moodboard_images', 'category', 'moodboard_images_category_valid'],
    // 0080: all three NOT NULL with a default or always supplied, so each
    // bare comparison is total. `print_source_moodboard_image_id` is
    // deliberately absent — nullable by design (the row this exists to
    // tolerate, once its source image is deleted), and there is no CHECK on
    // it to be unsound in the first place.
    ['merchandise_products', 'product_type', 'merchandise_products_type_valid'],
    ['merchandise_designs', 'garment_color_hex', 'merchandise_designs_color_shape'],
    ['merchandise_designs', 'config', 'merchandise_designs_config_is_object'],
    // 0081: all NOT NULL (or NOT NULL with a default), so each bare
    // comparison is total. `target_matches_kind` and `costume_key_shape`
    // are deliberately absent — the first is total by construction (every
    // leaf is `target_kind = ...` or `is null`/`is not null`), the second
    // puts `is null` first because an unset/merchandise request carries no
    // costume key. `cost_usd` is likewise absent — nullable by design,
    // tolerated explicitly by its own `is null or` arm.
    ['moodboard_image_annotations', 'type', 'moodboard_image_annotations_type_valid'],
    ['moodboard_image_annotations', 'label', 'moodboard_image_annotations_label_present'],
    ['moodboard_image_annotations', 'comment', 'moodboard_image_annotations_comment_present'],
    ['moodboard_image_annotations', 'x', 'moodboard_image_annotations_x_in_range'],
    ['moodboard_image_annotations', 'y', 'moodboard_image_annotations_y_in_range'],
    ['design_requests', 'target_kind', 'design_requests_target_kind_valid'],
    ['design_requests', 'requested_changes', 'design_requests_requested_changes_shape'],
    ['design_request_concepts', 'width', 'design_request_concepts_dimensions_positive'],
    ['design_request_concepts', 'prompt', 'design_request_concepts_prompt_present'],
    // 0082: both new checks are deliberately absent. `print_source_kind_valid`
    // puts `is null or ...` first because `print_source_kind` IS nullable
    // (unlike `design_requests.target_kind` above, which has a NOT NULL
    // default) — "no print chosen" is a real, common state. `print_source_
    // matches_kind` is total by construction, the same shape
    // `target_matches_kind` already is: every leaf is `kind = ...` or
    // `is null`.
    // 0084: both bare comparisons, sound only because `name`/`position` are
    // NOT NULL. `merchandise_bundles_description_shape` is deliberately
    // absent — nullable by design, tolerated explicitly by its own
    // `is null or` arm, the same shape `merchandise_collections_
    // description_shape` already uses one table over.
    ['merchandise_bundles', 'name', 'merchandise_bundles_name_present'],
    ['merchandise_bundle_items', 'position', 'merchandise_bundle_items_position_non_negative'],
    // 0085: `cardinality(...) = 0` is a bare comparison, sound only because
    // both arrays are NOT NULL — `cardinality(NULL)` is NULL and would admit
    // anything. `brief` and `sources` are deliberately absent: nullable on
    // purpose, each with its own `is null or` arm first.
    ['moodboards', 'keywords', 'moodboards_keywords_shape'],
    ['moodboards', 'palette', 'moodboards_palette_shape'],
    // 0091: bare predicates over NOT NULL columns. A NULL name would make
    // `btrim(name) <> ''` UNKNOWN and admit an unnamed person or family.
    ['performers', 'name', 'performers_name_usable'],
    ['performer_measurements', 'preferred_unit', 'performer_measurements_unit_valid'],
    ['performer_groups', 'name', 'performer_groups_name_usable'],
    // 0092: bare predicates over NOT NULL columns. A NULL buffer makes
    // `between` UNKNOWN and admits it; a NULL anchor or rate admits a line
    // that belongs to nothing or costs nothing.
    ['budget_plans', 'currency', 'budget_plans_currency_shape'],
    ['budget_plans', 'wastage_bps', 'budget_plans_buffers_in_range'],
    ['budget_plans', 'contingency_bps', 'budget_plans_buffers_in_range'],
    ['budget_plans', 'tax_bps', 'budget_plans_buffers_in_range'],
    // budget_lines.change_key left this list in 0145: a line may now belong to a costume a person
    // added (budget_costume_id) instead, and the CHECK decides the NULL case in its own arms —
    // watched refusing a line with neither anchor, and one with both, in the 0145 tests.
    ['budget_lines', 'category', 'budget_lines_category_valid'],
    ['budget_lines', 'description', 'budget_lines_description_usable'],
    ['budget_lines', 'quantity', 'budget_lines_quantity_positive'],
    ['budget_lines', 'unit', 'budget_lines_unit_valid'],
    ['budget_lines', 'unit_rate_minor', 'budget_lines_rate_non_negative'],
    ['budget_lines', 'currency', 'budget_lines_currency_shape'],
    // 0094–0098, the Tailor Network.
    ['vendor_branches', 'label', 'vendor_branches_label_usable'],
    ['vendor_tags', 'tag', 'vendor_tags_tag_usable'],
    ['reviews', 'rating', 'reviews_rating_in_range'],
    ['purchase_orders', 'title', 'purchase_orders_title_usable'],
    ['purchase_orders', 'status', 'purchase_orders_delivery_is_dated'],
    ['purchase_orders', 'ordered_on', 'purchase_orders_due_after_order'],
    ['purchase_orders', 'currency', 'purchase_orders_currency_shape'],
    ['purchase_order_lines', 'description', 'purchase_order_lines_description_usable'],
    ['purchase_order_lines', 'quantity', 'purchase_order_lines_quantity_positive'],
    ['purchase_order_lines', 'unit', 'purchase_order_lines_unit_valid'],
    ['purchase_order_lines', 'rate_minor', 'purchase_order_lines_rate_non_negative'],
    ['vendor_clients', 'name', 'vendor_clients_name_usable'],
    ['vendor_clients', 'kind', 'vendor_clients_kind_valid'],
    ['vendor_documents', 'title', 'vendor_documents_title_usable'],
    ['library_items', 'library', 'library_items_owner_matches_library'],
    ['library_items', 'title', 'library_items_title_usable'],
    // 0099–0103, the Tailor Network part 2.
    ['patterns', 'name', 'patterns_name_usable'],
    ['patterns', 'garment', 'patterns_garment_valid'],
    ['patterns', 'file_sha256', 'patterns_file_is_allowed'],
    ['patterns', 'file_byte_size', 'patterns_file_is_allowed'],
    ['patterns', 'file_media_type', 'patterns_file_is_allowed'],
    ['patterns', 'file_name', 'patterns_file_name_usable'],
    ['material_requests', 'title', 'material_requests_title_usable'],
    ['material_requests', 'urgency', 'material_requests_urgency_valid'],
    ['material_requests', 'status', 'material_requests_status_valid'],
    ['message_threads', 'kind', 'message_threads_subject_matches_kind'],
    ['messages', 'body', 'messages_body_usable'],
    ['inventory_items', 'name', 'inventory_items_name_usable'],
    ['inventory_items', 'category', 'inventory_items_category_valid'],
    ['inventory_items', 'unit', 'inventory_items_unit_valid'],
    ['inventory_items', 'on_hand', 'inventory_items_on_hand_non_negative'],
    ['style_quotes', 'title', 'style_quotes_title_usable'],
    ['style_quotes', 'status', 'style_quotes_status_valid'],
    ['style_quotes', 'currency', 'style_quotes_currency_shape'],
    ['style_quote_lines', 'section', 'style_quote_lines_section_valid'],
    ['style_quote_lines', 'label', 'style_quote_lines_label_usable'],
    ['style_quote_lines', 'amount_minor', 'style_quote_lines_amount_non_negative'],
    ['couriers', 'name', 'couriers_name_usable'],
    ['shipments', 'title', 'shipments_title_usable'],
    ['shipments', 'from_label', 'shipments_from_usable'],
    ['shipments', 'to_label', 'shipments_to_usable'],
    ['shipments', 'status', 'shipments_delivery_is_dated'],
    // 0104, Designer Home part 1.
    ['research_notes', 'title', 'research_notes_title_usable'],
    ['research_notes', 'sources', 'research_notes_sources_bounded'],
    ['research_notes', 'tags', 'research_notes_tags_bounded'],
    ['personal_clients', 'name', 'personal_clients_name_usable'],
    ['brands', 'name', 'brands_name_usable'],
    ['brands', 'categories', 'brands_categories_bounded'],
    ['shop_bookmarks', 'name', 'shop_bookmarks_name_usable'],
    ['shop_bookmarks', 'url', 'shop_bookmarks_url_is_https'],
    ['shop_bookmarks', 'tags', 'shop_bookmarks_tags_bounded'],
    ['saved_articles', 'title', 'saved_articles_title_usable'],
    ['saved_articles', 'url', 'saved_articles_url_is_https'],
    ['saved_articles', 'tags', 'saved_articles_tags_bounded'],
    // 0105, sales bills.
    ['sales_bills', 'status', 'sales_bills_paid_is_dated'],
    ['sales_bills', 'issued_on', 'sales_bills_due_after_issue'],
    ['sales_bills', 'currency', 'sales_bills_currency_shape'],
    ['sales_bill_lines', 'description', 'sales_bill_lines_description_usable'],
    ['sales_bill_lines', 'quantity', 'sales_bill_lines_quantity_positive'],
    ['sales_bill_lines', 'rate_minor', 'sales_bill_lines_rate_non_negative'],
    // 0106, Designer Home's Create section.
    ['library_items', 'library', 'library_items_styling_is_whole'],
    // 0110.
    ['projects', 'status', 'projects_status_valid'],
    ['script_loglines', 'logline', 'script_loglines_logline_usable'],
    // 0109.
    ['reviews', 'rating', 'reviews_rating_in_range'],
    ['talent_profiles', 'role', 'talent_profiles_role_valid'],
    ['talent_profiles', 'skills', 'talent_profiles_skills_bounded'],
    ['talent_jobs', 'status', 'talent_jobs_in_progress_has_talent'],
    ['market_listings', 'price_minor', 'market_listings_price_non_negative'],
    ['market_listings', 'sizes', 'market_listings_sizes_bounded'],
    ['market_enquiries', 'contact_email', 'market_enquiries_email_shape'],
    // 0108.
    ['assignments', 'title', 'assignments_title_usable'],
    ['assignment_submissions', 'status', 'assignment_submissions_graded_is_whole'],
    ['community_posts', 'kind', 'community_posts_kind_valid'],
    ['community_posts', 'body', 'community_posts_body_usable'],
    ['law_articles', 'topics', 'law_articles_topics_valid'],
    ['law_articles', 'source_url', 'law_articles_source_is_https'],
    ['law_articles', 'jurisdiction', 'law_articles_jurisdiction_valid'],
    // 0107.
    ['library_items', 'chosen', 'library_items_hair_makeup_is_whole'],
    ['character_profiles', 'tags', 'character_profiles_tags_bounded'],
    ['character_palettes', 'name', 'character_palettes_name_usable'],
    ['character_palettes', 'kind', 'character_palettes_scene_key_derived'],
    ['palette_swatches', 'hex', 'palette_swatches_hex_shape'],
    ['tech_packs', 'title', 'tech_packs_title_usable'],
    ['tech_packs', 'quantity', 'tech_packs_quantity_positive'],
    ['tech_packs', 'priority', 'tech_packs_priority_valid'],
    ['tech_packs', 'status', 'tech_packs_sent_is_dated'],
    // 0111: bare predicates over NOT NULL columns. `created_by_vendor` is the
    // load-bearing one — `= false` / `= true` on a NULL is UNKNOWN in both arms
    // of _one_author, which would admit a request with no author at all.
    ['tailor_requests', 'kind', 'tailor_requests_kind_valid'],
    ['tailor_requests', 'subject', 'tailor_requests_subject_usable'],
    ['tailor_requests', 'status', 'tailor_requests_status_valid'],
    ['tailor_requests', 'created_by_vendor', 'tailor_requests_one_author'],
    ['tailor_request_items', 'item_kind', 'tailor_request_items_kind_valid'],
    ['tailor_request_items', 'item_kind', 'tailor_request_items_kind_has_its_reference'],
    ['tailor_request_items', 'sort_order', 'tailor_request_items_sort_non_negative'],
    ['tailor_request_messages', 'body', 'tailor_request_messages_body_usable'],
    ['tailor_request_files', 'storage_key', 'tailor_request_files_is_whole'],
    ['tailor_request_files', 'sha256', 'tailor_request_files_is_whole'],
    ['tailor_request_files', 'media_type', 'tailor_request_files_is_whole'],
    ['tailor_request_files', 'byte_size', 'tailor_request_files_is_whole'],
    ['tailor_request_files', 'file_name', 'tailor_request_files_name_usable'],
    // 0112. `points` is the subtle one: app.labels_usable(NULL) is TRUE (no
    // rows to fail), so only the NOT NULL keeps an absent list out.
    ['library_items', 'library', 'library_items_catalogue_only_on_work'],
    ['vendor_tags', 'kind', 'vendor_tags_kind_valid'],
    ['garment_measure_types', 'name', 'garment_measure_types_name_usable'],
    ['garment_measure_types', 'points', 'garment_measure_types_points_counted'],
    ['garment_measure_types', 'points', 'garment_measure_types_points_usable'],
    ['measurement_guide_values', 'garment_type', 'measurement_guide_values_garment_usable'],
    ['measurement_guide_values', 'point', 'measurement_guide_values_point_usable'],
    ['measurement_guide_values', 'value_text', 'measurement_guide_values_value_usable'],
    ['measurement_guide_values', 'source', 'measurement_guide_values_source_valid'],
    ['measurement_guide_images', 'storage_key', 'measurement_guide_images_is_whole'],
    ['measurement_guide_images', 'sha256', 'measurement_guide_images_is_whole'],
    ['measurement_guide_images', 'media_type', 'measurement_guide_images_is_whole'],
    ['measurement_guide_images', 'byte_size', 'measurement_guide_images_is_whole'],
    ['measurement_charts', 'storage_key', 'measurement_charts_is_whole'],
    ['measurement_charts', 'sha256', 'measurement_charts_is_whole'],
    ['measurement_charts', 'media_type', 'measurement_charts_is_whole'],
    ['measurement_charts', 'byte_size', 'measurement_charts_is_whole'],
    // 0113.
    ['material_requests', 'direction', 'material_requests_direction_valid'],
    ['tailor_budget_lines', 'scene_key', 'tailor_budget_lines_scene_key_is_derived'],
    ['tailor_budget_lines', 'garments', 'tailor_budget_lines_garments_positive'],
    ['tailor_budget_lines', 'per_garment_minor', 'tailor_budget_lines_budget_non_negative'],
    ['tailor_budget_lines', 'currency', 'tailor_budget_lines_currency_shape'],
    // 0114. `member_ids` NULL would make cardinality() NULL and both arms of
    // _members_match UNKNOWN, admitting a team share that names nobody.
    ['raw_material_shares', 'audience', 'raw_material_shares_audience_valid'],
    ['raw_material_shares', 'audience', 'raw_material_shares_members_match'],
    ['raw_material_shares', 'member_ids', 'raw_material_shares_members_match'],
    ['raw_material_shares', 'audience', 'raw_material_shares_lands_somewhere'],
    // 0115–0117 (Prompt 4b). Bare predicates over NOT NULL columns; and the two
    // authorship CHECKs, where `= false` / `= true` on a NULL `created_by_vendor`
    // would leave both arms UNKNOWN and admit a row with no author at all.
    ['vendor_access_links', 'token_sha256', 'vendor_access_links_sha256_shape'],
    ['vendor_access_links', 'label', 'vendor_access_links_label_usable'],
    ['vendor_team_members', 'name', 'vendor_team_members_name_usable'],
    ['vendor_contacts', 'name', 'vendor_contacts_name_usable'],
    ['vendor_contacts', 'relation', 'vendor_contacts_relation_valid'],
    ['vendor_private_clients', 'name', 'vendor_private_clients_name_usable'],
    ['vendor_private_clients', 'orders', 'vendor_private_clients_orders_non_negative'],
    ['vendor_proposals', 'title', 'vendor_proposals_title_usable'],
    ['vendor_proposals', 'client_name', 'vendor_proposals_client_usable'],
    ['vendor_proposals', 'delivery_days', 'vendor_proposals_days_positive'],
    ['vendor_proposals', 'status', 'vendor_proposals_status_valid'],
    ['vendor_proposals', 'status', 'vendor_proposals_sent_whole'],
    ['vendor_proposal_lines', 'style', 'vendor_proposal_lines_style_usable'],
    ['vendor_proposal_lines', 'quantity', 'vendor_proposal_lines_quantity_positive'],
    ['vendor_proposal_lines', 'rate_minor', 'vendor_proposal_lines_rate_non_negative'],
    ['vendor_proposal_lines', 'currency', 'vendor_proposal_lines_currency_valid'],
    ['vendor_proposal_lines', 'sort_order', 'vendor_proposal_lines_sort_non_negative'],
    ['vendor_cost_lines', 'label', 'vendor_cost_lines_label_usable'],
    ['vendor_cost_lines', 'currency', 'vendor_cost_lines_currency_valid'],
    ['vendor_cost_lines', 'sort_order', 'vendor_cost_lines_sort_non_negative'],
    ['library_items', 'created_by_vendor', 'library_items_one_author'],
    ['library_items', 'library', 'library_items_one_author'],
    ['vendor_tags', 'created_by_vendor', 'vendor_tags_one_author'],
    // 0118–0119 (Update 5, Prompt 2). Bare predicates over NOT NULL columns.
    ['org_files', 'original_name', 'org_files_name_usable'],
    ['org_files', 'content_type', 'org_files_type_usable'],
    ['org_files', 'storage_key', 'org_files_key_usable'],
    ['audit_events', 'action', 'audit_events_action_usable'],
    ['audit_events', 'target_kind', 'audit_events_target_kind_usable'],
    ['audit_events', 'target_id', 'audit_events_target_id_usable'],
    ['mail_outbox', 'to_email', 'mail_outbox_to_shape'],
    ['mail_outbox', 'subject', 'mail_outbox_subject_usable'],
    ['mail_outbox', 'text_body', 'mail_outbox_text_usable'],
    ['mail_outbox', 'attachments', 'mail_outbox_attachments_array'],
    ['mail_outbox', 'kind', 'mail_outbox_kind_valid'],
    ['mail_outbox', 'status', 'mail_outbox_status_valid'],
    ['mail_outbox', 'status', 'mail_outbox_sent_iff'],
    ['mail_outbox', 'attempts', 'mail_outbox_attempts_bounded'],
    // 0120 (Update 5, Prompt 3). Bare predicates over NOT NULL columns.
    ['project_details', 'currency', 'project_details_currency_shape'],
    ['project_team_members', 'client_id', 'project_team_members_client_id_usable'],
    ['project_team_members', 'position', 'project_team_members_position_non_negative'],
    ['project_team_members', 'name', 'project_team_members_name_usable'],
    ['team_member_documents', 'kind', 'team_member_documents_kind_valid'],
    ['project_locations', 'client_id', 'project_locations_client_id_usable'],
    ['project_locations', 'position', 'project_locations_position_non_negative'],
    ['project_locations', 'name', 'project_locations_name_usable'],
    ['project_songs', 'client_id', 'project_songs_client_id_usable'],
    ['project_songs', 'position', 'project_songs_position_non_negative'],
    ['project_songs', 'title', 'project_songs_title_usable'],
    ['merch_plan_items', 'client_id', 'merch_plan_items_client_id_usable'],
    ['merch_plan_items', 'position', 'merch_plan_items_position_non_negative'],
    ['merch_plan_items', 'sizes', 'merch_plan_items_sizes_object'],
    ['merch_plan_items', 'currency', 'merch_plan_items_currency_shape'],
    ['merch_plan_items', 'review', 'merch_plan_items_review_valid'],
    ['brand_deals', 'client_id', 'brand_deals_client_id_usable'],
    ['brand_deals', 'position', 'brand_deals_position_non_negative'],
    ['brand_deals', 'brand', 'brand_deals_brand_usable'],
    ['brand_deals', 'currency', 'brand_deals_currency_shape'],
    ['brand_deals', 'status', 'brand_deals_status_valid'],
    ['project_terms', 'client_id', 'project_terms_client_id_usable'],
    ['project_terms', 'position', 'project_terms_position_non_negative'],
    ['project_terms', 'word', 'project_terms_word_usable'],
    ['proposals', 'sections_off', 'proposals_sections_known'],
    ['proposals', 'status', 'proposals_status_valid'],
    ['proposals', 'status', 'proposals_sent_iff'],
    ['proposals', 'status', 'proposals_decided_whole'],
    ['proposal_timeline_steps', 'client_id', 'proposal_timeline_steps_client_id_usable'],
    ['proposal_timeline_steps', 'position', 'proposal_timeline_steps_position_non_negative'],
    ['proposal_refs', 'position', 'proposal_refs_position_non_negative'],
    ['proposal_versions', 'snapshot', 'proposal_versions_snapshot_object'],
    ['planned_scenes', 'client_id', 'planned_scenes_client_id_usable'],
    ['planned_scenes', 'position', 'planned_scenes_position_non_negative'],
    ['planned_scenes', 'title', 'planned_scenes_title_usable'],
    // 0121: bare expressions over these columns, sound only while each is NOT NULL.
    ['kb_folders', 'client_id', 'kb_folders_client_id_usable'],
    ['kb_folders', 'position', 'kb_folders_position_non_negative'],
    ['kb_folders', 'name', 'kb_folders_name_usable'],
    ['kb_articles', 'client_id', 'kb_articles_client_id_usable'],
    ['kb_articles', 'position', 'kb_articles_position_non_negative'],
    ['kb_articles', 'title', 'kb_articles_title_usable'],
    ['kb_articles', 'tags', 'kb_articles_tags_bounded'],
    ['glossary_terms', 'client_id', 'glossary_terms_client_id_usable'],
    ['glossary_terms', 'position', 'glossary_terms_position_non_negative'],
    ['glossary_terms', 'term', 'glossary_terms_term_usable'],
    ['glossary_notes', 'client_id', 'glossary_notes_client_id_usable'],
    ['glossary_notes', 'position', 'glossary_notes_position_non_negative'],
    ['glossary_notes', 'term_key', 'glossary_notes_term_key_shape'],
    ['glossary_notes', 'note', 'glossary_notes_note_usable'],
    ['glossary_pictures', 'client_id', 'glossary_pictures_client_id_usable'],
    ['glossary_pictures', 'position', 'glossary_pictures_position_non_negative'],
    ['glossary_pictures', 'term_key', 'glossary_pictures_term_key_shape'],
    ['video_folders', 'client_id', 'video_folders_client_id_usable'],
    ['video_folders', 'position', 'video_folders_position_non_negative'],
    ['video_folders', 'name', 'video_folders_name_usable'],
    ['saved_videos', 'client_id', 'saved_videos_client_id_usable'],
    ['saved_videos', 'position', 'saved_videos_position_non_negative'],
    ['saved_videos', 'title', 'saved_videos_title_usable'],
    ['reference_pictures', 'client_id', 'reference_pictures_client_id_usable'],
    ['reference_pictures', 'position', 'reference_pictures_position_non_negative'],
    ['reference_pictures', 'title', 'reference_pictures_title_usable'],
    ['inspiration_items', 'client_id', 'inspiration_items_client_id_usable'],
    ['inspiration_items', 'position', 'inspiration_items_position_non_negative'],
    ['inspiration_items', 'category', 'inspiration_items_category_usable'],
    ['inspiration_items', 'platform', 'inspiration_items_platform_valid'],
    ['user_preferences', 'key', 'user_preferences_key_shape'],
    ['user_preferences', 'value', 'user_preferences_value_bounded'],
    // 0122: bare expressions over these columns, sound only while each is NOT NULL.
    ['paper_bills', 'client_id', 'paper_bills_client_id_usable'],
    ['paper_bills', 'position', 'paper_bills_position_non_negative'],
    ['paper_bills', 'kind', 'paper_bills_kind_valid'],
    ['paper_bills', 'currency', 'paper_bills_currency_shape'],
    ['bank_statements', 'client_id', 'bank_statements_client_id_usable'],
    ['bank_statements', 'position', 'bank_statements_position_non_negative'],
    ['bank_statements', 'bank', 'bank_statements_bank_usable'],
    ['merch_design_production', 'client_id', 'merch_design_production_client_id_usable'],
    ['merch_design_production', 'position', 'merch_design_production_position_non_negative'],
    ['merch_design_production', 'sizes', 'merch_design_production_sizes_object'],
    ['merch_design_production', 'currency', 'merch_design_production_currency_shape'],
    ['house_profiles', 'client_id', 'house_profiles_client_id_usable'],
    ['house_profiles', 'position', 'house_profiles_position_non_negative'],
    ['house_profiles', 'formats', 'house_profiles_formats_bounded'],
    ['talent_documents', 'client_id', 'talent_documents_client_id_usable'],
    ['talent_documents', 'position', 'talent_documents_position_non_negative'],
    ['talent_notes', 'client_id', 'talent_notes_client_id_usable'],
    ['talent_notes', 'position', 'talent_notes_position_non_negative'],
    ['talent_notes', 'body', 'talent_notes_body_usable'],
    ['talent_charges', 'client_id', 'talent_charges_client_id_usable'],
    ['talent_charges', 'position', 'talent_charges_position_non_negative'],
    ['talent_charges', 'service', 'talent_charges_service_usable'],
    ['shop_saves', 'client_id', 'shop_saves_client_id_usable'],
    ['shop_saves', 'position', 'shop_saves_position_non_negative'],
    ['shop_cart_items', 'client_id', 'shop_cart_items_client_id_usable'],
    ['shop_cart_items', 'position', 'shop_cart_items_position_non_negative'],
    ['shop_cart_items', 'quantity', 'shop_cart_items_quantity_positive'],
    ['image_briefs', 'client_id', 'image_briefs_client_id_usable'],
    ['image_briefs', 'position', 'image_briefs_position_non_negative'],
    ['image_briefs', 'size', 'image_briefs_size_valid'],
    ['image_briefs', 'highest_marker', 'image_briefs_highest_marker_non_negative'],
    ['image_brief_markers', 'client_id', 'image_brief_markers_client_id_usable'],
    ['image_brief_markers', 'position', 'image_brief_markers_position_non_negative'],
    ['image_brief_markers', 'n', 'image_brief_markers_n_positive'],
    ['image_brief_markers', 'x', 'image_brief_markers_x_range'],
    ['image_brief_markers', 'y', 'image_brief_markers_y_range'],
    ['transcript_videos', 'client_id', 'transcript_videos_client_id_usable'],
    ['transcript_videos', 'position', 'transcript_videos_position_non_negative'],
    ['transcript_videos', 'title', 'transcript_videos_title_usable'],
    ['transcripts', 'client_id', 'transcripts_client_id_usable'],
    ['transcripts', 'position', 'transcripts_position_non_negative'],
    ['transcripts', 'title', 'transcripts_title_usable'],
    ['transcripts', 'folder', 'transcripts_folder_usable'],
    ['transcripts', 'transcribed_by', 'transcripts_transcribed_by_shape'],
    ['transcript_lines', 'client_id', 'transcript_lines_client_id_usable'],
    ['transcript_lines', 'position', 'transcript_lines_position_non_negative'],
    ['transcript_lines', 'text', 'transcript_lines_text_usable'],
    // 0123: bare expressions over these columns, sound only while each is NOT NULL.
    ['user_credentials', 'password_hash', 'user_credentials_password_hash_argon2id'],
    ['sessions', 'secret_hash', 'sessions_secret_hash_shape'],
    ['email_tokens', 'kind', 'email_tokens_kind_valid'],
    ['email_tokens', 'token_hash', 'email_tokens_token_hash_shape'],
    ['email_tokens', 'expires_at', 'email_tokens_expiry_after_start'],
    ['user_profile_answers', 'persona', 'user_profile_answers_persona_valid'],
    ['user_profile_answers', 'question_key', 'user_profile_answers_question_key_shape'],
    ['user_profile_answers', 'answer', 'user_profile_answers_answer_shape'],
    ['invitations', 'email', 'invitations_email_shape'],
    ['invitations', 'persona', 'invitations_persona_valid'],
    ['invitations', 'project_role', 'invitations_project_role_valid'],
    ['invitations', 'project_role', 'invitations_cast_has_character'],
    ['invitations', 'token_hash', 'invitations_token_hash_shape'],
    ['invitations', 'expires_at', 'invitations_expiry_after_start'],
    ['project_members', 'role', 'project_members_role_valid'],
    ['project_members', 'role', 'project_members_cast_has_character'],
    // 0124: bare expressions over these columns, sound only while each is NOT NULL.
    ['discussion_groups', 'name', 'discussion_groups_name_usable'],
    ['discussion_groups', 'kind', 'discussion_groups_kind_valid'],
    ['discussion_members', 'display_name', 'discussion_members_display_name_usable'],
    ['discussion_members', 'kind', 'discussion_members_kind_valid'],
    ['discussion_decisions', 'state', 'discussion_decisions_state_valid'],
    ['discussion_comments', 'body', 'discussion_comments_body_usable'],
    ['notifications', 'kind', 'notifications_kind_shape'],
    ['notifications', 'title', 'notifications_title_usable'],
    ['notification_prefs', 'kind', 'notification_prefs_kind_shape'],
    ['talent_messages', 'body', 'talent_messages_body_usable'],
    ['call_requests', 'topic', 'call_requests_topic_valid'],
    ['call_requests', 'at_time', 'call_requests_at_time_shape'],
    ['call_requests', 'minutes', 'call_requests_minutes_valid'],
    ['call_requests', 'time_zone', 'call_requests_time_zone_usable'],
    ['call_requests', 'name', 'call_requests_name_usable'],
    ['call_requests', 'email', 'call_requests_email_shape'],
    ['care_messages', 'subject', 'care_messages_subject_usable'],
    ['care_messages', 'body', 'care_messages_body_usable'],
    // 0125: bare expressions over these columns, sound only while each is NOT NULL.
    ['look_reviews', 'highest_marker', 'look_reviews_highest_marker_non_negative'],
    ['look_review_rounds', 'kind', 'look_review_rounds_kind_valid'],
    ['look_review_rounds', 'as_role', 'look_review_rounds_as_role_valid'],
    ['look_review_rounds', 'to_roles', 'look_review_rounds_to_roles_known'],
    ['look_review_rounds', 'kind', 'look_review_rounds_approver'],
    ['look_review_rounds', 'as_role', 'look_review_rounds_approver'],
    ['look_review_markers', 'n', 'look_review_markers_n_positive'],
    ['look_review_markers', 'x', 'look_review_markers_x_range'],
    ['look_review_markers', 'y', 'look_review_markers_y_range'],
    ['look_review_markers', 'note', 'look_review_markers_note_usable'],
    ['cast_measurement_sets', 'kind', 'cast_measurement_sets_kind_valid'],
    ['cast_measurement_sets', 'name', 'cast_measurement_sets_name_usable'],
    ['cast_measurement_sets', 'values', 'cast_measurement_sets_values_object'],
    ['cast_gallery_items', 'kind', 'cast_gallery_items_kind_valid'],
    ['cast_gallery_items', 'tags', 'cast_gallery_items_tags_bounded'],
    ['personal_boards', 'name', 'personal_boards_name_usable'],
    ['personal_board_images', 'position_key', 'personal_board_images_position_key_shape'],
    // 0126: bare expressions over these columns, sound only while each is NOT NULL.
    ['leads', 'title', 'leads_title_usable'],
    ['leads', 'category', 'leads_category_valid'],
    ['leads', 'needs', 'leads_lists_bounded'],
    ['leads', 'deliverables', 'leads_lists_bounded'],
    ['leads', 'status', 'leads_status_valid'],
    ['lead_pictures', 'position', 'lead_pictures_position_non_negative'],
    ['public_leads', 'status', 'public_leads_status_valid'],
    ['lead_applications', 'message', 'lead_applications_message_usable'],
    ['lead_applications', 'status', 'lead_applications_status_valid'],
    ['lead_applications', 'applicant_org_id', 'lead_applications_not_own'],
    ['lead_applications', 'poster_org_id', 'lead_applications_not_own'],
    ['hire_requests', 'message', 'hire_requests_message_usable'],
    ['hire_requests', 'status', 'hire_requests_status_valid'],
    ['hire_requests', 'requester_org_id', 'hire_requests_not_own'],
    ['hire_requests', 'poster_org_id', 'hire_requests_not_own'],
    ['listing_enquiries', 'kind', 'listing_enquiries_kind_valid'],
    ['listing_enquiries', 'message', 'listing_enquiries_message_usable'],
    ['listing_enquiries', 'contact_name', 'listing_enquiries_contact_usable'],
    ['listing_enquiries', 'contact_email', 'listing_enquiries_email_shape'],
    ['listing_enquiries', 'status', 'listing_enquiries_status_valid'],
    ['listing_enquiries', 'enquirer_org_id', 'listing_enquiries_not_own'],
    ['listing_enquiries', 'poster_org_id', 'listing_enquiries_not_own'],
    ['moderation_reports', 'target_kind', 'moderation_reports_kind_valid'],
    ['moderation_reports', 'reason', 'moderation_reports_reason_valid'],
    ['moderation_reports', 'status', 'moderation_reports_status_valid'],
    // 0143: bare expressions over these columns, sound only while each is NOT NULL.
    ['freelancer_portfolios', 'name', 'freelancer_portfolios_name_usable'],
    ['freelancer_portfolios', 'role', 'freelancer_portfolios_role_usable'],
    ['freelancer_portfolios', 'category', 'freelancer_portfolios_category_valid'],
    ['freelancer_portfolios', 'tags', 'freelancer_portfolios_lists_bounded'],
    ['freelancer_portfolios', 'tools', 'freelancer_portfolios_lists_bounded'],
    ['freelancer_portfolios', 'skills', 'freelancer_portfolios_json_arrays'],
    ['freelancer_portfolios', 'jobs', 'freelancer_portfolios_json_arrays'],
    ['freelancer_portfolios', 'education', 'freelancer_portfolios_json_arrays'],
    ['freelancer_portfolios', 'awards', 'freelancer_portfolios_json_arrays'],
    ['freelancer_portfolios', 'testimonials', 'freelancer_portfolios_json_arrays'],
    ['freelancer_portfolios', 'services', 'freelancer_portfolios_json_arrays'],
    ['portfolio_works', 'title', 'portfolio_works_title_usable'],
    ['portfolio_works', 'position', 'portfolio_works_position_range'],
    ['portfolio_requests', 'kind', 'portfolio_requests_kind_valid'],
    ['portfolio_requests', 'status', 'portfolio_requests_status_valid'],
    ['portfolio_requests', 'requester_org_id', 'portfolio_requests_not_own'],
    ['portfolio_requests', 'poster_org_id', 'portfolio_requests_not_own'],
    ['portfolio_requests', 'requester_name', 'portfolio_requests_text_usable'],
    ['portfolio_reviews', 'stars', 'portfolio_reviews_stars_range'],
    // 0127: bare expressions over these columns, sound only while each is NOT NULL.
    ['image_generations', 'model', 'image_generations_model_usable'],
    ['image_generations', 'size', 'image_generations_size_valid'],
    ['image_generations', 'prompt', 'image_generations_prompt_usable'],
    ['org_ai_budgets', 'month', 'org_ai_budgets_month_first_day'],
    ['org_ai_budgets', 'text_cap_usd', 'org_ai_budgets_cap_range'],
    ['stock_licences', 'source', 'stock_licences_source_valid'],
    ['stock_licences', 'source_id', 'stock_licences_source_id_usable'],
    ['stock_licences', 'page_url', 'stock_licences_page_url_https'],
    ['stock_licences', 'licence_name', 'stock_licences_licence_name_usable'],
    ['transcription_jobs', 'provider', 'transcription_jobs_provider_valid'],
    ['transcription_jobs', 'model', 'transcription_jobs_model_usable'],
    ['transcription_jobs', 'status', 'transcription_jobs_status_valid'],
    ['transcription_jobs', 'status', 'transcription_jobs_finished_iff'],
    ['transcription_jobs', 'status', 'transcription_jobs_failure_says_why'],
    ['transcription_jobs', 'status', 'transcription_jobs_done_is_whole'],
    // 0128: bare expressions over these columns, sound only while each is NOT NULL.
    ['subscriptions', 'plan', 'subscriptions_plan_valid'],
    ['subscriptions', 'status', 'subscriptions_status_valid'],
    ['subscriptions', 'status', 'subscriptions_trial_has_end'],
    ['subscriptions', 'plan', 'subscriptions_enterprise_iff_limits'],
    ['subscriptions', 'plan', 'subscriptions_scheduled_plan_valid'],
    ['subscriptions', 'plan', 'subscriptions_student_free'],
    ['subscriptions', 'status', 'subscriptions_student_free'],
    ['platform_settings', 'key', 'platform_settings_company_gstin'],
    ['billing_profiles', 'legal_name', 'billing_profiles_legal_name_usable'],
    ['billing_profiles', 'address_line1', 'billing_profiles_address_usable'],
    ['billing_profiles', 'city', 'billing_profiles_city_usable'],
    ['billing_profiles', 'state', 'billing_profiles_state_valid'],
    ['billing_profiles', 'state', 'billing_profiles_gstin_in_state'],
    ['billing_profiles', 'pin', 'billing_profiles_pin_shape'],
    ['invoice_sequences', 'last_number', 'invoice_sequences_number_range'],
    ['invoices', 'number', 'invoices_number_shape'],
    // invoices.plan is no longer here: 0192 made it nullable for an add-on or credits invoice, and recreated
    // invoices_plan_valid as `plan IS NULL OR plan IN (...)`, which decides the NULL itself rather than leaning on
    // a NOT NULL. invoices_plan_or_item refuses an invoice naming no plan and no item (tested under 0192).
    ['invoices', 'period_start', 'invoices_period_ordered'],
    ['invoices', 'period_end', 'invoices_period_ordered'],
    ['invoices', 'subtotal_minor', 'invoices_total_adds_up'],
    ['invoices', 'cgst_minor', 'invoices_total_adds_up'],
    ['invoices', 'sgst_minor', 'invoices_total_adds_up'],
    ['invoices', 'igst_minor', 'invoices_total_adds_up'],
    ['invoices', 'total_minor', 'invoices_total_adds_up'],
    ['invoices', 'igst_minor', 'invoices_one_kind_of_gst'],
    ['invoices', 'place_of_supply', 'invoices_gst_follows_place'],
    ['invoices', 'supplier_state', 'invoices_gst_follows_place'],
    ['invoices', 'currency', 'invoices_currency_inr'],
    ['invoices', 'bill_to_name', 'invoices_parties_usable'],
    ['invoices', 'supplier_name', 'invoices_parties_usable'],
    ['invoices', 'supplier_gstin', 'invoices_gstins_shape'],
    ['billing_events', 'event', 'billing_events_event_usable'],
    ['billing_events', 'outcome', 'billing_events_outcome_valid'],
    ['billing_events', 'outcome', 'billing_events_unmatched_iff_no_org'],
    ['orgs', 'plan', 'orgs_plan_valid'],
    ['transcription_jobs', 'chunks_done', 'transcription_jobs_chunks_valid'],
    // 0129: each care CHECK opens with `key <>`, sound only while key (the primary key) cannot be NULL;
    // the training video CHECKs are bare expressions over NOT NULL columns.
    ['platform_settings', 'key', 'platform_settings_care_email_software'],
    ['platform_settings', 'key', 'platform_settings_care_email_designer'],
    ['platform_settings', 'key', 'platform_settings_care_phone'],
    ['platform_settings', 'key', 'platform_settings_care_hours'],
    ['training_videos', 'title', 'training_videos_title_usable'],
    ['training_videos', 'duration_seconds', 'training_videos_duration_measured'],
    ['training_videos', 'position_key', 'training_videos_position_key_shape'],
    // 0130: bare comparisons over these columns, sound only while each is NOT NULL.
    ['research_tags', 'tag_kind', 'research_tags_kind_valid'],
    ['research_tags', 'tag_kind', 'research_tags_ref_matches_kind'],
    ['research_tags', 'tag_ref', 'research_tags_ref_matches_kind'],
    // 0131: a bare expression over a NOT NULL column.
    ['tailor_request_measurements', 'character_name', 'trm_name_usable'],
    // 0133: bare expressions over these columns, sound only while each is NOT NULL.
    ['admin_audit', 'action', 'admin_audit_action_shape'],
    ['admin_audit', 'target_kind', 'admin_audit_target_kind_valid'],
    ['admin_audit', 'target_id', 'admin_audit_target_id_usable'],
    // ('admin_audit', 'reason') left this list in 0164: the column is nullable and the CHECK decides NULL first.
    // 0164: bare expressions over these columns, sound only while each is NOT NULL.
    ['users', 'is_platform_admin', 'users_admin_role_iff_admin'],
    ['cms_admin_invites', 'email', 'cms_admin_invites_email_shape'],
    ['cms_admin_invites', 'role', 'cms_admin_invites_role_valid'],
    ['cms_role_permissions', 'role', 'cms_role_permissions_role_valid'],
    ['cms_role_permissions', 'module', 'cms_role_permissions_module_valid'],
    // 0165: bare expressions over these columns, sound only while each is NOT NULL.
    ['users', 'approval', 'users_approval_valid'],
    ['users', 'kyc_status', 'users_kyc_status_valid'],
    ['user_kyc_documents', 'kind', 'user_kyc_documents_kind_valid'],
    ['user_kyc_documents', 'storage_key', 'user_kyc_documents_key_shape'],
    ['user_kyc_documents', 'sha256', 'user_kyc_documents_sha_shape'],
    ['user_kyc_documents', 'byte_size', 'user_kyc_documents_size_valid'],
    ['user_kyc_documents', 'content_type', 'user_kyc_documents_type_valid'],
    ['login_events', 'device', 'login_events_device_shape'],
    ['user_events', 'module', 'user_events_module_usable'],
    ['user_events', 'action', 'user_events_action_usable'],
    ['user_events', 'level', 'user_events_level_valid'],
    ['user_events', 'device', 'user_events_device_shape'],
    // 0166: bare expressions over these columns, sound only while each is NOT NULL.
    ['cms_message_templates', 'key', 'cms_message_templates_key_shape'],
    ['cms_message_templates', 'name', 'cms_message_templates_name_usable'],
    ['cms_message_templates', 'event', 'cms_message_templates_event_usable'],
    ['cms_message_templates', 'body', 'cms_message_templates_body_usable'],
    ['cms_messages', 'channel', 'cms_messages_channel_valid'],
    ['cms_messages', 'template', 'cms_messages_template_usable'],
    ['cms_messages', 'to_label', 'cms_messages_to_label_usable'],
    ['cms_messages', 'body', 'cms_messages_body_usable'],
    ['cms_messages', 'status', 'cms_messages_status_valid'],
    ['cms_messages', 'status', 'cms_messages_failed_says_why'],
    // 0167: bare expressions over these columns, sound only while each is NOT NULL.
    ['cms_images', 'sha256', 'cms_images_sha_shape'],
    ['cms_images', 'content_type', 'cms_images_type_valid'],
    ['cms_images', 'byte_size', 'cms_images_size_valid'],
    ['cms_images', 'purpose', 'cms_images_purpose_shape'],
    ['cms_designs', 'title', 'cms_designs_title_usable'],
    ['cms_designs', 'category', 'cms_designs_category_valid'],
    ['cms_designs', 'price_rupees', 'cms_designs_price_range'],
    ['cms_designs', 'status', 'cms_designs_status_valid'],
    ['cms_merch_products', 'name', 'cms_merch_products_name_usable'],
    ['cms_merch_products', 'product_type', 'cms_merch_products_type_valid'],
    ['cms_merch_products', 'price_rupees', 'cms_merch_products_price_floor'],
    ['cms_merch_products', 'moq', 'cms_merch_products_moq_range'],
    ['cms_merch_products', 'stock', 'cms_merch_products_stock_range'],
    ['cms_merch_products', 'sold', 'cms_merch_products_sold_counted'],
    ['cms_merch_products', 'template', 'cms_merch_products_template_valid'],
    ['cms_merch_products', 'status', 'cms_merch_products_status_valid'],
    ['cms_components', 'name', 'cms_components_name_usable'],
    ['cms_components', 'group_name', 'cms_components_group_valid'],
    ['cms_components', 'era', 'cms_components_era_valid'],
    ['cms_components', 'status', 'cms_components_status_valid'],
    ['cms_size_charts', 'name', 'cms_size_charts_name_usable'],
    ['cms_size_charts', 'unit', 'cms_size_charts_unit_valid'],
    ['cms_size_charts', 'note', 'cms_size_charts_note_bounded'],
    ['cms_size_charts', 'headers', 'cms_size_charts_shape'],
    ['cms_size_charts', 'sizes', 'cms_size_charts_shape'],
    ['cms_measurements', 'name', 'cms_measurements_name_usable'],
    ['cms_measurements', 'body_area', 'cms_measurements_area_valid'],
    ['cms_measurements', 'unit', 'cms_measurements_unit_valid'],
    ['cms_measurements', 'how', 'cms_measurements_how_bounded'],
    ['cms_measurements', 'status', 'cms_measurements_status_valid'],
    ['cms_content_events', 'kind', 'cms_content_events_kind_valid'],
    ['cms_content_events', 'kind', 'cms_content_events_names_its_item'],
    ['cms_card_styles', 'kind', 'cms_card_styles_kind_valid'],
    ['cms_card_styles', 'item_id', 'cms_card_styles_item_shape'],
    ['cms_card_styles', 'style', 'cms_card_styles_style_valid'],
    // 0168: bare expressions over these columns, sound only while each is NOT NULL.
    ['cms_brands', 'name', 'cms_brands_name_usable'],
    ['cms_brands', 'kind', 'cms_brands_kind_valid'],
    ['cms_brands', 'status', 'cms_brands_status_valid'],
    ['cms_shop_products', 'name', 'cms_shop_products_name_usable'],
    ['cms_shop_products', 'category', 'cms_shop_products_category_valid'],
    ['cms_shop_products', 'price_minor', 'cms_shop_products_price_valid'],
    ['cms_shop_products', 'stock', 'cms_shop_products_stock_valid'],
    ['cms_shop_products', 'sold', 'cms_shop_products_sold_valid'],
    ['cms_shop_products', 'fulfilment', 'cms_shop_products_fulfilment_valid'],
    ['cms_shop_products', 'status', 'cms_shop_products_status_valid'],
    ['cms_orders', 'customer_name', 'cms_orders_customer_usable'],
    ['cms_orders', 'source', 'cms_orders_source_valid'],
    ['cms_orders', 'mode', 'cms_orders_mode_valid'],
    ['cms_orders', 'status', 'cms_orders_status_valid'],
    ['cms_orders', 'status', 'cms_orders_status_has_its_time'],
    ['cms_orders', 'deliver_to', 'cms_orders_deliver_to_usable'],
    ['cms_leads', 'name', 'cms_leads_name_usable'],
    ['cms_leads', 'kind', 'cms_leads_kind_valid'],
    ['cms_leads', 'source', 'cms_leads_source_valid'],
    ['cms_leads', 'stage', 'cms_leads_stage_valid'],
    ['cms_leads', 'origin_kind', 'cms_leads_origin_valid'],
    ['market_listings', 'offer', 'market_listings_offer_valid'],
    ['market_listings', 'views', 'market_listings_views_valid'],
    ['public_listings', 'offer', 'public_listings_offer_valid'],
    ['public_listings', 'review', 'public_listings_review_valid'],
    ['platform_settings', 'key', 'platform_settings_market_review'],
    ['consult_requests', 'updates_via', 'consult_requests_updates_via_valid'],
    ['call_requests', 'status', 'call_requests_status_valid'],
    ['call_requests', 'updates_via', 'call_requests_updates_via_valid'],
    // 0169: bare expressions over these columns, sound only while each is NOT NULL.
    ['cms_pages', 'title', 'cms_pages_title_usable'],
    ['cms_pages', 'slug', 'cms_pages_slug_shape'],
    ['cms_pages', 'status', 'cms_pages_status_valid'],
    ['cms_pages', 'status', 'cms_pages_published_dated'],
    ['cms_pages', 'blocks', 'cms_pages_blocks_list'],
    ['cms_pages', 'views', 'cms_pages_views_counted'],
    ['cms_menu_items', 'menu', 'cms_menu_items_menu_valid'],
    ['cms_menu_items', 'menu', 'cms_menu_items_parent_in_side'],
    ['cms_menu_items', 'removed', 'cms_menu_items_removed_is_code'],
    ['cms_banners', 'page', 'cms_banners_page_valid'],
    ['cms_banners', 'title', 'cms_banners_title_usable'],
    ['cms_banners', 'text', 'cms_banners_text_bounded'],
    ['cms_banners', 'tint', 'cms_banners_tint_hex'],
    ['cms_notices', 'kind', 'cms_notices_kind_valid'],
    ['cms_notices', 'title', 'cms_notices_title_usable'],
    ['cms_notices', 'text', 'cms_notices_text_bounded'],
    ['health_checks', 'check_key', 'health_checks_key_valid'],
    ['health_checks', 'state', 'health_checks_state_valid'],
    ['health_checks', 'ok', 'health_checks_ok_is_state'],
    ['health_checks', 'state', 'health_checks_ok_is_state'],
    ['health_incidents', 'check_key', 'health_incidents_key_valid'],
    ['health_incidents', 'opened_at', 'health_incidents_closed_after_opened'],
    ['backup_runs', 'started_at', 'backup_runs_finished_whole'],
    ['org_exports', 'status', 'org_exports_status_valid'],
    ['org_exports', 'status', 'org_exports_ready_has_file'],
    ['org_exports', 'status', 'org_exports_file_only_when_ready'],
    ['org_exports', 'status', 'org_exports_failed_iff_error'],
    ['org_exports', 'status', 'org_exports_expired_has_end'],
    ['org_exports', 'status', 'org_exports_started_unless_queued'],
    ['org_closures', 'org_name', 'org_closures_org_name_usable'],
    ['org_closures', 'reason', 'org_closures_reason_given'],
    ['org_closures', 'requested_at', 'org_closures_fourteen_days'],
    ['org_closures', 'scheduled_for', 'org_closures_fourteen_days'],
    ['ownership_transfers', 'token_hash', 'ownership_transfers_token_hash_shape'],
    ['ownership_transfers', 'created_at', 'ownership_transfers_expiry_after_start'],
    ['ownership_transfers', 'expires_at', 'ownership_transfers_expiry_after_start'],
    ['ownership_transfers', 'from_user_id', 'ownership_transfers_not_to_self'],
    ['ownership_transfers', 'to_user_id', 'ownership_transfers_not_to_self'],
    // 0178: bare reads of these columns, sound only while each is NOT NULL.
    ['market_listings', 'offer', 'market_listings_sale_price_valid'],
    ['market_listings', 'offer', 'market_listings_deposit_valid'],
    ['listing_bookings', 'starts_on', 'listing_bookings_days_match'],
    ['listing_bookings', 'ends_on', 'listing_bookings_days_match'],
    ['listing_bookings', 'days', 'listing_bookings_days_match'],
    ['listing_bookings', 'day_rate_minor', 'listing_bookings_money_adds_up'],
    ['listing_bookings', 'deposit_minor', 'listing_bookings_money_adds_up'],
    ['listing_bookings', 'fee_minor', 'listing_bookings_money_adds_up'],
    ['listing_bookings', 'cover', 'listing_bookings_money_adds_up'],
    ['listing_bookings', 'cover_minor', 'listing_bookings_money_adds_up'],
    ['listing_bookings', 'total_minor', 'listing_bookings_money_adds_up'],
    ['listing_bookings', 'currency', 'listing_bookings_currency_shape'],
    ['listing_bookings', 'listing_title', 'listing_bookings_title_usable'],
    ['listing_bookings', 'status', 'listing_bookings_status_valid'],
    ['listing_bookings', 'status', 'listing_bookings_decided_whole'],
    ['cms_brands', 'channel', 'cms_brands_channel_valid'],
    ['cms_brands', 'channel', 'cms_brands_instagram_seller_handle'],
    ['library_saves', 'area', 'library_saves_area_valid'],
    ['library_saves', 'kind', 'library_saves_kind_valid'],
    ['library_saves', 'folder', 'library_saves_folder_usable'],
    ['library_saves', 'title', 'library_saves_text_usable'],
    ['collection_plan_versions', 'name', 'collection_plan_versions_name_usable'],
    ['collection_plan_versions', 'looks', 'collection_plan_versions_looks_list'],
    // 0180: bare reads of these columns, sound only while each is NOT NULL.
    ['design_customizations', 'name', 'design_customizations_name_usable'],
    ['design_customizations', 'product_title', 'design_customizations_product_title_usable'],
    ['design_customizations', 'made_for', 'design_customizations_made_for_valid'],
    ['design_customizations', 'items', 'design_customizations_items_valid'],
    // 0183: bare reads of these columns, sound only while each is NOT NULL (each CHECK also says IS NOT NULL first).
    ['video_analyses', 'source_kind', 'video_analyses_source_whole'],
    ['video_analyses', 'transcript', 'video_analyses_transcript_size'],
    ['video_analyses', 'format', 'video_analyses_format_known'],
    // 0184: a ray's kind, place, words, colour, marker, reach, colours, pictures and note are read bare.
    ['design_map_rays', 'centre_kind', 'design_map_rays_centre_kind_valid'],
    ['design_map_rays', 'position', 'design_map_rays_position_range'],
    ['design_map_rays', 'idea', 'design_map_rays_idea_usable'],
    ['design_map_rays', 'colour', 'design_map_rays_colour_hex'],
    ['design_map_rays', 'marker', 'design_map_rays_marker_valid'],
    ['design_map_rays', 'length', 'design_map_rays_length_range'],
    ['design_map_rays', 'palette', 'design_map_rays_palette_valid'],
    ['design_map_rays', 'images', 'design_map_rays_images_valid'],
    ['design_map_rays', 'note', 'design_map_rays_note_bounded'],
  ];

  it.each(LOAD_BEARING)(
    '%s.%s stays NOT NULL — %s is only sound because it is',
    async (table, column) => {
      const [row] = await sql<{ is_nullable: string }[]>`
        select is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = ${table} and column_name = ${column}`;
      expect(row?.is_nullable, `${table}.${column} is missing`).toBe('NO');
    },
  );

  /**
   * A NEW CHECK OVER A NULLABLE COLUMN IS THE BUG THIS FILE IS ABOUT.
   *
   * Enumerated rather than pattern-matched: parsing constraint expressions to
   * decide "can this go unknown" is a job for a person, and the list is the
   * record of that person having looked. Adding a constraint without deciding
   * fails here, which is the prompt to decide.
   */
  it('every CHECK in the schema has been audited for the NULL hole', async () => {
    const AUDITED = new Set([
      /*
       * 0074 · production houses and the content-type vocabulary. Five.
       *
       * `production_houses_name_usable` — `name` is NOT NULL, so
       *   `length(btrim(name))` cannot return NULL and the BETWEEN is total.
       *   Pinned in LOAD_BEARING above.
       * `production_houses_retired_after_created` — THE ONE WITH A REAL NULL
       *   CASE. `retired_at` IS nullable and most houses are live, so
       *   `retired_at >= created_at` alone would be UNKNOWN for every one of
       *   them and UNKNOWN is not FALSE. Written `retired_at IS NULL OR ...`,
       *   with the total arm first. Two tests above: one watching a NULL be
       *   ACCEPTED, one watching a backwards retirement be REJECTED — the pair
       *   is what separates a constraint that fires from one that exists.
       * `content_types_key_shape`, `content_types_sort_positive`,
       *   `content_types_label_present` — `key`, `sort` and `label` are all NOT
       *   NULL (key is the primary key), so each is a bare total predicate.
       *   All three pinned in LOAD_BEARING above.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      /*
       * 0075 · costumes.scene_key. ONE, and it has a real NULL case.
       *
       * `costumes_scene_key_shape` — `scene_key` IS nullable: a costume may
       *   hang off no scene at all, which is a character's general look. A
       *   bare regex would therefore be UNKNOWN for every unlinked costume,
       *   and UNKNOWN is not FALSE, so the row the constraint exists to refuse
       *   — a raw scenes uuid — would go in beside them. Written
       *   `scene_key IS NULL OR ...`, the total arm first, identical in shape
       *   to 0070's on measurement_specifications so the two cannot drift.
       *   Tests above watch it ACCEPT a NULL and REJECT a uuid.
       */
      'costumes_scene_key_shape',
      'production_houses_name_usable',
      'production_houses_retired_after_created',
      'content_types_key_shape',
      'content_types_sort_positive',
      'content_types_label_present',
      /*
       * 0073, all nine audited.
       *
       * `moodboards_subject_kind_valid` — `subject_kind` is NOT NULL, so
       *   `in (...)` is never UNKNOWN.
       * `moodboards_subject_matches_kind` — every leaf is `subject_kind = ...`
       *   (NOT NULL, total) or `is null`/`is not null` (always total by
       *   definition regardless of the tested column's nullability). No leaf
       *   can be UNKNOWN, so neither can the whole expression.
       * `moodboards_costume_key_shape` — `costume_key` IS nullable (NULL on a
       *   character board) and the `is null` arm is first and total.
       * `moodboards_name_present` — `name` is NOT NULL, so `length(btrim(...))`
       *   cannot return NULL.
       * `moodboard_images_content_hash_shape`, `..._storage_key_shape`,
       *   `..._byte_size_sane`, `..._media_type_valid` — all four columns are
       *   NOT NULL, so each bare comparison is total.
       * `moodboard_images_key_ends_with_hash` — both `storage_key` and
       *   `content_hash` are NOT NULL, so `||` cannot produce NULL and `like`
       *   cannot go UNKNOWN.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'moodboards_subject_kind_valid',
      'moodboards_subject_matches_kind',
      'moodboards_costume_key_shape',
      'moodboards_name_present',
      'moodboard_images_content_hash_shape',
      'moodboard_images_storage_key_shape',
      'moodboard_images_key_ends_with_hash',
      'moodboard_images_byte_size_sane',
      'moodboard_images_media_type_valid',
      /*
       * 0072 · the tailor network. Four are bare predicates over NOT NULL
       * columns (pinned in LOAD_BEARING above, so dropping one of those NOT
       * NULLs fails there rather than silently here):
       *   vendors_name_usable, vendors_kind_valid, vendors_standing_valid
       *   cva_change_key_is_anchored   refuses a scenes row uuid
       *   cva_role_valid
       * vendors_standing_is_attributed is a two-armed iff whose discriminant
       * (`standing`) is NOT NULL, and each arm decides its nullable columns
       * with IS NULL / IS NOT NULL rather than comparing them — so no arm can
       * evaluate to UNKNOWN.
       * The rest open on IS NULL, which is total, so an absent value is
       * admitted and a present one genuinely compared:
       *   vendors_contact_name_usable, vendors_phone_usable,
       *   vendors_email_shape, vendors_city_usable, vendors_notes_short,
       *   vendors_standing_note_usable,
       *   vendors_retired_reason_needs_retirement  (a reason needs a
       *     retirement to explain; both arms open on IS NULL)
       *   cva_note_short
       */
      'vendors_name_usable',
      'vendors_kind_valid',
      'vendors_standing_valid',
      'vendors_standing_is_attributed',
      'vendors_contact_name_usable',
      'vendors_phone_usable',
      'vendors_email_shape',
      'vendors_city_usable',
      'vendors_notes_short',
      'vendors_standing_note_usable',
      'vendors_retired_reason_needs_retirement',
      'cva_change_key_is_anchored',
      'cva_role_valid',
      'cva_note_short',
      /*
       * 0071 · wardrobe_spend. Four are bare predicates over NOT NULL columns
       * (pinned in LOAD_BEARING above, so dropping one of those NOT NULLs fails
       * there rather than silently here):
       *   _kind_valid               `kind = 'invoice'` — NOT NULL, total. The
       *                             structural half of the V1 decision: with one
       *                             permitted kind there is nothing to sum across.
       *   _change_key_is_anchored   NOT NULL regex, total. Refuses a row uuid.
       *   _currency_shape           NOT NULL regex, total.
       *   _amount_non_negative      NOT NULL comparison, total.
       * The rest each open on IS NULL, which is total, so an absent value is
       * admitted and a present one is genuinely compared:
       *   _payee_usable, _reference_usable, _voided_reason_usable, _note_short
       *   _not_both_ended           superseded and voided are different facts;
       *                             both arms decide NULL first.
       *   _supersedes_not_self, _superseded_by_not_self
       */
      'wardrobe_spend_kind_valid',
      'wardrobe_spend_currency_shape',
      'wardrobe_spend_amount_non_negative',
      'wardrobe_spend_change_key_is_anchored',
      'wardrobe_spend_payee_usable',
      'wardrobe_spend_reference_usable',
      'wardrobe_spend_voided_reason_usable',
      'wardrobe_spend_note_short',
      'wardrobe_spend_not_both_ended',
      'wardrobe_spend_supersedes_not_self',
      'wardrobe_spend_superseded_by_not_self',
      'breakdown_operations_body_is_object',
      'rate_cards_shoot_rate_positive',
      'costume_images_dimensions_positive',
      'costume_images_cost_non_negative',
      'costume_images_keys_present',
      /*
       * 0028, all four audited for the NULL hole:
       *
       * `costume_images_scope_valid` and `..._prompt_source_valid` — both
       *   columns are NOT NULL with a default, so `IN (...)` is never UNKNOWN.
       * `costume_images_item_matches_scope` — an equality between two total
       *   booleans. `scope` is NOT NULL so the left side is TRUE or FALSE, and
       *   `IS NOT NULL` never yields UNKNOWN. This is the one that would have
       *   been a hole written the obvious way: `scope <> 'garment' OR item IS
       *   NOT NULL` is fine, but `item = item` or any comparison against a
       *   nullable `item` would have gone UNKNOWN and admitted the row.
       * `costume_images_prompt_length` — `prompt` is NOT NULL, so `length()`
       *   cannot return NULL.
       *
       * Each has a test above that watches it REJECT a row, which is the part
       * that proves the reasoning rather than restating it.
       */
      'costume_images_scope_valid',
      'costume_images_prompt_source_valid',
      'costume_images_item_matches_scope',
      'costume_images_prompt_length',
      /*
       * 0039/0040, both audited.
       *
       * `costume_images_render_path_known` — `render_path IS NULL OR
       *   render_path IN (...)`. NULL is caught by the first arm, which is
       *   TRUE, so the disjunction is TRUE. A non-NULL value makes `IN` over
       *   non-null literals TRUE or FALSE, never UNKNOWN. No hole; NULL is
       *   permitted deliberately, for rows predating the column.
       *
       * `costume_images_swatch_hex_iff_swatch` — HAD A HOLE, fixed by 0040.
       *   As first written, a swatch render with a NULL hex gave
       *   `TRUE AND UNKNOWN` = UNKNOWN, and UNKNOWN satisfies a CHECK, so the
       *   one row it existed to refuse was admitted. Now `IS NOT NULL` is
       *   evaluated first: `FALSE AND UNKNOWN` is FALSE, so the arm is FALSE
       *   and the row is refused. Four tests above watch it reject.
       */
      'costume_images_render_path_known',
      'costume_images_swatch_hex_iff_swatch',
      /*
       * 0041, audited and written to the rule 0039 taught: `render_path IS
       * NULL` is decided first and is total, the permitted NULL is its own
       * arm, and the swatch arm proves `swatch_source IS NOT NULL` before
       * comparing it — so a missing source is FALSE rather than UNKNOWN.
       */
      'costume_images_swatch_source_iff_swatch',
      /*
       * 0046, audited. `state_name IS NULL` is TRUE for the permitted NULL and
       * the arm ends there, so no comparison over the nullable column is ever
       * reached — the failure mode where `scope = 'garment' AND btrim(...) <>
       * ''` goes `UNKNOWN` and admits the costume-scope state row it exists to
       * refuse. `scope` is NOT NULL with a default and is tested with
       * `IS NOT NULL` first anyway, rather than leaning on that. Four tests
       * above watch it: two accepts and two refusals.
       */
      'costume_images_state_belongs_to_a_garment',
      /*
       * 0042, all three audited. A condition state is a distinct physical
       * garment, so every column these touch is NOT NULL and no test can
       * yield UNKNOWN — and each is written so the NULL case is decided first
       * by a total predicate anyway, per the rule 0039 taught.
       *
       * `..._multiples_positive` — `multiples` is NOT NULL with a default, so
       *   `>= 1` is TRUE or FALSE. A zero would be a state that exists and
       *   costs nothing, which is a state somebody should have deleted.
       * `..._keys_are_derived` — both key columns are NOT NULL, and the check
       *   leads with `IS NOT NULL` rather than relying on that. It refuses a
       *   uuid-shaped `aggregation_key`, which is the stored-row-id failure
       *   that orphaned 110 looks.
       * `..._name_present` — `state_name` is NOT NULL, and `btrim(...) <> ''`
       *   on a NOT NULL column is total. An empty name would read as
       *   "default", which is exactly the state that is NOT stored.
       *
       * Each has a test above watching it REJECT a row.
       */
      'garment_states_multiples_positive',
      'garment_states_keys_are_derived',
      'garment_states_name_present',
      /*
       * 0029, both audited. `..._garment_count_matches_scope` is an equality
       * between two total booleans — `scope` is NOT NULL and IS NOT NULL never
       * yields UNKNOWN. `..._garment_count_positive` tolerates the NULL
       * EXPLICITLY rather than leaning on its neighbour to have excluded it:
       * two constraints that only work as a pair are two constraints one of
       * which can be dropped without anything failing.
       */
      'costume_images_garment_count_matches_scope',
      'costume_images_garment_count_positive',
      /*
       * 0030, all three audited.
       *
       * `..._garments_matches_scope` — an equality between two total booleans,
       *   the same shape as its two predecessors: `scope` is NOT NULL and
       *   `IS NOT NULL` never yields UNKNOWN.
       * `..._garments_is_array` — `jsonb_typeof` on a NULL input returns NULL,
       *   so the NULL is tolerated EXPLICITLY on the left of the OR rather
       *   than left to short-circuit. Written the obvious way
       *   (`jsonb_typeof("garments") = 'array'`) this would have been a hole:
       *   NULL = 'array' is UNKNOWN, and UNKNOWN satisfies a CHECK.
       * `..._garments_length_matches_count` — both NULLs tolerated explicitly
       *   for the same reason. It deliberately does NOT also assert that the
       *   two are present together; the two scope constraints already do that
       *   totally and in both directions, and a third voice would only make
       *   which-constraint-fires a coin flip.
       *
       * Each has a test above watching it REJECT a row.
       */
      'costume_images_garments_matches_scope',
      'costume_images_garments_is_array',
      'costume_images_garments_length_matches_count',
      'script_parse_events_kind_valid',
      'script_parse_events_before_matches_kind',
      'script_parse_events_outcome_is_object',
      'script_parse_events_counts_non_negative',
      'costume_looks_confidence_range',
      'costume_looks_items_is_array',
      'costume_looks_status_valid',
      'costume_looks_truncated_non_negative',
      'costume_looks_violations_is_array',
      'costume_looks_draws_positive',
      'costume_looks_refused_draws_in_range',
      'costume_looks_accepted_draws_in_range',
      'costume_looks_agreement_range',
      'costume_looks_draw_items_is_array',
      /*
       * 0031, both audited.
       *
       * `..._draw_violations_is_array` — `jsonb_typeof(NULL)` is NULL and
       *   `NULL = 'array'` is UNKNOWN, which SATISFIES a CHECK. The NULL is
       *   tolerated explicitly on the left of the OR rather than left to
       *   short-circuit, so the column's nullability is not load-bearing on
       *   an accident.
       * `..._draw_violations_one_per_draw` — same NULL tolerance, and `draws`
       *   is NOT NULL so the comparison itself cannot go UNKNOWN.
       *
       * Unlike its neighbours this column IS nullable, deliberately: NULL
       * means the row predates the column, and a replay backfill would be
       * items-only while looking like a real recording.
       */
      'costume_looks_draw_violations_is_array',
      'costume_looks_draw_violations_one_per_draw',
      /*
       * 0032, audited. `..._scene_keys_are_derived` is a regex over the joined
       * array plus an `array_position(..., NULL) IS NULL` guard, and BOTH
       * halves exist because of a NULL hole:
       *
       *   - `array_to_string` SKIPS NULL elements, so `{p:abc, NULL}` joins to
       *     `p:abc` and satisfies the regex. `scene_keys` is NOT NULL, which
       *     says nothing about its elements. The guard is the only refusal.
       *   - The empty array joins to the empty string, where the negative
       *     lookahead matches — so `cardinality = 0` is allowed explicitly
       *     rather than by accident.
       *
       * Neither branch can yield UNKNOWN: `cardinality`, `array_to_string` and
       * `array_position` are all total over a NOT NULL array.
       */
      'costume_looks_scene_keys_are_derived',
      /*
       * 0034, all nine audited.
       *
       * attribute_vocabulary — `kind` and `source` are NOT NULL with a default,
       *   so `IN (...)` is never UNKNOWN. `word` is NOT NULL, so the regex is
       *   never UNKNOWN either.
       * garment_choices — `state` is NOT NULL, so both `IN (...)` and the two
       *   equalities against it are total. `..._source_matches_chosen` and
       *   `..._reason_matches_state` are equalities between two total booleans;
       *   `IS NOT NULL` never yields UNKNOWN. `..._chosen_is_array` and
       *   `..._source_valid` tolerate their NULL explicitly on the left of an
       *   OR rather than relying on short-circuit, because `jsonb_typeof(NULL)`
       *   is NULL and `NULL IN (...)` is UNKNOWN — both of which SATISFY a
       *   CHECK. `..._not_applicable_has_no_chosen` is `state <> ... OR chosen
       *   IS NULL`, and `state` being NOT NULL is what keeps the left side
       *   total.
       *
       * Each has a test above watching it REJECT a row.
       *
       * `attribute_vocabulary_word_shape` was REPLACED by 0045 and re-audited.
       * It now has a second arm admitting a two-to-four word phrase, and that
       * arm reads three columns instead of one. All three are NOT NULL, and the
       * arm still leads with `IS NOT NULL` on each rather than relying on it:
       * `kind = 'condition' AND choosable = false` over a nullable column would
       * be `UNKNOWN AND ...`, and UNKNOWN SATISFIES a CHECK — which would admit
       * exactly the choosable phrase the arm exists to refuse. Five tests above
       * watch it reject: a choosable phrase, a phrase under a token-matched
       * kind, a five-word phrase, punctuation, and the original space case.
       */
      'attribute_vocabulary_kind_valid',
      'attribute_vocabulary_source_valid',
      'attribute_vocabulary_word_shape',
      'garment_choices_state_valid',
      'garment_choices_source_matches_chosen',
      'garment_choices_source_valid',
      'garment_choices_chosen_is_array',
      'garment_choices_reason_matches_state',
      'garment_choices_valueless_states_have_no_value',
      /*
       * 0064, audited. TOTAL BY CONSTRUCTION, and it says which line makes it
       * so: `change_key` is set NOT NULL in the same migration, one statement
       * before the constraint is added, so the regex is never applied to NULL
       * and the expression can never be UNKNOWN. Written this way rather than
       * leading with `change_key IS NOT NULL` because a redundant arm invites
       * the next reader to relax the NOT NULL believing the CHECK still holds
       * — the coupling this block exists to make visible. It is pinned in the
       * NOT NULL section below.
       *
       * It refuses a span-extent hash and a scene row uuid, which are the two
       * shapes that have destroyed records in this schema before: 0021/0032
       * for row uuids, and 0064 for the extent hash — three of a designer's
       * choices lost to a single costume split, silently.
       */
      'garment_choices_change_key_is_anchored',
      /*
       * 0037, all four audited.
       *
       * `..._role_valid` and `..._word_shape` — both columns are NOT NULL, so
       *   `IN (...)` and the regex are never UNKNOWN.
       * `..._reason_not_blank` — `reason` is NOT NULL, so `length(btrim(...))`
       *   is never NULL. This one exists BECAUSE NOT NULL is not enough: it is
       *   satisfied by `''`, which is how a required field silently becomes
       *   optional.
       * `..._hex_shape` — `hex` IS nullable, and a regex against NULL yields
       *   UNKNOWN, which SATISFIES a CHECK. The NULL is tolerated explicitly on
       *   the left of the OR rather than left to short-circuit.
       */
      'palette_colours_role_valid',
      'palette_colours_word_shape',
      'palette_colours_reason_not_blank',
      'palette_colours_hex_shape',
      'garment_choices_repairs_in_range',
      'element_categories_key_shape',
      'element_categories_sort_positive',
      'rate_cards_buffer_range',
      'rate_cards_currency_shape',
      'rate_cards_rates_non_negative',
      'rate_cards_source_valid',
      'rate_cards_principal_count_non_negative',
      'rate_cards_total_budget_non_negative',
      'rate_cards_version_positive',
      'scene_analyses_garments_is_array',
      'breakdown_operations_body_kind_agrees',
      'breakdown_operations_kind_valid',
      'breakdown_operations_seq_positive',
      /*
       * 0056, audited. `..._story_day_is_authored_and_keyed` reads THREE
       * nullable-capable expressions, and the NULL case of each is decided
       * before any comparison:
       *
       *   `kind` is NOT NULL, so the permitted arm — a kind this does not
       *     govern — is TRUE or FALSE and never UNKNOWN. It is written FIRST so
       *     the other arms are never reached for those rows.
       *   `created_by` IS NULLABLE and legitimately so; the arm tests
       *     `IS NOT NULL` rather than comparing it.
       *   `body ->> 'sceneKey'` returns NULL when the key is absent, and
       *     `NULL ~ '...'` is UNKNOWN, which SATISFIES a CHECK. This is the
       *     0039 hole verbatim, so `IS NOT NULL` is tested before the regex.
       *
       * 0057 RECREATED IT to cover a third kind, `story_day_examined`, and the
       * re-audit is the point of saying so here: a CHECK that names its
       * governed kinds by hand does not govern a kind added after it was
       * written, and the failure is silent — the row inserts, unauthored.
       *
       * Nine tests above watch it: three accepts, six refusals — no author (for
       * two of the three kinds), no key, a row uuid twice, and an undecorated
       * key.
       */
      'breakdown_operations_story_day_is_authored_and_keyed',
      'character_aliases_source_valid',
      'memberships_role_valid',
      'orgs_org_id_is_self',
      /*
       * 0077 · orgs.source. ONE, no NULL case by construction.
       * `orgs_source_valid` — `source` is NOT NULL DEFAULT 'user', so
       *   `in ('user','seed','demo')` is a total predicate and can never be
       *   UNKNOWN. Deliberately NO `is null or` arm: that would admit a NULL
       *   the column cannot hold and read as if one were intended. Pinned in
       *   LOAD_BEARING above. Three tests above: one watching 'imported' be
       *   REJECTED by name, one watching the default land as 'user', one
       *   watching 'demo' — the value the seed writes — be ACCEPTED.
       */
      'orgs_source_valid',
      /*
       * 0078 · deletion_audit. FIVE.
       * `deletion_audit_kind_valid`, `_label_usable`, `_rows_removed_is_object`,
       *   `_objects_non_negative` — bare predicates over NOT NULL columns, total
       *   by construction, pinned in LOAD_BEARING above. One refusal test each.
       * `deletion_audit_reason_usable` — `reason` IS nullable; written
       *   `is null or ...` so the NULL case is decided first and admitted on
       *   purpose. Tested: '  ' refused by name, NULL accepted.
       */
      'deletion_audit_kind_valid',
      'deletion_audit_label_usable',
      'deletion_audit_rows_removed_is_object',
      'deletion_audit_objects_non_negative',
      'deletion_audit_reason_usable',
      'rate_cards_buffer_range',
      'rate_cards_currency_shape',
      'rate_cards_rates_non_negative',
      'rate_cards_source_valid',
      'rate_cards_principal_count_non_negative',
      'rate_cards_total_budget_non_negative',
      'rate_cards_version_positive',
      'scene_analyses_confidence_range',
      'scene_analyses_garments_is_array',
      'scene_analyses_mood_applicable',
      'scene_analyses_mood_declined_exclusive',
      'scene_analyses_key_shape',
      'scene_analyses_mood_tag_valid',
      'scene_analyses_status_valid',
      'scene_characters_prominence_valid',
      'scene_characters_source_valid',
      'scenes_eighths_min',
      'scenes_eighths_needs_source',
      'scenes_eighths_source_valid',
      'scenes_int_ext_valid',
      'scenes_kind_valid',
      'scenes_status_valid',
      'scripts_source_format_valid',
      'scripts_status_valid',
      /*
       * 0047-0054, all eleven straightforward: every column any of them reads
       * is NOT NULL (with a default, for the `IN (...)` vocabulary checks), or
       * the constraint is already written NULL-tolerant (`col IS NULL OR ...`)
       * regardless of nullability, same shape as 0028's iff-constraints. No
       * hole in any of these eleven; tests above watch each REJECT a row.
       */
      'character_measurements_unit_valid',
      'character_measurements_nonnegative',
      'costumes_status_valid',
      'measurement_specifications_unit_valid',
      'measurement_specifications_scale_positive',
      'measurement_specifications_section_valid',
      'measurement_specifications_body_kind_valid',
      'measurement_specifications_status_valid',
      'measurement_specifications_garment_type_valid',
      'measurement_specifications_fit_profile_valid',
      /*
       * 0070. `scene_key` IS nullable — a specification need not name a scene
       * at all — and the `is null` arm is evaluated FIRST and is total: for a
       * NULL value it alone makes the whole OR TRUE, so the regex on the
       * right is never what admits a NULL row. For a non-null value the regex
       * is total too (`~` against a non-null text and a valid pattern is
       * always TRUE or FALSE, never UNKNOWN), so a value outside the four
       * forms loses on the regex by itself. Audited by four tests above: NULL
       * and both derived forms this table actually writes are accepted, a raw
       * uuid — what the old `scene_id` column held — is rejected by name, and
       * so is an arbitrary string in none of the four forms.
       */
      'measurement_specifications_scene_key_shape',
      /*
       * 0062, all four audited.
       *
       * `specification_garments_name_present` — `name` is NOT NULL, so
       *   `length(btrim(...))` cannot return NULL and neither comparison can go
       *   UNKNOWN.
       * `specification_garments_type_valid` — `garment_type` IS nullable, and
       *   the `is null` arm is evaluated FIRST and is total. NULL is permitted
       *   deliberately: it is the neutral base layer, the same meaning the
       *   column has on `measurement_specifications`.
       * `specification_garments_fit_profile_valid` — NOT NULL with a default,
       *   so `IN (...)` over non-null literals is TRUE or FALSE.
       * `specification_garments_sort_order_sane` — NOT NULL with a default, so
       *   neither comparison can be UNKNOWN.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'specification_garments_name_present',
      'specification_garments_type_valid',
      'specification_garments_fit_profile_valid',
      'specification_garments_sort_order_sane',
      /*
       * 0063, all six audited — and the first four differ in KIND from the
       * last two, which is the thing worth reading before adding to this list.
       *
       * The first four are vocabulary and range guards on a new table:
       *
       * `garment_identities_name_present` — `name` is NOT NULL, so
       *   `length(btrim(...))` cannot return NULL and neither comparison can go
       *   UNKNOWN.
       * `garment_identities_type_valid` — `garment_type` IS nullable and the
       *   `is null` arm is first and total. NULL is deliberately permitted: it
       *   is the neutral base layer, the same meaning the column carries on
       *   `measurement_specifications` and `specification_garments`.
       * `garment_identities_fit_profile_valid` — NOT NULL with a default, so
       *   `IN (...)` over non-null literals is TRUE or FALSE.
       * `garment_identities_notes_short` — `notes` IS nullable and the `is
       *   null` arm is first and total; absent notes are the ordinary case.
       *
       * The last two exist because 0063 WIDENED two columns. Dropping NOT NULL
       * from `specification_garments.name` and `.fit_profile` is what makes a
       * rename impossible to miss — the fitting keeps no second spelling — but
       * on its own it admits a garment that inherits from nowhere and answers
       * nothing:
       *
       * `specification_garments_named`
       * `specification_garments_fit_resolvable`
       *   Both are written as `IS NULL` / `IS NOT NULL` tests, which are TOTAL
       *   predicates — TRUE or FALSE for every input, NULL included — so
       *   neither can be admitted by UNKNOWN. Written as comparisons against
       *   the columns' values they could have been.
       *
       * Every one has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'garment_identities_name_present',
      'garment_identities_type_valid',
      'garment_identities_fit_profile_valid',
      'garment_identities_notes_short',
      'garment_identity_ease_region_valid',
      'garment_identity_ease_in_range',
      'specification_garments_named',
      'specification_garments_fit_resolvable',
      'specification_ease_overrides_region_valid',
      'specification_ease_overrides_in_range',
      'pom_definitions_body_region_valid',
      'specification_poms_base_nonnegative',
      'specification_poms_tolerance_nonnegative',
      'specification_poms_view_valid',
      'specification_poms_coords_complete',
      'specification_pom_values_source_valid',
      'specification_pom_values_nonnegative',
      /*
       * 0055, both HAD a hole — 0049's originals are the two rows the tests
       * above are named for finding.
       *
       * `measurement_specifications_sizes_nonempty` — `array_length` of an
       *   empty array is NULL, not 0, so `NULL > 0` is UNKNOWN and an empty
       *   chart was admitted. Fixed with `cardinality`, which is a real 0 on
       *   an empty array.
       * `measurement_specifications_base_in_sizes` — `x = ANY(arr)` with a
       *   NULL element present and no real match is UNKNOWN, not FALSE, so a
       *   base absent from the list slipped in behind a stray NULL. Fixed by
       *   refusing any NULL element outright before the membership test,
       *   same `array_position(..., NULL) IS NULL` guard 0032 already used.
       */
      'measurement_specifications_sizes_nonempty',
      'measurement_specifications_base_in_sizes',
      /*
       * 0058, measurement semantics. The pair is deliberately written on
       * opposite sides of the UNKNOWN question, because the columns differ:
       *
       * `specification_poms_measurement_type_valid` — the column is NOT NULL
       *   with a default, so `IN (...)` has no NULL to be evaluated against
       *   and can never be UNKNOWN. Same shape as `..._view_valid` above.
       * `specification_poms_body_region_valid` — the column IS nullable, on
       *   purpose: untagged must stay distinguishable from the nine regions.
       *   So the NULL case is decided FIRST (`is null or ...`), a total
       *   predicate, rather than falling through as UNKNOWN and admitting
       *   every value. Both the refusal AND the accepted NULL are asserted.
       */
      'specification_poms_measurement_type_valid',
      'specification_poms_body_region_valid',
      /*
       * 0059, actor anchors and photo calibration.
       *
       * `specification_poms_anchors_complete` — all four or none, written as
       *   two total arms (`is null and ...` / `is not null and ...`) rather
       *   than a comparison, so neither side can go UNKNOWN. Same shape as
       *   `..._coords_complete` above.
       * `specification_poms_anchors_in_range` — the columns ARE nullable, so
       *   each arm decides NULL explicitly with `IS NULL OR`. Stated
       *   precisely, because it was tested: those arms do NOT do the
       *   refusing. `UNKNOWN AND FALSE` is FALSE, so an out-of-range column
       *   loses the conjunction by itself, and an all-NULL row is accepted
       *   either way — which is correct for an unanchored measurement.
       *   The arms make the predicate total and keep it correct if the
       *   expression is ever restructured; `anchors_complete` is what
       *   actually forbids a half-anchored row.
       * `specification_calibrations_view_valid`
       * `specification_calibrations_known_positive`
       * `specification_calibrations_in_range` — all three read NOT NULL
       *   columns only, so none has a NULL to be evaluated against.
       * `specification_calibrations_points_distinct` — the substantive one:
       *   identical points give zero distance and `known_cm / 0` is Infinity.
       *   Both columns NOT NULL, so `<>` is total.
       */
      /*
       * ── 0065, THE BODY CURVES ──
       *
       * `specification_body_curves_key_valid` — `curve_key` is NOT NULL, so
       *   the `in` list is total. A key outside the catalogue would be a
       *   stored curve nothing draws, and nobody would find out until they
       *   reloaded and their work was missing.
       * `specification_body_curves_bend_in_range` — `bend` is NOT NULL, so
       *   both comparisons are total. Deliberately wider than the product's
       *   own per-curve stops, which are tuning constants and stay in code.
       * `specification_body_curves_bend_not_neutral` — the substantive one.
       *   A curve at rest must have NO ROW rather than a stored zero, so that
       *   "returned to its natural shape" and "nobody ever touched this"
       *   cannot read identically. NOT NULL, so `<>` is total.
       */
      'specification_body_curves_key_valid',
      'specification_body_curves_bend_in_range',
      'specification_body_curves_bend_not_neutral',
      /*
       * ── 0067, THE LANDMARKS ──
       *
       * `specification_landmarks_key_valid` — `landmark_key` is NOT NULL, so
       *   the `in` list is total. A key outside the catalogue is a landmark
       *   nothing draws.
       * `specification_landmarks_position_in_range` — `x` and `y` are both
       *   NOT NULL, so all four comparisons are total. One claim over two
       *   columns: the landmark is inside the frame.
       *
       * THERE IS DELIBERATELY NO "NOT THE DEFAULT" CONSTRAINT, where 0065 has
       * one for a zero bend. The equivalent here is forty-four coordinates
       * frozen into SQL and re-migrated whenever the body model changes —
       * the trade 0065 itself refused for the per-curve stops. The client
       * deletes the row when a landmark returns to standard.
       */
      'specification_landmarks_key_valid',
      'specification_landmarks_position_in_range',
      /*
       * ── 0069, THE REFERENCE PERSON ──
       *
       * `specification_references_view_valid` — `view` is NOT NULL; total.
       * `specification_references_source_valid` — `source` is NOT NULL; total.
       * `specification_references_image_key_shape` — `image_key` is NOT NULL,
       *   so the regex match is total. It pins the API's derivation: an
       *   org-prefixed, content-addressed key and nothing else.
       * `specification_references_face_complete` — the four face columns are
       *   NULLABLE, and that is the point: four NULLs mean "where the marks
       *   put it". The first arm is four IS NULL tests, total; the second
       *   starts with four IS NOT NULL tests, so a face given in part is
       *   FALSE AND UNKNOWN = FALSE — refused, never admitted.
       * `specification_reference_marks_key_valid` — `mark_key` is NOT NULL;
       *   total.
       * `specification_reference_marks_level_has_no_x` — `x` is NULLABLE on
       *   purpose, and the constraint compares two total booleans: `mark_key
       *   in (...)` over a NOT NULL column, and `x IS NULL`. Their equality is
       *   never UNKNOWN.
       * `specification_reference_marks_position_in_range` — `x IS NULL` is
       *   decided first, so a level's absent x is TRUE and a landmark's x is
       *   compared; `y` is NOT NULL, so its comparisons are total.
       */
      'specification_references_view_valid',
      'specification_references_source_valid',
      'specification_references_image_key_shape',
      'specification_references_face_complete',
      'specification_reference_marks_key_valid',
      'specification_reference_marks_level_has_no_x',
      'specification_reference_marks_position_in_range',
      /*
       * ── 0066, THE CUSTOM POINTS ──
       *
       * Five of the attachment columns are NULLABLE, because each attachment
       * shape uses only its own. That is the widest NULL exposure any table
       * here has, and it is why the two CASE constraints test IS NOT NULL
       * before they compare: `attach_from in (...)` over a NULL column is
       * UNKNOWN, UNKNOWN is not FALSE, and the row would be admitted.
       *
       * `specification_custom_points_key_shape` — `point_key` is NOT NULL, so
       *   the regex match is total.
       * `specification_custom_points_label_usable` — `label` is NOT NULL, so
       *   both arms are total.
       * `specification_custom_points_view_valid` — `view` is NOT NULL, so the
       *   `in` list is total.
       * `specification_custom_points_attachment_valid` — the substantive one.
       *   `attach_on` is NOT NULL so the CASE always selects an arm and
       *   `ELSE false` catches a discriminant outside the three; inside each
       *   arm every nullable column is decided by IS NULL / IS NOT NULL
       *   before any comparison, so no arm can evaluate to UNKNOWN.
       * `specification_custom_points_attachment_in_range` — every arm opens
       *   `col IS NULL OR ...`, which is total, so an absent column passes and
       *   a present one is compared.
       * `specification_custom_points_below_hip_is_centre` — `attach_on` is NOT
       *   NULL so the first arm is total; the rest are IS NULL arms.
       * `specification_custom_points_symmetry_agrees` — same CASE shape as
       *   attachment_valid, and the same IS NOT NULL guard on the one nullable
       *   column each arm reads. It carries the symmetry column's DOMAIN as
       *   well, because a separate enumeration would be unreachable: a value
       *   outside the four fails every arm here too, and which of the two
       *   Postgres reported would be an ordering nobody controls.
       * `specification_custom_points_measurement_readable` — all three arms
       *   open on IS NULL. A NULL kind is "no measurement" and a NULL value
       *   beside a kind is "nobody has taken it yet"; both are legitimate and
       *   are permitted as their own arm rather than falling through.
       */
      'specification_custom_points_key_shape',
      'specification_custom_points_label_usable',
      'specification_custom_points_view_valid',
      'specification_custom_points_attachment_valid',
      'specification_custom_points_attachment_in_range',
      'specification_custom_points_below_hip_is_centre',
      'specification_custom_points_symmetry_agrees',
      'specification_custom_points_measurement_readable',
      'specification_poms_anchors_complete',
      'specification_poms_anchors_in_range',
      'specification_calibrations_view_valid',
      'specification_calibrations_known_positive',
      'specification_calibrations_in_range',
      'specification_calibrations_points_distinct',
      /*
       * 0079, both audited.
       *
       * `moodboard_images_category_valid` — `category` is NOT NULL with a
       *   default ('other'), so `in (...)` is never UNKNOWN.
       * `moodboard_images_note_shape` — `note` IS nullable (most images carry
       *   none) and the `is null` arm is first and total, same shape
       *   `moodboards_costume_key_shape` already uses.
       */
      'moodboard_images_category_valid',
      'moodboard_images_note_shape',
      /*
       * 0080, all eight audited.
       *
       * `merchandise_collections_name_present`, `merchandise_products_name_
       *   present`, `merchandise_designs_name_present` — all three `name`
       *   columns are NOT NULL, so `length(btrim(...))` cannot return NULL.
       * `merchandise_collections_description_shape` — `description` IS
       *   nullable (most collections carry none) and the `is null` arm is
       *   first and total.
       * `merchandise_products_type_valid` — `product_type` is NOT NULL, so
       *   `in (...)` is never UNKNOWN.
       * `merchandise_products_pack_size_positive` — `pack_size` is NOT NULL
       *   with a default of 1, so both comparisons are total.
       * `merchandise_designs_color_shape` — `garment_color_hex` is NOT NULL
       *   with a default, so the regex is never applied to NULL.
       * `merchandise_designs_config_is_object` — `config` is NOT NULL with a
       *   default of `'{}'::jsonb`, so `jsonb_typeof` is never applied to SQL
       *   NULL (a JSON null literal stored in the column would still type as
       *   'null' and fail the comparison honestly, which is the refusal this
       *   constraint exists to produce).
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'merchandise_collections_name_present',
      'merchandise_collections_description_shape',
      'merchandise_products_type_valid',
      'merchandise_products_name_present',
      'merchandise_products_pack_size_positive',
      'merchandise_designs_name_present',
      'merchandise_designs_color_shape',
      'merchandise_designs_config_is_object',
      /*
       * 0082, both audited.
       *
       * `merchandise_designs_print_source_kind_valid` — `print_source_kind`
       *   IS nullable (no print chosen is a real state), so the CHECK puts
       *   `is null or ...` first rather than depending on a NOT NULL that
       *   is not there.
       *
       * `merchandise_designs_print_source_matches_kind` — total by
       *   construction, the same shape `design_requests_target_matches_kind`
       *   already is: every leaf is `kind = 'x'` or `is null`, never a bare
       *   comparison against a column that could go UNKNOWN. Tested above
       *   both for rejection (wrong id set for the kind, or a kind-less row
       *   still carrying an id) and for the orphan shape it must still
       *   admit — a kind surviving its own id's `ON DELETE SET NULL`,
       *   exactly the regression 0081 already found on the sibling table.
       */
      'merchandise_designs_print_source_kind_valid',
      'merchandise_designs_print_source_matches_kind',
      /*
       * 0083, both audited — the identical shape as 0082's pair above, for
       * the back view's print source. Independent of the front: tested
       * both for cross-contamination between the two kind/id triples and
       * for the orphan-on-delete shape, with the front untouched by a
       * back-only deletion.
       */
      'merchandise_designs_back_print_source_kind_valid',
      'merchandise_designs_back_print_source_matches_kind',
      /*
       * 0081, all twelve audited.
       *
       * `moodboard_image_annotations_type_valid`, `..._label_present`,
       *   `..._comment_present`, `..._x_in_range`, `..._y_in_range` — `type`,
       *   `label`, `comment`, `x` and `y` are all NOT NULL, so every bare
       *   comparison (the `in (...)`, the `length(btrim(...))` pair, and the
       *   range checks) is total.
       * `design_requests_target_kind_valid` — `target_kind` is NOT NULL with
       *   a default, so `in (...)` is never UNKNOWN.
       * `design_requests_target_matches_kind` — TOTAL BY CONSTRUCTION, the
       *   same shape `moodboards_subject_matches_kind` (0073) already uses:
       *   every leaf is `target_kind = ...` (NOT NULL) or `is null`/
       *   `is not null` (always total regardless of the tested column's
       *   nullability), extended to a third arm rather than reinvented.
       * `design_requests_costume_key_shape` — `target_costume_key` IS
       *   nullable (null on an unset/merchandise request) and the `is null`
       *   arm is first and total.
       * `design_requests_requested_changes_shape` — `requested_changes` is
       *   NOT NULL with a default of `''`, so `length(...)` is never NULL.
       * `design_request_concepts_dimensions_positive`,
       *   `..._prompt_present` — `width`/`height`/`prompt` are all NOT
       *   NULL, so both comparisons are total.
       * `design_request_concepts_cost_non_negative` — `cost_usd` IS
       *   nullable (unknown cost, never assumed zero) and the `is null` arm
       *   is first and total, the same shape `costume_images_cost_non_
       *   negative` already uses one table over.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'moodboard_image_annotations_type_valid',
      'moodboard_image_annotations_label_present',
      'moodboard_image_annotations_comment_present',
      'moodboard_image_annotations_x_in_range',
      'moodboard_image_annotations_y_in_range',
      'design_requests_target_kind_valid',
      'design_requests_target_matches_kind',
      'design_requests_costume_key_shape',
      'design_requests_requested_changes_shape',
      'design_request_concepts_dimensions_positive',
      'design_request_concepts_prompt_present',
      'design_request_concepts_cost_non_negative',

      /*
       * 0084 — merchandise_bundles, merchandise_bundle_items.
       *
       * `merchandise_bundles_name_present` — `name` is NOT NULL, so
       *   `length(btrim(...))` cannot return NULL, same shape every other
       *   `..._name_present` constraint in this file already uses.
       * `merchandise_bundles_description_shape` — `description` IS
       *   nullable (most bundles carry none) and the `is null` arm is
       *   first and total, same shape `merchandise_collections_
       *   description_shape` already uses one table over.
       * `merchandise_bundle_items_position_non_negative` — `position` is
       *   NOT NULL with a default, so the bare `>= 0` comparison is
       *   total.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'merchandise_bundles_name_present',
      'merchandise_bundles_description_shape',
      'merchandise_bundle_items_position_non_negative',

      /*
       * 0085 — moodboard_images source columns.
       *
       * `moodboard_images_source_kind_valid` — `source_kind` is NOT NULL with
       *   a default, so the bare `in (...)` is total.
       * `moodboard_images_pinterest_source_url_canonical` — `source_kind` is
       *   NOT NULL so `<> 'pinterest_link'` is total; the other arm tests
       *   `source_url is not null` BEFORE either regex, so a NULL url gives
       *   FALSE AND UNKNOWN = FALSE and is refused (tested above).
       * `moodboard_images_pinterest_rights_confirmed` — the same shape with
       *   two `is not null` tests, both total.
       * `moodboard_images_rights_pair` — an equality of two `is null` tests,
       *   each TRUE or FALSE, never UNKNOWN.
       * `moodboard_images_source_title_shape`, `..._source_author_shape` —
       *   nullable, `is null` arm first and total.
       */
      'moodboard_images_source_kind_valid',
      'moodboard_images_pinterest_source_url_canonical',
      'moodboard_images_pinterest_rights_confirmed',
      'moodboard_images_rights_pair',
      'moodboard_images_source_title_shape',
      'moodboard_images_source_author_shape',

      /*
       * 0086 — `moodboard_images_back_not_self`: `back_of_image_id` is
       *   nullable and the `is null` arm is first and total; `id` is NOT
       *   NULL, so `<>` is TRUE or FALSE once the first arm is false.
       */
      'moodboard_images_back_not_self',

      /*
       * 0087 — moodboard_image_edits. Every column these read is NOT NULL
       * except `cost_usd`, whose constraint puts `is null` first; so each
       * expression is TRUE or FALSE, never UNKNOWN. `pins_snapshot_shape`
       * is a CASE on `jsonb_typeof(...) = 'array'` (AND has no evaluation order), so a
       * non-array is FALSE rather than an error.
       */
      'moodboard_image_edits_seq_positive',
      'moodboard_image_edits_request_key_present',
      'moodboard_image_edits_prompt_present',
      'moodboard_image_edits_pins_snapshot_shape',
      'moodboard_image_edits_content_hash_shape',
      'moodboard_image_edits_storage_key_shape',
      'moodboard_image_edits_key_ends_with_hash',
      'moodboard_image_edits_byte_size_sane',
      'moodboard_image_edits_media_type_png',
      'moodboard_image_edits_dimensions_positive',
      'moodboard_image_edits_provider_valid',
      'moodboard_image_edits_model_present',
      'moodboard_image_edits_tokens_non_negative',
      'moodboard_image_edits_cost_non_negative',

      /*
       * 0088 — comments. `anchor_matches_kind` is total by construction
       * (anchor_kind NOT NULL, every other leaf an `is [not] null` test).
       * `point_pair` compares two `is null` tests. The range and snapshot
       * checks put `is null` first. `resolution_matches_status` compares
       * `status = 'resolved'` (status NOT NULL) with an `is not null` test;
       * `resolved_pair` compares two `is null` tests; `body_matches_deleted`
       * splits on `deleted_at is [not] null` with total tests on both arms.
       */
      'moodboard_comment_threads_anchor_kind_valid',
      'moodboard_comment_threads_anchor_matches_kind',
      'moodboard_comment_threads_point_pair',
      'moodboard_comment_threads_point_x_range',
      'moodboard_comment_threads_point_y_range',
      'moodboard_comment_threads_snapshot_shape',
      'moodboard_comment_threads_status_valid',
      'moodboard_comment_threads_resolution_matches_status',
      'moodboard_comment_threads_resolved_pair',
      'moodboard_comments_body_matches_deleted',

      /*
       * 0089 — Pinterest. The two `_encrypted` checks and `state_shape` read
       * NOT NULL columns, so each regex is TRUE or FALSE. `status_valid` is
       * NOT NULL with a default. `username_shape` puts `is null` first.
       */
      'pinterest_connections_access_encrypted',
      'pinterest_connections_refresh_encrypted',
      'pinterest_connections_status_valid',
      'pinterest_connections_username_shape',
      'pinterest_oauth_states_state_shape',

      /*
       * 0090 — stock. `stock_credited`: `source_kind` NOT NULL, and every
       * nullable column is tested `is not null` before its regex.
       * `source_author_url_shape` puts `is null` first.
       */
      'moodboard_images_stock_credited',
      'moodboard_images_source_author_url_shape',

      /*
       * 0085 — study boards. Two re-audited, four new.
       *
       * `moodboards_subject_kind_valid` and `moodboards_subject_matches_kind`
       *   were REPLACED to admit 'study' and re-audited: the shape is
       *   unchanged — a bare `in (...)` over a NOT NULL column, and a third
       *   arm whose every leaf is `subject_kind = ...` or `is null`.
       * `moodboards_brief_shape`, `moodboards_sources_shape` — both columns
       *   ARE nullable and the `is null` arm is first and total; the other
       *   arm reads only NOT NULL columns once the value is known present.
       * `moodboards_keywords_shape`, `moodboards_palette_shape` — both
       *   arrays are NOT NULL (pinned in LOAD_BEARING above), so
       *   `cardinality` is never NULL; a NULL ELEMENT, which
       *   `array_to_string` would silently skip, is refused by
       *   `array_position(..., NULL) is null` before any regex reads the
       *   joined string.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'moodboards_brief_shape',
      'moodboards_sources_shape',
      'moodboards_keywords_shape',
      'moodboards_palette_shape',

      /*
       * 0091 — performers and families. Eight.
       *
       * `performers_name_usable`, `performer_groups_name_usable` — `name` is
       *   NOT NULL (pinned in LOAD_BEARING above), so `btrim(name)` is never
       *   NULL and both comparisons are total.
       * `performers_notes_usable`, `performer_groups_description_usable`,
       *   `performer_measurements_notes_short` — the column IS nullable and the
       *   `is null` arm is first and total; the other arm reads the value only
       *   once it is known present.
       * `performer_measurements_unit_valid` — a bare `in (...)` over NOT NULL
       *   `preferred_unit`, pinned above.
       * `performer_measurements_nonnegative` — every leaf is
       *   `col is null or col >= 0`, the shape character_measurements has used
       *   since 0047; each leaf decides NULL first.
       * `character_measurements_copy_is_dated` — `copied_from_performer_id is
       *   null` is total, and the other arm is `copied_at is not null`, also
       *   total. A date with no source is admitted ON PURPOSE: the FK empties
       *   the source when a performer is deleted and the sizes stay.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'performers_name_usable',
      'performers_notes_usable',
      'performer_measurements_unit_valid',
      'performer_measurements_nonnegative',
      'performer_measurements_notes_short',
      'performer_groups_name_usable',
      'performer_groups_description_usable',
      'character_measurements_copy_is_dated',

      /*
       * 0092 — the budget plan. Twelve.
       *
       * `budget_plans_currency_shape`, `budget_lines_currency_shape`,
       *   `budget_lines_change_key_is_anchored` — bare regexes over NOT NULL
       *   columns (pinned in LOAD_BEARING above).
       * `budget_plans_buffers_in_range` — three `between`s over NOT NULL
       *   columns, each pinned.
       * `budget_plans_lock_is_attributed` — an iff written as two arms of
       *   `is null` / `is not null` leaves, every one of them total.
       * `budget_lines_category_valid`, `budget_lines_unit_valid`,
       *   `budget_lines_description_usable`, `budget_lines_quantity_positive`,
       *   `budget_lines_rate_non_negative` — bare predicates over NOT NULL
       *   columns, pinned.
       * `budget_lines_supplier_usable`, `budget_lines_note_usable` — nullable
       *   on purpose; the `is null` arm is first and total.
       *
       * Each has a test above that watches it REJECT a row and names the
       * constraint that did the rejecting.
       */
      'budget_plans_currency_shape',
      'budget_plans_buffers_in_range',
      'budget_plans_lock_is_attributed',
      'budget_lines_change_key_is_anchored',
      'budget_lines_category_valid',
      'budget_lines_description_usable',
      'budget_lines_supplier_usable',
      'budget_lines_quantity_positive',
      'budget_lines_unit_valid',
      'budget_lines_rate_non_negative',
      'budget_lines_currency_shape',
      'budget_lines_note_usable',

      /*
       * 0093 — `projects_director_usable`. Nullable on purpose; the `is null`
       *   arm is first and total, and the `and` arm only runs on a non-null.
       */
      'projects_director_usable',

      /*
       * 0094–0098 — the Tailor Network, part 1. Each has a refusal test above,
       * named. Bare predicates over NOT NULL columns are pinned in LOAD_BEARING.
       * Every nullable column opens on `is null` (total), and each "all or
       * none" group (cover, video, image, document source) is written as two
       * arms of total `is null` / `is not null` leaves.
       * `purchase_orders_due_after_order` / `_delivered_after_order` open on
       * `is null` and compare against `ordered_on`, which is pinned NOT NULL.
       * `purchase_orders_delivery_is_dated` reads `status`, pinned NOT NULL.
       */
      'vendors_tagline_usable',
      'vendors_speciality_usable',
      'vendors_master_tailor_usable',
      'vendors_team_size_in_range',
      'vendors_founded_year_in_range',
      'vendors_address_usable',
      'vendors_website_is_https',
      'vendors_video_is_https_and_attributed',
      'vendors_cover_is_whole',
      'vendor_branches_label_usable',
      'vendor_branches_address_usable',
      'vendor_tags_tag_usable',
      'reviews_subject_is_one',
      'reviews_rating_in_range',
      'reviews_comment_usable',
      'purchase_orders_title_usable',
      'purchase_orders_change_key_is_anchored',
      'purchase_orders_status_valid',
      'purchase_orders_delivery_is_dated',
      'purchase_orders_due_after_order',
      'purchase_orders_delivered_after_order',
      'purchase_orders_currency_shape',
      'purchase_orders_note_usable',
      'purchase_order_lines_description_usable',
      'purchase_order_lines_quantity_positive',
      'purchase_order_lines_unit_valid',
      'purchase_order_lines_rate_non_negative',
      'vendor_clients_name_usable',
      'vendor_clients_kind_valid',
      'vendor_clients_note_usable',
      'vendor_documents_title_usable',
      'vendor_documents_url_is_https',
      'vendor_documents_has_one_source',
      'vendor_documents_filename_usable',
      'vendor_documents_note_usable',
      'library_items_library_valid',
      'library_items_owner_matches_library',
      'library_items_title_usable',
      'library_items_category_usable',
      'library_items_year_in_range',
      'library_items_note_usable',
      'library_items_image_is_whole',

      /*
       * 0099–0103 — the Tailor Network, part 2. Same audit as 0094–0098: each
       * has a refusal test above, named; bare predicates over NOT NULL columns
       * are pinned in LOAD_BEARING; nullable columns open on `is null`; every
       * all-or-none group (images, money pairs) is two arms of total leaves.
       * `shipments_due_after_shipped` opens on two `is null` arms before it
       * compares. 0100 recreated `library_items_library_valid` and
       * `library_items_owner_matches_library` with `request_ref`; both were
       * already audited above and keep their names.
       */
      'patterns_name_usable',
      'patterns_garment_valid',
      'patterns_version_usable',
      'patterns_file_is_allowed',
      'patterns_file_name_usable',
      'patterns_preview_image_is_whole',
      'patterns_note_usable',
      'material_requests_title_usable',
      'material_requests_scene_key_is_derived',
      'material_requests_quantity_usable',
      'material_requests_urgency_valid',
      'material_requests_spec_usable',
      'material_requests_status_valid',
      'message_threads_kind_valid',
      'message_threads_subject_matches_kind',
      'message_threads_group_is_titled',
      'message_threads_title_usable',
      'messages_body_usable',
      'messages_image_is_whole',
      'inventory_items_name_usable',
      'inventory_items_category_valid',
      'inventory_items_unit_valid',
      'inventory_items_on_hand_non_negative',
      'inventory_items_received_non_negative',
      'inventory_items_reorder_non_negative',
      'inventory_items_location_usable',
      'inventory_items_image_is_whole',
      'inventory_items_note_usable',
      'style_quotes_title_usable',
      'style_quotes_change_key_is_anchored',
      'style_quotes_status_valid',
      'style_quotes_currency_shape',
      'style_quotes_budget_non_negative',
      'style_quote_lines_section_valid',
      'style_quote_lines_label_usable',
      'style_quote_lines_hours_positive',
      'style_quote_lines_quantity_usable',
      'style_quote_lines_rate_non_negative',
      'style_quote_lines_amount_non_negative',
      'couriers_name_usable',
      'couriers_service_usable',
      'couriers_usual_days_usable',
      'couriers_cost_is_money',
      'couriers_tracking_pattern_shape',
      'couriers_note_usable',
      'shipments_title_usable',
      'shipments_from_usable',
      'shipments_to_usable',
      'shipments_tracking_ref_usable',
      'shipments_cost_is_money',
      'shipments_status_valid',
      'shipments_delivery_is_dated',
      'shipments_due_after_shipped',

      /*
       * 0104 — Designer Home, part 1. Refusal tests above, named. The `_bounded`
       * list checks read NOT NULL text[] columns (pinned), so `cardinality` and
       * `array_position` are never handed a NULL array. Nullable text opens on
       * `is null`. `library_items_closet_category_valid` opens on the NOT NULL
       * `library` and then `category IS NULL` before comparing.
       */
      'research_notes_title_usable',
      'research_notes_body_usable',
      'research_notes_sources_bounded',
      'research_notes_tags_bounded',
      'personal_clients_name_usable',
      'personal_clients_focus_usable',
      'personal_clients_city_usable',
      'personal_clients_email_shape',
      'personal_clients_phone_usable',
      'personal_clients_note_usable',
      'brands_name_usable',
      'brands_city_usable',
      'brands_since_in_range',
      'brands_description_usable',
      'brands_categories_bounded',
      'brands_logo_is_whole',
      'shop_bookmarks_name_usable',
      'shop_bookmarks_url_is_https',
      'shop_bookmarks_description_usable',
      'shop_bookmarks_tags_bounded',
      'saved_articles_title_usable',
      'saved_articles_url_is_https',
      'saved_articles_publisher_usable',
      'saved_articles_read_minutes_in_range',
      'saved_articles_note_usable',
      'saved_articles_tags_bounded',
      'library_items_brand_usable',
      'library_items_closet_category_valid',

      /*
       * 0105 — sales bills. Refusal tests above, named. `sales_bills_client_is_one`
       * is two arms of total `is null` / `is not null` leaves. `_paid_is_dated`
       * reads the NOT NULL status; `_due_after_issue` opens on `due_on IS NULL`
       * and compares against the NOT NULL issued_on. wardrobe_spend's new
       * columns carry no CHECK.
       */
      'sales_bills_client_is_one',
      'sales_bills_status_valid',
      'sales_bills_paid_is_dated',
      'sales_bills_due_after_issue',
      'sales_bills_currency_shape',
      'sales_bills_note_usable',
      'sales_bill_lines_description_usable',
      'sales_bill_lines_quantity_positive',
      'sales_bill_lines_rate_non_negative',

      /*
       * 0106 — Designer Home's Create section. Refusal tests above, named.
       * `library_items_styling_is_whole` opens each arm on the NOT NULL
       * `library` and tests every nullable column with IS [NOT] NULL before
       * comparing it. `library_items_owner_matches_library` and
       * `vendor_documents_has_one_source` were redefined under their audited
       * names; their new arms are total leaves and have refusal tests above.
       * The tech_packs CHECKs open on IS NULL or read NOT NULL columns.
       */
      'library_items_styling_is_whole',
      'tech_packs_title_usable',
      'tech_packs_category_usable',
      'tech_packs_quantity_positive',
      'tech_packs_fabric_usable',
      'tech_packs_notes_usable',
      'tech_packs_priority_valid',
      'tech_packs_status_valid',
      'tech_packs_sent_is_dated',
      'tech_pack_items_source_is_one',

      /*
       * 0107 — characters. Refusal tests above, named. Each nullable column
       * opens on IS NULL; `_scene_key_derived` opens on scene_key IS NULL and
       * reads the NOT NULL kind; `_hair_makeup_is_whole` reads the NOT NULL
       * library and chosen and tests the rest with IS [NOT] NULL first.
       */
      'character_profiles_age_usable',
      'character_profiles_gender_valid',
      'character_profiles_role_usable',
      'character_profiles_bio_usable',
      'character_profiles_tags_bounded',
      'character_profiles_photo_is_whole',
      'character_palettes_name_usable',
      'character_palettes_kind_valid',
      'character_palettes_scene_key_derived',
      'palette_swatches_hex_shape',
      'library_items_hair_makeup_is_whole',
      'performers_phone_usable',
      'performers_email_shape',
      'performers_agent_usable',

      /*
       * 0108 — Students. Refusal tests above, named. Every nullable column
       * opens on IS NULL or is tested IS NOT NULL before it is compared;
       * `message_threads_subject_matches_kind` (redefined under its audited
       * name) compares direct_a < direct_b only after both are IS NOT NULL.
       */
      'member_profiles_school_usable',
      'member_profiles_programme_usable',
      'assignments_title_usable',
      'assignments_instructions_usable',
      'assignments_subject_usable',
      'assignments_marks_positive',
      'assignment_submissions_status_valid',
      'assignment_submissions_submitted_is_dated',
      'assignment_submissions_graded_is_whole',
      'assignment_submissions_grade_usable',
      'assignment_submissions_feedback_usable',
      'assignment_submissions_file_is_whole',
      'community_groups_name_usable',
      'community_groups_description_usable',
      'community_posts_kind_valid',
      'community_posts_body_usable',
      'community_posts_image_is_whole',
      'post_comments_body_usable',
      'law_articles_title_usable',
      'law_articles_jurisdiction_valid',
      'law_articles_topics_valid',
      'law_articles_year_in_range',
      'law_articles_summary_usable',
      'law_articles_source_is_https',
      'library_items_study_fields_usable',

      /*
       * 0109 — talent and the Marketplace. Refusal tests above, named. Every
       * nullable column opens on IS NULL; `reviews_subject_is_one` (replacing
       * `_subject_is_set`) is two arms of total IS [NOT] NULL leaves; the
       * owner CHECK reads the NOT NULL library and IS [NOT] NULL leaves.
       */
      'talent_profiles_name_usable',
      'talent_profiles_role_valid',
      'talent_profiles_headline_usable',
      'talent_profiles_skills_bounded',
      'talent_profiles_rate_usable',
      'talent_profiles_city_usable',
      'talent_profiles_email_shape',
      'talent_profiles_phone_usable',
      'talent_jobs_title_usable',
      'talent_jobs_brief_usable',
      'talent_jobs_role_valid',
      'talent_jobs_budget_usable',
      'talent_jobs_status_valid',
      'talent_jobs_in_progress_has_talent',
      'market_listings_title_usable',
      'market_listings_description_usable',
      'market_listings_maker_usable',
      'market_listings_material_usable',
      'market_listings_price_non_negative',
      'market_listings_currency_shape',
      'market_listings_sizes_bounded',
      'market_listings_category_valid',
      'market_listings_badge_valid',
      'market_listings_status_valid',
      'market_enquiries_kind_valid',
      'market_enquiries_message_usable',
      'market_enquiries_contact_usable',
      'market_enquiries_email_shape',
      'market_enquiries_status_valid',
      'library_items_talent_listing_owner',

      /*
       * 0110 — sections. Refusal tests above, named. Nullable columns open on
       * IS NULL; status and logline are NOT NULL.
       */
      'projects_status_valid',
      'projects_cover_is_whole',
      'production_houses_city_usable',
      'production_houses_founded_in_range',
      'script_loglines_logline_usable',

      /*
       * 0111–0113 — the Tailor Network as preview25 draws it. Each has a
       * refusal test above, named. Every nullable column opens on IS NULL
       * (note, quantity, budget, change_key, scene_key, caption, shot, the
       * catalogue's five facts, sizes, unit, supplier, the box and pickup);
       * the either-or CHECKs (_budget_is_money, _one_author, the catalogue's
       * money, a dispatch's workshop) are built only from IS [NOT] NULL leaves
       * and comparisons over NOT NULL columns, so they are TRUE or FALSE.
       * The bare predicates' columns are pinned in LOAD_BEARING above.
       */
      'tailor_requests_kind_valid',
      'tailor_requests_subject_usable',
      'tailor_requests_note_usable',
      'tailor_requests_status_valid',
      'tailor_requests_quantity_positive',
      'tailor_requests_budget_is_money',
      'tailor_requests_one_author',
      'tailor_request_items_kind_valid',
      'tailor_request_items_kind_has_its_reference',
      'tailor_request_items_change_key_is_derived',
      'tailor_request_items_scene_key_is_derived',
      'tailor_request_items_caption_usable',
      'tailor_request_items_sort_non_negative',
      'tailor_request_messages_body_usable',
      'tailor_request_messages_one_author',
      'tailor_request_files_is_whole',
      'tailor_request_files_name_usable',
      'library_items_catalogue_only_on_work',
      'library_items_made_for_usable',
      'library_items_made_for_name_usable',
      'library_items_consumption_usable',
      'library_items_catalogue_money',
      'vendor_tags_kind_valid',
      'garment_measure_types_name_usable',
      'garment_measure_types_points_counted',
      'garment_measure_types_points_usable',
      'measurement_guides_scene_key_is_derived',
      'measurement_guides_shot_usable',
      'measurement_guide_values_garment_usable',
      'measurement_guide_values_point_usable',
      'measurement_guide_values_value_usable',
      'measurement_guide_values_source_valid',
      'measurement_guide_images_is_whole',
      'measurement_charts_is_whole',
      'patterns_sizes_usable',
      'material_requests_direction_valid',
      'material_requests_unit_usable',
      'material_requests_supplier_usable',
      'inventory_items_dispatch_has_a_workshop',
      'tailor_budget_lines_scene_key_is_derived',
      'tailor_budget_lines_change_key_is_derived',
      'tailor_budget_lines_garments_positive',
      'tailor_budget_lines_budget_non_negative',
      'tailor_budget_lines_currency_shape',
      'shipments_box_non_negative',
      'shipments_pickup_slot_usable',
      'shipments_pickup_address_usable',
      'shipments_deliver_address_usable',

      /*
       * 0114. `tailor_request_items_kind_valid` was re-created with one more
       * kind and keeps its name and its test. The share log's three CHECKs
       * read NOT NULL columns and IS [NOT] NULL leaves only; each has a
       * refusal test above.
       */
      'raw_material_shares_audience_valid',
      'raw_material_shares_members_match',
      'raw_material_shares_lands_somewhere',

      /*
       * 0115–0117 — the workshop's own desk (Prompt 4b). Every nullable column
       * is tested `IS NULL OR …` first; every bare predicate reads a NOT NULL
       * column pinned in LOAD_BEARING above; the both-or-neither and
       * exactly-one CHECKs use IS [NOT] NULL leaves only. Each has a refusal
       * test above.
       */
      'vendor_access_links_sha256_shape',
      'vendor_access_links_label_usable',
      'vendor_access_links_revoked_whole',
      'vendors_about_usable',
      'vendor_team_members_name_usable',
      'vendor_team_members_skill_usable',
      'vendor_team_members_phone_usable',
      'vendor_contacts_name_usable',
      'vendor_contacts_relation_valid',
      'vendor_contacts_items_usable',
      'vendor_contacts_phone_usable',
      'vendor_contacts_city_usable',
      'vendor_private_clients_name_usable',
      'vendor_private_clients_kind_usable',
      'vendor_private_clients_phone_usable',
      'vendor_private_clients_city_usable',
      'vendor_private_clients_orders_non_negative',
      'vendor_private_clients_value_is_money',
      'vendor_notes_title_usable',
      'vendor_notes_body_usable',
      'vendor_notes_scene_key_is_derived',
      'vendor_notes_locked_has_content',
      'vendor_proposals_title_usable',
      'vendor_proposals_client_usable',
      'vendor_proposals_days_positive',
      'vendor_proposals_terms_usable',
      'vendor_proposals_status_valid',
      'vendor_proposals_sent_whole',
      'vendor_proposal_lines_style_usable',
      'vendor_proposal_lines_quantity_positive',
      'vendor_proposal_lines_rate_non_negative',
      'vendor_proposal_lines_currency_valid',
      'vendor_proposal_lines_sort_non_negative',
      'vendor_cost_lines_label_usable',
      'vendor_cost_lines_sub_usable',
      'vendor_cost_lines_change_key_is_derived',
      'vendor_cost_lines_figures_non_negative',
      'vendor_cost_lines_days_non_negative',
      'vendor_cost_lines_currency_valid',
      'vendor_cost_lines_sort_non_negative',
      'library_items_one_author',
      'vendor_tags_one_author',

      /*
       * 0118–0119 (Update 5, Prompt 2). The three `org_files` CHECKs that
       * start `col IS NOT NULL AND` are total by construction; the rest read
       * NOT NULL columns pinned in LOAD_BEARING, or open on `IS NULL OR`.
       * `mail_outbox_sent_iff` compares two booleans built from IS NOT NULL
       * and a NOT NULL status, so it is never UNKNOWN. Each has a refusal test.
       */
      'org_files_kind_valid',
      'org_files_sha_shape',
      'org_files_size_positive',
      'org_files_name_usable',
      'org_files_type_usable',
      'org_files_key_usable',
      'audit_events_action_usable',
      'audit_events_target_kind_usable',
      'audit_events_target_id_usable',
      'mail_outbox_to_shape',
      'mail_outbox_reply_to_shape',
      'mail_outbox_subject_usable',
      'mail_outbox_text_usable',
      'mail_outbox_html_usable',
      'mail_outbox_attachments_array',
      'mail_outbox_kind_valid',
      'mail_outbox_status_valid',
      'mail_outbox_attempts_bounded',
      'mail_outbox_error_usable',
      'mail_outbox_sent_iff',

      /*
       * 0120 (Update 5, Prompt 3). Every optional column opens on `IS NULL OR`;
       * the bare predicates read NOT NULL columns pinned in LOAD_BEARING; the
       * two orderings (`shoot_ordered`, `dates_ordered`) and `not_own_manager`
       * open on IS NULL arms; `proposals_sent_iff` and `proposals_decided_whole`
       * compare booleans built from IS [NOT] NULL and a NOT NULL status. Each
       * has a refusal test above.
       */
      'project_details_season_usable',
      'project_details_episodes_range',
      'project_details_runtime_range',
      'project_details_language_usable',
      'project_details_setting_usable',
      'project_details_shoot_ordered',
      'project_details_logline_usable',
      'project_details_producer_usable',
      'project_details_currency_shape',
      'project_details_movie_budget_minor_non_negative',
      'project_details_designer_fee_minor_non_negative',
      'project_details_team_fee_minor_non_negative',
      'project_details_gst_range',
      'project_details_draft_usable',
      'project_team_members_client_id_usable',
      'project_team_members_position_non_negative',
      'project_team_members_name_usable',
      'project_team_members_role_usable',
      'project_team_members_department_valid',
      'project_team_members_mobile_usable',
      'project_team_members_email_shape',
      'project_team_members_city_usable',
      'project_team_members_dates_ordered',
      'project_team_members_not_own_manager',
      'team_member_documents_kind_valid',
      'project_locations_client_id_usable',
      'project_locations_position_non_negative',
      'project_locations_name_usable',
      'project_locations_address_usable',
      'project_locations_int_ext_valid',
      'project_locations_scenes_note_usable',
      'project_songs_client_id_usable',
      'project_songs_position_non_negative',
      'project_songs_title_usable',
      'project_songs_scene_key_is_derived',
      'project_songs_singer_usable',
      'project_songs_choreographer_usable',
      'project_songs_looks_note_usable',
      'project_songs_youtube_https',
      'project_songs_audio_name_usable',
      'merch_plan_items_client_id_usable',
      'merch_plan_items_position_non_negative',
      'merch_plan_items_category_valid',
      'merch_plan_items_for_whom_usable',
      'merch_plan_items_name_usable',
      'merch_plan_items_colour_usable',
      'merch_plan_items_graphics_usable',
      'merch_plan_items_embroidery_usable',
      'merch_plan_items_sizes_object',
      'merch_plan_items_unit_budget_minor_non_negative',
      'merch_plan_items_currency_shape',
      'merch_plan_items_review_valid',
      'brand_deals_client_id_usable',
      'brand_deals_position_non_negative',
      'brand_deals_brand_usable',
      'brand_deals_product_usable',
      'brand_deals_scene_key_is_derived',
      'brand_deals_dialogue_usable',
      'brand_deals_deal_type_usable',
      'brand_deals_value_minor_non_negative',
      'brand_deals_currency_shape',
      'brand_deals_contact_name_usable',
      'brand_deals_phone_usable',
      'brand_deals_email_shape',
      'brand_deals_status_valid',
      'project_terms_client_id_usable',
      'project_terms_position_non_negative',
      'project_terms_word_usable',
      'project_terms_meaning_usable',
      'proposals_intro_usable',
      'proposals_sections_known',
      'proposals_status_valid',
      'proposals_sent_iff',
      'proposals_decided_whole',
      'proposal_timeline_steps_client_id_usable',
      'proposal_timeline_steps_position_non_negative',
      'proposal_timeline_steps_when_text_usable',
      'proposal_timeline_steps_what_usable',
      'proposal_timeline_steps_detail_usable',
      'proposal_refs_position_non_negative',
      'proposal_versions_snapshot_object',
      'planned_scenes_client_id_usable',
      'planned_scenes_position_non_negative',
      'planned_scenes_number_label_usable',
      'planned_scenes_title_usable',
      'planned_scenes_characters_bounded',
      /*
       * 0121 · knowledge, library and inspiration. Optional text and the
       * category of an own term say `IS NULL OR` first; one_source and
       * has_source are built from IS NULL, which is total; every other one is
       * over a NOT NULL column, pinned in LOAD_BEARING. One refusal test each.
       */
      'glossary_notes_client_id_usable',
      'glossary_notes_note_usable',
      'glossary_notes_position_non_negative',
      'glossary_notes_term_key_shape',
      'glossary_pictures_client_id_usable',
      'glossary_pictures_position_non_negative',
      'glossary_pictures_term_key_shape',
      'glossary_terms_category_valid',
      'glossary_terms_client_id_usable',
      'glossary_terms_definition_usable',
      'glossary_terms_on_set_usable',
      'glossary_terms_position_non_negative',
      'glossary_terms_term_usable',
      'inspiration_items_caption_usable',
      'inspiration_items_category_usable',
      'inspiration_items_client_id_usable',
      'inspiration_items_has_source',
      'inspiration_items_platform_valid',
      'inspiration_items_position_non_negative',
      'inspiration_items_url_shape',
      'kb_articles_body_usable',
      'kb_articles_client_id_usable',
      'kb_articles_position_non_negative',
      'kb_articles_tags_bounded',
      'kb_articles_title_usable',
      'kb_folders_category_usable',
      'kb_folders_client_id_usable',
      'kb_folders_name_usable',
      'kb_folders_position_non_negative',
      'reference_pictures_client_id_usable',
      'reference_pictures_note_usable',
      'reference_pictures_position_non_negative',
      'reference_pictures_title_usable',
      'saved_videos_client_id_usable',
      'saved_videos_file_name_usable',
      'saved_videos_note_usable',
      'saved_videos_one_source',
      'saved_videos_position_non_negative',
      'saved_videos_title_usable',
      'saved_videos_video_url_shape',
      'user_preferences_key_shape',
      'user_preferences_value_bounded',
      /*
       * 0126 · shared across studios. Optional text says `IS NULL OR` first;
       * resolved_iff is equalities of IS NULL (total); the rest are over NOT
       * NULL columns, pinned in LOAD_BEARING. One refusal test each.
       */
      'leads_title_usable',
      'leads_category_valid',
      'leads_budget_usable',
      'leads_place_usable',
      'leads_brief_usable',
      'leads_lists_bounded',
      'leads_contact_name_usable',
      'leads_contact_role_usable',
      'leads_contact_email_shape',
      'leads_contact_phone_usable',
      'leads_status_valid',
      'lead_pictures_position_non_negative',
      'public_leads_status_valid',
      'lead_applications_message_usable',
      'lead_applications_portfolio_https',
      'lead_applications_status_valid',
      'lead_applications_not_own',
      'hire_requests_message_usable',
      'hire_requests_status_valid',
      'hire_requests_not_own',
      'listing_enquiries_kind_valid',
      'listing_enquiries_message_usable',
      'listing_enquiries_contact_usable',
      'listing_enquiries_email_shape',
      'listing_enquiries_status_valid',
      'listing_enquiries_not_own',
      'moderation_reports_kind_valid',
      'moderation_reports_reason_valid',
      'moderation_reports_note_usable',
      'moderation_reports_status_valid',
      'moderation_reports_resolved_iff',
      /*
       * 0127 · the AI features. Optional columns say `IS NULL OR` first
       * (tokens, cost, licence and author links, counts, error); chunks_valid
       * is `chunks_done` (NOT NULL) AND an `IS NULL OR` arm; finished_iff is an
       * equality of IN over a NOT NULL status and IS NOT NULL (total);
       * failure_says_why is `<>` over the NOT NULL status OR IS NOT NULL;
       * done_is_whole opens with IS NOT NULL, so a missing count makes the arm
       * FALSE rather than UNKNOWN (its own test). The rest are over NOT NULL
       * columns, pinned in LOAD_BEARING. One refusal test each.
       */
      'image_generations_model_usable',
      'image_generations_size_valid',
      'image_generations_prompt_usable',
      'image_generations_tokens_non_negative',
      'image_generations_cost_non_negative',
      'org_ai_budgets_month_first_day',
      'org_ai_budgets_cap_range',
      'stock_licences_source_valid',
      'stock_licences_source_id_usable',
      'stock_licences_page_url_https',
      'stock_licences_licence_name_usable',
      'stock_licences_licence_url_https',
      'stock_licences_author_usable',
      'stock_licences_author_url_https',
      'transcription_jobs_provider_valid',
      'transcription_jobs_model_usable',
      'transcription_jobs_status_valid',
      'transcription_jobs_chunks_valid',
      'transcription_jobs_counts_non_negative',
      'transcription_jobs_cost_non_negative',
      'transcription_jobs_error_usable',
      'transcription_jobs_finished_iff',
      'transcription_jobs_failure_says_why',
      'transcription_jobs_done_is_whole',
      /*
       * 0128 · plans, payments and limits. Settings checks open with `key <>`
       * (key is the primary key) and an explicit `value IS NULL OR` arm;
       * inside it the value is not NULL, so jsonb_typeof and #>> are total.
       * subscriptions: trial_has_end and student_free are `<>` over NOT NULL
       * columns OR IS NOT NULL / IS NULL; period_whole is an equality of two
       * IS NULLs (total) AND an `IS NULL OR` arm whose comparison only runs
       * when both ends exist; enterprise_iff_limits is an equality of a NOT
       * NULL comparison and IS NOT NULL; custom_limits_valid is `IS NULL OR`
       * a function that returns TRUE or FALSE and never NULL (its own test);
       * the optional columns (gstin, address_line2, bill_to_gstin, payment
       * and Razorpay ids, scheduled_plan) say `IS NULL OR` first;
       * unmatched_iff_no_org is an equality of a NOT NULL comparison and IS
       * NULL; gst_follows_place begins where one_kind_of_gst stops (both kinds
       * at once is that one's), so each has a row only it refuses. The rest
       * are over NOT NULL columns, pinned in LOAD_BEARING.
       * One refusal test each.
       */
      'platform_settings_key_shape',
      'platform_settings_company_name',
      'platform_settings_company_gstin',
      'platform_settings_company_state',
      'platform_settings_company_address',
      'platform_settings_legal_text',
      'subscriptions_plan_valid',
      'subscriptions_status_valid',
      'subscriptions_trial_has_end',
      'subscriptions_period_whole',
      'subscriptions_enterprise_iff_limits',
      'subscriptions_custom_limits_valid',
      'subscriptions_scheduled_plan_valid',
      'subscriptions_razorpay_ids_shape',
      'subscriptions_student_free',
      'billing_profiles_legal_name_usable',
      'billing_profiles_gstin_shape',
      'billing_profiles_gstin_in_state',
      'billing_profiles_address_usable',
      'billing_profiles_city_usable',
      'billing_profiles_state_valid',
      'billing_profiles_pin_shape',
      'invoice_sequences_year_shape',
      'invoice_sequences_number_range',
      'invoices_number_shape',
      'invoices_plan_valid',
      'invoices_period_ordered',
      'invoices_amounts_non_negative',
      'invoices_total_adds_up',
      'invoices_one_kind_of_gst',
      'invoices_gst_follows_place',
      'invoices_currency_inr',
      'invoices_parties_usable',
      'invoices_gstins_shape',
      'invoices_states_shape',
      'invoices_payment_shape',
      'billing_events_event_id_usable',
      'billing_events_event_usable',
      'billing_events_outcome_valid',
      'billing_events_unmatched_iff_no_org',
      'orgs_plan_valid',
      /*
       * 0129 · customer care and training videos. The care checks open with
       * `key <>` (the primary key); an address and the hours then say
       * `value IS NOT NULL AND …` (total: NULL is FALSE AND …, refused), and
       * the phone says `value IS NULL OR …` (absent is allowed, as its own
       * arm); inside, the value is not NULL, so jsonb_typeof, #>> and
       * regexp_replace are total. Training videos: the optional description
       * says `IS NULL OR` first; title, duration and position are NOT NULL,
       * pinned in LOAD_BEARING. One refusal test each.
       */
      'platform_settings_care_email_software',
      'platform_settings_care_email_designer',
      'platform_settings_care_phone',
      'platform_settings_care_hours',
      'training_videos_title_usable',
      'training_videos_description_usable',
      'training_videos_duration_measured',
      'training_videos_position_key_shape',
      /*
       * 0130 · research tags. kind_valid is a bare IN over the NOT NULL kind;
       * ref_matches_kind compares the NOT NULL kind and ref, and decides the
       * nullable project_id with IS NOT NULL / IS NULL (total) in each arm, so
       * a production tag with no project is FALSE, not UNKNOWN (its own test).
       * kind and ref are pinned in LOAD_BEARING.
       */
      'research_tags_kind_valid',
      'research_tags_ref_matches_kind',
      /*
       * 0131 · the body. Every new optional column says `IS NULL OR` first,
       * so its NULL is admitted by a total arm (the "every NULL … own arm"
       * test above): build, shirt and trouser sizes and measured_by on both
       * measurement tables; value_source and tolerance_source on
       * specification_poms; build and measured_by on the snapshot. The two
       * `_nonnegative` checks were dropped and re-added with every leaf
       * `col IS NULL OR col >= 0`, as before. trm_numbers_object opens with
       * IS NOT NULL over a NOT NULL column; trm_name_usable is a bare
       * predicate over NOT NULL character_name, pinned in LOAD_BEARING. One
       * refusal test each, by name.
       */
      'character_measurements_build_valid',
      'character_measurements_shirt_size_usable',
      'character_measurements_trouser_size_usable',
      'character_measurements_measured_by_usable',
      'performer_measurements_build_valid',
      'performer_measurements_shirt_size_usable',
      'performer_measurements_trouser_size_usable',
      'performer_measurements_measured_by_usable',
      'specification_poms_value_source_valid',
      'specification_poms_tolerance_source_valid',
      'trm_numbers_object',
      'trm_build_valid',
      'trm_name_usable',
      'trm_measured_by_usable',
      /*
       * 0132 · activity_events (Update 5, Prompt 15e). Every column is NOT NULL,
       * so each expression is total; one refusal test each, by name.
       */
      'activity_events_verb_valid',
      'activity_events_kind_shape',
      'activity_events_identity_shape',
      'activity_events_summary_usable',
      /*
       * 0133 · the operations console. users_disabled_whole is two arms
       * opened by IS NULL / IS NOT NULL, the second trimming a reason it has
       * just said is not NULL (total); the handled_whole pair, the
       * closures' cancelled_whole and the transfers' settled_once are
       * equalities or ORs of IS NULL tests (total). Every optional column
       * says `IS NULL OR` first (printed name, snapshots, latency, details,
       * byte sizes, storage keys, error). backup_runs: finished_whole's
       * comparison runs only inside the arm that has said finished_at IS NOT
       * NULL, against NOT NULL started_at; ok_has_file and failure_says_why
       * open with `ok IS NULL OR ok = <constant>`, total once ok is known.
       * org_exports' status checks are `<>`/`=` over NOT NULL status OR IS
       * NOT NULL tests, and failed_iff_error is an equality of a NOT NULL
       * comparison and IS NOT NULL (both its rows tested).
       * platform_settings_feature_switch opens with `key NOT LIKE` (the
       * primary key) and then says `value IS NOT NULL AND`, so a NULL switch
       * is FALSE, not UNKNOWN (its own test); the announcement says `value IS
       * NULL OR` a function that returns TRUE or FALSE and never NULL (its
       * own test of seven bad banners). The rest are over NOT NULL columns,
       * pinned in LOAD_BEARING. One refusal test each, by name.
       */
      'users_disabled_whole',
      'orgs_printed_name_usable',
      'care_messages_handled_whole',
      'call_requests_handled_whole',
      'admin_audit_action_shape',
      'admin_audit_target_kind_valid',
      'admin_audit_target_id_usable',
      'admin_audit_reason_given',
      'admin_audit_snapshots_bounded',
      'health_checks_key_valid',
      'health_checks_state_valid',
      'health_checks_ok_is_state',
      'health_checks_latency_range',
      'health_checks_detail_usable',
      'health_incidents_key_valid',
      'health_incidents_closed_after_opened',
      'health_incidents_closed_mail_needs_close',
      'health_incidents_detail_usable',
      'backup_runs_finished_whole',
      'backup_runs_ok_has_file',
      'backup_runs_failure_says_why',
      'backup_runs_byte_size_non_negative',
      'backup_runs_storage_key_usable',
      'backup_runs_detail_usable',
      'org_exports_status_valid',
      'org_exports_ready_has_file',
      'org_exports_file_only_when_ready',
      'org_exports_failed_iff_error',
      'org_exports_expired_has_end',
      'org_exports_started_unless_queued',
      'org_exports_error_usable',
      'org_exports_byte_size_non_negative',
      'org_exports_storage_key_shape',
      'org_closures_org_name_usable',
      'org_closures_reason_given',
      'org_closures_fourteen_days',
      'org_closures_cancelled_whole',
      'org_closures_cancelled_or_completed',
      'org_closures_completed_says_what',
      'org_closures_purged_after_completed',
      'ownership_transfers_token_hash_shape',
      'ownership_transfers_expiry_after_start',
      'ownership_transfers_not_to_self',
      'ownership_transfers_settled_once',
      'platform_settings_feature_switch',
      'platform_settings_announcement',
      /*
       * 0125 · portals. Optional text says `IS NULL OR` first; project_iff is an
       * equality of IS NOT NULL over a NOT NULL kind (total); approver is
       * `kind <> ... OR ...` over NOT NULL columns; the rest are over NOT NULL
       * columns, pinned in LOAD_BEARING. One refusal test each.
       */
      'look_reviews_highest_marker_non_negative',
      'look_review_rounds_kind_valid',
      'look_review_rounds_as_role_valid',
      'look_review_rounds_to_roles_known',
      'look_review_rounds_note_usable',
      'look_review_rounds_approver',
      'look_review_markers_n_positive',
      'look_review_markers_x_range',
      'look_review_markers_y_range',
      'look_review_markers_note_usable',
      'cast_measurement_sets_kind_valid',
      'cast_measurement_sets_project_iff',
      'cast_measurement_sets_name_usable',
      'cast_measurement_sets_values_object',
      'cast_gallery_items_kind_valid',
      'cast_gallery_items_movie_usable',
      'cast_gallery_items_scene_usable',
      'cast_gallery_items_role_usable',
      'cast_gallery_items_tags_bounded',
      'cast_gallery_items_note_usable',
      'personal_boards_name_usable',
      'personal_board_images_caption_usable',
      'personal_board_images_position_key_shape',
      /*
       * 0124 · messaging. Optional columns say `IS NULL OR` first; reachable and
       * has_content are built from IS NOT NULL, which is total; every other one
       * is over a NOT NULL column, pinned in LOAD_BEARING. One refusal test each.
       */
      'discussion_groups_client_id_usable',
      'discussion_groups_name_usable',
      'discussion_groups_kind_valid',
      'discussion_members_reachable',
      'discussion_members_email_shape',
      'discussion_members_display_name_usable',
      'discussion_members_kind_valid',
      'discussion_messages_client_id_usable',
      'discussion_messages_body_usable',
      'discussion_messages_has_content',
      'discussion_decisions_state_valid',
      'discussion_comments_body_usable',
      'notifications_kind_shape',
      'notifications_title_usable',
      'notifications_body_usable',
      'notifications_link_in_app',
      'notification_prefs_kind_shape',
      'talent_messages_client_id_usable',
      'talent_messages_body_usable',
      'call_requests_topic_valid',
      'call_requests_at_time_shape',
      'call_requests_minutes_valid',
      'call_requests_time_zone_usable',
      'call_requests_name_usable',
      'call_requests_email_shape',
      'call_requests_page_usable',
      'care_messages_subject_usable',
      'care_messages_body_usable',
      'care_messages_contact_usable',
      'care_messages_page_usable',
      /*
       * 0123 · accounts. A persona and a user agent say `IS NULL OR` first;
       * the cast and accepted iffs are equalities of IS NULL tests over NOT NULL
       * roles, which are total; the expiries compare NOT NULL times; every other
       * one is over a NOT NULL column, pinned in LOAD_BEARING. One refusal test each.
       * memberships_role_valid is re-added with guest, `IS NOT NULL` first.
       */
      'users_persona_valid',
      'user_credentials_password_hash_argon2id',
      'sessions_expiry_after_start',
      'sessions_secret_hash_shape',
      'sessions_user_agent_bounded',
      'email_tokens_kind_valid',
      'email_tokens_token_hash_shape',
      'email_tokens_expiry_after_start',
      'user_profile_answers_persona_valid',
      'user_profile_answers_question_key_shape',
      'user_profile_answers_answer_shape',
      'invitations_email_shape',
      'invitations_persona_valid',
      'invitations_project_role_valid',
      'invitations_cast_has_character',
      'invitations_token_hash_shape',
      'invitations_expiry_after_start',
      'invitations_accepted_whole',
      'project_members_role_valid',
      'project_members_cast_has_character',
      /*
       * 0122 · operations, houses, people, the cart, briefs and transcripts.
       * Optional columns say `IS NULL OR` first (the bank statement's order
       * too); one_source is built from IS NULL, which is total; every other
       * one is over a NOT NULL column, pinned in LOAD_BEARING. One refusal test each.
       */
      'paper_bills_client_id_usable',
      'paper_bills_position_non_negative',
      'paper_bills_kind_valid',
      'paper_bills_party_usable',
      'paper_bills_reference_usable',
      'paper_bills_amount_minor_non_negative',
      'paper_bills_currency_shape',
      'paper_bills_category_valid',
      'paper_bills_pay_mode_valid',
      'paper_bills_paid_by_usable',
      'paper_bills_note_usable',
      'paper_bills_scene_key_is_derived',
      'paper_bills_file_name_usable',
      'bank_statements_client_id_usable',
      'bank_statements_position_non_negative',
      'bank_statements_bank_usable',
      'bank_statements_last4_shape',
      'bank_statements_file_name_usable',
      'bank_statements_ordered',
      'merch_design_production_client_id_usable',
      'merch_design_production_position_non_negative',
      'merch_design_production_print_type_usable',
      'merch_design_production_scene_key_is_derived',
      'merch_design_production_sizes_object',
      'merch_design_production_unit_cost_minor_non_negative',
      'merch_design_production_currency_shape',
      'merch_design_production_lead_time_text_usable',
      'merch_design_production_notes_usable',
      'house_profiles_client_id_usable',
      'house_profiles_position_non_negative',
      'house_profiles_about_usable',
      'house_profiles_contact_name_usable',
      'house_profiles_contact_role_usable',
      'house_profiles_email_shape',
      'house_profiles_phone_usable',
      'house_profiles_website_shape',
      'house_profiles_formats_bounded',
      'talent_documents_client_id_usable',
      'talent_documents_position_non_negative',
      'talent_documents_file_name_usable',
      'talent_notes_client_id_usable',
      'talent_notes_position_non_negative',
      'talent_notes_body_usable',
      'talent_charges_client_id_usable',
      'talent_charges_position_non_negative',
      'talent_charges_service_usable',
      'talent_charges_unit_usable',
      'talent_charges_charge_text_usable',
      'shop_saves_client_id_usable',
      'shop_saves_position_non_negative',
      'shop_cart_items_client_id_usable',
      'shop_cart_items_position_non_negative',
      'shop_cart_items_quantity_positive',
      'image_briefs_client_id_usable',
      'image_briefs_position_non_negative',
      'image_briefs_reference_name_usable',
      'image_briefs_prompt_usable',
      'image_briefs_size_valid',
      'image_briefs_highest_marker_non_negative',
      'image_brief_markers_client_id_usable',
      'image_brief_markers_position_non_negative',
      'image_brief_markers_n_positive',
      'image_brief_markers_x_range',
      'image_brief_markers_y_range',
      'image_brief_markers_note_usable',
      'transcript_videos_client_id_usable',
      'transcript_videos_position_non_negative',
      'transcript_videos_title_usable',
      'transcript_videos_video_url_shape',
      'transcript_videos_one_source',
      'transcripts_client_id_usable',
      'transcripts_position_non_negative',
      'transcripts_title_usable',
      'transcripts_folder_usable',
      'transcripts_transcribed_by_shape',
      'transcript_lines_client_id_usable',
      'transcript_lines_position_non_negative',
      'transcript_lines_at_text_shape',
      'transcript_lines_text_usable',
      'video_folders_client_id_usable',
      'video_folders_name_usable',
      'video_folders_position_non_negative',
      // 0134 — Billing's create forms (preview36 completion).
      'cash_expenses_place_usable', 'cash_expenses_vendor_name_usable', 'cash_expenses_purpose_usable',
      'cash_expenses_category_valid', 'cash_expenses_quantity_positive', 'cash_expenses_amount_non_negative',
      'cash_expenses_currency_shape', 'cash_expenses_paid_by_valid', 'cash_expenses_description_usable',
      'cash_expenses_scene_key_is_derived', 'cash_expenses_tag_has_production',
      'cash_vouchers_paid_to_usable', 'cash_vouchers_amount_non_negative', 'cash_vouchers_currency_shape',
      'cash_vouchers_pay_mode_valid', 'cash_vouchers_purpose_usable', 'cash_vouchers_approved_by_usable',
      'cash_vouchers_scene_key_is_derived', 'cash_vouchers_tag_has_production',
      'purchase_orders_issued_to_valid', 'purchase_orders_counterparty_is_one', 'purchase_orders_category_named',
      'purchase_orders_scene_key_is_derived',
      'sales_bill_sends_to_shape',
      /*
       * 0176 · sir's 7 December Operations. Every nullable column is decided first (IS NULL OR …); the lock opens on the
       * NOT NULL `locked` and its arms are IS [NOT] NULL, which is total; num_nonnulls is total; the party's side is two
       * ORs over NOT NULL `doc_type` and IS NULL, so an unknown type is left to type_valid. 0134's category, paid_by and
       * voucher pay_mode are replaced with wider lists, under their own names, still NOT NULL-first.
       */
      'catalogue_products_position_valid', 'catalogue_products_name_usable', 'catalogue_products_labels_usable',
      'catalogue_products_hsn_shape', 'catalogue_products_quantity_valid', 'catalogue_products_moq_valid', 'catalogue_products_rate_valid',
      'catalogue_products_currency_shape', 'catalogue_products_gst_valid', 'catalogue_products_description_usable',
      'catalogue_products_extra_object', 'catalogue_product_images_view_valid',
      'catalogue_columns_key_shape', 'catalogue_columns_kind_valid', 'catalogue_columns_added_kind', 'catalogue_columns_label_usable',
      'catalogue_columns_width_valid', 'catalogue_columns_position_valid', 'catalogue_sheets_lock_is_whole',
      'bill_documents_type_valid', 'bill_documents_number_usable', 'bill_documents_due_after_issue', 'bill_documents_reference_usable',
      'bill_documents_party_is_one', 'bill_documents_party_side', 'bill_documents_party_usable', 'bill_documents_party_email_shape',
      'bill_documents_party_gstin_shape', 'bill_documents_sent_names_party', 'bill_documents_gst_mode_valid', 'bill_documents_amounts_valid',
      'bill_documents_footer_usable', 'bill_documents_ifsc_shape', 'bill_documents_template_valid', 'bill_documents_status_valid',
      'bill_documents_currency_shape',
      'bill_document_lines_position_valid', 'bill_document_lines_text_usable', 'bill_document_lines_hsn_shape',
      'bill_document_lines_amounts_valid', 'bill_document_lines_discount_valid', 'bill_document_lines_tax_valid', 'bill_document_lines_not_blank',
      'bank_accounts_name_usable', 'bank_accounts_last4_shape', 'bank_accounts_ifsc_shape',
      'bank_statement_lines_description_usable', 'bank_statement_lines_one_way', 'bank_statement_lines_currency_shape',
      'bill_payments_amount_positive',
      'cash_expenses_party_is_one', 'cash_expenses_gstin_shape', 'cash_expenses_extra_usable', 'cash_expenses_gst_rate_valid',
      /*
       * 0135 (Design Studio). `m2m_pin_orders_one_person` reads only
       * `IS [NOT] NULL`, which is total. `m2m_pin_orders_pins_usable` decides
       * NULL first (`pin_ids IS NOT NULL`), and `cardinality` of a non-null
       * array and `array_position(…) IS NULL` are both total. Each has a test
       * above that watches it refuse a row, by name.
       */
      'm2m_pin_orders_one_person',
      'm2m_pin_orders_pins_usable',
      /*
       * 0138 (Courier Partners' Shiprocket connection). Every nullable
       * column's CHECK says `IS NULL OR` first, and the "whole" ones are
       * built from IS [NOT] NULL, which is total; the secret's and the
       * status's say `IS NOT NULL` first over NOT NULL columns. Each has a
       * test above that watches it refuse a row, by name.
       */
      'shiprocket_connections_secret_encrypted',
      'shiprocket_connections_session_whole',
      'shiprocket_connections_updates_hmac_shape',
      'shiprocket_connections_status_valid',
      'shiprocket_bookings_ids_whole',
      'shiprocket_bookings_awb_after_order',
      'shiprocket_bookings_courier_usable',
      'shiprocket_bookings_pickup_usable',
      'shiprocket_bookings_pickup_reference_usable',
      'shiprocket_bookings_manifest_url_shape',
      'shiprocket_bookings_label_url_shape',
      'shiprocket_bookings_status_code_range',
      'shiprocket_bookings_status_label_usable',
      'shiprocket_bookings_etd_usable',
      'shiprocket_bookings_activities_array',
      'shiprocket_bookings_tracked_after_awb',
      'shiprocket_bookings_error_whole',
      /*
       * 0139 (an assignment's draft and plan). Each nullable column's CHECK
       * says `IS NULL OR` first; the parse's "whole" check is built from
       * IS [NOT] NULL arms, and `jsonb_typeof` / `btrim` sit only inside the
       * NOT NULL arm, so it is total; the NOT NULL columns' checks say
       * `IS NOT NULL` first. Each has a test above that watches it refuse a
       * row, by name.
       */
      'assignment_drafts_lines_array',
      'assignment_drafts_lines_bounded',
      'assignment_drafts_parse_is_whole',
      'assignment_scene_plans_key_is_slug_identity',
      'assignment_scene_plans_plan_usable',
      'assignment_character_plans_key_is_slug_identity',
      'assignment_character_plans_character_usable',
      'assignment_character_plans_changes_range',
      'assignment_character_plans_garments_usable',
      'assignment_character_plans_idea_usable',
      /*
       * 0141 (Made to Measure and reference boards). Nullable columns say
       * `IS NULL OR` first; the NOT NULL ones say `IS NOT NULL AND` first;
       * the pin iffs compare two total predicates; `points` reads its length
       * only inside a CASE that has seen an array. Each has a test above
       * that watches it refuse a row, by name.
       */
      'made_to_measure_profiles_gender_valid',
      'made_to_measure_profiles_role_usable',
      'made_to_measure_profiles_unit_valid',
      'made_to_measure_profiles_garments_bounded',
      'made_to_measure_profiles_measurements_range',
      'made_to_measure_profiles_advance_range',
      'made_to_measure_profiles_money_range',
      'made_to_measure_profiles_fit_valid',
      'made_to_measure_profiles_brief_usable',
      'made_to_measure_refs_caption_usable',
      'reference_boards_name_usable',
      'reference_boards_tags_usable',
      'reference_board_items_kind_valid',
      'reference_board_items_image_has_file',
      'reference_board_items_pin_link_iff',
      'reference_board_items_pin_consent_iff',
      'reference_board_items_pin_url_shape',
      'reference_board_items_category_valid',
      'reference_board_items_text_usable',
      'reference_board_items_points_shape',
      'reference_board_items_look_range',
      /*
       * 0142 (the Measurement Library). Subjects are counted with
       * num_nonnulls, which is total; nullable words say `IS NULL OR` first;
       * the NOT NULL arrays and JSON say `IS NOT NULL AND` first, and the
       * chart's rows read their length only inside a CASE that has seen an
       * array. Each has a test above that watches it refuse a row, by name.
       */
      'size_profiles_one_subject',
      'size_profiles_gender_valid',
      'size_profiles_text_usable',
      'size_profiles_groups_bounded',
      'size_profiles_group_notes_object',
      'measurement_sets_one_subject',
      'measurement_sets_labels_usable',
      'measurement_sets_json_objects',
      'size_charts_gender_valid',
      'size_charts_rows_shape',
      'measurement_library_settings_video_shape',
      /*
       * 0143 (the Community). Nullable words, years, links and dates say `IS NULL OR`
       * first; a hire's production and a message's words say `IS NOT NULL AND`
       * first inside their arm; the lists and JSON are NOT NULL (listed above as
       * load-bearing). Each has a test above that watches it refuse a row, by name.
       */
      'freelancer_portfolios_name_usable',
      'freelancer_portfolios_role_usable',
      'freelancer_portfolios_category_valid',
      'freelancer_portfolios_text_usable',
      'freelancer_portfolios_years_range',
      'freelancer_portfolios_instagram_shape',
      'freelancer_portfolios_email_shape',
      'freelancer_portfolios_videos_shape',
      'freelancer_portfolios_lists_bounded',
      'freelancer_portfolios_json_arrays',
      'portfolio_works_title_usable',
      'portfolio_works_tag_usable',
      'portfolio_works_position_range',
      'portfolio_requests_kind_valid',
      'portfolio_requests_status_valid',
      'portfolio_requests_not_own',
      'portfolio_requests_hire_has_production',
      'portfolio_requests_message_has_words',
      'portfolio_requests_text_usable',
      'portfolio_requests_budget_valid',
      'portfolio_requests_scope_valid',
      'portfolio_requests_dates_ordered',
      'portfolio_reviews_stars_range',
      'portfolio_reviews_body_usable',
      /*
       * 0145 · the budget workspace (the teacher's Budgeting). Every column a
       * nullable CHECK reads is decided NULL-first (`x IS NULL OR ...`), and
       * every array CHECK refuses a NULL element apart: `0 <= ALL(arr)` and
       * array_to_string are both blind to one. `budget_lines_change_key_is_anchored`
       * is REPLACED under its old name: its two arms say which anchor a line
       * has, so neither-anchor and both-anchors are FALSE, never UNKNOWN.
       * Each has a test above watching it refuse a row, by name.
       */
      'budget_settings_price_tier_valid',
      'budget_settings_savings_goal_in_range',
      'budget_settings_start_is_a_month',
      'budget_settings_months_in_range',
      'budget_settings_phase_usable',
      'budget_settings_alloc_in_range',
      'budget_settings_overrun_status_valid',
      'budget_settings_overrun_approved_non_negative',
      'budget_settings_overrun_text_usable',
      'budget_settings_currency_shape',
      'budget_settings_target_non_negative',
      'budget_settings_target_has_currency',
      'budget_settings_lock_is_attributed',
      'budget_garments_name_usable',
      'budget_garments_kind_usable',
      'budget_garments_currency_shape',
      'budget_garments_rates_non_negative',
      'budget_garments_pieces_in_range',
      'budget_garments_position_non_negative',
      'budget_costumes_one_shape',
      'budget_costumes_change_key_is_anchored',
      'budget_costumes_character_usable',
      'budget_costumes_label_usable',
      'budget_costumes_quantity_in_range',
      'budget_costumes_scene_keys_derived',
      'budget_team_role_usable',
      'budget_team_head_count_in_range',
      'budget_team_pay_shape',
      'budget_team_rate_non_negative',
      'budget_team_allocation_in_range',
      'budget_team_months_ordered',
      'budget_team_currency_shape',
      'budget_team_position_non_negative',
      'budget_misc_month_in_range',
      'budget_misc_category_valid',
      'budget_misc_description_usable',
      'budget_misc_vendor_usable',
      'budget_misc_amount_non_negative',
      'budget_misc_currency_shape',
      'budget_levers_name_usable',
      'budget_levers_applies_to_valid',
      'budget_levers_saving_in_range',
      'budget_levers_position_non_negative',
      /*
       * 0146 · the house directory. `tier`, `rating` and `pay_days` are
       * nullable and each CHECK says `IS NULL OR` first; `tags` is NOT NULL
       * and its CHECK refuses a NULL element apart (array_to_string skips one).
       */
      'production_houses_tier_valid',
      'production_houses_rating_in_halves',
      'production_houses_pay_days_in_range',
      'production_houses_tags_usable',
      /*
       * 0147 · the size charts. title, brand, theme and measures are nullable
       * and each CHECK decides NULL first; measures also refuses a NULL
       * element apart (array_to_string skips one). Every other column read is
       * NOT NULL.
       */
      'size_universe_charts_country_valid',
      'size_universe_charts_gender_valid',
      'size_universe_charts_category_usable',
      'size_universe_charts_text_usable',
      'size_universe_charts_theme_shape',
      'size_universe_charts_measures_known',
      'size_universe_charts_range_ordered',
      'size_universe_values_measure_known',
      'size_universe_values_size_in_range',
      'size_universe_values_cm_plausible',
      'size_universe_values_source_valid',
      // 0148: a production's brief and its planned star cast.
      'project_details_genre_usable', 'project_details_category_usable', 'project_details_contact_email_shape',
      'project_details_contact_phone_usable', 'project_details_contact_whatsapp_usable', 'project_details_costume_lead_usable',
      'project_details_team_size_range', 'project_details_cast_size_range', 'project_details_script_count_range',
      'project_details_planned_scenes_range', 'project_details_shoot_days_range', 'project_details_location_count_range',
      'project_details_remarks_usable', 'project_details_wardrobe_percent_range', 'project_details_mix_all_or_none',
      'project_star_cast_client_id_usable', 'project_star_cast_position_non_negative', 'project_star_cast_actor_usable',
      'project_star_cast_character_name_usable', 'project_star_cast_billing_valid',
      // 0149: a character's profile tabs.
      'character_identity_short_text_usable', 'character_identity_long_text_usable', 'character_identity_email_shape',
      'character_identity_q_layers_valid', 'character_identity_q_action_valid', 'character_identity_q_own_pieces_valid',
      'character_gallery_caption_usable', 'character_gallery_image_whole', 'character_gallery_position_non_negative',
      'character_looks_name_usable', 'character_looks_notes_usable', 'character_looks_position_non_negative',
      'moodboard_images_price_non_negative', 'moodboard_images_tags_usable', 'moodboard_images_scene_label_usable',
      'moodboard_images_change_note_usable', 'moodboard_images_edited_whole',
      'moodboard_image_annotations_scene_label_usable', 'moodboard_image_annotations_location_usable',
      'moodboard_image_annotations_cost_non_negative',
      /*
       * 0150 · the components encyclopedia. Pictures: every column read is NOT
       * NULL (pinned in LOAD_BEARING) except caption, which opens on IS NULL;
       * the tags refuse a NULL element on their own arm. Saves: the nullable
       * columns (project, scene key and label, character, billing, note) each
       * appear only under IS NULL / IS NOT NULL, which are total, or behind an
       * `IS NULL OR`; destinations, visibility and members are NOT NULL
       * (pinned), and `<@` is backed by array_position(…, NULL) for a NULL
       * element. One refusal test each above, by name.
       */
      'component_pictures_subject_valid', 'component_pictures_path_usable', 'component_pictures_caption_usable',
      'component_pictures_tags_usable', 'component_pictures_image_whole', 'component_pictures_key_ends_with_hash',
      'component_saves_subject_valid', 'component_saves_path_usable', 'component_saves_destinations_valid',
      'component_saves_project_named', 'component_saves_scene_iff', 'component_saves_scene_key_shape',
      'component_saves_scene_label_usable', 'component_saves_character_iff', 'component_saves_billing_iff',
      'component_saves_note_usable', 'component_saves_visibility_valid', 'component_saves_members_match',
      /*
       * 0152 · Consult us and call decisions. Consult requests: service,
       * details, message, contact and status are NOT NULL (pinned); details
       * goes through app.consult_details_valid, which returns FALSE (never
       * NULL) for any input, NULL included; the nullable answers (production,
       * budget, phone, page) each open on IS NULL; the status change compares
       * IS NULL with IS NULL, which is total. Call requests: minutes is NOT
       * NULL; the decision's three columns appear only under IS NULL / IS NOT
       * NULL, or behind `decision IS NULL OR`. One refusal test each above.
       */
      'consult_requests_service_valid', 'consult_requests_details_valid', 'consult_requests_production_usable',
      'consult_requests_budget_usable', 'consult_requests_message_usable', 'consult_requests_contact_usable',
      'consult_requests_phone_shape', 'consult_requests_page_usable', 'consult_requests_status_valid',
      'consult_requests_status_change_whole', 'call_requests_decision_valid', 'call_requests_decision_whole',
      'call_requests_decision_handled',
      /*
       * 0153 · the notepad. `title` is nullable and opens on IS NULL;
       * `notepad_notes_not_empty` decides with `title IS NOT NULL` (total) OR a
       * bare test of `body`, which is NOT NULL (pinned).
       */
      'notepad_notes_title_usable', 'notepad_notes_body_bounded', 'notepad_notes_not_empty',
      /*
       * 0154 · written scenes. The heading's three columns are nullable and each
       * CHECK opens on IS NULL (total) or compares IS NULL to IS NULL, which is
       * total; order_key, position, kind, text, filename, sha256 and scene_ids
       * are NOT NULL (pinned in LOAD_BEARING); an extension opens on IS NULL;
       * scene_ids refuses a NULL element on its own arm. One refusal test each above.
       */
      'written_scenes_order_key_non_negative', 'written_scenes_int_ext_valid', 'written_scenes_heading_whole',
      'written_scenes_location_usable', 'written_scenes_time_usable',
      'written_scene_elements_position_non_negative', 'written_scene_elements_kind_valid', 'written_scene_elements_text_usable',
      'written_scene_elements_one_line', 'written_scene_elements_extension_valid',
      'written_scene_sends_filename_usable', 'written_scene_sends_sha_shape', 'written_scene_sends_scenes_named',

      /*
       * 0151 · schedules and call sheets. The bare predicates read only NOT
       * NULL columns (kind, status, on_date, event_kind, scene_key, scene_label,
       * sort, outcome, character_name — pinned in LOAD_BEARING). Every nullable
       * column (title, place, notes, starts_at, ends_at, character_id,
       * call_time, performer_name, to_email, mail_id) appears only under IS NULL
       * / IS NOT NULL, which are total, or behind an `IS NULL OR`; the time
       * comparison sits after `starts_at IS NOT NULL` and `ends_at IS NULL OR`,
       * so both sides are set when it is reached. One refusal test each above.
       * 0159 re-audited schedule_events_times_ordered: the comparison became
       * `ends_at <> starts_at` (a night shoot wraps after midnight) in the same
       * guarded position, so its NULL cases are decided exactly as before.
       */
      'schedule_events_kind_valid', 'schedule_events_status_valid', 'schedule_events_fitting_names_character',
      'schedule_events_title_usable', 'schedule_events_other_titled', 'schedule_events_place_usable',
      'schedule_events_notes_usable', 'schedule_events_times_ordered', 'schedule_events_date_sane',
      'schedule_event_costumes_on_a_fitting',
      'schedule_event_scenes_on_a_shoot_day', 'schedule_event_scenes_key_shape', 'schedule_event_scenes_label_usable',
      'schedule_event_scenes_sort_valid',
      'call_sheets_for_a_shoot_day', 'call_sheets_notes_usable',
      'call_sheet_calls_says_something', 'call_sheet_calls_notes_usable',
      'call_sheet_sends_outcome_valid', 'call_sheet_sends_queued_has_mail', 'call_sheet_sends_no_actor_iff',
      'call_sheet_sends_names_usable', 'call_sheet_sends_email_shape',
      /*
       * 0156 · research documents. Every column a CHECK reads opens on IS NOT
       * NULL (total), and the one nullable column, page_no, opens on IS NULL;
       * so no predicate is bare and nothing needs pinning. One refusal test
       * each above.
       */
      'research_documents_kind_valid', 'research_documents_title_usable', 'research_documents_type_usable',
      'research_documents_state_valid', 'research_documents_passages_match',
      'research_document_passages_page_positive', 'research_document_passages_seq_positive', 'research_document_passages_text_usable',
      /*
       * 0157 · scene research. Every nullable column a CHECK reads opens on IS NULL (each part of the
       * statement and key checks on its own), so no NULL can make one UNKNOWN; the four bare predicates —
       * scene_key, change_key, step, culture — read NOT NULL columns, pinned in LOAD_BEARING above. One
       * refusal test each above.
       */
      'scene_research_scenes_key_shape', 'scene_research_scenes_light_usable', 'scene_research_scenes_set_colour_hex',
      'scene_research_scenes_tension_range', 'scene_research_scenes_action_range', 'scene_research_scenes_dialogue_valid',
      'scene_research_scenes_emotion_valid', 'scene_research_scenes_intent_valid', 'scene_research_scenes_pixar_stage_range',
      'scene_research_scenes_drama_usable', 'scene_research_scenes_takeaway_usable', 'scene_research_scenes_statement_usable',
      'scene_research_story_keys_shape', 'scene_research_story_shape_valid', 'scene_research_story_culture_valid',
      'scene_research_system_step_range', 'scene_research_system_answer_valid', 'scene_research_system_note_usable',
      'scene_research_looks_key_shape', 'scene_research_looks_colours_hex', 'scene_research_looks_silhouette_valid',
      'scene_research_looks_texture_range', 'scene_research_looks_words_usable',
      'scene_research_characters_skin_tone_range',
      /*
       * 0160 · plan a collection. The plan's budget and notes are nullable and each CHECK opens on IS NULL; a
       * look's scene and description open on IS NULL; garments, cost, status and position open on IS NOT NULL,
       * which is total. One refusal test each above.
       */
      'collection_plans_budget_valid', 'collection_plans_notes_usable', 'collection_looks_scene_usable',
      'collection_looks_description_usable', 'collection_looks_garments_valid', 'collection_looks_cost_valid',
      'collection_looks_status_valid', 'collection_looks_position_valid',
      /*
       * 0161 · the notepad's forms and tags. `format` opens on IS NOT NULL, which is total; a tag's one target is
       * decided by num_nonnulls(), which is never NULL. One refusal test each above.
       */
      'notepad_notes_format_valid', 'notepad_note_tags_one_target',
      /*
       * 0163 · design mapping. An answer's key, question and words, an activity, a genre and a segment read NOT NULL
       * columns (pinned in LOAD_BEARING above); a segment's name, note, weight and colour open on IS NULL, and the
       * row's "says something" decides with IS NOT NULL, which is total. One refusal test each above.
       */
      'design_answers_key_shape', 'design_answers_question_valid', 'design_answers_answer_usable',
      'design_process_activity_valid', 'design_anatomy_genre_valid', 'design_anatomy_segment_range',
      'design_anatomy_name_usable', 'design_anatomy_note_usable', 'design_anatomy_weight_range', 'design_anatomy_colour_hex',
      'design_anatomy_says_something',
      /*
       * 0164 · the CMS foundation. A role opens on IS NULL; the role-iff-admin CHECK reads is_platform_admin (NOT NULL)
       * and decides admin_role with IS [NOT] NULL, which is total; an invite's email and role are NOT NULL and its name
       * opens on IS NULL; a permission's role and module are NOT NULL. One refusal test each above.
       */
      'users_admin_role_valid', 'users_admin_role_iff_admin', 'cms_admin_invites_email_shape', 'cms_admin_invites_role_valid',
      'cms_admin_invites_name_usable', 'cms_role_permissions_role_valid', 'cms_role_permissions_module_valid',
      /*
       * 0165 · the people. Phone, place and an event's item and ms open on IS NULL; approval, KYC state, the
       * documents' columns, a device, a level, a module and an action are NOT NULL (pinned above); the setting's
       * CHECK decides its key first; a failed sign-in's place is decided by IS [NOT] NULL, which is total.
       */
      'users_phone_usable', 'users_place_usable', 'users_approval_valid', 'users_kyc_status_valid', 'platform_settings_signups_approval',
      'user_kyc_documents_kind_valid', 'user_kyc_documents_key_shape', 'user_kyc_documents_sha_shape', 'user_kyc_documents_size_valid',
      'user_kyc_documents_type_valid', 'login_events_device_shape', 'login_events_place_needs_person',
      'user_events_module_usable', 'user_events_action_usable', 'user_events_item_usable', 'user_events_path_shape',
      'user_events_level_valid', 'user_events_device_shape', 'user_events_ms_range',
      /*
       * 0166 · messaging. Every template column and a message's channel, template, label, body and status are NOT
       * NULL (pinned above); "failed says why" compares two total booleans; "mail is email" opens on IS NULL.
       */
      'cms_message_templates_key_shape', 'cms_message_templates_name_usable', 'cms_message_templates_event_usable',
      'cms_message_templates_body_usable', 'cms_messages_channel_valid', 'cms_messages_template_usable', 'cms_messages_to_label_usable',
      'cms_messages_body_usable', 'cms_messages_status_valid', 'cms_messages_failed_says_why', 'cms_messages_mail_is_email',
      /* 0170 · the people pages. A house's type and founding year open on IS NULL. One refusal test each above. */
      'orgs_house_type_valid', 'orgs_founded_year_range',
      /* 0172, 0173 · a notes limit and extra storage open on IS NULL; the backup request's CHECK decides its key first. */
      'users_notes_limit_range', 'subscriptions_extra_storage_range', 'platform_settings_backup_request',
      /*
       * 0167 · our content. Every column these read bare is NOT NULL (pinned above); a component's region opens on
       * IS NULL; the chart's shape and the card's style are functions over NOT NULL jsonb that answer false, never
       * NULL, for what they refuse; an event's "names its item" decides each id with IS [NOT] NULL, which is total.
       */
      'cms_images_sha_shape', 'cms_images_type_valid', 'cms_images_size_valid', 'cms_images_purpose_shape',
      'cms_designs_title_usable', 'cms_designs_category_valid', 'cms_designs_price_range', 'cms_designs_status_valid',
      'cms_merch_products_name_usable', 'cms_merch_products_type_valid', 'cms_merch_products_price_floor', 'cms_merch_products_moq_range',
      'cms_merch_products_stock_range', 'cms_merch_products_sold_counted', 'cms_merch_products_template_valid', 'cms_merch_products_status_valid',
      'cms_components_name_usable', 'cms_components_group_valid', 'cms_components_era_valid', 'cms_components_region_usable', 'cms_components_status_valid',
      'cms_size_charts_name_usable', 'cms_size_charts_unit_valid', 'cms_size_charts_note_bounded', 'cms_size_charts_shape',
      'cms_measurements_name_usable', 'cms_measurements_area_valid', 'cms_measurements_unit_valid', 'cms_measurements_how_bounded',
      'cms_measurements_status_valid', 'cms_content_events_kind_valid', 'cms_content_events_names_its_item',
      'cms_card_styles_kind_valid', 'cms_card_styles_item_shape', 'cms_card_styles_style_valid',
      /*
       * 0168 · commerce and growth. Every bare predicate reads a NOT NULL column (pinned above); a city, a description, an
       * organisation, a value, a budget, a phone and an email open on IS NULL; an order's items are judged by a total
       * function and its amount through coalesce(…, false); "has its time" and "reviewed whole" and "viewed after sent"
       * are built from IS [NOT] NULL, which is total; the setting's CHECK decides its key first.
       */
      'cms_brands_name_usable', 'cms_brands_city_usable', 'cms_brands_kind_valid', 'cms_brands_status_valid',
      'cms_shop_products_name_usable', 'cms_shop_products_category_valid', 'cms_shop_products_price_valid', 'cms_shop_products_stock_valid',
      'cms_shop_products_sold_valid', 'cms_shop_products_fulfilment_valid', 'cms_shop_products_status_valid', 'cms_shop_products_description_usable',
      'cms_orders_customer_usable', 'cms_orders_source_valid', 'cms_orders_items_valid', 'cms_orders_amount_is_items', 'cms_orders_mode_valid',
      'cms_orders_status_valid', 'cms_orders_deliver_to_usable', 'cms_orders_phone_shape', 'cms_orders_status_has_its_time',
      'cms_leads_name_usable', 'cms_leads_organisation_usable', 'cms_leads_kind_valid', 'cms_leads_source_valid', 'cms_leads_stage_valid',
      'cms_leads_value_valid', 'cms_leads_budget_usable', 'cms_leads_city_usable', 'cms_leads_phone_shape', 'cms_leads_email_shape',
      'cms_leads_origin_valid', 'market_listings_offer_valid', 'market_listings_city_usable', 'market_listings_views_valid',
      'public_listings_offer_valid', 'public_listings_city_usable', 'public_listings_review_valid', 'public_listings_reviewed_whole',
      'platform_settings_market_review', 'consult_requests_updates_via_valid', 'call_requests_status_valid', 'call_requests_updates_via_valid',
      'proposals_viewed_after_sent',
      /*
       * 0169 · the site. A page's title, address, status, sections and views, a menu row's menu and removed flag, a
       * banner's page, title, text and tint, a notice's kind, title and text are NOT NULL (pinned above). Every
       * nullable column is decided first: a search title, a code key and a label open on IS NULL; "says what",
       * "page is added", "published dated" and "parent in side" are IS [NOT] NULL, which is total; a notice's dates
       * open on either end being NULL.
       */
      'cms_pages_title_usable', 'cms_pages_slug_shape', 'cms_pages_seo_usable', 'cms_pages_status_valid', 'cms_pages_blocks_list',
      'cms_pages_views_counted', 'cms_pages_published_dated',
      'cms_menu_items_menu_valid', 'cms_menu_items_parent_in_side', 'cms_menu_items_key_shape', 'cms_menu_items_label_usable',
      'cms_menu_items_says_what', 'cms_menu_items_removed_is_code', 'cms_menu_items_page_is_added',
      'cms_banners_page_valid', 'cms_banners_title_usable', 'cms_banners_text_bounded', 'cms_banners_tint_hex',
      'cms_notices_kind_valid', 'cms_notices_title_usable', 'cms_notices_text_bounded', 'cms_notices_dates_ordered',
      /*
       * 0177 · the People pages. Every nullable column opens on IS NULL (a room's line, a mood board's id and title,
       * a query's body and answer time, a forum role and body, every crew-requirement field, a poster's kind); every
       * NOT NULL column a CHECK reads says IS NOT NULL first (a query's title and state, a reply's body, a forum
       * post's country, name and title, the skills and pictures arrays). "Answered dated" compares two total
       * booleans. One refusal test each above, and a test watching each NULL be accepted.
       */
      'discussion_groups_description_usable', 'discussion_messages_moodboard_named', 'discussion_messages_moodboard_title_usable',
      'discussion_queries_title_usable', 'discussion_queries_body_usable', 'discussion_queries_state_valid', 'discussion_queries_answered_dated',
      'discussion_queries_moodboard_named', 'discussion_queries_moodboard_title_usable', 'discussion_query_replies_body_usable',
      'forum_posts_country_valid', 'forum_posts_author_name_usable', 'forum_posts_author_role_usable', 'forum_posts_title_usable',
      'forum_posts_body_usable', 'forum_replies_author_name_usable', 'forum_replies_body_usable',
      'leads_role_valid', 'leads_engagement_valid', 'leads_crew_range', 'leads_duration_usable', 'leads_start_usable', 'leads_skills_bounded',
      'leads_whatsapp_shape', 'public_leads_role_valid', 'public_leads_engagement_valid', 'public_leads_crew_range', 'public_leads_duration_usable',
      'public_leads_start_usable', 'public_leads_skills_bounded', 'public_leads_whatsapp_shape', 'public_leads_poster_kind_valid',
      'public_leads_pictures_bounded',
      /*
       * 0178 · sir's 7 December commerce. Every bare predicate reads a NOT NULL column (pinned above): a listing's offer,
       * every booking column but its message and decision, a brand's channel, a save's area, kind, folder and title, a
       * saved collection's name and looks. Every nullable column opens on IS NULL (a sale price, a deposit, a condition,
       * the listing's words, pieces, seller kind, handle and links, a booking's message, a handle, a subtitle, a price,
       * a budget, a remark, a plan slot); "decided whole" and "Instagram seller has its handle" are IS [NOT] NULL, which
       * is total; a saved collection's looks are judged through CASE on jsonb_typeof of a NOT NULL value.
       */
      'market_listings_sale_price_valid', 'market_listings_deposit_valid', 'market_listings_condition_valid', 'market_listings_words_usable',
      'market_listings_pieces_valid', 'market_listings_seller_kind_valid', 'market_listings_instagram_shape', 'market_listings_links_usable',
      'listing_bookings_days_match', 'listing_bookings_money_adds_up', 'listing_bookings_currency_shape', 'listing_bookings_title_usable',
      'listing_bookings_message_usable', 'listing_bookings_status_valid', 'listing_bookings_decided_whole',
      'cms_brands_channel_valid', 'cms_brands_instagram_shape', 'cms_brands_instagram_seller_handle',
      'library_saves_area_valid', 'library_saves_kind_valid', 'library_saves_folder_usable', 'library_saves_text_usable', 'library_saves_price_valid',
      'collection_plan_versions_name_usable', 'collection_plan_versions_budget_valid', 'collection_plan_versions_looks_list',
      'reference_board_items_remark_usable', 'reference_board_items_plan_slot_valid',
      /*
       * 0180 · sir's 7 December design customizations. On cms_designs every new column is nullable and every CHECK opens
       * on IS NULL; the word lists go through app.cms_words_valid, which is total (IS NOT NULL first, coalesce on the
       * count, array_position for a NULL element). On design_customizations the name, product title, made_for and items
       * are NOT NULL (pinned above); garment colour, fabric and scene open on IS NULL; the print's pair is IS [NOT] NULL
       * on both arms, which is total; "character made for" opens on IS NULL. app.customization_items_valid compares
       * every key with IS DISTINCT FROM, so a missing key is refused rather than UNKNOWN.
       */
      'cms_designs_description_usable', 'cms_designs_sizes_valid', 'cms_designs_fabrics_valid', 'cms_designs_customise_with_valid',
      'cms_designs_min_pieces_range',
      'design_customizations_name_usable', 'design_customizations_product_title_usable', 'design_customizations_garment_hex_shape',
      'design_customizations_fabric_usable', 'design_customizations_pattern_whole', 'design_customizations_items_valid',
      'design_customizations_made_for_valid', 'design_customizations_character_made_for', 'design_customizations_scene_usable',
      /*
       * 0181 · Settings' "What should we call you?". The column is nullable and the CHECK opens on IS NULL, which is
       * total: an unset name is admitted on purpose, and a blank or over-long one goes FALSE AND … = FALSE.
       */
      'users_call_name_usable',
      /*
       * 0182 · sir's 7 December Send proposal. Every nullable column opens on IS NULL (a title, a template, the pages, a
       * watermark); the pages are judged through CASE on jsonb_typeof, so a non-array is FALSE rather than an error;
       * "saved whole" compares two IS NULLs, which are total; the signing checks are NOT NULL and say IS NOT NULL first
       * (an array holding a NULL is not contained by the list, so it is refused too). One refusal test each below, and
       * a test watching every NULL be accepted.
       */
      'proposals_title_usable', 'proposals_template_known', 'proposals_body_pages_list', 'proposals_body_saved_whole',
      'proposals_watermark_known', 'proposals_signing_checks_known',
      /*
       * 0183 · sir's 7 December Video Analysis. Every nullable column opens on IS NULL (a title, a YouTube id, a file
       * name, the three jsonb answers, the script, its provenance, the remarks); the NOT NULL ones (source kind,
       * transcript, format, pinned above) say IS NOT NULL first anyway. "Source whole" compares a NOT NULL equality
       * with IS NOT NULL, both total. The jsonb shapes go through CASE on jsonb_typeof and compare each key's type with
       * IS NOT DISTINCT FROM, which is total, so a missing key is FALSE, not UNKNOWN. "Provenance needs a script" is
       * two IS [NOT] NULLs. One refusal test each below, and a test watching every NULL be accepted.
       */
      'video_analyses_title_usable', 'video_analyses_source_kind_known', 'video_analyses_youtube_id_shape',
      'video_analyses_file_name_usable', 'video_analyses_source_whole', 'video_analyses_transcript_size',
      'video_analyses_analysis_shape', 'video_analyses_speakers_shape', 'video_analyses_garments_shape',
      'video_analyses_script_usable', 'video_analyses_script_by_shape', 'video_analyses_script_by_needs_script',
      'video_analyses_format_known', 'video_analyses_remarks_usable',
      /*
       * 0184 · the design map's rays. The kind, position, idea, colour, marker, length, palette, images and note are
       * NOT NULL (pinned above), so each is a bare total predicate. THE ONE WITH A REAL NULL CASE is the centre: a
       * ray names a character OR a scene, so both columns are nullable, and every arm of centre_whole says IS NULL or
       * IS NOT NULL about both before it compares the key's shape — a ray with neither, or with both, is FALSE, not
       * UNKNOWN. The palette refuses a NULL element first (array_to_string skips one); the images are judged by
       * app.design_map_images_valid, which CASEs on jsonb_typeof and compares with IS DISTINCT FROM. One refusal test
       * each below, and a test watching a whole ray of each kind be accepted.
       */
      'design_map_rays_centre_kind_valid', 'design_map_rays_centre_whole', 'design_map_rays_position_range',
      'design_map_rays_idea_usable', 'design_map_rays_colour_hex', 'design_map_rays_marker_valid',
      'design_map_rays_length_range', 'design_map_rays_palette_valid', 'design_map_rays_images_valid',
      'design_map_rays_note_bounded',
      /*
       * 0185 · sir's 7 December Leads pipeline. The NOT NULL title, client and stage each say IS NOT NULL first, so
       * none leans on a NOT NULL elsewhere; "value whole" is both IS NULL or both IS NOT NULL then the comparisons,
       * so a value with no currency (or a currency with no value) is FALSE, not UNKNOWN; the note and each contact
       * field open on IS NULL. One refusal test each below, and a test watching every NULL be accepted.
       */
      'pipeline_leads_title_usable', 'pipeline_leads_client_usable', 'pipeline_leads_stage_valid', 'pipeline_leads_value_whole',
      'pipeline_leads_note_usable', 'pipeline_leads_contact_usable',
      /*
       * 0186 · sir's Wish list, moved to a production's budget. The source key opens on IS NULL — every row a person
       * typed has none — and a non-NULL key must match its whole shape, so a key naming no kind or no id is FALSE.
       */
      'budget_misc_source_key_shape',
      /*
       * 0187 · sir's 7 December MOU drafts. Every NOT NULL column a CHECK reads says IS NOT NULL first, so none leans
       * on a NOT NULL elsewhere; "edit whole" decides edited, edited_by and edited_at in each arm, so an edited clause
       * with nobody named (or a drafted one naming somebody) is FALSE, not UNKNOWN. One refusal test each below.
       */
      'mou_drafts_kind_valid', 'mou_drafts_title_usable', 'mou_drafts_terms_object',
      'mou_clauses_key_valid', 'mou_clauses_position_valid', 'mou_clauses_heading_usable', 'mou_clauses_body_usable',
      'mou_clauses_edit_whole',
      /*
       * 0188 · sir's 10 December Video Analysis: names, scenes, frames and the wish list. Every NOT NULL column a CHECK
       * reads says IS NOT NULL first, so none leans on a NOT NULL elsewhere; the nullable speaker, look, era and remark
       * open on IS NULL. The garments go through app.video_frame_garments_valid, which CASEs on jsonb_typeof and
       * compares with IS DISTINCT FROM, so a missing or non-string field is FALSE, not UNKNOWN. "One thing" compares two
       * IS NULLs, both total. One refusal test each below, and a test watching every NULL be accepted.
       */
      'video_analysis_names_label_usable', 'video_analysis_names_name_usable',
      'video_analysis_scenes_start_range', 'video_analysis_scenes_title_usable',
      'video_analysis_frames_at_range', 'video_analysis_frames_speaker_usable', 'video_analysis_frames_look_range',
      'video_analysis_frames_garments_valid', 'video_analysis_frames_era_usable', 'video_analysis_frames_remark_usable',
      'video_analysis_wish_folders_name_usable', 'video_analysis_wish_items_one_thing',
      /*
       * 0189 · sir's 10 December Look studio. Every NOT NULL column a CHECK reads says IS NOT NULL first, so none
       * leans on a NOT NULL elsewhere. "lock whole" and "tryon whole" decide both columns with IS [NOT] NULL in each
       * arm before the key's shape is compared, so a lock with nobody named, or a try-on with no photo, is FALSE, not
       * UNKNOWN. "source whole" decides the NOT NULL source first in each arm. One refusal test each below.
       */
      'look_prompts_scene_key_shape', 'look_prompts_reference_usable', 'look_prompts_number_range', 'look_prompts_body_usable',
      'look_prompts_lock_whole', 'look_renders_source_whole', 'look_renders_prompt_usable', 'look_renders_tryon_whole',
      'look_board_items_variant_valid',
      /*
       * 0192 · payments, complete. Every column a CHECK reads says IS NOT NULL first, NOT NULL or not, so none leans on
       * a NOT NULL elsewhere; every nullable one opens on IS NULL as its own arm. The "whole" checks decide each column
       * with IS [NOT] NULL in every arm before comparing it. The commission CASEs on jsonb_typeof before it casts, so a
       * string is FALSE rather than a cast error. invoices_plan_valid is 0128's, recreated to let a non-plan invoice name
       * no plan: invoices_plan_or_item then refuses an invoice naming neither, or both. subscriptions_plan_valid and
       * orgs_plan_valid are 0128's too, recreated with Starter and IS NOT NULL first (audited above under 0128).
       * starter_free opens on the NOT NULL plan and decides status IS NOT NULL before comparing it. seats_range and
       * one_thing say IS NOT NULL for every column they read before the comparison or the sum.
       */
      'plan_catalogue_key_valid', 'plan_catalogue_name_usable', 'plan_catalogue_prices_valid', 'plan_catalogue_badge_usable',
      'plan_catalogue_position_valid', 'razorpay_plans_id_shape', 'razorpay_plans_cycle_valid', 'razorpay_plans_amount_valid',
      'subscriptions_billing_cycle_valid',
      'billing_extras_key_shape', 'billing_extras_kind_whole', 'billing_extras_name_usable', 'billing_extras_description_usable',
      'billing_extras_price_valid', 'billing_extras_badge_usable', 'billing_extras_position_valid',
      'payment_orders_purpose_valid', 'payment_orders_amount_valid', 'payment_orders_currency_inr', 'payment_orders_razorpay_ids_shape',
      'payment_orders_status_whole', 'payment_orders_method_shape', 'payment_orders_purpose_whole', 'payment_orders_subtotal_within',
      'payment_orders_payee_within', 'payment_orders_commission_range', 'payment_orders_reference_usable', 'payment_orders_payee_name_usable',
      'wallet_entries_kind_valid', 'wallet_entries_kind_whole', 'wallet_entries_credits_range', 'wallet_entries_note_usable',
      'org_addons_storage_range', 'org_addons_cycle_valid', 'org_addons_period_ordered', 'org_addons_seats_range', 'org_addons_one_thing',
      'subscriptions_starter_free',
      'invoices_plan_or_item', 'platform_settings_market_commission',
      'market_payouts_kind_valid', 'market_payouts_amount_valid', 'market_payouts_method_valid', 'market_payouts_reference_usable',
      'market_payouts_note_usable',
    ]);
    const live = await sql<{ conname: string }[]>`
      select conname from pg_constraint
      where contype = 'c' and connamespace = 'public'::regnamespace
      order by conname`;
    const unaudited = live.map((r) => r.conname).filter((n) => !AUDITED.has(n));
    expect(
      unaudited,
      'New CHECK constraint(s). Decide whether the expression can evaluate to '
      + 'NULL — a CHECK is satisfied by UNKNOWN, not only by TRUE — then add it '
      + 'to AUDITED with a test that watches it reject a row. See docs/parser-design.md §3.',
    ).toEqual([]);
  });
});

describe("sir's 7 December Send proposal (0182): the edited document's columns refuse their bad rows, by name", () => {
  let n = 0;
  /** A fresh production and its proposal row for each case: proposals are one per production. */
  const proposal = async (): Promise<string> => {
    n += 1;
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${`Editor rig ${n}`}) returning id`;
    const [pr] = await sql<{ id: string }[]>`insert into proposals (org_id, project_id, created_by) values (${ORG}, ${p?.id ?? ''}, ${userId}) returning id`;
    return pr?.id ?? '';
  };
  const pages = (value: unknown) => JSON.stringify(value);

  it('a title is words, up to 200 characters', async () => {
    const id = await proposal();
    await expectCheckViolation('proposals_title_usable', () => sql`update proposals set title = '  ' where id = ${id}`);
    await expectCheckViolation('proposals_title_usable', () => sql`update proposals set title = ${'x'.repeat(201)} where id = ${id}`);
  });

  it('a template is one of his twelve', async () => {
    const id = await proposal();
    await expectCheckViolation('proposals_template_known', () => sql`update proposals set template_key = 'sitcom' where id = ${id}`);
  });

  it('the pages are a list of 1 to 60 strings, and nothing else', async () => {
    const id = await proposal();
    const set = (v: string) => () => sql`update proposals set body_pages = ${v}::text::jsonb, body_saved_at = now() where id = ${id}`;
    await expectCheckViolation('proposals_body_pages_list', set(pages('<p>one page, not a list</p>')));
    await expectCheckViolation('proposals_body_pages_list', set(pages({ page: '<p>x</p>' })));
    await expectCheckViolation('proposals_body_pages_list', set(pages([])));
    await expectCheckViolation('proposals_body_pages_list', set(pages(['<p>a</p>', 7])));
    await expectCheckViolation('proposals_body_pages_list', set(pages(['<p>a</p>', null])));
    await expectCheckViolation('proposals_body_pages_list', set(pages(Array.from({ length: 61 }, () => '<p>x</p>'))));
    await expectCheckViolation('proposals_body_pages_list', set(pages(Array.from({ length: 12 }, () => 'x'.repeat(60000)))));
  });

  it('pages are saved with their time, and a time names pages', async () => {
    const id = await proposal();
    await expectCheckViolation('proposals_body_saved_whole', () => sql`update proposals set body_pages = ${pages(['<p>a</p>'])}::text::jsonb where id = ${id}`);
    await expectCheckViolation('proposals_body_saved_whole', () => sql`update proposals set body_saved_at = now() where id = ${id}`);
  });

  it('a watermark is one of his four marks', async () => {
    const id = await proposal();
    await expectCheckViolation('proposals_watermark_known', () => sql`update proposals set watermark = 'TOP SECRET' where id = ${id}`);
  });

  it('the signing checks name only his six items, and hold no NULL', async () => {
    const id = await proposal();
    await expectCheckViolation('proposals_signing_checks_known', () => sql`update proposals set signing_checks = ${sql.array(['parties', 'lunch'])} where id = ${id}`);
    await expectCheckViolation('proposals_signing_checks_known', () => sql`update proposals set signing_checks = array['gstin', null]::text[] where id = ${id}`);
  });

  it('every NULL the columns allow is accepted, and a whole document is accepted, so each refusal above is its CHECK', async () => {
    const id = await proposal();
    await expect(sql`update proposals set title = null, template_key = null, body_pages = null, body_saved_at = null, watermark = null where id = ${id}`).resolves.toBeDefined();
    await expect(sql`update proposals set title = 'Monsoon Letters · costume proposal', template_key = 'film',
      body_pages = ${pages(['<h1>Feature film proposal</h1>', '<h2>Terms</h2><p>x</p>'])}::text::jsonb, body_saved_at = now(),
      watermark = 'DRAFT', signing_checks = ${sql.array(['parties', 'deposit'])} where id = ${id}`).resolves.toBeDefined();
    const [row] = await sql<{ n: number }[]>`select jsonb_array_length(body_pages)::int as n from proposals where id = ${id}`;
    expect(row?.n).toBe(2);
  });
});

describe("sir's 7 December Video Analysis (0183): each column refuses its bad rows, by name", () => {
  /** A fresh analysis for each case: nothing but its org and who made it, every other column at its default. */
  const analysis = async (): Promise<string> => {
    const [r] = await sql<{ id: string }[]>`insert into video_analyses (org_id, created_by, updated_by) values (${ORG}, ${userId}, ${userId}) returning id`;
    return r?.id ?? '';
  };
  const answer = JSON.stringify({ result: { summary: 'x' }, by: { model: 'fake', at: '2026-12-09T00:00:00Z' } });

  it('a title is words, up to 200 characters', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_title_usable', () => sql`update video_analyses set title = '  ' where id = ${id}`);
    await expectCheckViolation('video_analyses_title_usable', () => sql`update video_analyses set title = ${'x'.repeat(201)} where id = ${id}`);
  });

  it('a source is none, a file or a YouTube video', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_source_kind_known', () => sql`update video_analyses set source_kind = 'vimeo' where id = ${id}`);
  });

  it('a YouTube id is eleven of its characters, never a link', async () => {
    const id = await analysis();
    for (const bad of ['short', 'https://youtu.be/abcdefghijk', 'abcdefghij!']) {
      await expectCheckViolation('video_analyses_youtube_id_shape', () => sql`update video_analyses set source_kind = 'youtube', youtube_id = ${bad} where id = ${id}`);
    }
  });

  it('a file is kept by its name only: words, no path, up to 255 characters', async () => {
    const id = await analysis();
    for (const bad of ['  ', 'clips/take-2.mp4', 'C:\\clips\\take-2.mp4', `${'x'.repeat(252)}.mp4`]) {
      await expectCheckViolation('video_analyses_file_name_usable', () => sql`update video_analyses set source_kind = 'file', file_name = ${bad} where id = ${id}`);
    }
  });

  it('the source kind and its id or name come together, and only the one', async () => {
    const id = await analysis();
    const set = (kind: string, yt: string | null, file: string | null) => () =>
      sql`update video_analyses set source_kind = ${kind}, youtube_id = ${yt}, file_name = ${file} where id = ${id}`;
    await expectCheckViolation('video_analyses_source_whole', set('youtube', null, null));
    await expectCheckViolation('video_analyses_source_whole', set('file', null, null));
    await expectCheckViolation('video_analyses_source_whole', set('none', 'abcdefghijk', null));
    await expectCheckViolation('video_analyses_source_whole', set('none', null, 'take-2.mp4'));
    await expectCheckViolation('video_analyses_source_whole', set('youtube', 'abcdefghijk', 'take-2.mp4'));
  });

  it('a transcript is at most 200,000 characters', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_transcript_size', () => sql`update video_analyses set transcript = ${'x'.repeat(200_001)} where id = ${id}`);
  });

  it.each(['analysis', 'speakers', 'garments'] as const)('%s is an object holding its result and who wrote it, and nothing else', async (column) => {
    const id = await analysis();
    const name = `video_analyses_${column}_shape`;
    const set = (v: string) => () => sql`update video_analyses set ${sql(column)} = ${v}::text::jsonb where id = ${id}`;
    await expectCheckViolation(name, set('[]'));
    await expectCheckViolation(name, set('"the answer"'));
    await expectCheckViolation(name, set(JSON.stringify({ result: { summary: 'x' } })));
    await expectCheckViolation(name, set(JSON.stringify({ by: { model: 'fake' } })));
    await expectCheckViolation(name, set(JSON.stringify({ result: ['x'], by: { model: 'fake' } })));
    await expectCheckViolation(name, set(JSON.stringify({ result: { summary: 'x'.repeat(200_000) }, by: { model: 'fake' } })));
  });

  it('a script is words, up to 100,000 characters', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_script_usable', () => sql`update video_analyses set script = '  ' where id = ${id}`);
    await expectCheckViolation('video_analyses_script_usable', () => sql`update video_analyses set script = ${'x'.repeat(100_001)} where id = ${id}`);
  });

  it('who wrote the script names the model, when, and whether it was edited', async () => {
    const id = await analysis();
    const set = (v: string) => () => sql`update video_analyses set script = 'INT. ROOM - NIGHT', script_by = ${v}::text::jsonb where id = ${id}`;
    await expectCheckViolation('video_analyses_script_by_shape', set('[]'));
    await expectCheckViolation('video_analyses_script_by_shape', set(JSON.stringify({ model: 'fake', at: '2026-12-09T00:00:00Z' })));
    await expectCheckViolation('video_analyses_script_by_shape', set(JSON.stringify({ model: 7, at: '2026-12-09T00:00:00Z', edited: false })));
    await expectCheckViolation('video_analyses_script_by_shape', set(JSON.stringify({ model: 'fake', at: '2026-12-09T00:00:00Z', edited: 'no' })));
  });

  it('there is no author of a script that is not there', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_script_by_needs_script', () => sql`update video_analyses set script = null,
      script_by = ${JSON.stringify({ model: 'fake', at: '2026-12-09T00:00:00Z', edited: false })}::text::jsonb where id = ${id}`);
  });

  it('a format is one of his nine', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_format_known', () => sql`update video_analyses set format = 'Sitcom' where id = ${id}`);
  });

  it('remarks are words, up to 4,000 characters', async () => {
    const id = await analysis();
    await expectCheckViolation('video_analyses_remarks_usable', () => sql`update video_analyses set remarks = '  ' where id = ${id}`);
    await expectCheckViolation('video_analyses_remarks_usable', () => sql`update video_analyses set remarks = ${'x'.repeat(4001)} where id = ${id}`);
  });

  it('every NULL the columns allow is accepted, and a whole analysis is accepted, so each refusal above is its CHECK', async () => {
    const id = await analysis();
    await expect(sql`update video_analyses set title = null, youtube_id = null, file_name = null, analysis = null, speakers = null,
      garments = null, script = null, script_by = null, remarks = null, source_kind = 'none', transcript = '' where id = ${id}`).resolves.toBeDefined();
    await expect(sql`update video_analyses set title = 'Costume test, act two', source_kind = 'youtube', youtube_id = 'abc_DEF-123',
      transcript = '[00:03] VESNA: The coat again.', analysis = ${answer}::text::jsonb, speakers = ${answer}::text::jsonb,
      garments = ${answer}::text::jsonb, script = 'INT. ROOM - NIGHT',
      script_by = ${JSON.stringify({ model: 'fake', at: '2026-12-09T00:00:00Z', edited: true })}::text::jsonb,
      format = 'Short film', remarks = 'Keep it to two speakers.' where id = ${id}`).resolves.toBeDefined();
    await expect(sql`update video_analyses set source_kind = 'file', youtube_id = null, file_name = 'take-2.mp4' where id = ${id}`).resolves.toBeDefined();
    const [row] = await sql<{ kind: string; file: string | null }[]>`select source_kind as kind, file_name as file from video_analyses where id = ${id}`;
    expect(row).toEqual({ kind: 'file', file: 'take-2.mp4' });
  });
});

describe("sir's 7 December Leads pipeline (0185): a lead refuses its bad rows, by name", () => {
  /** A whole lead, as the API writes one; each case changes one thing. */
  const lead = (over: Record<string, unknown> = {}) => () => sql`insert into pipeline_leads ${sql({
    org_id: ORG, title: 'Feature film · period costumes', client: 'Northlight Films', value_minor: 45000000, currency: 'INR',
    stage: 'new', stage_changed_at: new Date(), note: null, contact_name: null, contact_phone: null, contact_email: null,
    created_by: userId, ...over,
  } as Record<string, string>)}`;

  it('a title and a client are words, up to 120 characters', async () => {
    await expectCheckViolation('pipeline_leads_title_usable', lead({ title: '   ' }));
    await expectCheckViolation('pipeline_leads_title_usable', lead({ title: 'x'.repeat(121) }));
    await expectCheckViolation('pipeline_leads_client_usable', lead({ client: '' }));
    await expectCheckViolation('pipeline_leads_client_usable', lead({ client: 'y'.repeat(121) }));
  });

  it('a stage is one of his four columns, or lost', async () => {
    await expectCheckViolation('pipeline_leads_stage_valid', lead({ stage: 'negotiation' }));
    await expectCheckViolation('pipeline_leads_stage_valid', lead({ stage: 'Won' }));
  });

  it('a value is money in a currency: never one without the other, never negative, never an odd currency', async () => {
    await expectCheckViolation('pipeline_leads_value_whole', lead({ currency: null }));
    await expectCheckViolation('pipeline_leads_value_whole', lead({ value_minor: null }));
    await expectCheckViolation('pipeline_leads_value_whole', lead({ value_minor: -1 }));
    await expectCheckViolation('pipeline_leads_value_whole', lead({ currency: 'inr' }));
    await expectCheckViolation('pipeline_leads_value_whole', lead({ value_minor: 100000000000001 }));
  });

  it('a note and the contact fields are words, a phone is digits, an email has its @', async () => {
    await expectCheckViolation('pipeline_leads_note_usable', lead({ note: '  ' }));
    await expectCheckViolation('pipeline_leads_note_usable', lead({ note: 'n'.repeat(2001) }));
    await expectCheckViolation('pipeline_leads_contact_usable', lead({ contact_name: ' ' }));
    await expectCheckViolation('pipeline_leads_contact_usable', lead({ contact_phone: 'call me' }));
    await expectCheckViolation('pipeline_leads_contact_usable', lead({ contact_email: 'producer.northlight' }));
  });

  it('every NULL the columns allow is accepted, and a whole lead is accepted, so each refusal above is its CHECK', async () => {
    await expect(lead({ value_minor: null, currency: null })()).resolves.toBeDefined();
    await expect(lead({ stage: 'won', note: 'Asked for two looks per character', contact_name: 'Asha Rao', contact_phone: '+91 98765 43210',
      contact_email: 'asha@northlight.example' })()).resolves.toBeDefined();
    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from pipeline_leads where org_id = ${ORG}`;
    expect(row?.n).toBe(2);
  });
});

describe("sir's 7 December Wish list, moved to a budget (0186): the item a budget row came from", () => {
  const ITEM = '5f0c8c1e-7a2b-4c3d-9e8f-0a1b2c3d4e5f';
  const row = (sourceKey: string | null, description = 'Banarasi silk, six metres') => () => sql`
    insert into budget_misc (org_id, project_id, month, category, description, vendor, amount_minor, currency, created_by, source_key)
    values (${ORG}, ${projectId}, 1, 'other', ${description}, 'Weavers Row', 1250000, 'INR', ${userId}, ${sourceKey})`;

  it('a source key names one of the four product kinds and the thing\'s own id, whole', async () => {
    await expectCheckViolation('budget_misc_source_key_shape', row(''));
    await expectCheckViolation('budget_misc_source_key_shape', row(`wish:board:${ITEM}`));
    await expectCheckViolation('budget_misc_source_key_shape', row(`wish:listing:${ITEM.toUpperCase()}`));
    await expectCheckViolation('budget_misc_source_key_shape', row(`wish:listing:${ITEM} `));
    await expectCheckViolation('budget_misc_source_key_shape', row('wish:shop_product:not-an-id'));
    await expectCheckViolation('budget_misc_source_key_shape', row(`listing:${ITEM}`));
  });

  it('a typed row has no key, and a moved row is accepted, so each refusal above is its CHECK', async () => {
    await expect(row(null)()).resolves.toBeDefined();
    await expect(row(null)()).resolves.toBeDefined();
    await expect(row(`wish:design_product:${ITEM}`)()).resolves.toBeDefined();
  });

  it('the same item moved to the same production twice is refused by the index, by name', async () => {
    await expect(row(`wish:public_listing:${ITEM}`)()).resolves.toBeDefined();
    let caught: unknown;
    try { await row(`wish:public_listing:${ITEM}`, 'Banarasi silk, moved again')(); } catch (e) { caught = e; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'the second move was ACCEPTED').toBe('23505');
    expect(e?.constraint_name).toBe('budget_misc_source_once');
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from budget_misc where source_key = ${`wish:public_listing:${ITEM}`}`;
    expect(n?.n).toBe(1);
  });
});

describe("sir's 7 December MOU (0187): a draft and its clauses refuse their bad rows, by name", () => {
  const draft = (over: Record<string, unknown> = {}) => () => sql`insert into mou_drafts ${sql({
    org_id: ORG, kind: 'designer_house', title: 'Monsoon Letters · costume design', terms: sql.json({ partyA: 'Saffron Lane Studio' }),
    created_by: userId, ...over,
  } as Record<string, string>)} returning id`;
  const draftId = async (): Promise<string> => ((await draft()()) as unknown as { id: string }[])[0]?.id ?? '';
  const clause = (draft: string, over: Record<string, unknown> = {}) => () => sql`insert into mou_clauses ${sql({
    org_id: ORG, draft_id: draft, key: 'parties', position: 0, heading: 'Parties', body: 'This memorandum is made between the two parties.',
    edited: false, edited_by: null, edited_at: null, ...over,
  } as Record<string, string>)}`;

  it('a draft is one of his three agreements, has a title, and keeps its terms as one object', async () => {
    await expectCheckViolation('mou_drafts_kind_valid', draft({ kind: 'employment' }));
    await expectCheckViolation('mou_drafts_title_usable', draft({ title: '  ' }));
    await expectCheckViolation('mou_drafts_title_usable', draft({ title: 't'.repeat(161) }));
    await expectCheckViolation('mou_drafts_terms_object', draft({ terms: sql.json(['fee']) }));
    await expectCheckViolation('mou_drafts_terms_object', draft({ terms: sql.json('fee') }));
  });

  it('a clause is one of his five, in one of five places, with a heading and words', async () => {
    const id = await draftId();
    await expectCheckViolation('mou_clauses_key_valid', clause(id, { key: 'termination' }));
    await expectCheckViolation('mou_clauses_position_valid', clause(id, { position: 5 }));
    await expectCheckViolation('mou_clauses_position_valid', clause(id, { position: -1 }));
    await expectCheckViolation('mou_clauses_heading_usable', clause(id, { heading: '' }));
    await expectCheckViolation('mou_clauses_body_usable', clause(id, { body: '   ' }));
    await expectCheckViolation('mou_clauses_body_usable', clause(id, { body: 'b'.repeat(6001) }));
  });

  it('an edited clause names who and when; a drafted one names nobody', async () => {
    const id = await draftId();
    await expectCheckViolation('mou_clauses_edit_whole', clause(id, { edited: true }));
    await expectCheckViolation('mou_clauses_edit_whole', clause(id, { edited: true, edited_by: userId }));
    await expectCheckViolation('mou_clauses_edit_whole', clause(id, { edited: false, edited_by: userId, edited_at: new Date() }));
    await expectCheckViolation('mou_clauses_edit_whole', clause(id, { edited: false, edited_at: new Date() }));
  });

  it('a whole draft, a drafted clause and an edited one are accepted, so each refusal above is its CHECK', async () => {
    const id = await draftId();
    await expect(clause(id)()).resolves.toBeDefined();
    await expect(clause(id, { key: 'fee', position: 2, heading: 'Fee and payment', body: 'The fee is paid in two parts.',
      edited: true, edited_by: userId, edited_at: new Date() })()).resolves.toBeDefined();
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from mou_clauses where draft_id = ${id}`;
    expect(n?.n).toBe(2);
  });
});

describe("sir's 10 December Video Analysis (0188): names, scenes, frames and the wish list refuse their bad rows, by name", () => {
  let n = 0;
  const analysis = async (): Promise<string> => {
    const [r] = await sql<{ id: string }[]>`insert into video_analyses (org_id, created_by, updated_by) values (${ORG}, ${userId}, ${userId}) returning id`;
    return r?.id ?? '';
  };
  const picture = async (): Promise<string> => {
    n += 1;
    const sha = n.toString(16).padStart(64, 'a');
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/projects/org/${sha}`}, ${sha}, 10, 'image/jpeg', 'frame.jpg', ${userId}) returning id`;
    return f?.id ?? '';
  };
  const frame = (a: string, file: string, over: Record<string, unknown> = {}) => () => sql`insert into video_analysis_frames ${sql({
    org_id: ORG, analysis_id: a, file_id: file, at_ms: 12_000, created_by: userId, ...over,
  } as Record<string, string>)} returning id`;
  const garments = (value: unknown) => sql.json(value as never);

  it('a name is given to a label, both words, up to 40 and 80 characters', async () => {
    const a = await analysis();
    const name = (label: string, value: string) => () => sql`insert into video_analysis_names (analysis_id, org_id, label, name, updated_by)
      values (${a}, ${ORG}, ${label}, ${value}, ${userId})`;
    await expectCheckViolation('video_analysis_names_label_usable', name('  ', 'Vesna'));
    await expectCheckViolation('video_analysis_names_label_usable', name('L'.repeat(41), 'Vesna'));
    await expectCheckViolation('video_analysis_names_name_usable', name('SPEAKER 01', ' '));
    await expectCheckViolation('video_analysis_names_name_usable', name('SPEAKER 01', 'n'.repeat(81)));
    await expect(name('SPEAKER 01', 'Vesna')()).resolves.toBeDefined();
  });

  it('a scene starts inside a day of video and has a title', async () => {
    const a = await analysis();
    const scene = (start: number, title: string) => () => sql`insert into video_analysis_scenes (org_id, analysis_id, start_ms, title, created_by)
      values (${ORG}, ${a}, ${start}, ${title}, ${userId})`;
    await expectCheckViolation('video_analysis_scenes_start_range', scene(-1, 'Market'));
    await expectCheckViolation('video_analysis_scenes_start_range', scene(86_400_001, 'Market'));
    await expectCheckViolation('video_analysis_scenes_title_usable', scene(0, '   '));
    await expectCheckViolation('video_analysis_scenes_title_usable', scene(0, 't'.repeat(121)));
    await expect(scene(0, 'Market')()).resolves.toBeDefined();
  });

  it('a frame is inside a day of video; its speaker, look, era and remark are words or nothing', async () => {
    const a = await analysis();
    const f = await picture();
    await expectCheckViolation('video_analysis_frames_at_range', frame(a, f, { at_ms: -5 }));
    await expectCheckViolation('video_analysis_frames_speaker_usable', frame(a, f, { speaker_label: ' ' }));
    await expectCheckViolation('video_analysis_frames_speaker_usable', frame(a, f, { speaker_label: 's'.repeat(41) }));
    await expectCheckViolation('video_analysis_frames_look_range', frame(a, f, { look: 0 }));
    await expectCheckViolation('video_analysis_frames_look_range', frame(a, f, { look: 13 }));
    await expectCheckViolation('video_analysis_frames_era_usable', frame(a, f, { era: '' }));
    await expectCheckViolation('video_analysis_frames_remark_usable', frame(a, f, { remark: '  ' }));
    await expectCheckViolation('video_analysis_frames_remark_usable', frame(a, f, { remark: 'r'.repeat(1001) }));
  });

  it('garments are a list of up to twelve of his five categories, every other field a word of up to 40 characters', async () => {
    const a = await analysis();
    const f = await picture();
    const bad = (value: unknown) => expectCheckViolation('video_analysis_frames_garments_valid', frame(a, f, { garments: garments(value) }));
    await bad({ category: 'Top' });
    await bad(['Top']);
    await bad([{ type: 'coat' }]);
    await bad([{ category: 'Hat' }]);
    await bad([{ category: 'Top', type: '' }]);
    await bad([{ category: 'Top', colour: 7 }]);
    await bad([{ category: 'Top', colour: 'c'.repeat(41) }]);
    await bad([{ category: 'Top', sleeve: 'long' }]);
    await bad(Array.from({ length: 13 }, () => ({ category: 'Accessory' })));
  });

  it('a wish-list folder has a name; an item is a scene or a frame, never both and never neither', async () => {
    const a = await analysis();
    await expectCheckViolation('video_analysis_wish_folders_name_usable', () => sql`insert into video_analysis_wish_folders (org_id, analysis_id, name, created_by)
      values (${ORG}, ${a}, ${'  '}, ${userId})`);
    const [folder] = await sql<{ id: string }[]>`insert into video_analysis_wish_folders (org_id, analysis_id, name, created_by)
      values (${ORG}, ${a}, 'Favourites', ${userId}) returning id`;
    const [scene] = await sql<{ id: string }[]>`insert into video_analysis_scenes (org_id, analysis_id, start_ms, title, created_by)
      values (${ORG}, ${a}, 0, 'Market', ${userId}) returning id`;
    const [fr] = (await frame(a, await picture())()) as unknown as { id: string }[];
    const item = (s: string | null, f: string | null) => () => sql`insert into video_analysis_wish_items (org_id, analysis_id, folder_id, scene_id, frame_id, created_by)
      values (${ORG}, ${a}, ${folder?.id ?? ''}, ${s}, ${f}, ${userId})`;
    await expectCheckViolation('video_analysis_wish_items_one_thing', item(null, null));
    await expectCheckViolation('video_analysis_wish_items_one_thing', item(scene?.id ?? '', fr?.id ?? ''));
    await expect(item(scene?.id ?? '', null)()).resolves.toBeDefined();
    await expect(item(null, fr?.id ?? '')()).resolves.toBeDefined();
  });

  it('a wish item cannot name another analysis\'s scene: the composite key refuses it, by name', async () => {
    const a = await analysis();
    const b = await analysis();
    const [folder] = await sql<{ id: string }[]>`insert into video_analysis_wish_folders (org_id, analysis_id, name, created_by)
      values (${ORG}, ${a}, 'Favourites', ${userId}) returning id`;
    const [theirs] = await sql<{ id: string }[]>`insert into video_analysis_scenes (org_id, analysis_id, start_ms, title, created_by)
      values (${ORG}, ${b}, 0, 'Not this one', ${userId}) returning id`;
    let caught: unknown;
    try {
      await sql`insert into video_analysis_wish_items (org_id, analysis_id, folder_id, scene_id, created_by)
        values (${ORG}, ${a}, ${folder?.id ?? ''}, ${theirs?.id ?? ''}, ${userId})`;
    } catch (e) { caught = e; }
    const e = caught as { code?: string; constraint_name?: string } | undefined;
    expect(e?.code, 'a scene of another analysis was ACCEPTED').toBe('23503');
    expect(e?.constraint_name).toBe('video_analysis_wish_items_scene_fk');
  });

  it('a whole frame with every field, and one with every NULL, are accepted, so each refusal above is its CHECK', async () => {
    const a = await analysis();
    await expect(frame(a, await picture())()).resolves.toBeDefined();
    await expect(frame(a, await picture(), {
      speaker_label: 'SPEAKER 01', look: 2, era: '1950s', remark: 'The coat reads too new.', pushed_at: new Date(),
      garments: garments([{ category: 'Outerwear', type: 'coat', colour: 'navy', pattern: 'plain', fabric: 'wool' }, { category: 'Footwear' }]),
    })()).resolves.toBeDefined();
    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from video_analysis_frames where analysis_id = ${a}`;
    expect(row?.n).toBe(2);
  });
});

describe("sir's 10 December Look studio (0189): a prompt, its look and a folder item refuse their bad rows, by name", () => {
  const KEY = `p:${'a'.repeat(32)}`;
  let number = 0;
  const prompt = (over: Record<string, unknown> = {}) => () => {
    number += 1;
    return sql`insert into look_prompts ${sql({
      org_id: ORG, project_id: projectId, scene_key: KEY, character_id: characterId, reference_label: 'costume 1 of 2',
      look_number: number, body: 'A costume reference: a wool overcoat over a grey knit, plain white background.', edited: false,
      locked_at: null, locked_by: null, created_by: userId, ...over,
    } as Record<string, string>)} returning id`;
  };
  const promptId = async (): Promise<string> => ((await prompt()()) as unknown as { id: string }[])[0]?.id ?? '';
  const fileId = async (): Promise<string> => {
    const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, ${projectId}, 'picture', ${`orgs/${ORG}/projects/${projectId}/${'b'.repeat(64)}`}, ${'b'.repeat(64)}, 10, 'image/png', 'look.png', ${userId}) returning id`;
    return f?.id ?? '';
  };
  const render = (prompt: string, file: string, over: Record<string, unknown> = {}) => () => sql`insert into look_renders ${sql({
    org_id: ORG, project_id: projectId, prompt_id: prompt, file_id: file, source: 'sample_art', generation_id: null,
    prompt: 'A costume reference, plain white background.', tryon_photo_key: null, tried_on_at: null, created_by: userId, ...over,
  } as Record<string, string>)} returning id`;
  const PHOTO = `orgs/${ORG}/projects/${'c'.repeat(8)}-cccc-4ccc-8ccc-${'c'.repeat(12)}/${'d'.repeat(64)}`;

  it('a prompt names its scene by a derived key, has a reference, a look number from 1 to 99 and words', async () => {
    await expectCheckViolation('look_prompts_scene_key_shape', prompt({ scene_key: sceneId }));
    await expectCheckViolation('look_prompts_scene_key_shape', prompt({ scene_key: 'p:short' }));
    await expectCheckViolation('look_prompts_reference_usable', prompt({ reference_label: '  ' }));
    await expectCheckViolation('look_prompts_reference_usable', prompt({ reference_label: 'r'.repeat(201) }));
    await expectCheckViolation('look_prompts_number_range', prompt({ look_number: 0 }));
    await expectCheckViolation('look_prompts_number_range', prompt({ look_number: 100 }));
    await expectCheckViolation('look_prompts_body_usable', prompt({ body: '   ' }));
    await expectCheckViolation('look_prompts_body_usable', prompt({ body: 'b'.repeat(4001) }));
  });

  it('a locked prompt names who and when; a prompt in review names neither', async () => {
    await expectCheckViolation('look_prompts_lock_whole', prompt({ locked_at: new Date() }));
    await expectCheckViolation('look_prompts_lock_whole', prompt({ locked_by: userId }));
  });

  it('a look is the image service’s with its receipt, or the sample’s with none, keeps the words sent, and a try-on keeps its photo', async () => {
    const file = await fileId();
    await expectCheckViolation('look_renders_source_whole', render(await promptId(), file, { source: 'image_service' }));
    await expectCheckViolation('look_renders_source_whole', render(await promptId(), file, { source: 'painted' }));
    await expectCheckViolation('look_renders_prompt_usable', render(await promptId(), file, { prompt: ' ' }));
    await expectCheckViolation('look_renders_tryon_whole', render(await promptId(), file, { tried_on_at: new Date() }));
    await expectCheckViolation('look_renders_tryon_whole', render(await promptId(), file, { tryon_photo_key: PHOTO }));
    await expectCheckViolation('look_renders_tryon_whole', render(await promptId(), file, { tryon_photo_key: 'somewhere/else.png', tried_on_at: new Date() }));
  });

  it('a folder item is the look or the look tried on', async () => {
    const [r] = (await render(await promptId(), await fileId())()) as unknown as { id: string }[];
    await expectCheckViolation('look_board_items_variant_valid', () => sql`insert into look_board_items (org_id, project_id, render_id, variant, added_by)
      values (${ORG}, ${projectId}, ${r?.id ?? ''}, 'poster', ${userId})`);
  });

  it('a whole prompt, a locked one, a sample look tried on and a folder item are accepted, so each refusal above is its CHECK', async () => {
    await expect(prompt({ locked_at: new Date(), locked_by: userId, edited: true })()).resolves.toBeDefined();
    const [r] = (await render(await promptId(), await fileId(), { tryon_photo_key: PHOTO, tried_on_at: new Date() })()) as unknown as { id: string }[];
    await expect(sql`insert into look_board_items (org_id, project_id, render_id, variant, added_by)
      values (${ORG}, ${projectId}, ${r?.id ?? ''}, 'box', ${userId})`).resolves.toBeDefined();
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from look_board_items where render_id = ${r?.id ?? ''}`;
    expect(n?.n).toBe(1);
  });
});

describe('payments, complete (0192): plans, add-ons, one-off payments, the wallet and payouts refuse their bad rows, by name', () => {
  let n = 0;
  const next = (): number => { n += 1; return n; };
  const row = (table: string, values: Record<string, unknown>) => () => sql`insert into ${sql(table)} ${sql(values as Record<string, string>)} returning *`;
  const catalogue = (over: Record<string, unknown> = {}) => row('plan_catalogue', {
    key: 'plus', name: `Plan ${next()}`, monthly_minor: 149900, yearly_minor: 1499000, offered: true, badge: null, position: 5, ...over,
  });
  const razorpayPlan = (over: Record<string, unknown> = {}) => row('razorpay_plans', {
    razorpay_plan_id: `plan_Constraint${next()}`, plan: 'plus', cycle: 'yearly', amount_minor: 1768820 + next(), ...over,
  });
  const extra = (over: Record<string, unknown> = {}) => row('billing_extras', {
    key: `extra_${next()}`, kind: 'addon', name: '+5 GB', description: null, price_minor: 9900, storage_gb: 5, credits: null,
    badge: null, offered: true, position: 50, ...over,
  });
  const credits = (): Record<string, unknown> => ({
    org_id: ORG, user_id: userId, purpose: 'credits', amount_minor: 58882, subtotal_minor: 49900, currency: 'INR',
    razorpay_order_id: `order_Constraint${next()}`, status: 'created', credits: 50,
  });
  const cmsOrder = async (): Promise<string> => (await sql<{ id: string }[]>`
    insert into cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, deliver_to)
    values (${ORG}, ${userId}, 'Asha Rao', 'marketplace', ${sql.json([{ name: 'Brocade lehenga', qty: 1, priceMinor: 450000 }])}, 450000, 'upi', '12 Hill Road')
    returning id`)[0]?.id ?? '';
  const marketplace = (order: string): Record<string, unknown> => ({
    org_id: ORG, user_id: userId, purpose: 'marketplace', amount_minor: 450000, currency: 'INR', razorpay_order_id: `order_Constraint${next()}`,
    status: 'created', cms_order_id: order, listing_id: crypto.randomUUID(), reference: 'OR-2001', payee_org_id: crypto.randomUUID(),
    payee_name: 'Lending Studio', payee_minor: 450000, commission_bps: 0,
  });
  const rental = (): Record<string, unknown> => ({
    org_id: ORG, user_id: userId, purpose: 'rental', amount_minor: 900000, currency: 'INR', razorpay_order_id: `order_Constraint${next()}`,
    status: 'created', booking_id: crypto.randomUUID(), listing_id: crypto.randomUUID(), reference: 'BK-1001', payee_org_id: crypto.randomUUID(),
    payee_name: 'Lending Studio', payee_minor: 300000, held_minor: 500000, commission_bps: 1000,
  });
  const payment = (over: Record<string, unknown> = {}) => row('payment_orders', { ...credits(), ...over });
  const paidCredits = async (): Promise<string> => ((await payment()()) as unknown as { id: string }[])[0]?.id ?? '';
  const paidRental = async (): Promise<string> => ((await row('payment_orders', {
    ...rental(), status: 'paid', razorpay_payment_id: `pay_Constraint${next()}`, paid_at: new Date(), payment_method: 'upi',
  })()) as unknown as { id: string }[])[0]?.id ?? '';
  const wallet = (order: string | null, over: Record<string, unknown> = {}) => row('wallet_entries', {
    org_id: ORG, kind: 'topup', credits: 50, payment_order_id: order, note: null, created_by: userId, ...over,
  });
  const addon = (order: string, over: Record<string, unknown> = {}) => row('org_addons', {
    org_id: ORG, extra_key: 'storage_10', storage_gb: 10, seats: 0, viewers: 0, cycle: 'monthly', starts_at: new Date('2026-12-01T00:00:00Z'),
    ends_at: new Date('2027-01-01T00:00:00Z'), payment_order_id: order, ...over,
  });
  const payout = (order: string, over: Record<string, unknown> = {}) => row('market_payouts', {
    payment_order_id: order, kind: 'earning', payee_org_id: crypto.randomUUID(), amount_minor: 1000, method: 'bank_transfer',
    reference: null, paid_on: '2026-12-10', note: null, recorded_by: userId, ...over,
  });

  it('a plan in the catalogue is one of the three paid plans, with a name, prices in range, a short badge and a position', async () => {
    await expectCheckViolation('plan_catalogue_key_valid', catalogue({ key: 'starter' }));
    await expectCheckViolation('plan_catalogue_name_usable', () => sql`update plan_catalogue set name = '   ' where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_name_usable', () => sql`update plan_catalogue set name = ' Studio' where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_name_usable', () => sql`update plan_catalogue set name = ${'n'.repeat(41)} where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_prices_valid', () => sql`update plan_catalogue set monthly_minor = 99 where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_prices_valid', () => sql`update plan_catalogue set yearly_minor = 1000000001 where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_badge_usable', () => sql`update plan_catalogue set badge = ' ' where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_badge_usable', () => sql`update plan_catalogue set badge = ${'b'.repeat(31)} where key = 'plus'`);
    await expectCheckViolation('plan_catalogue_position_valid', () => sql`update plan_catalogue set position = 100 where key = 'plus'`);
  });

  it('the catalogue is seeded from sir’s 10 December file, and its names are what app.plan_name prints', async () => {
    const rows = await sql<{ key: string; name: string; monthly_minor: string; yearly_minor: string; offered: boolean }[]>`
      select key, name, monthly_minor, yearly_minor, offered from plan_catalogue order by position`;
    expect(rows.map((r) => [r.key, r.name, Number(r.monthly_minor), Number(r.yearly_minor), r.offered])).toEqual([
      ['plus', 'Studio', 149900, 1499000, true], ['gold', 'Gold', 299900, 2999000, false], ['platinum', 'Production House', 799900, 7999000, true],
    ]);
    const [names] = await sql<{ plus: string; enterprise: string; student: string; starter: string }[]>`
      select app.plan_name('plus') as plus, app.plan_name('enterprise') as enterprise, app.cms_plan_name('student') as student, app.plan_name('starter') as starter`;
    expect(names).toEqual({ plus: 'Studio', enterprise: 'Enterprise', student: 'Student', starter: 'Starter' });
    // His price list's seats: SEAT=299 and VIEWER=99 a month.
    const seats = await sql<{ key: string; kind: string; price_minor: string }[]>`
      select key, kind, price_minor::text from billing_extras where kind in ('seat', 'viewer') and key in ('designer_seat', 'viewer_seat') order by key`;
    expect(seats.map((r) => [r.key, r.kind, Number(r.price_minor)])).toEqual([['designer_seat', 'seat', 29900], ['viewer_seat', 'viewer', 9900]]);
  });

  it('a Razorpay plan has a Razorpay id, a cycle and an amount in range', async () => {
    await expectCheckViolation('razorpay_plans_id_shape', razorpayPlan({ razorpay_plan_id: 'plus-yearly' }));
    await expectCheckViolation('razorpay_plans_cycle_valid', razorpayPlan({ cycle: 'weekly' }));
    await expectCheckViolation('razorpay_plans_amount_valid', razorpayPlan({ amount_minor: 99 }));
  });

  it('a subscription is monthly or yearly, or not yet either', async () => {
    await expectCheckViolation('subscriptions_billing_cycle_valid', () => sql`update subscriptions set billing_cycle = 'weekly' where org_id = ${ORG}`);
  });

  it('Starter is a plan, free: never a trial, never a cycle, never a status but active; orgs.plan follows it', async () => {
    const sub = (over: Record<string, unknown>) => () => sql`update subscriptions set ${sql(over as Record<string, string>)} where org_id = ${ORG}`;
    const [before] = await sql<{ plan: string; status: string; trial_ends_at: Date | null; billing_cycle: string | null }[]>`
      select plan, status, trial_ends_at, billing_cycle from subscriptions where org_id = ${ORG}`;
    await expectCheckViolation('subscriptions_starter_free', sub({ plan: 'starter', status: 'trialing', trial_ends_at: new Date(Date.now() + 86_400_000) }));
    await expectCheckViolation('subscriptions_starter_free', sub({ plan: 'starter', status: 'active', trial_ends_at: null, billing_cycle: 'monthly' }));
    await expectCheckViolation('subscriptions_starter_free', sub({ plan: 'starter', status: 'past_due', trial_ends_at: null, billing_cycle: null }));
    await expectCheckViolation('subscriptions_starter_free', sub({ plan: 'starter', status: 'read_only', trial_ends_at: null, billing_cycle: null }));
    await expectCheckViolation('subscriptions_plan_valid', sub({ plan: 'free' }));
    await expectCheckViolation('orgs_plan_valid', () => sql`update orgs set plan = 'free' where id = ${ORG}`);
    await sub({ plan: 'starter', status: 'active', trial_ends_at: null, billing_cycle: null, custom_limits: null, scheduled_plan: null })();
    const [mirrored] = await sql<{ plan: string; name: string }[]>`select o.plan, app.plan_name(o.plan) as name from orgs o where o.id = ${ORG}`;
    expect(mirrored).toEqual({ plan: 'starter', name: 'Starter' });
    await sub({ plan: before?.plan ?? 'plus', status: before?.status ?? 'trialing', trial_ends_at: before?.trial_ends_at ?? null, billing_cycle: before?.billing_cycle ?? null })();
  });

  it('an add-on is space and nothing else, a pack is credits and nothing else, a seat is neither, and each has words, a price and a place', async () => {
    await expectCheckViolation('billing_extras_key_shape', extra({ key: 'Storage 10' }));
    await expectCheckViolation('billing_extras_kind_whole', extra({ kind: 'seat' }));
    await expectCheckViolation('billing_extras_kind_whole', extra({ kind: 'viewer', storage_gb: null, credits: 5 }));
    await expectCheckViolation('billing_extras_kind_whole', extra({ kind: 'guest', storage_gb: null }));
    await expect(extra({ kind: 'seat', storage_gb: null })()).resolves.toBeDefined();
    await expectCheckViolation('billing_extras_kind_whole', extra({ storage_gb: null }));
    await expectCheckViolation('billing_extras_kind_whole', extra({ credits: 10 }));
    await expectCheckViolation('billing_extras_kind_whole', extra({ kind: 'credits', storage_gb: null, credits: null }));
    await expectCheckViolation('billing_extras_kind_whole', extra({ kind: 'credits', credits: 10 }));
    await expectCheckViolation('billing_extras_name_usable', extra({ name: ' ' }));
    await expectCheckViolation('billing_extras_description_usable', extra({ description: '  ' }));
    await expectCheckViolation('billing_extras_price_valid', extra({ price_minor: 0 }));
    await expectCheckViolation('billing_extras_badge_usable', extra({ badge: '' }));
    await expectCheckViolation('billing_extras_position_valid', extra({ position: -1 }));
  });

  it('a one-off payment has a purpose, an amount in rupees, Razorpay’s ids and a status that agrees with them', async () => {
    await expectCheckViolation('payment_orders_purpose_valid', payment({ purpose: 'gift' }));
    await expectCheckViolation('payment_orders_amount_valid', payment({ amount_minor: 99, subtotal_minor: 50 }));
    await expectCheckViolation('payment_orders_currency_inr', payment({ currency: 'USD' }));
    await expectCheckViolation('payment_orders_razorpay_ids_shape', payment({ razorpay_order_id: 'rzp-1' }));
    await expectCheckViolation('payment_orders_razorpay_ids_shape', payment({ status: 'paid', razorpay_payment_id: 'payment-1', paid_at: new Date() }));
    // Paid, with nothing to say by which payment; waiting, with a method already named.
    await expectCheckViolation('payment_orders_status_whole', payment({ status: 'paid' }));
    await expectCheckViolation('payment_orders_status_whole', payment({ status: 'paid', razorpay_payment_id: 'pay_Constraint1' }));
    await expectCheckViolation('payment_orders_status_whole', payment({ payment_method: 'upi' }));
    await expectCheckViolation('payment_orders_status_whole', payment({ status: 'refunded' }));
    await expectCheckViolation('payment_orders_method_shape', payment({ status: 'paid', razorpay_payment_id: 'pay_Constraint2', paid_at: new Date(), payment_method: 'UPI!' }));
  });

  it('each purpose names what it pays for and nothing another purpose names', async () => {
    const order = await cmsOrder();
    await expectCheckViolation('payment_orders_purpose_whole', payment({ credits: null }));
    await expectCheckViolation('payment_orders_purpose_whole', payment({ subtotal_minor: null }));
    await expectCheckViolation('payment_orders_purpose_whole', payment({ extra_key: 'storage_10' }));
    await expectCheckViolation('payment_orders_purpose_whole', payment({ purpose: 'addon', credits: null, extra_key: 'storage_10' }));
    await expectCheckViolation('payment_orders_purpose_whole', payment({ purpose: 'addon', credits: null, extra_key: 'storage_10', cycle: 'weekly' }));
    await expectCheckViolation('payment_orders_purpose_whole', payment({ purpose: 'shop', credits: null, subtotal_minor: null }));
    await expectCheckViolation('payment_orders_purpose_whole', row('payment_orders', { ...marketplace(order), payee_org_id: null }));
    await expectCheckViolation('payment_orders_purpose_whole', row('payment_orders', { ...marketplace(order), reference: null }));
    await expectCheckViolation('payment_orders_purpose_whole', row('payment_orders', { ...rental(), held_minor: null }));
    await expectCheckViolation('payment_orders_purpose_whole', row('payment_orders', { ...rental(), cms_order_id: order }));
  });

  it('what is owed to others fits inside what was paid, and the GST on credits is never negative', async () => {
    const order = await cmsOrder();
    await expectCheckViolation('payment_orders_subtotal_within', payment({ subtotal_minor: 58883 }));
    await expectCheckViolation('payment_orders_subtotal_within', payment({ subtotal_minor: 0 }));
    await expectCheckViolation('payment_orders_payee_within', row('payment_orders', { ...marketplace(order), payee_minor: 450001 }));
    await expectCheckViolation('payment_orders_payee_within', row('payment_orders', { ...rental(), held_minor: 600001 }));
    await expectCheckViolation('payment_orders_payee_within', row('payment_orders', { ...rental(), payee_minor: -1 }));
    // A deposit with nothing owed beside it is not a whole record.
    await expectCheckViolation('payment_orders_payee_within', payment({ held_minor: 100 }));
    await expectCheckViolation('payment_orders_commission_range', row('payment_orders', { ...rental(), commission_bps: 10001 }));
    await expectCheckViolation('payment_orders_reference_usable', row('payment_orders', { ...rental(), reference: 'bk-1' }));
    await expectCheckViolation('payment_orders_payee_name_usable', row('payment_orders', { ...rental(), payee_name: ' ' }));
  });

  it('a wallet entry is a top-up from a payment or a spend that says what for, within range', async () => {
    const order = await paidCredits();
    await expectCheckViolation('wallet_entries_kind_valid', wallet(order, { kind: 'gift' }));
    await expectCheckViolation('wallet_entries_kind_whole', wallet(null));
    await expectCheckViolation('wallet_entries_kind_whole', wallet(order, { credits: -5 }));
    await expectCheckViolation('wallet_entries_kind_whole', wallet(null, { kind: 'spend', credits: 5, note: 'Five images' }));
    await expectCheckViolation('wallet_entries_kind_whole', wallet(null, { kind: 'spend', credits: -5 }));
    await expectCheckViolation('wallet_entries_kind_whole', wallet(order, { kind: 'spend', credits: -5, note: 'Five images' }));
    await expectCheckViolation('wallet_entries_credits_range', wallet(order, { credits: 1000001 }));
    await expectCheckViolation('wallet_entries_note_usable', wallet(null, { kind: 'spend', credits: -5, note: '  ' }));
  });

  it('an add-on bought is space, a designer seat or a viewer seat — one of them — for a month or a year that ends after it starts', async () => {
    const order = await paidCredits();
    // A negative space with a seat bought, so only the range is wrong (CHECKs run in name order: one_thing comes first).
    await expectCheckViolation('org_addons_storage_range', addon(order, { storage_gb: -1, seats: 1 }));
    await expectCheckViolation('org_addons_storage_range', addon(order, { storage_gb: 10001 }));
    await expectCheckViolation('org_addons_seats_range', addon(order, { storage_gb: 0, seats: -1, viewers: 1 }));
    await expectCheckViolation('org_addons_seats_range', addon(order, { storage_gb: 0, seats: 0, viewers: 1001 }));
    // Nothing bought, or two things at once.
    await expectCheckViolation('org_addons_one_thing', addon(order, { storage_gb: 0 }));
    await expectCheckViolation('org_addons_one_thing', addon(order, { seats: 1 }));
    await expectCheckViolation('org_addons_one_thing', addon(order, { storage_gb: 0, seats: 1, viewers: 1 }));
    await expectCheckViolation('org_addons_cycle_valid', addon(order, { cycle: 'weekly' }));
    await expectCheckViolation('org_addons_period_ordered', addon(order, { ends_at: new Date('2026-12-01T00:00:00Z') }));
  });

  it('an invoice names its plan or its item: neither, or both, is refused', async () => {
    const invoice = (over: Record<string, unknown>) => row('invoices', {
      org_id: ORG, number: `CAI/2026-27/9${String(next()).padStart(3, '0')}`, plan: 'plus', item: null,
      period_start: new Date('2026-11-01T00:00:00Z'), period_end: new Date('2026-12-01T00:00:00Z'),
      subtotal_minor: 49900, cgst_minor: 4491, sgst_minor: 4491, igst_minor: 0, total_minor: 58882,
      bill_to_name: 'Paying Co LLP', place_of_supply: '27', supplier_name: 'Costume AI Studio Pvt Ltd', supplier_gstin: '27AAACC1234F1Z5', supplier_state: '27', ...over,
    });
    await expectCheckViolation('invoices_plan_or_item', invoice({ plan: null }));
    await expectCheckViolation('invoices_plan_or_item', invoice({ item: '50 credits' }));
    await expectCheckViolation('invoices_plan_or_item', invoice({ plan: null, item: '  ' }));
    await expect(invoice({ plan: null, item: '50 credits' })()).resolves.toBeDefined();
  });

  it('the commission is a whole number of basis points from 0 to 5,000, and is seeded 0', async () => {
    const [seeded] = await sql<{ bps: number }[]>`select app.market_commission_bps() as bps`;
    expect(seeded?.bps).toBe(0);
    for (const value of [5001, -1, 12.5, 'ten']) {
      await expectCheckViolation('platform_settings_market_commission',
        () => sql`update platform_settings set value = ${sql.json(value as never)} where key = 'market.commissionBps'`);
    }
    await expect(sql`update platform_settings set value = '1000'::jsonb where key = 'market.commissionBps'`).resolves.toBeDefined();
    await sql`update platform_settings set value = '0'::jsonb where key = 'market.commissionBps'`;
  });

  it('a payout is earnings or a deposit, of a positive amount, by a known method, with usable words', async () => {
    const order = await paidRental();
    await expectCheckViolation('market_payouts_kind_valid', payout(order, { kind: 'bonus' }));
    await expectCheckViolation('market_payouts_amount_valid', payout(order, { amount_minor: 0 }));
    await expectCheckViolation('market_payouts_method_valid', payout(order, { method: 'crypto' }));
    await expectCheckViolation('market_payouts_reference_usable', payout(order, { reference: ' ' }));
    await expectCheckViolation('market_payouts_note_usable', payout(order, { note: 'n'.repeat(501) }));
  });

  it('a whole row of each is accepted, so each refusal above is its CHECK', async () => {
    await expect(sql`update plan_catalogue set name = 'Studio', badge = 'Most chosen', position = 0 where key = 'plus'`).resolves.toBeDefined();
    await expect(razorpayPlan()()).resolves.toBeDefined();
    await expect(extra()()).resolves.toBeDefined();
    await expect(extra({ kind: 'credits', storage_gb: null, credits: 25, badge: 'New' })()).resolves.toBeDefined();
    await expect(sql`update subscriptions set billing_cycle = 'yearly' where org_id = ${ORG}`).resolves.toBeDefined();
    await sql`update subscriptions set billing_cycle = null where org_id = ${ORG}`;
    const order = await paidCredits();
    await expect(wallet(order)()).resolves.toBeDefined();
    await expect(wallet(null, { kind: 'spend', credits: -5, note: 'Five images' })()).resolves.toBeDefined();
    await expect(addon(order)()).resolves.toBeDefined();
    await expect(row('payment_orders', marketplace(await cmsOrder()))()).resolves.toBeDefined();
    await expect(payout(await paidRental())()).resolves.toBeDefined();
    await expect(payout(await paidRental(), { kind: 'deposit', method: 'upi', reference: 'UTR 4411', note: 'Returned in full' })()).resolves.toBeDefined();
    const [balance] = await sql<{ b: string }[]>`select app.wallet_balance() as b`;
    expect(Number(balance?.b)).toBe(45);
  });

  it('the wallet is a ledger: an entry is never changed', async () => {
    const [entry] = (await wallet(await paidCredits())()) as unknown as { id: string }[];
    let caught: { code?: string } | undefined;
    try { await sql`update wallet_entries set credits = 500 where id = ${entry?.id ?? ''}`; } catch (e) { caught = e as { code?: string }; }
    expect(caught?.code, 'an update to a wallet entry was ACCEPTED').toBe('42501');
  });
});
