/**
 * THE NO-BREAK SWEEP STAYS OUT OF THE FULL RUN, AND IN THE FILE CHECK (playwright.sweep.config.ts).
 *
 * The sweep takes well over an hour and is red until its findings are worked through, so it must not be collected
 * by the suite's config, which `pnpm test` and CI run. It must still be collected by a config that scripts/no-skips.mts
 * lists, or a sweep file that throws at import would go unnoticed. Both halves are read from the files here, because
 * listing either config needs Playwright.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string): string => readFileSync(path.join(WEB, file), 'utf8');
const testDirOf = (config: string): string | undefined => /\btestDir: '([^']+)'/.exec(read(config))?.[1];

describe('the no-break sweep\'s config', () => {
  it('keeps the sweep outside the folder the suite\'s config reads', () => {
    const suiteDir = testDirOf('playwright.config.ts');
    expect(suiteDir).toBe('./tests');
    const sweepSpecs = readdirSync(path.join(WEB, 'sweep')).filter((f) => /\.spec\.ts$/.test(f));
    expect(sweepSpecs).toContain('no-break-sweep.spec.ts');
    // Nothing of the sweep's is left where `playwright test` would collect it.
    for (const f of sweepSpecs) expect(existsSync(path.join(WEB, suiteDir ?? './tests', f)), f).toBe(false);
  });

  it('runs it from its own folder, on the suite\'s servers and database', () => {
    expect(testDirOf('playwright.sweep.config.ts')).toBe('./sweep');
    expect(read('playwright.sweep.config.ts')).toMatch(/import base from '\.\/playwright\.config';[\s\S]*\.\.\.base,/);
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string | undefined> };
    expect(pkg.scripts['test:sweep']).toBe('playwright test -c playwright.sweep.config.ts');
  });

  it('is listed by the file check, beside the suite\'s config', () => {
    const noSkips = readFileSync(path.join(WEB, '..', '..', 'scripts', 'no-skips.mts'), 'utf8');
    // The picture tour (playwright.tour.config.ts) is listed beside them: three configs, each checked file by file.
    expect(noSkips).toMatch(/configs: \['playwright\.config\.ts', 'playwright\.sweep\.config\.ts', 'playwright\.tour\.config\.ts'\]/);
    expect(noSkips).toContain("'--list', '--reporter=json', '-c', config]");
  });
});
