/**
 * THE TEACHER'S MOVIE MERCHANDISE TABS (4 December 2026): Shop designs, My
 * selected movie merchandise, My movie merchandise library, Plan your movie
 * merchandise. Each is a page here; Shop designs is the catalogue CostumeAI
 * Studio publishes from sir's CMS (/merchandise/shop).
 *
 * A count is shown only where the page that passes it read one (his tabs carry
 * the picks and the library's size); never a number nobody counted.
 */
import Link from 'next/link';

import { StudioIcon } from '../studio/StudioIcon';
import { W } from '../site/Words';
import type { StudioIconName } from '../../lib/studio-icons';

export type MerchTab = 'shop' | 'selected' | 'library' | 'plan';
/* Each tab's name is a text of the Movie Merchandise page (Live editing); its other tabs' pages read the words it published
   (components/site/PublishedWords.tsx), so a tab is named the same on all four. */
const TABS: readonly { key: MerchTab; label: React.ReactElement; href: string; icon: StudioIconName }[] = [
  { key: 'shop', label: <W s="merchandise.tabs">Shop designs</W>, href: '/merchandise/shop', icon: 'tag' },
  { key: 'selected', label: <W s="merchandise.tabs">My selected movie merchandise</W>, href: '/merchandise/selected', icon: 'star' },
  { key: 'library', label: <W s="merchandise.tabs">My movie merchandise library</W>, href: '/merchandise/designs', icon: 'folder' },
  { key: 'plan', label: <W s="merchandise.tabs">Plan your movie merchandise</W>, href: '/merchandise', icon: 'list' },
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
