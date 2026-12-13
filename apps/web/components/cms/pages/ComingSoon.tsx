/**
 * SIR'S 14 DECEMBER INFLUENCERS GROUP, AS HIS "COMING SOON" CARDS (his `INF`, line ~1078): the menu is in place and
 * each page says what it will hold. Nothing on them is a figure, so nothing is read.
 */
import { cx } from '../format';
import { SOON, type SoonKey } from '../soon';

export function ComingSoonPage({ k }: { k: SoonKey }): React.ReactElement {
  const s = SOON[k];
  return (
    <div className={cx('card')} data-card data-testid={`soon-${k}`}>
      <div className={cx('cm-s')}>
        <span className={cx('chip ch-a')}>Coming soon</span>
        <h3>{s.title}</h3>
        <p className={cx('sub')} style={{ maxWidth: 460, margin: '0 auto' }}>{s.line} We will build this section next. The menu is in place so the structure is ready.</p>
        <div className={cx('cm-l')}>{s.items.map((i) => <div key={i}>{i}</div>)}</div>
      </div>
    </div>
  );
}
