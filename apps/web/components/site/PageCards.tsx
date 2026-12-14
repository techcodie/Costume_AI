/**
 * A site page's cards, in the design an admin saved for them in the CMS's
 * Profile cards (0216; lib/page-cards.ts). With no design this draws its
 * children and nothing else; with one, a wrapper that takes no box of its own
 * carries the design to app/page-cards.css.
 *
 * His Sections (0218) are drawn by the cards themselves (CardSections.tsx):
 * where the design moves, hides, styles or adds a band, the wrapper says so
 * (`data-pcd-sec`) and hands the sections to every card inside it. `edit` is
 * the CMS's "Sections" view, and only the CMS passes it.
 */
import '../../app/page-cards.css';

import type { CSSProperties, ReactNode } from 'react';

import { designAttrs, resolveSections, type CardPage, type PageCardDesign } from '../../lib/page-cards';
import { CardSectionsProvider, type SectionEdit } from './CardSections';

export function PageCards({ page, design, edit, children }: { page: CardPage; design: PageCardDesign | null; edit?: SectionEdit; children: ReactNode }): React.ReactElement {
  if (design === null) return <>{children}</>;
  const { style, data } = designAttrs(page, design);
  const sections = edit !== undefined || resolveSections(page, design.sec).changed;
  return (
    <div className="pcd" style={style as CSSProperties} {...data} data-pcd-sec={sections ? (edit !== undefined ? 'edit' : 'on') : undefined} data-testid="page-cards">
      {sections ? <CardSectionsProvider page={page} sec={design.sec} edit={edit}>{children}</CardSectionsProvider> : children}
    </div>
  );
}
