/** Designer Home — Closet: reference pieces, with a photo or a line drawing. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { LibraryGrid } from '../../../components/LibraryGrid';

export const dynamic = 'force-dynamic';

const CATEGORIES = [
  { value: 'outerwear', label: 'Outerwear' }, { value: 'top', label: 'Tops' }, { value: 'bottom', label: 'Bottoms' },
  { value: 'dress', label: 'Dresses' }, { value: 'footwear', label: 'Footwear' }, { value: 'accessory', label: 'Accessories' },
  { value: 'other', label: 'Other' },
] as const;

export default async function Closet(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="closet" title={<>Personal <em>Closet</em></>}>
      <section className="tprof__panel">
        <LibraryGrid listUrl="/api/closet" itemBase="/api/closet" noun="piece" image layout="grid" search testid="closet" exportName="closet.csv"
          filter={{ key: 'category', options: CATEGORIES }}
          empty={{ line: 'Pieces you keep for reference — your own or ones you have found — go here.', lineArt: 'coat' }}
          fields={[
            { key: 'title', label: 'Title', kind: 'text', required: true, max: 120 },
            { key: 'brand', label: 'Brand', kind: 'text', max: 120 },
            { key: 'year', label: 'Year', kind: 'int' },
            { key: 'category', label: 'Category', kind: 'enum', options: CATEGORIES },
          ]}
          metaKeys={['brand', 'year', 'category']} />
      </section>
    </DesignerFrame>
  );
}
