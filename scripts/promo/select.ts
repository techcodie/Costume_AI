/**
 * TARGETS INTO SELECTORS, kept pure so the exact selector a tour produces is
 * unit-tested. record.mts turns the result into a Playwright locator with
 * strict mode on, so two matches is an error, never a choice.
 *
 * A value may hold `{{name}}`: something an earlier `remember` step read off
 * the page, such as the id of the book the tour just added. That is how a tour
 * addresses a row it created by its identity when the identity is only known
 * once the app has assigned it.
 */
import type { ElementTarget, Target } from './tour';

export type Vars = ReadonlyMap<string, string>;

const PLACEHOLDER = /\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g;

/** The placeholder names in a string, in order. */
export function placeholders(s: string): string[] {
  return [...s.matchAll(PLACEHOLDER)].map((m) => m[1] ?? '');
}

/** The string with its placeholders filled. A missing value throws: an unfilled id would match nothing or everything. */
export function fill(s: string, vars: Vars): string {
  return s.replace(PLACEHOLDER, (_whole, name: string) => {
    const v = vars.get(name);
    if (v === undefined) throw new Error(`{{${name}}} was used before a remember step read it`);
    return v;
  });
}

/** A CSS string literal: quoted, with backslashes, quotes and line breaks escaped. */
export function cssString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ').replace(/\r/g, '\\d ')}"`;
}

/** `[data-testid="scene-card"][data-tod="day"]` for an element target, placeholders filled from `vars`. */
export function elementCss(t: ElementTarget, vars: Vars = new Map()): string {
  return css(t, (v) => fill(v, vars));
}

/** The same selector with its placeholders left as written, for messages. */
function rawCss(t: ElementTarget): string {
  return css(t, (v) => v);
}

function css(t: ElementTarget, value: (v: string) => string): string {
  const parts: string[] = [];
  if (t.testId !== undefined) parts.push(`[data-testid=${cssString(t.testId)}]`);
  for (const [name, v] of Object.entries(t.attr ?? {})) parts.push(`[${name}=${cssString(value(v))}]`);
  for (const [name, v] of Object.entries(t.attrPrefix ?? {})) parts.push(`[${name}^=${cssString(value(v))}]`);
  return parts.join('');
}

/** A target in words, for an error message a person can act on. */
export function describe(t: Target): string {
  const self = ((): string => {
    switch (t.by) {
      case 'element': {
        const raw = rawCss(t);
        return t.hasText === undefined ? raw : `${raw} with text "${t.hasText}"`;
      }
      case 'role': return `${t.role} named "${t.name}"`;
      case 'label': return `the field labelled "${t.label}"`;
    }
  })();
  return t.within === undefined ? self : `${self} inside ${describe(t.within)}`;
}
