/**
 * Sir's 14 December Content pages (components/cms/pages/ContentPages.tsx). The
 * records its previews draw in a grid are read as the designer reads them.
 */
import '../../cms-pdesign.css';

import { ContentPages } from '../../../components/cms/pages/ContentPages';
import { designerRecords } from '../../../lib/site-records';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return <ContentPages records={await designerRecords()} />;
}
