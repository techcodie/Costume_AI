/**
 * MOVIE MERCHANDISE, THE CATALOGUE — the products CostumeAI Studio has set
 * Live in sir's CMS, each drawn as the card his card editor made. His "Shop
 * designs" tab.
 *
 * Nothing here takes an order: no order desk or payment exists for
 * merchandise yet. A product's button goes to the team that makes
 * merchandise for films (Consult us, Manufacture movie merchandise), and the
 * page says so above the cards.
 */
import { CARD_FRAME, ContentCard, styleOf } from '../cms/cards';
import type { PublicMerch } from '../cms/content';
import { cx } from '../cms/format';

export function MerchCatalogue({ products }: { products: readonly PublicMerch[] }): React.ReactElement {
  if (products.length === 0) {
    return <p className="prj__note" data-testid="merch-catalogue-empty">CostumeAI Studio has no merchandise in its catalogue yet.</p>;
  }
  return (
    <>
      <p className="prj__note" data-testid="merch-catalogue-note">
        Orders are not taken online yet. A product’s button takes you to our team, who make merchandise for films.
      </p>
      <div className={cx('cgrid')} style={CARD_FRAME} data-testid="merch-catalogue">
        {products.map((p) => {
          const own = styleOf('merch', p.card).btn;
          return (
            <div key={p.id} data-testid="merch-product" data-product={p.id}>
              <ContentCard kind="merch" item={p} style={p.card} imgUrl={p.cardImgUrl ?? p.imgUrl}
                action={{ label: own !== '' && own !== 'View details' ? own : 'Ask us to make it', href: '/consult/merchandise', testId: 'merch-ask' }} />
            </div>
          );
        })}
      </div>
    </>
  );
}
