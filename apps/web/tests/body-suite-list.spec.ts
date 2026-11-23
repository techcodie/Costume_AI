/**
 * THE BODY SUITE IS AN EXPLICIT LIST, AND THE LIST IS COMPLETE (Update 5,
 * Prompt 14h). Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * `pnpm --filter @costume/web test:body` names its files one by one in
 * `apps/web/package.json`. A glob could quietly match nothing and report a
 * green run of zero tests; a list cannot — but a list can go stale, so this
 * holds it to the disk both ways:
 *
 *   - every listed file exists;
 *   - every `tests/body-*.spec.ts` on disk is listed, this file included.
 *
 * Enumeration, never a count: adding a body spec adds it to both sets, and
 * there is no total for two people to compute differently.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function listed(): string[] {
  const pkg = JSON.parse(readFileSync(path.join(WEB_DIR, 'package.json'), 'utf8')) as { scripts?: Record<string, string> };
  const script = pkg.scripts?.['test:body'];
  if (script === undefined) throw new Error('apps/web/package.json has no test:body script');
  const [runner, verb, ...files] = script.split(/\s+/);
  expect(`${runner ?? ''} ${verb ?? ''}`, 'test:body runs Playwright on the files it names').toBe('playwright test');
  return files;
}

test('every file test:body lists exists, and is a spec file named one by one', () => {
  const files = listed();
  expect(files.length, 'test:body lists no files').toBeGreaterThan(0);
  for (const f of files) {
    expect(f, `${f} is a pattern, not a file`).not.toMatch(/[*?{}[\]]/);
    expect(f, `${f} is not a spec file under tests/`).toMatch(/^tests\/[^/]+\.spec\.ts$/);
    expect(existsSync(path.join(WEB_DIR, f)), `${f} is listed and does not exist`).toBe(true);
  }
  expect(new Set(files).size, 'a file is listed twice').toBe(files.length);
});

test('every tests/body-*.spec.ts on disk is in test:body', () => {
  const files = new Set(listed());
  const onDisk = readdirSync(path.join(WEB_DIR, 'tests')).filter((f) => /^body-.*\.spec\.ts$/.test(f));
  expect(onDisk.length, 'no body spec files found on disk').toBeGreaterThan(0);
  expect(onDisk.filter((f) => !files.has(`tests/${f}`)), 'body specs on disk that test:body does not run').toEqual([]);
});
