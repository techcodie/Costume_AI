/**
 * Designer Home — Research notes, private to their author, and preview36's
 * "AI Research": "Ask Costume AI Research" opens the same research panel as
 * the Menu bar's pill (components/DesignerScreens.tsx).
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ResearchNotes } from '../../../components/DesignerScreens';
import { apiFetch, readSession } from '../../../lib/proxy';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Research(): Promise<React.ReactElement> {
  // The panel's tag tray offers the pages this role can open; a failed read offers a designer's, which the API still guards.
  const session = await readSession();
  const me = session === null ? null : await apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null);
  const persona = me !== null && me.ok ? me.body.persona ?? null : null;
  return (
    <DesignerFrame active="research" title={<>Research <em>notes</em></>}>
      <ResearchNotes projects={await productionsForPickers()} persona={persona} />
    </DesignerFrame>
  );
}
