/**
 * A site page's cards, in the design an admin saved for them in the CMS's
 * Profile cards (0216; lib/page-cards.ts). With no design this draws its
 * children and nothing else; with one, a wrapper that takes no box of its own
 * carries the design to app/page-cards.css.
 */
import '../../app/page-cards.css';

import type { CSSProperties, ReactNode } from 'react';

import { designAttrs, type CardPage, type PageCardDesign } from '../../lib/page-cards';

export function PageCards({ page, design, children }: { page: CardPage; design: PageCardDesign | null; children: ReactNode }): React.ReactElement {
  if (design === null) return <>{children}</>;
  const { style, data } = designAttrs(page, design);
  return <div className="pcd" style={style as CSSProperties} {...data} data-testid="page-cards">{children}</div>;
}
