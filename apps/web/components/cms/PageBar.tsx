/**
 * His `pgBar(t)`: above his landing pages, a way to the page editor for the
 * text and images visitors see there. The editor is another group's
 * (`/admin/pages/…`); this links to it by the page's title.
 */
import Link from 'next/link';

import { cx } from './format';
import { Icon } from './icons';

export function PageBar({ title }: { title: string }): React.ReactElement {
  return (
    <div className={cx('row')} style={{ marginBottom: 12, gap: 10, flexWrap: 'wrap' }} data-testid="cms-page-bar">
      <Link className={cx('btn vi')} href={`/admin/pages/open?title=${encodeURIComponent(title)}`} style={{ textDecoration: 'none', whiteSpace: 'normal' }} data-testid="cms-page-bar-edit">
        <Icon n="pen" s={13} /> Edit &quot;{title}&quot; page content
      </Link>
      <span className={cx('sub')}>Text and images visitors see on this page.</span>
    </div>
  );
}
