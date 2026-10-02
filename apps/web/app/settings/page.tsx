/**
 * SETTINGS. PROPOSAL — endpoint in `apps/api/src/routes/settings.ts`.
 *
 * This is the only sidebar item the approved prototype never designed: its link
 * fires `notify('Settings opened')` and nothing else. So this page was designed
 * rather than implemented, by enumerating what configuration ACTUALLY EXISTS
 * and refusing the rest — see `components/SettingsPanel.tsx` for the two
 * candidates that did not survive that check.
 */
import { DevBanner } from '../../components/DevBanner';
import { NoSession } from '../../components/StatePanels';
import { SettingsPanel } from '../../components/SettingsPanel';
import { Sidebar } from '../../components/Sidebar';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Settings(): Promise<React.ReactElement> {
  const session = await readSession();

  return (
    <div className="shell">
      <Sidebar active="settings" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">Set<em>tings</em></h1>
          <div className="page-head__crumb">
            {session === null ? 'NOT SIGNED IN' : 'WHAT IS CONFIGURED, AND WHAT IS NOT'}
          </div>
        </header>

        {session === null ? <NoSession /> : <SettingsPanel />}
      </main>
    </div>
  );
}
