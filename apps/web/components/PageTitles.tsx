'use client';

/**
 * A PAGE'S TITLE, IN PREVIEW36'S FORM (the look as preview36 draws it, 23–24
 * November 2026): "<name> · <descriptor>", the descriptor in the gold italic,
 * for every route lib/page-titles.ts lists; the page's own title everywhere
 * else (a page that shows one record keeps its record's name).
 *
 * Read from the route, so the server draws the same title the browser keeps:
 * `usePathname` answers during the server render too.
 *
 * The one line under the title (`lib/help.ts`'s purpose) shows only where the
 * page keeps its own title: preview36 has no such line, and its descriptor and
 * the page guide below say the same thing. The Help panel still carries it.
 */
import { usePathname } from 'next/navigation';

import { titleFor } from '../lib/page-titles';

export function PageTitles({ title, purpose, persona }: {
  /** The page's own title, used where the table has none. */
  title: React.ReactNode;
  purpose?: string;
  persona: string | null;
}): React.ReactElement {
  const pathname = usePathname();
  const own = titleFor(pathname ?? '', persona);
  return (
    <>
      <h1 className="page-head__title" data-title={own === null ? 'own' : 'preview36'}>
        {own === null ? title : <>{own.name} · <em>{own.descriptor}</em></>}
      </h1>
      {own !== null || purpose === undefined ? null : (
        <p className="pageshell__purpose" data-testid="page-purpose">{purpose}</p>
      )}
    </>
  );
}
