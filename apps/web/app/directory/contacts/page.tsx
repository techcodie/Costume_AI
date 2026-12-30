/** My Contacts. As sir's prototype draws it, under Resources. */
import { ContactBook } from '../../../components/ContactBook';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>My <em>Contacts</em></>;
  if (session === null) return <PageShell active="vendors" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="directory-contacts" title={title} crumb="">
      <ContactBook />
    </PageShell>
  );
}
