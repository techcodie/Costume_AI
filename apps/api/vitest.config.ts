import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Fails the run loudly, with instructions, when Postgres is unreachable —
    // rather than letting the isolation tests report as "skipped". See
    // packages/db/src/preflight.ts.
    globalSetup: ['./test/global-setup.ts'],
    // One schema, reset per run. Parallel files would race each other.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
