/** Send email, from a directory card or from My Space. As sir's prototype draws it. */
import { MailBuilder } from '../../../components/MailBuilder';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ ids?: string; from?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Send <em>email</em></>;
  if (session === null) return <PageShell active="vendors" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const { ids, from } = await searchParams;
  return (
    <PageShell active="send-emails" title={title} crumb="">
      <MailBuilder ids={(ids ?? '').split(',').filter(Boolean)} from={from === 'vendor' || from === 'own' ? from : 'client'} />
    </PageShell>
  );
}
