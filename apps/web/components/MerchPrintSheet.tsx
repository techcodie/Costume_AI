'use client';

/**
 * THE MERCHANDISE PLAN ON LETTERHEAD (preview36 layer 28 `mcDocHTML`): the
 * production house's name at the top, then every planned piece with its
 * picture, details, sizes, pieces, budget and review, and the totals.
 *
 * It prints what this browser keeps, and says so at the foot: a sheet that
 * leaves the building should not let anyone think it came from shared
 * records. Budgets are added only where a budget per piece was entered, and
 * the sheet says how many pieces have none.
 */
import { useEffect } from 'react';

import { MERCH_SIZES, PROJECT_COLLECTIONS, merchPieces, merchTotal, type MerchPlanItem } from '../lib/project-preview';
import { projectKey } from '../lib/preview-store';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewImage } from './Preview';

export function MerchPrintSheet({ projectId, title, houseName, typeLabel }: {
  projectId: string;
  title: string;
  houseName: string | null;
  typeLabel: string | null;
}): React.ReactElement {
  const { state, value: items } = usePreviewDoc<MerchPlanItem[]>(projectKey(projectId, PROJECT_COLLECTIONS.merch), []);
  useEffect(() => { document.title = `${title} — merchandise plan`; }, [title]);
  const pieces = items.reduce((n, m) => n + merchPieces(m), 0);
  const priced = items.map(merchTotal).filter((b): b is number => b !== null);
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <main className="print-sheet pvw__sheet" data-testid="merch-sheet">
      <div className="pvw__sheet-bar no-print">
        <button type="button" className="button button--primary" onClick={() => window.print()}>Print or save as PDF</button>
        <a className="button button--ghost" href={`/projects/${projectId}/merch`}>Back to the plan</a>
      </div>
      <header className="pvw__letterhead">
        <div>
          <strong>{houseName ?? 'No production house set'}</strong>
          <span>{typeLabel ?? ''}</span>
        </div>
        <div className="pvw__letterhead-r">
          <strong>Movie merchandise plan</strong>
          <span>{today}</span>
        </div>
      </header>
      <h1 className="pvw__sheet-title">{title}</h1>
      {state === 'loading' ? <p>Reading the plan kept in this browser…</p> : state === 'unavailable' ? (
        <p role="alert">This browser could not read the plan, so there is nothing to print.</p>
      ) : items.length === 0 ? <p>No merchandise planned yet.</p> : (
        <>
          <ol className="pvw__sheet-items">
            {items.map((m) => {
              const total = merchTotal(m);
              return (
                <li key={m.id} className="pvw__sheet-item">
                  <div className="pvw__sheet-img">
                    {m.imageFileId === '' ? <span>No picture</span> : <PreviewImage fileId={m.imageFileId} alt="" />}
                  </div>
                  <div>
                    <strong>{m.name || m.category || 'Unnamed piece'}</strong>
                    <p>{[m.category, m.forWhom].filter((x) => x !== '').join(' · ')}</p>
                    <table>
                      <tbody>
                        {m.colour === '' ? null : <tr><th scope="row">Colour</th><td>{m.colour}</td></tr>}
                        {m.graphics === '' ? null : <tr><th scope="row">Graphics</th><td>{m.graphics}</td></tr>}
                        {m.embroidery === '' ? null : <tr><th scope="row">Embroidery</th><td>{m.embroidery}</td></tr>}
                        <tr><th scope="row">Sizes</th><td>{MERCH_SIZES.filter((s) => (Number.parseInt(m.sizes[s], 10) || 0) > 0).map((s) => `${s} × ${m.sizes[s]}`).join(' · ') || '—'}</td></tr>
                        <tr><th scope="row">Pieces</th><td>{merchPieces(m)}</td></tr>
                        <tr><th scope="row">Budget</th><td>{total === null ? 'No budget per piece' : `₹${total.toLocaleString('en-IN')}`}</td></tr>
                        <tr><th scope="row">Review</th><td>{m.review}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="pvw__sheet-sum">
            {items.length} item{items.length === 1 ? '' : 's'} · {pieces} piece{pieces === 1 ? '' : 's'}
            {priced.length === 0 ? '' : ` · total budget ₹${priced.reduce((a, b) => a + b, 0).toLocaleString('en-IN')}`}
            {priced.length < items.length ? ` · ${items.length - priced.length} without a budget per piece, not in the total` : ''}
          </p>
        </>
      )}
      <footer className="pvw__sheet-foot">Printed from the plan kept in one browser; it is not yet in your team’s shared records.</footer>
    </main>
  );
}
