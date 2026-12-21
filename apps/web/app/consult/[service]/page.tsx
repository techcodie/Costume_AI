/**
 * ONE OF THE TEACHER'S FIVE CONSULT US SERVICES.
 *
 * Sir's 10 December file draws four of them as their own pages: the design wizard, Prepare multiple scripts,
 * Implement AI services and Ask us more (a consulting call). Movie merchandise keeps the request form.
 *
 * What each asks is the API's list (GET /v1/consult/services), the same list that refuses a bad request; the
 * name and email start as the signed-in person's. Signed out, the page says what the service is and asks the
 * visitor to sign in: a request and a call are kept against a studio.
 */
import { notFound } from 'next/navigation';

import { AiServices } from '../../../components/consult/AiServices';
import { AskUsMore } from '../../../components/consult/AskUsMore';
import { ConsultForm } from '../../../components/consult/ConsultForm';
import { DesignWizard } from '../../../components/consult/DesignWizard';
import { ScriptsRequest } from '../../../components/consult/ScriptsRequest';
import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { readPublicCare } from '../../../lib/care-server';
import { consultMenuItem, isConsultKey, type ConsultServiceDef } from '../../../lib/consult';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function ConsultService({ params }: { params: Promise<{ service: string }> }): Promise<React.ReactElement> {
  const { service } = await params;
  if (!isConsultKey(service)) notFound();
  const label = consultMenuItem(service)?.label ?? 'Consult us';
  const caption = consultMenuItem(service)?.caption ?? '';
  const title = <>Consult <em>us</em></>;
  const session = await readSession();
  if (session === null) {
    return (
      <PageShell active="consult-us" title={title} crumb={label}>
        <div className="cu-root cu-svc" data-testid="consult-signed-out" data-service={service}>
          <div className="cu-w cu-f"><div className="cu-top"><div><small>Consult us</small><h2>{label}</h2><p>{caption}</p></div></div></div>
        </div>
        <NoSession />
      </PageShell>
    );
  }
  const [services, types, me, care] = await Promise.all([
    apiFetch<{ services?: ConsultServiceDef[] }>(session, '/v1/consult/services').catch(() => null),
    service === 'merchandise'
      ? apiFetch<{ contentTypes?: { key: string; label: string; enabled: boolean }[] }>(session, '/v1/content-types').catch(() => null)
      : Promise.resolve(null),
    apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
    service === 'ask' ? readPublicCare() : Promise.resolve(null),
  ]);
  const def = services !== null && services.ok ? services.body.services?.find((s) => s.key === service) : undefined;
  if (def === undefined) return <PageShell active="consult-us" title={title} crumb={label}><ApiUnreachable what="this service’s questions." /></PageShell>;
  const who = me !== null && me.ok ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  const page = ((): React.ReactElement => {
    switch (def.key) {
      case 'design': return <DesignWizard def={def} me={who} />;
      case 'scripts': return <ScriptsRequest def={def} me={who} />;
      case 'ai': return <AiServices def={def} me={who} />;
      case 'ask': return <AskUsMore me={who} phone={care?.phone ?? null} />;
      case 'merchandise': {
        const kinds = types !== null && types.ok ? (types.body.contentTypes ?? []).filter((t) => t.enabled).map((t) => ({ key: t.key, label: t.label })) : [];
        return <ConsultForm def={def} label={label} caption={caption === '' ? def.caption : caption} kinds={kinds} me={who} />;
      }
    }
  })();
  /* The name the service's own head draws, so the breadcrumb does not say it again. Ask us more heads its page
     "Book a consulting call", which is not its menu name, so its crumb stays. */
  const named = def.key === 'ask' ? undefined : def.key === 'merchandise' ? label : def.label;
  return <PageShell active="consult-us" title={title} crumb={label} item={label} bare keepCrumbs named={named}>{page}</PageShell>;
}
