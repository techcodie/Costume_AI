/**
 * WHICH SECTION OPENS A CMS PAGE (components/cms/nav.ts). A team member sees a page only when a section of theirs
 * opens it; the API decides the same from 0209 and 0225. The Page designer is the one page two sections open: Menus
 * and pages ("Design page") and Content pages (Add, Design, Preview).
 */
import { describe, expect, it } from 'vitest';

import { keyOfPath, NAV, sectionOf, sectionsOpening, type NavDrop, type NavItem } from '../components/cms/nav';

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

/**
 * SIR'S SIDEBAR, ITEM FOR ITEM. His 14 December file's final NAV (read from the file in a browser: NAVF(), with
 * every splice applied), group by group, label by label, in his order. We may ADD an item, never drop, rename or
 * reorder his: so his items must appear in ours as an in-order subsequence of the same group, and his groups in his
 * order. His drop-downs (RGK cats for Costume designers and Production houses; subMK for Email marketing) too.
 */
const SIRS: [string, string[]][] = [
  ['Overview', ['Dashboard', 'Team management', 'Orders and payments', 'Usage analytics', 'Login geography']],
  ['People', ['Users', 'Approval queue']],
  ['Registrations', ['Overview', 'Costume designers', 'Production houses', 'Freelancers by category', 'Freelancers and gigs', 'Tailor network', 'Cast', 'Crew', 'Directors', 'Students', 'Brands', 'Instagram brands']],
  ['Projects', ['Projects and characters', 'Scripts', 'Notepad usage']],
  ['Our content', ['Design Studio library', 'Movie Merchandise', 'Content pages', 'Components', 'Catalog management', 'Size Universe', 'Measurements library']],
  ['Commerce', ['Subscriptions', 'Shop', 'Marketplace', 'Orders and payments']],
  ['Growth', ['Leads', 'Consult us requests', 'Proposals']],
  ['Marketing', ['Overview', 'Email marketing', 'WhatsApp campaigns', 'Audiences and lists', 'Email designer', 'Email templates']],
  ['Influencers', ['Registered influencers', 'Influencer scripts', 'Influencer coupons', 'Influencer conversions']],
  ['Site', ['Menus and pages', 'Profile cards', 'Live editing', 'Messaging']],
  ['System', ['Storage and images', 'AI usage', 'Activity log', 'Admin audit log', 'Settings']],
];
/** His items that show a figure (an `i[3]` count function in his NAV). */
const SIRS_FIGURES = ['team', 'orders', 'users', 'approvals', 'regs', 'rcd', 'rph', 'regfree', 'freelancers', 'tailors', 'rcast', 'rcrew', 'rdir', 'rstu',
  'regbrand', 'reginsta', 'projects', 'scripts', 'designstudio', 'merch', 'cpages', 'components', 'catalog', 'measure', 'subs', 'shop', 'market',
  'leads', 'consult', 'proposals', 'mkemail', 'mkwa', 'mkaud', 'mktpl', 'infl', 'inscr', 'incp', 'incv'];

const inOrder = (his: string[], ours: string[]): boolean => {
  let at = 0;
  for (const l of ours) if (l === his[at]) at += 1;
  return at === his.length;
};

describe('the sidebar is sir’s, item for item', () => {
  it('his groups, in his order, each holding his items in his order', () => {
    expect(NAV.map(([g]) => g).filter((g) => SIRS.some(([h]) => h === g))).toEqual(SIRS.map(([g]) => g));
    for (const [g, his] of SIRS) {
      const ours = NAV.find(([x]) => x === g)?.[1].map((i) => i.l) ?? [];
      expect([g, inOrder(his, ours)], `${g}: ours is ${JSON.stringify(ours)}`).toEqual([g, true]);
    }
  });

  it('every item of his that shows a figure shows one here', () => {
    const counted = new Set<string>(NAV.flatMap(([, items]) => items.filter((i) => i.count === true).map((i) => i.k)));
    expect(SIRS_FIGURES.filter((k) => !counted.has(k))).toEqual([]);
  });

  it('his drop-downs: who Costume designers and Production houses registered, and Email marketing’s kinds', () => {
    const item = (k: string): NavItem | undefined => NAV.flatMap(([, items]) => items).find((i) => i.k === k);
    const labels = (d: NavDrop[] | undefined): unknown => (d ?? []).map((x) => (x.sub === undefined ? x.l : [x.l, x.sub.map((y) => y.l)]));
    expect(labels(item('rcd')?.drop)).toEqual(['Everyone registered', 'Production houses', 'Tailors', 'Freelancers', 'Crew', 'Cast', 'Directors']);
    expect(labels(item('rph')?.drop)).toEqual(['Everyone registered', 'Costume designers', 'Tailors', 'Freelancers', 'Crew', 'Cast', 'Directors']);
    expect(labels(item('mkemail')?.drop)).toEqual(['Newsletters', 'Promotional offers', ['Welcome emails', ['People joining', 'People subscribing', 'Not subscribing']]]);
    expect((item('mkemail')?.drop ?? []).flatMap((d) => [d, ...(d.sub ?? [])]).map((d) => [d.param, d.count])).toEqual([
      ['type', 'mkemail.newsletter'], ['type', 'mkemail.promo'], ['type', 'mkemail.welcome'],
      ['type', 'mkemail.welcome:joining'], ['type', 'mkemail.welcome:subscribing'], ['type', 'mkemail.welcome:non'],
    ]);
  });
});
