/** /account — your name, your role's answers, your password and where you are signed in (Update 5, Prompt 6). */
import { AccountSettings } from '../../components/AccountSettings';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readRoles } from '../../lib/account-roles';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Account(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="roles" title="Your account" crumb="Not signed in"><NoSession /></PageShell>;
  const [me, roles] = await Promise.all([
    apiFetch<{ displayName: string | null; email: string; persona: string | null; answers: Record<string, string | string[]> }>(session, '/v1/me').catch(() => null),
    readRoles(),
  ]);
  if (me === null || !me.ok) return <PageShell active="roles" title="Your account" crumb="Could not be read"><p role="alert" className="prj__note">Your account could not be read. Refresh to try again.</p></PageShell>;
  const role = roles?.find((r) => r.key === me.body.persona) ?? null;
  return (
    <PageShell active="roles" title={<>Your <em>account</em></>} crumb={me.body.email}>
      <AccountSettings role={role} name={me.body.displayName ?? ''} email={me.body.email} answers={me.body.answers} />
    </PageShell>
  );
}
