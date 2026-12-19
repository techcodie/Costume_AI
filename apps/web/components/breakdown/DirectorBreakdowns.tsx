/**
 * "BREAKDOWNS FOR YOUR APPROVAL" — the director's list, on their home (/portal/reviews) (0233).
 *
 * One row per production: its newest version (found by number, never by place
 * in the list), where it stands, and the way to open it. Earlier versions are
 * counted and reachable from the document itself. A failed read says so, and
 * is never drawn as "nothing to approve".
 */
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { utcDateTime } from '../../lib/format';
import { stateWords, type ApprovalSummary } from '../../lib/breakdown-approval';
import { useEvents } from '../../lib/use-events';

type Read = { state: 'loading' } | { state: 'unreadable' } | { state: 'ready'; versions: ApprovalSummary[] };

/** Each production's newest version, with how many came before it. */
function byProduction(versions: readonly ApprovalSummary[]): { newest: ApprovalSummary; earlier: number }[] {
  const out = new Map<string, { newest: ApprovalSummary; earlier: number }>();
  for (const v of versions) {
    const at = out.get(v.projectId);
    if (at === undefined) { out.set(v.projectId, { newest: v, earlier: 0 }); continue; }
    if (v.version > at.newest.version) out.set(v.projectId, { newest: v, earlier: at.earlier + 1 });
    else at.earlier += 1;
  }
  return [...out.values()].sort((a, b) => a.newest.projectTitle.localeCompare(b.newest.projectTitle) || a.newest.projectId.localeCompare(b.newest.projectId));
}

export function DirectorBreakdowns(): React.ReactElement {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const load = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch('/api/portal/breakdown-approvals');
      if (!response.ok) { setRead({ state: 'unreadable' }); return; }
      const body = (await response.json()) as { versions?: ApprovalSummary[] };
      setRead({ state: 'ready', versions: Array.isArray(body.versions) ? body.versions : [] });
    } catch {
      setRead({ state: 'unreadable' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEvents(['notification', 'activity'], () => { void load(); });

  const rows = read.state === 'ready' ? byProduction(read.versions) : [];
  return (
    <section className="panel" aria-labelledby="director-breakdowns-title" data-testid="director-breakdowns" data-state={read.state}>
      <h2 className="sstudio-side__title" id="director-breakdowns-title">Breakdowns for your approval</h2>
      {read.state === 'loading' ? <p className="sstudio-side__line" role="status">Reading the breakdowns sent to you…</p> : null}
      {read.state === 'unreadable' ? (
        <p className="sstudio-side__line is-error" role="alert" data-testid="director-breakdowns-unreadable">The breakdowns sent to you could not be read. Reload to try again.</p>
      ) : null}
      {read.state === 'ready' && rows.length === 0 ? (
        <p className="sstudio-side__line" data-testid="director-breakdowns-none">No costume breakdown has been sent to you for approval.</p>
      ) : null}
      {rows.length === 0 ? null : (
        <ul className="approval-list">
          {rows.map(({ newest, earlier }) => (
            <li key={newest.projectId} data-testid="director-breakdown" data-approval={newest.id} data-state={newest.state}>
              <b>{newest.projectTitle}</b> — version {newest.version}, sent {utcDateTime(newest.sentAt)} by {newest.sentBy.name}
              {earlier > 0 ? ` (${earlier} earlier ${earlier === 1 ? 'version' : 'versions'})` : ''}
              <br />
              <span data-testid="director-breakdown-state">{stateWords(newest.state)}</span>
              {' · '}
              <Link className="link" href={`/breakdown/approvals/${newest.id}`} data-testid="director-breakdown-open">Open version {newest.version}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
