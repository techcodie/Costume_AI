/**
 * ASK COSTUME AI (preview36's "Costume AI" helper), full page. The helper also
 * floats over every page (Update 5, Prompt 10b: components/CostumeAiHelper.tsx);
 * this is the same conversation with room to read it, reached from Help and
 * from each page's guide, which pass the page you came from as `?from=`.
 *
 * Your name and email come from your account, to start the email and the call
 * request with (components/AskDesk.tsx).
 */
import { AskDesk } from '../../components/AskDesk';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { guideFor } from '../../lib/ask';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Ask({ searchParams }: { searchParams: Promise<{ from?: string }> }): Promise<React.ReactElement> {
  const { from } = await searchParams;
  const session = await readSession();
  const title = <>Ask <em>Costume AI</em></>;
  if (session === null) return <PageShell active="ask" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  return (
    <PageShell active="ask" title={title} crumb="How do I…?">
      <AskDesk from={from !== undefined && guideFor(from) !== null ? from : null} me={who} />
    </PageShell>
  );
}
