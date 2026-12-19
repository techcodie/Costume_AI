/**
 * ══ EVERY LINK TO A RECORD IS BUILT BY THE REGISTRY (Update 5, Prompt 15a; D53) ══
 *
 * `lib/entities.ts` is the one place a record's route is spelled. A
 * template-literal href to one of those routes anywhere else — `/characters/${id}`
 * typed into a page — is a second spelling: it drifts when the route moves, it
 * can carry a position or a label instead of an identity, and nothing knows it
 * links to a CHARACTER, so nothing can show that character as removed.
 *
 * ── THE SCAN IS TESTED TOO ──
 *
 * A scan that matched text would fire on this comment, and on every careful
 * sentence that says what not to write (CLAUDE.md: a scan for a forbidden
 * pattern must not match its negation). `tests/link-scan.ts` reads the code
 * with the TypeScript parser, where a comment is not a node; the cases below
 * prove it stays quiet for the mentions and fires for the real thing.
 *
 * No browser: this reads source files. It still runs under Playwright, beside
 * the other source guards (`no-hardcoded-colour`, `class-prefixes-are-registered`).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { ENTITY_KEYS } from '../../api/src/entities';
import { ENTITY_KINDS, EntityIdentityError, hrefFor, sceneLabel } from '../lib/entities';
import { scanSource } from './link-scan';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY = 'lib/entities.ts';

/**
 * Files whose links are left as written, one reason each.
 *
 * `components/body/` is the Body view of Prompt 14, techcodie's surface: the
 * pack (A.3) and CLAUDE.md reserve the body files to him, so their three links
 * (the fit card, and the fitting workspace twice) are his to move onto the
 * registry. Listed in Prompt 15's build log under "Found, not fixed".
 */
const LEFT_AS_WRITTEN: readonly { prefix: string; why: string }[] = [
  { prefix: 'components/body/', why: "techcodie's body surface (pack A.3, CLAUDE.md)" },
  {
    prefix: 'components/va/VaCurate.tsx',
    why: "Video analysis's own scenes: its `/scenes/${id}` are paths on the curation API "
      + '(/v1/video-analysis/:id/scenes/:sceneId, through api.curate), not page links. The file links to no page.',
  },
  {
    prefix: 'components/cms/assistant/SettingsTab.tsx',
    why: "The assistant's settings: its `/projects/${id}` and `/lanes/${id}` are paths on the assistant's admin API "
      + "(Assistant.tsx write(), which prefixes the API's own base), the library's projects and not a production. The file links to no page.",
  },
];

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name)) out.push(full);
    }
  };
  for (const dir of ['app', 'components', 'lib']) walk(path.join(WEB_DIR, dir));
  return out;
}

test.describe('the scan itself', () => {
  const ID = 'a11ce000-0000-4000-8000-000000000003';

  test('stays quiet for a comment, a doc comment and a sentence that only mention a record route', () => {
    const mentions = [
      'const a = 1; // the old code wrote `/characters/${id}` here',
      '/* never write `/characters/${id}` by hand — use hrefFor */ const b = 2;',
      '/**\n * A link like `/vendors/${vendor.id}/patterns` is built by the registry.\n */\nexport const c = 3;',
      "const page = <p>A character lives at /characters/[id], never at /characters/${'{'}id{'}'}.</p>;",
      "const route = '/characters/[id]';",
    ];
    for (const text of mentions) {
      expect(scanSource('mention.tsx', text), `matched a mere mention:\n${text}`).toEqual([]);
    }
  });

  test('stays quiet for static paths and API paths', () => {
    const quiet = [
      'const a = `/projects/new?from=${source}`;',
      'const b = `/api/characters/${id}`;',
      'const c = `/v1/projects/${id}/moodboards`;',
      "const d = '/projects';",
    ];
    for (const text of quiet) expect(scanSource('quiet.ts', text), text).toEqual([]);
  });

  test('fires on a hand-built record link, by kind and line', () => {
    const found = scanSource('real.tsx', [
      "import Link from 'next/link';",
      'export const A = ({ id }: { id: string }) => <Link href={`/characters/${id}`}>x</Link>;',
      "export const b = (id: string) => '/vendors/' + id;",
      'export const c = (id: string, s: string) => `/scene?script=${s}&scene=${id}`;',
      'export const d = (id: string) => `/moodboards?board=${id}`;',
    ].join('\n'));
    expect(found.map((f) => [f.line, f.kind])).toEqual([[2, 'character'], [3, '/vendors/'], [4, 'scene'], [5, 'moodboard']]);
  });

  test('the registry refuses anything that is not an identity', () => {
    expect(hrefFor('character', ID)).toBe(`/characters/${ID}`);
    expect(hrefFor('production', ID, { view: 'edit', query: { tab: 'team' } })).toBe(`/projects/${ID}/edit?tab=team`);
    expect(hrefFor('costume', ID, { parent: ID })).toBe(`/characters/${ID}/costumes/${ID}/sheet`);
    expect(hrefFor('scene', 'p:abc123')).toBe('/scenes/p%3Aabc123');
    expect(hrefFor('moodboard', ID)).toBe(`/moodboards?board=${ID}`);
    const refused: [string, () => string][] = [
      ['a label', () => hrefFor('character', 'VESNA')],
      ['a position', () => hrefFor('character', '3')],
      ['an empty string', () => hrefFor('vendor', '')],
      ['a scene row id where a key belongs', () => hrefFor('scene', ID)],
      ['a costume with no character', () => hrefFor('costume', ID)],
      ['a view the kind does not have', () => hrefFor('production', ID, { view: 'nowhere' })],
      ['a parent on a kind that takes none', () => hrefFor('vendor', ID, { parent: ID })],
    ];
    for (const [what, build] of refused) {
      expect(build, `accepted ${what}`).toThrow(EntityIdentityError);
    }
  });

  test('the API names exactly the registry’s kinds (its twin cannot import this file)', () => {
    expect([...ENTITY_KEYS].sort()).toEqual(Object.keys(ENTITY_KINDS).sort());
  });

  test('one scene label: the printed number, or #N marked as our count', () => {
    // The second argument is the WHOLE script's "prints any scene number" (CLAUDE.md, the fifth shape).
    expect(sceneLabel({ displayNumber: '47A', index: 50 }, true)).toBe('47A');
    expect(sceneLabel({ displayNumber: null, index: 3 }, false)).toBe('#4');
    expect(sceneLabel({ displayNumber: null, index: 3 }, true)).toBe('no number');
    expect(sceneLabel({ identifier: '12', identifierFrom: 'printed' }, true)).toBe('12');
    expect(sceneLabel({ identifier: '12', identifierFrom: 'position' }, false)).toBe('#12');
    expect(sceneLabel({ identifier: '12', identifierFrom: 'position' }, true)).toBe('no number');
  });
});

test('no template-literal href to a record route outside lib/entities.ts', () => {
  const files = sourceFiles();
  const findings: string[] = [];
  let built = 0;
  for (const file of files) {
    const rel = path.relative(WEB_DIR, file).split(path.sep).join('/');
    if (rel === REGISTRY || LEFT_AS_WRITTEN.some((x) => rel.startsWith(x.prefix))) continue;
    const text = readFileSync(file, 'utf8');
    built += (text.match(/\bhrefFor\(/g) ?? []).length;
    for (const f of scanSource(rel, text)) findings.push(`${f.file}:${f.line}  ${f.kind}  ${f.text}`);
  }
  // Not vacuous: the scan read the app, and the app does link to records.
  expect(files.length, 'the scan found almost no source files').toBeGreaterThan(500);
  expect(built, 'almost no hrefFor calls — the scan is passing because nothing links').toBeGreaterThan(100);
  expect(
    findings,
    'A record link was written by hand. Build it with hrefFor(kind, identity) from lib/entities.ts.',
  ).toEqual([]);
});
