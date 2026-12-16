'use client';

/**
 * THE PAGE DESIGNER AND THE FORM EDITOR, ON A PAGE THE APP DRAWS (0228;
 * lib/site-words.ts DESIGNED_PAGES). Its CMS entry's sections are never shown
 * on the site, so editing them would change nothing a visitor sees. Its words
 * are changed in Live editing, on the page itself.
 */
import Link from 'next/link';

import { designedHref, type DesignedPage } from '../../lib/site-words';
import { Note } from './bits';
import { cx } from './format';

export function DesignedPageNote({ id, title, designed }: { id: string; title: string; designed: DesignedPage }): React.ReactElement {
  return (
    <div className={cx('card')} data-testid="designed-page-note">
      <Note>{designed.anchor === undefined
        ? `${title} is drawn in its own design at ${designed.path}, so it has no sections to edit here. Change its words in Live editing, on the page itself.`
        : `${title} is a section of ${designed.title}, at ${designedHref(designed)}, so it has no sections to edit here. Change its words in Live editing, on the page itself.`}</Note>
      <div className={cx('row')} style={{ gap: 8, marginTop: 10 }}>
        <Link className={cx('btn vi sm')} href={`/admin/live?page=${encodeURIComponent(id)}`} data-testid="designed-page-live">Open in Live editing</Link>
        <a className={cx('btn g sm')} href={designedHref(designed)} target="_blank" rel="noopener">Open the page</a>
      </div>
    </div>
  );
}
