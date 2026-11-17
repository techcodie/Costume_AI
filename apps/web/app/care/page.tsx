/**
 * CUSTOMER CARE (preview36's utility bar), reached from Help on every page and
 * from Plans' "Talk to us". The team's contact details are not set yet (D19);
 * your name and email start the drafts (components/CustomerCare.tsx).
 */
import { CustomerCare } from '../../components/CustomerCare';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Care(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Customer <em>care</em></>;
  if (session === null) return <PageShell active="care" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  return (
    <PageShell active="care" title={title} crumb="Help from the team">
      <CustomerCare me={who} />
    </PageShell>
  );
}
