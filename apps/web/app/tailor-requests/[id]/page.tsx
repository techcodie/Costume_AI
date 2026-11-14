/** One tailor request, open: its conversation and what it is about (preview25 `tdRequestView`; Update 3, Prompt 3b). */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { TailorRequestView } from '../../../components/TailorRequestView';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function TailorRequestPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { id } = await params;
  return (
    <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>} crumb="One request and its conversation" item="Request">
      {session === null ? <NoSession /> : <TailorRequestView id={id} />}
    </PageShell>
  );
}
