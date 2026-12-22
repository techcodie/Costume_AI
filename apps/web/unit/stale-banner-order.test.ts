/**
 * The re-parse banner says which way the parser versions differ, and only says
 * "may have improved" when the running parser is the later one. It says it in
 * plain words: what happened, then what the person can do. After a
 * rollback the stored version is the newer one, and the old sentence pointed a
 * person at a downgrade. No browser: tests/scene-studio.spec.ts runs the real
 * banner and the real re-parse.
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { StaleBanner } from '../components/StaleBanner';
import { parserVersionOrder } from '../lib/parser-version-order';

// The unit run compiles JSX the classic way (the app's tsconfig leaves JSX to Next), which calls a global React.
(globalThis as { React?: typeof React }).React = React;
const { createElement } = React;

describe('parserVersionOrder', () => {
  it('orders by major, then minor, then patch, numerically', () => {
    expect(parserVersionOrder('0.6.2', '0.7.0')).toBe('older');
    expect(parserVersionOrder('0.7.0', '0.6.2')).toBe('newer');
    expect(parserVersionOrder('0.9.0', '0.10.0')).toBe('older');
    expect(parserVersionOrder('1.0.0', '0.7.0')).toBe('newer');
    expect(parserVersionOrder('0.7.1', '0.7.0')).toBe('newer');
  });

  it('ignores a suffix after the triplet, as the seeded test versions carry one', () => {
    expect(parserVersionOrder('0.0.1-old', '0.7.0')).toBe('older');
    expect(parserVersionOrder('0.0.1-old-ab12', '0.7.0')).toBe('older');
  });

  it('refuses to guess when either side is not a version, or the triplets are equal', () => {
    expect(parserVersionOrder('legacy', '0.7.0')).toBe('unknown');
    expect(parserVersionOrder('0.7.0', '')).toBe('unknown');
    expect(parserVersionOrder('0.7.0-a', '0.7.0-b')).toBe('unknown');
    expect(parserVersionOrder('0.7', '0.7.0')).toBe('unknown');
  });
});

function banner(parserVersion: string, currentParserVersion: string): string {
  return renderToStaticMarkup(createElement(StaleBanner, {
    scriptId: 'script-1', parserVersion, currentParserVersion, onReparsed: () => undefined,
  }));
}

describe('the banner’s words follow the order', () => {
  it('an older breakdown may have improved', () => {
    const html = banner('0.6.2', '0.7.0');
    expect(html).toContain('data-order="older"');
    expect(html).toContain('may have improved');
  });

  it('a newer breakdown is not told it may have improved, and is told reading it again goes back', () => {
    const html = banner('0.8.0', '0.7.0');
    expect(html).toContain('data-order="newer"');
    expect(html).not.toContain('improved');
    expect(html).toContain('a newer version of our script reader');
    expect(html).toContain('can undo fixes made since');
    expect(html).toContain('keep working with this breakdown as it is');
  });

  it('an unorderable pair claims neither direction', () => {
    const html = banner('legacy', '0.7.0');
    expect(html).toContain('data-order="unknown"');
    expect(html).not.toContain('improved');
    expect(html).not.toMatch(/newer version|older version/);
  });

  it('says what happened in plain words and what can be done, without the word "parser"', () => {
    for (const [from, to] of [['0.6.2', '0.7.0'], ['0.8.0', '0.7.0'], ['legacy', '0.7.0']] as const) {
      const html = banner(from, to);
      // What happened: the breakdown came from another version of the script reader.
      expect(html).toContain('This breakdown was made by');
      // What can be done: a sentence of its own, naming the preview by its button's words.
      const next = /<p class="stale-banner__line stale-banner__next">([^<]*)<\/p>/.exec(html)?.[1] ?? '';
      expect(next, `no "what you can do" sentence for ${from} → ${to}`).toContain('“What would change?”');
      // The visible words, not the code's: "parser" and "re-parse" are this codebase's names for it.
      const words = html.replace(/<[^>]+>/g, ' ');
      expect(words).not.toMatch(/\bparser\b|re-?pars/i);
    }
  });

  it('every variant still names both versions where the page’s tests read them', () => {
    for (const [from, to] of [['0.6.2', '0.7.0'], ['0.8.0', '0.7.0'], ['legacy', '0.7.0']] as const) {
      const html = banner(from, to);
      expect(html).toContain(`data-testid="stale-from">${from}</b>`);
      expect(html).toContain(`data-testid="stale-to">${to}</b>`);
    }
  });
});
