/**
 * The DEMO seed. OPT-IN, SEPARATE FROM `seed.mts`, AND IT MARKS WHAT IT WRITES.
 *
 * `scripts/seed.mts` fills five tables and leaves the development project
 * deliberately empty: "the first thing you should see is the EMPTY state,
 * because that is the first thing a real user sees". That is still right for
 * everyone who does not opt in. This file is for the person who has to decide
 * whether the product WORKS, and cannot judge a surface that has never been
 * drawn with data on it.
 *
 * ── THE FOUR RULES THIS FILE IS BUILT AROUND ──
 *
 * 1. EVERY ROW IS MARKED, IN THE DATA. The first thing this seed does is set
 *    `orgs.source = 'demo'` (migration 0077) on the development org. Every
 *    product table carries `org_id`, so every row this file writes is one join
 *    away from the fact that it is sample data, and the web shell renders a
 *    persistent banner from it. A name that looks fake is not a marker; a
 *    column is.
 *
 * 2. IT NEVER RUNS IN THE TEST SUITE. Nothing under apps/web/tests, apps/api/
 *    test or packages/db/test imports this file, and `pnpm dev` runs it only
 *    behind `--demo`. The e2e suite asserts honest empty states — `0 of 55
 *    measured`, `COSTUMES 0 · not measured` — and a demo row leaking into it
 *    would make 848 green tests mean less than they do.
 *
 * 3. NOTHING RUNS AT FIRST USE. Every tier is one transaction of batched
 *    inserts, invoked by a person, never by a request. The one existing
 *    first-use writer — `seedVocabulary` — is left alone and its table is not
 *    touched here, because two writers for one table is the 0038 scar.
 *
 * 4. NO SCREENPLAY MATERIAL, NO BINARIES. The script is a corpus fixture parsed
 *    for real. Images are solid-colour PNGs built in memory and written through
 *    `storage.put` at a key `storageKeyFor` derives. Nothing is committed. The
 *    one picture source outside memory is tier T: sir's own design file, read
 *    where it lives on the machine and stored for the demo account only —
 *    neither the file nor any picture from it is ever in the repo.
 *
 * ── WHAT IS DERIVED, NOT WRITTEN ──
 *
 * scenes, scene_characters, characters, character_aliases, script_parse_events
 * come from `parseAndPersist` — the parser, in-process, on the same bytes the
 * e2e suite uploads seventy-five times. Costume change keys come from
 * `budgetFor`. Operation refs come from `loadBreakdown`. Scene analyses, if
 * asked for, come from `analyseScript` on the fake provider. This file never
 * mints a scene key, a costume key, or a sentence a model would be quoted on.
 *
 * ── IDEMPOTENT ──
 *
 * Tables with a natural unique key use `on conflict do nothing` on it. Tables
 * without one (costumes, vendors, moodboards, specifications, identities,
 * invoices) use FIXED uuids in the `dec0de01-…` namespace — the pattern
 * `seed.mts` established, one digit along so the two seeds cannot collide.
 * The parse is skipped when a script with the fixture's sha256 already exists
 * in the project. Running twice must produce identical row counts, and §4 of
 * the design doc proves it did.
 */
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

import postgres from 'postgres';

import {
  boltShelf, fabricCard, formCard, garmentCard, hex, moodTile, patternSheet, railCover, swatchTile, type Look, type Weave,
} from './demo-art.mts';
import { seed, DEV } from './seed.mts';
import { tierS } from './seed-community.mts';
import { tierU } from './seed-studio-pages.mts';
import { shelfDeps, tierV } from './seed-demo-fill.mts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The corpus fixture the demo parses. Chosen over `pdf-realistic-density`
 * (15 scenes / 8 speaking characters against 10 / 4) and because it is the
 * fixture the e2e suite uploads most — its parse is the best-characterised
 * input in the repo. Read where it lives; never copied.
 */
export const DEMO_FIXTURE = path.join(
  ROOT, 'packages/screenplay-parser/test/corpus/scripts/pdf-standard.pdf',
);

/**
 * Fixed ids for rows with no natural key. Hex only — see the note on `DEV` in
 * seed.mts for why `dev0dev0` was not a uuid. `dec0de01` is the demo
 * namespace; `dec0de00` is the dev seed's.
 */
const id = (n: number): string => `dec0de01-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const DEMO = {
  houses: [id(101), id(102), id(103)],
  identities: [id(201), id(202), id(203)],
  vendors: [id(301), id(302), id(303), id(304)],
  costumes: [id(401), id(402), id(403)],
  specs: [id(501), id(502)],
  specGarments: [id(511), id(512), id(521)],
  references: [id(531), id(532)],
  boards: [id(601), id(602)],
  invoices: [id(701), id(702), id(703)],
  // Prototype parity, Prompt 3 — the Tailor Network.
  factory: id(305),
  orders: [id(801), id(802), id(803), id(804), id(805)],
  documents: [id(811), id(812)],
  // Prompt 4.
  colleague: id(901),
  requests: [id(911), id(912), id(913)],
  quotes: [id(921), id(922)],
  couriers: [id(931), id(932), id(933), id(934)],
  // Update 3, Prompt 3b — preview25's Tailor Network: what the tabs send.
  rawRows: [id(941), id(942), id(943), id(944)],
  stock: [id(951), id(952), id(953)],
  guide: id(961),
  // Tier R — the Tailor Network, populated: two more members, two more productions and their houses.
  members: [id(902), id(903)],
  houses2: [id(104), id(105)],
  projects: [id(1001), id(1002)],
} as const;

/**
 * THE FLAT COLOURS THE EARLIER TIERS DRAW, named once. Tiers E, G, H, I, K, N,
 * O and P fill their images with these; tiers R and T recognise exactly those
 * images by recomputing them, and only those, so a picture somebody uploaded
 * since is never replaced.
 */
const FLAT = {
  /** Tier E's moodboard images, `png(96, 64)`. */
  boards: [[0x1c, 0x2a, 0x3a], [0x8a, 0x7a, 0x5a], [0x5a, 0x6b, 0x7a], [0xb9, 0x3c, 0x26]],
  /** Tier G's workshop covers, `png(120, 80)`, and catalogue pieces, `png(80, 100)`. */
  workshops: [
    [0x7a, 0x3b, 0x2e], [0x2f, 0x5a, 0x4a], [0x4a, 0x4a, 0x7a], [0x7a, 0x5a, 0x1e], [0x5a, 0x3a, 0x5e],
    [0x2f, 0x4f, 0x6a], [0x8a, 0x7a, 0x5a], [0x5a, 0x6b, 0x7a], [0x6b, 0x4a, 0x3a], [0x3a, 0x5a, 0x3a],
  ],
  /** Tier H's pattern previews, `png(120, 90)`, the i-th of six. */
  patternPreview: (i: number): [number, number, number] => [0xe8 - i * 6, 0xdf - i * 4, 0xc9 - i * 3],
  /** Tier H's material-request reference, `png(80, 80)`. */
  requestPhoto: [0x8a, 0x5a, 0x0e],
  /** Tier P's measurement-guide image, `png(120, 160)`. */
  guide: [0x2f, 0x4f, 0x6a],
  /** Tier I's closet pieces, `png(80, 100)`, the i-th of eight. */
  closet: (i: number): [number, number, number] => [0x6b + i * 9, 0x5a + i * 5, 0x4a + i * 7],
  /** Tier K's reference images and styling saves, `png(80, 100)`, the i-th of seven. */
  reference: (i: number): [number, number, number] => [0x8a - i * 11, 0x4b + i * 13, 0x3c + i * 17],
  /** Tier N's portfolio and listing images, `png(90, 120)`, the k-th of eighteen, counted from 1. */
  talent: (k: number): [number, number, number] => [(0x30 + k * 23) % 256, (0x60 + k * 37) % 256, (0x50 + k * 11) % 256],
  /** Tier O's production cover, `png(160, 90)`. */
  cover: [0x1b, 0x3a, 0x5c],
} as const;

export interface StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface DemoOptions {
  /** Run the FAKE provider over every scene. Nothing is hand-written either way. */
  analyse: boolean;
  log?: (line: string) => void;
  /** Where the web app answers, for the workshop link tier Q prints (`http://localhost:3000`). */
  webOrigin?: string;
}

/** Row counts per table for the demo org, read from the database. */
export type Counts = Record<string, number>;

/*
 * ── DEEP IMPORTS FROM THE BUILT API ──
 *
 * `@costume/api` has no `exports` map, so Node permits `@costume/api/dist/*`.
 * Used because the honest way to get parse output, costume keys and operations
 * is the API's own code paths, and those live below its index. Requires
 * `pnpm build` to have run; the check below says so in words rather than
 * failing on a module path.
 */
async function api() {
  const dist = path.join(ROOT, 'apps/api/dist');
  if (!existsSync(path.join(dist, 'persist.js'))) {
    throw new Error(
      'apps/api/dist is not built. The demo seed runs the real parser through the API\'s\n' +
      '  own persist path and needs the compiled package:\n\n' +
      '      pnpm build\n',
    );
  }
  const [core, persist, orgContext, budget, sceneDto, store, analyse, ledger, gigs, schedules, records] = await Promise.all([
    import('@costume/api'),
    import('@costume/api/dist/persist.js'),
    import('@costume/api/dist/org-context.js'),
    import('@costume/api/dist/budget/service.js'),
    import('@costume/api/dist/scene-dto.js'),
    import('@costume/api/dist/breakdown/store.js'),
    import('@costume/api/dist/analyse.js'),
    import('@costume/api/dist/ledger-math.js'),
    import('@costume/api/dist/routes/people-studio.js'),
    import('@costume/api/dist/routes/schedules.js'),
    import('@costume/api/dist/routes/production-records.js'),
  ]);
  return { core, persist, orgContext, budget, sceneDto, store, analyse, ledger, gigs, schedules, records };
}

export async function seedDemo(
  ownerUrl: string,
  storageConfig: StorageConfig,
  options: DemoOptions,
): Promise<Counts> {
  const log = options.log ?? ((line: string) => process.stdout.write(`${line}\n`));

  // The dev org, user, membership, project and example rate card must exist
  // first. Idempotent, and NOT re-implemented here — one writer for those rows.
  await seed(ownerUrl);

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  const { core, persist, orgContext, budget, sceneDto, store, analyse, ledger, gigs, schedules, records } = await api();
  const storage = core.createS3Storage(storageConfig);

  try {
    await tierA(sql, log);
    const scriptId = await tierB(sql, storage, core, persist, orgContext, log);
    const leads = await tierD(sql, log);
    await tierC(sql, storage, core, leads, log);
    await tierE(sql, storage, core, budget, orgContext, scriptId, leads, log);
    await tierF(sql, orgContext, sceneDto, store, scriptId, log);
    await tierG(sql, storage, core, leads, log);
    await tierH(sql, storage, core, leads, log);
    await tierI(sql, storage, core, log);
    await tierJ(sql, log);
    await tierK(sql, storage, core, leads, log);
    await tierL(sql, storage, core, leads, log);
    await tierM(sql, log);
    await tierN(sql, storage, core, log);
    await tierO(sql, storage, core, scriptId, log);
    await tierP(sql, storage, core, scriptId, leads, log);
    await tierQ(sql, leads, options.webOrigin ?? null, log);
    await tierR(sql, storage, core, log);
    // Tier V runs before S, T and U, which write none of its tables, so tier T gives the actors V casts their
    // faces in the same run rather than the next. It reads through the API's own code — the schedule route's scene
    // list, the records tab's proposal snapshot, the components taxonomy and the Size Universe template — never retyped.
    const asDesigner = <T,>(fn: (tx: Parameters<Parameters<typeof orgContext.withOrgContext>[3]>[0]) => Promise<T>): Promise<T> =>
      orgContext.withOrgContext(sql, DEV.userId, DEV.orgId, fn);
    await tierV(sql, storage, core, {
      draftScenes: async (projectId) => (await asDesigner((tx) => schedules.draftScenesOf(tx, projectId))).scenes,
      proposalSnapshot: async (projectId) => {
        const read = await asDesigner((tx) => records.readProposal(tx, projectId));
        if (read === null) return null;
        // `readProposal` adds the live send state; a kept version is the proposal without it, as the route keeps it.
        const { sending: _sending, ...snapshot } = read;
        return snapshot;
      },
      ...(await shelfDeps()),
    }, log);
    await tierS(sql, storage, core, leads, log);
    await tierT(sql, storage, core, log);
    await tierU(sql, storage, core, ledger, gigs.categoryOfRole, log);
    if (options.analyse) await analyses(sql, orgContext, analyse, scriptId, log);
    else log('  analyses  skipped (--no-analyse) — scene_analyses left empty, which is honest');
    return await counts(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/* ── TIER A · the marker, the directory rows, the vocabulary ───────────────── */

async function tierA(sql: postgres.Sql, log: (s: string) => void): Promise<void> {
  await sql.begin(async (tx) => {
    /*
     * THE MARKER FIRST. If anything below fails the transaction rolls back and
     * the org stays 'user'; if it succeeds the org reads 'demo' before any
     * screen can have fetched a demo row. There is no window in which demo
     * rows exist on an unmarked org.
     */
    await tx`update orgs set source = 'demo' where id = ${DEV.orgId}::uuid and source <> 'demo'`;
    // On Production House, as 0192 puts every sample-data studio, so the demo does not fall to Starter when its trial ends.
    await tx`
      update subscriptions set plan = 'platinum', status = 'active', trial_ends_at = null, custom_limits = null,
        scheduled_plan = null, cancel_at_period_end = false, updated_at = now()
      where org_id = ${DEV.orgId}::uuid and razorpay_subscription_id is null and plan in ('plus', 'gold', 'platinum', 'starter')`;

    // production_houses. 0074 backfilled from projects.production_house only
    // where created_by was set, and the dev project's is NULL, so the dev org
    // has none. The unique index is (org_id, lower(btrim(name))).
    await tx`
      insert into production_houses (id, org_id, name, created_by) values
        (${DEMO.houses[0]}::uuid, ${DEV.orgId}::uuid, 'Dev Atelier',              ${DEV.userId}::uuid),
        (${DEMO.houses[1]}::uuid, ${DEV.orgId}::uuid, 'Vesna Pictures',           ${DEV.userId}::uuid),
        (${DEMO.houses[2]}::uuid, ${DEV.orgId}::uuid, 'Milosavljevic & Daughters', ${DEV.userId}::uuid)
      on conflict do nothing`;

    // The dev project gets a house and a content type, once.
    await tx`
      update projects
      set production_house_id = ${DEMO.houses[0]}::uuid, content_type = 'feature'
      where id = ${DEV.projectId}::uuid and production_house_id is null`;

    // measurement_categories, unique on (org_id, name).
    await tx`
      insert into measurement_categories (org_id, name) values
        (${DEV.orgId}::uuid, 'Principal cast'),
        (${DEV.orgId}::uuid, 'Supporting cast'),
        (${DEV.orgId}::uuid, 'Uniforms'),
        (${DEV.orgId}::uuid, 'Period formal')
      on conflict (org_id, name) do nothing`;

    // pom_definitions, unique on (org_id, code). body_region values are the
    // API's BODY_REGIONS vocabulary. The category is the principal one.
    await tx`
      insert into pom_definitions (org_id, name, code, description, category_id, body_region)
      select ${DEV.orgId}::uuid, v.name, v.code, v.description, c.id, v.body_region
      from (values
        ('Chest',           'CH', 'Around the fullest part of the chest, tape level.',        'chest'),
        ('Waist',           'WA', 'Around the natural waist.',                                 'waist'),
        ('Hip',             'HP', 'Around the fullest part of the hip.',                       'hip'),
        ('Shoulder width',  'SW', 'Shoulder point to shoulder point, across the back.',        'shoulder'),
        ('Sleeve length',   'SL', 'Shoulder point to wrist, arm slightly bent.',               'sleeve'),
        ('Inseam',          'IN', 'Crotch to floor, inside leg.',                              'inseam'),
        ('Neck',            'NK', 'Around the base of the neck.',                              'neck'),
        ('Thigh',           'TH', 'Around the fullest part of the thigh.',                     'thigh'),
        ('Back length',     'BL', 'Nape to natural waist.',                                    'length')
      ) as v(name, code, description, body_region)
      cross join (
        select id from measurement_categories
        where org_id = ${DEV.orgId}::uuid and name = 'Principal cast'
      ) as c
      on conflict (org_id, code) do nothing`;
  });
  log('  tier A  marker set · 3 houses · 4 categories · 9 POM definitions');
}

/* ── TIER B · the script, parsed for real ──────────────────────────────────── */

async function tierB(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  persist: Awaited<ReturnType<typeof api>>['persist'],
  orgContext: Awaited<ReturnType<typeof api>>['orgContext'],
  log: (s: string) => void,
): Promise<string> {
  const bytes = new Uint8Array(await readFile(DEMO_FIXTURE));
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  // IDEMPOTENT ON THE FILE DIGEST, which is what (project_id, sha256) is unique
  // on. A second run finds the script and does not parse it again.
  const existing = await sql<{ id: string }[]>`
    select id from scripts where project_id = ${DEV.projectId}::uuid and sha256 = ${sha256}`;
  if (existing[0] !== undefined) {
    log(`  tier B  script already present (${sha256.slice(0, 12)}…) — not re-parsed`);
    return existing[0].id;
  }

  // DERIVED KEY, SERVER-SIDE PUT. The same path provider-generated images take:
  // the bytes are here, so they go straight to storage at the key the API
  // would have computed from a browser upload.
  const storageKey = core.storageKeyFor(DEV.orgId, DEV.projectId, sha256);
  await storage.put(storageKey, bytes, 'application/pdf');

  // THE REAL PARSER, THROUGH THE API'S OWN PERSIST PATH, INSIDE THE ORG CONTEXT.
  // scenes, scene_characters, characters, character_aliases and the parse event
  // all land from this one call, with every fingerprint and order key derived.
  const { persisted } = await orgContext.withOrgContext(
    sql, DEV.userId, DEV.orgId,
    (tx) => persist.parseAndPersist(tx, {
      orgId: DEV.orgId,
      projectId: DEV.projectId,
      storageKey,
      filename: path.basename(DEMO_FIXTURE),
      mime: 'application/pdf',
      bytes,
      sha256,
      createdBy: DEV.userId,
    }),
  );
  log(
    `  tier B  parsed ${path.basename(DEMO_FIXTURE)} → ${persisted.sceneCount} scenes, ` +
    `${persisted.characterCount} characters, ${persisted.warningCount} warnings`,
  );
  return persisted.scriptId;
}

/* ── TIER D · measurements, identities, costumes ───────────────────────────── */

/**
 * The three leads, BY NAME, resolved against the parsed roster.
 *
 * Matching on identity rather than "the top three by speaking count" — a
 * position is a list somebody else sorts. The names are the fixture's own
 * (the anonymised corpus vocabulary), and if the fixture ever changes so that
 * one is missing, this THROWS rather than seeding measurements for whoever
 * happens to be third: a demo attributed to the wrong character is a confident
 * falsehood, not a partial answer.
 */
const LEADS = ['ALEXEI', 'MARIA', 'DUBROV'] as const;

interface Lead { name: string; id: string; firstSceneKey: string }

async function tierD(sql: postgres.Sql, log: (s: string) => void): Promise<Lead[]> {
  const rows = await sql<{ id: string; canonical_name: string; fp: string }[]>`
    select c.id, c.canonical_name,
           (select s.fingerprint from scene_characters sc join scenes s on s.id = sc.scene_id
            where sc.character_id = c.id order by s.order_key asc limit 1) as fp
    from characters c
    where c.project_id = ${DEV.projectId}::uuid and c.canonical_name = any(${[...LEADS]})`;
  const leads: Lead[] = LEADS.map((name) => {
    const r = rows.find((x) => x.canonical_name === name);
    if (r === undefined || r.fp === null) {
      throw new Error(`fixture roster changed: ${name} is not a parsed character with a scene`);
    }
    // DERIVED. `p:<fingerprint>` is the scene key scheme; the fingerprint is
    // read from the parsed row, never typed here.
    return { name, id: r.id, firstSceneKey: `p:${r.fp}` };
  });
  const [alexei, maria, dubrov] = leads as [Lead, Lead, Lead];

  await sql.begin(async (tx) => {
    // character_measurements, unique on character_id. Plausible for the
    // ORDER OF MAGNITUDE only — these are not anybody's measurements, and the
    // notes column says so in words on every row.
    const note = 'Sample measurements — seeded demo data, not a real fitting.';
    await tx`
      insert into character_measurements (
        org_id, project_id, character_id, height_cm, weight_kg, body_type,
        chest_cm, waist_cm, hips_cm, shoulder_width_cm, sleeve_length_cm, inseam_cm,
        neck_cm, arm_length_cm, thigh_cm, shoe_size, preferred_unit, notes
      ) values
        (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${alexei.id}::uuid, 183.0, 82.0, 'athletic',
         102.0, 86.0, 98.0, 47.0, 64.0, 82.0, 40.0, 62.0, 58.0, '44 EU', 'cm', ${note}),
        (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${maria.id}::uuid, 168.0, 58.0, 'slim',
         88.0, 68.0, 94.0, 39.0, 58.0, 78.0, 34.0, 56.0, 52.0, '38 EU', 'cm', ${note}),
        (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${dubrov.id}::uuid, 176.0, 90.0, 'broad',
         110.0, 98.0, 104.0, 50.0, 63.0, 80.0, 43.0, 61.0, 62.0, '43 EU', 'cm', ${note})
      on conflict (character_id) do nothing`;

    // garment_identities: fixed ids, no natural key.
    await tx`
      insert into garment_identities (id, org_id, project_id, name, garment_type, default_fit_profile, notes) values
        (${DEMO.identities[0]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Naval greatcoat', 'jacket',   'regular', 'Seeded demo identity.'),
        (${DEMO.identities[1]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Service tunic',   'top',      'fitted',  'Seeded demo identity.'),
        (${DEMO.identities[2]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Wool trousers',   'trousers', 'regular', 'Seeded demo identity.')
      on conflict (id) do nothing`;
    await tx`
      insert into garment_identity_ease (org_id, identity_id, body_region, ease_cm) values
        (${DEV.orgId}::uuid, ${DEMO.identities[0]}::uuid, 'chest',    12.00),
        (${DEV.orgId}::uuid, ${DEMO.identities[0]}::uuid, 'shoulder',  2.00),
        (${DEV.orgId}::uuid, ${DEMO.identities[1]}::uuid, 'chest',     6.00),
        (${DEV.orgId}::uuid, ${DEMO.identities[1]}::uuid, 'waist',     4.00),
        (${DEV.orgId}::uuid, ${DEMO.identities[2]}::uuid, 'waist',     2.00),
        (${DEV.orgId}::uuid, ${DEMO.identities[2]}::uuid, 'hip',       4.00)
      on conflict (identity_id, body_region) do nothing`;

    /*
     * costumes: fixed ids; scene_key is the lead's first-appearance scene,
     * DERIVED above. `embroidery: null` on every one — "no embroidery designed"
     * is true, and that surface belongs to a parallel session.
     */
    const config = (over: Record<string, unknown>) => tx.json({
      colors: { primary: '#1c2a3a', secondary: '#8a7a5a', accent: null },
      fabric: { material: 'wool', custom: null },
      components: { top: 'service tunic', bottom: 'wool trousers', outerwear: null, footwear: 'black leather boots' },
      accessories: ['peaked cap'],
      embroidery: null,
      ...over,
    } as never);
    await tx`
      insert into costumes (id, org_id, project_id, character_id, scene_key, name, variation_label, status, config) values
        (${DEMO.costumes[0]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${alexei.id}::uuid, ${alexei.firstSceneKey},
         'War Room dress',        'night',   'approved', ${config({ components: { top: 'service tunic', bottom: 'wool trousers', outerwear: 'naval greatcoat', footwear: 'black leather boots' } })}),
        (${DEMO.costumes[1]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${maria.id}::uuid,  ${maria.firstSceneKey},
         'Analysis Bay day wear', null,      'draft',    ${config({ colors: { primary: '#5a6b7a', secondary: '#d8ccb4', accent: '#b93c26' }, accessories: [] })}),
        (${DEMO.costumes[2]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${dubrov.id}::uuid, ${dubrov.firstSceneKey},
         'Office suit',           null,      'draft',    ${config({ fabric: { material: 'worsted wool', custom: null }, components: { top: 'single-breasted jacket', bottom: 'matching trousers', outerwear: null, footwear: 'oxfords' }, accessories: ['tie pin'] })})
      on conflict (id) do nothing`;
  });
  log('  tier D  3 leads measured · 3 garment identities (6 ease rows) · 3 costumes');
  return leads;
}

/* ── TIER C · the specification surface ────────────────────────────────────── */

/**
 * The largest built surface in the product and, until now, entirely empty.
 * Two specifications: a principal's uniform and a supporting day-wear spec.
 * Every CHECK on these eleven tables was read from pg_constraint on a migrated
 * database before a row was written, because the obvious shape fails several
 * of them: crown/floor marks must have NO x, a body curve may not be neutral,
 * a POM's four anchors are all-or-nothing, a custom point's attach_* columns
 * are one-shape-at-a-time with an ELSE false.
 *
 * `scene_key` on the principal's spec is the lead's first-appearance scene,
 * derived in tier D. Size values are CALCULATED from base + grade — the same
 * arithmetic the editor does, and `source = 'calculated'` says so honestly.
 */
async function tierC(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  const [alexei, maria] = leads as [Lead, Lead, Lead];
  const [specA, specB] = DEMO.specs;
  const [garmentTunic, garmentTrousers, garmentDress] = DEMO.specGarments;
  const [refFront, refBack] = DEMO.references;

  // Reference images: two generated PNGs, put before the transaction for the
  // same reason tier E's are. image_key must match the orgs/…/<sha> shape and
  // the key is derived, so it does.
  const refs = [
    { id: refFront, view: 'front', bytes: png(120, 320, [0xe8, 0xdc, 0xc4]) },
    { id: refBack, view: 'back', bytes: png(120, 320, [0xd8, 0xcc, 0xb4]) },
  ].map((r) => {
    const sha = createHash('sha256').update(r.bytes).digest('hex');
    return { ...r, key: core.storageKeyFor(DEV.orgId, DEV.projectId, sha) };
  });
  for (const r of refs) await storage.put(r.key, new Uint8Array(r.bytes), 'image/png');

  await sql.begin(async (tx) => {
    // The two specifications. Categories resolved by name (unique per org).
    await tx`
      insert into measurement_specifications (
        id, org_id, project_id, category_id, character_id, name,
        size_labels, base_size_label, preferred_unit, status,
        garment_type, fit_profile, section, simulation_body_kind, scene_key, location_note
      )
      select v.id::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, c.id, v.character_id::uuid, v.name,
             v.size_labels::text[], v.base, 'cm', v.status,
             v.garment_type, v.fit, v.section, v.body_kind, v.scene_key, 'Seeded demo specification.'
      from (values
        (${specA}, 'Principal cast', ${alexei.id}, 'Principal — service uniform',
         array['S','M','L','XL'], 'M', 'final', 'jacket', 'fitted', 'upper', 'man', ${alexei.firstSceneKey}),
        (${specB}, 'Supporting cast', ${maria.id}, 'Supporting — day wear',
         array['XS','S','M'], 'S', 'draft', 'dress', 'regular', 'upper', 'woman', ${maria.firstSceneKey})
      ) as v(id, category, character_id, name, size_labels, base, status, garment_type, fit, section, body_kind, scene_key)
      join measurement_categories c on c.org_id = ${DEV.orgId}::uuid and c.name = v.category
      on conflict (id) do nothing`;

    // POMs on the principal's spec, one per definition, resolved by code.
    // measurement_type follows what the measurement IS: a girth is a
    // circumference, a length is point-to-point. Anchors and coords left NULL
    // — both CHECKs are all-or-nothing and all-NULL is the honest "not placed".
    await tx`
      insert into specification_poms (
        org_id, specification_id, pom_definition_id, base_value_cm, grade_increment_cm,
        tolerance_cm, sort_order, view, measurement_type, body_region
      )
      select ${DEV.orgId}::uuid, ${specA}::uuid, d.id, v.base, v.grade, 1.00, v.sort, 'front', v.mtype, d.body_region
      from (values
        ('CH', 102.00, 4.00, 10, 'circumference'),
        ('WA',  86.00, 4.00, 20, 'circumference'),
        ('HP',  98.00, 4.00, 30, 'circumference'),
        ('SW',  47.00, 1.50, 40, 'point_to_point'),
        ('SL',  64.00, 1.50, 50, 'point_to_point'),
        ('BL',  44.00, 1.00, 60, 'point_to_point')
      ) as v(code, base, grade, sort, mtype)
      join pom_definitions d on d.org_id = ${DEV.orgId}::uuid and d.code = v.code
      on conflict (specification_id, pom_definition_id) do nothing`;

    /*
     * Size values, CALCULATED: base + (position − base position) × grade, for
     * every size label of the spec. One statement, driven by unnest WITH
     * ORDINALITY so the grade steps follow the spec's own label order rather
     * than any list here.
     */
    await tx`
      insert into specification_pom_values (org_id, specification_pom_id, size_label, value_cm, source)
      select ${DEV.orgId}::uuid, p.id, l.label,
             round(p.base_value_cm + (l.pos - b.pos) * coalesce(p.grade_increment_cm, 0), 2),
             'calculated'
      from specification_poms p
      join measurement_specifications s on s.id = p.specification_id
      cross join lateral unnest(s.size_labels) with ordinality as l(label, pos)
      join lateral (
        select pos from unnest(s.size_labels) with ordinality as x(label, pos) where x.label = s.base_size_label
      ) as b on true
      where p.specification_id = ${specA}::uuid
      on conflict (specification_pom_id, size_label) do nothing`;

    // Garments: two on the principal's spec linked to tier D identities, one
    // on the supporting spec named directly. `fit_resolvable` and `named` are
    // both satisfied either way.
    await tx`
      insert into specification_garments (id, org_id, specification_id, name, garment_type, fit_profile, sort_order, identity_id, notes) values
        (${garmentTunic}::uuid,    ${DEV.orgId}::uuid, ${specA}::uuid, 'Service tunic', 'top',      'fitted',  10, ${DEMO.identities[1]}::uuid, 'Seeded demo garment.'),
        (${garmentTrousers}::uuid, ${DEV.orgId}::uuid, ${specA}::uuid, 'Wool trousers', 'trousers', 'regular', 20, ${DEMO.identities[2]}::uuid, 'Seeded demo garment.'),
        (${garmentDress}::uuid,    ${DEV.orgId}::uuid, ${specB}::uuid, 'Day dress',     'dress',    'regular', 10, null,                         'Seeded demo garment.')
      on conflict (id) do nothing`;

    // References: front and back on the principal's spec. source 'other' — not
    // a photograph of a person and not an AI image; a generated placeholder.
    for (const r of refs) {
      await tx`
        insert into specification_references (id, org_id, specification_id, view, image_key, source)
        values (${r.id}::uuid, ${DEV.orgId}::uuid, ${specA}::uuid, ${r.view}, ${r.key}, 'other')
        on conflict (specification_id, view) do nothing`;
    }

    // Marks on the front reference. crown/floor are LEVELS and must have NO x;
    // every other mark must have one — `level_has_no_x` is an equality.
    //
    // THE REFERENCE IS LOOKED UP BY (specification, view), NOT BY THE SEEDED
    // ID. The insert above is `on conflict (specification_id, view) do
    // nothing`, so once a person has replaced the front reference in the app
    // the row that survives carries THEIR id — and marks written against the
    // seeded id failed the foreign key (23503) on every re-run of `pnpm dev
    // --demo` after the first upload. Found by driving the surface and
    // restarting; a seed that cannot be re-run after one upload is a fixture
    // that breaks the command every developer starts with.
    await tx`
      insert into specification_reference_marks (org_id, reference_id, mark_key, x, y, placed)
      select ${DEV.orgId}::uuid, r.id, m.mark_key, m.x, m.y, true
      from specification_references r
      cross join (values
        ('crown',          null::numeric, 0.040000::numeric),
        ('floor',          null,          0.970000),
        ('neck',           0.500000,      0.170000),
        ('left-shoulder',  0.420000,      0.210000),
        ('right-shoulder', 0.580000,      0.210000),
        ('waist',          0.500000,      0.520000)
      ) as m(mark_key, x, y)
      where r.specification_id = ${specA}::uuid and r.view = 'front'
      on conflict (reference_id, mark_key) do nothing`;

    // Landmarks on the croquis itself.
    await tx`
      insert into specification_landmarks (org_id, specification_id, landmark_key, x, y) values
        (${DEV.orgId}::uuid, ${specA}::uuid, 'neck',           0.500000, 0.170000),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'left-shoulder',  0.420000, 0.210000),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'right-shoulder', 0.580000, 0.210000),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'waist',          0.500000, 0.520000),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'left-hip',       0.440000, 0.600000),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'right-hip',      0.560000, 0.600000)
      on conflict (specification_id, landmark_key) do nothing`;

    // Body curves: bend in [-1, 1] and never exactly 0.
    await tx`
      insert into specification_body_curves (org_id, specification_id, curve_key, bend) values
        (${DEV.orgId}::uuid, ${specA}::uuid, 'shoulder-slope',  0.1200),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'waist-side',     -0.0800),
        (${DEV.orgId}::uuid, ${specA}::uuid, 'hip-side',        0.1000)
      on conflict (specification_id, curve_key) do nothing`;

    /*
     * ONE custom point, written to satisfy eight CHECKs at once: attached to the
     * body at the waist, centred (attach_v = 0, which `symmetry_agrees` requires
     * for 'centre' and `below_hip_is_centre` permits at the waist), every
     * head/limb column NULL, a readable circumference.
     */
    await tx`
      insert into specification_custom_points (
        org_id, specification_id, point_key, label, view, symmetry, attach_on,
        attach_from, attach_t, attach_v, measurement_kind, measurement_value_cm
      ) values (
        ${DEV.orgId}::uuid, ${specA}::uuid, 'custom-belt-line', 'Belt line', 'front', 'centre', 'body',
        'waist', 0.500000000, 0.000000000, 'circumference', 88.0
      )
      on conflict (specification_id, point_key) do nothing`;

    // Calibration on the front view: crown to floor, a known stature.
    await tx`
      insert into specification_calibrations (org_id, specification_id, view, ax, ay, bx, by, known_cm)
      values (${DEV.orgId}::uuid, ${specA}::uuid, 'front', 0.500000, 0.040000, 0.500000, 0.970000, 183.00)
      on conflict (specification_id, view) do nothing`;

    // Ease overrides, per garment. The unique index is PARTIAL on
    // (garment_id, body_region) where garment_id is not null, so the conflict
    // target has to say so too.
    await tx`
      insert into specification_ease_overrides (org_id, specification_id, garment_id, body_region, ease_cm) values
        (${DEV.orgId}::uuid, ${specA}::uuid, ${garmentTunic}::uuid,    'chest', 6.00),
        (${DEV.orgId}::uuid, ${specA}::uuid, ${garmentTrousers}::uuid, 'waist', 2.00)
      on conflict (garment_id, body_region) where garment_id is not null do nothing`;
  });
  log('  tier C  2 specifications · 6 POMs (24 sizes) · 3 garments · 2 references (6 marks) · 6 landmarks · 3 curves · 1 custom point · 1 calibration · 2 ease overrides');
}

/* ── TIER E · vendors, assignments, invoices, moodboards ───────────────────── */

/**
 * CRC-32 and a solid-colour PNG, built in memory. The same shape
 * moodboards.spec.ts uses so the e2e suite and the seed agree on what a
 * minimal valid PNG is. Nothing binary is committed anywhere.
 */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4);
  header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function tierE(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  budget: Awaited<ReturnType<typeof api>>['budget'],
  orgContext: Awaited<ReturnType<typeof api>>['orgContext'],
  scriptId: string,
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  /*
   * COSTUME CHANGE KEYS COME FROM budgetFor, NEVER FROM A TEMPLATE LITERAL.
   * The same derivation /api/scripts/:id/budget and the e2e seedLooks fixture
   * use. One costume per lead: the one anchored on the lead's first scene,
   * matched BY KEY against the derived list rather than by position in it.
   */
  const { costumes } = await orgContext.withOrgContext(
    sql, DEV.userId, DEV.orgId,
    (tx) => budget.budgetFor(tx, { scriptId, projectId: DEV.projectId }),
  );
  const keyFor = (lead: Lead): string => {
    const hit = costumes.find((c) => c.character === lead.name && c.changeKey.endsWith(`:${lead.firstSceneKey}`));
    if (hit === undefined) throw new Error(`no derived costume for ${lead.name} at ${lead.firstSceneKey}`);
    return hit.changeKey;
  };
  const [alexei, maria, dubrov] = leads as [Lead, Lead, Lead];
  const keys = { alexei: keyFor(alexei), maria: keyFor(maria), dubrov: keyFor(dubrov) };

  // Images first, outside the transaction: a PUT to storage is not something a
  // rollback undoes, and a row pointing at bytes that exist is the safe order.
  const images = [
    { board: DEMO.boards[0], bytes: png(96, 64, FLAT.boards[0]) },
    { board: DEMO.boards[0], bytes: png(96, 64, FLAT.boards[1]) },
    { board: DEMO.boards[1], bytes: png(96, 64, FLAT.boards[2]) },
    { board: DEMO.boards[1], bytes: png(96, 64, FLAT.boards[3]) },
  ].map((i) => {
    const sha = createHash('sha256').update(i.bytes).digest('hex');
    return { ...i, sha, key: core.storageKeyFor(DEV.orgId, DEV.projectId, sha) };
  });
  for (const i of images) await storage.put(i.key, new Uint8Array(i.bytes), 'image/png');

  await sql.begin(async (tx) => {
    // vendors: fixed ids. One is `preferred`, which the CHECK requires be
    // attributed to a person and a time.
    await tx`
      insert into vendors (id, org_id, name, kind, contact_name, phone, city, notes,
                           standing, standing_note, standing_set_by, standing_set_at, created_by) values
        (${DEMO.vendors[0]}::uuid, ${DEV.orgId}::uuid, 'Vesna Tailoring',          'tailor',     'V. Petrović', '+91 98200 00001', 'Mumbai', 'Seeded demo vendor.',
         'preferred', 'Reliable on period uniforms.', ${DEV.userId}::uuid, now(), ${DEV.userId}::uuid),
        (${DEMO.vendors[1]}::uuid, ${DEV.orgId}::uuid, 'Dragutin Fabrics',         'fabric',     null,          '+91 98200 00002', 'Mumbai', 'Seeded demo vendor.',
         'none', null, null, null, ${DEV.userId}::uuid),
        (${DEMO.vendors[2]}::uuid, ${DEV.orgId}::uuid, 'Milosavljević Embroidery', 'embroidery', null,          null,              'Pune',   'Seeded demo vendor.',
         'none', null, null, null, ${DEV.userId}::uuid),
        (${DEMO.vendors[3]}::uuid, ${DEV.orgId}::uuid, 'Harbour Costume Rentals',  'rental',     null,          null,              'Mumbai', 'Seeded demo vendor.',
         'none', null, null, null, ${DEV.userId}::uuid)
      on conflict (id) do nothing`;

    await tx`
      insert into costume_vendor_assignments (org_id, script_id, change_key, vendor_id, role, note, created_by) values
        (${DEV.orgId}::uuid, ${scriptId}::uuid, ${keys.alexei}, ${DEMO.vendors[0]}::uuid, 'making',     'Seeded demo assignment.', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${scriptId}::uuid, ${keys.alexei}, ${DEMO.vendors[1]}::uuid, 'supplying',  'Seeded demo assignment.', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${scriptId}::uuid, ${keys.dubrov}, ${DEMO.vendors[2]}::uuid, 'embroidery', 'Seeded demo assignment.', ${DEV.userId}::uuid)
      on conflict (script_id, change_key, vendor_id, role) do nothing`;

    /*
     * wardrobe_spend: three invoices a designer could have entered. Amounts are
     * integer MINOR units (paise) and the right ORDER OF MAGNITUDE for one
     * costume's making, nothing more precise. Marked by org, which is what lets
     * /budget label the variance as sample data rather than this production's.
     */
    await tx`
      insert into wardrobe_spend (id, org_id, script_id, kind, change_key, amount_minor, currency,
                                  payee, reference, incurred_on, note, created_by) values
        (${DEMO.invoices[0]}::uuid, ${DEV.orgId}::uuid, ${scriptId}::uuid, 'invoice', ${keys.alexei}, 1250000, 'INR',
         'Vesna Tailoring',   'DEMO-INV-0001', '2026-09-12', 'Seeded demo invoice.', ${DEV.userId}::uuid),
        (${DEMO.invoices[1]}::uuid, ${DEV.orgId}::uuid, ${scriptId}::uuid, 'invoice', ${keys.alexei},  480000, 'INR',
         'Dragutin Fabrics',  'DEMO-INV-0002', '2026-09-15', 'Seeded demo invoice.', ${DEV.userId}::uuid),
        (${DEMO.invoices[2]}::uuid, ${DEV.orgId}::uuid, ${scriptId}::uuid, 'invoice', ${keys.maria},   720000, 'INR',
         'Vesna Tailoring',   'DEMO-INV-0003', '2026-09-20', 'Seeded demo invoice.', ${DEV.userId}::uuid)
      on conflict (id) do nothing`;

    // moodboards: one character board, one costume board keyed on a derived key.
    await tx`
      insert into moodboards (id, org_id, project_id, subject_kind, character_id, script_id, costume_key, name, created_by) values
        (${DEMO.boards[0]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'character', ${alexei.id}::uuid, null, null,
         'Lead — palette and texture (demo)', ${DEV.userId}::uuid),
        (${DEMO.boards[1]}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'costume', null, ${scriptId}::uuid, ${keys.maria},
         'Day wear references (demo)', ${DEV.userId}::uuid)
      on conflict (id) do nothing`;

    // moodboard_images: the CHECKs demand storage_key end in content_hash and
    // match the orgs/…/projects/…/<sha> shape — both hold by derivation.
    // A board this tier has already filled is not filled again, whatever it now
    // holds: tier R redraws these images in place, so their keys no longer match
    // the ones drawn here and ON CONFLICT alone would add them a second time.
    const filled = new Set((await tx<{ moodboard_id: string }[]>`
      select distinct moodboard_id from moodboard_images where moodboard_id = any(${[...DEMO.boards]}::uuid[])`).map((r) => r.moodboard_id));
    for (const i of images) {
      if (filled.has(i.board)) continue;
      await tx`
        insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
        values (${DEV.orgId}::uuid, ${i.board}::uuid, ${i.key}, ${i.sha}, ${i.bytes.length}, 'image/png', ${DEV.userId}::uuid)
        on conflict (moodboard_id, storage_key) do nothing`;
    }
  });
  log(`  tier E  4 vendors · 3 assignments · 3 invoices · 2 moodboards (${images.length} generated PNGs)`);
}

/* ── TIER F · the operation log ────────────────────────────────────────────── */

/**
 * Four operations a person could have made: two approvals, one merge of two
 * consecutive scenes, one tag. APPEND-ONLY, through `appendOperation`, which
 * computes `seq`; every SceneRef is built from a row `loadBreakdown` returned,
 * so nothing here could reference a scene that is not there.
 *
 * ── DO NOT FABRICATE A LOG THAT COULD NOT HAVE BEEN PRODUCED ──
 *
 * After appending, the breakdown is re-read and ASSERTED: four operations
 * applied, zero conflicts. A merge the engine would have refused, or a ref it
 * cannot resolve, THROWS rather than being left in the log for /history to
 * render as a thing that happened. The tag's text is read from the scene body
 * at seed time, not typed here.
 *
 * Idempotent by presence: the log is append-only, so a second run finds the
 * dev user's operations on this script and appends nothing.
 */
async function tierF(
  sql: postgres.Sql,
  orgContext: Awaited<ReturnType<typeof api>>['orgContext'],
  sceneDto: Awaited<ReturnType<typeof api>>['sceneDto'],
  store: Awaited<ReturnType<typeof api>>['store'],
  scriptId: string,
  log: (s: string) => void,
): Promise<void> {
  const [existing] = await sql<{ n: string }[]>`
    select count(*)::text as n from breakdown_operations
    where script_id = ${scriptId}::uuid and created_by = ${DEV.userId}::uuid`;
  if (Number(existing?.n ?? 0) > 0) {
    log(`  tier F  ${existing?.n} operations already present — append-only log, not re-appended`);
    return;
  }

  await orgContext.withOrgContext(sql, DEV.userId, DEV.orgId, async (tx) => {
    const { scenes } = await sceneDto.loadBreakdown(tx, scriptId);
    // Fifteen parsed scenes are expected; the indices below are chosen from the
    // live list, and anything shorter is a changed fixture rather than a seed
    // that quietly does less.
    if (scenes.length < 11) throw new Error(`fixture changed: expected ≥11 scenes, found ${scenes.length}`);
    const ref = (i: number) => {
      const sc = scenes[i];
      if (sc === undefined) throw new Error(`no scene at index ${i}`);
      return {
        fingerprint: sc.fingerprint, slugFingerprint: sc.slugFingerprint,
        slugOccurrence: sc.slugOccurrence, index: sc.index,
        displayNumber: sc.displayNumber, slug: sc.slug,
      };
    };
    const who = { orgId: DEV.orgId, projectId: DEV.projectId, scriptId, userId: DEV.userId };

    await store.appendOperation(tx, who, { kind: 'approve', targets: [ref(0)] });
    await store.appendOperation(tx, who, { kind: 'approve', targets: [ref(1)] });
    await store.appendOperation(tx, who, { kind: 'merge', targets: [ref(9), ref(10)] });
    // 'music' is the one enabled element category (0020). The text is a span
    // read from the scene body — the thing a tag records — never a literal here.
    const tagged = scenes[3];
    if (tagged === undefined) throw new Error('no scene at index 3');
    const span = tagged.body.replace(/\s+/g, ' ').trim().slice(0, 48);
    await store.appendOperation(tx, who, {
      kind: 'tag', category: 'music', at: ref(3), text: span, propagated: false,
    });

    // THE ASSERTION. A log /history will render must be one the engine accepts.
    const after = await sceneDto.loadBreakdown(tx, scriptId);
    if (after.conflicts.length !== 0 || after.applied !== 4) {
      throw new Error(
        `seeded operations do not replay cleanly: applied=${after.applied} conflicts=${after.conflicts.length} ` +
        `— refusing to leave a log the engine would not have produced`,
      );
    }
  });
  log('  tier F  4 operations appended (2 approve · 1 merge · 1 tag) — replay: 4 applied, 0 conflicts');
}

/* ── ANALYSES · only through the fake provider's own path ──────────────────── */

/**
 * scene_analyses is MODEL OUTPUT. Nothing is hand-written into it under any
 * flag. This runs `analyseScript` with the FAKE provider — the same path the
 * API's analyse route takes — which writes provider = 'fake', mood_declined,
 * and the brief "No brief.", and four screens already label exactly that.
 * Default on for `seed:demo`; `--no-analyse` leaves the table empty, which is
 * also honest and tests less.
 *
 * Idempotent: current analyses present for the script means nothing to do.
 */
async function analyses(
  sql: postgres.Sql,
  orgContext: Awaited<ReturnType<typeof api>>['orgContext'],
  analyse: Awaited<ReturnType<typeof api>>['analyse'],
  scriptId: string,
  log: (s: string) => void,
): Promise<void> {
  const [existing] = await sql<{ n: string }[]>`
    select count(*)::text as n from scene_analyses where script_id = ${scriptId}::uuid and is_current`;
  if (Number(existing?.n ?? 0) > 0) {
    log(`  analyses  ${existing?.n} current analyses already present — not re-run`);
    return;
  }
  const job = await orgContext.withOrgContext(sql, DEV.userId, DEV.orgId, (tx) =>
    analyse.analyseScript(tx, { orgId: DEV.orgId, scriptId, providerName: 'fake', scope: 'all' }),
  );
  log(
    `  analyses  fake provider · ${job.scenesDone}/${job.scenesTotal} scenes · ` +
    `${job.providerFailures} provider failures · model ${job.model}`,
  );
}

/* ── COUNTS · read from the database, never tallied by hand ───────────────── */

/**
 * One count per table, scoped to the demo org where the table has `org_id`
 * and total otherwise. Enumerated from information_schema rather than a list
 * here, so a forty-ninth table shows up without anyone editing this file.
 */
export async function counts(sql: postgres.Sql): Promise<Counts> {
  const tables = await sql<{ table_name: string; scoped: boolean }[]>`
    select t.table_name,
           exists (select 1 from information_schema.columns c
                   where c.table_schema = 'public' and c.table_name = t.table_name
                     and c.column_name = 'org_id') as scoped
    from information_schema.tables t
    where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
    order by t.table_name`;
  const out: Counts = {};
  for (const t of tables) {
    const [row] = t.scoped
      ? await sql<{ n: string }[]>`
          select count(*)::text as n from ${sql(t.table_name)} where org_id = ${DEV.orgId}::uuid`
      : await sql<{ n: string }[]>`select count(*)::text as n from ${sql(t.table_name)}`;
    out[t.table_name] = Number(row?.n ?? 0);
  }
  return out;
}

export function formatCounts(c: Counts): string {
  const width = Math.max(...Object.keys(c).map((k) => k.length));
  return Object.entries(c)
    .map(([k, n]) => `  ${k.padEnd(width)}  ${String(n).padStart(5)}`)
    .join('\n');
}



/* ── TIER G · the Tailor Network (prototype parity, Prompt 3) ───────────────── */

/**
 * Five invented workshops — tier E's four, given the profile fields the design
 * shows, and one factory — with branches, tags, a generated cover each, six to
 * ten catalogue pieces, a review on four of them, five orders across every
 * state with dates spread so every stat computes (on time, late, overdue, due
 * soon, draft), three other clients and two study materials. Every image is a
 * flat colour generated here; nothing binary is committed. Idempotent: fixed
 * ids and ON CONFLICT DO NOTHING, so a second `pnpm dev --demo` adds nothing.
 */
async function tierG(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  const vendors = [...DEMO.vendors, DEMO.factory];
  const palette: readonly (readonly [number, number, number])[] = FLAT.workshops;
  const put = async (bytes: Buffer, type: string): Promise<{ sha: string; key: string; size: number }> => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), type);
    return { sha, key, size: bytes.length };
  };
  const covers = [];
  for (const [i] of vendors.entries()) covers.push(await put(png(120, 80, palette[i] as [number, number, number]), 'image/png'));
  const pieces: { vendor: string; title: string; category: string; year: number; img: { sha: string; key: string; size: number } }[] = [];
  const TITLES = ['Frock coat', 'Waistcoat', 'Day dress', 'Field jacket', 'Evening gown', 'Kurta set', 'Cape', 'Trousers', 'Blouse', 'Overcoat'];
  const CATS = ['Coat', 'Vest', 'Dress', 'Jacket', 'Dress', 'Ethnic', 'Outerwear', 'Trouser', 'Top', 'Coat'];
  for (const [vi, vendor] of vendors.entries()) {
    const n = 6 + (vi % 5);
    for (let k = 0; k < n; k += 1) {
      const img = await put(png(80, 100, palette[(vi + k) % palette.length] as [number, number, number]), 'image/png');
      pieces.push({ vendor, title: TITLES[k % TITLES.length] as string, category: CATS[k % CATS.length] as string, year: 2018 + ((vi + k) % 8), img });
    }
  }
  const guide = await put(Buffer.from('%PDF-1.4\n% Demo study material, generated by the seed.\n%%EOF\n'), 'application/pdf');
  const [alexei, maria] = leads as [Lead, Lead, Lead];

  await sql.begin(async (tx) => {
    await tx`
      insert into vendors (id, org_id, name, kind, city, notes, created_by) values
        (${DEMO.factory}::uuid, ${DEV.orgId}::uuid, 'Lantern Garment Works', 'factory', 'Tiruppur', 'Seeded demo vendor.', ${DEV.userId}::uuid)
      on conflict (id) do nothing`;
    const profile: readonly [string, string, string, string, number, number, string][] = [
      ['Period coats, hand finishing and ageing effects', 'Period military costume, hand-stitched buttonholes, custom ageing.', 'V. Petrović', '12 Mill Lane, Andheri', 14, 1992, 'https://vesna-tailoring.example'],
      ['Wool, velvet and antique trims', 'Suiting wool, cotton velvet, brass and horn trims, sampled on request.', 'D. Fabri', 'Shop 4, Cloth Market', 6, 2004, 'https://dragutin-fabrics.example'],
      ['Hand embroidery for period and bridal wear', 'Zari, aari and sequin work; panels mounted for close-ups.', 'M. Kovač', '7 Lotus Court', 22, 1987, 'https://milosavljevic-embroidery.example'],
      ['Rental wardrobe with on-set fittings', 'Uniforms and period day wear to hire, altered to fit.', 'H. Marsh', 'Unit 9, Harbour Road', 9, 2011, 'https://harbour-rentals.example'],
      ['Short-run garment production', 'Batch production for crowds and multiples, cut from approved patterns.', 'L. Anand', 'Plot 22, SIPCOT', 140, 2015, 'https://lantern-works.example'],
    ];
    for (const [i, vendor] of vendors.entries()) {
      const [tagline, speciality, master, address, team, founded, website] = profile[i] as (typeof profile)[number];
      const c = covers[i] as { sha: string; key: string };
      await tx`
        update vendors set tagline = ${tagline}, speciality = ${speciality}, master_tailor = ${master},
          address = ${address}, team_size = ${team}, founded_year = ${founded}, website = ${website},
          cover_storage_key = ${c.key}, cover_sha256 = ${c.sha}, cover_media_type = 'image/png',
          video_url = ${i === 0 ? 'https://video.example/workshop-walkthrough' : null},
          video_set_by = ${i === 0 ? DEV.userId : null}::uuid, video_set_at = ${i === 0 ? new Date('2026-10-02T10:00:00Z') : null}
        where id = ${vendor}::uuid and tagline is null`;
    }
    const tags: readonly [number, string][] = [
      [0, 'Military'], [0, 'Period'], [0, 'Ageing'], [1, 'Wool'], [1, 'Velvet'], [2, 'Zari'], [2, 'Bridal'],
      // A rental house's fittings are a service, not something it makes: tier R files "On-set fittings" as one.
      [3, 'Uniforms'], [4, 'Multiples'], [4, 'Crowd'],
    ];
    for (const [vi, tag] of tags) {
      await tx`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
        values (${DEV.orgId}::uuid, ${vendors[vi]}::uuid, 'category', ${tag}, ${DEV.userId}::uuid) on conflict do nothing`;
    }
    const [hasBranches] = await tx<{ n: string }[]>`select count(*)::text as n from vendor_branches where vendor_id = ${vendors[0]}::uuid`;
    if (Number(hasBranches?.n ?? 0) === 0) {
      await tx`insert into vendor_branches (org_id, vendor_id, label, address, created_by) values
        (${DEV.orgId}::uuid, ${vendors[0]}::uuid, 'Andheri', '12 Mill Lane', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${vendors[0]}::uuid, 'Pune', 'FC Road workshop', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${vendors[2]}::uuid, 'Old City', '7 Lotus Court', ${DEV.userId}::uuid)`;
      for (const p of pieces) {
        await tx`insert into library_items (org_id, library, vendor_id, title, category, year, storage_key, sha256, media_type, byte_size, created_by)
          values (${DEV.orgId}::uuid, 'vendor_work', ${p.vendor}::uuid, ${p.title}, ${p.category}, ${p.year},
                  ${p.img.key}, ${p.img.sha}, 'image/png', ${p.img.size}, ${DEV.userId}::uuid)`;
      }
      await tx`insert into library_items (org_id, library, vendor_id, title, note, created_by) values
        (${DEV.orgId}::uuid, 'vendor_capability', ${vendors[0]}::uuid, 'Hand-stitched buttonholes', 'Visible at close range.', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, 'vendor_capability', ${vendors[0]}::uuid, 'Distressed greatcoats', 'Tea staining and controlled tearing.', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, 'vendor_capability', ${vendors[2]}::uuid, 'Mounted zari panels', null, ${DEV.userId}::uuid)`;
      await tx`insert into vendor_clients (org_id, vendor_id, name, kind, note, created_by) values
        (${DEV.orgId}::uuid, ${vendors[0]}::uuid, 'Northlight Pictures', 'production', 'A period series last season.', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${vendors[0]}::uuid, 'A. Okafor', 'personal', 'Bespoke suits, recurring.', ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${vendors[2]}::uuid, 'Seaside Theatre Company', 'other', null, ${DEV.userId}::uuid)`;
      for (const [vi, rating, comment] of [[0, 5, 'Clean finishing; delivered fittings on time.'], [1, 4, 'Good samples, slow to quote.'], [2, 5, null], [3, 3, 'Fine for background wear.']] as const) {
        await tx`insert into reviews (org_id, vendor_id, rating, comment, created_by)
          values (${DEV.orgId}::uuid, ${vendors[vi]}::uuid, ${rating}, ${comment}, ${DEV.userId}::uuid) on conflict do nothing`;
      }
    }
    await tx`insert into vendor_documents (id, org_id, vendor_id, title, url, note, created_by) values
      (${DEMO.documents[0]}::uuid, ${DEV.orgId}::uuid, ${vendors[0]}::uuid, 'Sizing chart', 'https://docs.example/sizing-chart', 'The chart the workshop measures against.', ${DEV.userId}::uuid)
      on conflict (id) do nothing`;
    await tx`insert into vendor_documents (id, org_id, vendor_id, title, storage_key, sha256, byte_size, filename, note, created_by) values
      (${DEMO.documents[1]}::uuid, ${DEV.orgId}::uuid, ${vendors[0]}::uuid, 'Ageing guide', ${guide.key}, ${guide.sha}, ${guide.size}, 'ageing-guide.pdf', 'Generated by the demo seed.', ${DEV.userId}::uuid)
      on conflict (id) do nothing`;

    // Five orders to the first workshop, dated so every stat computes: one on
    // time, one late, one in progress and overdue, one sent and due soon, one draft.
    const today = new Date();
    const day = (offset: number): string => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
    const orders: readonly [string, string, string, string, string | null, string | null, string | null][] = [
      [DEMO.orders[0], 'Lead greatcoat', 'delivered', day(-60), day(-35), day(-38), alexei.id],
      [DEMO.orders[1], 'Lead dress uniform', 'delivered', day(-50), day(-30), day(-26), alexei.id],
      [DEMO.orders[2], 'Day dress, two copies', 'in_progress', day(-20), day(-3), null, maria.id],
      [DEMO.orders[3], 'Travelling cape', 'sent', day(-4), day(9), null, maria.id],
      [DEMO.orders[4], 'Background waistcoats', 'draft', day(0), null, null, null],
    ];
    for (const [oid, title, status, ordered, due, delivered, character] of orders) {
      const inserted = await tx<{ id: string }[]>`
        insert into purchase_orders (id, org_id, project_id, vendor_id, title, character_id, status, ordered_on, due_on, delivered_on, currency, created_by)
        values (${oid}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendors[0]}::uuid, ${title}, ${character}::uuid,
                ${status}, ${ordered}, ${due}, ${delivered}, 'INR', ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`;
      if (inserted.length === 0) continue;
      await tx`insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, sort, created_by) values
        (${DEV.orgId}::uuid, ${oid}::uuid, 'Fabric', 3.5, 'm', 90000, 0, ${DEV.userId}::uuid),
        (${DEV.orgId}::uuid, ${oid}::uuid, 'Making', 1, 'pc', 650000, 1, ${DEV.userId}::uuid)`;
    }
  });
  log(`  tier G  ${vendors.length} workshops · ${pieces.length} catalogue pieces · 5 orders · 4 reviews · 3 clients · 2 documents`);
}


/* ── TIER H · the Tailor Network, part 2 (prototype parity, Prompt 4) ──────── */

/**
 * Six patterns (a generated one-page PDF each, with a flat-colour preview),
 * three material requests with reference photos, a six-message team thread
 * from two members (an invented colleague joins the demo org for it), eight
 * inventory items including low and out, two quotes with lines, four couriers
 * and five shipments across every status. Idempotent by fixed ids and by
 * "already present" checks; nothing binary is committed.
 */
async function tierH(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from patterns where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) {
    log(`  tier H  already present (${present?.n} patterns) — not re-seeded`);
    return;
  }
  const put = async (bytes: Buffer, type: string): Promise<{ sha: string; key: string; size: number }> => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), type);
    return { sha, key, size: bytes.length };
  };
  const [vendor, fabric] = [DEMO.vendors[0], DEMO.vendors[1]];
  const [alexei, maria] = leads as [Lead, Lead, Lead];
  const PATTERNS: readonly [string, string, string, string | null][] = [
    ['Greatcoat block', 'coat', '3', alexei.id], ['Dress uniform jacket', 'jacket', '2', alexei.id],
    ['Day dress bodice', 'dress', '1', maria.id], ['Travelling cape', 'cape', '1', maria.id],
    ['Waistcoat, background', 'vest', '4', null], ['Trouser block', 'trouser', '2', null],
  ];
  const files = [];
  for (const [i, [name]] of PATTERNS.entries()) {
    const pdf = await put(Buffer.from(`%PDF-1.4\n% Demo pattern: ${name}\n%%EOF\n`), 'application/pdf');
    const preview = await put(png(120, 90, FLAT.patternPreview(i)), 'image/png');
    files.push({ pdf, preview });
  }
  const photo = await put(png(80, 80, FLAT.requestPhoto), 'image/png');

  await sql.begin(async (tx) => {
    await tx`insert into users (id, email, display_name) values (${DEMO.colleague}::uuid, 'mira.sethi@demo.example', 'Mira Sethi')
             on conflict (id) do nothing`;
    await tx`insert into memberships (org_id, user_id, role) values (${DEV.orgId}::uuid, ${DEMO.colleague}::uuid, 'designer')
             on conflict do nothing`;
    for (const [i, [name, garment, version, character]] of PATTERNS.entries()) {
      const f = files[i] as { pdf: { sha: string; key: string; size: number }; preview: { sha: string; key: string; size: number } };
      await tx`
        insert into patterns (org_id, name, garment, version_label, vendor_id, character_id, file_storage_key, file_sha256,
          file_media_type, file_byte_size, file_name, preview_storage_key, preview_sha256, preview_media_type, preview_byte_size, created_by)
        values (${DEV.orgId}::uuid, ${name}, ${garment}, ${version}, ${vendor}::uuid, ${character}::uuid, ${f.pdf.key}, ${f.pdf.sha},
          'application/pdf', ${f.pdf.size}, ${`${garment}-v${version}.pdf`}, ${f.preview.key}, ${f.preview.sha}, 'image/png', ${f.preview.size},
          ${DEV.userId}::uuid)`;
    }
    const REQUESTS: readonly [string, string, string | null, string, string, string][] = [
      [DEMO.requests[0], 'Brass buttons, domed', alexei.id, '24 pieces', 'priority', 'approved'],
      [DEMO.requests[1], 'Charcoal wool, 14 oz', alexei.id, '6 metres', 'standard', 'open'],
      [DEMO.requests[2], 'Lining silk, oxblood', maria.id, '4 metres', 'urgent', 'ordered'],
    ];
    for (const [rid, title, character, qty, urgency, status] of REQUESTS) {
      await tx`
        insert into material_requests (id, org_id, project_id, vendor_id, title, direction, character_id, quantity, urgency, status, spec, created_by)
        values (${rid}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, ${title}, 'arrange', ${character}::uuid, ${qty},
          ${urgency}, ${status}, 'Match the sample sent last week.', ${DEV.userId}::uuid)
        on conflict (id) do nothing`;
      await tx`insert into library_items (org_id, library, request_id, title, storage_key, sha256, media_type, byte_size, created_by)
        values (${DEV.orgId}::uuid, 'request_ref', ${rid}::uuid, 'Reference swatch', ${photo.key}, ${photo.sha}, 'image/png', ${photo.size}, ${DEV.userId}::uuid)`;
    }
    const [thread] = await tx<{ id: string }[]>`
      insert into message_threads (org_id, kind, vendor_id, created_by) values (${DEV.orgId}::uuid, 'vendor', ${vendor}::uuid, ${DEV.userId}::uuid)
      on conflict (vendor_id) where kind = 'vendor' do update set kind = excluded.kind returning id`;
    const MESSAGES: readonly [string, string, string | null, number][] = [
      [DEV.userId, 'Sent the button sample by courier this morning.', DEMO.requests[0], 5],
      [DEMO.colleague, 'Their quote on the greatcoat came in over budget — worth a call?', null, 4],
      [DEV.userId, 'Yes. Ask if the hand-finishing can move to the collar only.', null, 4],
      [DEMO.colleague, 'Wool is on order; they expect it Thursday.', DEMO.requests[1], 2],
      [DEV.userId, 'Good. Fitting for the lead is pencilled for Friday.', null, 1],
      [DEMO.colleague, 'Lining silk shipped — reference in the request.', DEMO.requests[2], 0],
    ];
    for (const [author, body, request, daysAgo] of MESSAGES) {
      await tx`insert into messages (org_id, thread_id, body, request_id, created_by, created_at)
        values (${DEV.orgId}::uuid, ${thread?.id ?? ''}::uuid, ${body}, ${request}::uuid, ${author}::uuid, now() - make_interval(days => ${daysAgo}))`;
    }
    const ITEMS: readonly [string, string, string, number, number | null, number | null, string][] = [
      ['Charcoal wool, 14 oz', 'fabric', 'm', 18, 30, 8, vendor], ['Oxblood lining silk', 'fabric', 'm', 3, 12, 5, vendor],
      ['Domed brass buttons', 'button', 'pc', 0, 48, 24, vendor], ['Horn toggles', 'button', 'pc', 36, 40, 12, vendor],
      ['Gold braid', 'trim', 'm', 9, null, 4, vendor], ['Shoulder boards', 'accessory', 'set', 2, 4, 2, vendor],
      ['Cotton velvet, black', 'fabric', 'm', 40, 40, 10, fabric], ['Silk thread, oxblood', 'trim', 'spool', 0, 6, 2, fabric],
    ];
    for (const [name, category, unit, onHand, received, reorder, at] of ITEMS) {
      await tx`insert into inventory_items (org_id, name, category, unit, on_hand, received, reorder_level, vendor_id, created_by)
        values (${DEV.orgId}::uuid, ${name}, ${category}, ${unit}, ${onHand}, ${received}, ${reorder}, ${at}::uuid, ${DEV.userId}::uuid)`;
    }
    for (const [qid, title, status, budget] of [[DEMO.quotes[0], 'Lead greatcoat', 'under_review', 900000], [DEMO.quotes[1], 'Travelling cape', 'draft', null]] as const) {
      await tx`insert into style_quotes (id, org_id, project_id, vendor_id, title, status, currency, approved_budget_minor, created_by)
        values (${qid}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, ${title}, ${status}, 'INR', ${budget}, ${DEV.userId}::uuid)
        on conflict (id) do nothing`;
    }
    const LINES: readonly [string, string, string, number | null, number | null, number][] = [
      [DEMO.quotes[0], 'labor', 'Cutting and making', 18, 35000, 630000],
      [DEMO.quotes[0], 'labor', 'Hand finishing', 6, 40000, 240000],
      [DEMO.quotes[0], 'embroidery_pattern', 'Collar embroidery', null, null, 120000],
      [DEMO.quotes[0], 'misc_shipping', 'Courier to set', null, null, 18000],
      [DEMO.quotes[1], 'labor', 'Making', 8, 30000, 240000],
      [DEMO.quotes[1], 'misc_shipping', 'Courier to set', null, null, 12000],
    ];
    for (const [i, [qid, section, label, hours, rate, amount]] of LINES.entries()) {
      await tx`insert into style_quote_lines (org_id, quote_id, section, label, hours, rate_minor, amount_minor, sort, created_by)
        values (${DEV.orgId}::uuid, ${qid}::uuid, ${section}, ${label}, ${hours}, ${rate}, ${amount}, ${i}, ${DEV.userId}::uuid)`;
    }
    const COURIERS: readonly [string, string, string | null, string | null, number | null][] = [
      [DEMO.couriers[0], 'Swift Parcel', 'Express', '1–2 days', 25000], [DEMO.couriers[1], 'Metro Courier', 'Same day', 'Same day', 40000],
      [DEMO.couriers[2], 'Road Freight Co', 'Surface', '4–6 days', 12000], [DEMO.couriers[3], 'Studio runner', null, null, null],
    ];
    for (const [cid, name, service, days, cost] of COURIERS) {
      await tx`insert into couriers (id, org_id, name, service, usual_days, usual_cost_minor, currency, tracking_url_pattern, created_by)
        values (${cid}::uuid, ${DEV.orgId}::uuid, ${name}, ${service}, ${days}, ${cost}, ${cost === null ? null : 'INR'},
          ${cost === null ? null : 'https://track.example/{ref}'}, ${DEV.userId}::uuid)
        on conflict (id) do nothing`;
    }
    const today = new Date();
    const day = (offset: number): string => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
    // [title, from, to, courier, status, shipped, due, delivered, cost] — one on time, one late.
    const SHIPMENTS: readonly [string, string, string, string, string, string | null, string | null, string | null, number | null][] = [
      ['Fitting toiles to set', 'Workshop', 'Stage 4', DEMO.couriers[0], 'delivered', day(-9), day(-8), day(-8), 25000],
      ['Greatcoat for approval', 'Workshop', 'Production office', DEMO.couriers[1], 'delivered', day(-6), day(-5), day(-4), 40000],
      ['Wool from the mill', 'Cloth Market', 'Workshop', DEMO.couriers[2], 'in_transit', day(-2), day(2), null, 12000],
      ['Buttons sample', 'Production office', 'Workshop', DEMO.couriers[0], 'pickup_pending', day(0), day(1), null, 25000],
      ['Lining silk', 'Cloth Market', 'Workshop', DEMO.couriers[3], 'cancelled', day(-3), null, null, null],
    ];
    for (const [title, from, to, courier, status, shipped, due, delivered, cost] of SHIPMENTS) {
      await tx`insert into shipments (org_id, project_id, title, from_label, to_label, vendor_id, courier_id, tracking_ref, cost_minor, currency,
          status, shipped_on, due_on, delivered_on, created_by)
        values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${title}, ${from}, ${to}, ${vendor}::uuid, ${courier}::uuid, 'DEMO-TRK-1',
          ${cost}, ${cost === null ? null : 'INR'}, ${status}, ${shipped}, ${due}, ${delivered}, ${DEV.userId}::uuid)`;
    }
  });
  log('  tier H  6 patterns · 3 requests · 6 messages from 2 members · 8 inventory items · 2 quotes · 4 couriers · 5 shipments');
}


/* ── TIER I · Designer Home, part 1 (prototype parity, Prompt 5) ───────────── */

/**
 * Three invented personal clients, eight closet pieces with flat-colour
 * images, six invented brands (two linked to the demo production), nine shop
 * bookmarks on `.example` addresses — no real business is named anywhere —
 * four saved articles and five research notes for the development user.
 */
async function tierI(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from brands where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier I  already present — not re-seeded'); return; }
  const CLOSET: readonly [string, string, string, number][] = [
    ['Waxed field jacket', 'Loom & Lantern', 'outerwear', 2019], ['Linen overshirt', 'Fernhill Studio', 'top', 2021],
    ['High-waisted trousers', 'Marlow & Pike', 'bottom', 2018], ['Bias-cut slip dress', 'Saltmarsh', 'dress', 2020],
    ['Chelsea boots', 'Cobble Row', 'footwear', 2017], ['Silk scarf, block print', 'Indigo Yard', 'accessory', 2022],
    ['Tweed waistcoat', 'Marlow & Pike', 'top', 2016], ['Felt fedora', 'Hatter Lane', 'accessory', 2015],
  ];
  const images = [];
  for (const [i] of CLOSET.entries()) {
    const bytes = png(80, 100, FLAT.closet(i));
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    images.push({ sha, key, size: bytes.length });
  }
  await sql.begin(async (tx) => {
    await tx`insert into personal_clients (org_id, name, focus, city, email, note, created_by) values
      (${DEV.orgId}::uuid, 'A. Okafor', 'Bespoke suits', 'Mumbai', 'a.okafor@demo.example', 'Recurring, two fittings a season.', ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, 'R. Lindqvist', 'Wedding wear', 'Pune', null, null, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, 'S. Mehra', 'Festival wear', 'Delhi', 's.mehra@demo.example', null, ${DEV.userId}::uuid)`;
    for (const [i, [title, brand, category, year]] of CLOSET.entries()) {
      const img = images[i] as { sha: string; key: string; size: number };
      await tx`insert into library_items (org_id, library, title, brand, category, year, storage_key, sha256, media_type, byte_size, created_by)
        values (${DEV.orgId}::uuid, 'closet', ${title}, ${brand}, ${category}, ${year}, ${img.key}, ${img.sha}, 'image/png', ${img.size}, ${DEV.userId}::uuid)`;
    }
    const BRANDS: readonly [string, string, number, string, readonly string[], boolean][] = [
      ['Loom & Lantern', 'Jaipur', 2011, 'Hand-block prints and waxed cotton.', ['block print', 'outerwear'], true],
      ['Fernhill Studio', 'Bengaluru', 2015, 'Linen basics in natural dyes.', ['linen'], false],
      ['Marlow & Pike', 'Kolkata', 1998, 'Tailored tweeds and waistcoats.', ['tailoring'], true],
      ['Saltmarsh', 'Goa', 2018, 'Bias-cut silks.', ['silk', 'eveningwear'], false],
      ['Indigo Yard', 'Ahmedabad', 2009, 'Indigo and resist-dyed accessories.', ['indigo'], false],
      ['Cobble Row', 'Chennai', 2012, 'Leather footwear, made to order.', ['footwear'], false],
    ];
    const ids: string[] = [];
    for (const [name, city, since, description, categories, favourite] of BRANDS) {
      const [b] = await tx<{ id: string }[]>`insert into brands (org_id, name, city, since_year, description, categories, favourite, created_by)
        values (${DEV.orgId}::uuid, ${name}, ${city}, ${since}, ${description}, ${tx.array([...categories])}, ${favourite}, ${DEV.userId}::uuid) returning id`;
      ids.push(b?.id ?? '');
    }
    for (const id of ids.slice(0, 2)) {
      await tx`insert into brand_productions (org_id, brand_id, project_id, created_by) values (${DEV.orgId}::uuid, ${id}::uuid, ${DEV.projectId}::uuid, ${DEV.userId}::uuid)`;
    }
    const SHOPS: readonly [string, string, string, readonly string[]][] = [
      ['Thread Street', 'https://thread-street.example', 'Trims and buttons', ['trims', 'buttons']],
      ['Bolt & Bobbin', 'https://bolt-bobbin.example', 'Suiting wool by the metre', ['fabric']],
      ['The Notions Shop', 'https://notions.example', 'Zips, hooks, interfacing', ['haberdashery']],
      ['Velvet House', 'https://velvet-house.example', 'Cotton and silk velvets', ['fabric']],
      ['Antique Brass Co', 'https://antique-brass.example', 'Period buttons and buckles', ['buttons', 'period']],
      ['Dye Lab', 'https://dye-lab.example', 'Dyes and mordants', ['dye']],
      ['Lace & Line', 'https://lace-line.example', 'Lace trims', ['trims']],
      ['Second Seam', 'https://second-seam.example', 'Vintage pieces for reference', ['vintage']],
      ['Pattern Paper Store', 'https://pattern-paper.example', 'Pattern paper and card', ['patterns']],
    ];
    for (const [name, url, description, tags] of SHOPS) {
      await tx`insert into shop_bookmarks (org_id, name, url, description, tags, created_by)
        values (${DEV.orgId}::uuid, ${name}, ${url}, ${description}, ${tx.array([...tags])}, ${DEV.userId}::uuid)`;
    }
    await tx`insert into saved_articles (org_id, project_id, title, url, publisher, read_minutes, note, created_by) values
      (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Ageing wool by hand', 'https://notes.example/ageing-wool', 'Costume Notes', 9, 'Tea stain, then sandpaper.', ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Reading a period buttonhole', 'https://notes.example/buttonholes', 'Costume Notes', 6, null, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, null, 'Bias cutting basics', 'https://notes.example/bias', 'Studio Journal', 12, null, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, null, 'Natural dyes, a primer', 'https://notes.example/dyes', 'Studio Journal', 15, null, ${DEV.userId}::uuid)`;
    await tx`insert into research_notes (org_id, project_id, title, body, sources, tags, created_by) values
      (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Naval insignia, early 1800s', 'Epaulettes by rank; check the collar lace.', ${tx.array(['https://archive.example/insignia'])}, ${tx.array(['period', 'uniform'])}, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Winter field coats', 'Double-breasted, wool, grey-brown.', ${tx.array([] as string[])}, ${tx.array(['outerwear'])}, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, null, 'Block-print suppliers', 'Two to visit next month.', ${tx.array([] as string[])}, ${tx.array(['sourcing'])}, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, null, 'Lining silks', 'Oxblood and bottle green in stock at the mill.', ${tx.array([] as string[])}, ${tx.array([] as string[])}, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, null, 'Hat blocks', 'Felt fedora sizes 56–60.', ${tx.array([] as string[])}, ${tx.array(['accessories'])}, ${DEV.userId}::uuid)`;
  });
  log('  tier I  3 clients · 8 closet pieces · 6 brands · 9 shop bookmarks · 4 articles · 5 notes');
}


/* ── TIER J · Designer Home, part 2 — billing (prototype parity, Prompt 6) ── */

/**
 * The three demo invoices gain payment facts — one paid and linked to the first
 * workshop, one overdue, one pending — and four invented sales bills go to the
 * demo's houses and a personal client: draft, sent, paid and void, so every
 * state renders. Purchase orders across every state already exist (tier G).
 * Idempotent: skipped once any sales bill exists.
 */
async function tierJ(sql: postgres.Sql, log: (s: string) => void): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from sales_bills where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier J  already present — not re-seeded'); return; }
  const today = new Date();
  const day = (offset: number): string => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  await sql.begin(async (tx) => {
    await tx`update wardrobe_spend set vendor_id = ${DEMO.vendors[0]}::uuid, due_on = '2026-10-12', paid_on = '2026-10-05'
      where id = ${DEMO.invoices[0]}::uuid and org_id = ${DEV.orgId}::uuid`;
    await tx`update wardrobe_spend set due_on = ${day(-5)} where id = ${DEMO.invoices[1]}::uuid and org_id = ${DEV.orgId}::uuid`;
    await tx`update wardrobe_spend set due_on = ${day(14)} where id = ${DEMO.invoices[2]}::uuid and org_id = ${DEV.orgId}::uuid`;
    const [client] = await tx<{ id: string }[]>`select id from personal_clients where org_id = ${DEV.orgId}::uuid and name = 'A. Okafor'`;
    // [house, personal client, issued, due, paid, status, lines]
    const BILLS: readonly [string | null, string | null, string, string | null, string | null, string, readonly [string, number, number][]][] = [
      [DEMO.houses[1], null, day(-40), day(-10), day(-12), 'paid', [['Costume design, prep weeks 1–4', 4, 6000000], ['Fittings, lead cast', 6, 500000]]],
      [DEMO.houses[1], null, day(-6), day(24), null, 'sent', [['Costume design, prep weeks 5–8', 4, 6000000]]],
      [DEMO.houses[2], null, day(-2), day(28), null, 'draft', [['Concept boards, three looks', 3, 1500000]]],
      [null, client?.id ?? null, day(-20), null, null, 'void', [['Wedding sherwani consultation', 1, 800000]]],
    ];
    for (const [house, personal, issued, due, paid, status, lines] of BILLS) {
      if (house === null && personal === null) continue; // tier I absent: no personal client to bill
      const [b] = await tx<{ id: string }[]>`
        insert into sales_bills (org_id, production_house_id, personal_client_id, project_id, issued_on, due_on, paid_on, status, currency, created_by)
        values (${DEV.orgId}::uuid, ${house}, ${personal}, ${house === null ? null : DEV.projectId}, ${issued}, ${due}, ${paid}, ${status}, 'INR', ${DEV.userId}::uuid)
        returning id`;
      for (const [i, [description, quantity, rate]] of lines.entries()) {
        await tx`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, sort, created_by)
          values (${DEV.orgId}::uuid, ${b?.id ?? ''}::uuid, ${description}, ${quantity}, ${rate}, ${i}, ${DEV.userId}::uuid)`;
      }
    }
  });
  log('  tier J  3 invoices given payment dates (paid · overdue · pending) · 4 sales bills (paid · sent · draft · void)');
}


/* ── TIER K · Designer Home, part 3 — create (prototype parity, Prompt 7) ── */

/**
 * Two invented actors (one with saved sizes), reference images for both and
 * for the first personal client, four styling saves on flat-colour images,
 * and three tech packs — draft, sent and in review — with chosen designs; the
 * sent one carries a lead character so its print shows measurements.
 * Idempotent: skipped once any tech pack exists.
 */
async function tierK(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from tech_packs where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier K  already present — not re-seeded'); return; }
  const [, maria] = leads as [Lead, Lead, Lead];
  const image = async (i: number): Promise<{ key: string; sha: string; size: number }> => {
    const bytes = png(80, 100, FLAT.reference(i));
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    return { key, sha, size: bytes.length };
  };
  const imgs = [];
  for (let i = 0; i < 7; i += 1) imgs.push(await image(i));
  const at = (i: number) => imgs[i] as { key: string; sha: string; size: number };
  await sql.begin(async (tx) => {
    const [a] = await tx<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${DEV.orgId}::uuid, 'Mara Quill', ${DEV.userId}::uuid) returning id`;
    const [b] = await tx<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${DEV.orgId}::uuid, 'Teodor Vane', ${DEV.userId}::uuid) returning id`;
    await tx`insert into performer_measurements (performer_id, org_id, height_cm, chest_cm, waist_cm, hips_cm, preferred_unit, updated_by)
      values (${a?.id ?? ''}::uuid, ${DEV.orgId}::uuid, 170, 88, 70, 96, 'cm', ${DEV.userId}::uuid)`;
    const [client] = await tx<{ id: string }[]>`select id from personal_clients where org_id = ${DEV.orgId}::uuid and name = 'A. Okafor'`;
    const ref = async (title: string, img: { key: string; sha: string; size: number }, performer: string | null, personal: string | null) => tx`
      insert into library_items (org_id, library, title, performer_id, personal_client_id, storage_key, sha256, media_type, byte_size, created_by)
      values (${DEV.orgId}::uuid, 'm2m', ${title}, ${performer}, ${personal}, ${img.key}, ${img.sha}, 'image/png', ${img.size}, ${DEV.userId}::uuid)`;
    await ref('Front, relaxed', at(0), a?.id ?? null, null);
    await ref('Side profile', at(1), b?.id ?? null, null);
    if (client !== undefined) await ref('Fitting, first visit', at(2), null, client.id);
    const STYLING: readonly [string, string, string, string | null, number | null, number][] = [
      ['Lead hoodie, oxblood', 'tryon', 'hoodie', '#6b2d2a', 80, 3],
      ['Day tee, bottle green', 'tryon', 'tshirt', '#2f4f3a', 65, 4],
      ['Block print tee', 'print', 'tshirt', null, null, 5],
      ['Canvas bag, indigo print', 'print', 'bag', null, null, 6],
    ];
    const saves: string[] = [];
    for (const [title, mode, garment, hex, opacity, i] of STYLING) {
      const img = at(i);
      const [row] = await tx<{ id: string }[]>`
        insert into library_items (org_id, library, title, styling_mode, garment, colour_hex, opacity_pct, storage_key, sha256, media_type, byte_size, created_by)
        values (${DEV.orgId}::uuid, 'styling', ${title}, ${mode}, ${garment}, ${hex}, ${opacity}, ${img.key}, ${img.sha}, 'image/png', ${img.size}, ${DEV.userId}::uuid)
        returning id`;
      saves.push(row?.id ?? '');
    }
    const PACKS: readonly [string, string, number, string, string, string | null, readonly number[]][] = [
      ['Background waistcoats', 'Tailoring', 12, 'standard', 'draft', null, [2]],
      ['Lead day dress', 'Dresses', 2, 'urgent', 'sent', maria.id, [0, 1]],
      ['Canvas tote, crew gift', 'Accessories', 40, 'priority', 'in_review', null, [3]],
    ];
    for (const [title, category, quantity, priority, status, character, picks] of PACKS) {
      const [t] = await tx<{ id: string }[]>`
        insert into tech_packs (org_id, project_id, title, category, quantity, fabric_spec, priority, status, assigned_to, character_id, sent_at, created_by)
        values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${title}, ${category}, ${quantity}, 'As sampled', ${priority}, ${status},
          ${DEV.userId}::uuid, ${character}, ${status === 'draft' ? null : new Date().toISOString()}, ${DEV.userId}::uuid)
        returning id`;
      for (const [n, i] of picks.entries()) {
        await tx`insert into tech_pack_items (org_id, tech_pack_id, library_item_id, sort, created_by)
          values (${DEV.orgId}::uuid, ${t?.id ?? ''}::uuid, ${saves[i] ?? ''}::uuid, ${n}, ${DEV.userId}::uuid)`;
      }
    }
  });
  log('  tier K  2 actors · 3 reference images · 4 styling saves · 3 tech packs (draft · sent · in review)');
}


/* ── TIER L · Characters: profiles, palettes, hair & makeup (Prompt 8) ──── */

/**
 * Profiles for the three leads as a team would write them (gender recorded for
 * two, "not recorded" left for the third), two palettes, two hairstyle
 * references with one chosen, and contact details on the first invented actor.
 * Idempotent: skipped once any profile exists.
 */
async function tierL(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from character_profiles where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier L  already present — not re-seeded'); return; }
  const [alexei, maria, dubrov] = leads as [Lead, Lead, Lead];
  const images = [];
  for (let i = 0; i < 2; i += 1) {
    const bytes = png(80, 100, [0x3a + i * 30, 0x2a + i * 20, 0x22 + i * 10]);
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    images.push({ key, sha, size: bytes.length });
  }
  await sql.begin(async (tx) => {
    await tx`insert into character_profiles (character_id, org_id, age_text, gender, role_note, tags, updated_by) values
      (${alexei.id}::uuid, ${DEV.orgId}::uuid, '40s', 'male', 'Lead — the colonel', ${tx.array(['lead', 'uniform'])}, ${DEV.userId}::uuid),
      (${maria.id}::uuid, ${DEV.orgId}::uuid, '30s', 'female', 'Lead — the translator', ${tx.array(['lead', 'day wear'])}, ${DEV.userId}::uuid),
      (${dubrov.id}::uuid, ${DEV.orgId}::uuid, null, null, 'Supporting', ${tx.array(['supporting'])}, ${DEV.userId}::uuid)`;
    const PALETTES: readonly [string, string, string, readonly string[]][] = [
      [alexei.id, 'Field greys', 'film', ['#4a4f4a', '#6b6f5e', '#2b2d2a']],
      [maria.id, 'Winter day wear', 'personal', ['#6b2d2a', '#d9cbb3', '#2f4f3a']],
    ];
    for (const [character, name, kind, hexes] of PALETTES) {
      const [pal] = await tx<{ id: string }[]>`insert into character_palettes (org_id, character_id, name, kind, created_by)
        values (${DEV.orgId}::uuid, ${character}::uuid, ${name}, ${kind}, ${DEV.userId}::uuid) returning id`;
      for (const [i, hex] of hexes.entries()) {
        await tx`insert into palette_swatches (org_id, palette_id, hex, sort) values (${DEV.orgId}::uuid, ${pal?.id ?? ''}::uuid, ${hex}, ${i})`;
      }
    }
    for (const [i, [title, chosen]] of ([['Low chignon', true], ['Finger waves', false]] as const).entries()) {
      const img = images[i] as { key: string; sha: string; size: number };
      await tx`insert into library_items (org_id, library, title, character_id, hm_section, chosen, storage_key, sha256, media_type, byte_size, created_by)
        values (${DEV.orgId}::uuid, 'hair_makeup', ${title}, ${maria.id}::uuid, 'hair', ${chosen}, ${img.key}, ${img.sha}, 'image/png', ${img.size}, ${DEV.userId}::uuid)`;
    }
    await tx`update performers set phone = '+91 98200 00000', email = 'mara.quill@demo.example', agent = 'North Star Talent (demo)'
      where org_id = ${DEV.orgId}::uuid and name = 'Mara Quill'`;
  });
  log('  tier L  3 profiles · 2 palettes · 2 hairstyle references (1 chosen) · 1 actor contact');
}


/* ── TIER M · The Students workspace (Prompt 9) ───────────────────────────── */

/**
 * An invented second member, three assignments (a draft, one due soon, one
 * graded) with submissions from both members, two groups with posts, comments
 * and reactions, two chat threads, ten laws — title, jurisdiction, year and an
 * OFFICIAL source only, no summaries — and prints and styles for the
 * development user. Idempotent: skipped once any assignment exists.
 */
async function tierM(sql: postgres.Sql, log: (s: string) => void): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from assignments where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier M  already present — not re-seeded'); return; }
  const today = new Date();
  const day = (offset: number): string => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  await sql.begin(async (tx) => {
    const [peer] = await tx<{ id: string }[]>`insert into users (email, display_name) values ('sol.reyes@demo.example', 'Sol Reyes (demo)')
      on conflict (email) do update set display_name = excluded.display_name returning id`;
    const sol = peer?.id ?? '';
    await tx`insert into memberships (org_id, user_id, role) values (${DEV.orgId}::uuid, ${sol}::uuid, 'designer') on conflict do nothing`;
    const A = async (title: string, subject: string, marks: number | null, due: string | null, published: boolean, by: string) => {
      const [r] = await tx<{ id: string }[]>`insert into assignments (org_id, title, subject, marks, due_on, published_at, instructions, created_by)
        values (${DEV.orgId}::uuid, ${title}, ${subject}, ${marks}, ${due}, ${published ? new Date().toISOString() : null},
          'Research, sketch and annotate. Submit a PDF or a production.', ${by}::uuid) returning id`;
      return r?.id ?? '';
    };
    await A('Draft: fabric swatch book', 'Textiles', 10, day(30), false, DEV.userId);
    const due = await A('Period silhouettes, 1890–1910', 'History of dress', 20, day(3), true, DEV.userId);
    const graded = await A('Character colour story', 'Design', 20, day(-10), true, DEV.userId);
    await tx`insert into assignment_submissions (org_id, assignment_id, student_id, status) values (${DEV.orgId}::uuid, ${due}::uuid, ${sol}::uuid, 'in_progress')`;
    await tx`insert into assignment_submissions (org_id, assignment_id, student_id, status, project_id, submitted_at, grade, feedback, graded_by, graded_at)
      values (${DEV.orgId}::uuid, ${graded}::uuid, ${sol}::uuid, 'graded', ${DEV.projectId}::uuid, now() - interval '12 days', '17/20',
        'A clear palette logic; push the contrast in act two.', ${DEV.userId}::uuid, now() - interval '9 days')`;
    const G = async (name: string, description: string) => {
      const [g] = await tx<{ id: string }[]>`insert into community_groups (org_id, name, description, created_by) values (${DEV.orgId}::uuid, ${name}, ${description}, ${DEV.userId}::uuid) returning id`;
      for (const u of [DEV.userId, sol]) await tx`insert into group_members (group_id, user_id, org_id) values (${g?.id ?? ''}::uuid, ${u}::uuid, ${DEV.orgId}::uuid)`;
      return g?.id ?? '';
    };
    const tailoring = await G('Tailoring circle', 'Construction questions and fittings.');
    const history = await G('Dress history', 'Periods, sources and silhouettes.');
    const P = async (group: string, kind: string, body: string, by: string) => {
      const [p] = await tx<{ id: string }[]>`insert into community_posts (org_id, group_id, kind, body, created_by) values (${DEV.orgId}::uuid, ${group}::uuid, ${kind}, ${body}, ${by}::uuid) returning id`;
      return p?.id ?? '';
    };
    const q = await P(tailoring, 'question', 'Which interlining for a frock coat front?', sol);
    const sh = await P(history, 'showcase', 'Finished my 1905 walking skirt toile.', sol);
    await P(history, 'discussion', 'Best sources for Edwardian fashion plates?', DEV.userId);
    await tx`insert into post_comments (org_id, post_id, body, created_by) values (${DEV.orgId}::uuid, ${q}::uuid, 'Horsehair canvas, pad-stitched.', ${DEV.userId}::uuid)`;
    await tx`insert into post_reactions (post_id, user_id, org_id) values (${sh}::uuid, ${DEV.userId}::uuid, ${DEV.orgId}::uuid)`;
    const [a, b] = [DEV.userId, sol].sort();
    const [dm] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, direct_a, direct_b, created_by) values (${DEV.orgId}::uuid, 'direct', ${a ?? ''}::uuid, ${b ?? ''}::uuid, ${sol}::uuid) returning id`;
    const [grp] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, title, created_by) values (${DEV.orgId}::uuid, 'group', 'Studio crit', ${DEV.userId}::uuid) returning id`;
    await tx`insert into messages (org_id, thread_id, body, created_by) values
      (${DEV.orgId}::uuid, ${dm?.id ?? ''}::uuid, 'Can we move my crit to Thursday?', ${sol}::uuid),
      (${DEV.orgId}::uuid, ${grp?.id ?? ''}::uuid, 'Crit at 4pm — bring toiles.', ${DEV.userId}::uuid)`;
    const LAWS: readonly [string, string, readonly string[], number, string][] = [
      ['The Designs Act, 2000', 'india', ['ip'], 2000, 'https://www.indiacode.nic.in/'],
      ['The Copyright Act, 1957', 'india', ['ip'], 1957, 'https://www.indiacode.nic.in/'],
      ['The Trade Marks Act, 1999', 'india', ['ip'], 1999, 'https://www.indiacode.nic.in/'],
      ['The Geographical Indications of Goods (Registration and Protection) Act, 1999', 'india', ['ip', 'heritage'], 1999, 'https://www.indiacode.nic.in/'],
      ['The Code on Wages, 2019', 'india', ['labor'], 2019, 'https://www.indiacode.nic.in/'],
      ['The Legal Metrology (Packaged Commodities) Rules, 2011', 'india', ['labelling'], 2011, 'https://www.indiacode.nic.in/'],
      ['Regulation (EU) No 1007/2011 on textile fibre names and labelling', 'eu', ['labelling'], 2011, 'https://eur-lex.europa.eu/eli/reg/2011/1007/oj'],
      ['Berne Convention for the Protection of Literary and Artistic Works', 'international', ['ip'], 1886, 'https://www.wipo.int/treaties/en/ip/berne/'],
      ['Hague Agreement Concerning the International Registration of Industrial Designs', 'international', ['ip'], 1925, 'https://www.wipo.int/treaties/en/registration/hague/'],
      ['Textile Fiber Products Identification Act', 'usa', ['labelling', 'trade'], 1958, 'https://www.ftc.gov/legal-library/browse/statutes/textile-fiber-products-identification-act'],
    ];
    for (const [title, jurisdiction, topics, year, url] of LAWS) {
      await tx`insert into law_articles (org_id, title, jurisdiction, topics, year, source_url, created_by)
        values (${DEV.orgId}::uuid, ${title}, ${jurisdiction}, ${`{${topics.join(',')}}`}::text[], ${year}, ${url}, ${DEV.userId}::uuid)`;
    }
    for (const [library, title, technique, era, region, shared] of [
      ['print', 'Ikat sample', 'Resist dye', '19th century', null, true], ['print', 'Block-printed border', 'Hand block', 'Contemporary', null, false],
      ['style', 'Edwardian walking suit', null, '1900s', 'Britain', false], ['style', 'Angrakha study', null, '18th century', 'Rajasthan', true],
    ] as const) {
      await tx`insert into library_items (org_id, library, title, technique, era, region, shared, created_by)
        values (${DEV.orgId}::uuid, ${library}, ${title}, ${technique}, ${era}, ${region}, ${shared}, ${DEV.userId}::uuid)`;
    }
  });
  log('  tier M  1 invented member · 3 assignments (draft · due soon · graded) · 2 groups · 3 posts · 2 threads · 10 laws (no summaries) · 2 prints · 2 styles');
}


/* ── TIER N · Graphic Designers and the Marketplace (Prompt 10) ──────────── */

/**
 * Six invented talent profiles across the roles with flat-colour portfolio
 * images, three jobs and four reviews by the two demo members; eight listings
 * across categories and states with images, three enquiries to the seller
 * and some saves. Nothing is labelled verified. Idempotent: skipped once any
 * talent profile exists.
 */
async function tierN(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from talent_profiles where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier N  already present — not re-seeded'); return; }
  let k = 0;
  const image = async (): Promise<{ key: string; sha: string; size: number }> => {
    k += 1;
    const bytes = png(90, 120, FLAT.talent(k));
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    return { key, sha, size: bytes.length };
  };
  const imgs = [];
  for (let i = 0; i < 18; i += 1) imgs.push(await image());
  const at = (i: number) => imgs[i] as { key: string; sha: string; size: number };
  await sql.begin(async (tx) => {
    const [peer] = await tx<{ id: string }[]>`select id from users where email = 'sol.reyes@demo.example'`;
    const sol = peer?.id ?? null;
    const TALENT: readonly [string, string, string, readonly string[], string | null, string][] = [
      ['Wren Hollis', 'surface_design', 'Repeat prints for period dress', ['repeat prints', 'ikat'], '₹4,000 / day, as quoted', 'Jaipur'],
      ['Amara Quint', 'graphic_design', 'Title cards and props graphics', ['typography', 'ephemera'], '₹25,000 per package, as quoted', 'Mumbai'],
      ['Ilse Varga', 'jacquard', 'Jacquard weave design', ['jacquard', 'brocade'], null, 'Varanasi'],
      ['Tomas Reed', 'pattern_making', 'Historical pattern drafting', ['drafting', 'grading'], '₹1,500 / pattern, as quoted', 'Pune'],
      ['Nadia Orr', 'video_editing', 'Lookbook and fitting films', ['editing', 'colour'], null, 'Delhi'],
      ['Kofi Brandt', 'other', 'Embroidery motif research', ['motifs', 'archives'], null, 'Kolkata'],
    ];
    const ids: string[] = [];
    for (const [i, [name, role, headline, skills, rate, city]] of TALENT.entries()) {
      const [t] = await tx<{ id: string }[]>`insert into talent_profiles (org_id, name, role, headline, skills, rate_note, city, created_by)
        values (${DEV.orgId}::uuid, ${name}, ${role}, ${headline}, ${`{${skills.map((x) => `"${x}"`).join(',')}}`}::text[], ${rate}, ${city}, ${DEV.userId}::uuid) returning id`;
      ids.push(t?.id ?? '');
      for (const j of [0, 1]) {
        const img = at(i * 2 + j);
        await tx`insert into library_items (org_id, library, title, talent_id, storage_key, sha256, media_type, byte_size, created_by)
          values (${DEV.orgId}::uuid, 'portfolio', ${`${name} — piece ${j + 1}`}, ${t?.id ?? ''}::uuid, ${img.key}, ${img.sha}, 'image/png', ${img.size}, ${DEV.userId}::uuid)`;
      }
    }
    await tx`insert into talent_jobs (org_id, title, role, status, talent_id, created_by) values
      (${DEV.orgId}::uuid, 'Border repeat for the lead', 'surface_design', 'in_progress', ${ids[0] ?? ''}::uuid, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, 'Newspaper prop, 1912', 'graphic_design', 'closed', ${ids[1] ?? ''}::uuid, ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, 'Brocade for the wedding scene', 'jacquard', 'open', null, ${DEV.userId}::uuid)`;
    await tx`insert into reviews (org_id, talent_id, rating, comment, created_by) values
      (${DEV.orgId}::uuid, ${ids[0] ?? ''}::uuid, 5, 'Repeats lined up first time.', ${DEV.userId}::uuid),
      (${DEV.orgId}::uuid, ${ids[1] ?? ''}::uuid, 4, null, ${DEV.userId}::uuid)`;
    if (sol !== null) {
      await tx`insert into reviews (org_id, talent_id, rating, comment, created_by) values
        (${DEV.orgId}::uuid, ${ids[0] ?? ''}::uuid, 4, 'Responsive on revisions.', ${sol}::uuid),
        (${DEV.orgId}::uuid, ${ids[3] ?? ''}::uuid, 5, null, ${sol}::uuid)`;
    }
    const LISTINGS: readonly [string, string, string, number, string, string | null, string, readonly string[], string | null][] = [
      ['Brocade waistcoat', 'Needle Row (demo)', 'Silk brocade', 450000, 'period', 'film_used', 'listed', ['M', 'L'], DEV.userId],
      ['Linen day tunic', 'Studio sample', 'Handloom linen', 120000, 'modern', 'new', 'listed', ['S', 'M'], DEV.userId],
      ['Zardozi lehenga', 'Workshop sample', 'Velvet, zardozi', 950000, 'bridal', 'bridal', 'listed', ['Custom'], DEV.userId],
      ['Ikat jacket', 'Studio sample', 'Ikat cotton', 280000, 'heritage', 'heritage', 'listed', ['M'], sol],
      ['Officer greatcoat', 'Costume stock', 'Wool melton', 600000, 'period', 'military', 'sold', ['L'], DEV.userId],
      ['Chikankari kurta', 'Workshop sample', 'Cotton voile', 90000, 'embroidered', 'limited', 'listed', ['S', 'M', 'L'], sol],
      ['Recycled denim coat', 'Studio sample', 'Reworked denim', 210000, 'modern', 'sustainable', 'draft', ['M'], DEV.userId],
      ['Velvet cape', 'Costume stock', 'Silk velvet', 330000, 'period', null, 'withdrawn', ['One size'], DEV.userId],
    ];
    const listingIds: string[] = [];
    for (const [i, [title, maker, material, price, category, badge, status, sizes, by]] of LISTINGS.entries()) {
      if (by === null) { listingIds.push(''); continue; }
      const [l] = await tx<{ id: string }[]>`insert into market_listings (org_id, title, maker, material, price_minor, currency, sizes, category, badge, status, created_by)
        values (${DEV.orgId}::uuid, ${title}, ${maker}, ${material}, ${price}, 'INR', ${`{${sizes.map((x) => `"${x}"`).join(',')}}`}::text[], ${category}, ${badge}, ${status}, ${by}::uuid) returning id`;
      listingIds.push(l?.id ?? '');
      const img = at(12 + (i % 6));
      await tx`insert into library_items (org_id, library, title, listing_id, storage_key, sha256, media_type, byte_size, created_by)
        values (${DEV.orgId}::uuid, 'listing', ${title}, ${l?.id ?? ''}::uuid, ${img.key}, ${img.sha}, 'image/png', ${img.size}, ${by}::uuid)`;
    }
    if (sol !== null) {
      await tx`insert into market_enquiries (org_id, listing_id, kind, message, contact_name, contact_email, status, created_by) values
        (${DEV.orgId}::uuid, ${listingIds[0] ?? ''}::uuid, 'buy', 'Is the waistcoat still available for a shoot next month?', 'Sol Reyes (demo)', 'sol.reyes@demo.example', 'new', ${sol}::uuid),
        (${DEV.orgId}::uuid, ${listingIds[2] ?? ''}::uuid, 'custom', 'Could this be made in emerald, size M?', 'Sol Reyes (demo)', 'sol.reyes@demo.example', 'replied', ${sol}::uuid),
        (${DEV.orgId}::uuid, ${listingIds[1] ?? ''}::uuid, 'buy', 'Two in size S, please.', 'Sol Reyes (demo)', 'sol.reyes@demo.example', 'new', ${sol}::uuid)`;
      for (const i of [0, 2]) await tx`insert into market_saves (listing_id, user_id, org_id) values (${listingIds[i] ?? ''}::uuid, ${sol}::uuid, ${DEV.orgId}::uuid)`;
    }
    if (listingIds[3] !== '') await tx`insert into market_saves (listing_id, user_id, org_id) values (${listingIds[3] ?? ''}::uuid, ${DEV.userId}::uuid, ${DEV.orgId}::uuid)`;
  });
  log('  tier N  6 talent profiles · 12 portfolio images · 3 jobs · 4 reviews · 8 listings · 3 enquiries · saves');
}


/* ── TIER O · The remaining sections (Prompt 11) ──────────────────────────── */

/**
 * A logline on the demo script, a status, director and generated cover for the
 * demo production, and a city and founding year for its house. Idempotent:
 * skipped once the demo script has a logline.
 */
async function tierO(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  scriptId: string,
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from script_loglines where script_id = ${scriptId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  tier O  already present — not re-seeded'); return; }
  const bytes = png(160, 90, FLAT.cover);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
  await storage.put(key, new Uint8Array(bytes), 'image/png');
  await sql.begin(async (tx) => {
    await tx`insert into script_loglines (script_id, org_id, logline, updated_by)
      values (${scriptId}::uuid, ${DEV.orgId}::uuid, 'A translator and a colonel cross a city that changes hands overnight.', ${DEV.userId}::uuid)`;
    await tx`update projects set status = 'pre_production', director = coalesce(director, 'R. Anand (demo)'),
      cover_storage_key = ${key}, cover_sha256 = ${sha}, cover_media_type = 'image/png', cover_byte_size = ${bytes.length}
      where id = ${DEV.projectId}::uuid`;
    await tx`update production_houses set city = 'Mumbai', founded_year = 2009 where id = ${DEMO.houses[0]}::uuid`;
  });
  log('  tier O  logline · production status, director and cover · house city and year');
}


/* ── TIER P · preview25's Tailor Network: every send is a request (Update 3, Prompt 3b) ── */

/**
 * What the designer's side of a workshop's profile sends, written the way the
 * API writes it: one `tailor_requests` row per send with its items and its
 * first message, and the rows each send records. Two performers already in the
 * demo are linked to two leads, so the size-chart prefill has something true to
 * fill from — one keeps inches, so the conversion shows. Workshop replies are
 * messages by the workshop (`author_vendor_id`), as Prompt 4b's desk will write.
 *
 * Named tier P rather than Update 3's "tier I": tiers I to O were taken by
 * Prompts 5 to 11 before this ran.
 */
async function tierP(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  scriptId: string,
  leads: Lead[],
  log: (s: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from tailor_requests where org_id = ${DEV.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log(`  tier P  already present (${present?.n} requests) — not re-seeded`); return; }
  const [alexei, maria] = leads as [Lead, Lead, Lead];
  const [vendor, fabric, embroidery] = [DEMO.vendors[0], DEMO.vendors[1], DEMO.vendors[2]];
  const ptCode = (uuid: string): string => `PT-${uuid.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  const inr = (minor: number): string => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(minor / 100);
  const bytes = png(120, 160, FLAT.guide);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
  await storage.put(key, new Uint8Array(bytes), 'image/png');

  const made: string[] = [];
  await sql.begin(async (tx) => {
    const [project] = await tx<{ title: string }[]>`select title from projects where id = ${DEV.projectId}::uuid`;
    const title = project?.title ?? 'This production';
    const [{ address } = { address: null }] = await tx<{ address: string | null }[]>`select address from vendors where id = ${vendor}::uuid`;

    /** A request with its items and its first message, then any replies — the API's writer, in SQL. */
    const request = async (r: {
      vendorId: string; kind: string; subject: string; status: string; note?: string | null; dueInDays?: number | null;
      quantity?: number | null; budgetMinor?: number | null; daysAgo: number;
      items: { kind: string; refId?: string | null; changeKey?: string | null; sceneKey?: string | null; characterId?: string | null; caption?: string | null }[];
      messages: { by: 'designer' | 'colleague' | 'workshop'; body: string; hoursAfter: number }[];
      files?: { storageKey: string; sha256: string; mediaType: string; byteSize: number; fileName: string }[];
    }): Promise<string> => {
      const [row] = await tx<{ id: string }[]>`
        insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, note, due_on, status, quantity, budget_minor, currency,
          created_by, created_by_vendor, created_at, updated_at)
        values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${r.vendorId}::uuid, ${r.kind}, ${r.subject}, ${r.note ?? null},
          ${r.dueInDays == null ? null : new Date(Date.now() + r.dueInDays * 86_400_000).toISOString().slice(0, 10)},
          ${r.status}, ${r.quantity ?? null}, ${r.budgetMinor ?? null}, ${r.budgetMinor == null ? null : 'INR'},
          ${DEV.userId}::uuid, false, now() - make_interval(days => ${r.daysAgo}), now() - make_interval(days => ${r.daysAgo}))
        returning id`;
      if (row === undefined) throw new Error('impossible: the request insert returned no row');
      for (const [i, it] of r.items.entries()) {
        await tx`insert into tailor_request_items (org_id, request_id, item_kind, ref_id, change_key, scene_key, character_id, caption, sort_order)
          values (${DEV.orgId}::uuid, ${row.id}::uuid, ${it.kind}, ${it.refId ?? null}::uuid, ${it.changeKey ?? null}, ${it.sceneKey ?? null},
            ${it.characterId ?? null}::uuid, ${it.caption ?? null}, ${i})`;
      }
      for (const [i, m] of r.messages.entries()) {
        const user = m.by === 'designer' ? DEV.userId : m.by === 'colleague' ? DEMO.colleague : null;
        const [msg] = await tx<{ id: string }[]>`
          insert into tailor_request_messages (org_id, request_id, body, author_user_id, author_vendor_id, created_at)
          values (${DEV.orgId}::uuid, ${row.id}::uuid, ${m.body}, ${user}::uuid, ${user === null ? r.vendorId : null}::uuid,
            now() - make_interval(days => ${r.daysAgo}) + make_interval(hours => ${m.hoursAfter}))
          returning id`;
        if (i === 0) {
          for (const f of r.files ?? []) {
            await tx`insert into tailor_request_files (org_id, message_id, storage_key, sha256, media_type, byte_size, file_name)
              values (${DEV.orgId}::uuid, ${msg?.id ?? ''}::uuid, ${f.storageKey}, ${f.sha256}, ${f.mediaType}, ${f.byteSize}, ${f.fileName})`;
          }
        }
      }
      made.push(r.kind);
      return row.id;
    };

    // The catalogue: categories that match the pieces, the workshop's services, and five facts on three pieces.
    for (const [kind, tag] of [['category', 'Coat'], ['category', 'Dress'], ['category', 'Jacket'], ['service', 'Stitching'],
      ['service', 'Pattern making'], ['service', 'Ageing & distressing'], ['service', 'On-set fittings']] as const) {
      await tx`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by) values (${DEV.orgId}::uuid, ${vendor}::uuid, ${kind}, ${tag}, ${DEV.userId}::uuid)
        on conflict do nothing`;
    }
    for (const [piece, madeFor, name, consumption, cost, price] of [
      ['Frock coat', 'Movie', 'A period feature (demo)', '4 m wool + 2 m lining', 1850000, 4100000],
      ['Day dress', 'Web series', 'A mystery series (demo)', '5 m cotton lawn', 620000, 1450000],
      ['Field jacket', 'Ad film', 'A 60s spot (demo)', '2.5 m drill', 780000, 1900000],
    ] as const) {
      await tx`update library_items set made_for = ${madeFor}, made_for_name = ${name}, consumption = ${consumption},
          cost_minor = ${cost}, price_minor = ${price}, currency = 'INR', updated_at = now()
        where org_id = ${DEV.orgId}::uuid and vendor_id = ${vendor}::uuid and library = 'vendor_work' and title = ${piece}`;
    }

    // Two garment types added by hand.
    for (const [name, points] of [['Sherwani', ['Chest', 'Waist', 'Shoulder', 'Sleeve', 'Length']],
      ['Bandhgala', ['Neck', 'Chest', 'Waist', 'Shoulder', 'Sleeve', 'Length']]] as const) {
      await tx`insert into garment_measure_types (org_id, name, points, created_by)
        values (${DEV.orgId}::uuid, ${name}, ${tx.array([...points])}, ${DEV.userId}::uuid) on conflict do nothing`;
    }

    // The size chart the guide fills from: the two demo performers, linked to two leads. One keeps inches.
    const performers = await tx<{ id: string; name: string }[]>`select id, name from performers where org_id = ${DEV.orgId}::uuid`;
    const teodor = performers.find((x) => x.name === 'Teodor Vane');
    const mara = performers.find((x) => x.name === 'Mara Quill');
    if (teodor !== undefined) {
      await tx`insert into performer_measurements (performer_id, org_id, chest_cm, waist_cm, hips_cm, shoulder_width_cm, sleeve_length_cm,
          inseam_cm, neck_cm, preferred_unit, updated_by)
        values (${teodor.id}::uuid, ${DEV.orgId}::uuid, 101.6, 86.4, 104.1, 45.7, 63.5, 81.3, 40.6, 'in', ${DEV.userId}::uuid)
        on conflict (performer_id) do nothing`;
      await tx`insert into character_performers (character_id, performer_id, org_id, linked_by)
        values (${alexei.id}::uuid, ${teodor.id}::uuid, ${DEV.orgId}::uuid, ${DEV.userId}::uuid) on conflict do nothing`;
    }
    if (mara !== undefined) {
      await tx`insert into character_performers (character_id, performer_id, org_id, linked_by)
        values (${maria.id}::uuid, ${mara.id}::uuid, ${DEV.orgId}::uuid, ${DEV.userId}::uuid) on conflict do nothing`;
    }

    // Measurement guide: two characters, values from the chart (101.6 cm / 2.54 = 40.0 in), one image.
    const scenes = await tx<{ key: string; n: string }[]>`
      select 'p:' || s.fingerprint as key, (row_number() over (order by s.order_key asc, s.id asc))::text as n
      from scenes s where s.script_id = ${scriptId}::uuid order by s.order_key asc, s.id asc`;
    const sceneOf = async (characterId: string): Promise<{ key: string; n: string }[]> => {
      const rows = await tx<{ key: string }[]>`
        select distinct 'p:' || s.fingerprint as key, s.order_key from scene_characters sc join scenes s on s.id = sc.scene_id
        where sc.character_id = ${characterId}::uuid and s.script_id = ${scriptId}::uuid order by s.order_key asc limit 2`;
      return rows.map((r) => ({ key: r.key, n: scenes.find((x) => x.key === r.key)?.n ?? '?' }));
    };
    const alexeiScenes = await sceneOf(alexei.id);
    const mariaScenes = await sceneOf(maria.id);
    const guideScene = alexeiScenes[0];
    await tx`insert into measurement_guides (id, org_id, project_id, vendor_id, scene_key, shot, created_by)
      values (${DEMO.guide}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, ${guideScene?.key ?? null}, 'Wide, walking', ${DEV.userId}::uuid)`;
    const VALUES: readonly [string, string, string, string, string][] = [
      [alexei.id, 'Jacket', 'Chest', '40.0 in', 'size_chart'], [alexei.id, 'Jacket', 'Waist', '34.0 in', 'size_chart'],
      [alexei.id, 'Jacket', 'Shoulder', '18.0 in', 'size_chart'], [alexei.id, 'Jacket', 'Sleeve', '25.0 in', 'size_chart'],
      [alexei.id, 'Trouser', 'Waist', '34.0 in', 'size_chart'], [alexei.id, 'Trouser', 'Inseam', '32.0 in', 'size_chart'],
      [alexei.id, 'Trouser', 'Knee', '17 in', 'typed'],
      [maria.id, 'Blazer', 'Chest', '88.0 cm', 'size_chart'], [maria.id, 'Blazer', 'Waist', '70.0 cm', 'size_chart'],
      [maria.id, 'Blazer', 'Hip', '96.0 cm', 'size_chart'], [maria.id, 'Blazer', 'Back length', '41 cm', 'typed'],
    ];
    for (const [cid, garment, point, value, source] of VALUES) {
      await tx`insert into measurement_guide_values (org_id, guide_id, character_id, garment_type, point, value_text, source)
        values (${DEV.orgId}::uuid, ${DEMO.guide}::uuid, ${cid}::uuid, ${garment}, ${point}, ${value}, ${source})`;
    }
    await tx`insert into measurement_guide_images (org_id, guide_id, character_id, storage_key, sha256, media_type, byte_size)
      values (${DEV.orgId}::uuid, ${DEMO.guide}::uuid, ${alexei.id}::uuid, ${key}, ${sha}, 'image/png', ${bytes.length})`;
    const lineFor = (cid: string, name: string): string => {
      const mine = VALUES.filter((v) => v[0] === cid);
      return [`${name}:`, ...[...new Set(mine.map((v) => v[1]))].map((g) => `  ${g} — ${mine.filter((v) => v[1] === g)
        .map((v) => `${v[2]} ${v[3]}${v[4] === 'size_chart' ? ' (size chart)' : ''}`).join(', ')}`)].join('\n');
    };
    const sceneLine = `${guideScene === undefined ? 'All scenes' : `Scene #${guideScene.n}`} · Wide, walking`;
    const guideRequest = await request({
      vendorId: vendor, kind: 'measurement_guide', subject: `Measurement guide — 2 characters · ${title}`, status: 'in_progress',
      note: sceneLine, daysAgo: 6,
      items: [{ kind: 'measurement_guide', refId: DEMO.guide, sceneKey: guideScene?.key ?? null },
        { kind: 'character', characterId: alexei.id, sceneKey: guideScene?.key ?? null },
        { kind: 'character', characterId: maria.id, sceneKey: guideScene?.key ?? null }],
      messages: [
        { by: 'designer', body: [sceneLine, lineFor(alexei.id, alexei.name), lineFor(maria.id, maria.name)].join('\n'), hoursAfter: 0 },
        { by: 'workshop', body: 'Received. Toiles will be cut from these; we will confirm the knee on the first fitting.', hoursAfter: 5 },
      ],
      files: [{ storageKey: key, sha256: sha, mediaType: 'image/png', byteSize: bytes.length, fileName: `${alexei.name}.png` }],
    });
    await tx`update measurement_guides set request_id = ${guideRequest}::uuid where id = ${DEMO.guide}::uuid`;

    // Glossary: the rows as they stand, numbered as the table shows them.
    const poms = await tx<{ name: string; description: string | null }[]>`
      select p.name, p.description from pom_definitions p left join measurement_categories c on c.id = p.category_id
      where p.org_id = ${DEV.orgId}::uuid order by c.name asc nulls last, p.name asc, p.id asc`;
    const glossary = poms.map((p, i) => `${i + 1}. ${p.name}: ${p.description ?? 'no description recorded'}`).join('\n');
    if (poms.length > 0) {
      await request({ vendorId: vendor, kind: 'glossary', subject: 'Measurement glossary — how we measure', status: 'done',
        note: glossary, daysAgo: 9, items: [],
        messages: [{ by: 'designer', body: glossary, hoursAfter: 0 }, { by: 'workshop', body: 'Logged against our cutting notes. Thank you.', hoursAfter: 20 }] });
    }

    // Moodboard: three picks from this production's boards, each tagged.
    const picks = await tx<{ id: string; note: string | null; board: string }[]>`
      select mi.id, mi.note, mb.name as board from moodboard_images mi join moodboards mb on mb.id = mi.moodboard_id
      where mb.project_id = ${DEV.projectId}::uuid and mi.back_of_image_id is null order by mi.created_at asc, mi.id asc limit 3`;
    if (picks.length > 0) {
      const captions = ['Weathered, not new', 'Keep the collar high', 'Colour only — not the cut'];
      const who = [alexei, maria, alexei];
      await request({ vendorId: vendor, kind: 'moodboard', subject: `Moodboard — ${picks.length} style${picks.length === 1 ? '' : 's'}`, status: 'new', daysAgo: 1,
        items: picks.map((p, i) => ({ kind: 'moodboard_image', refId: p.id, sceneKey: (i === 1 ? mariaScenes[0] : alexeiScenes[0])?.key ?? null,
          characterId: who[i]?.id ?? null, caption: captions[i] ?? null })),
        messages: [
          { by: 'designer', body: picks.map((p, i) => `${p.note ?? p.board} → ${title} · ${who[i]?.name ?? ''} — ${captions[i] ?? ''}`).join('\n'), hoursAfter: 0 },
          { by: 'colleague', body: 'The second one is for the evening scenes only.', hoursAfter: 2 },
        ] });
    }

    // Two patterns tagged to this production with their sizes, each sent with its code.
    for (const [name, sizes, status, who] of [['Greatcoat block', '38–42', 'quoted', alexei], ['Day dress bodice', '8–12', 'new', maria]] as const) {
      const [pattern] = await tx<{ id: string }[]>`
        update patterns set project_id = ${DEV.projectId}::uuid, sizes = ${sizes}, updated_at = now()
        where org_id = ${DEV.orgId}::uuid and vendor_id = ${vendor}::uuid and name = ${name} returning id`;
      if (pattern === undefined) continue;
      const code = ptCode(pattern.id);
      await request({ vendorId: vendor, kind: 'pattern', subject: `Pattern ${code} — ${name}`, status, daysAgo: status === 'quoted' ? 8 : 2,
        note: `Please quote ${code} in every message about it.`,
        items: [{ kind: 'pattern', refId: pattern.id }, { kind: 'character', characterId: who.id }],
        messages: [
          { by: 'designer', body: `Pattern ${code} attached for ${title} · ${who.name}. Please quote ${code} in every message about it.`, hoursAfter: 0 },
          ...(status === 'quoted' ? [
            { by: 'workshop' as const, body: `${code}: graded to sizes ${sizes}. ${inr(1250000)} with fabric, ten working days.`, hoursAfter: 30 },
            { by: 'designer' as const, body: `${code}: approved in principle — hold for the fitting on Friday.`, hoursAfter: 34 },
          ] : []),
        ] });
    }

    // Raw material: two rows we are sending, two the workshop is to arrange, shared with it and with admin.
    const RAW: readonly [string, string, string, string, string | null, 'send' | 'arrange'][] = [
      [DEMO.rawRows[0], 'Charcoal wool, 14 oz', '12', 'm', 'Mill Road Fabrics (demo)', 'send'],
      [DEMO.rawRows[1], 'Domed brass buttons', '24', 'pcs', null, 'send'],
      [DEMO.rawRows[2], 'Horsehair canvas', '3', 'm', 'Lal Trims (demo)', 'arrange'],
      [DEMO.rawRows[3], 'Silk thread, oxblood', '6', 'spools', null, 'arrange'],
    ];
    for (const [rid, rtitle, qty, unit, supplier, direction] of RAW) {
      await tx`insert into material_requests (id, org_id, project_id, vendor_id, title, direction, unit, supplier_name, quantity, urgency, status, created_by)
        values (${rid}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, ${rtitle}, ${direction}, ${unit}, ${supplier}, ${qty},
          'standard', 'open', ${DEV.userId}::uuid) on conflict (id) do nothing`;
    }
    const line = (r: typeof RAW[number]): string => `${r[1]} ${r[2]} ${r[3]}${r[4] === null ? '' : ` (${r[4]})`}`;
    const rawText = `We are sending: ${RAW.filter((r) => r[5] === 'send').map(line).join(', ')}\nPlease arrange: ${RAW.filter((r) => r[5] === 'arrange').map(line).join(', ')}`;
    const rawRequest = await request({ vendorId: vendor, kind: 'raw_material', subject: 'Raw material — sending & to arrange', status: 'in_progress', daysAgo: 3,
      items: RAW.map((r) => ({ kind: 'material_request', refId: r[0] })),
      messages: [{ by: 'designer', body: rawText, hoursAfter: 0 },
        { by: 'workshop', body: 'Canvas is in stock with us; the thread arrives Wednesday.', hoursAfter: 6 },
        { by: 'designer', body: 'Good — the wool leaves our store tomorrow.', hoursAfter: 7 }] });
    await tx`insert into raw_material_shares (org_id, project_id, vendor_id, audience, member_ids, request_id, created_by, created_at)
      values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, 'tailor', ${tx.array([], 2950)}, ${rawRequest}::uuid, ${DEV.userId}::uuid,
        now() - make_interval(days => 3))`;
    const [thread] = await tx<{ id: string }[]>`
      insert into message_threads (org_id, kind, vendor_id, created_by) values (${DEV.orgId}::uuid, 'vendor', ${vendor}::uuid, ${DEV.userId}::uuid)
      on conflict (vendor_id) where kind = 'vendor' do update set kind = excluded.kind returning id`;
    const [note] = await tx<{ id: string }[]>`
      insert into messages (org_id, thread_id, body, created_by, created_at)
      values (${DEV.orgId}::uuid, ${thread?.id ?? ''}::uuid, ${`Raw material list — for records\n${rawText}`}, ${DEV.userId}::uuid, now() - make_interval(days => 3))
      returning id`;
    await tx`insert into raw_material_shares (org_id, project_id, vendor_id, audience, member_ids, message_id, created_by, created_at)
      values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, 'admin', ${tx.array([], 2950)}, ${note?.id ?? ''}::uuid, ${DEV.userId}::uuid,
        now() - make_interval(days => 3))`;

    // Inventory: three earmarked for the workshop, two of them sent.
    const STOCK: readonly [string, string, string, string, number, boolean][] = [
      [DEMO.stock[0], 'Shoulder boards, gilt', 'accessory', 'set', 2, true],
      [DEMO.stock[1], 'Black velvet, cotton', 'fabric', 'm', 6, true],
      [DEMO.stock[2], 'Collar studs', 'trim', 'pc', 12, false],
    ];
    for (const [sid, name, category, unit, qty, sent] of STOCK) {
      await tx`insert into inventory_items (id, org_id, name, category, unit, on_hand, dispatch_vendor_id, dispatched_at, vendor_id, created_by)
        values (${sid}::uuid, ${DEV.orgId}::uuid, ${name}, ${category}, ${unit}, ${qty}, ${vendor}::uuid,
          ${sent ? new Date(Date.now() - 2 * 86_400_000).toISOString() : null}, ${sent ? vendor : null}::uuid, ${DEV.userId}::uuid)
        on conflict (id) do nothing`;
    }
    await request({ vendorId: vendor, kind: 'inventory', subject: 'Inventory dispatch — 2 items', status: 'done', daysAgo: 2,
      items: STOCK.filter((x) => x[5]).map((x) => ({ kind: 'inventory_item', refId: x[0] })),
      messages: [{ by: 'designer', body: STOCK.filter((x) => x[5]).map((x) => `${x[1]} — ${x[4]} ${x[3]}`).join('\n'), hoursAfter: 0 },
        { by: 'workshop', body: 'Both received, counted and stored.', hoursAfter: 26 }] });

    // Budgeting: three lines, kept as a draft and sent as a copy.
    const LINES = [
      { scene: alexeiScenes[0], cid: alexei, garments: 3, per: 600000 },
      { scene: alexeiScenes[1] ?? alexeiScenes[0], cid: alexei, garments: 2, per: 450000 },
      { scene: mariaScenes[0], cid: maria, garments: 2, per: 380000 },
    ].filter((l): l is { scene: { key: string; n: string }; cid: Lead; garments: number; per: number } => l.scene !== undefined);
    const total = LINES.reduce((n, l) => n + l.garments * l.per, 0);
    const budgetRequest = LINES.length === 0 ? null : await request({
      vendorId: vendor, kind: 'budget', subject: `Budget — ${LINES.length} scene/character lines`, status: 'new', daysAgo: 1,
      budgetMinor: total, items: [],
      messages: [{ by: 'designer', body: [...LINES.map((l) => `${title} · Scene #${l.scene.n} · ${l.cid.name}: ${l.garments} garments × ${inr(l.per)} = ${inr(l.garments * l.per)}`),
        `Total: ${inr(total)}`].join('\n'), hoursAfter: 0 },
        { by: 'workshop', body: 'Splitting this into our cost sheet now; questions by tomorrow.', hoursAfter: 3 }] });
    for (const [i, l] of LINES.entries()) {
      for (const sent of [false, true]) {
        if (sent && budgetRequest === null) continue;
        const [b] = await tx<{ id: string }[]>`
          insert into tailor_budget_lines (org_id, project_id, vendor_id, scene_key, character_id, garments, per_garment_minor, currency, request_id, created_by)
          values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${vendor}::uuid, ${l.scene.key}, ${l.cid.id}::uuid, ${l.garments}, ${l.per}, 'INR',
            ${sent ? budgetRequest : null}::uuid, ${DEV.userId}::uuid) returning id`;
        if (sent && budgetRequest !== null) {
          await tx`insert into tailor_request_items (org_id, request_id, item_kind, ref_id, scene_key, character_id, sort_order)
            values (${DEV.orgId}::uuid, ${budgetRequest}::uuid, 'budget_line', ${b?.id ?? ''}::uuid, ${l.scene.key}, ${l.cid.id}::uuid, ${i})`;
        }
      }
    }

    // Shipping: two shipments from the workshop with their boxes. No AWB until a courier issues one.
    for (const [courier, cname, l, w, h, kg, inDays, slot, status, daysAgo] of [
      [DEMO.couriers[0], 'Swift Parcel', 60, 40, 30, 6, 2, '10:00–13:00', 'in_progress', 1],
      [DEMO.couriers[2], 'Road Freight Co', 80, 60, 40, 14.5, 5, '13:00–16:00', 'new', 0],
    ] as const) {
      const pickupOn = new Date(Date.now() + inDays * 86_400_000).toISOString().slice(0, 10);
      const deliver = 'Wardrobe truck, Gate 2 (demo)';
      const [shipment] = await tx<{ id: string }[]>`
        insert into shipments (org_id, project_id, title, from_label, to_label, vendor_id, courier_id, status, length_cm, width_cm, height_cm,
          weight_kg, pickup_on, pickup_slot, pickup_address, deliver_address, created_by)
        values (${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'Pickup from Vesna Tailoring', 'Vesna Tailoring', 'Wardrobe truck, Gate 2 (demo)',
          ${vendor}::uuid, ${courier}::uuid, 'pickup_pending', ${l}, ${w}, ${h}, ${kg}, ${pickupOn}, ${slot}, ${address}, ${deliver}, ${DEV.userId}::uuid)
        returning id`;
      await request({ vendorId: vendor, kind: 'shipment', subject: `Pickup scheduled — ${cname}`, status, daysAgo,
        items: [{ kind: 'shipment', refId: shipment?.id ?? null }],
        messages: [{ by: 'designer', body: `${cname} will collect on ${pickupOn} (${slot}). Box ${l}×${w}×${h} cm, ${kg} kg. Deliver to: ${deliver}. The AWB is assigned by ${cname}.`, hoursAfter: 0 },
          { by: 'workshop', body: 'Packed and labelled; the box will be at the gate.', hoursAfter: 4 }] });
    }

    // Six plain requests about costumes, across the four statuses, two to four messages each.
    const assignments = await tx<{ change_key: string }[]>`
      select distinct change_key from costume_vendor_assignments where org_id = ${DEV.orgId}::uuid order by change_key`;
    const characters = await tx<{ id: string; normalized: string }[]>`select id, normalized from characters where project_id = ${DEV.projectId}::uuid`;
    const costume = (k: string | undefined) => (k === undefined ? [] : [{
      kind: 'costume', changeKey: k, sceneKey: k.split(':').slice(2).join(':'),
      characterId: characters.find((c) => c.normalized === k.split(':')[1])?.id ?? null,
    }]);
    const PLAIN: readonly { vendorId: string; subject: string; status: string; keys: (string | undefined)[]; qty: number | null; budget: number | null; due: number | null;
      daysAgo: number; messages: { by: 'designer' | 'colleague' | 'workshop'; body: string; hoursAfter: number }[] }[] = [
      { vendorId: vendor, subject: 'Lead greatcoat — full make', status: 'new', keys: [assignments[0]?.change_key], qty: 1, budget: 2400000, due: 21, daysAgo: 0, messages: [
        { by: 'designer', body: 'The lead’s greatcoat, made to the guide we sent. Quote with fabric, please.', hoursAfter: 0 },
        { by: 'colleague', body: 'Shoulders as on the second toile, not the first.', hoursAfter: 1 }] },
      { vendorId: vendor, subject: 'Two doubles for the stunt unit', status: 'in_progress', keys: [assignments[0]?.change_key], qty: 2, budget: 1600000, due: 14, daysAgo: 5, messages: [
        { by: 'designer', body: 'Two doubles of the greatcoat for the stunt unit — reinforced seams.', hoursAfter: 0 },
        { by: 'workshop', body: 'Cutting today. The reinforcement adds a day.', hoursAfter: 8 },
        { by: 'designer', body: 'That is fine.', hoursAfter: 9 }] },
      { vendorId: fabric, subject: 'Velvet for the evening scenes', status: 'quoted', keys: [assignments[1]?.change_key], qty: null, budget: 450000, due: 10, daysAgo: 7, messages: [
        { by: 'colleague', body: 'Twelve metres of black cotton velvet; samples first.', hoursAfter: 0 },
        { by: 'workshop', body: `Samples sent. ${inr(42000)} a metre, twelve metres in stock.`, hoursAfter: 22 },
        { by: 'designer', body: 'Swatch two, please. Hold twelve metres.', hoursAfter: 30 },
        { by: 'workshop', body: 'Held until Monday.', hoursAfter: 31 }] },
      { vendorId: embroidery, subject: 'Collar embroidery, gold thread', status: 'done', keys: [assignments[2]?.change_key], qty: 3, budget: 360000, due: -2, daysAgo: 12, messages: [
        { by: 'designer', body: 'Three collars, gold thread, the motif on the board.', hoursAfter: 0 },
        { by: 'workshop', body: 'Done and sent with the runner.', hoursAfter: 200 }] },
      { vendorId: vendor, subject: 'Alterations after the first fitting', status: 'done', keys: [], qty: null, budget: null, due: -4, daysAgo: 10, messages: [
        { by: 'designer', body: 'Let out the waist by 2 cm; shorten the sleeves by 1 cm.', hoursAfter: 0 },
        { by: 'workshop', body: 'Altered and pressed.', hoursAfter: 48 },
        { by: 'designer', body: 'Fits well now — thank you.', hoursAfter: 52 }] },
      { vendorId: vendor, subject: 'Ageing on the battle coat', status: 'new', keys: [assignments[0]?.change_key], qty: 1, budget: null, due: 9, daysAgo: 0, messages: [
        { by: 'colleague', body: 'Tea-wash the coat and fray the hem; reference on the moodboard.', hoursAfter: 0 },
        { by: 'designer', body: 'Keep the ageing off the collar.', hoursAfter: 1 }] },
    ];
    for (const r of PLAIN) {
      const items = r.keys.flatMap((k) => costume(k));
      await request({ vendorId: r.vendorId, kind: items.length > 0 ? 'looks' : 'manual', subject: r.subject, status: r.status,
        note: r.messages[0]?.body ?? null, quantity: r.qty, budgetMinor: r.budget, dueInDays: r.due, daysAgo: r.daysAgo, items, messages: r.messages });
    }
  });
  const by = (k: string): number => made.filter((x) => x === k).length;
  log(`  tier P  ${made.length} requests (${by('looks') + by('manual')} plain · ${made.length - by('looks') - by('manual')} sends) · 1 guide for 2 characters · 2 garment types · ` +
    '4 raw-material rows · 3 inventory items (2 sent) · 3 budget lines · 2 shipments with boxes · 7 catalogue tags · 3 priced pieces');
}

/* ── TIER Q · the workshop's own desk (Update 3, Prompt 4b) ─────────────────── */

/**
 * What a workshop keeps on its own desk, for the first demo workshop: its team,
 * its contacts, two private clients, one character it linked by hand, two notes
 * (one locked), a draft proposal with two styles and two gallery references,
 * and a cost sheet with figures on three rows — written the way the desk's
 * routes write them (routes/tailor-desk.ts), every row the workshop's own.
 *
 * And ONE ACCESS LINK, so a person can open that desk. Only its hash is stored,
 * as POST /v1/vendors/:id/access-links stores it, so the link is printed here
 * once — the only time anything can print it. It opens the DEMO org's sample
 * workshop on this machine and nothing else. A re-run finds the tier present
 * and prints no link; another is issued from the workshop's profile.
 *
 * Named tier Q rather than Update 3's "tier J", as tier P was.
 */
async function tierQ(sql: postgres.Sql, leads: Lead[], webOrigin: string | null, log: (s: string) => void): Promise<void> {
  const vendor = DEMO.vendors[0];
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from vendor_team_members where vendor_id = ${vendor}::uuid`;
  if (Number(present?.n ?? 0) > 0) {
    log('  tier Q  already present (no link printed) — the one printed when it was seeded opens the desk until revoked; '
      + 'issue another from the workshop\'s profile, Workshop access');
    return;
  }
  const [alexei, maria, dubrov] = leads as [Lead, Lead, Lead];
  // The API's token: `<org id>.<secret>`, the secret 32 random bytes, and only the SECRET's SHA-256 stored
  // (apps/api/src/tailor/desk-context.ts, newLinkSecret and linkToken). Minted here because the seed runs
  // before the API is built; the e2e suite opens the desk with a link the API itself issued.
  const secret = randomBytes(32).toString('base64url');
  const token = `${DEV.orgId}.${secret}`;
  const tokenSha = createHash('sha256').update(secret).digest('hex');
  let workshop = '';

  await sql.begin(async (tx) => {
    const [v] = await tx<{ name: string }[]>`select name from vendors where id = ${vendor}::uuid`;
    const [me] = await tx<{ display_name: string | null }[]>`select display_name from users where id = ${DEV.userId}::uuid`;
    if (v === undefined || me === undefined) throw new Error('fixture changed: the first demo workshop or the dev user is missing');
    workshop = v.name;

    await tx`insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
      values (${DEV.orgId}::uuid, ${vendor}::uuid, ${tokenSha}, 'Printed by the demo seed', ${DEV.userId}::uuid)`;

    const team: { name: string; id: string }[] = [];
    for (const [name, skill, phone] of [
      ['Anil Rao', 'Master tailor', '+91 98200 10001'], ['Farida Khan', 'Embroidery (zardozi)', '+91 98200 10002'],
      ['Lakshmi N.', 'Finishing & hand-stitching', '+91 98200 10003'], ['Joseph D’Souza', 'Cutting', '+91 98200 10004'],
    ] as const) {
      const [row] = await tx<{ id: string }[]>`insert into vendor_team_members (org_id, vendor_id, name, skill, phone)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${name}, ${skill}, ${phone}) returning id`;
      if (row === undefined) throw new Error('impossible: the team insert returned no row');
      team.push({ name, id: row.id });
    }
    const member = (name: string): string => {
      const m = team.find((x) => x.name === name);
      if (m === undefined) throw new Error(`impossible: no team member ${name}`);
      return m.id;
    };

    for (const [name, relation, items, phone, city] of [
      ['Bombay Wool House (demo)', 'buy_from', 'Wool, gabardine, lining', '+91 22 2345 0001', 'Mumbai'],
      ['Zari Works (demo)', 'buy_from', 'Zari, bullion, sequins', '+91 261 245 0002', 'Surat'],
      ['Brass & Button Co. (demo)', 'buy_from', 'Military buttons, buckles', '+91 98200 50003', 'Mumbai'],
      ['Studio Kolam (demo)', 'sell_to', 'Uniform jackets', '+91 99300 20004', 'Chennai'],
    ] as const) {
      await tx`insert into vendor_contacts (org_id, vendor_id, name, relation, items, phone, city)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${name}, ${relation}, ${items}, ${phone}, ${city})`;
    }

    for (const [name, kind, phone, city, orders, value] of [
      ['Mehra family (demo)', 'Wedding', '+91 98200 70001', 'Mumbai', 2, 18_000_000],
      ['Seaside Theatre Company (demo)', 'Theatre', '+91 98200 70002', 'Pune', 1, 4_500_000],
    ] as const) {
      await tx`insert into vendor_private_clients (org_id, vendor_id, name, kind, phone, city, orders, value_minor, currency)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${name}, ${kind}, ${phone}, ${city}, ${orders}, ${value}, 'INR')`;
    }

    // A character the workshop linked by hand: one no request of tier P names.
    await tx`insert into vendor_linked_characters (org_id, vendor_id, project_id, character_id)
      values (${DEV.orgId}::uuid, ${vendor}::uuid, ${DEV.projectId}::uuid, ${dubrov.id}::uuid)`;

    // Two notes, tagged to a production, a scene and a character, each assigned; the first locked.
    for (const n of [
      { title: 'Greatcoat — first fitting changes', body: 'Lift the back vent 2 cm. Age the epaulettes with a tea wash. Brass buttons from the Brass & Button Co. lot.',
        lead: alexei, assignee: 'Anil Rao', locked: true, daysAgo: 2 },
      { title: 'Evening dress — bodice toile', body: 'Toile in calico first. Check the neckline against the moodboard before the silk is cut.',
        lead: maria, assignee: 'Farida Khan', locked: false, daysAgo: 1 },
    ]) {
      await tx`insert into vendor_notes (org_id, vendor_id, title, body, project_id, scene_key, character_id, assignee_id, locked_at, created_at, updated_at)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${n.title}, ${n.body}, ${DEV.projectId}::uuid, ${n.lead.firstSceneKey}, ${n.lead.id}::uuid,
          ${member(n.assignee)}::uuid, ${n.locked ? new Date(Date.now() - 86_400_000) : null},
          now() - make_interval(days => ${n.daysAgo}), now() - make_interval(days => ${n.daysAgo}))`;
    }

    // A draft proposal: two styles, and two of the workshop's own gallery pieces as references.
    const pieces = await tx<{ id: string; title: string }[]>`
      select id, title from library_items where vendor_id = ${vendor}::uuid and library = 'vendor_work' and title in ('Evening gown', 'Frock coat')`;
    const piece = (title: string): string => {
      const p = pieces.find((x) => x.title === title);
      if (p === undefined) throw new Error(`fixture changed: the first demo workshop has no gallery piece "${title}"`);
      return p.id;
    };
    const [proposal] = await tx<{ id: string }[]>`
      insert into vendor_proposals (org_id, vendor_id, title, client_name, project_id, delivery_days, terms, status)
      values (${DEV.orgId}::uuid, ${vendor}::uuid, 'Evening wear — two looks', ${me.display_name ?? 'The production'}, ${DEV.projectId}::uuid, 18,
        '50% advance, balance on delivery. Fabric by the production unless stated.', 'draft')
      returning id`;
    if (proposal === undefined) throw new Error('impossible: the proposal insert returned no row');
    for (const [i, [style, quantity, rate]] of ([['Evening gown', 1, 5_200_000], ['Frock coat', 2, 3_800_000]] as const).entries()) {
      await tx`insert into vendor_proposal_lines (org_id, vendor_id, proposal_id, style, quantity, rate_minor, currency, sort_order)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${proposal.id}::uuid, ${style}, ${quantity}, ${rate}, 'INR', ${i})`;
      await tx`insert into vendor_proposal_refs (org_id, vendor_id, proposal_id, library_item_id)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${proposal.id}::uuid, ${piece(style)}::uuid)`;
    }

    // A cost sheet on tier P's greatcoat job: figures on three rows, the rest of the heads left empty.
    const [job] = await tx<{ id: string }[]>`
      select id from tailor_requests where vendor_id = ${vendor}::uuid and subject = 'Lead greatcoat — full make' and created_by_vendor = false`;
    if (job === undefined) throw new Error('fixture changed: tier P wrote no "Lead greatcoat — full make" request');
    const [sheet] = await tx<{ id: string }[]>`
      insert into vendor_cost_sheets (org_id, vendor_id, request_id) values (${DEV.orgId}::uuid, ${vendor}::uuid, ${job.id}::uuid) returning id`;
    if (sheet === undefined) throw new Error('impossible: the cost sheet insert returned no row');
    for (const [i, r] of [
      { label: 'Greatcoat', sub: 'Lead greatcoat — full make', master: 300_000, stitching: 450_000, finishing: 120_000, raw: 900_000, transport: null, days: 6 },
      { label: 'Lining', sub: null, master: null, stitching: 80_000, finishing: null, raw: 150_000, transport: null, days: 1 },
      { label: 'Buttons & trims', sub: null, master: null, stitching: null, finishing: null, raw: 60_000, transport: 20_000, days: null },
    ].entries()) {
      await tx`insert into vendor_cost_lines (org_id, vendor_id, sheet_id, label, sub, master_minor, stitching_minor, finishing_minor,
          raw_material_minor, transport_minor, days, currency, sort_order)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${sheet.id}::uuid, ${r.label}, ${r.sub}, ${r.master}, ${r.stitching}, ${r.finishing},
          ${r.raw}, ${r.transport}, ${r.days}, 'INR', ${i})`;
    }
  });
  log(`  tier Q  ${workshop}'s desk: 4 team members · 4 contacts · 2 private clients · 1 linked character · 2 notes (1 locked) · `
    + '1 proposal (2 styles, 2 references) · 1 cost sheet (figures on 3 rows) · 1 access link');
  const path = `/tailor/enter?t=${encodeURIComponent(token)}`;
  log(`  tier Q  open ${workshop}'s desk with this link — printed this once, never stored: ${webOrigin === null ? path : `${webOrigin}${path}`}`);
}

/* ── TIER R · the Tailor Network, populated like a working one ─────────────── */

/**
 * The tiers before this drew every picture as one flat colour and left the
 * base seed's placeholder names in place, so the Tailor Network read as a
 * fixture: sixteen request cards from "Untitled Development Project · Dev
 * Atelier · Dev Designer", catalogues of colour squares, category chips that
 * counted nothing. This tier makes it read like preview25's:
 *
 *  - every garment, cloth, workshop cover, moodboard tile, pattern sheet and
 *    reference is an illustration drawn by scripts/demo-art.mts;
 *  - a slate of three — The Long Winter (the parsed fixture's production),
 *    Monsoon Diaries and Brave New — 60s spot, preview25's own — from three
 *    houses, with requests from each to several workshops;
 *  - people with names: the designer and two colleagues;
 *  - catalogues that fit each workshop's trade, every piece with its facts and
 *    every category chip counting something;
 *  - on the newest open job, a cost sheet and a sent proposal.
 *
 * IT CHANGES ONLY WHAT THE SEED WROTE AND NOBODY HAS TOUCHED SINCE. An image is
 * re-pointed only while its row still holds the exact flat image an earlier
 * tier drew (recomputed from `FLAT`); a catalogue piece is rewritten only by
 * its workshop and seeded title, and only while it holds such an image; a name
 * only while it is still the base seed's placeholder. Rows it adds have fixed
 * ids or are looked for by their natural key first. So it runs on a fresh
 * database and on one somebody has been using, and a second run changes
 * nothing.
 */
async function tierR(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void> },
  core: Awaited<ReturnType<typeof api>>['core'],
  log: (s: string) => void,
): Promise<void> {
  const shaOf = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
  const stored = new Map<string, { sha: string; key: string; size: number }>();
  const put = async (bytes: Buffer): Promise<{ sha: string; key: string; size: number }> => {
    const sha = shaOf(bytes);
    const hit = stored.get(sha);
    if (hit !== undefined) return hit;
    const key = core.storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    const out = { sha, key, size: bytes.length };
    stored.set(sha, out);
    return out;
  };
  const OLD = {
    boards: FLAT.boards.map((c) => shaOf(png(96, 64, c))),
    covers: FLAT.workshops.map((c) => shaOf(png(120, 80, c))),
    pieces: FLAT.workshops.map((c) => shaOf(png(80, 100, c))),
    patterns: Array.from({ length: 6 }, (_, i) => shaOf(png(120, 90, FLAT.patternPreview(i)))),
    requestPhoto: shaOf(png(80, 80, FLAT.requestPhoto)),
    guide: shaOf(png(120, 160, FLAT.guide)),
  };
  const [vesna, dragutin, embroidery, harbour] = DEMO.vendors;
  const factory = DEMO.factory;
  const [rhea, neha] = DEMO.members;
  const [monsoon, brave] = DEMO.projects;
  const lk = (garment: Look['garment'], cloth: string, trim?: string, weave: Weave = 'twill'): Look =>
    ({ garment, cloth: hex(cloth), ...(trim === undefined ? {} : { trim: hex(trim) }), weave });
  const g = (garment: Look['garment'], cloth: string, trim?: string, weave?: Weave) => (): Buffer => garmentCard(lk(garment, cloth, trim, weave));
  const f = (cloth: string, weave: Weave, accent?: string) => (): Buffer => fabricCard(hex(cloth), weave, accent === undefined ? undefined : hex(accent));

  /* ── each workshop's catalogue, by its trade. `from` is the title tier G gave the piece; null adds one ── */
  interface Piece {
    from: string | null; title: string; category: string; year: number; madeFor: string | null; madeForName: string | null;
    consumption: string | null; cost: number | null; price: number | null; note: string | null; art: () => Buffer;
  }
  const P = (from: string | null, title: string, category: string, year: number, made: readonly [string, string] | null,
    consumption: string | null, cost: number | null, price: number | null, note: string | null, art: () => Buffer): Piece =>
    ({ from, title, category, year, madeFor: made?.[0] ?? null, madeForName: made?.[1] ?? null, consumption, cost, price, note, art });
  const CATALOGUES: readonly (readonly [string, readonly Piece[]])[] = [
    [vesna, [
      P('Frock coat', 'Frock coat', 'Coat', 2018, ['Movie', 'A period feature (demo)'], '4 m wool + 2 m lining', 18500, 41000, null, g('coat', '#3b2f2a')),
      P('Waistcoat', 'Waistcoat', 'Period', 2019, ['Series', 'Northlight Pictures (demo)'], '1.2 m wool + 0.8 m lining', 4800, 11000, null, g('waistcoat', '#6b3b2e')),
      P('Day dress', 'Day dress', 'Dress', 2020, ['Web series', 'A mystery series (demo)'], '5 m cotton lawn', 6200, 14500, null, g('dress', '#6b8fa3', '#2f4f6a', 'linen')),
      P('Field jacket', 'Field jacket', 'Jacket', 2021, ['Ad film', 'A 60s spot (demo)'], '2.5 m drill', 7800, 19000, null, g('jacket', '#7a6a4a')),
      P('Evening gown', 'Evening gown', 'Dress', 2022, ['Web series', 'Monsoon Diaries'], '7 m silk satin', 16000, 38000, null, g('gown', '#5e2a4a', '#c8a14a', 'silk')),
      P('Kurta set', 'Officer’s tunic', 'Military', 2023, ['Feature film', 'The Long Winter'], '2.2 m barathea + braid', 12400, 29000, null, g('tunic', '#26394f', '#7a1f2a')),
      P(null, 'Battle-worn greatcoat', 'Ageing', 2024, ['Feature film', 'The Long Winter'], '4.5 m wool', 21000, 46000,
        'Aged by hand: tea wash, abrasion at the cuffs and the hem.', g('greatcoat', '#5d5b4a')),
      P(null, 'Regency spencer', 'Period', 2017, ['Theatre', 'Seaside Theatre Company (demo)'], '1.5 m velvet', 5600, 13500, null, g('spencer', '#4a2a3a', undefined, 'velvet')),
    ]],
    [dragutin, [
      P('Frock coat', 'Charcoal suiting wool, 14 oz', 'Wool', 2024, ['Feature film', 'The Long Winter'], null, 420, 560, 'Per metre. About 40 m in stock.', f('#3a3d42', 'twill')),
      P('Waistcoat', 'Black cotton velvet', 'Velvet', 2023, ['Web series', 'Monsoon Diaries'], null, 380, 520, 'Per metre. About 25 m in stock.', f('#22181f', 'velvet')),
      P('Day dress', 'Oxblood lining silk', 'Silk', 2024, null, null, 300, 450, 'Per metre. About 60 m in stock.', f('#6b1f2a', 'silk')),
      P('Field jacket', 'Khaki cotton drill', 'Cotton', 2022, ['Ad film', 'Brave New — 60s spot'], null, 180, 260, 'Per metre. About 80 m in stock.', f('#a08a5a', 'twill')),
      P('Evening gown', 'Burgundy silk satin', 'Silk', 2023, null, null, 520, 760, 'Per metre. About 30 m in stock.', f('#5e1f3a', 'silk')),
      P('Kurta set', 'Undyed linen, 180 gsm', 'Linen', 2021, null, null, 140, 220, 'Per metre. About 100 m in stock.', f('#d8ccb0', 'linen')),
      P('Cape', 'Domed brass buttons', 'Trims', 2024, ['Feature film', 'The Long Winter'], null, 25, 40, 'Per button. About 500 in stock.',
        () => swatchTile(hex('#3a3d42'), 'twill', hex('#c8a14a'), true)),
    ]],
    [embroidery, [
      P('Frock coat', 'Zari collar panel', 'Zari', 2023, ['Feature film', 'The Long Winter'], '14 hours of handwork', 2400, 5200, null, f('#5a1a2a', 'zari')),
      P('Waistcoat', 'Bridal dupatta border', 'Bridal', 2022, null, '2.5 m of border', 6000, 12500, null, f('#9a1f2a', 'zari')),
      P('Day dress', 'Aari-work sleeve panel', 'Aari', 2021, null, '9 hours of handwork', 3200, 7000, null, f('#2f3f5a', 'zari', '#d9d4c7')),
      P('Field jacket', 'Sequin bodice', 'Sequin', 2023, ['Web series', 'Monsoon Diaries'], 'Hand-set sequins on net', 9000, 21000, null, g('gown', '#1f2a37', '#d9d4c7', 'zari')),
      P('Evening gown', 'Regimental badge, bullion', 'Zari', 2024, ['Feature film', 'The Long Winter'], '3 hours of handwork', 900, 2200, null, f('#26394f', 'zari')),
      P('Kurta set', 'Floral yoke, thread work', 'Aari', 2020, null, '11 hours of handwork', 4500, 9800, null, g('kurta', '#e3d2b0', '#8a2a3a', 'zari')),
      P('Cape', 'Bridal lehenga hem', 'Bridal', 2024, null, '6 m of hem, two widths', 18000, 42000, null, g('gown', '#9a1f2a', '#c8a14a', 'zari')),
      P('Trousers', 'Monogrammed cuffs', 'Zari', 2019, null, '2 hours a pair', 600, 1500, null, f('#efe6d2', 'zari', '#26394f')),
    ]],
    [harbour, [
      P('Frock coat', 'Officer uniform, navy', 'Uniforms', 2019, ['Feature film', 'The Long Winter'], null, null, 5000, 'Hire, per week. Twelve in stock, sizes 38–46.', g('tunic', '#26394f', '#7a1f2a')),
      P('Waistcoat', 'Police constable uniform', 'Uniforms', 2018, null, null, null, 3500, 'Hire, per week. Twenty in stock.', g('tunic', '#a08a5a', '#3a2f22')),
      P('Day dress', 'Edwardian day dress', 'Period', 2020, null, null, null, 4000, 'Hire, per week.', g('dress', '#8a9a7a', '#3a4a3a', 'linen')),
      P('Field jacket', 'Railway guard coat', 'Uniforms', 2017, null, null, null, 4500, 'Hire, per week.', g('greatcoat', '#2b2f3a')),
      P('Evening gown', 'Evening tailcoat', 'Formal', 2021, null, null, null, 6000, 'Hire, per week.', g('coat', '#1f2229')),
      P('Kurta set', 'Bandhgala, ivory', 'Formal', 2022, null, null, null, 5500, 'Hire, per week.', g('sherwani', '#e3d2b0', '#8a6a2a')),
      P('Cape', 'Belted raincoat', 'Outerwear', 2023, ['Web series', 'Monsoon Diaries'], null, null, 2500, 'Hire, per week. Eight in stock.', g('raincoat', '#b8a46a')),
      P('Trousers', 'Tweed waistcoat', 'Period', 2016, null, null, null, 1500, 'Hire, per week.', g('waistcoat', '#6b5a3a', '#3a2f22', 'check')),
      P('Blouse', 'School blazer', 'Uniforms', 2019, null, null, null, 2000, 'Hire, per week. Thirty in stock.', g('jacket', '#2f4a3a')),
    ]],
    [factory, [
      P('Frock coat', 'Crowd tee, ochre', 'Crowd', 2024, ['Ad film', 'Brave New — 60s spot'], '1.2 m jersey each', 220, 380, 'Per piece; forty cut from one approved pattern.', g('tee', '#c8a14a', undefined, 'knit')),
      P('Waistcoat', 'Crowd tee, indigo', 'Crowd', 2024, ['Ad film', 'Brave New — 60s spot'], '1.2 m jersey each', 220, 380, 'Per piece.', g('tee', '#2f3f5a', undefined, 'knit')),
      P('Day dress', 'Background waistcoats', 'Multiples', 2023, ['Feature film', 'The Long Winter'], '1 m wool each', 650, 1100, 'Per piece; twenty in a batch.', g('waistcoat', '#5a4a3a')),
      P('Field jacket', 'Villager kurtas', 'Crowd', 2022, null, '2.5 m cotton each', 480, 850, 'Per piece; thirty in a batch.', g('kurta', '#d8c8a0', '#efe6d2', 'linen')),
      P('Evening gown', 'Labourer trousers', 'Crowd', 2022, null, '1.4 m drill each', 380, 700, 'Per piece; thirty in a batch.', g('trousers', '#5a5040')),
      P('Kurta set', 'Office shirts', 'Multiples', 2021, null, '1.8 m poplin each', 420, 760, 'Per piece; fifteen in a batch.', g('blouse', '#9ab0c4', undefined, 'linen')),
      P('Cape', 'Rain capes', 'Multiples', 2023, ['Web series', 'Monsoon Diaries'], '2 m coated cotton each', 700, 1250, 'Per piece; twelve in a batch.', g('cape', '#3a4a5a')),
      P('Trousers', 'Factory jackets', 'Multiples', 2021, null, '2 m drill each', 900, 1600, 'Per piece; twenty-five in a batch.', g('jacket', '#4a5a6a')),
      P('Blouse', 'School sweaters', 'Multiples', 2020, null, '0.6 kg yarn each', 520, 900, 'Per piece; forty in a batch.', g('sweater', '#7a2a2a', undefined, 'knit')),
      P('Overcoat', 'Constable raincoats', 'Multiples', 2024, null, '2.8 m coated cotton each', 1100, 1900, 'Per piece; ten in a batch.', g('raincoat', '#3a3d32')),
    ]],
  ];

  const COVERS: readonly (readonly [string, () => Buffer])[] = [
    [vesna, () => railCover(hex('#c9b99a'), [lk('greatcoat', '#5d5b4a'), lk('coat', '#3b2f2a'), lk('tunic', '#26394f', '#7a1f2a'), lk('gown', '#5e2a4a', '#c8a14a', 'silk'), lk('waistcoat', '#6b3b2e')])],
    [dragutin, () => boltShelf(hex('#cdbf9f'), [[hex('#3a3d42'), 'twill'], [hex('#22181f'), 'velvet'], [hex('#6b1f2a'), 'silk'], [hex('#a08a5a'), 'twill'], [hex('#d8ccb0'), 'linen'], [hex('#5e1f3a'), 'silk']])],
    [embroidery, () => railCover(hex('#d4c3a3'), [lk('gown', '#9a1f2a', '#c8a14a', 'zari'), lk('kurta', '#e3d2b0', '#8a2a3a', 'zari'), lk('sherwani', '#e3d2b0', '#8a6a2a'), lk('gown', '#1f2a37', '#d9d4c7', 'zari')])],
    [harbour, () => railCover(hex('#bfc4c0'), [lk('tunic', '#26394f', '#7a1f2a'), lk('tunic', '#a08a5a', '#3a2f22'), lk('greatcoat', '#2b2f3a'), lk('coat', '#1f2229'), lk('raincoat', '#b8a46a')])],
    [factory, () => railCover(hex('#c2b8a6'), [lk('tee', '#c8a14a', undefined, 'knit'), lk('tee', '#2f3f5a', undefined, 'knit'), lk('tee', '#c8a14a', undefined, 'knit'), lk('tee', '#2f3f5a', undefined, 'knit'), lk('sweater', '#7a2a2a', undefined, 'knit')])],
  ];
  const MOOD: readonly (readonly [string, number, () => Buffer])[] = [
    [DEMO.boards[0], 0, () => moodTile([hex('#1c2a3a'), hex('#5d5b4a'), hex('#c8a14a'), hex('#8a8d90')], lk('greatcoat', '#1c2a3a'))],
    [DEMO.boards[0], 1, () => moodTile([hex('#3a3d42'), hex('#6b1f2a'), hex('#c8a14a'), hex('#e9dfcb')], lk('tunic', '#26394f', '#7a1f2a'))],
    [DEMO.boards[1], 2, () => moodTile([hex('#5a6b7a'), hex('#efe6d2'), hex('#c98a8a'), hex('#1f2a37')], lk('dress', '#6b8fa3', '#2f4f6a', 'linen'))],
    [DEMO.boards[1], 3, () => moodTile([hex('#b93c26'), hex('#d8c3a0'), hex('#7a8a6a'), hex('#1f2a37')], lk('spencer', '#4a2a3a', undefined, 'velvet'))],
  ];
  const PATTERN_PIECES: readonly (readonly [string, number])[] = [
    ['Greatcoat block', 4], ['Dress uniform jacket', 4], ['Day dress bodice', 3], ['Travelling cape', 2], ['Waistcoat, background', 3], ['Trouser block', 2],
  ];
  const REFS: readonly (readonly [string, () => Buffer])[] = [
    [DEMO.requests[0], () => swatchTile(hex('#3a3d42'), 'twill', hex('#c8a14a'), true)],
    [DEMO.requests[1], () => swatchTile(hex('#3a3d42'), 'twill')],
    [DEMO.requests[2], () => swatchTile(hex('#6b1f2a'), 'silk')],
  ];

  // Every picture is drawn and stored before the transaction: a PUT is not something a rollback undoes.
  const pieceArt = new Map<string, { sha: string; key: string; size: number }>();
  for (const [vendor, pieces] of CATALOGUES) for (const p of pieces) pieceArt.set(`${vendor}:${p.title}`, await put(p.art()));
  const coverArt = new Map<string, { sha: string; key: string; size: number }>();
  for (const [vendor, art] of COVERS) coverArt.set(vendor, await put(art()));
  const moodArt = await Promise.all(MOOD.map(async ([, , art]) => put(art())));
  const patternArt = new Map<number, { sha: string; key: string; size: number }>();
  for (const [, n] of PATTERN_PIECES) if (!patternArt.has(n)) patternArt.set(n, await put(patternSheet(n)));
  const refArt = await Promise.all(REFS.map(async ([, art]) => put(art())));
  const guideArt = await put(formCard(lk('tunic', '#26394f', '#7a1f2a')));

  let repointed = 0;
  let rewritten = 0;
  let added = 0;
  let renamed = 0;
  const counted = (rows: readonly unknown[]): number => rows.length;

  await sql.begin(async (tx) => {
    /* ── the base seed's placeholders, while they are still placeholders ── */
    renamed += counted(await tx`update users set display_name = 'Ananya Iyer' where id = ${DEV.userId}::uuid and display_name = 'Dev Designer' returning id`);
    renamed += counted(await tx`update orgs set name = 'Ananya Iyer Studio' where id = ${DEV.orgId}::uuid and name = ${DEV.orgName} returning id`);
    renamed += counted(await tx`
      update production_houses set name = 'Studio Pravah', city = coalesce(city, 'Mumbai')
      where id = ${DEMO.houses[0]}::uuid and name = ${DEV.orgName}
        and not exists (select 1 from production_houses o where o.org_id = ${DEV.orgId}::uuid and lower(btrim(o.name)) = 'studio pravah')
      returning id`);
    renamed += counted(await tx`
      update projects set title = 'The Long Winter',
        production_house = case when production_house = ${DEV.orgName} then 'Studio Pravah' else production_house end
      where id = ${DEV.projectId}::uuid and title = ${DEV.projectTitle} returning id`);
    // Tier P wrote the production's title into a few subjects and messages while it was still the placeholder.
    renamed += counted(await tx`
      update tailor_requests set subject = replace(subject, ${DEV.projectTitle}, 'The Long Winter'),
        note = replace(note, ${DEV.projectTitle}, 'The Long Winter')
      where org_id = ${DEV.orgId}::uuid and (subject like ${`%${DEV.projectTitle}%`} or note like ${`%${DEV.projectTitle}%`}) returning id`);
    renamed += counted(await tx`
      update tailor_request_messages set body = replace(body, ${DEV.projectTitle}, 'The Long Winter')
      where org_id = ${DEV.orgId}::uuid and body like ${`%${DEV.projectTitle}%`} returning id`);
    // …and tier Q named a proposal's client after the designer while the designer was still the placeholder.
    renamed += counted(await tx`
      update vendor_proposals set client_name = 'Ananya Iyer'
      where org_id = ${DEV.orgId}::uuid and client_name = 'Dev Designer' returning id`);

    /* ── two colleagues, two houses, two productions ── */
    await tx`insert into users (id, email, display_name) values
      (${rhea}::uuid, 'rhea.menon@demo.example', 'Rhea Menon'), (${neha}::uuid, 'neha.joshi@demo.example', 'Neha Joshi')
      on conflict do nothing`;
    await tx`insert into memberships (org_id, user_id, role) values
      (${DEV.orgId}::uuid, ${rhea}::uuid, 'designer'), (${DEV.orgId}::uuid, ${neha}::uuid, 'designer') on conflict do nothing`;
    for (const [hid, name, founded] of [[DEMO.houses2[0], 'Yash Visuals', 2009], [DEMO.houses2[1], 'Pravah Ads', 2016]] as const) {
      await tx`insert into production_houses (id, org_id, name, city, founded_year, created_by)
        values (${hid}::uuid, ${DEV.orgId}::uuid, ${name}, 'Mumbai', ${founded}, ${DEV.userId}::uuid) on conflict do nothing`;
    }
    const houseId = async (name: string): Promise<string | null> => {
      const [h] = await tx<{ id: string }[]>`select id from production_houses where org_id = ${DEV.orgId}::uuid and lower(btrim(name)) = lower(${name})`;
      return h?.id ?? null;
    };
    for (const [pid, title, house, type, format, status, director] of [
      [monsoon, 'Monsoon Diaries', 'Yash Visuals', 'series', 'Web Series', 'shooting', 'K. Sharma (demo)'],
      [brave, 'Brave New — 60s spot', 'Pravah Ads', 'ad_film', 'Ad Film', 'pre_production', 'S. Rao (demo)'],
    ] as const) {
      added += counted(await tx`
        insert into projects (id, org_id, title, production_house, production_house_id, content_type, format, status, director, created_by)
        values (${pid}::uuid, ${DEV.orgId}::uuid, ${title}, ${house}, ${await houseId(house)}::uuid, ${type}, ${format}, ${status}, ${director}, ${DEV.userId}::uuid)
        on conflict (id) do nothing returning id`);
    }

    /* ── pictures, only where the seed's own flat image is still in place ── */
    for (const [vendor] of COVERS) {
      const art = coverArt.get(vendor);
      if (art === undefined) continue;
      repointed += counted(await tx`
        update vendors set cover_storage_key = ${art.key}, cover_sha256 = ${art.sha}, cover_media_type = 'image/png'
        where id = ${vendor}::uuid and cover_sha256 = any(${OLD.covers}) returning id`);
    }
    for (const [i, [board, which]] of MOOD.entries()) {
      const art = moodArt[i];
      const old = OLD.boards[which];
      if (art === undefined || old === undefined) continue;
      repointed += counted(await tx`
        update moodboard_images set storage_key = ${art.key}, content_hash = ${art.sha}, byte_size = ${art.size}
        where moodboard_id = ${board}::uuid and content_hash = ${old} returning id`);
    }
    for (const [name, n] of PATTERN_PIECES) {
      const art = patternArt.get(n);
      if (art === undefined) continue;
      repointed += counted(await tx`
        update patterns set preview_storage_key = ${art.key}, preview_sha256 = ${art.sha}, preview_byte_size = ${art.size}
        where org_id = ${DEV.orgId}::uuid and name = ${name} and preview_sha256 = any(${OLD.patterns}) returning id`);
    }
    for (const [i, [requestId]] of REFS.entries()) {
      const art = refArt[i];
      if (art === undefined) continue;
      repointed += counted(await tx`
        update library_items set storage_key = ${art.key}, sha256 = ${art.sha}, byte_size = ${art.size}
        where library = 'request_ref' and request_id = ${requestId}::uuid and sha256 = ${OLD.requestPhoto} returning id`);
    }
    repointed += counted(await tx`
      update measurement_guide_images set storage_key = ${guideArt.key}, sha256 = ${guideArt.sha}, byte_size = ${guideArt.size}
      where guide_id = ${DEMO.guide}::uuid and sha256 = ${OLD.guide} returning id`);
    repointed += counted(await tx`
      update tailor_request_files set storage_key = ${guideArt.key}, sha256 = ${guideArt.sha}, byte_size = ${guideArt.size}
      where org_id = ${DEV.orgId}::uuid and sha256 = ${OLD.guide} returning id`);

    /* ── catalogues: each seeded piece rewritten by (workshop, seeded title); new ones added by title ── */
    for (const [vendor, pieces] of CATALOGUES) {
      for (const p of pieces) {
        const art = pieceArt.get(`${vendor}:${p.title}`);
        if (art === undefined) continue;
        const currency = p.cost === null && p.price === null ? null : 'INR';
        if (p.from !== null) {
          rewritten += counted(await tx`
            update library_items set title = ${p.title}, category = ${p.category}, year = ${p.year}, made_for = ${p.madeFor},
              made_for_name = ${p.madeForName}, consumption = ${p.consumption}, cost_minor = ${p.cost === null ? null : p.cost * 100},
              price_minor = ${p.price === null ? null : p.price * 100}, currency = ${currency}, note = ${p.note},
              storage_key = ${art.key}, sha256 = ${art.sha}, media_type = 'image/png', byte_size = ${art.size}, updated_at = now()
            where vendor_id = ${vendor}::uuid and library = 'vendor_work' and title = ${p.from} and sha256 = any(${OLD.pieces})
            returning id`);
        } else {
          added += counted(await tx`
            insert into library_items (org_id, library, vendor_id, title, category, year, made_for, made_for_name, consumption,
              cost_minor, price_minor, currency, note, storage_key, sha256, media_type, byte_size, created_by)
            select ${DEV.orgId}::uuid, 'vendor_work', ${vendor}::uuid, ${p.title}, ${p.category}, ${p.year}, ${p.madeFor}, ${p.madeForName},
              ${p.consumption}, ${p.cost === null ? null : p.cost * 100}, ${p.price === null ? null : p.price * 100}, ${currency}, ${p.note},
              ${art.key}, ${art.sha}, 'image/png', ${art.size}, ${DEV.userId}::uuid
            where not exists (select 1 from library_items where vendor_id = ${vendor}::uuid and library = 'vendor_work' and lower(title) = lower(${p.title}))
            returning id`);
        }
      }
    }

    /* ── tags that match what each workshop now shows, and the services it offers ── */
    const TAGS: readonly (readonly [string, 'category' | 'service', string])[] = [
      [vesna, 'service', 'Alterations'],
      [dragutin, 'category', 'Silk'], [dragutin, 'category', 'Cotton'], [dragutin, 'category', 'Linen'], [dragutin, 'category', 'Trims'],
      [dragutin, 'service', 'Sampling'], [dragutin, 'service', 'Cutting to length'],
      [embroidery, 'category', 'Aari'], [embroidery, 'category', 'Sequin'], [embroidery, 'service', 'Hand embroidery'], [embroidery, 'service', 'Panel mounting'],
      [harbour, 'category', 'Period'], [harbour, 'category', 'Formal'], [harbour, 'category', 'Outerwear'],
      [harbour, 'service', 'Rentals'], [harbour, 'service', 'Alterations'], [harbour, 'service', 'On-set fittings'],
      [factory, 'service', 'Bulk production'], [factory, 'service', 'Pattern grading'], [factory, 'service', 'Stitching'],
    ];
    for (const [vendor, kind, tag] of TAGS) {
      added += counted(await tx`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${kind}, ${tag}, ${DEV.userId}::uuid) on conflict do nothing returning id`);
    }
    // Tier G used to file "Fittings" as a rental house's category; it is a service, and no piece is a fitting.
    // Where the service is already there, the category is the seed's own misfiled copy and goes.
    renamed += counted(await tx`
      update vendor_tags set kind = 'service', tag = 'On-set fittings'
      where vendor_id = ${harbour}::uuid and kind = 'category' and tag = 'Fittings' and created_by = ${DEV.userId}::uuid
        and not exists (select 1 from vendor_tags s where s.vendor_id = ${harbour}::uuid and s.kind = 'service' and lower(s.tag) = 'on-set fittings')
      returning id`);
    renamed += counted(await tx`
      delete from vendor_tags
      where vendor_id = ${harbour}::uuid and kind = 'category' and tag = 'Fittings' and created_by = ${DEV.userId}::uuid
        and exists (select 1 from vendor_tags s where s.vendor_id = ${harbour}::uuid and s.kind = 'service' and lower(s.tag) = 'on-set fittings')
      returning id`);

    /* ── your team's reviews: one each per member, as the table allows ── */
    const REVIEWS: readonly (readonly [string, string, number, string | null])[] = [
      [vesna, DEMO.colleague, 5, 'Fittings were on time and the ageing read right on camera.'], [vesna, rhea, 4, 'Fair quotes; careful finishing.'],
      [dragutin, DEMO.colleague, 4, 'Samples came in two days.'], [dragutin, rhea, 5, 'The velvet matched the swatch exactly.'],
      [embroidery, DEMO.colleague, 5, 'The zari panel held up under the lights.'], [embroidery, neha, 4, null],
      [harbour, rhea, 4, 'Uniforms needed taking in; done the same day.'], [harbour, neha, 3, 'Stock is good, paperwork slow.'],
      [factory, DEMO.colleague, 4, 'Forty tees on time; sizing was consistent.'], [factory, neha, 5, 'Matched the approved pattern to the stitch.'],
    ];
    for (const [vendor, by, rating, comment] of REVIEWS) {
      added += counted(await tx`insert into reviews (org_id, vendor_id, rating, comment, created_by)
        values (${DEV.orgId}::uuid, ${vendor}::uuid, ${rating}, ${comment}, ${by}::uuid) on conflict do nothing returning id`);
    }

    /* ── requests from the whole slate, written as the API writes them; each looked for by its subject first ── */
    const request = async (r: {
      projectId: string; vendorId: string; subject: string; status: string; quantity: number | null; budget: number | null;
      dueInDays: number | null; daysAgo: number; by: string; messages: readonly { from: 'sender' | 'workshop'; body: string; hoursAfter: number }[];
    }): Promise<string> => {
      const [have] = await tx<{ id: string }[]>`
        select id from tailor_requests where vendor_id = ${r.vendorId}::uuid and project_id = ${r.projectId}::uuid and subject = ${r.subject}`;
      if (have !== undefined) return have.id;
      // Six hours back from "now" for today's, so no message is dated in the future.
      const at = `${r.daysAgo} days 6 hours`;
      const [row] = await tx<{ id: string }[]>`
        insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, note, due_on, status, quantity, budget_minor, currency,
          created_by, created_by_vendor, created_at, updated_at)
        values (${DEV.orgId}::uuid, ${r.projectId}::uuid, ${r.vendorId}::uuid, 'manual', ${r.subject}, ${r.messages[0]?.body ?? null},
          ${r.dueInDays === null ? null : new Date(Date.now() + r.dueInDays * 86_400_000).toISOString().slice(0, 10)},
          ${r.status}, ${r.quantity}, ${r.budget === null ? null : r.budget * 100}, ${r.budget === null ? null : 'INR'},
          ${r.by}::uuid, false, now() - ${at}::interval, now() - ${at}::interval + make_interval(hours => ${r.messages.at(-1)?.hoursAfter ?? 0}))
        returning id`;
      if (row === undefined) throw new Error('impossible: the request insert returned no row');
      for (const m of r.messages) {
        await tx`insert into tailor_request_messages (org_id, request_id, body, author_user_id, author_vendor_id, created_at)
          values (${DEV.orgId}::uuid, ${row.id}::uuid, ${m.body}, ${m.from === 'sender' ? r.by : null}::uuid,
            ${m.from === 'workshop' ? r.vendorId : null}::uuid, now() - ${at}::interval + make_interval(hours => ${m.hoursAfter}))`;
      }
      added += 1;
      return row.id;
    };
    const suits = await request({ projectId: monsoon, vendorId: vesna, subject: 'Slim suit — 3 copies for the rain scene', status: 'quoted',
      quantity: 3, budget: 54000, dueInDays: 12, daysAgo: 0, by: rhea, messages: [
        { from: 'sender', body: 'Three slim suits for the rain scene — one hero, two doubles that will get soaked. Charcoal, single-breasted, slim lapel.', hoursAfter: 0 },
        { from: 'workshop', body: '₹54,000 for the three, eight working days from the fitting. Proposal attached on the desk.', hoursAfter: 3 },
        { from: 'sender', body: 'Booking the fitting for Thursday.', hoursAfter: 4 }] });
    await request({ projectId: monsoon, vendorId: harbour, subject: 'Raincoats to hire — 6 for the street scenes', status: 'new',
      quantity: 6, budget: 15000, dueInDays: 6, daysAgo: 1, by: neha, messages: [
        { from: 'sender', body: 'Six belted raincoats, any dark colour, for two days of street scenes. Sizes M to XL.', hoursAfter: 0 }] });
    await request({ projectId: brave, vendorId: vesna, subject: 'Weekend knit — alterations', status: 'done',
      quantity: 3, budget: 6000, dueInDays: -2, daysAgo: 9, by: rhea, messages: [
        { from: 'sender', body: 'Three knits for the weekend scene — take in at the waist and shorten the sleeves by 2 cm.', hoursAfter: 0 },
        { from: 'workshop', body: 'Altered and pressed.', hoursAfter: 26 },
        { from: 'workshop', body: 'Done and sent with the runner.', hoursAfter: 50 }] });
    await request({ projectId: brave, vendorId: factory, subject: 'Crowd tees — 40 in two colours', status: 'in_progress',
      quantity: 40, budget: 36000, dueInDays: 5, daysAgo: 3, by: neha, messages: [
        { from: 'sender', body: 'Forty tees, twenty ochre and twenty indigo, sizes S to XL in even numbers.', hoursAfter: 0 },
        { from: 'workshop', body: 'Cutting from the approved pattern; the first twenty by Monday.', hoursAfter: 20 }] });
    await request({ projectId: DEV.projectId, vendorId: harbour, subject: 'Officer uniforms to hire — 12', status: 'quoted',
      quantity: 12, budget: 60000, dueInDays: 9, daysAgo: 2, by: DEMO.colleague, messages: [
        { from: 'sender', body: 'Twelve officer uniforms for the parade scene; we can alter, but navy and red only.', hoursAfter: 0 },
        { from: 'workshop', body: 'Twelve in stock. ₹5,000 each for the shoot week, alterations included.', hoursAfter: 5 }] });
    await request({ projectId: DEV.projectId, vendorId: embroidery, subject: 'Bridal border for Maria’s wedding gown', status: 'in_progress',
      quantity: 1, budget: 22000, dueInDays: 14, daysAgo: 4, by: DEV.userId, messages: [
        { from: 'sender', body: 'A zari border along the hem and the cuffs — the motif from the moodboard, scaled down.', hoursAfter: 0 },
        { from: 'workshop', body: 'Sampled two widths; photographs by tomorrow.', hoursAfter: 30 }] });

    /* ── on the newest open job: the workshop's own cost sheet, and the proposal it sent ── */
    const [sheet] = await tx<{ id: string }[]>`
      insert into vendor_cost_sheets (org_id, vendor_id, request_id) values (${DEV.orgId}::uuid, ${vesna}::uuid, ${suits}::uuid)
      on conflict (request_id) do nothing returning id`;
    if (sheet !== undefined) {
      for (const [i, r] of [
        { label: 'Slim suit — hero', sub: 'Charcoal, single-breasted', master: 2500, stitching: 6000, finishing: 1500, raw: 7000, pattern: 800, wastage: null, days: 6 },
        { label: 'Slim suit — double', sub: 'Same cloth, reinforced seams', master: null, stitching: 5000, finishing: 800, raw: 6500, pattern: null, wastage: 300, days: 4 },
        { label: 'Slim suit — double', sub: 'One size up, for the stunt double', master: null, stitching: 5000, finishing: 800, raw: 6500, pattern: null, wastage: 300, days: 4 },
      ].entries()) {
        await tx`insert into vendor_cost_lines (org_id, vendor_id, sheet_id, label, sub, master_minor, stitching_minor, finishing_minor,
            raw_material_minor, pattern_minor, wastage_minor, days, currency, sort_order)
          values (${DEV.orgId}::uuid, ${vesna}::uuid, ${sheet.id}::uuid, ${r.label}, ${r.sub}, ${r.master === null ? null : r.master * 100},
            ${r.stitching * 100}, ${r.finishing * 100}, ${r.raw * 100}, ${r.pattern === null ? null : r.pattern * 100},
            ${r.wastage === null ? null : r.wastage * 100}, ${r.days}, 'INR', ${i})`;
      }
      added += 1;
    }
    const [proposal] = await tx<{ id: string }[]>`
      insert into vendor_proposals (org_id, vendor_id, title, client_name, project_id, delivery_days, terms, status, sent_at, request_id)
      select ${DEV.orgId}::uuid, ${vesna}::uuid, 'Rain-scene suits — three copies', 'Rhea Menon', ${monsoon}::uuid, 8,
        '50% advance, balance on delivery. The doubles come back after the shoot.', 'sent', now() - interval '2 hours', ${suits}::uuid
      where not exists (select 1 from vendor_proposals where vendor_id = ${vesna}::uuid and title = 'Rain-scene suits — three copies')
      returning id`;
    if (proposal !== undefined) {
      for (const [i, [style, quantity, rate]] of ([['Slim suit — hero', 1, 22000], ['Slim suit — double', 2, 16000]] as const).entries()) {
        await tx`insert into vendor_proposal_lines (org_id, vendor_id, proposal_id, style, quantity, rate_minor, currency, sort_order)
          values (${DEV.orgId}::uuid, ${vesna}::uuid, ${proposal.id}::uuid, ${style}, ${quantity}, ${rate * 100}, 'INR', ${i})`;
      }
      added += 1;
    }
    const [cutter] = await tx<{ id: string }[]>`select id from vendor_team_members where vendor_id = ${vesna}::uuid and name = 'Joseph D’Souza'`;
    added += counted(await tx`
      insert into vendor_notes (org_id, vendor_id, title, body, project_id, assignee_id)
      select ${DEV.orgId}::uuid, ${vesna}::uuid, 'Rain suits — fitting list',
        'Hero: charcoal, slim lapel, working cuffs. Doubles: same cloth, reinforced seams; one a size up for the stunt double. Bring the hero to Thursday’s fitting basted, not finished.',
        ${monsoon}::uuid, ${cutter?.id ?? null}::uuid
      where not exists (select 1 from vendor_notes where vendor_id = ${vesna}::uuid and title = 'Rain suits — fitting list')
      returning id`);
  });

  if (repointed + rewritten + added + renamed === 0) { log('  tier R  already in place — nothing changed'); return; }
  const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
  log(`  tier R  ${plural(repointed, 'picture', 'pictures')} drawn in place of flat colour · ${plural(rewritten, 'catalogue piece', 'catalogue pieces')} rewritten for their workshop · `
    + `${plural(added, 'row', 'rows')} added · ${plural(renamed, 'placeholder', 'placeholders')} named — productions, requests, pieces, tags, reviews, a cost sheet, a proposal and a note`);
}


/* ── TIER T · sir's own pictures, from his design file ─────────────────────── */

/**
 * Sir judges the app beside his prototype, and his prototype is photographs:
 * an actor's headshot on every character card, a poster on the production
 * card, a workroom behind every craft. Every picture the tiers above store is
 * drawn. This tier puts HIS pictures where one fits, in the demo account only.
 *
 * WHERE THEY COME FROM. His design file, "CostumeAI Studio 7th dec.html"
 * (`DEMO_PICTURES_FROM`, else ~/Downloads), read where it lives when the seed
 * runs and checked by its md5. The pictures are his, from his own design file,
 * and are used only in the demo account at seed time: they go from that file
 * into the demo orgs' storage, and nothing — no picture, no byte of one —
 * enters the repo. Without the file, or with a different one, the tier says so
 * in one line and the seed carries on with the drawings.
 *
 * NUMBERING. His file embeds 161 base64 images; picture n is the n-th in order
 * of appearance: 1–79 and 117–161 garments and products, 80–91 workrooms,
 * 92–114 studio headshots, 115 and 116 posters. A cast headshot sits under its
 * character's name in his file, and that name is checked before the face is
 * used, so a character gets the face HE gave it, not whatever sits at a number.
 *
 * NEVER A BRAND. Many of his garment photographs show a label, a monogram or a
 * maker's stripes. Only the pictures named below are used, each looked at for
 * one, and a garment photograph goes only where the piece's own words describe
 * it.
 *
 * WHAT GOES WHERE, AND WHAT IS LEFT:
 *  - The Long Winter's cover: his poster for it (115). His other poster names a
 *    production the demo does not have, so it is used nowhere.
 *  - its characters: the headshot he filed under each name (92–99). A character
 *    he gave no face keeps none. An actor playing one of them gets the same
 *    face, his second copy of it (100–107), as their front reference.
 *  - tier S's sample freelancers: one face each from his other production's
 *    cast (108–114), or the face he gave a character this script does not have
 *    (94), never one face for two people; and, first in the portfolio, a
 *    workroom photograph where it shows that person's craft.
 *  - tier N's graphic designers have no photo column, so no face; the three
 *    whose craft a workroom photograph shows get it as their first piece.
 *  - one listing, one closet piece and three catalogue pieces whose words
 *    describe one of his photographs.
 *
 * IT CHANGES ONLY WHAT THE SEED DREW AND NOBODY HAS TOUCHED SINCE — tier R's
 * rule. A picture is replaced only while its row holds no picture or the one an
 * earlier tier drew (recomputed here, and matched by sha256 or, where another
 * zlib deflated it, by its pixels); a portfolio photograph is added only while
 * none of that title is there. Anything else is left as found and counted on
 * the log line, so a second run changes nothing.
 */
const SIR_PICTURES = { file: 'CostumeAI Studio 7th dec.html', md5: '016f46092934177951cc757509cd0def', count: 161 } as const;

/** The production his poster and cast are for, and his poster for it. */
const LONG_WINTER = { title: 'The Long Winter', poster: 115 } as const;

/**
 * His cast headshots, by the name he filed each under: [the character's face,
 * his second copy of the same face]. KAT is in his cast and not in the parsed
 * fixture; PETYA is in the fixture and not in his cast.
 */
const CAST = new Map<string, readonly [number, number]>([
  ['ALEXEI', [92, 100]], ['DUBROV', [93, 101]], ['MARIA', [95, 103]], ['OSIPOV', [96, 104]],
  ['SERGEI', [97, 105]], ['VIKTORIA', [98, 106]], ['YEVGENI', [99, 107]],
]);

/** Tier S's sample freelancers by slug: a face, and workroom photographs of their own craft as [picture, title, tag]. */
const FREELANCER_PICTURES: readonly { slug: string; face: number | null; works: readonly (readonly [number, string, string])[] }[] = [
  { slug: 'meher-joshi', face: 94, works: [] },
  { slug: 'imtiaz-qureshi', face: 109, works: [[83, 'Cutting the cloth', 'Tailoring'], [85, 'Toile on the form', 'Pattern']] },
  { slug: 'lata-deshmukh', face: 110, works: [[87, 'Handwork, in progress', 'Embroidery']] },
  { slug: 'kabir-sethi', face: 111, works: [[80, 'At the dye vat', 'Dyeing']] },
  { slug: 'tara-menon', face: 113, works: [[89, 'A fitting', 'Fitting']] },
  { slug: 'neel-bhatt', face: 108, works: [] },
  // His file has three women's faces to spare and tier S has four women; she keeps none rather than share one.
  { slug: 'ira-fernandes', face: null, works: [] },
  { slug: 'sameer-pawar', face: 112, works: [[86, 'At the machine', 'Uniform'], [91, 'Boots and leather', 'Leather']] },
];

/** Tier N's graphic designers whose craft one of his workroom photographs shows: their first piece. */
const TALENT_PICTURES: readonly (readonly [string, number])[] = [['Wren Hollis', 90], ['Ilse Varga', 81], ['Tomas Reed', 84]];

interface SirPicture { n: number; bytes: Buffer; type: string; sha: string; label: string | null }

/**
 * Every base64 image in his file, in order of appearance, numbered from 1, with
 * the name it is filed under where it sits in an object of names — `"MARIA":"data:…`,
 * or `\"MARIA\": \"data:…` inside the page his file embeds as a string.
 */
function sirPictures(html: string): SirPicture[] {
  const out: SirPicture[] = [];
  for (const m of html.matchAll(/data:image\/([a-z+.-]+);base64,([A-Za-z0-9+/=]+)/g)) {
    const [, kind, data] = m;
    if (kind === undefined || data === undefined) throw new Error('impossible: a data URI matched without its type or its data');
    const bytes = Buffer.from(data, 'base64');
    const before = html.slice(Math.max(0, m.index - 40), m.index);
    out.push({
      n: out.length + 1, bytes, type: `image/${kind}`, sha: createHash('sha256').update(bytes).digest('hex'),
      label: /"([A-Z]+)\\?":\s*\\?"$/.exec(before)?.[1] ?? null,
    });
  }
  return out;
}

/**
 * A PNG's header and its inflated image data: its pixels, whichever zlib
 * deflated them. Null when the bytes are not a PNG.
 */
function pngPixels(file: Uint8Array): Buffer | null {
  const b = Buffer.from(file);
  if (!b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return null;
  const header: Buffer[] = [];
  const data: Buffer[] = [];
  for (let at = 8; at + 8 <= b.length;) {
    const length = b.readUInt32BE(at);
    const type = b.toString('ascii', at + 4, at + 8);
    if (type === 'IHDR') header.push(b.subarray(at + 8, at + 8 + length));
    if (type === 'IDAT') data.push(b.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  if (header.length !== 1) return null;
  try { return Buffer.concat([...header, inflateSync(Buffer.concat(data))]); } catch { return null; }
}

async function tierT(
  sql: postgres.Sql,
  storage: { put(key: string, bytes: Uint8Array, type: string): Promise<void>; get(key: string): Promise<Uint8Array> },
  core: Awaited<ReturnType<typeof api>>['core'],
  log: (s: string) => void,
): Promise<void> {
  const from = process.env['DEMO_PICTURES_FROM'] ?? path.join(homedir(), 'Downloads', SIR_PICTURES.file);
  if (!existsSync(from)) {
    log(`  tier T  skipped — sir's design file is not at ${from}; set DEMO_PICTURES_FROM to its path for his pictures`);
    return;
  }
  const file = await readFile(from);
  const md5 = createHash('md5').update(file).digest('hex');
  if (md5 !== SIR_PICTURES.md5) {
    log(`  tier T  skipped — ${from} is not his 7 December file (md5 ${md5}, expected ${SIR_PICTURES.md5})`);
    return;
  }
  const pictures = sirPictures(file.toString('utf8'));
  if (pictures.length !== SIR_PICTURES.count) {
    throw new Error(`impossible: his file has the right md5 and ${pictures.length} pictures, not ${SIR_PICTURES.count}; the extraction is wrong`);
  }
  const picture = (n: number): SirPicture => {
    const p = pictures[n - 1];
    if (p === undefined) throw new Error(`impossible: his file has no picture ${n}`);
    return p;
  };
  // A face goes to the name he filed it under. If that has moved, every face would land on the wrong character.
  for (const [name, faces] of CAST) {
    for (const n of faces) {
      const label = picture(n).label;
      if (label !== name) throw new Error(`picture ${n} is filed under ${label ?? 'no name'} in his file, not ${name}`);
    }
  }

  interface Stored { key: string; sha: string; size: number; type: string }
  const stored = new Map<string, Stored>();
  // Every picture is stored before any transaction: a PUT is not something a rollback undoes.
  const put = async (n: number, orgId: string, scope: string): Promise<Stored> => {
    const p = picture(n);
    const key = core.storageKeyFor(orgId, scope, p.sha);
    const hit = stored.get(key);
    if (hit !== undefined) return hit;
    await storage.put(key, new Uint8Array(p.bytes), p.type);
    const out = { key, sha: p.sha, size: p.bytes.length, type: p.type };
    stored.set(key, out);
    return out;
  };
  interface Drawing { sha: string; bytes: Buffer }
  const drawing = (bytes: Buffer): Drawing => ({ sha: createHash('sha256').update(bytes).digest('hex'), bytes });
  /** What the earlier tiers drew, recomputed: the only pictures this tier replaces. */
  const DRAWN = {
    cover: [drawing(png(160, 90, FLAT.cover))],
    references: Array.from({ length: 7 }, (_, i) => drawing(png(80, 100, FLAT.reference(i)))),
    talent: Array.from({ length: 18 }, (_, i) => drawing(png(90, 120, FLAT.talent(i + 1)))),
    closet: Array.from({ length: 8 }, (_, i) => drawing(png(80, 100, FLAT.closet(i)))),
    pieces: FLAT.workshops.map((c) => drawing(png(80, 100, c))),
  };
  const [vesna, dragutin, embroidery] = DEMO.vendors;
  const look = (garment: Look['garment'], cloth: string, trim: string, weave: Weave): Look => ({ garment, cloth: hex(cloth), trim: hex(trim), weave });
  /** [workshop, piece, picture, the drawing tier R gave the piece]. */
  const CATALOGUE: readonly (readonly [string, string, number, () => Buffer])[] = [
    [vesna, 'Evening gown', 56, () => garmentCard(look('gown', '#5e2a4a', '#c8a14a', 'silk'))],
    [embroidery, 'Sequin bodice', 24, () => garmentCard(look('gown', '#1f2a37', '#d9d4c7', 'zari'))],
    [dragutin, 'Domed brass buttons', 82, () => swatchTile(hex('#3a3d42'), 'twill', hex('#c8a14a'), true)],
  ];

  const placed = { cover: 0, cast: 0, actors: 0, faces: 0, workrooms: 0, designers: 0, listing: 0, closet: 0, catalogue: 0 };
  let already = 0;
  let kept = 0;
  const missing: string[] = [];
  const faceless: string[] = [];
  /**
   * Is the stored picture one the seed drew? By its sha256, and failing that by its PIXELS: one drawing deflates to
   * different bytes under another zlib (Node 25's differs from Node 22's, which wrote the tiers above on the dev
   * machine), so a sha alone takes the seed's own drawing for somebody's upload and leaves it in place.
   */
  const drawnBySeed = async (sha: string, key: string | null, drawn: readonly Drawing[]): Promise<boolean> => {
    if (drawn.some((d) => d.sha === sha)) return true;
    if (key === null || drawn.length === 0) return false;
    let bytes: Uint8Array;
    try { bytes = await storage.get(key); } catch { return false; } // a picture that cannot be read cannot be shown to be ours
    const seen = pngPixels(bytes);
    return seen !== null && drawn.some((d) => pngPixels(d.bytes)?.equals(seen) === true);
  };
  /** Place over nothing or the seed's own drawing; never over a picture somebody chose. */
  const verdict = async (now: { sha: string | null; key: string | null }, ours: string, drawn: readonly Drawing[]): Promise<'place' | 'already' | 'kept'> =>
    now.sha === ours ? 'already' : now.sha === null || await drawnBySeed(now.sha, now.key, drawn) ? 'place' : 'kept';

  /* ── the demo studio's rows ── */
  const mine = async (n: number): Promise<Stored> => put(n, DEV.orgId, DEV.projectId);
  const poster = await mine(LONG_WINTER.poster);
  const castFaces = new Map<string, readonly [Stored, Stored]>();
  for (const [name, [face, copy]] of CAST) castFaces.set(name, [await mine(face), await mine(copy)]);
  const talentArt = new Map<string, Stored>();
  for (const [name, n] of TALENT_PICTURES) talentArt.set(name, await mine(n));
  const tunic = await mine(34);
  const trousers = await mine(13);
  const catalogueArt = new Map<string, Stored>();
  for (const [vendor, title, n] of CATALOGUE) catalogueArt.set(`${vendor}:${title}`, await mine(n));

  await sql.begin(async (tx) => {
    type Held = { id: string; sha: string | null; key: string | null };
    const repoint = async (what: string, rows: readonly Held[], to: Stored, drawn: readonly Drawing[]): Promise<number> => {
      if (rows.length === 0) { missing.push(what); return 0; }
      let n = 0;
      for (const r of rows) {
        const v = await verdict(r, to.sha, drawn);
        if (v === 'already') already += 1;
        else if (v === 'kept') kept += 1;
        else {
          await tx`update library_items set storage_key = ${to.key}, sha256 = ${to.sha}, media_type = ${to.type}, byte_size = ${to.size}
            where id = ${r.id}::uuid`;
          n += 1;
        }
      }
      return n;
    };

    const productions = await tx<Held[]>`
      select id, cover_sha256 as sha, cover_storage_key as key from projects where org_id = ${DEV.orgId}::uuid and title = ${LONG_WINTER.title}`;
    if (productions.length === 0) missing.push(`a production named ${LONG_WINTER.title}`);
    for (const p of productions) {
      const v = await verdict(p, poster.sha, DRAWN.cover);
      if (v === 'already') { already += 1; continue; }
      if (v === 'kept') { kept += 1; continue; }
      await tx`update projects set cover_storage_key = ${poster.key}, cover_sha256 = ${poster.sha}, cover_media_type = ${poster.type},
        cover_byte_size = ${poster.size} where id = ${p.id}::uuid`;
      placed.cover += 1;
    }

    const characters = await tx<(Held & { name: string })[]>`
      select c.id, c.canonical_name as name, cp.photo_sha256 as sha, cp.photo_storage_key as key
      from characters c join projects p on p.id = c.project_id left join character_profiles cp on cp.character_id = c.id
      where c.org_id = ${DEV.orgId}::uuid and p.title = ${LONG_WINTER.title}`;
    if (characters.length === 0) missing.push(`characters in ${LONG_WINTER.title}`);
    for (const c of characters) {
      const face = castFaces.get(c.name.toUpperCase())?.[0];
      if (face === undefined) { faceless.push(c.name); continue; }
      const v = await verdict(c, face.sha, []);
      if (v === 'already') { already += 1; continue; }
      if (v === 'kept') { kept += 1; continue; }
      await tx`insert into character_profiles (character_id, org_id, photo_storage_key, photo_sha256, photo_media_type, photo_byte_size, updated_by)
        values (${c.id}::uuid, ${DEV.orgId}::uuid, ${face.key}, ${face.sha}, ${face.type}, ${face.size}, ${DEV.userId}::uuid)
        on conflict (character_id) do update set photo_storage_key = excluded.photo_storage_key, photo_sha256 = excluded.photo_sha256,
          photo_media_type = excluded.photo_media_type, photo_byte_size = excluded.photo_byte_size
        where character_profiles.photo_sha256 is null`;
      placed.cast += 1;
    }

    // An actor playing one of his named characters wears that character's face; one playing two would have two, so gets neither.
    const casting = await tx<{ id: string; plays: string }[]>`
      select cp.performer_id as id, c.canonical_name as plays
      from character_performers cp join characters c on c.id = cp.character_id join projects p on p.id = c.project_id
      join performers pf on pf.id = cp.performer_id
      where pf.org_id = ${DEV.orgId}::uuid and p.title = ${LONG_WINTER.title}`;
    const actorFaces = new Map<string, Set<string>>();
    for (const r of casting) if (CAST.has(r.plays.toUpperCase())) actorFaces.set(r.id, (actorFaces.get(r.id) ?? new Set()).add(r.plays.toUpperCase()));
    for (const [performer, plays] of actorFaces) {
      const [name] = [...plays];
      const copy = plays.size === 1 && name !== undefined ? castFaces.get(name)?.[1] : undefined;
      if (copy === undefined) { faceless.push(`the actor playing ${[...plays].sort().join(' and ')}`); continue; }
      const refs = await tx<Held[]>`
        select id, sha256 as sha, storage_key as key from library_items where library = 'm2m' and performer_id = ${performer}::uuid and title = 'Front, relaxed'`;
      if (refs.length > 0) { placed.actors += await repoint('an actor’s front reference', refs, copy, DRAWN.references); continue; }
      await tx`insert into library_items (org_id, library, title, performer_id, storage_key, sha256, media_type, byte_size, created_by)
        values (${DEV.orgId}::uuid, 'm2m', 'Front, relaxed', ${performer}::uuid, ${copy.key}, ${copy.sha}, ${copy.type}, ${copy.size}, ${DEV.userId}::uuid)`;
      placed.actors += 1;
    }

    for (const [name] of TALENT_PICTURES) {
      const art = talentArt.get(name);
      if (art === undefined) continue;
      const rows = await tx<Held[]>`
        select li.id, li.sha256 as sha, li.storage_key as key from library_items li join talent_profiles t on t.id = li.talent_id
        where t.org_id = ${DEV.orgId}::uuid and t.name = ${name} and li.library = 'portfolio' and li.title = ${`${name} — piece 1`}`;
      placed.designers += await repoint(`${name}'s first piece`, rows, art, DRAWN.talent);
    }

    placed.listing += await repoint('the listing Linen day tunic', await tx<Held[]>`
      select li.id, li.sha256 as sha, li.storage_key as key from library_items li join market_listings l on l.id = li.listing_id
      where l.org_id = ${DEV.orgId}::uuid and l.title = 'Linen day tunic' and li.library = 'listing'`, tunic, DRAWN.talent);
    placed.closet += await repoint('the closet piece High-waisted trousers', await tx<Held[]>`
      select id, sha256 as sha, storage_key as key from library_items where org_id = ${DEV.orgId}::uuid and library = 'closet' and title = 'High-waisted trousers'`,
      trousers, DRAWN.closet);
    for (const [vendor, title, , drawn] of CATALOGUE) {
      const art = catalogueArt.get(`${vendor}:${title}`);
      if (art === undefined) continue;
      placed.catalogue += await repoint(`the catalogue piece ${title}`, await tx<Held[]>`
        select id, sha256 as sha, storage_key as key from library_items where vendor_id = ${vendor}::uuid and library = 'vendor_work' and title = ${title}`,
        art, [drawing(drawn()), ...DRAWN.pieces]);
    }
  });

  /* ── tier S's sample freelancers, each in their own studio, published again only when something changed ── */
  for (const f of FREELANCER_PICTURES) {
    if (f.face === null && f.works.length === 0) continue;
    const [portfolio] = await sql<{ id: string; org_id: string; user_id: string }[]>`
      select fp.id, fp.org_id, fp.user_id from freelancer_portfolios fp join users u on u.id = fp.user_id
      where lower(u.email) = ${`sample-${f.slug}@samples.costumeai.invalid`} and fp.is_sample`;
    if (portfolio === undefined) { missing.push(`the sample freelancer ${f.slug}`); continue; }
    const face = f.face === null ? null : await put(f.face, portfolio.org_id, 'org');
    const works: (Stored & { title: string; tag: string })[] = [];
    for (const [n, title, tag] of f.works) works.push({ ...(await put(n, portfolio.org_id, 'org')), title, tag });
    const ext = (type: string): string => (type === 'image/jpeg' ? 'jpg' : type.replace('image/', ''));
    const file = async (tx: postgres.TransactionSql, s: Stored, name: string): Promise<string> => {
      const [row] = await tx<{ id: string }[]>`
        insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${portfolio.org_id}::uuid, 'picture', ${s.key}, ${s.sha}, ${s.size}, ${s.type}, ${`${f.slug}-${name}.${ext(s.type)}`}, ${portfolio.user_id}::uuid)
        returning id`;
      if (row === undefined) throw new Error('impossible: the file insert returned no row');
      return row.id;
    };

    await sql.begin(async (tx) => {
      let changed = false;
      if (face !== null) {
        const [now] = await tx<{ file: string | null; sha: string | null }[]>`
          select fp.portrait_file_id as file, o.sha256 as sha from freelancer_portfolios fp left join org_files o on o.id = fp.portrait_file_id
          where fp.id = ${portfolio.id}::uuid`;
        if (now?.file === null) {
          await tx`update freelancer_portfolios set portrait_file_id = ${await file(tx, face, 'portrait')}::uuid
            where id = ${portfolio.id}::uuid and portrait_file_id is null`;
          placed.faces += 1;
          changed = true;
        } else if (now?.sha === face.sha) already += 1;
        else kept += 1;
      }
      const have = await tx<{ title: string; sha: string }[]>`
        select w.title, o.sha256 as sha from portfolio_works w join org_files o on o.id = w.file_id where w.portfolio_id = ${portfolio.id}::uuid`;
      const adding = works.filter((w) => !have.some((h) => h.title === w.title));
      for (const w of works) {
        const there = have.find((h) => h.title === w.title);
        if (there !== undefined) { if (there.sha === w.sha) already += 1; else kept += 1; }
      }
      if (adding.length > 0) {
        // First in the portfolio, so the card's first pictures are the photographs; the drawings keep their order after them.
        await tx`update portfolio_works set position = position + ${adding.length} where portfolio_id = ${portfolio.id}::uuid`;
        for (const [i, w] of adding.entries()) {
          await tx`insert into portfolio_works (org_id, portfolio_id, file_id, title, tag, position, created_by)
            values (${portfolio.org_id}::uuid, ${portfolio.id}::uuid, ${await file(tx, w, `work-${w.title.toLowerCase().replace(/[^a-z]+/g, '-')}`)}::uuid,
              ${w.title}, ${w.tag}, ${i}, ${portfolio.user_id}::uuid)`;
        }
        placed.workrooms += adding.length;
        changed = true;
      }
      // Published again, as that freelancer, through the function the app calls — only if it is published now.
      const [published] = await tx<{ id: string }[]>`select id from public_portfolios where portfolio_id = ${portfolio.id}::uuid`;
      if (changed && published !== undefined) {
        await tx`select set_config('app.current_org', ${portfolio.org_id}, true)`;
        await tx`select set_config('app.current_user', ${portfolio.user_id}, true)`;
        await tx`select app.publish_portfolio(${portfolio.id}::uuid)`;
      }
    });
  }

  const total = Object.values(placed).reduce((a, b) => a + b, 0);
  const tail = `${faceless.length > 0 ? ` · no face of his for ${[...faceless].sort().join(', ')}` : ''}`
    + `${kept > 0 ? ` · ${kept} left as found (not the seed's own picture)` : ''}`
    + `${missing.length > 0 ? ` · not found: ${missing.join('; ')}` : ''}`;
  if (total === 0) { log(`  tier T  already in place — nothing changed (${already} of sir's pictures where they belong)${tail}`); return; }
  log(`  tier T  ${total} of sir's pictures placed from his design file — cover ${placed.cover} · cast ${placed.cast} · actors ${placed.actors} · `
    + `freelancer faces ${placed.faces} · workroom photos ${placed.workrooms} · designers' pieces ${placed.designers} · listing ${placed.listing} · `
    + `closet ${placed.closet} · catalogue ${placed.catalogue}${tail}`);
}

/* ── CLI · `pnpm seed:demo [--no-analyse]` — LAST in the file: a top-level await above a `const` reads it before
   it is set (tier T's SIR_PICTURES did, and every run stopped there) ─────────────────────────────────── */

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const pgPort = process.env['POSTGRES_PORT'] ?? '5432';
  const ownerUrl = process.env['DATABASE_URL']
    ?? `postgres://costume:costume@localhost:${pgPort}/costume`;
  const minioPort = process.env['MINIO_PORT'] ?? '9000';
  const storageConfig: StorageConfig = {
    endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${minioPort}`,
    region: process.env['S3_REGION'] ?? 'us-east-1',
    bucket: process.env['S3_BUCKET'] ?? 'costume-dev',
    accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
    secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
  };
  const analyse = !process.argv.includes('--no-analyse');

  const { migrate, assertDatabaseReachable } = await import('@costume/db');
  const { ensureBucket } = await import('@costume/api');

  process.stdout.write(`demo seed → ${ownerUrl.replace(/\/\/[^@]*@/, '//…@')}\n`);
  await assertDatabaseReachable(ownerUrl);
  const applied = await migrate(ownerUrl);
  if (applied.length > 0) process.stdout.write(`  applied ${applied.length} migration(s)\n`);
  await ensureBucket(storageConfig);

  const webPort = process.env['WEB_PORT'];
  const result = await seedDemo(ownerUrl, storageConfig, { analyse, ...(webPort === undefined ? {} : { webOrigin: `http://localhost:${webPort}` }) });
  process.stdout.write('\nrows for the demo org, read from the database:\n');
  process.stdout.write(`${formatCounts(result)}\n`);
}
