/**
 * PRODUCTION NUMBERS — sir's 10 December block in the Costume workspace.
 *
 * Every figure is a count lib/production-numbers.ts names the source of. Our
 * own numbering carries the same "our numbering" the rest of the page uses;
 * the garments say they are the model's, as every garment on this page does.
 * Two of his figures are not drawn — a duration and an extras count — and the
 * block says why in one line instead of printing a number for either.
 *
 * A read that failed is said as UNKNOWN, never as zero.
 */
import type { CostumeView } from '../lib/api';
import { costumeNumbers, type ProductionFacts } from '../lib/production-numbers';

function Figure({ testid, value, label, source, state = 'counted' }: {
  testid: string;
  value: React.ReactNode;
  label: string;
  source: React.ReactNode;
  state?: 'counted' | 'unread' | 'reading' | 'none';
}): React.ReactElement {
  return (
    <div className="costume-numbers__figure" data-testid={testid} data-state={state}>
      <dt className="costume-numbers__label">{label}</dt>
      <dd className="costume-numbers__value">{value}</dd>
      <dd className="costume-numbers__source">{source}</dd>
    </div>
  );
}

export function ProductionNumbers({ facts, costumes }: {
  /** From the production summary; null when it could not be read. */
  facts: ProductionFacts | null;
  /**
   * The budget's costumes; `reading` while the workspace is still fetching
   * them, null when that read failed. Reading is not failing: the block says
   * which.
   */
  costumes: readonly CostumeView[] | 'reading' | null;
}): React.ReactElement {
  const counted = costumes === null || costumes === 'reading' ? null : costumeNumbers(costumes);
  const unread = 'could not be read — not none';
  const pending = costumes === 'reading' ? 'reading…' : unread;
  const pendingState = costumes === 'reading' ? 'reading' : 'unread';
  return (
    <section className="costume-numbers" data-testid="production-numbers" aria-labelledby="production-numbers-title">
      <h2 className="costume-numbers__title" id="production-numbers-title">Production numbers</h2>
      <dl className="costume-numbers__figures">
        {facts === null ? (
          <Figure testid="numbers-scenes" value="—" label="Scenes" source={unread} state="unread" />
        ) : (
          <Figure
            testid="numbers-scenes"
            value={<span data-value={facts.scenes}>{facts.scenes}</span>}
            label="Scenes"
            source={[
              'in the breakdown now',
              facts.added > 0 ? `${facts.added} added by you` : null,
              facts.omitted > 0 ? `${facts.omitted} omitted, not counted` : null,
            ].filter((x): x is string => x !== null).join(' · ')}
          />
        )}
        {facts === null ? (
          <Figure testid="numbers-pages" value="—" label="Pages" source={unread} state="unread" />
        ) : facts.pages === null ? (
          <Figure testid="numbers-pages" value="—" label="Pages" source="the document gave no page count" state="none" />
        ) : (
          <Figure
            testid="numbers-pages"
            value={<span data-value={facts.pages}>{facts.pages}</span>}
            label="Pages"
            source="the document's own count"
          />
        )}
        {counted === null ? (
          <>
            <Figure testid="numbers-costumes" value="—" label="Costumes" source={pending} state={pendingState} />
            <Figure testid="numbers-changes" value="—" label="Changes" source={pending} state={pendingState} />
            <Figure testid="numbers-garments" value="—" label="Garments" source={pending} state={pendingState} />
          </>
        ) : (
          <>
            <Figure
              testid="numbers-costumes"
              value={<span data-value={counted.costumes}>{counted.costumes}</span>}
              label="Costumes"
              source="our numbering"
            />
            <Figure
              testid="numbers-changes"
              value={<span data-value={counted.changes}>{counted.changes}</span>}
              label="Changes"
              source="our numbering · a costume after a character's first"
            />
            {/* Nobody has asked is not zero garments: no figure until a costume is described. */}
            {counted.described === 0 ? (
              <Figure
                testid="numbers-garments"
                value="—"
                label="Garments"
                source="no costume described yet, so none named"
                state="none"
              />
            ) : (
              <Figure
                testid="numbers-garments"
                value={<span data-value={counted.garments}>{counted.garments}</span>}
                label="Garments"
                source={`named by the model in ${counted.described} of ${counted.costumes} costumes described`
                  + ' · conditional ones not counted'}
              />
            )}
          </>
        )}
      </dl>
      <p className="costume-numbers__note" data-testid="numbers-note">
        No running time and no extras count: a page is not a minute, and someone in a scene without a
        line is not detected.
      </p>
    </section>
  );
}
