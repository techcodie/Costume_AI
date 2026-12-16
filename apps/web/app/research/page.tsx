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
import { W, WordsProvider } from '../../components/site/Words';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { readResearchRequest } from '../../lib/research-request';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

export default async function Research({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  const title = <><W s="costume-ai-research.title">Costume AI</W> <em><W s="costume-ai-research.title">research</W></em></>;
  if (session === null) return <PageShell active="ai-research" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  // The tray offers the pages this role can open; a failed read offers a designer's, which the API still guards.
  const [me, words] = await Promise.all([
    apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null),
    readPageWords('costume-ai-research', sp.words === 'edit'),
  ]);
  const persona = me !== null && me.ok ? me.body.persona ?? null : null;
  return (
    <WordsProvider page="costume-ai-research" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="ai-research" title={title} crumb="Search everything you keep">
      {/* `?q=` — a question asked in the top bar's Costume AI Research box, with what the box was given
          (its files, a YouTube link, the books, the web, the output asked for; lib/research-request.ts). */}
      <ResearchPanel mode="page" persona={persona} request={readResearchRequest(sp)} />
    </PageShell>
    </WordsProvider>
  );
}
