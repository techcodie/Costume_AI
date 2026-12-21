/** /account — your name, your role's answers, your password and where you are signed in (Update 5, Prompt 6). */
import { AccountSettings } from '../../components/AccountSettings';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readRoles } from '../../lib/account-roles';
import { apiFetch, readSession } from '../../lib/proxy';

/* Home and Your account light "Who uses Costume AI" in the side menu (lib/nav.ts ROLE_ITEMS), and the breadcrumb named
   that page as their section, which neither is part of (the picture tour, 21 December 2026). Their section is Home. */
const HOME_SECTION = { name: 'Home', href: '/home' };

export const dynamic = 'force-dynamic';

export default async function Account(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="roles" section={HOME_SECTION} title="Your account" crumb="Not signed in"><NoSession /></PageShell>;
  const [me, roles] = await Promise.all([
    apiFetch<{ displayName: string | null; email: string; persona: string | null; answers: Record<string, string | string[]> }>(session, '/v1/me').catch(() => null),
    readRoles(),
  ]);
  if (me === null || !me.ok) return <PageShell active="roles" section={HOME_SECTION} title="Your account" crumb="Could not be read"><p role="alert" className="prj__note">Your account could not be read. Refresh to try again.</p></PageShell>;
  const role = roles?.find((r) => r.key === me.body.persona) ?? null;
  return (
    <PageShell active="roles" section={HOME_SECTION} title={<>Your <em>account</em></>} crumb={me.body.email}>
      <AccountSettings role={role} name={me.body.displayName ?? ''} email={me.body.email} answers={me.body.answers} />
    </PageShell>
  );
}
