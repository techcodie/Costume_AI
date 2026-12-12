/**
 * ✕ CLOSE, ONE RULE (lib/studio-close.ts). The member sweep of 12 December 2026 found a student who closed Components
 * and Billing onto a 404: those pages drew their own Close and linked their section outright, while the section
 * page (app/studio/[group]/page.tsx) is not a page for a student. The expectations below are the sweep's: the
 * section pages the student was refused, and the designer's, which every section is.
 */
import { describe, expect, it } from 'vitest';

import { closeHrefFor } from '../lib/studio-close';

describe('closeHrefFor', () => {
  it('sends the designer to the section the page sits in', () => {
    for (const role of ['owner', 'designer']) {
      expect(closeHrefFor('components', { persona: 'designer', role }, null), role).toBe('/studio/components');
      expect(closeHrefFor('operations', { persona: 'designer', role }, null), role).toBe('/studio/operations');
    }
  });

  it('sends a student home from Components and Operations, which are not pages of theirs', () => {
    for (const role of ['owner', 'designer']) {
      expect(closeHrefFor('components', { persona: 'student', role }, null), role).toBe('/');
      expect(closeHrefFor('operations', { persona: 'student', role }, null), role).toBe('/');
    }
  });

  it('sends a guest home from the studio’s Operations', () => {
    expect(closeHrefFor('operations', { persona: 'crew', role: 'guest' }, null)).toBe('/');
  });

  it('sends anyone home from a page in no section, or a section with no page', () => {
    expect(closeHrefFor(undefined, { persona: 'designer', role: 'owner' }, null)).toBe('/');
    expect(closeHrefFor('no-such-section', { persona: 'designer', role: 'owner' }, null)).toBe('/');
  });
});
