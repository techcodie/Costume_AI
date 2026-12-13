/**
 * A PUBLISHED CMS PAGE ON THE SITE (0169): his sections, in his page editor's
 * preview look (components/site/CmsBlocks.tsx), at /p/<address> and in place
 * of a coded page that it stands for (lib/site-blocks.ts CODED_PAGE_OF).
 *
 * Since 0217 the page carries his designer's Look and feel (an accent, a
 * background, a font) as variables on the page, and its grids of records are
 * read here with the visitor's own session (lib/site-records.ts). A page nobody
 * styled, with no grid, is drawn as before and reads nothing more.
 */
import type { CSSProperties } from 'react';

import { themeStyle, type SitePage } from '../../lib/site-blocks';
import { siteRecords } from '../../lib/site-records';
import { cx } from '../cms/format';
import { CmsBlocks, keyedByPlace } from './CmsBlocks';

export async function CmsPageView({ page }: { page: SitePage }): Promise<React.ReactElement> {
  const records = await siteRecords(page.blocks, `/p/${page.slug}`);
  return (
    <article className={cx('site page')} data-testid="cms-page" data-page={page.slug}>
      <div className={cx('pepv')} data-look="" style={themeStyle(page.theme) as CSSProperties}>
        <CmsBlocks blocks={keyedByPlace(page.blocks)} site records={records} />
      </div>
    </article>
  );
}
