/**
 * Designer House — AI Research, as preview36's `dw-research` draws it: the
 * working Costume AI Research (the same panel as the Menu bar's pill) and your
 * research notes, private to you (components/DesignerScreens.tsx). A question
 * from the Overview's "Ask Costume AI" bar arrives as `?q=` and is asked as
 * the panel opens.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ResearchNotes } from '../../../components/DesignerScreens';
import { PublishedWords } from '../../../components/site/PublishedWords';
import { apiFetch, readSession } from '../../../lib/proxy';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Research(
  { searchParams }: { searchParams: Promise<{ q?: string | string[] }> },
): Promise<React.ReactElement> {
  const q = (await searchParams).q;
  const question = typeof q === 'string' && q.trim() !== '' ? q.trim().slice(0, 300) : null;
  // The panel's tag tray offers the pages this role can open; a failed read offers a designer's, which the API still guards.
  const session = await readSession();
  const me = session === null ? null : await apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null);
  const persona = me !== null && me.ok ? me.body.persona ?? null : null;
  return (
    <DesignerFrame active="research" title={<>Designer <em>House</em></>}>
      {/* The Research panel is Costume AI Research's (/research): it reads the words that page published. */}
      <PublishedWords page="costume-ai-research">
        <ResearchNotes projects={await productionsForPickers()} persona={persona} question={question} />
      </PublishedWords>
    </DesignerFrame>
  );
}
