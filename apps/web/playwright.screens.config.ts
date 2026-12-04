/**
 * SCREENSHOTS OF EVERY PAGE (docs/screens/), NOT A TEST.
 *
 * The suite's own servers, database and set-up (playwright.config.ts), with one
 * file of its own (screens/every-page.screens.ts) that is never part of
 * `playwright test`: its name is not a test file's (scripts/no-skips.mts reads
 * `.spec`/`.test`), and its folder is not the suite's. Run it with
 *
 *   pnpm --filter @costume/web exec playwright test -c playwright.screens.config.ts
 *
 * The pictures are written to SCREENS_DIR (default docs/screens/, which git ignores).
 */
import { defineConfig } from '@playwright/test';

import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './screens',
  testMatch: '**/*.screens.ts',
  timeout: 3_600_000,
  reporter: [['list']],
});
