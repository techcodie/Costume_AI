/**
 * A WEBSITE'S DEMO PAGE (0248): what "Book a demo" opens in that website's chat corner, in a tab of its own, on this
 * app's address — so the website builds nothing for it. The API answers it only while the website is published and
 * open (routes/assistant-share.ts), and says so otherwise.
 */
import type { Metadata } from 'next';

import { DemoPage } from '../../../../components/studio/DemoPage';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Book a demo', robots: { index: false, follow: false } };

const SITE = /^site_[0-9a-f]{32}$/;

export default async function WebsiteDemoPage({ params }: { params: Promise<{ siteId: string }> }): Promise<React.ReactElement> {
  const { siteId } = await params;
  if (!SITE.test(siteId)) return <main className="ad-page"><p className="ad-say" data-testid="demo-refused">There is no such website.</p></main>;
  return <DemoPage siteId={siteId} />;
}
