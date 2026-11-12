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

import { COLOR, PROTOTYPE, PROTOTYPE_TYPE, RADIUS, SIZE, SPACE } from '../lib/tokens';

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
 * actually renders. Those are allowed to differ, and these four are the whole
 * of the difference — found by this guard on its first run, then established
 * rather than assumed: none of the four is referenced by any `.tsx` in the app,
 * and the stylesheet already carries a comment at the Production Houses block
 * recording that two of them were deliberately checked for and left out.
 *
 * ENUMERATED, so a FIFTH divergence fails here. That is the whole point of
 * writing them down instead of relaxing the comparison: an allow-list of four
 * named entries keeps the guard, where "ignore sizes" would have thrown it
 * away.
 *
 * `RADIUS.pill` deserves its own sentence. 999px is a fully rounded corner in
 * the token module of a product whose design law reads "GEOMETRY IS A 4px SCALE
 * and --radius IS 2px ... Do not soften corners to make things feel modern."
 * The stylesheet is right not to declare it. It is REPORTED, not deleted —
 * `tokens.ts` is a shared surface — and `tokens.ts` makes exactly this argument
 * about its own unrendered COPY strings: an unused value "is a false one
 * waiting for somebody to render it, and it reads as approved when they do".
 */
const VOCABULARY_ONLY = new Set([
  /* 14px. No heading at this size exists; h3 is 19px and title is 17px. */
  'SIZE.h4',
  /* 30px. Nothing in the product renders display type. */
  'SIZE.display',
  /* 40px. The scale tops out at --space-3xl, 28px, in use. */
  'SPACE.4xl',
  /* 999px. Refused by design law 7, and the stylesheet says so. */
  'RADIUS.pill',
]);

const GROUPS: ReadonlyArray<readonly [string, Record<string, string>]> = [
  ['COLOR', COLOR],
  ['SIZE', SIZE],
  ['SPACE', SPACE],
  ['RADIUS', RADIUS],
];

test.describe('the tokens module and the stylesheet agree', () => {
  test('every COLOR, SIZE, SPACE and RADIUS value is declared in :root', () => {
    const declared = rootValues(readFileSync(CSS_PATH, 'utf8'));

    /*
     * NON-VACUITY. An empty set would satisfy nothing below by making every
     * lookup fail, but a parse that returned the wrong block could still look
     * plausible — so a known declaration is asserted present by value.
     */
    expect(declared, 'the :root block parsed to nothing').toContain('#efe9dd');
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

  test('the half-pixel sizes and the 2px radius survive, because they are deliberate', () => {
    /*
     * These are the values most likely to be "tidied". 12.5px carries 595 of
     * roughly 1,200 sized elements, so rounding it moves the entire
     * machine-generated layer; --radius 2px is what makes this a sharp-cornered
     * document rather than a rounded SaaS product. Both are inherited from the
     * approved design.
     *
     * Asserted on BOTH sides, because a guard that checked only the module
     * would pass while the stylesheet rounded them, which is the half that
     * reaches a screen.
     */
    expect(SIZE.meta, 'SIZE.meta was rounded').toBe('12.5px');
    expect(SIZE.bodyLg, 'SIZE.bodyLg was rounded').toBe('13.5px');
    expect(RADIUS.base, 'RADIUS.base was softened').toBe('2px');

    const css = readFileSync(CSS_PATH, 'utf8');
    expect(css, '--size-meta was rounded in the stylesheet').toContain('--size-meta: 12.5px');
    expect(css, '--size-body-lg was rounded in the stylesheet')
      .toContain('--size-body-lg: 13.5px');
    expect(css, '--radius was softened in the stylesheet').toContain('--radius: 2px');
  });
});


/*
 * THE PROTOTYPE THEME (Prompt 13, D3) is mirrored in parity.css, by NAME.
 * Matching values alone would pass with two tokens swapped; this pairs each
 * PROTOTYPE key with its own custom property inside the theme block.
 */
test('every PROTOTYPE token is declared, by name and value, in the theme block', () => {
  const css = readFileSync(path.join(path.dirname(CSS_PATH), 'parity.css'), 'utf8');
  const open = css.indexOf(':root[data-theme="prototype"]:not(:has(.print-sheet)) {');
  expect(open, 'no prototype theme block in parity.css').toBeGreaterThan(-1);
  const block = css.slice(open, css.indexOf('\n}', open));
  const entries = Object.entries(PROTOTYPE);
  expect(entries.length, 'PROTOTYPE was not imported').toBeGreaterThan(10);
  const varOf = (k: string): string => ({ accentGradientFrom: '--accent-from', accentGradientTo: '--accent-to' } as Record<string, string>)[k]
    ?? `--${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
  for (const [key, value] of entries) {
    expect(key in COLOR, `PROTOTYPE.${key} is not a COLOR token`).toBe(true);
    expect(block, `${varOf(key)} should be ${value ?? ''} in the theme block`).toContain(`${varOf(key)}: ${value ?? ''};`);
  }
  expect(block).toContain(`--font-serif: ${PROTOTYPE_TYPE.serif};`);
  expect(block).toContain(`--radius: ${PROTOTYPE_TYPE.radius};`);
});
