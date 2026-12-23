/**
 * THE CHAT CORNER'S STYLESHEETS ARRIVE WITH THE PAGE, NEVER WITH ITS CODE.
 *
 * LazyStudioChat.tsx fetches the corner's code (ChatShell and everything it imports) once the page is idle. A
 * stylesheet imported only inside that code arrives with it, and React holds the corner's first draw until the
 * sheet has loaded. A key typed into the page in that moment is put back by React: the browser tests typed
 * "oilcloth" into the research box as the page opened and kept "h", and the same in five other forms. Main passed
 * them; studio-assistant-answer.css, imported only by AssistantAnswer.tsx, was the difference.
 *
 * So: walk the corner's imports from ChatShell.tsx, collect every stylesheet, and require each to be imported by
 * LazyStudioChat.tsx itself, where it loads with the page.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOADER = path.join(WEB_DIR, 'components/studio/LazyStudioChat.tsx');
const CORNER = path.join(WEB_DIR, 'components/studio/ChatShell.tsx');

/** Static imports and import() of a relative path, comments left out. */
function importsOf(file: string): string[] {
  const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const found = [
    ...code.matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm),
    ...code.matchAll(/import\(\s*['"](\.[^'"]+)['"]\s*\)/g),
  ];
  return found.map((m) => m[1] ?? '').filter((s) => s !== '');
}

/** A relative import as the file it names: the stylesheet itself, or a module by its extension or index. */
function resolve(from: string, spec: string): string | null {
  const base = path.resolve(path.dirname(from), spec);
  if (spec.endsWith('.css')) return base;
  for (const tail of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) {
    const f = base + tail;
    if (existsSync(f) && /\.(tsx?|css)$/.test(f)) return f;
  }
  return null;
}

/** Every stylesheet reachable from `start` through relative imports, by path relative to apps/web. */
function stylesheetsFrom(start: string): { sheets: Set<string>; modules: number } {
  const sheets = new Set<string>();
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length > 0) {
    const file = queue.pop();
    if (file === undefined || seen.has(file)) continue;
    seen.add(file);
    for (const spec of importsOf(file)) {
      const target = resolve(file, spec);
      if (target === null) continue;
      if (target.endsWith('.css')) sheets.add(path.relative(WEB_DIR, target));
      else queue.push(target);
    }
  }
  return { sheets, modules: seen.size };
}

test('every stylesheet the chat corner imports is imported by its loader too', () => {
  const { sheets, modules } = stylesheetsFrom(CORNER);
  // Not vacuous: the walk reached the corner's code and found its sheets (StudioChat's two at least).
  expect(modules).toBeGreaterThan(10);
  expect(sheets.size).toBeGreaterThanOrEqual(3);

  const loaded = new Set(importsOf(LOADER).filter((s) => s.endsWith('.css')).map((s) => path.relative(WEB_DIR, path.resolve(path.dirname(LOADER), s))));
  const late = [...sheets].filter((s) => !loaded.has(s)).sort();
  expect(late, 'a stylesheet arrives only with the lazily fetched chat code: import it in LazyStudioChat.tsx as well').toEqual([]);
});
