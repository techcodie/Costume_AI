/**
 * THE DESIGN STUDIO LIBRARY, AS USERS SEE IT — the designs CostumeAI Studio
 * publishes from sir's CMS (Design Studio library), each drawn as the card his
 * card editor made (components/cms/cards.tsx).
 *
 * A FREE design downloads its file; the API counts the download, which is the
 * figure his Downloads column and the card's meta line print. A PAID design
 * shows its price and says plainly that buying online is not open: no payment
 * gateway takes money for designs yet (a question kept for sir, docs/cms.md).
 */
import { CARD_FRAME, ContentCard, styleOf } from '../cms/cards';
import type { PublicDesign } from '../cms/content';
import { cx } from '../cms/format';

export function DesignLibrary({ designs }: { designs: readonly PublicDesign[] }): React.ReactElement {
  if (designs.length === 0) {
    return <p className="prj__note" data-testid="design-library-empty">CostumeAI Studio has not published a design here yet.</p>;
  }
  return (
    <div className={cx('cgrid')} style={CARD_FRAME} data-testid="design-library">
      {designs.map((d) => {
        const own = styleOf('ds', d.card).btn;
        const label = own !== '' && own !== 'View details' ? own : d.price > 0 ? 'Buy' : 'Download';
        const action = d.price > 0
          ? { label, disabled: true, testId: 'design-buy' }
          : d.img === null
            ? { label, disabled: true, testId: 'design-download' }
            : { label, href: `/api/design-library-file/${encodeURIComponent(d.id)}`, download: true, testId: 'design-download' };
        return (
          <div key={d.id} data-testid="design-card" data-design={d.id}>
            <ContentCard kind="ds" item={d} style={d.card} imgUrl={d.cardImgUrl ?? d.imgUrl} action={action}
              after={d.price > 0
                ? <p data-testid="design-not-for-sale">Buying online is not open yet.</p>
                : d.img === null ? <p>This design has no file to download yet.</p> : null} />
          </div>
        );
      })}
    </div>
  );
}
