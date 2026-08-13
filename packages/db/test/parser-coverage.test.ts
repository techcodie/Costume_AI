/**
 * PARSER-TO-SCHEMA COVERAGE.
 *
 * The parser's `Scene` type is the source of truth for what a scene is. This
 * test walks that type and asserts every field either maps to a column or sits
 * in the EXCLUDED list below with a written reason.
 *
 * The failure it prevents is specific and quiet: someone adds a field to the
 * parser — a new geometry signal, a new provenance flag — and it is simply
 * never persisted. Nothing breaks. The parser reports it, the CLI prints it,
 * the database silently does not have it, and the omission surfaces months
 * later as "why does the UI not show that". A field added to `Scene` now fails
 * this test on the commit that adds it.
 *
 * WHY IT READS THE TYPE FROM SOURCE. TypeScript types do not exist at runtime,
 * so there is nothing to reflect over. The alternative — a hand-maintained list
 * of field names in this file — is a second copy of the type that drifts from
 * the first, which is the exact failure being tested for. Reading types.ts and
 * extracting the interface's keys keeps one source of truth.
 */
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { getTableColumns } from 'drizzle-orm';

import { scenes, sceneCharacters } from '../src/schema.js';

const TYPES_SRC = new URL(
  '../../screenplay-parser/src/types.ts',
  import.meta.url,
);

/**
 * Fields deliberately NOT stored, each with the reason it is not.
 *
 * An exclusion is a decision, not an oversight, and the difference is whether
 * somebody wrote down why. Adding a name here is how you record "we thought
 * about this one"; the test does not care which list a field is in, only that
 * it is in one of them.
 */
const EXCLUDED_SCENE_FIELDS: Record<string, string> = {
  subLocation:
    'Pure display projection of locationParts — parts.slice(1).join(" - "). It cannot be a ' +
    'GENERATED column because array_to_string is STABLE rather than IMMUTABLE and Postgres ' +
    'refuses it, and an application-written copy of a derived value is exactly the drift ' +
    'the generated `location` column exists to prevent. Recomputed at read time from ' +
    'location_parts, which IS stored.',
  lineStart:
    'Index into ParseResult.lines, an array this schema does not persist (it is large, and ' +
    'regenerable from normalized_text at a pinned parser_version). A stored index into an ' +
    'array nobody has is a number that cannot be checked or used. char_start/char_end are ' +
    'the durable equivalent and they ARE stored.',
  lineEnd: 'See lineStart — the same array, the same reason.',
  characters:
    'Not a scalar. Normalised into the scene_characters table, which is covered by its own ' +
    'assertion below.',
};

/**
 * Fields stored under a DIFFERENT name, and why the name changed.
 *
 * Separate from the exclusion list on purpose: "stored elsewhere" and "not
 * stored" are different facts, and collapsing them would let a genuinely
 * dropped field hide behind a rename.
 */
const RENAMED_SCENE_FIELDS: Record<string, { column: string; reason: string }> = {
  index: {
    column: 'scene_index',
    reason:
      '`index` is a reserved word in enough SQL contexts to need quoting at every use site, ' +
      'and unqualified it reads as a row index rather than what it is — the position the ' +
      'PARSER found the scene at, which order_key then diverges from as the user edits.',
  },
};

const EXCLUDED_SCENE_CHARACTER_FIELDS: Record<string, string> = {
  normalized:
    'Belongs to the CHARACTER, not to one appearance of it — it is the mechanical join key ' +
    '(uppercased, punctuation stripped) and lives on characters.normalized, unique per ' +
    'project. Duplicating it per scene would let two rows disagree about who a cue is.',
};

/**
 * Extract the top-level field names of one interface from TypeScript source.
 *
 * A brace-depth scanner rather than a regex over the whole body: `Scene` has
 * long doc comments containing braces and colons, and nested object types would
 * otherwise contribute phantom fields.
 */
export function interfaceFields(source: string, name: string): string[] {
  const header = new RegExp(`export interface ${name}\\s*\\{`).exec(source);
  if (header === null) throw new Error(`interface ${name} not found`);

  let i = header.index + header[0].length;
  let depth = 1;
  const fields: string[] = [];
  let line = '';

  const flush = (): void => {
    const text = line.trim();
    line = '';
    if (depth !== 1 || text === '') return;
    // `name:` or `name?:` at the start of a line, at brace depth 1.
    const match = /^([A-Za-z_$][\w$]*)\??\s*:/.exec(text);
    if (match?.[1] !== undefined) fields.push(match[1]);
  };

  while (i < source.length && depth > 0) {
    const ch = source[i] as string;
    // Skip comments wholesale — they contain braces, colons and identifiers.
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      i = end === -1 ? source.length : end;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) i += source[i] === '\\' ? 2 : 1;
      i += 1;
      line += ' ';
      continue;
    }
    if (ch === '{') { depth += 1; i += 1; continue; }
    if (ch === '}') { depth -= 1; if (depth === 0) break; i += 1; continue; }
    if (ch === '\n' || (ch === ';' && depth === 1)) { flush(); i += 1; continue; }
    line += ch;
    i += 1;
  }
  flush();
  return fields;
}

/** camelCase -> snake_case, the mapping used throughout schema.ts. */
function toSnake(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

describe('every Scene field is stored or explicitly excluded', () => {
  it('finds the parser type at all', async () => {
    // A silently-empty field list would make every assertion below vacuous —
    // the test would pass hardest at the moment it stopped testing anything.
    const source = await readFile(TYPES_SRC, 'utf8');
    const fields = interfaceFields(source, 'Scene');
    expect(fields.length).toBeGreaterThan(30);
    expect(fields).toContain('fingerprint');
    expect(fields).toContain('boundaryRuleId');
    expect(fields).toContain('printedPageStart');
  });

  it('maps or excludes every field of Scene', async () => {
    const source = await readFile(TYPES_SRC, 'utf8');
    const fields = interfaceFields(source, 'Scene');

    // Drizzle keys are the TS property names; column names are the SQL ones.
    // Both are accepted so a deliberate rename does not read as a gap.
    const columns = getTableColumns(scenes);
    const known = new Set<string>();
    for (const [key, column] of Object.entries(columns)) {
      known.add(key);
      known.add(column.name);
    }

    const missing = fields.filter(
      (f) =>
        !known.has(f) &&
        !known.has(toSnake(f)) &&
        !known.has(RENAMED_SCENE_FIELDS[f]?.column ?? '\u0000') &&
        EXCLUDED_SCENE_FIELDS[f] === undefined,
    );
    expect(
      missing,
      `Scene fields with neither a column nor a written exclusion: ${missing.join(', ')}.\n` +
        'Add a column in src/schema.ts, or add the field to EXCLUDED_SCENE_FIELDS with the ' +
        'reason it is not stored.',
    ).toEqual([]);
  });

  it('maps or excludes every field of SceneCharacter', async () => {
    const source = await readFile(TYPES_SRC, 'utf8');
    const fields = interfaceFields(source, 'SceneCharacter');
    expect(fields).toContain('physicallyPresent');

    const columns = getTableColumns(sceneCharacters);
    const known = new Set<string>();
    for (const [key, column] of Object.entries(columns)) {
      known.add(key);
      known.add(column.name);
    }

    const missing = fields.filter(
      (f) =>
        !known.has(f) && !known.has(toSnake(f)) &&
        EXCLUDED_SCENE_CHARACTER_FIELDS[f] === undefined,
    );
    expect(missing, `SceneCharacter fields unaccounted for: ${missing.join(', ')}`).toEqual([]);
  });

  it('has no stale exclusions', async () => {
    // An exclusion for a field the parser no longer has is a note about a
    // decision nobody can act on, and it makes the list look considered when
    // part of it is archaeology.
    const source = await readFile(TYPES_SRC, 'utf8');
    const sceneFields = new Set(interfaceFields(source, 'Scene'));
    const charFields = new Set(interfaceFields(source, 'SceneCharacter'));
    for (const name of Object.keys(EXCLUDED_SCENE_FIELDS)) {
      expect(sceneFields.has(name), `EXCLUDED_SCENE_FIELDS names "${name}", not on Scene`).toBe(true);
    }
    const columnNames = new Set(Object.values(getTableColumns(scenes)).map((c) => c.name));
    for (const [name, target] of Object.entries(RENAMED_SCENE_FIELDS)) {
      expect(sceneFields.has(name), `stale rename "${name}", not on Scene`).toBe(true);
      // The target must actually exist, or a rename silently becomes a drop.
      expect(
        columnNames.has(target.column),
        `rename target ${target.column} does not exist`,
      ).toBe(true);
    }
    for (const name of Object.keys(EXCLUDED_SCENE_CHARACTER_FIELDS)) {
      expect(charFields.has(name), `stale SceneCharacter exclusion "${name}"`).toBe(true);
    }
  });

  it('every exclusion carries a reason, not a placeholder', () => {
    for (const [name, reason] of Object.entries({
      ...EXCLUDED_SCENE_FIELDS,
      ...EXCLUDED_SCENE_CHARACTER_FIELDS,
    })) {
      expect(reason.length, `${name} has a token reason`).toBeGreaterThan(40);
    }
    for (const [name, target] of Object.entries(RENAMED_SCENE_FIELDS)) {
      expect(target.reason.length, `rename ${name} has a token reason`).toBeGreaterThan(40);
    }
  });

  it('detects a field added to the parser — the scenario this exists for', async () => {
    // Proves the test can FAIL. A coverage check that has never been seen to go
    // red is a coverage check nobody knows the shape of.
    const source = await readFile(TYPES_SRC, 'utf8');
    const injected = source.replace(
      'export interface Scene {',
      'export interface Scene {\n  brandNewSignal: string;\n',
    );
    const fields = interfaceFields(injected, 'Scene');
    expect(fields).toContain('brandNewSignal');

    const columns = getTableColumns(scenes);
    const known = new Set(Object.keys(columns));
    expect(known.has('brandNewSignal')).toBe(false);
    expect(EXCLUDED_SCENE_FIELDS['brandNewSignal']).toBeUndefined();
  });
});
