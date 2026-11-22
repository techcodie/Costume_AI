/**
 * CUSTOMER CARE (preview36's care strip and popover, as a page), reached from
 * Help on every page, from Plans' "Talk to us", and from the care popover.
 * The team's addresses, hours and phone are platform settings (D19; Update 5,
 * Prompt 12): read through `GET /v1/care` when signed in, and through
 * `GET /v1/care/public` when not, so a person who cannot sign in can still
 * reach the team. Your name and email start the forms (components/CustomerCare.tsx).
 */
import { CustomerCare, ReachUs } from '../../components/CustomerCare';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { isCareContacts } from '../../lib/care';
import { readPublicCare } from '../../lib/care-server';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Care(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Customer <em>care</em></>;
  if (session === null) {
    const contacts = await readPublicCare();
    return (
      <PageShell active="care" title={title} crumb="Not signed in">
        <div className="care"><ReachUs contacts={contacts} /></div>
        <NoSession />
      </PageShell>
    );
  }
  const [me, care] = await Promise.all([
    apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
    apiFetch<{ contacts?: unknown }>(session, '/v1/care').catch(() => null),
  ]);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  const contacts = care?.ok === true && isCareContacts(care.body.contacts) ? care.body.contacts : null;
  return (
    <PageShell active="care" title={title} crumb="Help from the team">
      <CustomerCare me={who} contacts={contacts} />
    </PageShell>
  );
}
