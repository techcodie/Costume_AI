/**
 * A PERSON'S MEASUREMENT SHEET, PRINTED (A4) — a character from any production,
 * or an actor. Every value is the stored one with its unit; an unrecorded field
 * prints a dash, never a guess. This is the page "Share with tailor" links to.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { PrintButtonClient } from '../../../../app/measurements/specs/[id]/print/PrintButtonClient';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../lib/proxy';
import { MEASUREMENT_FIELDS, toDisplay, unitLabel, type MeasurementUnit } from '../../../../lib/units';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Measurements — print' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Sheet {
  kind: string; name: string; context: string;
  measurements: (Record<string, number | string | null> & { updatedAt: string; preferredUnit: MeasurementUnit }) | null;
}

export default async function SheetPrint({ searchParams }: { searchParams: Promise<{ character?: string; performer?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this measurement sheet" />;
  const q = await searchParams;
  const id = q.character ?? q.performer;
  if (id === undefined || !UUID.test(id) || (q.character !== undefined && q.performer !== undefined)) {
    return (
      <main className="print-sheet">
        <p data-testid="sheet-print-missing">Name one person: a character or an actor.</p>
        {/* Opened with nothing named (a bookmark, a typed address), the page offers the way to pick someone. */}
        <p><Link href="/designer/measurements">Open the measurement library</Link> and choose a person to print their sheet.</p>
      </main>
    );
  }
  let sheet: Sheet | null = null;
  let orgName = 'Costume department';
  let demo = false;
  try {
    const [s, org] = await Promise.all([
      apiFetch<{ sheet?: Sheet }>(session, `/v1/measurement-sheet?${q.character !== undefined ? 'character' : 'performer'}=${id}`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (s.status === 404) return <main className="print-sheet"><p data-testid="sheet-print-missing">No such person in this organisation.</p><p><Link href="/designer/measurements">Open the measurement library</Link></p></main>;
    if (!s.ok) throw new Error(String(s.status));
    sheet = s.body.sheet ?? null;
    if (org.ok && org.body !== null) orgName = org.body.name;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this measurement sheet" /></main>;
  }
  if (sheet === null) return <main className="print-sheet"><p data-testid="sheet-print-missing">No such person in this organisation.</p></main>;
  const m = sheet.measurements;
  const unit = m?.preferredUnit ?? 'cm';
  return (
    <main className="print-sheet" data-testid="sheet-print">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/designer/measurements" backLabel="Back to the Measurements Library" /></div>
      <SamplePrintNote demo={demo} />
      <header className="print-sheet__header">
        <p className="print-sheet__org">{orgName}</p>
        <h1 className="print-sheet__title">Measurements — {sheet.name}</h1>
        <dl className="print-sheet__meta">
          <dt>{sheet.kind === 'character' ? 'Character in' : 'Record'}</dt><dd>{sheet.context}</dd>
          <dt>Last updated</dt><dd>{m === null ? 'Never measured' : m.updatedAt.slice(0, 10)}</dd>
        </dl>
      </header>
      {m === null ? <p className="print-sheet__unset" data-testid="sheet-print-empty">Nothing has been measured for this person yet.</p> : (
        <table className="print-sheet__table print-sheet__block">
          <thead><tr><th scope="col">Measurement</th><th scope="col">Value</th></tr></thead>
          <tbody>
            {MEASUREMENT_FIELDS.map((f) => {
              const v = m[f.key] as number | null;
              return (
                <tr key={f.key} data-field={f.key}>
                  <td>{f.label}</td>
                  <td className="print-sheet__value">{v === null ? '—' : `${toDisplay(v, unit, f.kind)} ${unitLabel(f.kind, unit)}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="print-sheet__footer">A dash means not recorded. Values are as stored; nothing on this sheet is estimated.</p>
    </main>
  );
}
