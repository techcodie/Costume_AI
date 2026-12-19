/**
 * WHAT IS REMEMBERED AS A VISIT (components/VisitRecorder.tsx): a page Live editing opens is not one, or Home's
 * "Continue where you left off" and About's Close would reopen a page that only takes words.
 */
import { describe, expect, it } from 'vitest';

import { isVisit } from '../components/VisitRecorder';

describe('a visit', () => {
  it('is an ordinary page view, with or without a query', () => {
    expect(isVisit('', false)).toBe(true);
    expect(isVisit('tab=glossary&term=s%3Akhadi', false)).toBe(true);
    expect(isVisit('words=view', false)).toBe(true);
  });

  it('is never a page opened for Live editing, wherever the mark sits in the query', () => {
    expect(isVisit('words=edit', false)).toBe(false);
    expect(isVisit('tab=store&words=edit', false)).toBe(false);
  });

  it('is never a page drawn inside a frame', () => {
    expect(isVisit('', true)).toBe(false);
  });
});
