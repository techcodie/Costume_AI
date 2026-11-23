/**
 * TRAINING VIDEOS (D19, D39) — for the platform's administrators: upload,
 * order, publish (Update 5, Prompt 12; components/AdminTraining.tsx). Every
 * member watches the published ones from the care popover, the Library and
 * Customer care. Anyone else is told it is not theirs.
 */
import { AdminTraining } from '../../../components/AdminTraining';
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>Training</em> videos</>;
  if (session === null) return <PageShell active="admin-training" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="admin-training" title={title} crumb="Upload, order, publish">
      <AdminMenu active="admin-training"><AdminTraining /></AdminMenu>
    </PageShell>
  );
}
