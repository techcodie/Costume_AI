/**
 * ONE OF THE TEACHER'S FIVE CONSULT US SERVICES: its request form.
 *
 * What it asks is the API's list (GET /v1/consult/services), the same list
 * that refuses a bad request; the kind of work is the app's own vocabulary;
 * the name and email start as the signed-in person's.
 */
import { notFound } from 'next/navigation';

import { ConsultForm } from '../../../components/consult/ConsultForm';
import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { consultMenuItem, isConsultKey, type ConsultServiceDef } from '../../../lib/consult';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function ConsultService({ params }: { params: Promise<{ service: string }> }): Promise<React.ReactElement> {
  const { service } = await params;
  if (!isConsultKey(service)) notFound();
  const label = consultMenuItem(service)?.label ?? 'Consult us';
  const title = <>Consult <em>us</em></>;
  const session = await readSession();
  if (session === null) return <PageShell active="consult-us" title={title} crumb={label}><NoSession /></PageShell>;
  const [services, types, me] = await Promise.all([
    apiFetch<{ services?: ConsultServiceDef[] }>(session, '/v1/consult/services').catch(() => null),
    apiFetch<{ contentTypes?: { key: string; label: string; enabled: boolean }[] }>(session, '/v1/content-types').catch(() => null),
    apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
  ]);
  const def = services !== null && services.ok ? services.body.services?.find((s) => s.key === service) : undefined;
  if (def === undefined) return <PageShell active="consult-us" title={title} crumb={label}><ApiUnreachable what="this service’s questions." /></PageShell>;
  const kinds = types !== null && types.ok ? (types.body.contentTypes ?? []).filter((t) => t.enabled).map((t) => ({ key: t.key, label: t.label })) : [];
  const who = me !== null && me.ok ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  return (
    <PageShell active="consult-us" title={title} crumb={label} item={label} bare keepCrumbs>
      <ConsultForm def={def} label={label} caption={consultMenuItem(service)?.caption ?? def.caption} kinds={kinds} me={who} />
    </PageShell>
  );
}
