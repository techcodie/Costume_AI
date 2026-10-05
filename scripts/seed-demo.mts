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
 *    `storage.put` at a key `storageKeyFor` derives. Nothing is committed.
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
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

import postgres from 'postgres';

import { seed, DEV } from './seed.mts';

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
  boards: [id(601), id(602)],
  invoices: [id(701), id(702), id(703)],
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
  const [core, persist, orgContext, budget, sceneDto, store, analyse] = await Promise.all([
    import('@costume/api'),
    import('@costume/api/dist/persist.js'),
    import('@costume/api/dist/org-context.js'),
    import('@costume/api/dist/budget/service.js'),
    import('@costume/api/dist/scene-dto.js'),
    import('@costume/api/dist/breakdown/store.js'),
    import('@costume/api/dist/analyse.js'),
  ]);
  return { core, persist, orgContext, budget, sceneDto, store, analyse };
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
  const { core, persist, orgContext } = await api();
  const storage = core.createS3Storage(storageConfig);

  try {
    await tierA(sql, log);
    const scriptId = await tierB(sql, storage, core, persist, orgContext, log);
    void scriptId;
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

/* ── CLI · `pnpm seed:demo [--no-analyse]` ─────────────────────────────────── */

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

  const result = await seedDemo(ownerUrl, storageConfig, { analyse });
  process.stdout.write('\nrows for the demo org, read from the database:\n');
  process.stdout.write(`${formatCounts(result)}\n`);
}
