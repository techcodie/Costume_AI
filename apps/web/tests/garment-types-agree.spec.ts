/**
 * ══ ONE GARMENT CATALOGUE, WRITTEN DOWN FIVE TIMES ══
 *
 * `garment_type` decides which body regions carry an allowance, so it is a
 * closed vocabulary rather than free text. It is enumerated by hand in five
 * places, and until this file nothing compared any of them:
 *
 *   1  GARMENT_TYPES in apps/web/lib/garment.ts          the catalogue
 *   2  GARMENT_TYPES in apps/api/src/routes/measurement-specs.ts   validation
 *   3  measurement_specifications_garment_type_valid      CHECK, 0061
 *   4  specification_garments_type_valid                  CHECK, 0062
 *   5  garment_identities_type_valid                      CHECK, 0063
 *
 * ── WHY ALL THREE CONSTRAINTS, NOT JUST 0061's ──
 *
 * Because a marker is only worth having if it is exhaustive. A guard over one
 * of three CHECKs would tell the next reader the vocabulary is held while two
 * tables drifted freely — and it would be believed, which is worse than no
 * guard. The three were found by asking the DATABASE which constraints mention
 * the column, not by reading the migration that happened to be known about.
 *
 * ── WHAT THIS IS NOT ──
 *
 * `garment_type` is NOT the embroidery garment and NOT a garment asset. Three
 * different questions, deliberately kept apart:
 *
 *   garment_type       WHAT a specification is for. Eleven values, upper and
 *                      lower body, and the only one of the three the database
 *                      constrains.
 *   embroidery garment WHICH SURFACE a design was previewed on. Six values, a
 *                      SUBSET of the catalogue, upper-body only because every
 *                      placement preset names a place on a torso. Stored in
 *                      `config.embroidery` as jsonb, so no CHECK reaches it —
 *                      guarded by embroidery-vocabularies-agree.spec.ts.
 *   garment asset      the DRAWING for one of those six surfaces.
 *
 * A value belonging to the catalogue and not to the embroidery subset —
 * `trousers`, say — is correct in both places. So these two files must never be
 * merged, and neither is evidence about the other.
 *
 * ── WHERE EACH SIDE IS READ FROM, AND WHY ──
 *
 * The catalogue is IMPORTED. `lib/garment.ts` has no imports of its own and no
 * 'use client', so it is a plain module and there is nothing to parse.
 *
 * The CHECKs are read from the LIVE DATABASE with `pg_get_constraintdef`, not
 * from the migration files. That is the more robust extraction of the two: it
 * is independent of how anybody formats SQL, it reflects what is actually being
 * enforced rather than what one migration once said, and it stays correct if a
 * later migration alters the constraint. `global-setup.ts` resets and migrates
 * this database at the start of every run, so it IS the migrations — just
 * evaluated rather than read.
 *
 * Only the API's list is read as SOURCE TEXT, and only because there is no
 * better option: the web suite cannot import a Fastify route module, and
 * `apps/api`'s own test project is no better placed — its tsconfig has
 * `rootDir: '.'` with `include: ['src','test']` under NodeNext, so importing
 * `lib/garment.ts` across the package boundary would need a `.js` path that
 * does not exist. A third hand-written copy of the vocabulary in this file
 * would be a sixth place to keep in step, drifting exactly like the fifth. So
 * the text is parsed, and the parse asserts its own premise below.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { GARMENT_TYPES } from '../lib/garment';
import { OWNER_URL } from './fixtures';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SPECS_ROUTE = path.join(HERE, '..', '..', 'api', 'src', 'routes', 'measurement-specs.ts');

/**
 * The CHECKs that enumerate this vocabulary today.
 *
 * Named rather than only discovered, because discovery alone cannot tell
 * "there is no such constraint" from "there is nothing to check". A renamed,
 * dropped, or quietly-rewritten constraint has to be a FAILURE, and the only
 * way to notice one is to have said which ones were expected.
 */
const KNOWN_CONSTRAINTS = [
  'measurement_specifications_garment_type_valid',
  'specification_garments_type_valid',
  'garment_identities_type_valid',
] as const;

/** Single-quoted literals, unescaped. Postgres renders the permitted set as
 * `ARRAY['top'::text, …]`, so the literals ARE the vocabulary. */
function literalsIn(text: string): string[] {
  return [...text.matchAll(/'((?:[^']|'')*)'/g)].map((m) => (m[1] ?? '').replace(/''/g, "'"));
}

/**
 * Every CHECK in the database that enumerates a `garment_type`.
 *
 * `contype = 'c'` and an enumerating shape, so a constraint that merely
 * mentions the column — a cross-column rule, say — is not mistaken for a
 * vocabulary. A vocabulary CHECK rewritten into a non-enumerating predicate
 * therefore drops OUT of this set, which is exactly what the
 * `KNOWN_CONSTRAINTS` assertion below exists to catch.
 */
async function enumeratingChecks(sql: postgres.Sql): Promise<Map<string, string>> {
  const rows = await sql<{ name: string; def: string }[]>`
    select conname as name, pg_get_constraintdef(oid) as def
    from pg_constraint
    where contype = 'c'
      and pg_get_constraintdef(oid) like '%garment_type%'
      and pg_get_constraintdef(oid) like '%= ANY (ARRAY[%'`;
  return new Map(rows.map((r) => [r.name, r.def]));
}

let sql: postgres.Sql;
let checks: Map<string, string>;

test.beforeAll(async () => {
  sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  checks = await enumeratingChecks(sql);
});

test.afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test.describe('the garment catalogue, the API and the database name the same garments', () => {
  /*
   * THE CATALOGUE IS THE REFERENCE, so it has to be real before anything is
   * compared against it. Every assertion in this file is true of an empty
   * catalogue: `[].filter(...)` is `[]`, and `[].every(...)` is `true`.
   */
  test('the catalogue is not empty — every comparison below is true of nothing', () => {
    expect(
      GARMENT_TYPES.length,
      'GARMENT_TYPES in apps/web/lib/garment.ts read as empty. Every other test in '
      + 'this file compares against it and would pass having compared nothing.',
    ).toBeGreaterThan(1);
  });

  test('the API declares its vocabulary as a literal array', () => {
    const source = readFileSync(SPECS_ROUTE, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(
      /const GARMENT_TYPES = \[[^\]]*\] as const;/.test(source),
      'GARMENT_TYPES is no longer declared as `const GARMENT_TYPES = [...] as const;` in '
      + 'apps/api/src/routes/measurement-specs.ts. This guard has stopped guarding: the '
      + 'next test reads an empty list and passes. Point it at the new declaration, or — '
      + 'if the vocabulary now comes from somewhere the web app can import — delete the '
      + 'parse and import it instead.',
    ).toBe(true);
  });

  test('the catalogue and the API validation permit the same garments', () => {
    const source = readFileSync(SPECS_ROUTE, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const declaration = /const GARMENT_TYPES = \[([^\]]*)\] as const;/.exec(source);
    const api = literalsIn(declaration?.[1] ?? '').sort();
    /* Widened to `string[]` on purpose: the other two sides are read from source
       text and from SQL, so they are plain strings, and a comparison between them
       and `GarmentType` has to happen at the wider type. Narrowing here would only
       move the cast somewhere less obvious. */
    const web: readonly string[] = [...GARMENT_TYPES].sort();

    /* Non-vacuity, stated separately from the comparison so a failed parse
       cannot be mistaken for agreement. */
    expect(api.length, 'the API vocabulary read as empty — see the test above').toBeGreaterThan(1);

    const inCatalogueOnly = web.filter((v) => !api.includes(v));
    expect(
      inCatalogueOnly,
      `the catalogue offers ${inCatalogueOnly.join(', ')}, which the API does not permit. `
      + '`readNullableEnum` answers 400 and the specification cannot be saved with it — a '
      + 'picker offering a garment nobody can store. Add it to GARMENT_TYPES in '
      + 'apps/api/src/routes/measurement-specs.ts.',
    ).toEqual([]);

    const inApiOnly = api.filter((v) => !web.includes(v));
    expect(
      inApiOnly,
      `the API permits ${inApiOnly.join(', ')}, which the catalogue does not name. `
      + 'GARMENT_PATTERNS has no entry for it, so `garmentAsset` throws and the fit engine '
      + 'has no regions or ease for it. Either add it to GARMENT_TYPES in '
      + 'apps/web/lib/garment.ts with its cut, or drop it from the API.',
    ).toEqual([]);
  });

  test('every CHECK this vocabulary is known to have still exists and still enumerates', () => {
    /*
     * The rename/drop detector, and the reason discovery is not enough on its
     * own. A constraint that was dropped, renamed, or rewritten as a general
     * predicate leaves the set below silently — and a comparison over the
     * constraints that REMAIN would pass, reporting that the vocabulary is held
     * when one table had stopped holding it.
     */
    const missing = KNOWN_CONSTRAINTS.filter((name) => !checks.has(name));
    expect(
      missing,
      `${missing.join(', ')} no longer exists as an enumerating CHECK on garment_type. `
      + 'Either it was renamed — in which case KNOWN_CONSTRAINTS must be pointed at the '
      + 'new name — or a migration dropped it, or it was rewritten into a predicate that '
      + 'no longer lists its values. In every one of those cases that table has stopped '
      + 'refusing a garment type nobody has defined.',
    ).toEqual([]);

    expect(
      checks.size,
      'no enumerating garment_type CHECK was found in the database at all. The schema this '
      + 'suite migrates is not the one these tests assume.',
    ).toBeGreaterThan(0);
  });

  test('every live CHECK permits exactly the catalogue', () => {
    expect(checks.size, 'no constraints read — see the test above').toBeGreaterThan(0);
    /* Widened to `string[]` on purpose: the other two sides are read from source
       text and from SQL, so they are plain strings, and a comparison between them
       and `GarmentType` has to happen at the wider type. Narrowing here would only
       move the cast somewhere less obvious. */
    const web: readonly string[] = [...GARMENT_TYPES].sort();

    /*
     * Every discovered constraint is compared, not only the known three. A
     * fourth table given a garment_type CHECK is covered the day it lands
     * rather than the day somebody remembers this file.
     */
    for (const [name, definition] of checks) {
      const permitted = literalsIn(definition).sort();

      expect(permitted.length, `${name} enumerates nothing`).toBeGreaterThan(1);

      const refusedByDatabase = web.filter((v) => !permitted.includes(v));
      expect(
        refusedByDatabase,
        `${name} REFUSES ${refusedByDatabase.join(', ')}, which the catalogue offers. A `
        + 'specification saved with one gets a 23514 from the database — a 500 out of a '
        + 'code path that typechecks, on a value a picker presented as valid. Add them in '
        + 'a NEW migration; never by editing an applied one.',
      ).toEqual([]);

      const admittedButUnnamed = permitted.filter((v) => !web.includes(v));
      expect(
        admittedButUnnamed,
        `${name} admits ${admittedButUnnamed.join(', ')}, which the catalogue does not `
        + 'name. A row carrying one reaches the fit engine with no pattern, no regions and '
        + 'no ease, and reads as a garment the product cannot describe. Either add it to '
        + 'the catalogue or drop it from the constraint in a new migration.',
      ).toEqual([]);
    }
  });

  /**
   * `fit_profile` is the SAME shape and is NOT guarded here: four values, one
   * list in the API, one in the web client, and three CHECKs
   * (`measurement_specifications`, `specification_garments`,
   * `garment_identities`). It is left alone deliberately rather than
   * overlooked — this file is scoped to one vocabulary, and a second one
   * belongs in its own change where its own drift directions can be proved.
   */
});
