import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The RLS suite talks to a real Postgres and runs serially against one
    // schema. Parallel files would race each other's resets.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
