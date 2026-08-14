import { defineConfig } from '@playwright/test';

import { API_PORT, DIST_DIR, WEB_ORIGIN, WEB_PORT } from './tests/ports';

/**
 * Playwright against the REAL stack: a real Postgres, a real MinIO, the real
 * Fastify API and a real Next build. No mocks and no route interception.
 *
 * Intercepting the API here would test the components against a fixture, which
 * is precisely the thing that let the prototype look finished while backing
 * nothing. The whole value of these tests is that they fail when the parser,
 * the API or the schema changes shape.
 *
 * ── IT RUNS WHILE `pnpm dev` IS RUNNING ──
 *
 * Own ports, own build directory, own database, own bucket. See tests/ports.ts
 * for why: sharing 3000/3001 and `.next` with the dev stack made this suite
 * unrunnable without stopping the app, and a suite you must stop working to run
 * is one that quietly stops being run.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['WEB_BASE_URL'] ?? WEB_ORIGIN,
    trace: 'retain-on-failure',
  },
  /**
   * Both servers are started here, so a bare `pnpm test` works.
   *
   * `reuseExistingServer` is UNCONDITIONALLY false, in CI and locally alike.
   * When it was `!CI` this suite would attach to whatever happened to be
   * listening — the dev API, pointed at the `costume` database rather than
   * this suite's, so every seeded fixture was invisible and the failures had
   * nothing to do with the code under test. A stale process serving an old
   * build is the same trap in slower motion. If these ports are occupied we
   * want the bind error, not a silent adoption.
   */
  webServer: [
    {
      command: 'pnpm --filter @costume/api exec tsx src/server.ts',
      port: API_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
      cwd: '../..',
      env: {
        // Points at THIS SUITE'S database, not the shared one. See
        // tests/fixtures.ts — three packages reset schemas concurrently.
        DATABASE_URL_APP: (() => {
          const base = process.env['DATABASE_URL_APP']
            ?? `postgres://costume_app:costume_app@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`;
          const url = new URL(base);
          url.pathname = '/costume_web_e2e';
          return url.toString();
        })(),
        JWT_SECRET: process.env['JWT_SECRET'] ?? 'web-e2e-secret-at-least-32-characters!!',
        S3_ENDPOINT: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
        S3_BUCKET: 'costume-web-e2e',
        S3_ACCESS_KEY_ID: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
        S3_SECRET_ACCESS_KEY: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
        PORT: String(API_PORT),
      },
    },
    {
      /**
       * BUILD THEN START, every run, into this suite's OWN directory.
       *
       * `rm -rf <dist>/types` first. Next generates a typed-route file per
       * route handler and does NOT remove them when a route is deleted, so
       * renaming app/api/scenes to app/api/drafts left a types file pointing at
       * a module that no longer existed. The build succeeded and every page
       * 500'd with "Internal Server Error" — a stale build directory producing
       * a failure that looks like broken code and is not.
       *
       * Next's incremental cache keeps the rebuild cheap, and building
       * guarantees the suite tests current code rather than whatever was last
       * written.
       */
      command:
        `rm -rf ${DIST_DIR}/types && pnpm exec next build && pnpm exec next start -p ${WEB_PORT}`,
      port: WEB_PORT,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NEXT_DIST_DIR: DIST_DIR,
        API_BASE_URL: `http://localhost:${API_PORT}`,
      },
    },
  ],
  globalSetup: './tests/global-setup.ts',
});
