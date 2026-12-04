/**
 * THE WEB APP'S UNIT TESTS — pure logic in `lib/`, run by vitest from this
 * folder (`pnpm --filter @costume/web test:unit`). Browser journeys stay in
 * `tests/` under Playwright; scripts/no-skips.mts checks both, and skips this
 * folder when it lists Playwright's files.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['**/*.test.ts'], environment: 'node' },
});
