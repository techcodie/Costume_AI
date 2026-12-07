/**
 * THE STUDIO'S MENUS OVER SIR'S CMS (lib/site-menus.ts): what the frame draws
 * from the admin's arrangement. Nothing stored is the code exactly; a stored
 * row moves, renames, hides or adds; a code item nothing stored mentions is
 * still drawn; a role's own list takes the admin's hides and renames only.
 */
import { describe, expect, it } from 'vitest';

import type { StudioBarItem } from '../components/studio/StudioShell';
import {
  CODE_FRAME, TOP_KEYS, UTILITY, applyToRoleBar, applyToRoleGroups, arrangeSide, asSiteMenus, codeCatalogue, frameOf,
  type SiteGroupRow, type SiteMenus, type SiteRow,
} from '../lib/site-menus';
import { STUDIO_LEFT, STUDIO_RIGHT, STUDIO_SIDE, STUDIO_TOP } from '../lib/studio';

let n = 0;
const row = (key: string | null, over: Partial<SiteRow> = {}): SiteRow => { n += 1; return { id: `0000000${n}-0000-4000-8000-000000000000`, key, label: null, hidden: false, href: null, ...over }; };
const group = (key: string | null, items: SiteRow[], over: Partial<SiteRow> = {}): SiteGroupRow => ({ ...row(key, over), items });
const sideAsCode = (): SiteGroupRow[] => STUDIO_SIDE.map((g) => group(g.slug, g.items.map((i) => row(i.key))));
const keysOf = (f: ReturnType<typeof frameOf>): string[] => f.top.map((e) => (e.kind === 'menu' ? e.k : e.kind === 'research' ? 'rs' : `+${e.label}`));

describe('his top bar and utility links', () => {
  it('nothing stored is the code: his eight with Research between them, and the six links', () => {
    expect(keysOf(CODE_FRAME)).toEqual([...STUDIO_LEFT, 'rs', ...STUDIO_RIGHT]);
    expect(CODE_FRAME.top.flatMap((e) => (e.kind === 'menu' ? [e.label] : []))).toEqual([...STUDIO_LEFT, ...STUDIO_RIGHT].map((k) => STUDIO_TOP[k]?.n));
    expect(CODE_FRAME.utility.map((u) => u.label)).toEqual(UTILITY.map((u) => u.label));
  });

  it('a stored arrangement that matches the code draws the code', () => {
    expect(frameOf({ top: TOP_KEYS.map((k) => row(k)), utility: UTILITY.map((u) => row(u.k)), side: sideAsCode() })).toEqual(CODE_FRAME);
  });

  it('moves, renames and hides; an added link shows only with its page’s address; a code key nothing stored names is drawn at the end', () => {
    const top = ['con', 'abt', 'des', 'rs', 'gig', 'shop', 'mkt', 'com'].map((k) => row(k));
    const ab = top[1], de = top[2];
    if (ab === undefined || de === undefined) throw new Error('impossible: eight rows');
    ab.label = 'Who we are';
    de.hidden = true;
    top.push(row(null, { label: 'Lookbook', href: '/p/lookbook' }), row(null, { label: 'Unpublished' }));
    const f = frameOf({ top, utility: [], side: [] });
    // `mer` was never stored (new in the code, as far as this arrangement knows): it comes last.
    expect(keysOf(f)).toEqual(['con', 'abt', 'rs', 'gig', 'shop', 'mkt', 'com', '+Lookbook', 'mer']);
    expect(f.top.find((e) => e.kind === 'menu' && e.k === 'abt')).toEqual({ kind: 'menu', k: 'abt', label: 'Who we are' });
    expect(f.top.find((e) => e.kind === 'link')).toMatchObject({ label: 'Lookbook', href: '/p/lookbook' });
  });

  it('a stored key the code no longer has is not drawn', () => {
    expect(keysOf(frameOf({ top: [row('gone'), ...TOP_KEYS.map((k) => row(k))], utility: [], side: [] }))).toEqual(TOP_KEYS);
  });
});

describe('his side menu', () => {
  it('nothing stored is the code', () => {
    expect(arrangeSide(STUDIO_SIDE, null)).toEqual(STUDIO_SIDE);
    expect(arrangeSide(STUDIO_SIDE, { top: [], utility: [], side: sideAsCode() })).toEqual(STUDIO_SIDE);
  });

  it('a renamed group, a hidden item, an added group with a published item (no hub), and an empty group dropped', () => {
    const side = sideAsCode();
    const first = side[0], firstItem = side[0]?.items[0];
    if (first === undefined || firstItem === undefined) throw new Error('impossible: his side menu has groups');
    first.label = 'My work';
    firstItem.hidden = true;
    side.push(group(null, [row(null, { label: 'Press kit', href: '/p/press-kit' })], { label: 'Press' }));
    side.push(group(null, [row(null, { label: 'Draft only' })], { label: 'Empty' }));
    const out = arrangeSide(STUDIO_SIDE, { top: [], utility: [], side });
    expect(out[0]?.n).toBe('My work');
    expect(out[0]?.items.map((i) => i.key)).toEqual(STUDIO_SIDE[0]?.items.slice(1).map((i) => i.key));
    const press = out.find((g) => g.n === 'Press');
    expect(press).toMatchObject({ hub: false, items: [{ label: 'Press kit', href: '/p/press-kit' }] });
    expect(out.some((g) => g.n === 'Empty')).toBe(false);
  });

  it('an item the code gained since is drawn at the end of its own group', () => {
    const side = sideAsCode();
    const g = side[1];
    if (g === undefined) throw new Error('impossible');
    const dropped = g.items.shift();
    const out = arrangeSide(STUDIO_SIDE, { top: [], utility: [], side });
    expect(out[1]?.items.at(-1)?.key).toBe(dropped?.key);
  });
});

describe('a role’s own lists', () => {
  const site: SiteMenus = {
    top: [row('rs', { hidden: true }), row('shop', { label: 'Store' })],
    utility: [],
    side: [group('resources', [row('dh-articles', { hidden: true }), row('vendors', { label: 'Suppliers' })]), group('operations', [], { hidden: true })],
  };
  it('take the admin’s hides and renames by key, and nothing else', () => {
    const groups = applyToRoleGroups([
      { n: 'Resources', slug: 'resources', i: 'book', c: '', bg: '', cap: '', items: [
        { label: 'Articles', icon: 'arrow', caption: '', href: '/designer/articles', key: 'dh-articles' },
        { label: 'Tailor Network', icon: 'arrow', caption: '', href: '/vendors', key: 'vendors' },
      ] },
      { n: 'Operations', slug: 'operations', i: 'clip', c: '', bg: '', cap: '', items: [{ label: 'Reports', icon: 'arrow', caption: '', href: '/reports', key: 'report-library' }] },
    ], site);
    expect(groups.map((g) => [g.slug, g.items.map((i) => i.label)])).toEqual([['resources', ['Suppliers']]]);
    const bar: StudioBarItem[] = [{ kind: 'research' }, { kind: 'link', key: 'shop', label: 'Shop', href: '/shop', testid: 'x' }, { kind: 'link', key: 'notepad', label: 'Notepad', href: '/notes', testid: 'y' }];
    expect(applyToRoleBar(bar, site)).toEqual([{ kind: 'link', key: 'shop', label: 'Store', href: '/shop', testid: 'x' }, bar[2]]);
  });
});

describe('the API’s answer and the code’s catalogue', () => {
  it('refuses a shape that is not rows, so the code is drawn', () => {
    expect(asSiteMenus({ top: [{ key: 'abt' }], utility: [], side: [] })).toBeNull();
    expect(asSiteMenus({ top: [], utility: [], side: [{ id: 'x', key: 'my-space', label: null, hidden: false, href: null, items: [] }] })).not.toBeNull();
  });
  it('the catalogue names every code key once', () => {
    const c = codeCatalogue();
    const items = c.side.flatMap((g) => g.items);
    expect(new Set(items).size).toBe(items.length);
    expect(items.length).toBeGreaterThan(40);
    expect(c.top).toEqual([...TOP_KEYS]);
  });
});
