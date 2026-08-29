/**
 * THE DECLARATION AND THE DATABASE MUST AGREE, AND NOTHING WAS CHECKING.
 *
 * ── WHAT THIS FOUND ──
 *
 * `src/schema.ts` reads as the schema. It is what a person greps, what the
 * types come from, and what a reviewer checks a migration against. It had
 * drifted, silently, in three places at once:
 *
 *   - `rate_cards` still declared the GARMENT rate columns (`design_simple`,
 *     `fabric_per_garment`, …) that the budget restructure replaced with
 *     `costume_principal` / `costume_supporting` / `costume_incidental` /
 *     `principal_count`. An entire table, wrong.
 *   - `scene_analyses.scene_id` still declared `ON DELETE CASCADE`, which 0021
 *     removed because the cascade destroyed ~500 rows of paid model output.
 *   - `scene_analyses_key_shape` still declared the CHECK that REQUIRED a
 *     parsed key to be the row uuid — the precise defect 0022 removed.
 *
 * Two of those three are the fixes for bugs that had already cost something,
 * still described in the file as the bug.
 *
 * ── WHY NOTHING CAUGHT IT ──
 *
 * The obvious answer is `drizzle-kit generate`, and it does not work here: the
 * migrations are hand-written and drizzle's snapshot journal stopped at 0000,
 * so pointed at this schema it emits a full CREATE for every table rather than
 * a diff. It cannot report drift because it does not know what has been
 * applied.
 *
 * So the comparison is made against the DATABASE ITSELF, which is the only
 * artefact that is definitionally current. Migrations run in `global-setup`;
 * by the time this runs, `information_schema` IS the applied schema.
 *
 * ── WHAT IT DOES NOT CHECK ──
 *
 * Column NAMES and nullability, per table. Not types, not defaults, not
 * indexes, not RLS. Stated rather than implied: a guard that is read as
 * covering more than it does is how the last three got through. Constraints
 * have their own suite (`constraints.test.ts`) which proves each one rejects
 * something, and that is a stronger check than comparing DDL text.
 */
import { describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';

import { OWNER_URL } from './db-url.js';
import * as schema from '../src/schema.js';

interface Column { name: string; nullable: boolean }

/** Every `pgTable` the schema module exports, by its SQL name. */
function declaredTables(): Map<string, Column[]> {
  const out = new Map<string, Column[]>();
  for (const value of Object.values(schema)) {
    // A pgTable is an object; getTableConfig throws on anything else, which is
    // how non-table exports (enums, helpers, types) are filtered.
    if (typeof value !== 'object' || value === null) continue;
    let config;
    try {
      config = getTableConfig(value as PgTable);
    } catch {
      continue;
    }
    out.set(config.name, config.columns.map((c) => ({
      name: c.name,
      nullable: !c.notNull,
    })).sort((a, b) => a.name.localeCompare(b.name)));
  }
  return out;
}

async function actualTables(): Promise<Map<string, Column[]>> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ table_name: string; column_name: string; is_nullable: string }[]>`
      select c.table_name, c.column_name, c.is_nullable
      from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      order by c.table_name, c.column_name`;
    const out = new Map<string, Column[]>();
    for (const row of rows) {
      const list = out.get(row.table_name) ?? [];
      list.push({ name: row.column_name, nullable: row.is_nullable === 'YES' });
      out.set(row.table_name, list);
    }
    return out;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

describe('src/schema.ts describes the database that actually exists', () => {
  it('declares at least one table, so an empty comparison cannot pass', async () => {
    // The failure mode this exists for: if `declaredTables` silently returned
    // nothing, every assertion below would pass by vacuum and the guard would
    // report success while checking zero tables.
    const declared = declaredTables();
    expect(declared.size).toBeGreaterThan(5);
  });

  it('every declared table exists, with the columns it claims', async () => {
    const declared = declaredTables();
    const actual = await actualTables();

    const problems: string[] = [];
    for (const [table, columns] of declared) {
      const live = actual.get(table);
      if (live === undefined) {
        problems.push(`${table}: DECLARED BUT ABSENT from the database`);
        continue;
      }
      const liveNames = new Set(live.map((c) => c.name));
      const declaredNames = new Set(columns.map((c) => c.name));

      for (const c of columns) {
        if (!liveNames.has(c.name)) problems.push(`${table}.${c.name}: declared, not in the database`);
      }
      for (const c of live) {
        if (!declaredNames.has(c.name)) problems.push(`${table}.${c.name}: in the database, not declared`);
      }
      for (const c of columns) {
        const match = live.find((l) => l.name === c.name);
        if (match !== undefined && match.nullable !== c.nullable) {
          problems.push(
            `${table}.${c.name}: declared ${c.nullable ? 'nullable' : 'NOT NULL'}, `
            + `database says ${match.nullable ? 'nullable' : 'NOT NULL'}`,
          );
        }
      }
    }

    expect(problems).toEqual([]);
  });

  /**
   * A table in the database that nothing declares is not automatically wrong —
   * migrations may legitimately create something Drizzle never models — but it
   * is worth seeing rather than discovering later. Reported, not failed.
   */
  it('reports database tables the schema does not model', async () => {
    const declared = declaredTables();
    const actual = await actualTables();
    const undeclared = [...actual.keys()]
      .filter((t) => !declared.has(t) && !t.startsWith('drizzle'))
      .sort();
    if (undeclared.length > 0) {
      process.stdout.write(`\n  not modelled in schema.ts: ${undeclared.join(', ')}\n`);
    }
    expect(Array.isArray(undeclared)).toBe(true);
  });
});
