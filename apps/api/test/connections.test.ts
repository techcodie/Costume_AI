/**
 * UPDATE 5 · PROMPT 15b — the Connected rails of the eight hub pages.
 *
 * Pinned here:
 *   - every section of every hub runs (none in `failed`) on a seeded
 *     production — so a typo in any of the seventy-odd statements fails here;
 *   - connection counts equal counts read in this test, straight from the
 *     tables with the owner's connection — never the API checking itself;
 *   - a section returns at most six items, says `more` beyond that, and orders
 *     by its own rule (open requests first; scenes in script order);
 *   - money is per currency and never summed across currencies;
 *   - a section whose query FAILS is named in `failed`, carries no count, and
 *     the others still answer — a real failure (the app role loses SELECT on
 *     one table), not a seam in the code;
 *   - another organisation's record is a 404, not a rail of zeros.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { Connections, Section } from '../src/connections/section.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const OTHER = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = {
  project: '', otherProject: '', script: '', vesna: '', dragutin: '', costume: '', spec: '', board: '',
  vendor: '', openRequest: '', doneRequest: '', performer: '', image: '',
};

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const rail = async (kind: string, id: string, who = 'designer', org = ORG): Promise<{ status: number; body: Connections }> => {
  const r = await app.inject({ method: 'GET', url: `/v1/connections/${kind}/${id}`, headers: h(who, org) });
  return { status: r.statusCode, body: r.json() as Connections };
};
const section = (c: Connections, key: string): Section => {
  const s = c.sections.find((x) => x.key === key);
  if (s === undefined) throw new Error(`no section ${key}; failed: ${c.failed.join(', ')}`);
  return s;
};
/** Fingerprints as the parser writes them: 32 hex characters (costumes_scene_key_shape). */
const FP = (n: number): string => `${'a'.repeat(31)}${n}`;
const KEY = (n: number): string => `p:${FP(n)}`;
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const n = async (q: Promise<{ n: number }[]>): Promise<number> => (await q)[0]?.n ?? -1;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${org === ORG ? 'Rail Co' : 'Elsewhere Co'})`;
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@rails.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const me = users['designer'] ?? '';
  ids.project = await one(owner`insert into projects (org_id, title) values (${ORG}, 'Rail Film') returning id`);
  ids.otherProject = await one(owner`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`);
  // An older draft first, then the newest: scenes are read from the newest only.
  const older = await one(owner`insert into scripts (org_id, project_id, sha256, source_format, parser_version, created_at)
    values (${ORG}, ${ids.project}, 'sha-old', 'text', '1.0.0', now() - interval '2 days') returning id`);
  ids.script = await one(owner`insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version)
    values (${ORG}, ${ids.project}, 'rail.fountain', 'sha-new', 'text', '1.0.0') returning id`);
  // Seven characters, so the Characters section has more than six.
  const cast: string[] = [];
  for (const name of ['VESNA', 'DRAGUTIN', 'ALEXEI', 'MIRA', 'BORIS', 'ZORAN', 'ILINA']) {
    cast.push(await one(owner`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${ids.project}, ${name}, ${name.charAt(0) + name.slice(1).toLowerCase()}) returning id`));
  }
  ids.vesna = cast[0] ?? '';
  ids.dragutin = cast[1] ?? '';
  const scene = async (script: string, index: number, fp: string): Promise<string> => one(owner`
    insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence,
      slug, location_parts, body, boundary_rule_id)
    values (${ORG}, ${ids.project}, ${script}, ${index}, ${String(index + 1)}, ${fp}, ${`s${fp.slice(-4)}`}, 0, ${`INT. ROOM ${index} - DAY`},
      ${owner.array(['ROOM'])}, 'body', 'slug.intext.v1') returning id`);
  const s0 = await scene(ids.script, 0, FP(0));
  const s1 = await scene(ids.script, 1, FP(1));
  const s2 = await scene(ids.script, 2, FP(2));
  const oldScene = await scene(older, 0, FP(0));
  for (const [sc, ch] of [[s0, ids.vesna], [s0, ids.dragutin], [s1, ids.vesna], [oldScene, ids.vesna], [oldScene, ids.dragutin]] as const) {
    await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present)
      values (${ORG}, ${sc}, ${ch}, 'VESNA', true, true)`;
  }
  // The other five have their cue in the third scene, as the parser leaves a cast: a row with no scene in a production
  // that has a reading is a name only an earlier reading printed (cast/in-script.ts), and no count of the cast has it.
  for (const ch of cast.slice(2)) {
    await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present)
      values (${ORG}, ${s2}, ${ch}, 'ALEXEI', true, true)`;
  }
  await owner`insert into character_measurements (org_id, project_id, character_id, chest_cm) values (${ORG}, ${ids.project}, ${ids.vesna}, 96)`;
  ids.performer = await one(owner`insert into performers (org_id, name, created_by, phone, agent) values (${ORG}, 'An Actor', ${me}, '+00 0000', 'An Agency') returning id`);
  await owner`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${ids.vesna}, ${ids.performer}, ${ORG}, ${me})`;
  ids.costume = await one(owner`insert into costumes (org_id, project_id, character_id, name, scene_key, config)
    values (${ORG}, ${ids.project}, ${ids.vesna}, 'Wedding', ${KEY(1)}, ${owner.json({ components: { top: 'linen blouse', bottom: null } })}) returning id`);
  await owner`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${ids.project}, ${ids.dragutin}, 'Uniform')`;
  const file = await one(owner`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/look.png`}, ${'a'.repeat(64)}, 10, 'image/png', 'look.png', ${me}) returning id`);
  const review = await one(owner`insert into look_reviews (org_id, costume_id, picture_file_id, created_by) values (${ORG}, ${ids.costume}, ${file}, ${me}) returning id`);
  await owner`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role) values (${ORG}, ${review}, 'notes', ${me}, 'director')`;
  ids.spec = await one(owner`insert into measurement_specifications (org_id, project_id, character_id, name, size_labels, base_size_label, scene_key)
    values (${ORG}, ${ids.project}, ${ids.vesna}, 'Vesna blouse', ${owner.array(['M'])}, 'M', ${KEY(0)}) returning id`);
  ids.board = await one(owner`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${ids.project}, 'character', ${ids.vesna}, 'Vesna references', ${me}) returning id`);
  ids.vendor = await one(owner`insert into vendors (org_id, name, created_by, city) values (${ORG}, 'Rail Stitch', ${me}, 'Pune') returning id`);
  ids.doneRequest = await one(owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by, updated_at)
    values (${ORG}, ${ids.project}, ${ids.vendor}, 'manual', 'Finished blouse', 'done', ${me}, now()) returning id`);
  ids.openRequest = await one(owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by, updated_at)
    values (${ORG}, ${ids.project}, ${ids.vendor}, 'manual', 'Wedding blouse', 'new', ${me}, now() - interval '1 day') returning id`);
  await owner`insert into tailor_request_items (org_id, request_id, item_kind, change_key, scene_key, character_id, caption, sort_order)
    values (${ORG}, ${ids.openRequest}, 'costume', ${`c:VESNA:${KEY(1)}`}, ${KEY(1)}, ${ids.vesna}, 'Vesna — wedding', 0)`;
  await owner`insert into budget_lines (org_id, script_id, change_key, category, description, quantity, unit, unit_rate_minor, currency, created_by)
    values (${ORG}, ${ids.script}, ${`c:VESNA:${KEY(1)}`}, 'material', 'Linen', 3, 'm', 50000, 'INR', ${me}),
           (${ORG}, ${ids.script}, ${`c:VESNA:${KEY(1)}`}, 'tailoring', 'Stitching', 1, 'pc', 4000, 'USD', ${me})`;
  await owner`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by, vendor_id, reference)
    values (${ORG}, ${ids.script}, ${`c:VESNA:${KEY(1)}`}, 120000, 'INR', '2026-11-01', ${me}, ${ids.vendor}, 'INV-1'),
           (${ORG}, ${ids.script}, ${`c:VESNA:${KEY(1)}`}, 3000, 'USD', '2026-11-02', ${me}, ${ids.vendor}, 'INV-2'),
           (${ORG}, ${ids.script}, ${`c:DRAGUTIN:${KEY(0)}`}, 9900, 'INR', '2026-11-03', ${me}, null, 'INV-3')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('every hub answers, with every section', () => {
  it.each([
    ['production', () => ids.project], ['character', () => ids.vesna], ['performer', () => ids.performer], ['costume', () => ids.costume],
    ['vendor', () => ids.vendor], ['tailor-request', () => ids.openRequest], ['moodboard', () => ids.board], ['specification', () => ids.spec],
  ] as const)('%s: no section failed', async (kind, id) => {
    const r = await rail(kind, id());
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.failed, `sections failed on ${kind}`).toEqual([]);
    expect(r.body.sections.length, `${kind} has no sections`).toBeGreaterThan(3);
  });
});

describe('counts are the tables’ own counts', () => {
  it('a production’s sections count what the tables hold, and list at most six', async () => {
    const r = (await rail('production', ids.project)).body;
    const characters = await n(owner`select count(*)::int as n from characters where project_id = ${ids.project}`);
    expect(characters, 'the seed should have seven').toBe(7);
    expect(section(r, 'characters').count).toBe(characters);
    expect(section(r, 'characters').items).toHaveLength(6);
    expect(section(r, 'characters').more).toBe(true);
    expect(section(r, 'costumes').count).toBe(await n(owner`select count(*)::int as n from costumes where project_id = ${ids.project}`));
    expect(section(r, 'scripts').count).toBe(2);
    // Scenes are the newest script's only, in script order, by key.
    expect(section(r, 'scenes').items.map((i) => i.id)).toEqual([KEY(0), KEY(1), KEY(2)]);
    expect(section(r, 'scenes').items.every((i) => i.parent === ids.script)).toBe(true);
    // Measured: x of y.
    expect(section(r, 'measured').count).toBe(1);
    expect(section(r, 'measured').of).toBe(7);
  });

  it('open requests come first, then the newest', async () => {
    const r = (await rail('production', ids.project)).body;
    // The done request is NEWER, and still second: open first is this section's own rule.
    expect(section(r, 'tailor-requests').items.map((i) => i.id)).toEqual([ids.openRequest, ids.doneRequest]);
  });

  it('money is per currency and never summed across currencies', async () => {
    const r = (await rail('production', ids.project)).body;
    expect(section(r, 'budget').totals).toEqual([
      { currency: 'INR', planned: 150000, actual: 129900 },
      { currency: 'USD', planned: 4000, actual: 3000 },
    ]);
    const v = (await rail('vendor', ids.vendor)).body;
    expect(section(v, 'paid').totals).toEqual([
      { currency: 'INR', planned: null, actual: 120000 },
      { currency: 'USD', planned: null, actual: 3000 },
    ]);
  });

  it('a character’s rail: its scenes from the newest draft only, its co-stars, its ledger by its own cue', async () => {
    const r = (await rail('character', ids.vesna)).body;
    expect(section(r, 'scenes').items.map((i) => i.id)).toEqual([KEY(0), KEY(1)]);
    // Dragutin shares one scene in the newest draft; the older draft's shared scene is not counted again.
    expect(section(r, 'co-stars').items.map((i) => [i.id, i.detail])).toEqual([[ids.dragutin, '1 scene together']]);
    expect(section(r, 'ledger').count).toBe(2);
    expect(section(r, 'ledger').totals).toEqual([
      { currency: 'INR', planned: null, actual: 120000 },
      { currency: 'USD', planned: null, actual: 3000 },
    ]);
    expect(section(r, 'tailor-requests').items.map((i) => i.id)).toEqual([ids.openRequest]);
    expect(section(r, 'actor').items.map((i) => i.id)).toEqual([ids.performer]);
  });

  it('a costume’s rail matches requests and invoices on its own change key, and reads its review state', async () => {
    const r = (await rail('costume', ids.costume)).body;
    expect(section(r, 'tailor-requests').items.map((i) => i.id)).toEqual([ids.openRequest]);
    expect(section(r, 'ledger').count).toBe(2);
    expect(section(r, 'look-review').items.map((i) => i.detail)).toEqual(['Notes to answer']);
    expect(section(r, 'garments').items.map((i) => i.label)).toEqual(['linen blouse']);
    expect(section(r, 'scenes').items.map((i) => i.id)).toEqual([KEY(1)]);
  });

  it('an actor’s rail lists the characters they play and their contact lines', async () => {
    const r = (await rail('performer', ids.performer)).body;
    expect(section(r, 'characters').items.map((i) => [i.id, i.detail])).toEqual([[ids.vesna, 'Rail Film']]);
    expect(section(r, 'contact').items.map((i) => i.detail)).toEqual(['Phone', 'Agent']);
  });
});

describe('a failed section fails alone', () => {
  it('is named in `failed`, carries no count, and the other sections still answer', async () => {
    await owner`revoke select on budget_lines from costume_app`;
    try {
      const r = (await rail('production', ids.project)).body;
      expect(r.failed).toEqual(['budget']);
      expect(r.sections.find((s) => s.key === 'budget'), 'a failed section must not carry a count').toBeUndefined();
      expect(section(r, 'characters').count).toBe(7);
      expect(section(r, 'research').count).toBe(0);
    } finally {
      await owner`grant select on budget_lines to costume_app`;
    }
    expect((await rail('production', ids.project)).body.failed).toEqual([]);
  });
});

describe('another organisation', () => {
  it('reads none of this one’s hubs, and gets a 404 rather than zeros', async () => {
    expect((await rail('production', ids.project, 'outsider', OTHER)).status).toBe(404);
    expect((await rail('character', ids.vesna, 'outsider', OTHER)).status).toBe(404);
    expect((await rail('production', ids.otherProject)).status).toBe(404);
  });

  it('refuses a kind that has no hub, by name', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/connections/script/${ids.script}`, headers: h('designer') });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'no hub page is called "script"' });
  });
});
