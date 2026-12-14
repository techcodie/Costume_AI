/**
 * Sir's 14 December Live editing (components/cms/pages/LiveEditing.tsx), opened
 * on the page named by ?page=<id>, else on About us, else the first page. A
 * page's grids of cards are drawn from the records this admin reads.
 */
import '../../cms-live.css';

import { LiveEditing } from '../../../components/cms/pages/LiveEditing';
import { designerRecords } from '../../../lib/site-records';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }): Promise<React.ReactElement> {
  const { page } = await searchParams;
  const id = typeof page === 'string' && /^[0-9a-f-]{36}$/i.test(page) ? page : null;
  return <LiveEditing initialPage={id} records={await designerRecords()} />;
}
