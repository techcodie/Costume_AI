'use client';

/**
 * The sent proposal, printed for the production house it was sent to. The
 * studio's sheet (ProjectProposal's ProposalSheet) reads the production's live
 * records; the house reads the version kept at sending, so what it prints is
 * what it was sent. "Print or save as PDF" counts as the house's download
 * (0200). A picture whose file is gone is said, not dropped.
 */
import type { HouseProposalDoc } from '../../lib/house-proposal';
import { printCounted } from '../../lib/proposal-print';
import { ProposalPages } from './ProposalPages';

const longDate = (iso: string): string =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

export function HouseProposalSheet({ doc }: { doc: HouseProposalDoc }): React.ReactElement {
  const images = doc.images.flatMap((i) => (i.url === null ? [] : [{ id: i.id, url: i.url, label: i.label }]));
  // A picture whose file is gone, and a reference whose picture has left its board: both said, neither dropped.
  const gone = doc.images.filter((i) => i.url === null).length + doc.refsGone;
  const from = doc.studio ?? 'the studio';
  return (
    <main className="print-sheet pvw__sheet prop__sheet" data-testid="proposal-sheet" data-for="house" data-status={doc.status}>
      <div className="pvw__sheet-bar no-print">
        <button type="button" className="button button--primary" onClick={() => printCounted(doc.project.id)} data-testid="proposal-sheet-print">Print or save as PDF</button>
        <a className="button button--ghost" href={`/portal/house/${encodeURIComponent(doc.project.id)}`}>Back to the production</a>
      </div>
      {doc.body !== null ? (
        <ProposalPages pages={doc.body} images={images} watermark={doc.watermark} />
      ) : (
        <article className="prop__doc" data-testid="proposal-document">
          <section className="prop__cover" aria-label="Cover">
            <span className="prop__kicker">Costume design proposal</span>
            <h2 className="prop__title">{doc.title ?? doc.project.title}</h2>
            <dl className="prop__cover-meta">
              <div><dt>For</dt><dd>{doc.project.house ?? 'The production house'}</dd></div>
              <div><dt>From</dt><dd>{from}</dd></div>
              <div><dt>Sent</dt><dd>{longDate(doc.sentOn)}</dd></div>
            </dl>
          </section>
          {doc.intro === null ? null : <section className="prop__sec" aria-label="Note to the production house"><p className="prop__intro" data-testid="proposal-intro-text">{doc.intro}</p></section>}
          {doc.refs.length === 0 ? null : (
            <section className="prop__sec" aria-label="References">
              <h3 className="prop__kicker">References</h3>
              <ul className="prop__refs">
                {doc.refs.map((id) => {
                  const img = images.find((i) => i.id === id);
                  return img === undefined ? null : (
                    <li key={id} className="prop__ref" data-testid="proposal-ref" data-image={id}>
                      <img src={img.url} alt={img.label} />
                      <small>{img.label}</small>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section className="prop__sec" aria-label="Timeline">
            <h3 className="prop__kicker">Timeline</h3>
            {doc.timeline.length === 0 ? <p className="prop__note">No timeline was sent.</p> : (
              <ol className="prop__time">
                {doc.timeline.map((s, i) => (
                  // A sent timeline is a fixed list: its steps never reorder, and the house edits none of them.
                  <li key={`step-${i + 1}`} data-testid="proposal-step">
                    <b>{s.when === '' ? 'When to be set' : s.when}</b>
                    <span>{s.what}</span>
                    {s.detail === '' ? null : <small>{s.detail}</small>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </article>
      )}
      {gone === 0 ? null : (
        <p className="prop__note" data-testid="proposal-ref-missing">
          {gone} picture{gone === 1 ? ' it was sent with is' : 's it was sent with are'} no longer kept by the studio, so {gone === 1 ? 'it is' : 'they are'} not shown.
        </p>
      )}
      <p className="pvw__sheet-foot">
        The proposal as {from} sent it on {longDate(doc.sentOn)}
        {doc.status === 'sent' ? '.' : `; you ${doc.status} it.`}
        {doc.body === null ? ' It was sent from the production’s records; the designer’s full figures are in the studio’s own copy.' : ''}
      </p>
    </main>
  );
}
