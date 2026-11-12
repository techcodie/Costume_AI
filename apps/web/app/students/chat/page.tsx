/** Students workspace — Chat: your conversations with per-person unread counts; polled, as the vendor thread is. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { Chat } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-chat" workspace="students" title={<><em>Chat</em></>} crumb={session === null ? 'NOT SIGNED IN' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <Chat />
      )}
    </PageShell>
  );
}
