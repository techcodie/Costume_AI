/**
 * SETTINGS. PROPOSAL — endpoint in `apps/api/src/routes/settings.ts`.
 *
 * This is the only sidebar item the approved prototype never designed: its link
 * fires `notify('Settings opened')` and nothing else. So this page was designed
 * rather than implemented, by enumerating what configuration ACTUALLY EXISTS
 * and refusing the rest — see `components/SettingsPanel.tsx` for the two
 * candidates that did not survive that check.
 *
 * The plan and the role are two more read-only facts (Update 4, Phase 8):
 * there is no plan to choose, since none is priced or limits anything yet
 * (D14), and every account is the same kind (D17). The page says so beside
 * the way to Plans & pricing and to the roles.
 */
import Link from 'next/link';

import { NoSession } from '../../components/StatePanels';
import { SettingsPanel } from '../../components/SettingsPanel';
import { SchoolFields } from '../../components/StudentsWorkspace';
import { PageShell } from '../../components/PageShell';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Settings(): Promise<React.ReactElement> {
  const session = await readSession();

  return (
    <PageShell
      active="settings"
      title={<>Set<em>tings</em></>}
      crumb={session === null ? 'Not signed in' : 'What is configured, and what is not'}
    >
      {session === null ? <NoSession /> : (
        <>
          <SettingsPanel />
          <SchoolFields />
          <section className="plan__settings" aria-label="Plan" data-testid="settings-plan">
            <h3 className="iws__title">Plan</h3>
            <p>
              None to choose yet: Costume AI is in preview, so nothing is charged and nothing is limited, and the plans are not priced (D14).{' '}
              <Link href="/plans" data-testid="settings-plans-link">Plans &amp; pricing</Link>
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
