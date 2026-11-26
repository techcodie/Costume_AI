/**
 * THE TWO TABS OF THE TEACHER'S MADE TO MEASURE DESIGN (26 November 2026):
 * "Made to measure" and "Moodboards", each its own page (Design Studio's Made
 * to Measure and Pinterest Moodboard). The tab of the page you are on is lit
 * and says so to a screen reader.
 */
import Link from 'next/link';

export function StudioTabs({ current }: { current: 'mtm' | 'mood' }): React.ReactElement {
  const tabs = [
    { key: 'mtm', label: 'Made to measure', href: '/designer/made-to-measure' },
    { key: 'mood', label: 'Moodboards', href: '/designer/moodboards' },
  ] as const;
  return (
    <nav className="mtm__mods" aria-label="Made to measure and Moodboards" data-testid="mtm-mods">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={`mtm__mod${current === t.key ? ' is-on' : ''}`} aria-current={current === t.key ? 'page' : undefined}
          data-testid={`mtm-mod-${t.key}`}>{t.label}</Link>
      ))}
    </nav>
  );
}
