/** One tailor request, open: its conversation and what it is about (preview25 `tdRequestView`; Update 3, Prompt 3b). */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { TailorRequestView } from '../../../components/TailorRequestView';
import { ConnectedLayout } from '../../../components/ConnectedPanel';
import { isUuid } from '../../../lib/entities';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function TailorRequestPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { id } = await params;
  return (
    <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>} crumb="One request and its conversation" item="Request">
      {session === null ? <NoSession /> : !isUuid(id) ? <TailorRequestView id={id} /> : (
        /* Update 5, Prompt 15b: the request's Connected rail. */
        <ConnectedLayout kind="tailor-request" id={id}><TailorRequestView id={id} /></ConnectedLayout>
      )}
    </PageShell>
  );
}
