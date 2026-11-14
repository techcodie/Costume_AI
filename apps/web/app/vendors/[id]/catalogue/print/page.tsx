/**
 * A WORKSHOP'S CATALOGUE, PRINTED (A4) — the "Download catalogue PDF" of
 * preview25's Catalogue tab (Update 3, Prompt 3b): the workshop's name and
 * city, its categories and services, and every piece with its facts. Each row
 * appears only when somebody recorded it; nothing is filled in for the page.
 *
 * Like every print surface here it renders no navigation and refuses without a
 * password field when signed out (`NoSessionPrint`).
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../measurements/specs/[id]/print/PrintButtonClient';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../components/StatePanels';
import { money } from '../../../../../lib/money';
import { apiFetch, readSession } from '../../../../../lib/proxy';
import type { Catalogue } from '../../../../../lib/tailors';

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
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={`/vendors/${id}`} backLabel="Back to the catalogue" /></div>
      <SamplePrintNote demo={demo} />
      <header className="print-sheet__header">
        <p className="print-sheet__org">{data.vendor.city ?? 'Workshop'}</p>
        <h1 className="print-sheet__title">{data.vendor.name} — catalogue</h1>
        <dl className="print-sheet__meta">
          <dt>Pieces</dt><dd>{data.productCount}</dd>
          {data.categories.length === 0 ? null : <><dt>Categories</dt><dd>{data.categories.map((c) => c.tag).join(', ')}</dd></>}
          {data.services.length === 0 ? null : <><dt>Services</dt><dd>{data.services.join(', ')}</dd></>}
          {data.vendor.address === null ? null : <><dt>Address</dt><dd>{data.vendor.address}</dd></>}
        </dl>
      </header>
      {data.products.length === 0 ? <p className="print-sheet__unset">No pieces recorded.</p> : (
        <div className="tcat__print-grid">
          {data.products.map((p) => (
            <article key={p.id} className="tcat__print-card" data-testid="catalogue-print-piece">
              {p.imageUrl === null ? null : <img src={p.imageUrl} alt={p.title} />}
              <h2 className="print-sheet__section-title">{p.title}</h2>
              <dl className="print-sheet__facts">
                {p.category === null ? null : <><dt>Category</dt><dd>{p.category}</dd></>}
                {p.year === null ? null : <><dt>Year</dt><dd>{p.year}</dd></>}
                {p.madeFor === null && p.madeForName === null ? null : <><dt>Made for</dt><dd>{[p.madeFor, p.madeForName].filter((x) => x !== null).join(' · ')}</dd></>}
                {p.consumption === null ? null : <><dt>Consumption</dt><dd>{p.consumption}</dd></>}
                {p.costMinor === null || p.currency === null ? null : <><dt>Cost price</dt><dd className="print-sheet__value">{money(p.costMinor, p.currency)}</dd></>}
                {p.priceMinor === null || p.currency === null ? null : <><dt>Charged</dt><dd className="print-sheet__value">{money(p.priceMinor, p.currency)}</dd></>}
              </dl>
              {p.note === null ? null : <p className="print-sheet__note">{p.note}</p>}
            </article>
          ))}
        </div>
      )}
      <p className="print-sheet__footer">Pieces as recorded in this organisation&rsquo;s Tailor Network, by the people named on each.</p>
    </main>
  );
}
