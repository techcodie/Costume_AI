/**
 * EVERY PARSER WARNING HAS PLAIN-WORDS COPY (lib/warning-copy.ts, rendered by
 * the warning strip in components/ProfileStrip.tsx).
 *
 * The codes are read from the parser's own source, not from a list kept here,
 * so a code added to `ParseWarningCode` fails this run until it has copy.
 * Without copy the strip prints the parser's message, which is written for
 * whoever is reading the parse and names line indexes.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { WARNING_COPY, warningCopy } from '../lib/warning-copy';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TYPES = readFileSync(
  path.join(HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'src', 'types.ts'),
  'utf8',
);

/** The members of `ParseWarningCode`, comments removed first: a comment in the union holds a `;`. */
function parserWarningCodes(): string[] {
  const start = TYPES.indexOf('export type ParseWarningCode =');
  if (start < 0) throw new Error('ParseWarningCode is not declared in packages/screenplay-parser/src/types.ts');
  const rest = TYPES.slice(start).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const union = rest.slice(0, rest.indexOf(';'));
  return [...union.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? '');
}

const CODES = parserWarningCodes();

describe('warning copy', () => {
  it('reads a real list of codes from the parser', () => {
    expect(CODES.length).toBeGreaterThan(0);
    expect(CODES).toContain('unnumbered_scene');
    expect(CODES).toContain('content_before_first_scene');
    expect(CODES.every((code) => code !== '')).toBe(true);
  });

  it('has copy for every code the parser can raise, and for no code it cannot', () => {
    expect(Object.keys(WARNING_COPY).sort()).toEqual([...CODES].sort());
  });

  it('every entry is a plain sentence for one and for many: no code, no hole', () => {
    for (const code of CODES) {
      for (const n of [1, 3]) {
        const copy = warningCopy(code, n);
        expect(copy, `${code} (${n})`).not.toBeNull();
        expect(copy ?? '', `${code} (${n})`).toMatch(/\.$/);
        expect(copy ?? '', `${code} (${n})`).not.toMatch(/[a-z]+_[a-z]+|undefined|NaN|null/);
      }
    }
  });

  it('a count the strip passes is said', () => {
    expect(warningCopy('unnumbered_scene', 3)).toMatch(/^3 scenes have no printed scene number/);
    expect(warningCopy('unnumbered_scene', 1)).toMatch(/^One scene has no printed scene number/);
  });

  it('never credits a model with what the parser did', () => {
    for (const code of CODES) {
      expect(warningCopy(code, 2) ?? '', code).not.toMatch(/\bAI\b|\bmodel\b|\bLLM\b|generated/i);
    }
  });

  it('a string that is not a code has no copy, the inherited keys of an object included', () => {
    expect(warningCopy('toString', 1)).toBeNull();
    expect(warningCopy('not_a_code', 1)).toBeNull();
  });
});
