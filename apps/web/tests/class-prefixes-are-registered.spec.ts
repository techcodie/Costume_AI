/**
 * ══ A CLASS FAMILY THAT IS NOT IN THE REGISTRY FAILS HERE ══
 *
 * Ninety-seven class families accumulated in one stylesheet, built by a dozen
 * sessions that each appended at the end and none of which could see the
 * others. More than half own fewer than ten rules. No single rename fixes that
 * — but a guard that stops the next one arriving unregistered converts a
 * convention nobody can enforce into one that cannot drift.
 *
 * ── THE UNIT IS THE FAMILY, AND THAT IS A DECISION ──
 *
 * A family is the FIRST hyphen-separated segment of a BEM block: `page` for
 * `page-head__title`, `print` for `print-sheet__table`. That is the thing a new
 * component invents when it names its own surface.
 *
 * The first draft of this used the whole block name, which made
 * `page-head__title` report the family `head` — because the capture stopped at
 * the hyphen — and produced twenty-one "unregistered" families that were all
 * fragments of registered ones. Twenty-one plausible findings, none real. The
 * corrected version found exactly one, and it was a genuine defect: see below.
 *
 * ── ENUMERATION, NEVER A COUNT ──
 *
 * `scripts/no-skips.mts` used to hold an expected test count per package. Two
 * contributors edited it and the arithmetically correct merged value was a
 * number neither side wrote, which git merges without a conflict when the
 * edits land on different lines. So nothing here asserts a total: adding a
 * family adds one token to the stylesheet and one to the registry, and there
 * is no value for two people to compute differently.
 *
 * ── BOTH DIRECTIONS, BECAUSE ONE OF THEM IS HOW A REGISTRY ROTS ──
 *
 * An unregistered family in use is the obvious failure. A registered family
 * that nothing uses is the other one: a registry slowly filling with names of
 * things that no longer exist stops being a description of the stylesheet and
 * becomes a wish, and it is believed for as long as it is green.
 *
 * ── WHAT IT FOUND ON ITS FIRST RUN ──
 *
 * `costume-detail__controls`, in CostumeDetail.tsx, with no rule anywhere in
 * 6,823 lines. A div announcing itself as a controls row, laying its button out
 * in default block flow. Nothing else could have reported that: it compiles, it
 * renders, and the markup gives no sign which of its classes are real.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_PATH = path.join(WEB_DIR, 'app/globals.css');
/*
 * THE SECOND STYLESHEET. `app/ux.css` holds the ease-of-use pass, kept out of
 * globals.css so a parallel branch editing that file merges cleanly. It has
 * its own `@prefix` block, and both files are read as one: a family defined
 * or registered in either counts, and an unregistered one in either fails.
 */
const UX_CSS_PATH = path.join(WEB_DIR, 'app/ux.css');
/* THE THIRD: app/parity.css, the prototype parity build's screens, kept apart for the same reason. */
const PARITY_CSS_PATH = path.join(WEB_DIR, 'app/parity.css');
/* THE FOURTH: app/look.css, the new look (Update 5, Prompt 17) — the same rule, the same registry. */
const LOOK_CSS_PATH = path.join(WEB_DIR, 'app/look.css');
const readCss = (): string => [CSS_PATH, UX_CSS_PATH, PARITY_CSS_PATH, LOOK_CSS_PATH]
  .map((p) => readFileSync(p, 'utf8')).join('\n');

/** The first hyphen-separated segment. See the note above on why. */
function family(block: string): string {
  return block.split('-')[0] ?? block;
}

/** Every `@prefix` token in the registry block at the top of the stylesheet. */
function registry(css: string): Set<string> {
  const names = new Set<string>();
  for (const line of css.split('\n')) {
    const at = line.indexOf('@prefix');
    if (at < 0) continue;
    for (const token of line.slice(at + '@prefix'.length).trim().split(/\s+/)) {
      if (/^[a-z][a-z0-9]*$/.test(token)) names.add(token);
    }
  }
  return names;
}

/** Families that own at least one rule in the stylesheet. */
function definedFamilies(css: string): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/^[ \t]*\.([a-z][a-z0-9-]*)/gm)) {
    out.add(family(m[1] ?? ''));
  }
  return out;
}

function tsxFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.next')) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) tsxFiles(full, found);
    else if (entry.endsWith('.tsx')) found.push(full);
  }
  return found;
}

/**
 * Families appearing in a BEM class inside a `className`, with the file.
 *
 * Only BEM — `foo__bar` and `foo--bar`. A bare `className="panel"` is
 * ambiguous (it could be any string), and guessing would produce findings
 * nobody can act on. BEM is unmistakable, and inventing a prefix is what this
 * is for.
 */
function usedFamilies(): Map<string, Set<string>> {
  const used = new Map<string, Set<string>>();
  for (const file of tsxFiles(path.join(WEB_DIR, 'app')).concat(
    tsxFiles(path.join(WEB_DIR, 'components')),
    tsxFiles(path.join(WEB_DIR, 'lib')),
  )) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*)\})/g)) {
      const value = [m[1], m[2], m[3]].filter((x) => x !== undefined).join(' ');
      for (const c of value.matchAll(/\b([a-z][a-z0-9-]*?)(?:__|--)[a-z0-9-]+/g)) {
        const fam = family(c[1] ?? '');
        const at = used.get(fam) ?? new Set<string>();
        at.add(path.relative(WEB_DIR, file));
        used.set(fam, at);
      }
    }
  }
  return used;
}

test.describe('every class family is in the registry', () => {
  test('nothing uses a family the registry does not name', () => {
    const css = readCss();
    const named = registry(css);

    /*
     * NON-VACUITY, and not a count. A known family from each source must come
     * back, or an extractor that silently matched nothing would make every
     * assertion below true of the empty set.
     */
    expect(named, 'the registry block was not parsed').toContain('bodysim');
    const defined = definedFamilies(css);
    expect(defined, 'no rule-start families were extracted from the stylesheet')
      .toContain('bodysim');
    const used = usedFamilies();
    expect([...used.keys()], 'no BEM families were extracted from the components')
      .toContain('nav');

    const unregisteredInCss = [...defined].filter((f) => !named.has(f)).sort();
    expect(
      unregisteredInCss,
      'globals.css defines a class family the registry does not name — add it to '
      + 'the @prefix block, or use an existing family',
    ).toEqual([]);

    const unregisteredInTsx = [...used.entries()]
      .filter(([f]) => !named.has(f))
      .map(([f, files]) => `${f} (${[...files].sort().join(', ')})`)
      .sort();
    expect(
      unregisteredInTsx,
      'a component renders a class whose family is not registered. Either it is '
      + 'a new surface and belongs in the @prefix block, or — as with '
      + 'costume-detail__controls — it is a class nothing styles',
    ).toEqual([]);
  });

  test('the registry names nothing that has disappeared', () => {
    const css = readCss();
    const named = registry(css);
    const live = new Set([...definedFamilies(css), ...usedFamilies().keys()]);

    const orphaned = [...named].filter((f) => !live.has(f)).sort();
    expect(
      orphaned,
      'the registry names a family that no longer exists in the stylesheet or '
      + 'any component. A registry that keeps the names of things that are gone '
      + 'is a wish rather than a description, and it reads as true while green',
    ).toEqual([]);
  });
});
