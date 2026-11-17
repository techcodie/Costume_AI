/**
 * Designer Home — E-Commerce bookmarks: shops you buy from, each opened in a new
 * tab. A bookmark is a link a designer saved; nothing here claims anything about
 * the shop, and nothing is fetched from it.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { LibraryGrid } from '../../../components/LibraryGrid';
import { SectionTabs } from '../../../components/SectionTabs';
import { KNOWLEDGE_TABS } from '../../../lib/designer-nav';

export const dynamic = 'force-dynamic';

export default async function Shops(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="shops" title={<>E-Commerce <em>Bookmarks</em></>}>
      {/* preview36 layer 29: a tab of Articles & knowledge, as well as its own page. */}
      <SectionTabs tabs={KNOWLEDGE_TABS} active="ecom" label="Articles & knowledge" testid="articles-tab" />
      <section className="tprof__panel">
        <LibraryGrid listUrl="/api/shop-bookmarks" itemBase="/api/shop-bookmarks" noun="site" layout="list" monogram search linkKey="url"
          testid="shops" exportName="shop-bookmarks.csv"
          empty={{ line: 'Shops you buy fabric, trims or pieces from go here, one link each.', lineArt: 'garment' }}
          fields={[
            { key: 'name', label: 'Name', kind: 'text', required: true, max: 120 },
            { key: 'url', label: 'Link (https://)', kind: 'url', required: true, max: 500 },
            { key: 'description', label: 'What you buy there', kind: 'text', max: 500 },
            { key: 'tags', label: 'Tags, comma-separated', kind: 'tags' },
          ]}
          metaKeys={['description', 'tags']} />
      </section>
    </DesignerFrame>
  );
}
