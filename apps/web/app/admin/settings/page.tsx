/**
 * PLATFORM SETTINGS (D39) — for the platform's administrators: the company's
 * GST details and the policies (Update 5, Prompt 11; components/AdminSettings.tsx)
 * and the care details — the two help addresses, the phone and the hours
 * (Prompt 12; components/AdminCareSettings.tsx). Anyone else is told it is not
 * theirs.
 */
import { AdminCareSettings } from '../../../components/AdminCareSettings';
import { AdminSettings } from '../../../components/AdminSettings';
import { AdminMenu } from '../../../components/admin/AdminMenu';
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
      <AdminMenu active="admin-settings">
        <AdminSettings />
        <AdminCareSettings />
      </AdminMenu>
    </PageShell>
  );
}
