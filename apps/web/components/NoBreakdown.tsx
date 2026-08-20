/**
 * "NO SCRIPT LOADED" WAS TRUE AND USELESS, AND SOMETIMES IT WAS NOT EVEN TRUE.
 *
 * ── WHAT IT HID ──
 *
 * The summary page rendered that string whenever its fetch returned nothing —
 * and a fetch that FAILED returned nothing too. A 500 from the API, caused by a
 * migration the dev database had never had applied, showed as NO SCRIPT LOADED
 * while two fully analysed scripts sat in the table.
 *
 * That is the same family as `loadBudget` rendering a dropped request as an
 * absent wardrobe: a failed read presented as a finding. It was fixed on
 * `/scene` and `/costume` and not here, because the fix was applied per symptom
 * rather than per shape.
 *
 * ── AND THE TRUE VERSION IS STILL UNHELPFUL ──
 *
 * A user holding two analysed scripts, looking at a page that says NO SCRIPT
 * LOADED, concludes the tool lost them. So the state says which of the three
 * things it actually is, and how many scripts the project has either way.
 */
import type React from 'react';

export type BreakdownGap =
  /** The project genuinely has no scripts. */
  | 'no-scripts'
  /** This draft has no breakdown; others in the project do. */
  | 'draft-not-analysed'
  /** The request failed. NOT a statement about the data. */
  | 'failed';

export function NoBreakdown({ gap, draftCount, detail }: {
  gap: BreakdownGap;
  draftCount: number;
  /** The server's own wording, when there is any. Never invented. */
  detail?: string | null;
}): React.ReactElement {
  if (gap === 'failed') {
    return (
      <section className="panel panel--error" data-testid="breakdown-failed">
        <div className="panel__eyebrow">NOT LOADED</div>
        <h2 className="panel__headline">This page could not be loaded</h2>
        <p className="panel__detail">
          <b>This is a failed request, not a statement about your scripts.</b>{' '}
          {draftCount > 0 ? (
            <>
              This project has <b>{draftCount}</b> script{draftCount === 1 ? '' : 's'} and they
              are untouched.
            </>
          ) : null}{' '}
          Reload the page; if it keeps failing the API is not reachable, or its schema is
          behind the code — check that migrations have run.
        </p>
        {detail !== undefined && detail !== null && detail !== '' ? (
          <details className="panel__raw">
            <summary>What the server said</summary>
            <p data-testid="breakdown-failed-detail">{detail}</p>
          </details>
        ) : null}
      </section>
    );
  }

  if (gap === 'draft-not-analysed') {
    return (
      <section className="panel panel--empty" data-testid="breakdown-not-analysed">
        <div className="panel__eyebrow">THIS DRAFT HAS NO BREAKDOWN</div>
        <h2 className="panel__headline">
          Nothing to summarise for this draft — you have {draftCount} script
          {draftCount === 1 ? '' : 's'} in this project
        </h2>
        <p className="panel__detail">
          The draft on screen has not been parsed into a breakdown. Others in this project
          have — use the picker above to switch to one, or upload this draft again in Scene
          Studio.
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel--empty" data-testid="breakdown-no-scripts">
      <div className="panel__eyebrow">NO SCRIPT YET</div>
      <h2 className="panel__headline">Upload a script to build the breakdown</h2>
      <p className="panel__detail">
        This project has no scripts. Everything else in the product is derived from a parsed
        screenplay, so Scene Studio is the way in.
      </p>
    </section>
  );
}
