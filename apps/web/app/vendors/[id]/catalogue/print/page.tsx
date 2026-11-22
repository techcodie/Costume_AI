/**
 * A WORKSHOP'S CATALOGUE, PRINTED (A4) — the "Download catalogue PDF" of
 * preview25's Catalogue tab (Update 3, Prompt 3b). The sheet itself is
 * `CataloguePrintSheet`, which the workshop's own desk prints too.
 *
 * Like every print surface here it renders no navigation and refuses without a
 * password field when signed out (`NoSessionPrint`).
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../measurements/specs/[id]/print/PrintButtonClient';
import { CataloguePrintSheet } from '../../../../../components/CataloguePrintSheet';
import { isDemoOrg, type CurrentOrg } from '../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../../lib/proxy';
import type { Catalogue } from '../../../../../lib/tailors';
import { hrefFor } from '../../../../../lib/entities';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Catalogue — print' };

export default async function CataloguePrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this catalogue" />;
  const { id } = await params;
  let data: Catalogue | null = null;
  let demo = false;
  try {
    const [cat, org] = await Promise.all([
      apiFetch<Catalogue>(session, `/v1/vendors/${encodeURIComponent(id)}/catalogue`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (cat.status === 404) return <main className="print-sheet"><p data-testid="catalogue-print-missing">That workshop is not in this organisation.</p></main>;
    if (!cat.ok) throw new Error(String(cat.status));
    data = cat.body;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this catalogue" /></main>;
  }
  return (
    <main className="print-sheet" data-testid="catalogue-print">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={hrefFor('vendor', id)} backLabel="Back to the catalogue" /></div>
      <CataloguePrintSheet data={data} demo={demo} />
    </main>
  );
}
