/**
 * COSTUME AI RESEARCH (preview36 layer 31: the button at the centre of the
 * menu). The design opens it as a panel under the menu; here, as with
 * Prepare a proposal, it is its own page, reached from the same place.
 *
 * Saved links and research notes are the team's tables, read here in full
 * (their routes are not paged); each that cannot be read is said to be unread
 * on the page and is not searched as though empty. The rest is kept in the
 * browser (components/ResearchDesk.tsx).
 */
import { PageShell } from '../../components/PageShell';
import { ResearchDesk, type ResearchNoteItem, type SavedLinkItem } from '../../components/ResearchDesk';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Research(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Costume AI <em>research</em></>;
  if (session === null) return <PageShell active="ai-research" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [links, notes] = await Promise.all([
    apiFetch<{ items: SavedLinkItem[] }>(session, '/v1/saved-articles').catch(() => null),
    apiFetch<{ items: ResearchNoteItem[] }>(session, '/v1/research-notes').catch(() => null),
  ]);
  return (
    <PageShell active="ai-research" title={title} crumb="Search everything you keep">
      <ResearchDesk
        orgId={session.orgId}
        savedLinks={links?.ok === true ? links.body.items : null}
        notes={notes?.ok === true ? notes.body.items : null}
      />
    </PageShell>
  );
}
