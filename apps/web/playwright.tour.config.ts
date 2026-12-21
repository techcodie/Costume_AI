/**
 * THE PICTURE TOUR, RUN ON ITS OWN (tour/visual-tour.spec.ts), NOT IN `playwright test` AND NOT IN THE SWEEP.
 *
 * The suite's own servers, database and set-up (playwright.config.ts), with a folder of its own (tour/). It takes a
 * picture of every page each role reaches, on big data, for a person to look at, and keeps axe's serious and critical
 * findings beside them. It asserts only that every planned picture was taken: judging them is a person's job, so it
 * sits outside both the suite and the no-break sweep (which measures, and fails on what it measures).
 *
 *   TOUR_OUT=<new folder> pnpm --filter @costume/web exec playwright test -c playwright.tour.config.ts [-g designer]
 */
import { defineConfig } from '@playwright/test';

import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './tour',
});
