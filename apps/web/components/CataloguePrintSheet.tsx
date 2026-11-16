/**
 * A WORKSHOP'S CATALOGUE, PRINTED (A4) — one sheet for both sides of the Tailor
 * Network (Update 3): a production's "Download catalogue PDF" on a workshop's
 * profile (Prompt 3b) and the workshop's own My Gallery print on its desk
 * (Prompt 4b). The workshop's name and city, its categories and services, and
 * every piece with its facts and who added it. Each row appears only when
 * somebody recorded it; nothing is filled in for the page.
 *
 * The page around it owns the session and the toolbar; this owns the paper.
 */
import { money } from '../lib/money';
import { pieceAuthor, type Catalogue } from '../lib/tailors';
import { SamplePrintNote } from './SamplePrintNote';

export function CataloguePrintSheet({ data, demo }: { data: Catalogue; demo: boolean }): React.ReactElement {
  return (
    <>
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
            <article key={p.id} className="tcat__print-card" data-testid="catalogue-print-piece" data-piece={p.id}>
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
              <p className="print-sheet__note" data-testid="catalogue-print-author">{pieceAuthor(p)}</p>
            </article>
          ))}
        </div>
      )}
      <p className="print-sheet__footer">Pieces as recorded in the Tailor Network, each with who added it.</p>
    </>
  );
}
