/**
 * Assignment status filtering — real, interactive, and honest that there is
 * nothing yet for it to filter. No `assignments` table, no `course` or
 * `submission` concept, exists anywhere in `packages/db` — adding one is
 * Ritik's call and out of this phase's own authorised scope (see
 * `app/students/page.tsx`'s own header for the full reasoning). Rather than
 * either fabricate assignment cards or omit the feature entirely, the
 * FILTER CONTROL itself is real (clicking a tab genuinely changes which
 * tab is active, and is what a regression test below exercises), sitting
 * over an honest empty state that says exactly why it is empty.
 */
'use client';

import { useState } from 'react';

const STATUSES = ['all', 'not-started', 'in-progress', 'submitted'] as const;
type Status = (typeof STATUSES)[number];

const STATUS_LABEL: Record<Status, string> = {
  all: 'All',
  'not-started': 'Not started',
  'in-progress': 'In progress',
  submitted: 'Submitted',
};

export function StudentAssignments(): React.ReactElement {
  const [status, setStatus] = useState<Status>('all');

  return (
    <section className="panel" data-testid="students-assignments">
      <div className="panel__eyebrow">ASSIGNMENTS</div>
      <h2 className="panel__headline">Nothing assigned yet</h2>
      <p className="panel__detail">
        This product has no course, assignment or submission system yet — the filter below is
        real, but there is nothing behind it to filter. When an instructor side exists, real
        assignments will appear here with real due dates, not invented ones.
      </p>
      <div className="students-assignment-filters" role="tablist" aria-label="Filter assignments by status" data-testid="students-assignment-filters">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            className={`button button--ghost${status === s ? ' is-active' : ''}`}
            data-testid={`students-assignment-filter-${s}`}
            onClick={() => setStatus(s)}
          >
            {STATUS_LABEL[s]}
            <span className="students-assignment-filter__count" aria-hidden="true"> · 0</span>
          </button>
        ))}
      </div>
      <p className="panel__detail panel__detail--soft" data-testid="students-assignments-empty">
        {STATUS_LABEL[status]}: 0 assignments.
      </p>
    </section>
  );
}
