/**
 * SETTINGS. PROPOSAL — endpoint in `apps/api/src/routes/settings.ts`.
 *
 * This is the only sidebar item the approved prototype never designed: its link
 * fires `notify('Settings opened')` and nothing else. So this page was designed
 * rather than implemented, by enumerating what configuration ACTUALLY EXISTS
 * and refusing the rest — see `components/SettingsPanel.tsx` for the two
 * candidates that did not survive that check.
 */
import { NoSession } from '../../components/StatePanels';
import { SettingsPanel } from '../../components/SettingsPanel';
import { SchoolFields } from '../../components/StudentsWorkspace';
import { AppearanceSetting } from '../../components/AppearanceSetting';
import { PageShell } from '../../components/PageShell';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Settings(): Promise<React.ReactElement> {
  const session = await readSession();

  return (
    <PageShell
      active="settings"
      title={<>Set<em>tings</em></>}
      crumb={session === null ? 'NOT SIGNED IN' : 'WHAT IS CONFIGURED, AND WHAT IS NOT'}
    >
      {session === null ? <NoSession /> : <><SettingsPanel /><AppearanceSetting /><SchoolFields /></>}
    </PageShell>
  );
}
