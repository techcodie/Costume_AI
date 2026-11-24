/**
 * ══ lib/tokens.ts AND THE :root BLOCK ARE ONE SURFACE, MIRRORED BY HAND ══
 *
 * CLAUDE.md names them together as a shared surface — "`apps/web/lib/tokens.ts`
 * and its mirrored `:root` block in `apps/web/app/globals.css`" — and says
 * changing what an existing token means is not a solo decision because it moves
 * every screen at once.
 *
 * NOTHING COMPARED THEM. Two files, the same values typed twice, and no test
 * anywhere read both. That is worse than it sounds, because `COLOR`, `SIZE`,
 * `SPACE` and `RADIUS` are barely consumed by components: six files import this
 * module and they import `MOOD`, `COPY` and `LAYOUT`. So the four groups that
 * exist specifically to be the written-down mirror are the ones nothing would
 * notice going stale — a changed hex in one file and not the other is invisible
 * in a diff of either file alone.
 *
 * ── WHY IT COMPARES VALUES AND NOT NAMES ──
 *
 * Because the name mapping is not mechanical, and a hand-written mapping table
 * would be a THIRD copy of the same fact, drifting exactly like the second.
 * camelCase to kebab-case is right for `inkBody` -> `--ink-body` and wrong for
 * `accentGradientFrom`, which the stylesheet calls `--accent-from`.
 *
 * Containment in one direction catches drift in both, which is the useful
 * property: ANY edit to one side alone makes a value present there and absent
 * here. Changing `--accent` in the stylesheet removes the old hex from the
 * stylesheet's value set; changing it in `tokens.ts` introduces a hex the
 * stylesheet does not have. Either way this goes red.
 *
 * ── THE ONE THING IT CANNOT SEE ──
 *
 * Two tokens that legitimately share a value. If `--ink` and some other
 * property both held `#1c1814`, editing only `--ink` would leave the old value
 * in the set and this would stay green. Named rather than hidden: a stronger
 * check needs the name mapping this deliberately refuses to duplicate.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import {
  BRAND, CHROME, COLOR, FOCUS, GLASS, MOTION, PILL, RADIUS, ROLE_COLOR, SHADOW, SIZE, SPACE,
} from '../lib/tokens';

const CSS_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)), '../app/globals.css',
);

/**
 * Every value declared by a custom property in the FIRST `:root` block.
 *
 * The first, specifically: later `:root` blocks in this file are
 * `prefers-reduced-motion` and print overrides, and reading those too would let
 * an override stand in for the declaration this is checking.
 */
function rootValues(css: string): Set<string> {
  const open = css.indexOf(':root {');
  expect(open, 'no :root block in globals.css').toBeGreaterThan(-1);
  const close = css.indexOf('\n}', open);
  const block = css.slice(open, close);
  const values = new Set<string>();
  for (const m of block.matchAll(/^\s*--[a-z0-9-]+:\s*([^;]+);/gm)) {
    values.add((m[1] ?? '').trim().toLowerCase());
  }
  return values;
}

/**
 * ── TOKENS THAT ARE VOCABULARY AND NOT IN USE ──
 *
 * `tokens.ts` is the design vocabulary; `:root` declares what the product
 * actually renders. Those are allowed to differ, and the list below is the
 * whole of the difference. There were four until the approved design's values
 * came in (Update 2, Prompt 2b): its 14px body and 30px page title made
 * `SIZE.h4` and `SIZE.display` real values in `:root`, and this guard's own
 * "unused allowance" check is what said so.
 *
 * ENUMERATED, so a new divergence fails here. That is the whole point of
 * writing them down instead of relaxing the comparison: an allow-list of named
 * entries keeps the guard, where "ignore sizes" would have thrown it away.
 *
 * EMPTY SINCE UPDATE 5, PROMPT 17.3, and kept as a mechanism rather than
 * deleted. The new look declared the last two: `--radius-pill: 999px` (the
 * pills and chips draw from it) and `--space-4xl: 40px` (the sign-in's
 * gutters). This guard's own "unused allowance" check is what said so.
 */
const VOCABULARY_ONLY = new Set<string>([]);

/** ROLE_COLOR's nested pairs, flattened to the `group.key` shape the loop reads. */
const ROLE_FLAT: Record<string, string> = Object.fromEntries(
  Object.entries(ROLE_COLOR).flatMap(([role, c]) => [[`${role}.tile`, c.tile], [`${role}.ink`, c.ink]]),
);

const GROUPS: ReadonlyArray<readonly [string, Record<string, string>]> = [
  ['COLOR', COLOR],
  ['SIZE', SIZE],
  ['SPACE', SPACE],
  ['RADIUS', RADIUS],
  /* The new look's groups (Update 5, Prompt 17.3): the same mirror, the same check. */
  ['ROLE_COLOR', ROLE_FLAT],
  ['BRAND', BRAND],
  ['GLASS', GLASS],
  ['PILL', PILL],
  ['SHADOW', SHADOW],
  ['FOCUS', FOCUS],
  ['MOTION', MOTION],
  /* The chrome as preview36 draws it (23–24 November 2026): the same mirror, the same check. */
  ['CHROME', CHROME],
];

test.describe('the tokens module and the stylesheet agree', () => {
  test('every COLOR, SIZE, SPACE and RADIUS value is declared in :root', () => {
    const declared = rootValues(readFileSync(CSS_PATH, 'utf8'));

    /*
     * NON-VACUITY. An empty set would satisfy nothing below by making every
     * lookup fail, but a parse that returned the wrong block could still look
     * plausible — so a known declaration is asserted present by value.
     */
    expect(declared, 'the :root block parsed to nothing').toContain('#efe8d8');
    expect(declared, 'the half-pixel sizes are not in the parsed block')
      .toContain('12.5px');

    const missing: string[] = [];
    const unusedAllowance: string[] = [];
    for (const [group, table] of GROUPS) {
      for (const [key, value] of Object.entries(table)) {
        const name = `${group}.${key}`;
        const present = declared.has(value.toLowerCase());
        if (!present && !VOCABULARY_ONLY.has(name)) missing.push(`${name} = ${value}`);
        /* An allowance that stopped being needed is removed, or the list slowly
           becomes a set of exemptions nobody can justify. */
        if (present && VOCABULARY_ONLY.has(name)) unusedAllowance.push(name);
      }
    }

    expect(
      unusedAllowance,
      'VOCABULARY_ONLY exempts a token that IS now declared in :root — delete '
      + 'the entry, the guard covers it',
    ).toEqual([]);

    expect(
      missing,
      'lib/tokens.ts declares a value the :root block does not. The two are one '
      + 'surface mirrored by hand, so either the stylesheet was edited without '
      + 'the module or the module without the stylesheet',
    ).toEqual([]);
  });

  test('the half-pixel sizes and the 10px radius survive, because they are deliberate', () => {
    /*
     * These are the values most likely to be "tidied". 12.5px carries 595 of
     * roughly 1,200 sized elements, so rounding it moves the entire
     * machine-generated layer. --radius is the approved design's: it was 2px
     * while the approved design was the square first prototype, and it is 10px
     * since the approved design became preview22 (unchanged in preview25),
     * which rounds every control. Both are inherited from the approved design.
     *
     * Asserted on BOTH sides, because a guard that checked only the module
     * would pass while the stylesheet rounded them, which is the half that
     * reaches a screen.
     */
    expect(SIZE.meta, 'SIZE.meta was rounded').toBe('12.5px');
    expect(SIZE.bodyLg, 'SIZE.bodyLg was rounded').toBe('13.5px');
    expect(RADIUS.base, 'RADIUS.base moved off the design').toBe('10px');

    const css = readFileSync(CSS_PATH, 'utf8');
    expect(css, '--size-meta was rounded in the stylesheet').toContain('--size-meta: 12.5px');
    expect(css, '--size-body-lg was rounded in the stylesheet')
      .toContain('--size-body-lg: 13.5px');
    expect(css, '--radius moved off the design in the stylesheet').toContain('--radius: 10px;');
  });
});
