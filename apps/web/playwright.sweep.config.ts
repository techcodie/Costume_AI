/**
 * THE NO-BREAK SWEEP, RUN ON ITS OWN (docs/qa-no-break-sweep.md), NOT IN `playwright test`.
 *
 * The suite's own servers, database and set-up (playwright.config.ts), with one folder of its own (sweep/) that the
 * suite never reads: its testDir is ./tests. The sweep is kept out of the full run on purpose. It adds well over an
 * hour and a seed per role, and it stays red until its findings are worked through, so inside `pnpm test` every
 * contributor's run would go red for a reason that is not theirs, and a real regression could be read as "the known
 * sweep red". scripts/no-skips.mts lists this config as well as the suite's, so a sweep file that throws at import,
 * or that sits outside both, still fails that check.
 *
 *   pnpm --filter @costume/web run test:sweep                                          every role
 *   pnpm --filter @costume/web exec playwright test -c playwright.sweep.config.ts -g designer   one role
 */
import { defineConfig } from '@playwright/test';

import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './sweep',
});
