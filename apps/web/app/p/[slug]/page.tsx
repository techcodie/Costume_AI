/**
 * EVERY PAGE OF SIR'S CMS, AT ITS OWN ADDRESS (0169): /p/<address> shows the
 * page once an admin publishes it (Menus and pages → Pages, or his page
 * editor), for anybody, signed in or not. A draft is not shown: the address
 * answers as a page that does not exist, because to a visitor it does not.
 *
 * Each showing counts one view (his Pages table's Views). The page is read
 * once per request, for its title and its body (lib/site-server.ts).
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable } from '../../../components/StatePanels';
import { CmsPageView } from '../../../components/site/CmsPageView';
import { readSitePage } from '../../../lib/site-server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const read = await readSitePage((await params).slug);
  if (read.state !== 'ok') return {};
  return { title: read.page.seo ?? `${read.page.title} | CostumeAI Studio`, ...(read.page.description === null ? {} : { description: read.page.description }) };
}

export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }): Promise<React.ReactElement> {
  const { slug } = await params;
  const read = await readSitePage(slug);
  if (read.state === 'none') notFound();
  if (read.state === 'unread') {
    return <PageShell active={`p-${slug}`} title="Page" crumb="Could not be read"><ApiUnreachable what="this page." /></PageShell>;
  }
  return (
    <PageShell active={`p-${slug}`} title={read.page.title} crumb={read.page.title} bare>
      <CmsPageView page={read.page} />
    </PageShell>
  );
}
