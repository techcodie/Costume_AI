/**
 * THE TEACHER'S STUDIO TABS (26 and 27 November 2026): "Made to measure",
 * "Moodboards", "Community" and "Measurement library", each its own page. The
 * tab of the page you are on is lit and says so to a screen reader.
 */
import Link from 'next/link';

export type StudioTab = 'mtm' | 'mood' | 'community' | 'library';

export function StudioTabs({ current }: { current: StudioTab }): React.ReactElement {
  const tabs = [
    { key: 'mtm', label: 'Made to measure', href: '/designer/made-to-measure' },
    { key: 'mood', label: 'Moodboards', href: '/designer/moodboards' },
    { key: 'community', label: 'Community', href: '/graphic-designers' },
    { key: 'library', label: 'Measurement library', href: '/designer/measurements' },
  ] as const;
  return (
    <nav className="mtm__mods" aria-label="Studio" data-testid="mtm-mods">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={`mtm__mod${current === t.key ? ' is-on' : ''}`} aria-current={current === t.key ? 'page' : undefined}
          data-testid={`mtm-mod-${t.key}`}>{t.label}</Link>
      ))}
    </nav>
  );
}
