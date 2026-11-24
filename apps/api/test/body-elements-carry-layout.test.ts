/**
 * PERSIST CARRIES THE PARSER'S SPACING AND DUAL COLUMNS ONTO EVERY STORED LINE
 * (23 November 2026) — and carries no spacing for a format that measures none.
 *
 * A screen that sets the script as screenplay pages needs two facts the parser
 * already knows and persist used to drop: how many blank lines the page printed
 * above each line (`blankBefore`), and which column of a dual-dialogue block a
 * line sits in (`column`, `dual`). Without the first, two action paragraphs read
 * as one; without the second, a PDF's two simultaneous speeches are stored in
 * reading order and print woven into each other.
 *
 * ── THE GROUND TRUTH IS THE PARSE, NOT A REMEMBERED VALUE ──
 *
 * Every assertion compares what was STORED against what `parseScreenplay`
 * returns for the same bytes, line for line, by position within the scene's
 * own lines — never against a number typed into this file and never by
 * matching script text, which repeats by design.
 *
 * ── AND A CONSTANT IS NOT A MEASUREMENT ──
 *
 * A Final Draft file's lines all carry `blankBefore: 0`: its paragraphs have no
 * blank lines between them. Storing that would tell a reader the script prints
 * with no spacing at all, so persist stores none, and this asserts the absence.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { parseScreenplay } from '@costume/screenplay-parser';

import { withOrgContext } from '../src/org-context.js';
import { parseAndPersist } from '../src/persist.js';
import { OWNER_URL } from './db-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');
const ORG = 'b1a2b1a2-b1a2-4b1a-8b1a-b1a2b1a2b1a2';

let owner: postgres.Sql;
let userId = '';
let projectId = '';

interface Stored { type: string; text: string; page?: number; blankBefore?: number; column?: string; dual?: string }

/** Parse a fixture through persist, then return what was stored and what the parser said. */
async function persistAndRead(fixture: string): Promise<{ stored: Stored[][]; parsed: { blankBefore: number; column: string | null; dualGroupId: string | null }[][] }> {
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, fixture)));
  const sha256 = createHash('sha256').update(bytes).update(fixture).digest('hex');
  const { persisted } = await withOrgContext(owner, userId, ORG, async (tx) => parseAndPersist(tx, {
    orgId: ORG, projectId, storageKey: `test/${sha256}`, filename: fixture, mime: null, bytes, sha256,
  }));
  const rows = await owner<{ body_elements: Stored[] }[]>`
    select body_elements from scenes where script_id = ${persisted.scriptId}::uuid order by scene_index`;

  // The parser's own lines for each scene, filtered exactly as persist filters them.
  const result = await parseScreenplay(bytes, { diagnostics: false });
  const parsed = result.scenes.map((scene) => result.lines
    .slice(scene.lineStart, scene.lineEnd + 1)
    .filter((l) => l.type !== 'slugline' && l.type !== 'page_furniture' && l.text.trim() !== '')
    .map((l) => ({ blankBefore: l.blankBefore, column: l.column, dualGroupId: l.dualGroupId })));
  return { stored: rows.map((r) => r.body_elements), parsed };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Layout Co')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('layout@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Layout') returning id`;
  projectId = project?.id ?? '';
}, 120_000);

afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

describe('persist carries the parser\'s layout facts onto every stored line', () => {
  it('a PDF: every line carries the blank lines the parser measured above it, line for line', async () => {
    const { stored, parsed } = await persistAndRead('pdf-standard.pdf');
    // Non-vacuity before the comparison: scenes, and lines in them.
    expect(stored.length, 'no scenes stored').toBeGreaterThan(0);
    expect(stored.length).toBe(parsed.length);
    const lines = stored.flat();
    expect(lines.length, 'no lines stored').toBeGreaterThan(0);
    for (const [i, scene] of stored.entries()) {
      expect(scene.map((e) => e.blankBefore), `scene ${i}: stored spacing differs from the parser's`)
        .toEqual(parsed[i]?.map((l) => l.blankBefore));
    }
    // A measurement, not a constant: the page has lines with and without space above them.
    expect(new Set(lines.map((e) => e.blankBefore)).size, 'blankBefore is constant — it carries nothing').toBeGreaterThan(1);
    // No dual block in this script, so no line claims a column.
    expect(lines.filter((e) => 'column' in e || 'dual' in e)).toEqual([]);
  });

  it('a text file: the same, from its blank runs', async () => {
    const { stored, parsed } = await persistAndRead('text-standard.txt');
    expect(stored.flat().length).toBeGreaterThan(0);
    for (const [i, scene] of stored.entries()) {
      expect(scene.map((e) => e.blankBefore)).toEqual(parsed[i]?.map((l) => l.blankBefore));
    }
  });

  it('a Final Draft file: no spacing stored, because the format measures none', async () => {
    const { stored, parsed } = await persistAndRead('fdx-standard.fdx');
    const lines = stored.flat();
    expect(lines.length, 'no lines stored').toBeGreaterThan(0);
    // The parser's own value is a constant for this format — the reason it is not stored.
    expect(new Set(parsed.flat().map((l) => l.blankBefore))).toEqual(new Set([0]));
    expect(lines.filter((e) => 'blankBefore' in e), 'a constant was stored as a measurement').toEqual([]);
  });

  for (const fixture of ['pdf-dual-dialogue.pdf', 'fdx-dual-dialogue.fdx']) {
    it(`${fixture}: every dual line carries its column and block, and no other line does`, async () => {
      const { stored, parsed } = await persistAndRead(fixture);
      const expectedDual = parsed.flat().filter((l) => l.dualGroupId !== null).length;
      expect(expectedDual, 'the parser found no dual dialogue — nothing below is a test').toBeGreaterThan(0);
      for (const [i, scene] of stored.entries()) {
        expect(scene.map((e) => [e.column ?? null, e.dual ?? null]), `scene ${i}`)
          .toEqual(parsed[i]?.map((l) => (l.dualGroupId === null ? [null, null] : [l.column, l.dualGroupId])));
      }
      // Every block has both of its columns.
      const blocks = new Map<string, Set<string>>();
      for (const e of stored.flat()) {
        if (e.dual === undefined) continue;
        blocks.set(e.dual, (blocks.get(e.dual) ?? new Set()).add(e.column ?? ''));
      }
      expect(blocks.size).toBeGreaterThan(0);
      for (const [id, columns] of blocks) expect([...columns].sort(), `block ${id}`).toEqual(['left', 'right']);
    });
  }
});
