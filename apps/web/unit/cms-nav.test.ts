/**
 * WHICH SECTION OPENS A CMS PAGE (components/cms/nav.ts). A team member sees a page only when a section of theirs
 * opens it; the API decides the same from 0209 and 0225. The Page designer is the one page two sections open: Menus
 * and pages ("Design page") and Content pages (Add, Design, Preview).
 */
import { describe, expect, it } from 'vitest';

import { keyOfPath, NAV, sectionOf, sectionsOpening } from '../components/cms/nav';

describe('sectionsOpening', () => {
  it('the Page designer opens from Menus and pages and from Content pages', () => {
    expect(keyOfPath('/admin/pdesign')).toBe('pdesign');
    expect(sectionsOpening('pdesign')).toEqual(['menus', 'cpages']);
  });

  it('every other page opens from its one section, the same one it lights', () => {
    expect(sectionsOpening('pageedit')).toEqual(['menus']);
    expect(sectionsOpening('orderview')).toEqual(['orders']);
    expect(sectionsOpening('teamedit')).toEqual(['team']);
    const keys = NAV.flatMap(([, items]) => items.map((i) => i.k));
    expect(keys.length).toBeGreaterThan(40);
    for (const k of keys) expect([k, sectionsOpening(k)]).toEqual([k, [sectionOf(k)]]);
  });

  it('the sidebar follows sir’s 14 December file: Growth, then Marketing, then Influencers, then Site', () => {
    const groups = NAV.map(([g]) => g);
    const at = (g: string): number => groups.indexOf(g);
    expect([at('Growth') + 1, at('Marketing') + 1, at('Influencers') + 1]).toEqual([at('Marketing'), at('Influencers'), at('Site')]);
    expect(at('Growth')).toBeGreaterThanOrEqual(0);
  });
});
