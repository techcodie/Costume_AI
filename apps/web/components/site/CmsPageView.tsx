/**
 * A PUBLISHED CMS PAGE ON THE SITE (0169): his sections, in his page editor's
 * preview look (components/site/CmsBlocks.tsx), at /p/<address> and in place
 * of a coded page that it stands for (lib/site-blocks.ts CODED_PAGE_OF).
 *
 * Since 0217 the page carries his designer's Look and feel (an accent, a
 * background, a font) as variables on the page, and its grids of records are
 * read here with the visitor's own session (lib/site-records.ts). A page nobody
 * styled, with no grid, is drawn as before and reads nothing more.
 *
 * Sir's 14 December live editing: when the person reading is a CMS admin whose
 * role has Content — the API's answer to GET /v1/admin/cms/live/pages/:id with
 * their session, nothing decided here — the page is drawn by LivePage, which
 * adds "Edit this page". Everybody else is served exactly the page as before.
 */
import type { CSSProperties } from 'react';

import { apiFetch, readSession } from '../../lib/proxy';
import { themeStyle, type SitePage } from '../../lib/site-blocks';
import { siteRecords } from '../../lib/site-records';
import { cx } from '../cms/format';
import { CmsBlocks, keyedByPlace } from './CmsBlocks';
import { LivePage } from './LiveBlocks';

async function mayEditLive(id: string): Promise<boolean> {
  const session = await readSession();
  if (session === null) return false;
  const r = await apiFetch<unknown>(session, `/v1/admin/cms/live/pages/${encodeURIComponent(id)}`).catch(() => null);
  return r !== null && r.ok;
}

export async function CmsPageView({ page }: { page: SitePage }): Promise<React.ReactElement> {
  const [records, live] = await Promise.all([siteRecords(page.blocks, `/p/${page.slug}`), mayEditLive(page.id)]);
  return (
    <article className={cx('site page')} data-testid="cms-page" data-page={page.slug}>
      <div className={cx('pepv')} data-look="" style={themeStyle(page.theme) as CSSProperties}>
        {live ? <LivePage pageId={page.id} blocks={page.blocks} records={records} /> : <CmsBlocks blocks={keyedByPlace(page.blocks)} site records={records} />}
      </div>
    </article>
  );
}
