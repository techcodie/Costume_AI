/**
 * The teacher's frame for the accounts his file does not draw. His side menu
 * and bar are a costume designer's; a tailor, a student, a production house
 * or an invited guest keeps its own items (lib/role-nav.ts) and gets them in
 * his cards and buttons, coloured from his own six pastels in turn.
 */
import type { MenuItem, NavGroup } from './nav';
import { STUDIO_PASTELS, STUDIO_SIDE, type StudioGroup } from './studio';
import type { StudioIconName } from './studio-icons';
import type { StudioBarItem } from '../components/studio/StudioShell';

const ICONS: Readonly<Record<string, StudioIconName>> = {
  'my-space': 'home', 'design-studio': 'pen', operations: 'clip', resources: 'book', inspiration: 'spark',
  workshop: 'scissors', learn: 'book', library: 'layers', 'my-work': 'image',
};

const slugOf = (g: NavGroup): string => g.slug ?? g.label.toLowerCase().replace(/[^a-z]+/g, '-');

export function toStudioGroups(groups: readonly NavGroup[]): StudioGroup[] {
  /* Settings is his side menu's footer, for everyone: a group's own Settings item would draw it twice. */
  const kept = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.key !== 'settings') }))
    .filter((g) => g.items.length > 0);
  return kept.map((g, gi) => {
    const slug = slugOf(g);
    const his = STUDIO_SIDE.find((s) => s.slug === slug);
    const pastel = STUDIO_PASTELS[gi % STUDIO_PASTELS.length] ?? { c: '#5f8a00', bg: '#e6f1ab', i: 'home' as const };
    return {
      n: g.label,
      slug,
      i: his?.i ?? ICONS[slug] ?? pastel.i,
      c: his?.c ?? pastel.c,
      bg: his?.bg ?? pastel.bg,
      cap: his?.cap ?? '',
      items: g.items.flatMap((i) => (i.href === undefined ? [] : [{ label: i.name, icon: 'arrow' as const, caption: '', href: i.href, key: i.key }])),
      /* A role's own group (a student's Learn, Library, My work) has no hub page of his: /studio/<slug> knows only his
         six, so its title linked to a 404 (the UI sweep, 9 December 2026). Its title is not a link, as for a CMS group. */
      ...(his === undefined ? { hub: false as const } : {}),
    };
  });
}

export function toStudioBar(menu: readonly MenuItem[]): StudioBarItem[] {
  return menu.map((m, x): StudioBarItem => {
    if (m.kind === 'research') return { kind: 'research' };
    if (m.kind === 'dropdown') {
      const pastel = STUDIO_PASTELS[x % STUDIO_PASTELS.length] ?? { c: '#6a2fd0', bg: '', i: 'book' as const };
      return {
        kind: 'menu',
        menu: {
          k: m.dropdown.key, n: m.dropdown.name, i: pastel.i, c: pastel.c, cap: '', home: m.dropdown.entries[0]?.href ?? '/',
          items: m.dropdown.entries.map((e) => ({ label: e.name, icon: 'arrow' as const, caption: '', href: e.href, key: e.key })),
        },
      };
    }
    return { kind: 'link', key: m.link.key, label: m.link.name, href: m.link.href, testid: m.link.testid };
  });
}
