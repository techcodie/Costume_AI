/**
 * WHAT THE NO-BREAK SWEEP CALLS A BREAK (tests/no-break-verdict.ts): a hydration error is never excused, the console
 * allowlist starts empty and can never be widened to swallow a hydration message, every clipping excuse has a rule
 * in the browser half and a reason here, and the report groups breaks by the element a fix would touch.
 */
import { describe, expect, it } from 'vitest';

import { CLIP_RULES_IMPLEMENTED } from '../tests/cut-off';
import {
  CLIP_EXCUSES, CLIP_RULES, CONSOLE_ALLOWED, CUT_EXCUSES, HYDRATION_SAMPLES, SANDBOX_BLOCK, classifyConsole, classifyPageError,
  elementOf, isServerFailure, sandboxBlockIsPagesOwn, summarise, tally, type Finding,
} from '../tests/no-break-verdict';

const at = (over: Partial<Finding>): Finding => ({
  role: 'designer', url: '/notes', width: 390, kind: 'cut-off', element: 'select[notes-filter-production]', detail: '+40px', ...over,
});

describe('console errors', () => {
  it('calls every one of React\'s hydration messages a hydration error', () => {
    expect(HYDRATION_SAMPLES.length).toBeGreaterThan(3);
    for (const m of HYDRATION_SAMPLES) expect(classifyConsole(m).kind, m).toBe('hydration');
  });

  it('reads hydration first, so even an allowlist that matches everything cannot excuse one', () => {
    const everything = [{ pattern: /./, why: 'a test of the order, not a real entry' }];
    for (const m of HYDRATION_SAMPLES) expect(classifyConsole(m, everything).kind, m).toBe('hydration');
    expect(classifyConsole('Failed to load resource: the server responded with a status of 403', everything).kind).toBe('allowed');
  });

  it('starts with nothing allowed, and any entry added later has a reason and misses every hydration message', () => {
    expect(CONSOLE_ALLOWED).toEqual([]);
    for (const a of CONSOLE_ALLOWED) {
      expect(a.why.trim().length, String(a.pattern)).toBeGreaterThan(10);
      for (const m of HYDRATION_SAMPLES) expect(a.pattern.test(m), `${String(a.pattern)} matches "${m}"`).toBe(false);
    }
  });

  it('counts a refused read as a console error, not as noise', () => {
    const v = classifyConsole('Failed to load resource: the server responded with a status of 403 (Forbidden)');
    expect(v).toEqual({ kind: 'console', detail: 'Failed to load resource: the server responded with a status of 403 (Forbidden)' });
  });

  it('calls an uncaught hydration error hydration, and anything else a page error', () => {
    expect(classifyPageError('Minified React error #418; visit https://react.dev/errors/418').kind).toBe('hydration');
    expect(classifyPageError('TypeError: Cannot read properties of undefined (reading \'map\')').kind).toBe('pageerror');
  });

  it('calls only a 5xx a server failure', () => {
    expect([200, 304, 403, 404, 499].map(isServerFailure)).toEqual([false, false, false, false, false]);
    expect([500, 502, 503, 599].map(isServerFailure)).toEqual([true, true, true, true]);
  });
});

describe('clipping excuses', () => {
  it('has a rule in the browser half for every reason here, and a reason here for every rule there', () => {
    expect(CLIP_RULES.length).toBeGreaterThan(0);
    expect([...CLIP_RULES].sort()).toEqual([...CLIP_RULES_IMPLEMENTED].sort());
    expect(new Set(CLIP_RULES).size).toBe(CLIP_RULES.length);
    for (const e of CLIP_EXCUSES) expect(e.why.trim().length, e.rule).toBeGreaterThan(20);
  });

  it('the cut-off read excuses decoration and marked carousels only, each with its reason', () => {
    expect(CUT_EXCUSES.map((e) => e.rule)).toEqual(['decoration', 'carousel']);
    for (const e of CUT_EXCUSES) expect(e.why.trim().length, e.rule).toBeGreaterThan(20);
  });
});

describe('the report', () => {
  it('says so when there is nothing to report', () => {
    expect(summarise([])).toBe('no breaks');
  });

  it('groups by kind, then by the element a fix would touch, then the pages', () => {
    const findings = [
      at({ url: '/notes', width: 390 }),
      at({ url: '/projects', width: 390 }),
      at({ url: '/notes', width: 1024 }),
      at({ kind: 'hydration', element: null, detail: 'Minified React error #418', url: '/notes' }),
    ];
    const text = summarise(findings);
    expect(text.split('\n')).toEqual([
      'cut-off: 3 on 3 pages',
      '  select[notes-filter-production] — designer /notes@1024, designer /notes@390, designer /projects@390',
      'hydration: 1 on 1 page',
      '  Minified React error #418 — designer /notes@390',
    ]);
    expect(tally(findings)).toEqual({ 'cut-off': 3, hydration: 1 });
  });

  it('prints the same text for the same breaks whatever order they were found in', () => {
    const a = [at({ url: '/b' }), at({ url: '/a', element: 'div.x' }), at({ kind: 'console', element: null, detail: 'x' })];
    expect(summarise([...a].reverse())).toBe(summarise(a));
  });

  it('caps a long list of pages and says how many more', () => {
    const many = Array.from({ length: 11 }, (_, i) => at({ url: `/p${String(i).padStart(2, '0')}` }));
    expect(summarise(many)).toContain('and 3 more');
  });

  it('reads the element off a cutOffAtRight line', () => {
    expect(elementOf('div[cards].pc-card.pc-two +40px at y=120')).toBe('div[cards].pc-card.pc-two');
  });
});

describe('a sandboxed frame refusing a script', () => {
  const CHROME = "Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed and the 'allow-scripts' permission is not set.";
  const LETTER = '<div style="font-family:Arial"><p>Hi Aanya,</p><p><a href="#" style="color:#999">Unsubscribe</a></p></div>';

  it("knows Chrome's line, and nothing else", () => {
    expect(SANDBOX_BLOCK.test(CHROME)).toBe(true);
    expect(SANDBOX_BLOCK.test('Failed to load resource: the server responded with a status of 403 (Forbidden)')).toBe(false);
    for (const m of HYDRATION_SAMPLES) expect(SANDBOX_BLOCK.test(m), m).toBe(false);
  });

  it("calls it the trace recorder's only when every sandboxed frame is read and none holds a script", () => {
    expect(sandboxBlockIsPagesOwn([LETTER])).toBe(false);
    expect(sandboxBlockIsPagesOwn([LETTER, '<p>plain</p>'])).toBe(false);
  });

  it("calls it the page's when a frame holds script-like markup, or when no frame is left to read", () => {
    expect(sandboxBlockIsPagesOwn([])).toBe(true);
    expect(sandboxBlockIsPagesOwn([LETTER, '<p>x</p><script>alert(1)</script>'])).toBe(true);
    expect(sandboxBlockIsPagesOwn(['<img src="x" onerror="alert(1)">'])).toBe(true);
    expect(sandboxBlockIsPagesOwn(['<svg/onload=alert(1)>'])).toBe(true);
    expect(sandboxBlockIsPagesOwn(['<a href="javascript:alert(1)">x</a>'])).toBe(true);
  });
});
