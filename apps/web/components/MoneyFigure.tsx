/**
 * ══ A MONEY FIGURE THAT SAYS WHAT IT IS ══
 *
 * Every rupee and every dollar on `/costume`, `/budget` and the sign-off sheet
 * renders through this component, and the component refuses to render a
 * figure without its provenance:
 *
 *   `kind`      estimate · invoiced · difference · ceiling · api-spend
 *   `currency`  the rate card's ISO code for wardrobe money; `USD` for API spend
 *   `scope`     script (the wardrobe) or org (API spend has no script_id)
 *   `basis`     exact, or approx — and approx ALWAYS prints the exact figure
 *               beside it, so a rounded headline cannot stand alone
 *
 * All four are DATA ATTRIBUTES on the element as well as words on the screen,
 * which is what lets a test audit a whole page: every text node containing a
 * currency symbol must sit inside an element carrying `data-money`, and no
 * element may carry both symbols. A figure that bypasses this component is a
 * figure the audit catches.
 *
 * ── MONO, ALWAYS ──
 *
 * A money figure is a number a reader lines up against another; the headline
 * on `/costume` was serif while the rows beneath it were mono, so the two
 * could not be compared by eye. One face for every figure, whatever its size.
 *
 * ── TWO RENDERINGS OF ONE FACT, KEPT THE SAME ──
 *
 * The rounded headline carries no `aria-label` of its own: the exact figure
 * is a visible sibling, so a screen reader hears "about ₹6.7L, ₹6,72,750
 * exactly" — the same two facts a sighted reader sees, in the same order.
 */
import type React from 'react';

import {
  formatApiUsd, formatWardrobe, formatWardrobeApprox, type ApiUsd, type WardrobeMinor,
} from '../lib/money';

export type MoneyKind = 'estimate' | 'invoiced' | 'difference' | 'ceiling' | 'api-spend';

type Wardrobe = {
  minor: WardrobeMinor;
  currency: string;
  kind: Exclude<MoneyKind, 'api-spend'>;
  /** Exact by default. `approx` renders two significant figures AND the exact. */
  basis?: 'exact' | 'approx';
  /** 0 for an estimate priced from round rates; 2 on the audit trail. */
  fractionDigits?: 0 | 2;
};

type Spend = {
  usd: ApiUsd;
  kind: 'api-spend';
};

export function MoneyFigure(
  props: (Wardrobe | Spend) & { testid?: string; className?: string },
): React.ReactElement {
  const cls = props.className === undefined ? 'money' : `money ${props.className}`;
  if (props.kind === 'api-spend') {
    return (
      <span
        className={cls}
        data-testid={props.testid}
        data-money="api-spend"
        data-currency="USD"
        data-scope="org"
        data-basis="exact"
      >
        {formatApiUsd(props.usd)}
      </span>
    );
  }
  const { minor, currency, kind } = props;
  if (props.basis === 'approx') {
    const { approx, exact, rounded } = formatWardrobeApprox(minor, currency);
    return (
      <span
        className={`${cls} money--approx`}
        data-testid={props.testid}
        data-money={kind}
        data-currency={currency}
        data-scope="script"
        data-basis={rounded ? 'approx' : 'exact'}
        data-exact={String(minor)}
      >
        {rounded ? <span className="money__about" aria-hidden="true">≈</span> : null}
        {approx}
        {rounded ? (
          <span className="money__exact" data-testid={props.testid === undefined ? undefined : `${props.testid}-exact`}>
            {exact} exactly
          </span>
        ) : null}
      </span>
    );
  }
  return (
    <span
      className={cls}
      data-testid={props.testid}
      data-money={kind}
      data-currency={currency}
      data-scope="script"
      data-basis="exact"
      data-exact={String(minor)}
    >
      {formatWardrobe(minor, currency, props.fractionDigits ?? 0)}
    </span>
  );
}
