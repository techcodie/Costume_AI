/**
 * THE BIG-DATA SEED AND ITS SQL AGREE (scripts/qa/big-data.sql, tests/big-data-seed.ts). The seeder runs the file
 * and then calls the function it defines, reading the columns it returns; nothing else checks that the two still
 * name the same function and columns until the database is up. Also held here: the guards the file must keep — the
 * databases it may run on, and the tables it must never copy (a derived identity, the parse, accounts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { WITNESSES } from '../tests/big-data-witnesses';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(path.join(HERE, '..', '..', '..', 'scripts', 'qa', 'big-data.sql'), 'utf8');
const SEED = readFileSync(path.join(HERE, '..', 'tests', 'big-data-seed.ts'), 'utf8');
/** The SQL with its comments taken out, so a guard described in a comment cannot stand in for the guard itself. */
const CODE = SQL.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

describe('the big-data SQL and its seeder', () => {
  it('name the same function', () => {
    const defined = /CREATE OR REPLACE FUNCTION (pg_temp\.\w+)\(/.exec(CODE)?.[1];
    expect(defined).toBe('pg_temp.qa_big_data');
    expect(SEED).toContain(`from ${defined ?? '?'}(`);
  });

  it('read the columns the function returns', () => {
    const returned = /RETURNS TABLE \(([^)]*)\)/.exec(CODE)?.[1] ?? '';
    const names = [...returned.matchAll(/(\w+) (?:text|int)/g)].map((m) => m[1] ?? '');
    expect(names).toEqual(['t_name', 't_before', 't_added', 't_refused', 't_note']);
    for (const n of names) expect(SEED, n).toContain(`r.${n}`);
  });

  it('refuses every database but the e2e suite\'s and a QA copy', () => {
    // The whole guard, down to RAISE EXCEPTION: a condition that only raises a NOTICE would let the copy run anyway.
    expect(CODE).toMatch(/IF current_database\(\) <> 'costume_web_e2e' AND current_database\(\) NOT LIKE 'costume\\_qa%' THEN\s+RAISE EXCEPTION 'REFUSING/);
    expect(CODE).toMatch(/IF big_org IS NULL THEN\s+RAISE EXCEPTION 'REFUSING/);
    expect(CODE).toMatch(/IF NOT EXISTS \(SELECT 1 FROM public\.orgs o WHERE o\.id = big_org\) THEN\s+RAISE EXCEPTION 'REFUSING/);
    // And the guards come before anything is copied.
    expect(CODE.indexOf("RAISE EXCEPTION 'REFUSING: \"%\" is neither")).toBeGreaterThan(-1);
    expect(CODE.indexOf("RAISE EXCEPTION 'REFUSING: \"%\" is neither")).toBeLessThan(CODE.indexOf('FOR t IN'));
  });

  it('copies only the named organisation\'s rows', () => {
    expect(CODE).toContain('WHERE ctid = $1 AND org_id = $2');
    expect(CODE).toContain("format('SELECT ctid FROM public.%I WHERE org_id = $1', t.name) USING big_org");
  });

  it('never copies the parse\'s derived identity, the parse, or an account', () => {
    expect(CODE).toMatch(/c\.column_name IN \('fingerprint', 'is_current'\)\s+\) THEN\s+t_note := 'left alone/);
    for (const table of ['users', 'memberships', 'sessions', 'orgs', 'scripts', 'scenes', 'scene_analyses', 'operations']) {
      expect(CODE, table).toContain(`'${table}'`);
    }
  });

  it('never lets two rows share a stored file: an address is emptied in the copy, or the table is left alone', () => {
    const stored = new RegExp(/stored_key_re constant text := '([^']+)'/.exec(CODE)?.[1] ?? '^$');
    for (const col of ['storage_key', 'cover_storage_key', 'file_storage_key', 'front_image_key', 'image_key', 'tryon_photo_key', 'portrait_key']) {
      expect(stored.test(col), col).toBe(true);
    }
    // A reference to something that exists is copied unchanged, not emptied: it is not a file's address.
    for (const col of ['scene_key', 'change_key', 'costume_key', 'target_costume_key', 'term_key', 'order_key']) {
      expect(stored.test(col), col).toBe(false);
    }
    expect(CODE).toMatch(/ELSIF col\.name ~ stored_key_re THEN\s+sel := array_append\(sel, 'NULL'\)/);
    expect(CODE).toMatch(/c\.column_name ~ stored_key_re AND c\.is_nullable = 'NO'/);
  });

  it('copies a size label as it is, because a CHECK holds it to the row\'s own size list (20 December sweep)', () => {
    // The amplifier suffixes free text (`free_text`) unless the name also matches `not_text`. base_size_label matched
    // `label`, so every copy's base size stopped being one of its size_labels and
    // measurement_specifications_base_in_sizes refused all of them: the measurements witness page saw no big data.
    const pattern = (name: string): RegExp => {
      const m = new RegExp(`${name} constant text := '([^']+)'`).exec(CODE);
      if (m === null || m[1] === undefined) throw new Error(`no ${name} pattern in big-data.sql`);
      return new RegExp(m[1]);
    };
    const freeText = pattern('free_text');
    const notText = pattern('not_text');
    const suffixed = (col: string): boolean => freeText.test(col) && !notText.test(col);
    expect(suffixed('base_size_label')).toBe(false);
    expect(suffixed('size_label')).toBe(false);
    // Non-vacuity: ordinary labels and names are still suffixed, so the long-text ladder still reaches the pages.
    expect(suffixed('label')).toBe(true);
    expect(suffixed('name')).toBe(true);
    expect(suffixed('notes')).toBe(true);
  });

  it('copies the witness pages\' tables, whose key columns once made it leave them alone (19 December review)', () => {
    // From the schema: every _key column of each table a witness page lists, and whether it may be NULL.
    const schema = readFileSync(path.join(HERE, '..', '..', '..', 'packages', 'db', 'src', 'schema.ts'), 'utf8');
    // No blanket rule left: any column ending in _key used to leave the whole table alone.
    expect(CODE).not.toMatch(/column_name LIKE '%\\_key'/);
    expect(/stored_key_re constant text := '([^']+)'/.exec(CODE)?.[1], 'the stored-address rule').toBeDefined();
    expect(/order_key_re constant text := '([^']+)'/.exec(CODE)?.[1], 'the order-key rule').toBeDefined();
    const stored = new RegExp(/stored_key_re constant text := '([^']+)'/.exec(CODE)?.[1] ?? '^$');
    const ordered = new RegExp(/order_key_re constant text := '([^']+)'/.exec(CODE)?.[1] ?? '^$');
    const keyColumns = (table: string): { name: string; type: string; required: boolean }[] => {
      const start = schema.indexOf(`pgTable('${table}',`);
      expect(start, table).toBeGreaterThan(-1);
      const next = schema.indexOf('pgTable(', start + 1);
      const body = schema.slice(start, next === -1 ? undefined : next);
      // A column's definition, with any `.notNull()` it continues onto the next lines.
      return [...body.matchAll(/^\s+\w+: (\w+)\('(\w+_key|fingerprint|is_current)'([^\n]*(?:\n\s+\.[^\n]*)*)/gm)]
        .map((m) => ({ name: m[2] ?? '', type: m[1] ?? '', required: (m[3] ?? '').includes('.notNull()') }));
    };
    const blocked = (table: string): string[] => keyColumns(table)
      .filter((c) => c.name === 'fingerprint' || c.name === 'is_current' || (stored.test(c.name) && c.required)
        || (ordered.test(c.name) && !['integer', 'smallint', 'bigint', 'numeric'].includes(c.type)))
      .map((c) => c.name);
    // Non-vacuity: the rule does block what it must, or an empty list below would say nothing.
    expect(blocked('moodboard_images')).toContain('storage_key');
    expect(blocked('personal_board_images')).toContain('position_key');
    expect(blocked('scenes')).toContain('fingerprint');
    expect(WITNESSES.length).toBeGreaterThan(5);
    for (const { table } of WITNESSES) expect(blocked(table), table).toEqual([]);
    // Non-vacuity: three of them do carry _key columns, which is what used to leave them alone.
    expect(keyColumns('projects').map((c) => c.name)).toContain('cover_storage_key');
    expect(keyColumns('vendors').map((c) => c.name)).toContain('cover_storage_key');
    expect(keyColumns('measurement_specifications').map((c) => c.name)).toEqual(expect.arrayContaining(['front_image_key', 'scene_key']));
  });
});
