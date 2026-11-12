/**
 * A TECH PACK, PRINTED (A4): the chosen designs, the specification, who it is
 * assigned to, and — when a character is chosen — that character's stored
 * measurements. A draft says so across the top. Found by id, never by position.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../../app/measurements/specs/[id]/print/PrintButtonClient';
import { PACK_PRIORITY, PACK_STATUS, type TechPack } from '../../../../../components/DesignerCreate';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../../lib/proxy';
import { MEASUREMENT_FIELDS, toDisplay, unitLabel, type MeasurementUnit } from '../../../../../lib/units';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tech pack — print' };

interface Sheet { name: string; measurements: (Record<string, number | string | null> & { preferredUnit: MeasurementUnit }) | null }

export default async function TechPackPrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this tech pack" />;
  const { id } = await params;
  let pack: TechPack | null = null;
  let sheet: Sheet | null = null;
  let orgName = 'Costume department';
  let demo = false;
  try {
    const [p, org] = await Promise.all([
      apiFetch<{ pack?: TechPack; sheet?: Sheet | null }>(session, `/v1/tech-packs/${encodeURIComponent(id)}`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (p.status === 404 || p.status === 400) return <main className="print-sheet"><p data-testid="tech-print-missing">No such tech pack in this organisation.</p></main>;
    if (!p.ok) throw new Error(String(p.status));
    pack = p.body.pack ?? null;
    sheet = p.body.sheet ?? null;
    if (org.ok && org.body !== null) orgName = org.body.name;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this tech pack" /></main>;
  }
  if (pack === null) return <main className="print-sheet"><p data-testid="tech-print-missing">No such tech pack in this organisation.</p></main>;
  const m = sheet?.measurements ?? null;
  const unit = m?.preferredUnit ?? 'cm';
  return (
    <main className="print-sheet" data-testid="tech-print" data-status={pack.status}>
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/designer/tech-packs" backLabel="Back to tech packs" /></div>
      <SamplePrintNote demo={demo} />
      {pack.status === 'draft' ? <p className="budget-voucher__stamp" data-testid="tech-print-stamp">DRAFT — NOT SENT</p> : null}
      <header className="print-sheet__header">
        <p className="print-sheet__org">{orgName}</p>
        <h1 className="print-sheet__title">Tech pack — {pack.title}</h1>
        <dl className="print-sheet__meta">
          <dt>Status</dt><dd>{PACK_STATUS[pack.status]}</dd>
          <dt>Priority</dt><dd>{PACK_PRIORITY[pack.priority]}</dd>
          <dt>Quantity</dt><dd>{pack.quantity}</dd>
          {pack.category === null ? null : <><dt>Category</dt><dd>{pack.category}</dd></>}
          {pack.fabricSpec === null ? null : <><dt>Fabric</dt><dd>{pack.fabricSpec}</dd></>}
          {pack.targetOn === null ? null : <><dt>Target date</dt><dd>{pack.targetOn}</dd></>}
          <dt>Assigned to</dt><dd>{pack.assignedName ?? 'Nobody yet'}</dd>
          <dt>Raised by</dt><dd>{pack.createdBy}</dd>
        </dl>
      </header>
      <section className="print-sheet__block">
        <h2 className="print-sheet__section-title">Designs ({pack.items.length})</h2>
        {pack.items.length === 0 ? <p className="print-sheet__unset">No designs chosen.</p> : (
          <ul className="dcreate__print-designs">
            {pack.items.map((i) => <li key={i.id}>{i.imageUrl === null ? null : <img src={i.imageUrl} alt={i.label} />}<span>{i.label}</span></li>)}
          </ul>
        )}
      </section>
      {pack.notes === null ? null : <section className="print-sheet__block"><h2 className="print-sheet__section-title">Notes</h2><p>{pack.notes}</p></section>}
      {pack.characterName === null ? null : (
        <section className="print-sheet__block" data-testid="tech-print-measurements">
          <h2 className="print-sheet__section-title">Measurements — {pack.characterName}</h2>
          {m === null ? <p className="print-sheet__unset">Never measured.</p> : (
            <table className="print-sheet__table">
              <tbody>
                {MEASUREMENT_FIELDS.map((f) => {
                  const v = m[f.key] as number | null;
                  return <tr key={f.key}><td>{f.label}</td><td className="print-sheet__value">{v === null ? '—' : `${toDisplay(v, unit, f.kind)} ${unitLabel(f.kind, unit)}`}</td></tr>;
                })}
              </tbody>
            </table>
          )}
        </section>
      )}
    </main>
  );
}
