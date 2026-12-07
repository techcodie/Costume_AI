/**
 * A PUBLISHED CMS PAGE ON THE SITE (0169): his sections, in his page editor's
 * preview look (components/site/CmsBlocks.tsx), at /p/<address> and in place
 * of a coded page that it stands for (lib/site-blocks.ts CODED_PAGE_OF).
 */
import type { SitePage } from '../../lib/site-blocks';
import { cx } from '../cms/format';
import { CmsBlocks, keyedByPlace } from './CmsBlocks';

export function CmsPageView({ page }: { page: SitePage }): React.ReactElement {
  return (
    <article className={cx('site page')} data-testid="cms-page" data-page={page.slug}>
      <div className={cx('pepv')}>
        <CmsBlocks blocks={keyedByPlace(page.blocks)} site />
      </div>
    </article>
  );
}
