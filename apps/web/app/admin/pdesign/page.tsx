/**
 * Sir's 14 December Page designer (components/cms/pages/PageDesigner.tsx), for
 * the page named by ?page=<id>.
 *
 * The designer's "Cards from the site" are chosen from the real published
 * Design Studio designs and merchandise, read exactly as those pages read
 * them, with this admin's session; with the card design saved in Profile cards.
 */
import Link from 'next/link';

import '../../cms-pdesign.css';

import { PageDesigner } from '../../../components/cms/pages/PageDesigner';
import { designerRecords } from '../../../lib/site-records';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }): Promise<React.ReactElement> {
  const { page } = await searchParams;
  const id = typeof page === 'string' ? page : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return (
      <div className="cms-card" data-testid="pd-none">
        <p style={{ margin: 0 }}>
          Choose the page to design: a site page from <Link href="/admin/menus?tab=pages">Menus and pages</Link>, or a lookbook,
          article or guide from <Link href="/admin/cpages">Content pages</Link>.
        </p>
      </div>
    );
  }
  return <PageDesigner key={id} pageId={id} records={await designerRecords()} />;
}
