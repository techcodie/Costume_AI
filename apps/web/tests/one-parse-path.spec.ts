/**
 * ONE PARSE PATH. THE WEB APP NEVER IMPORTS THE PARSER ROOT.
 *
 * ── WHY THIS IS A SCAN AND NOT A CONVENTION ──
 *
 * `apps/web` gained a dependency on `@costume/screenplay-parser` so the
 * story-day rule has ONE home rather than a second copy in the browser. That
 * was the right trade, and it opened a door: the package root exports
 * `parseScreenplay` and the whole PDF extraction stack, and nothing stops a
 * future component importing it.
 *
 * **Two parse paths would eventually disagree, and a parser that disagrees with
 * itself is the one failure this product cannot absorb.** The founding rule is
 * that the parser IS the product; a costume director who finds one missing
 * scene stops trusting the tool permanently, and "the browser parsed it
 * differently from the server" is that failure with no possible explanation
 * attached.
 *
 * A lint rule would live in a config somebody can relax in the same commit that
 * needs relaxing. This is a test: it fails, by name, with the file that did it.
 * Same mechanism as `apps/api/test/condition-state.test.ts` — the guard that
 * keeps the extraction from creating a condition state — for the same reason:
 * a rule enforced by agreement is a rule until somebody is in a hurry.
 *
 * ── AND THE BUNDLE, WHICH IS THE SECOND REASON ──
 *
 * `story-day.ts` imports one TYPE and `rate.ts` imports nothing, so the
 * subpaths cost the client bundle nothing. The root drags in `pdfjs-dist`. An
 * accidental root import would be a silent several-hundred-kilobyte regression
 * that no test would otherwise notice.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(HERE, '..');

/** The only subpaths the web app may take, and why each is safe. */
const ALLOWED = new Set([
  // Pure: imports one type, which erases. The story-day candidate rule.
  '@costume/screenplay-parser/story-day',
  // Pure: imports nothing at all. The denominator-safe rate formatter.
  '@costume/screenplay-parser/rate',
  // Pure: reaches characters.ts (one type import) and text-utils.ts (none).
  // Who speaks each line — the roster's own rule, per line, for the
  // character scripts. Never the parse itself.
  '@costume/screenplay-parser/speech',
  // Pure: re-exports one type and nothing else. The warning codes the copy is keyed on.
  '@costume/screenplay-parser/warnings',
]);

const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'test-results', 'playwright-report', '.turbo']);

function sourcesUnder(dir: string): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (at: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) {
        /*
         * DOT-DIRECTORIES ARE SKIPPED; DOT-FILES ARE NOT.
         *
         * The first version skipped anything starting with `.`, and a negative
         * control named `.rogue-root-import.ts` walked straight past it — the
         * guard reported three passes with a root import sitting in `lib/`.
         * Found by planting the offender rather than by reading the code, which
         * is the only reason it was found at all.
         */
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (/\.(ts|tsx|mts)$/.test(entry.name)) {
        out.push({ file: path.relative(WEB, full), text: readFileSync(full, 'utf8') });
      }
    }
  };
  walk(dir);
  return out;
}

const SOURCES = ['app', 'components', 'lib', 'tests']
  .filter((d) => { try { return statSync(path.join(WEB, d)).isDirectory(); } catch { return false; } })
  .flatMap((d) => sourcesUnder(path.join(WEB, d)));

/** Every `@costume/screenplay-parser...` specifier, however imported. */
const SPECIFIER = /['"](@costume\/screenplay-parser(?:\/[^'"]*)?)['"]/g;

test.describe('one parse path', () => {
  test('has sources to scan — a guard over an empty list passes vacuously', () => {
    /*
     * A scan that found nothing because it looked nowhere must FAIL. This is
     * the failure mode the guard itself is most prone to: a moved directory, a
     * renamed extension, and the test goes green having read zero bytes.
     */
    expect(SOURCES.length, 'no web sources found — the scan below would be vacuous')
      .toBeGreaterThan(20);
    expect(
      SOURCES.map((s) => s.file),
      'the component that legitimately imports the parser is missing from the scan',
    ).toContain(path.join('components', 'StoryDayHeader.tsx'));
  });

  test('imports the parser only through the allowed subpaths', () => {
    const offenders: string[] = [];
    for (const source of SOURCES) {
      for (const match of source.text.matchAll(SPECIFIER)) {
        const specifier = match[1] ?? '';
        if (!ALLOWED.has(specifier)) offenders.push(`${source.file} imports ${specifier}`);
      }
    }
    expect(
      offenders,
      'the web app must not reach the parser root: two parse paths would '
      + 'eventually disagree, and a parser that disagrees with itself is the one '
      + 'failure this product cannot absorb. Add a pure subpath export instead.',
    ).toEqual([]);
  });

  test('and the allowed subpaths are actually used, or this guards nothing', () => {
    // NON-VACUITY, the other way round: if nothing imports the parser at all,
    // the assertion above is true of an empty set and says nothing.
    const used = SOURCES.flatMap((s) => [...s.text.matchAll(SPECIFIER)].map((m) => m[1] ?? ''));
    expect(used.length, 'nothing imports the parser — the rule above is unexercised')
      .toBeGreaterThan(0);
    for (const specifier of used) expect(ALLOWED.has(specifier)).toBe(true);
  });
});
