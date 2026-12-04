/**
 * THE TEACHER'S MOVIE MERCHANDISE TABS (4 December 2026): Shop designs, My
 * selected movie merchandise, My movie merchandise library, Plan your movie
 * merchandise. Each is a page here; Shop designs, which needs the studio's own
 * catalogue, says Coming soon until it has one.
 *
 * A count is shown only where the page that passes it read one (his tabs carry
 * the picks and the library's size); never a number nobody counted.
 */
import Link from 'next/link';

import { StudioIcon } from '../studio/StudioIcon';
import type { StudioIconName } from '../../lib/studio-icons';

export type MerchTab = 'shop' | 'selected' | 'library' | 'plan';
const TABS: readonly { key: MerchTab; label: string; href: string; icon: StudioIconName }[] = [
  { key: 'shop', label: 'Shop designs', href: '/soon/merchandise-shop', icon: 'tag' },
  { key: 'selected', label: 'My selected movie merchandise', href: '/merchandise/selected', icon: 'star' },
  { key: 'library', label: 'My movie merchandise library', href: '/merchandise/designs', icon: 'folder' },
  { key: 'plan', label: 'Plan your movie merchandise', href: '/merchandise', icon: 'list' },
];

export function MerchTabs({ active, counts = {} }: { active: MerchTab; counts?: Partial<Record<MerchTab, number>> }): React.ReactElement {
  return (
    <nav className="sv-mm-tabs sv-merch-tabs" aria-label="Movie Merchandise" data-testid="merch-tabs">
      {TABS.map((t) => (
        <Link key={t.key} href={t.href} className={t.key === active ? 'sv-on' : undefined} aria-current={t.key === active ? 'page' : undefined}
          data-testid={`merch-tab-${t.key}`}>
          <StudioIcon n={t.icon} s={14} />{t.label}
          {counts[t.key] === undefined ? null : <em data-testid={`merch-tab-${t.key}-count`}>{counts[t.key]}</em>}
        </Link>
      ))}
    </nav>
  );
}
