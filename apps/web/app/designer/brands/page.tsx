/** Designer Home — Brands you return to, with the productions each worked with. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { BrandsBoard } from '../../../components/DesignerScreens';
import { SectionTabs } from '../../../components/SectionTabs';
import { KNOWLEDGE_TABS } from '../../../lib/designer-nav';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Brands(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="brands" title={<>Favourite <em>Brands</em></>}>
      {/* preview36 layer 29: a tab of Articles & knowledge, as well as its own page. */}
      <SectionTabs tabs={KNOWLEDGE_TABS} active="brands" label="Articles & knowledge" testid="articles-tab" />
      <BrandsBoard projects={await productionsForPickers()} />
    </DesignerFrame>
  );
}
