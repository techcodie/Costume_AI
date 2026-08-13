import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Fails the whole run — loudly, with instructions — when Postgres is not
    // reachable, instead of letting 22 tests report as "skipped". See
    // test/global-setup.ts and src/preflight.ts.
    globalSetup: ['./test/global-setup.ts'],
    // The RLS suite talks to a real Postgres and runs serially against one
    // schema. Parallel files would race each other's resets.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
