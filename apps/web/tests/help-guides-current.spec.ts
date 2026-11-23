/**
 * THE HELPER ANSWERS FROM THE GUIDES THE PAGES SHOW (Update 5, Prompt 10b).
 *
 * The API holds a generated copy of the page help, the page list and
 * docs/whats-new.md (apps/api/src/help/guides.generated.ts), because it cannot
 * import the web app. This renders the copy again from the live sources and
 * fails when the committed one differs — the helper must never answer from a
 * guide a page no longer shows, or miss a line just added to what is new.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { GUIDES_MODULE_PATH, helperPages, renderGuidesModule } from '../lib/guides-export';
import { HELP } from '../lib/help';
import { NAV_ITEMS } from '../lib/nav';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('the generated guides are current: run `pnpm guides:export` when this fails', async () => {
  const whatsNew = await readFile(path.join(ROOT, 'docs/whats-new.md'), 'utf8');
  const committed = await readFile(path.join(ROOT, GUIDES_MODULE_PATH), 'utf8');
  const pages = helperPages(NAV_ITEMS);
  // Non-vacuous: there are guides and pages to compare.
  expect(Object.keys(HELP).length).toBeGreaterThan(10);
  expect(pages.length).toBeGreaterThan(10);
  expect(pages.some((p) => p.href.startsWith('/admin/'))).toBe(false);
  expect(committed, `${GUIDES_MODULE_PATH} is stale: run \`pnpm guides:export\``).toBe(renderGuidesModule(HELP, pages, whatsNew));
});
