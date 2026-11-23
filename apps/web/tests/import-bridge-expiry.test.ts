/**
 * THE IMPORT BRIDGE AND THE BROWSER STORE HAVE A DATE TO GO — Update 5,
 * Prompt 19.1 (D37).
 *
 * Every screen reads the server now. What is left of Update 4's browser store
 * (`lib/preview-store.ts`) is the bridge that moves a browser's old records to
 * the team (`lib/import-bridge.ts`, Prompt 2d) and the screens' offers to use
 * it. They stay for 90 days, so a studio that kept things in one browser has
 * time to move them. Then both go.
 *
 * This test is the reminder, as `@costume/llm`'s price guard is for prices: it
 * FAILS from REMOVE_BY on. When it does, delete the bridge, the store, the
 * import banners that use them, `tests/preview-helpers.ts`, the specs that
 * seed a browser to test a move, and this file, in one change. Moving the date
 * instead keeps code nobody needs; ask before doing that.
 *
 * Until then it also holds a line: nothing outside the bridge imports the
 * store, so deleting the two together leaves nothing pointing at either.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

/**
 * 90 days from the day this prompt was built, 23 November 2026. The merge date
 * was not known when it was written; whoever merges may set it to 90 days
 * after the merge, once, in the merge itself.
 */
const REMOVE_BY = '2027-02-21';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = /\.(?:ts|tsx|mts)$/;
/** An import of the store from anywhere: a static `from '…preview-store'` or a dynamic `import('…preview-store')`. */
const IMPORTS_STORE = /(?:from\s+|import\s*\(\s*)['"][^'"]*\/preview-store(?:\.ts)?['"]/;

function sourcesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourcesUnder(at));
    else if (SOURCE.test(entry.name)) found.push(at);
  }
  return found;
}

test('the import bridge and the browser store are still inside their 90 days', () => {
  const removeBy = Date.parse(`${REMOVE_BY}T00:00:00Z`);
  expect(Number.isNaN(removeBy), `REMOVE_BY is not a date: "${REMOVE_BY}"`).toBe(false);
  const daysLeft = Math.ceil((removeBy - Date.now()) / 86_400_000);
  expect(
    Date.now() < removeBy,
    `The import bridge's 90 days ended on ${REMOVE_BY} (${-daysLeft} days ago). Delete lib/import-bridge.ts, `
    + 'lib/preview-store.ts, the import banners that use them, tests/preview-helpers.ts, the specs that seed a '
    + 'browser to test a move, and this file, in one change (D37).',
  ).toBe(true);
});

test('nothing outside the import bridge imports the browser store', () => {
  const files = ['app', 'components', 'lib', 'tests'].flatMap((d) => sourcesUnder(path.join(WEB, d)));
  // Not vacuous: the walk read the app, and the pattern finds the one import that must exist.
  expect(files.length, 'the walk found almost no source files; the paths above are wrong').toBeGreaterThan(300);
  const importers = files
    .filter((f) => IMPORTS_STORE.test(readFileSync(f, 'utf8')))
    .map((f) => path.relative(WEB, f).split(path.sep).join('/'))
    .sort();
  expect(importers, 'only lib/import-bridge.ts may import lib/preview-store.ts; go through the bridge').toEqual(['lib/import-bridge.ts']);
});
