/**
 * SETTINGS. PROPOSAL — endpoint in `apps/api/src/routes/settings.ts`.
 *
 * This is the only sidebar item the approved prototype never designed: its link
 * fires `notify('Settings opened')` and nothing else. So this page was designed
 * rather than implemented, by enumerating what configuration ACTUALLY EXISTS
 * and refusing the rest — see `components/SettingsPanel.tsx` for the two
 * candidates that did not survive that check.
 *
 * UPDATE 5, PROMPT 16a (D57): for the studio's owners and admins this page is
 * the studio's control room (components/ControlRoom.tsx) — Overview, People,
 * Productions, Data, Connections, Branding and, for the owner, Close the
 * studio — above their own preferences. Everyone else sees only their own
 * preferences, as before. A platform administrator also finds the platform
 * console here.
 *
 * The plan and the role are two more read-only facts (Update 4, Phase 8):
 * there is no plan to choose, since none is priced or limits anything yet
 * (D14), and every account is the same kind (D17). The page says so beside
 * the way to Plans & pricing and to the roles.
 */
import Link from 'next/link';

import { ControlRoom, HandOverAccept } from '../../components/ControlRoom';
import { NoSession } from '../../components/StatePanels';
import { SettingsPanel } from '../../components/SettingsPanel';
import { SchoolFields } from '../../components/StudentsWorkspace';
import { MyPlaceAndKyc } from '../../components/MyPlaceAndKyc';
import { PageShell } from '../../components/PageShell';
import { apiFetch, readSession } from '../../lib/proxy';
import type { UsageAnswer } from '../../lib/plans';

export const dynamic = 'force-dynamic';

export default async function Settings({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; accept?: string | string[] }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const usage = session === null ? null : await apiFetch<UsageAnswer>(session, '/v1/usage').then((r) => (r.ok ? r.body : null)).catch(() => null);
  const me = session === null ? null : await apiFetch<{ role: string; orgName: string | null; isPlatformAdmin: boolean }>(session, '/v1/me').then((r) => (r.ok ? r.body : null)).catch(() => null);
  const controls = me !== null && (me.role === 'owner' || me.role === 'admin');
  const { tab, accept } = await searchParams;

  return (
    <PageShell
      active="settings"
      title={<>Set<em>tings</em></>}
      crumb={session === null ? 'Not signed in' : controls ? 'The studio’s control room, and your own preferences' : 'Your own preferences: what is configured, and what is not'}
    >
      {session === null ? <NoSession /> : (
        <>
          {me?.isPlatformAdmin === true ? (
            <p className="know__hint" data-testid="settings-console-link">You run the platform too: <Link href="/admin">the platform console</Link>.</p>
          ) : null}
          {typeof accept === 'string' && accept !== '' ? <HandOverAccept token={accept} /> : null}
          {controls ? <ControlRoom studio={me?.orgName ?? ''} role={me?.role ?? ''} initialTab={typeof tab === 'string' ? tab : null} /> : null}
          {controls ? <h2 className="iws__title" data-testid="settings-preferences">Your own preferences</h2> : null}
          <SettingsPanel />
          <SchoolFields />
          <MyPlaceAndKyc />
          <section className="plan__settings" aria-label="Plan" data-testid="settings-plan">
            <h3 className="iws__title">Plan</h3>
            <p data-testid="settings-plan-now">
              {usage === null ? 'Your plan could not be read.'
                : `${usage.plan.name}${usage.status === 'trialing' && usage.trialDaysLeft !== null ? ` — trial, ${usage.trialDaysLeft} ${usage.trialDaysLeft === 1 ? 'day' : 'days'} left` : ''}${usage.readOnly ? ' — read-only' : ''}.`}{' '}
              <Link href="/plans" data-testid="settings-plans-link">Plans &amp; pricing</Link> ·{' '}
              <Link href="/account/billing" data-testid="settings-billing-link">Billing</Link>
            </p>
          </section>
          <section className="plan__settings" aria-label="Your role" data-testid="settings-role">
            <h3 className="iws__title">Your role</h3>
            <p>
              Your account was made as one of the eight roles, and the sidebar shows what that role uses.{' '}
              <Link href="/account" data-testid="settings-account-link">Your account and answers</Link> ·{' '}
              <Link href="/roles" data-testid="settings-roles-link">Who uses Costume AI</Link>
            </p>
          </section>
        </>
      )}
    </PageShell>
  );
}
