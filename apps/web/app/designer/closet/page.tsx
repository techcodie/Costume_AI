/**
 * Designer Home — Closet: reference pieces, with a photo or a line drawing.
 *
 * AS PREVIEW36 DRAWS IT (My Library ▸ Closet, `dw-closet`; Menu bar pages,
 * 24 November 2026): "Personal Closet" with how many pieces are kept — the
 * real count, once read — and its one line; on the right the category select
 * ("All categories", with preview36's icons) and "+ Add Piece"; then the
 * pieces as tall cards, the category on the picture, the brand and year under
 * the title, and a dashed foot. preview36's foot says how often a piece was
 * "Used as ref"; nothing records that, so the foot holds who added the piece
 * and Delete instead. Search and Export CSV stay, in the head's controls.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { LibraryGrid } from '../../../components/LibraryGrid';

export const dynamic = 'force-dynamic';

/* preview36's select names the categories in the plural, each with its icon; "Other" is the app's own and has none. */
const CATEGORIES = [
  { value: 'outerwear', label: 'Outerwear', icon: '🧥' }, { value: 'top', label: 'Tops', icon: '👔' }, { value: 'bottom', label: 'Bottoms', icon: '👖' },
  { value: 'dress', label: 'Dresses', icon: '👗' }, { value: 'footwear', label: 'Footwear', icon: '👞' }, { value: 'accessory', label: 'Accessories', icon: '👜' },
  { value: 'other', label: 'Other' },
] as const;

/* …and a piece's own badge in the singular ("Outerwear", "Dress", "Top"). */
const ONE: Readonly<Record<string, string>> = {
  outerwear: 'Outerwear', top: 'Top', bottom: 'Bottom', dress: 'Dress', footwear: 'Footwear', accessory: 'Accessory', other: 'Other',
};

export default async function Closet(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="closet" title={<>Personal <em>Closet</em></>}>
      <LibraryGrid listUrl="/api/closet" itemBase="/api/closet" noun="piece" image layout="grid" search testid="closet" exportName="closet.csv"
        heading={{ title: 'Personal Closet', line: 'Your own wardrobe — used as personal reference and inspiration when styling characters.' }}
        filter={{ key: 'category', options: CATEGORIES, select: { all: 'All categories', label: 'Category' } }}
        badge={{ key: 'category', labels: ONE }}
        addLabel="+ Add Piece"
        empty={{ line: 'Pieces you keep for reference — your own or ones you have found — go here.', lineArt: 'coat' }}
        fields={[
          { key: 'title', label: 'Title', kind: 'text', required: true, max: 120 },
          { key: 'brand', label: 'Brand', kind: 'text', max: 120 },
          { key: 'year', label: 'Year', kind: 'int' },
          { key: 'category', label: 'Category', kind: 'enum', options: CATEGORIES },
        ]}
        metaKeys={['brand', 'year']} />
    </DesignerFrame>
  );
}
