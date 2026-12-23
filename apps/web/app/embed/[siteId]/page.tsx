/**
 * A WEBSITE'S CHAT CORNER (0242; sir's RAG blueprint §11): what public/embed.js shows in a frame on that website's
 * pages. The app's own corner, answering from the website's published version and its own library.
 *
 * The address carries the website's public id, the path of the website's page the visitor is on (`path`, for the
 * page opening), and that page's origin (`host`, the only window the corner talks to). Who may frame this page is
 * middleware.ts's: the website's own origins, and nobody else.
 */
import type { Metadata } from 'next';

import { EmbedCorner } from '../../../components/studio/EmbedCorner';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Chat', robots: { index: false, follow: false } };

const SITE = /^site_[0-9a-f]{32}$/;

export default async function EmbedPage({ params, searchParams }: {
  params: Promise<{ siteId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const { siteId } = await params;
  const q = await searchParams;
  const path = typeof q['path'] === 'string' && q['path'].startsWith('/') && q['path'].length <= 2000 ? q['path'] : '/';
  const host = typeof q['host'] === 'string' ? q['host'] : null;
  if (!SITE.test(siteId)) {
    return <div className="sv-root sv-embed"><p className="sv-embed-say" data-testid="embed-refused">There is no such website.</p></div>;
  }
  return <EmbedCorner siteId={siteId} path={path} host={host} />;
}
