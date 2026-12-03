/**
 * COSTUME AI RESEARCH, AT FULL SIZE (preview36 layer 31: the button at the
 * centre of the menu). The Menu bar's pill opens the same panel under the
 * menu (Update 5, Prompt 13a); this page is its full-page form, for a link or
 * a reload.
 *
 * The search, the answer, the tag tray and Save & tag: components/ResearchPanel.tsx.
 */
import { PageShell } from '../../components/PageShell';
import { ResearchPanel } from '../../components/ResearchPanel';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { readResearchRequest } from '../../lib/research-request';

export const dynamic = 'force-dynamic';

export default async function Research({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Costume AI <em>research</em></>;
  if (session === null) return <PageShell active="ai-research" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  // The tray offers the pages this role can open; a failed read offers a designer's, which the API still guards.
  const me = await apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null);
  const persona = me !== null && me.ok ? me.body.persona ?? null : null;
  return (
    <PageShell active="ai-research" title={title} crumb="Search everything you keep">
      {/* `?q=` — a question asked in the top bar's Costume AI Research box, with what the box was given
          (its files, a YouTube link, the books, the web, the output asked for; lib/research-request.ts). */}
      <ResearchPanel mode="page" persona={persona} request={readResearchRequest(await searchParams)} />
    </PageShell>
  );
}
