/**
 * The four views of Sizes & Measurements, as links.
 *
 * The prototype's page has three tabs (Characters, Families, Analytics). The
 * garment specifications, which the sidebar used to open directly, are the
 * fourth, so nothing that was reachable before has lost its way in.
 *
 * Links rather than buttons: each view is its own route, so it can be
 * bookmarked, opened in a new tab and reached with the browser's back button.
 */
export type SizesView = 'characters' | 'families' | 'analytics' | 'specs';

const VIEWS: { key: SizesView; label: string; path: string }[] = [
  { key: 'characters', label: 'Characters', path: '/measurements' },
  { key: 'families', label: 'Families', path: '/measurements/families' },
  { key: 'analytics', label: 'Analytics', path: '/measurements/analytics' },
  { key: 'specs', label: 'Garment specifications', path: '/measurements/specs' },
];

export function SizesTabs({ active }: { active: SizesView }): React.ReactElement {
  return (
    <nav className="sizes-tabs no-print" aria-label="Sizes & Measurements views" data-testid="sizes-tabs">
      {VIEWS.map((view) => (
        <a
          key={view.key}
          className={`sizes-tabs__tab${view.key === active ? ' is-on' : ''}`}
          href={view.path}
          aria-current={view.key === active ? 'page' : undefined}
          data-testid="sizes-tab"
          data-tab={view.key}
        >
          {view.label}
        </a>
      ))}
    </nav>
  );
}
