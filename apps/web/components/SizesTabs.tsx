/**
 * THE SIZES & MEASUREMENTS TAB BAR — Characters, Families, Analytics, and
 * Garment specs — on every page of the section.
 *
 * Links, not ARIA tabs: each tab is its own URL (`/measurements?tab=…`, and
 * `/measurements/specs` for the specifications), so it can be bookmarked and
 * shared, and a `tablist` would promise arrow-key panel switching that a page
 * navigation does not do. The current one carries `aria-current="page"`.
 *
 * The teacher's reference design names the first three; Garment specs is the
 * surface this section already had, and keeps its own route.
 */
import Link from 'next/link';

export type SizesTab = 'characters' | 'families' | 'analytics' | 'specs';

const TABS: readonly { key: SizesTab; label: string; href: string }[] = [
  { key: 'characters', label: 'Characters', href: '/measurements' },
  { key: 'families', label: 'Families', href: '/measurements?tab=families' },
  { key: 'analytics', label: 'Analytics', href: '/measurements?tab=analytics' },
  { key: 'specs', label: 'Garment specs', href: '/measurements/specs' },
];

export function SizesTabs({ current, unitQuery = '' }: {
  current: SizesTab;
  /** `&unit=…` carried between the three measurement tabs, so the switch
   *  survives moving from Characters to Analytics. */
  unitQuery?: string;
}): React.ReactElement {
  return (
    <nav className="sizestabs" aria-label="Sizes & Measurements sections" data-testid="sizes-tabs">
      {TABS.map((t) => {
        const carry = t.key === 'specs' || unitQuery === ''
          ? t.href
          : `${t.href}${t.href.includes('?') ? '&' : '?'}${unitQuery}`;
        return (
          <Link
            key={t.key}
            href={carry}
            className={`sizestabs__tab${current === t.key ? ' is-active' : ''}`}
            aria-current={current === t.key ? 'page' : undefined}
            data-testid={`sizes-tab-${t.key}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
