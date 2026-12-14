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
 *
 * His per-part editing (0219): each part's look and switch become one rule
 * per part in a stylesheet inside the wrapper (`partsCss`, every value
 * checked before it gets there), and the parts' words and icons are handed to
 * every card inside it (CardParts.tsx). `parts` is the CMS stage, where a
 * click chooses a part; only the CMS passes it.
 */
import '../../app/page-cards.css';

import type { CSSProperties, ReactNode } from 'react';

import { designAttrs, hasPartContent, partsCss, resolveSections, type CardPage, type PageCardDesign } from '../../lib/page-cards';
import { CardPartsProvider, type PartEdit } from './CardParts';
import { CardSectionsProvider, type SectionEdit } from './CardSections';

export function PageCards({ page, design, edit, parts, children }: {
  page: CardPage; design: PageCardDesign | null; edit?: SectionEdit; parts?: PartEdit; children: ReactNode;
}): React.ReactElement {
  if (design === null) return <>{children}</>;
  const { style, data } = designAttrs(page, design);
  const sections = edit !== undefined || resolveSections(page, design.sec).changed;
  const css = partsCss(page, design, parts?.selected ?? null);
  let inner: ReactNode = children;
  if (sections) inner = <CardSectionsProvider page={page} sec={design.sec} edit={edit}>{inner}</CardSectionsProvider>;
  if (parts !== undefined || hasPartContent(design)) inner = <CardPartsProvider page={page} design={design} edit={parts}>{inner}</CardPartsProvider>;
  return (
    <div className="pcd" style={style as CSSProperties} {...data} data-pcd-sec={sections ? (edit !== undefined ? 'edit' : 'on') : undefined}
      data-pcd-parts={parts !== undefined ? 'edit' : undefined} data-testid="page-cards">
      {/* Generated from checked values only (a hex, a number in range, a listed font, a real part's key), so nothing typed reaches it. */}
      {css === '' ? null : <style data-testid="page-cards-parts" dangerouslySetInnerHTML={{ __html: css }} />}
      {inner}
    </div>
  );
}
