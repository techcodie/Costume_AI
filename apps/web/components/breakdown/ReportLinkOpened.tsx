'use client';

/**
 * Tells the costume team that a director's link was opened (0233), from the
 * browser, once the document is on screen. The server rendering the page is
 * not proof of that: a chat app previewing the pasted link, or a mail scanner
 * checking it, fetches the page too, and the team reads "opened" as "the
 * director has seen it". Renders nothing. A report that fails changes nothing
 * on the page; the director's first decision counts as an opening anyway.
 */
import { useEffect } from 'react';

export function ReportLinkOpened({ action }: { action: string }): null {
  useEffect(() => {
    void fetch(action, { method: 'POST' }).catch(() => undefined);
  }, [action]);
  return null;
}
