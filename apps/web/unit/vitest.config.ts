/**
 * THE WEB APP'S UNIT TESTS — pure logic (from `lib/`, `components/` and
 * `scripts/` among others) and the guards that read source files rather than
 * pages, run by vitest from this folder (`pnpm --filter @costume/web
 * test:unit`; apps/web/README.md, Tests). Browser journeys stay in
 * `tests/` under Playwright; scripts/no-skips.mts checks both, and skips this
 * folder when it lists Playwright's files.
 *
 * JSX AS NEXT COMPILES IT: the automatic runtime. tsconfig.json says
 * `preserve` because Next does the compiling; left to itself esbuild would
 * fall back to `React.createElement` with no `React` in scope, so a component
 * rendered to markup here (scene-frame-render.test.ts) would throw.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: { include: ['**/*.test.ts'], environment: 'node' },
});
