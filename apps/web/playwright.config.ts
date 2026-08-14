import { defineConfig } from '@playwright/test';

/**
 * Playwright against the REAL stack: a real Postgres, a real MinIO, the real
 * Fastify API and a real Next build. No mocks and no route interception.
 *
 * Intercepting the API here would test the components against a fixture, which
 * is precisely the thing that let the prototype look finished while backing
 * nothing. The whole value of these tests is that they fail when the parser,
 * the API or the schema changes shape.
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
    baseURL: process.env['WEB_BASE_URL'] ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  // Both servers are started here so a bare `pnpm test` works. reuseExistingServer
  // is off in CI: a stale process from an earlier step would silently serve an
  // old build, and the suite would pass against code that is not being tested.
  webServer: [
    {
      command: 'pnpm --filter @costume/api exec tsx src/server.ts',
      port: 3001,
      reuseExistingServer: !process.env['CI'],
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
        PORT: '3001',
      },
    },
    {
      /**
       * BUILD THEN START, every run.
       *
       * `next dev` and `next start` share the `.next` directory and write
       * different artifacts into it. Running `pnpm dev` and then this suite
       * left a half-dev, half-production tree and every page 500'd with
       *
       *     Error: Cannot find module './221.js'
       *
       * — which looks like a corrupt install and is not. Next's incremental
       * cache makes the rebuild cheap, and it guarantees the suite tests a
       * production build rather than whatever was last written.
       */
      // `rm -rf .next/types` first. Next generates a typed-route file per
      // route handler and does NOT remove them when a route is deleted, so
      // renaming app/api/scenes to app/api/drafts left a types file pointing at
      // a module that no longer existed. The build succeeded and every page
      // 500'd with "Internal Server Error" — the second time a stale .next has
      // produced a failure that looks like broken code and is not.
      command: 'rm -rf .next/types && pnpm build && pnpm start',
      port: 3000,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
      env: { API_BASE_URL: 'http://localhost:3001' },
    },
  ],
  globalSetup: './tests/global-setup.ts',
});
