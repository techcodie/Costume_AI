/**
 * THE STUDIO'S STYLESHEETS REACH EVERY PAGE BUT THE ACCOUNT PAGES (app/studio-sheets.ts).
 *
 * They left the root layout so the signed-out account pages, which draw nothing of the studio, paint without waiting
 * for them. Every other page must still get them, in the same place in the cascade: after the root layout's own
 * sheets and BEFORE its segment's and its page's. A top-level route added without a layout that imports them first
 * would be drawn unstyled, or with its own sheets losing ties they used to win, and nothing else would say so.
 *
 * So, by enumeration (a new folder is checked the day it is added, and no count is kept):
 *
 *   1. every top-level route folder with a page, except the account pages, has a layout whose FIRST import is
 *      `../studio-sheets`;
 *   2. no account page's folder imports it, and the root layout imports none of its sheets;
 *   3. studio-sheets.ts imports nothing but stylesheets that exist.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
/** The signed-out account pages: each is drawn by components/AccountPage.tsx and nothing of the studio's. */
const ACCOUNT = ['forgot', 'invite', 'reset', 'sign-in', 'sign-up', 'unsubscribe', 'verify'];

const hasPage = (dir: string): boolean => readdirSync(dir).some((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? hasPage(p) : f === 'page.tsx' || f === 'page.ts';
});
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? files(p) : [p];
});
const routes = readdirSync(APP).filter((d) => statSync(path.join(APP, d)).isDirectory() && hasPage(path.join(APP, d)));
const sheets = readFileSync(path.join(APP, 'studio-sheets.ts'), 'utf8');
const sheetImports = [...sheets.matchAll(/^import '([^']+)';$/gm)].map((m) => m[1] ?? '');

describe('the studio stylesheets', () => {
  test('the account pages are route folders here (the list is not stale)', () => {
    for (const d of ACCOUNT) expect(routes, d).toContain(d);
  });

  test('every other top-level route imports them first, in its layout', () => {
    const others = routes.filter((d) => !ACCOUNT.includes(d));
    expect(others.length).toBeGreaterThan(0);
    for (const d of others) {
      const layout = path.join(APP, d, 'layout.tsx');
      expect(existsSync(layout), `app/${d}/layout.tsx`).toBe(true);
      const first = /^import (?:type )?(?:[^'"]+ from )?'([^']+)';$/m.exec(readFileSync(layout, 'utf8'))?.[1];
      expect(first, `app/${d}/layout.tsx's first import`).toBe('../studio-sheets');
    }
  });

  test('no account page and not the root layout', () => {
    for (const d of ACCOUNT) {
      for (const f of files(path.join(APP, d))) expect(readFileSync(f, 'utf8'), f).not.toContain('studio-sheets');
    }
    const root = readFileSync(path.join(APP, 'layout.tsx'), 'utf8');
    expect(sheetImports.length).toBeGreaterThan(0);
    for (const s of sheetImports) expect(root, `the root layout imports ${s}`).not.toContain(`import '${s}'`);
  });

  test('studio-sheets.ts imports stylesheets that exist, and nothing else', () => {
    const imports = [...sheets.matchAll(/^import .*$/gm)].map((m) => m[0]);
    expect(imports.length).toBe(sheetImports.length);
    for (const s of sheetImports) {
      expect(s, s).toMatch(/^\.\/[a-z0-9-]+\.css$/);
      expect(existsSync(path.join(APP, s)), s).toBe(true);
    }
  });
});
