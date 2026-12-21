/**
 * THE SQL VOCABULARY AND THE TYPESCRIPT VOCABULARY ARE ONE LIST, HELD IN TWO
 * PLACES — SO SOMETHING HAS TO COMPARE THEM.
 *
 * ── THE GAP THIS CLOSES ──
 *
 * `KIND_GROUPS` forces a decision on every new operation kind: a kind in no
 * group fails `orphans-are-collected.test.ts`. That guard is entirely in
 * TypeScript, and the database enumerates the same kinds AGAIN, by hand, in two
 * CHECK constraints it cannot see:
 *
 *   breakdown_operations_kind_valid                        which kinds exist
 *   breakdown_operations_story_day_is_authored_and_keyed   which must be authored
 *
 * So the next kind added gets stopped by one guard and waved through by the
 * other. That is not hypothetical — it is precisely what migration 0057 had to
 * repair: the author CHECK named two kinds by hand, and a third added after it
 * was written would have been governed by nothing and inserted with
 * `created_by` NULL. A judgement nobody made, admitted by a constraint that
 * looks like it covers the case.
 *
 * ── WHY IT READS THE DEFINITION RATHER THAN LISTING THE KINDS ──
 *
 * A test holding its own copy of the vocabulary would be a THIRD hand-written
 * enumeration to keep in sync, and the third copy drifts exactly like the
 * second. `pg_get_constraintdef` returns what the database is actually
 * enforcing, so the only list anybody maintains is the TypeScript one.
 *
 * ── AND THE SHAPE IS CONFIRMED, NOT ASSUMED ──
 *
 * Both constraints DO enumerate kinds as string literals rather than using a
 * general predicate — checked, and asserted below, because a guard written for
 * a hand list would be silently vacuous against a `kind ~ '^story_day_'`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { AUTHORED_KINDS, OPERATION_KINDS } from '../src/breakdown/types.js';
import { OWNER_URL } from './db-url.js';

let owner: postgres.Sql;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
});

afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

/** The live definition, or a loud failure — an absent constraint is a result. */
async function definitionOf(name: string): Promise<string> {
  const rows = await owner<{ def: string }[]>`
    select pg_get_constraintdef(oid) as def
    from pg_constraint where conname = ${name}`;
  const def = rows[0]?.def;
  expect(
    def,
    `${name} does not exist. Either it was renamed — in which case this guard `
    + 'has stopped guarding and must be pointed at the new name — or a '
    + 'migration dropped it.',
  ).toBeDefined();
  return def ?? '';
}

/**
 * The single-quoted literals in a constraint definition, unescaped.
 *
 * Postgres renders the array as `ARRAY['merge'::text, 'undo'::text, …]`, so the
 * literals ARE the permitted values. `''` is Postgres's escape for a quote
 * inside one; no kind contains a quote today, and unescaping it costs nothing
 * against the day one does.
 */
function literalsIn(definition: string): string[] {
  return [...definition.matchAll(/'((?:[^']|'')*)'/g)].map((m) => (m[1] ?? '').replace(/''/g, "'"));
}

describe('the CHECK and the type agree about which kinds exist', () => {
  it('the constraint enumerates literals — a general predicate would make this vacuous', async () => {
    const definition = await definitionOf('breakdown_operations_kind_valid');
    expect(
      definition,
      'kind_valid no longer compares against a literal array. If it now uses a '
      + 'pattern or a lookup table this whole file is unnecessary — delete it '
      + 'rather than weakening it.',
    ).toMatch(/kind = ANY \(ARRAY\[/);
  });

  it('every declared kind is PERMITTED by the live constraint', async () => {
    const permitted = new Set(literalsIn(await definitionOf('breakdown_operations_kind_valid')));
    const refused = OPERATION_KINDS.filter((k) => !permitted.has(k));
    expect(
      refused,
      `${refused.length} kind(s) are declared in OperationKind and REFUSED by the `
      + 'database. Writing one returns a 23514 at runtime, from a code path that '
      + 'typechecks. Add them to breakdown_operations_kind_valid in a new '
      + 'migration — never by editing an applied one.',
    ).toEqual([]);
  });

  it('and the constraint permits nothing the type does not declare', async () => {
    /*
     * The other direction, and it is not symmetry for its own sake. A kind the
     * database accepts and the type does not name is a kind `applyOperations`
     * reaches as `not_implemented` — a row that inserts cleanly and then
     * conflicts on every replay for ever.
     */
    const permitted = literalsIn(await definitionOf('breakdown_operations_kind_valid'));
    const declared = new Set<string>(OPERATION_KINDS);
    const undeclared = permitted.filter((k) => !declared.has(k));
    expect(
      undeclared,
      `the database permits ${undeclared.join(', ')}, which OperationKind does not `
      + 'name. Either declare and implement them, or drop them from the CHECK.',
    ).toEqual([]);
  });
});

describe('the CHECK and the type agree about which kinds must be authored', () => {
  /*
   * TWO CONSTRAINTS NOW, one per family, each named for what it governs:
   * story day (0056, 0057) and the heading correction (0241). Widening the
   * story-day one to cover a heading correction would have worked and would
   * have made its name false in every refusal a person reads. So the guard
   * reads BOTH and holds their UNION to AUTHORED_KINDS — a kind governed by
   * either is governed.
   */
  const AUTHOR_CONSTRAINTS = [
    'breakdown_operations_story_day_is_authored_and_keyed',
    'breakdown_operations_heading_is_authored_and_keyed',
  ] as const;

  /** The literals in every author constraint that ARE kinds. The rest are 'sceneKey' and regexes. */
  async function governedKinds(): Promise<Set<string>> {
    const kinds = new Set<string>(OPERATION_KINDS);
    const governed = new Set<string>();
    for (const name of AUTHOR_CONSTRAINTS) {
      for (const v of literalsIn(await definitionOf(name))) if (kinds.has(v)) governed.add(v);
    }
    return governed;
  }

  it.each(AUTHOR_CONSTRAINTS)('%s names its kinds by hand — which is why this exists', async (name) => {
    const definition = await definitionOf(name);
    expect(
      definition,
      `${name} no longer enumerates kinds. If it now derives them — a prefix `
      + 'match, say — this guard is unnecessary for it and should stop reading '
      + 'it rather than be left passing over a shape it was not written for.',
    ).toMatch(/kind <> ALL \(ARRAY\[|kind <> ALL \(\(ARRAY\[|NOT \(kind = ANY|kind <> '[a-z_]+'::text/);
    // Non-vacuity: the constraint governs at least one kind, or the union
    // below could be satisfied by a constraint that names nothing.
    const kinds = new Set<string>(OPERATION_KINDS);
    expect(literalsIn(definition).filter((v) => kinds.has(v)).length).toBeGreaterThan(0);
  });

  it('every kind that must be authored IS governed by a live constraint', async () => {
    const governed = await governedKinds();
    const ungoverned = AUTHORED_KINDS.filter((k) => !governed.has(k));
    expect(
      ungoverned,
      `${ungoverned.join(', ')} must name an author and the database does not `
      + 'require it. The row inserts with created_by NULL — a judgement nobody '
      + 'made — and every TypeScript guard waves it through. This is exactly '
      + 'what 0057 had to repair for story_day_examined.',
    ).toEqual([]);
  });

  it('and the constraints govern nothing that is not on the list', async () => {
    // A kind a CHECK requires an author for, that nobody decided should be
    // authored, refuses a legitimate write at 23514.
    const authored = new Set<string>(AUTHORED_KINDS);
    const surprising = [...await governedKinds()].filter((k) => !authored.has(k));
    expect(
      surprising,
      `the database requires an author for ${surprising.join(', ')}, which is not `
      + 'in AUTHORED_KINDS. Either add it there with a reason, or stop the '
      + 'constraint governing it.',
    ).toEqual([]);
  });

  it('AUTHORED_KINDS names only kinds that exist', async () => {
    // A stale entry here would make the assertions above pass by requiring the
    // database to govern a kind nothing can write.
    const declared = new Set<string>(OPERATION_KINDS);
    expect(AUTHORED_KINDS.filter((k) => !declared.has(k))).toEqual([]);
  });
});
