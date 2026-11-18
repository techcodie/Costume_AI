'use client';

/**
 * "This browser holds N items saved before they could be shared with your
 * team. Move them to your team." — Update 5, Prompt 2d.
 *
 * Shown on a page whose collection still holds un-moved kept items; absent
 * when there are none, and says so plainly when the browser cannot be read.
 * While moving it shows real progress; after, what moved, what was already
 * there, and what could not be moved, with each reason.
 */
import { useEffect, useState } from 'react';

import { moveCollection, pendingCount, type BridgeSpec, type ImportOutcome } from '../lib/import-bridge';

export function ImportBanner<Doc>({ spec, onMoved }: { spec: BridgeSpec<Doc>; onMoved?: () => void }): React.ReactElement | null {
  const [pending, setPending] = useState<number | null | 'unread'>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [why, setWhy] = useState(false);

  useEffect(() => {
    let live = true;
    void pendingCount(spec).then((n) => { if (live) setPending(n === null ? 'unread' : n); });
    return () => { live = false; };
  }, [spec.storeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (outcome !== null) {
    const r = outcome.refused.length;
    return (
      <div className="ibridge" role="status" data-testid="import-banner" data-collection={spec.collection} data-state="done">
        <p>{outcome.imported} moved, {outcome.alreadyThere} already there, {r} could not be moved
          {r > 0 ? <> — <button type="button" className="ibridge__link" onClick={() => setWhy((w) => !w)} data-testid="import-why">see why</button></> : null}.</p>
        {why ? <ul className="ibridge__why" data-testid="import-refused">{outcome.refused.map((x) => <li key={x.clientId} data-client-id={x.clientId}>{x.reason}</li>)}</ul> : null}
      </div>
    );
  }
  if (pending === null || pending === 0) return null;
  if (pending === 'unread') {
    return <div className="ibridge" role="note" data-testid="import-banner" data-state="unread">This browser would not let its saved items be read, so nothing can be moved from it.</div>;
  }
  const move = async () => {
    setError(null);
    setProgress({ done: 0, total: pending });
    const r = await moveCollection(spec, (done, total) => setProgress({ done, total }));
    setProgress(null);
    if (!r.ok) { setError(r.error); return; }
    setOutcome(r.outcome);
    onMoved?.();
  };
  return (
    <div className="ibridge" role="note" data-testid="import-banner" data-collection={spec.collection} data-state="pending">
      <p>This browser holds <b>{pending}</b> item{pending === 1 ? '' : 's'} saved before they could be shared with your team.</p>
      {progress === null
        ? <button type="button" className="button button--sm" onClick={() => { void move(); }} data-testid="import-move">Move them to your team</button>
        : <p aria-live="polite" data-testid="import-progress">Moving… {progress.done} of {progress.total}</p>}
      {error === null ? null : <p className="ibridge__error" role="alert">{error}</p>}
    </div>
  );
}
