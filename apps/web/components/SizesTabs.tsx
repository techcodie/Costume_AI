/**
 * The header of every Sizes & Measurements page: what the section is, the
 * actions of the tab on screen, and the four views as links.
 *
 * Laid out as the approved prototype lays it out — a line of description with
 * the actions to its right, then a segmented tab bar with a count beside each
 * view. The counts are the API's (how many characters, how many families);
 * where a page could not read one, the chip is left off rather than guessed.
 *
 * Links rather than buttons: each view is its own route, so it can be
 * bookmarked, opened in a new tab and reached with the browser's back button.
 * The garment specifications are the fourth view, so nothing that was reachable
 * before has lost its way in.
 *
 * No hooks: the same component renders inside server pages and inside the
 * Characters tab's client component.
 */
export type SizesView = 'characters' | 'families' | 'analytics' | 'specs';

export interface SizesCounts {
  characters?: number | null;
  families?: number | null;
}

const VIEWS: { key: SizesView; label: string; path: string; count?: keyof SizesCounts }[] = [
  { key: 'characters', label: 'Characters', path: '/measurements', count: 'characters' },
  { key: 'families', label: 'Families', path: '/measurements/families', count: 'families' },
  { key: 'analytics', label: 'Analytics', path: '/measurements/analytics' },
  { key: 'specs', label: 'Garment specifications', path: '/measurements/specs' },
];

export function SizesTabs({ active, counts = {} }: {
  active: SizesView;
  counts?: SizesCounts;
}): React.ReactElement {
  return (
    <nav className="sizes-tabs no-print" aria-label="Sizes & Measurements views" data-testid="sizes-tabs">
      {VIEWS.map((view) => {
        const count = view.count === undefined ? undefined : counts[view.count];
        return (
          <a
            key={view.key}
            className={`sizes-tabs__tab${view.key === active ? ' is-on' : ''}`}
            href={view.path}
            aria-current={view.key === active ? 'page' : undefined}
            data-testid="sizes-tab"
            data-tab={view.key}
          >
            {view.label}
            {typeof count === 'number' ? (
              <span className="sizes-tabs__count" data-testid="sizes-tab-count">{count}</span>
            ) : null}
          </a>
        );
      })}
    </nav>
  );
}

/** The section head (preview36's title, pill and line), the tab's own actions, then the tabs. */
export function SizesHeader({ active, counts, actions = null }: {
  active: SizesView;
  counts?: SizesCounts;
  actions?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="sizes-head">
      <div className="sizes-head__row">
        {/* preview36's section head: "Sizes & Measurements" with its library pill, and one line under it. */}
        <div className="sizes-head__text">
          <h2 className="sizes-head__title">Sizes &amp; Measurements <span className="sizes-head__chip">Production library</span></h2>
          <p className="sizes-head__lead">
            Character measurements, families of actors and size analytics — every figure from what
            your team measured.
          </p>
        </div>
        {actions === null ? null : <div className="sizes-head__actions">{actions}</div>}
      </div>
      <SizesTabs active={active} counts={counts} />
    </div>
  );
}
