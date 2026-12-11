/** Students workspace — Student registrations: the owner's and the named teacher's approval queue (0191). */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { RegistrationQueue } from '../../../components/students/RegistrationQueue';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="students" workspace="students" title={<>Student <em>Registrations</em></>} crumb={session === null ? 'Not signed in' : 'Approvals'}>
      {session === null ? <NoSession /> : <RegistrationQueue />}
    </PageShell>
  );
}
