/**
 * /invite/<token> — "<Inviter> invited you to <Production> as <role>" (Update
 * 5, Prompt 6). Signed out: sign up from it, with the invitation's role and
 * email. Signed in: accept it, and the session moves to that studio.
 */
import type { Metadata } from 'next';

import { AcceptInvitation } from '../../../components/AccountActions';
import { AccountForm } from '../../../components/AccountForm';
import { AccountPage } from '../../../components/AccountPage';
import { API_BASE } from '../../../lib/api';
import { readRoles } from '../../../lib/account-roles';
import { readSession } from '../../../lib/proxy';

export const metadata: Metadata = { title: 'Your invitation — Costume AI' };
export const dynamic = 'force-dynamic';

interface Invitation { inviter: string; organisation: string; production: string | null; email: string; persona: string; projectRole: string; expired: boolean; accepted: boolean }

export default async function Invite({ params }: { params: Promise<{ token: string }> }): Promise<React.ReactElement> {
  const { token } = await params;
  const [inv, roles, session] = await Promise.all([
    fetch(`${API_BASE}/v1/invitations/${encodeURIComponent(token)}`, { cache: 'no-store' }).then(async (r) => (r.ok ? await r.json() as Invitation : null)).catch(() => null),
    readRoles(),
    readSession(),
  ]);
  if (inv === null) return <AccountPage title="Your invitation"><p role="alert" data-testid="invite-unknown">This invitation link is not one we know. Ask for a new one.</p></AccountPage>;
  const role = roles?.find((r) => r.key === inv.persona)?.label ?? inv.persona;
  const where = inv.production ?? inv.organisation;
  const title = `${inv.inviter} invited you to ${where} as ${role}`;
  if (inv.accepted || inv.expired) {
    return <AccountPage title={title}><p role="alert" data-testid="invite-closed">{inv.accepted ? 'This invitation was already accepted. Sign in to continue.' : 'This invitation has expired. Ask for a new one.'}</p></AccountPage>;
  }
  if (session !== null) return <AccountPage title={title}><AcceptInvitation token={token} label={`Join ${where}`} /></AccountPage>;
  if (roles === null) return <AccountPage title={title}><p role="alert">The studio could not be reached. Refresh to try again.</p></AccountPage>;
  return (
    <AccountPage title={title}>
      <AccountForm roles={roles} tab="signup" persona={inv.persona} next="/home"
        invitation={{ token, persona: inv.persona, email: inv.email, inviter: inv.inviter, production: inv.production, organisation: inv.organisation }} />
    </AccountPage>
  );
}
