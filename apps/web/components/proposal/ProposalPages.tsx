'use client';

/**
 * THE EDITED PROPOSAL, PRINTED (sir's 7 December Send proposal, 0182).
 *
 * Once a designer has saved a document in the editor, the printed proposal —
 * and so the page the production house's link opens — is that document, page
 * for page, with its watermark. Each page is rebuilt from the allowlist
 * (lib/proposal-page.ts) before it is drawn, after the page has mounted:
 * DOMParser is the browser's, and a page drawn on the server unrebuilt would
 * be a page drawn unchecked.
 */
/* Sir's 7 December Send proposal: our glue for his frame and his stored pages, loaded wherever these are drawn. */
import '../../app/studio-s7-proposal.css';

import { useEffect, useState } from 'react';

import { cleanPage, type PageImage } from '../../lib/proposal-page';

export function ProposalPages({ pages, images, watermark }: { pages: readonly string[]; images: readonly PageImage[]; watermark: string | null }): React.ReactElement {
  const [drawn, setDrawn] = useState<string[] | null>(null);
  useEffect(() => {
    const byId = new Map(images.map((i) => [i.id, i]));
    setDrawn(pages.map((h) => cleanPage(h, 'display', byId)));
  }, [pages, images]);
  if (drawn === null) return <p className="prop__note" aria-live="polite">Reading the proposal…</p>;
  return (
    <div className="s7p-print" data-testid="proposal-edited" data-pages={drawn.length}>
      {drawn.map((html, i) => (
        // A page of a document has no identity but its number, and the list never reorders.
        <div
          key={`page-${i + 1}`}
          className="sv-pr-pg sv-pgc s7p-print-pg"
          data-page={i + 1}
          data-testid="proposal-edited-page"
          {...(watermark === null ? {} : { 'data-wm': watermark })}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ))}
    </div>
  );
}
