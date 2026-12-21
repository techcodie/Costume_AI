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
 *
 * The table's name and descriptor are texts of the page they title (section
 * `head.title`, components/site/Words.tsx): on a page whose words are typed over
 * in Live editing (Plans and pricing, Tailor Network…) they are typed over too,
 * and every page drawn with those words reads what was published. Anywhere else
 * a text is its words and nothing more, so the title is exactly what it was.
 */
import { usePathname } from 'next/navigation';

import { textOfNode } from '../lib/node-text';
import { titleFor } from '../lib/page-titles';
import { W } from './site/Words';

export function PageTitles({ title, purpose, persona, compact }: {
  /** The page's own title, used where the table has none. */
  title: React.ReactNode;
  purpose?: string;
  persona: string | null;
  /** Sir's 7 December head line: the title in his serif, then "group · descriptor" in his mono (lib/studio.ts's group),
      then the page's crumb. */
  compact?: { group: string | null; crumb?: React.ReactNode };
}): React.ReactElement {
  const pathname = usePathname();
  const own = titleFor(pathname ?? '', persona);
  if (compact !== undefined) {
    const said = own?.descriptor ?? purpose;
    const sub = [compact.group, said].filter((x): x is string => x !== null && x !== undefined && x !== '').join(' · ');
    const group = compact.group ?? '';
    /* A title over 16 characters takes a phone's whole row, with Guide and Close together on the row under it; a
       shorter one wraps beside them (studio-app.css). Measured on the picture tour, 21 December 2026: beside the two
       buttons a title has about 119px at 390, so a workshop's long name stood seven lines tall in it. */
    const long = (own === null ? textOfNode(title) : own.name).length > 16;
    return (
      <>
        <h1 className="sv-sp-title page-head__title" data-title={own === null ? 'own' : 'preview36'} data-long={long ? 'true' : undefined}>{own === null ? title : <W s="head.title">{own.name}</W>}</h1>
        {sub === '' ? null : (
          <span className="sv-ms-sub" data-testid="page-purpose">
            {own === null || own.descriptor === '' ? sub : <>{group === '' ? '' : `${group} · `}<W s="head.title">{own.descriptor}</W></>}
          </span>
        )}
        {/* A crumb that repeats the line before it is left out: /roles printed "Eight roles, and where each starts"
            twice side by side (the UI sweep, 9 December 2026). The span stays, empty, and the head hides it. */}
        <span className="sv-ms-sub page-head__crumb">{compact.crumb === said || compact.crumb === sub ? null : compact.crumb}</span>
      </>
    );
  }
  return (
    <>
      <h1 className="page-head__title" data-title={own === null ? 'own' : 'preview36'}>
        {own === null ? title : <><W s="head.title">{own.name}</W> · <em><W s="head.title">{own.descriptor}</W></em></>}
      </h1>
      {own !== null || purpose === undefined ? null : (
        <p className="pageshell__purpose" data-testid="page-purpose">{purpose}</p>
      )}
    </>
  );
}
