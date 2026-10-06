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
  COLOR, RADIUS, SIZE, SPACE, FUNKY, FUNKY_RADIUS, FUNKY_SIZE,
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

/**
 * ══ THE SECOND THEME IS MIRRORED BY HAND TOO, SO IT NEEDS THE SAME GUARD ══
 *
 * `FUNKY`, `FUNKY_SIZE` and `FUNKY_RADIUS` in `tokens.ts` are typed twice into
 * `:root[data-theme="funky"]` in `globals.css`, exactly as the default set is
 * typed into `:root`. The drift is therefore exactly as invisible, and the
 * reason for guarding it is exactly the same.
 *
 * ── WHY THIS IS A SECOND BLOCK READER AND NOT A RELAXED FIRST ONE ──
 *
 * `rootValues` finds the default block with `indexOf(':root {')`, which does
 * NOT match `:root[data-theme="funky"] {`. That is lucky rather than designed,
 * and it is the property that lets the default guard stay exactly as strict as
 * it was while a second theme exists at all.
 *
 * The alternative — widening `rootValues` to collect custom properties from
 * anywhere in the file — would have made both guards weaker: a value declared
 * ONLY in the funky block would satisfy the default assertion, which is the
 * drift the default guard exists to catch. So there are two readers and each
 * sees one block.
 *
 * ── THE FUNKY SET IS A DELTA, AND THAT CHANGES WHAT "MISSING" MEANS ──
 *
 * The default set must be mirrored COMPLETELY, bar four enumerated vocabulary
 * entries. The funky set is only what the theme overrides, so there is nothing
 * to exempt: every value in it is there because the theme changes it, and any
 * one of them absent from the block is drift.
 */
function themeValues(css: string, selector: string): Set<string> {
  const open = css.indexOf(`${selector} {`);
  expect(open, `no ${selector} block in globals.css`).toBeGreaterThan(-1);
  const close = css.indexOf('\n}', open);
  const block = css.slice(open, close);
  const values = new Set<string>();
  for (const m of block.matchAll(/^\s*--[a-z0-9-]+:\s*([^;]+);/gm)) {
    values.add((m[1] ?? '').trim().toLowerCase());
  }
  return values;
}

test.describe('the funky theme and its stylesheet block agree', () => {
  test('every FUNKY value is declared under :root[data-theme="funky"]', () => {
    const css = readFileSync(CSS_PATH, 'utf8');
    const declared = themeValues(css, ':root[data-theme="funky"]');

    /*
     * NON-VACUITY, and it has to be a value that could ONLY come from this
     * block. `#141317` is the funky ground and `72px` its display size;
     * neither appears in the default. A reader that accidentally parsed the
     * default block fails here rather than reporting every funky token
     * missing for the wrong reason.
     *
     * These two are the sentinels, so they move whenever the theme's ground
     * or display size moves — which is correct and is what just happened. A
     * sentinel that named a value BOTH blocks share would pass while proving
     * nothing, which is the failure this guard is shaped to avoid.
     */
    expect(declared, 'the funky block parsed to nothing').toContain('#141317');
    expect(declared, 'the funky block was parsed but the sizes were missed')
      .toContain('72px');

    const groups: ReadonlyArray<readonly [string, Record<string, string>]> = [
      ['FUNKY', FUNKY], ['FUNKY_SIZE', FUNKY_SIZE], ['FUNKY_RADIUS', FUNKY_RADIUS],
    ];
    const missing: string[] = [];
    for (const [group, table] of groups) {
      for (const [key, value] of Object.entries(table)) {
        if (!declared.has(value.toLowerCase())) missing.push(`${group}.${key} = ${value}`);
      }
    }

    expect(
      missing,
      'lib/tokens.ts declares a funky value that :root[data-theme="funky"] does '
      + 'not. The two are one surface mirrored by hand, so either the stylesheet '
      + 'was edited without the module or the module without the stylesheet',
    ).toEqual([]);
  });

  test('the default theme is untouched by the second one existing', () => {
    /*
     * ══ THE ASSERTION THIS WHOLE TASK RESTS ON ══
     *
     * techcodie asked for a comparison, and a comparison needs the thing being
     * compared against to be unchanged. If adding a theme moved the default by
     * one hex, the morning's decision would be between a new design and a
     * SLIGHTLY DIFFERENT old one, and nobody would know.
     *
     * So the four values most likely to drift while editing the block below
     * them are pinned by value, on both sides.
     */
    expect(COLOR.ground, 'the default ground moved').toBe('#efe9dd');
    expect(COLOR.accent, 'the default accent moved').toBe('#b93c26');
    expect(COLOR.navGround, 'the default rail moved').toBe('#1a1611');
    expect(RADIUS.base, 'the default radius moved').toBe('2px');

    const css = readFileSync(CSS_PATH, 'utf8');
    const declared = themeValues(css, ':root');
    expect(declared, '--ground is no longer #efe9dd in the first :root').toContain('#efe9dd');
    expect(declared, '--accent is no longer #b93c26 in the first :root').toContain('#b93c26');
    expect(declared, '--nav-ground is no longer #1a1611 in the first :root').toContain('#1a1611');
    expect(declared, '--radius is no longer 2px in the first :root').toContain('2px');
  });

  test('the two themes actually differ, or there is nothing to compare', () => {
    /*
     * A theme whose every value matched the default would pass every assertion
     * above and be worth nothing. This is the non-vacuity guard for the TASK
     * rather than for a parse: the switch has to switch something.
     */
    const overlap = Object.entries(FUNKY)
      .filter(([key, value]) => (COLOR as Record<string, string>)[key] === value)
      .map(([key]) => key);

    expect(
      Object.keys(FUNKY).length - overlap.length,
      'the funky set barely differs from the default, so the switch changes '
      + `almost nothing — only ${String(Object.keys(FUNKY).length - overlap.length)} of `
      + `${String(Object.keys(FUNKY).length)} values differ`,
    ).toBeGreaterThan(12);
  });
});
