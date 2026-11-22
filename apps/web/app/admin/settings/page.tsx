/**
 * PLATFORM SETTINGS (D39) — for the platform's administrators. Update 5,
 * Prompt 12 puts the care details here: the two help addresses, the phone and
 * the hours (components/AdminCareSettings.tsx). Prompt 11 adds the company's
 * details and the policies to this page. Anyone else is told it is not theirs.
 */
import { AdminCareSettings } from '../../../components/AdminCareSettings';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Platform <em>settings</em></>;
  if (session === null) return <PageShell active="admin-settings" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="admin-settings" title={title} crumb="For the platform’s administrators">
      <AdminCareSettings />
    </PageShell>
  );
}
