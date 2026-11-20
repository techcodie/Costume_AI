/** The cast's portal (preview36 `renderCast`): "Hello, <first name> — your projects", counts from the studio, a card per production. Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { CastPortal } from '../../../components/Portals';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const me = session === null ? null : await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  const first = me?.ok === true ? ((me.body.displayName ?? me.body.email).split(/\s+/)[0] ?? '') : '';
  return (
    <PageShell active="portal-cast" title={first === '' ? <>Your <em>projects</em></> : <>Hello, <em>{first}</em> — your projects</>} crumb="Your projects">
      <CastPortal />
    </PageShell>
  );
}
