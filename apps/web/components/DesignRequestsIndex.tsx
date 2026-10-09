/**
 * Project-wide Design Requests index (Phase 9 — P3 from the workflow audit).
 *
 * `GET /v1/projects/:id/design-requests` has existed since 0081 and already
 * returns full detail per row (reference, resolved target, generated
 * concepts) — the exact same shape `DesignRequestWorkspace.tsx` renders for
 * ONE request. No API change: this is the first UI caller of the LIST
 * response, the same situation `/v1/projects` was in before `/projects`
 * existed (see that page's own header).
 *
 * Before this, a Design Request was reachable only by remembering which
 * Moodboard image it came from and reopening that image's detail panel —
 * `design-requests/[id]/page.tsx`'s own header says as much ("reached from a
 * reference's detail panel; not its own sidebar item"). That is still true of
 * the DETAIL page. This is the project-wide INDEX that page never had.
 */
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import type { DesignRequest, DesignRequestTargetKind } from '../lib/api';

const TARGET_FILTERS: { key: 'all' | DesignRequestTargetKind; label: string }[] = [
  { key: 'all', label: 'All targets' },
  { key: 'merchandise', label: 'Merchandise' },
  { key: 'costume', label: 'Costume' },
  { key: 'unset', label: 'No target yet' },
];

function excerpt(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed === '') return 'No specific changes noted.';
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

export function DesignRequestsIndex({
  designRequests,
}: {
  designRequests: DesignRequest[];
}): React.ReactElement {
  const [targetFilter, setTargetFilter] = useState<'all' | DesignRequestTargetKind>('all');
  const [onlyGenerated, setOnlyGenerated] = useState(false);

  const filtered = useMemo(() => designRequests.filter((r) => {
    if (targetFilter !== 'all' && r.targetKind !== targetFilter) return false;
    if (onlyGenerated && r.concepts.length === 0) return false;
    return true;
  }), [designRequests, targetFilter, onlyGenerated]);

  if (designRequests.length === 0) {
    return (
      <section className="panel panel--empty" data-testid="design-requests-empty">
        <div className="panel__eyebrow">NO DESIGN REQUESTS YET</div>
        <h2 className="panel__headline">Start one from a Moodboard reference</h2>
        <p className="panel__detail">
          A Design Request turns a reference image and its annotations into a structured ask for
          a generated concept. Open a reference image on a Moodboard and use &ldquo;Request a
          design&rdquo; in its detail panel to create the first one.
        </p>
        <p className="panel__detail">
          <Link href="/moodboards" className="button" data-testid="design-requests-empty-cta">
            Go to Moodboards
          </Link>
        </p>
      </section>
    );
  }

  return (
    <div className="design-requests" data-testid="design-requests-index">
      <div className="design-requests__filters" role="group" aria-label="Filter design requests">
        {TARGET_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`button button--ghost button--sm${targetFilter === f.key ? ' is-active' : ''}`}
            data-testid={`design-requests-filter-${f.key}`}
            aria-pressed={targetFilter === f.key}
            onClick={() => setTargetFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
        <label className="design-requests__generated-toggle">
          <input
            type="checkbox"
            checked={onlyGenerated}
            data-testid="design-requests-filter-generated"
            onChange={(e) => setOnlyGenerated(e.target.checked)}
          />
          Has a generated concept
        </label>
      </div>

      <div className="sheet-bar">
        <span className="sheet-bar__label">DESIGN REQUESTS</span>
        <span className="sheet-bar__count" data-testid="design-requests-count">
          {filtered.length} of {designRequests.length}
        </span>
        <span className="sheet-bar__rule" />
      </div>

      {filtered.length === 0 ? (
        <section className="panel panel--empty" data-testid="design-requests-filtered-empty">
          <div className="panel__eyebrow">NO MATCHES</div>
          <h2 className="panel__headline">Nothing matches this filter</h2>
          <p className="panel__detail">Clear a filter above to see the rest.</p>
        </section>
      ) : (
        <div className="design-requests__grid" data-testid="design-requests-grid">
          {filtered.map((r) => (
            <Link
              key={r.id}
              href={`/design-requests/${r.id}`}
              className="design-requests__card"
              data-testid="design-request-card"
            >
              <p className="design-requests__card-changes">{excerpt(r.requestedChanges, 140)}</p>
              <div className="design-requests__card-meta" data-testid="design-request-card-reference">
                {r.reference !== null ? (
                  <>From <b>{r.reference.moodboardName}</b></>
                ) : (
                  <span className="design-requests__card-unset">No reference image</span>
                )}
              </div>
              <div className="design-requests__card-meta" data-testid="design-request-card-target">
                {r.targetKind === 'unset' ? (
                  <span className="design-requests__card-unset">No target chosen yet</span>
                ) : r.targetKind === 'merchandise' ? (
                  r.targetOrphaned
                    ? <span className="design-requests__card-unset">Target product no longer exists</span>
                    : <>For <b>{r.targetMerchandiseProductName ?? 'a merchandise product'}</b></>
                ) : (
                  r.targetOrphaned
                    ? <span className="design-requests__card-unset">Target costume no longer resolves</span>
                    : <>For a costume change</>
                )}
              </div>
              <div className="design-requests__card-footer">
                <span
                  className={`design-requests__card-status${r.concepts.length > 0 ? ' is-generated' : ''}`}
                  data-testid="design-request-card-concept-status"
                >
                  {r.concepts.length === 0
                    ? 'Not generated yet'
                    : `${r.concepts.length} concept${r.concepts.length === 1 ? '' : 's'} generated`}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
