'use client';

/**
 * HEADING CORRECTIONS THAT NO LONGER POINT AT A SCENE — SHOWN, NOT DROPPED.
 *
 * A correction names its scene by derived key. A re-parse that rewrote the
 * scene, or a merge that folded it into another, leaves the entry in the log
 * pointing at nothing, and the breakdown rightly draws it nowhere — a
 * correction is never moved onto a scene somebody did not correct. This line
 * is where that is said, beside the same line for story-day corrections.
 *
 * Named, not counted: which correction, saying what. A failed read says the
 * answer is UNKNOWN rather than showing nothing, which would read as "none".
 */
import { useEffect, useState } from 'react';

interface Unresolved {
  seq: number;
  pointsAt: string;
  fields: { intExt?: { corrected: string }; location?: { corrected: string }; timeOfDay?: { corrected: string } };
}

/** "location RADIO ROOM, time DAY", or that it put the script's heading back. */
export function unresolvedWords(entry: Pick<Unresolved, 'fields'>): string {
  const parts = [
    entry.fields.intExt === undefined ? null : `inside / outside ${entry.fields.intExt.corrected}`,
    entry.fields.location === undefined ? null : `location ${entry.fields.location.corrected}`,
    entry.fields.timeOfDay === undefined ? null : `time ${entry.fields.timeOfDay.corrected}`,
  ].filter((x): x is string => x !== null);
  return parts.length === 0 ? 'put the script heading back' : parts.join(', ');
}

export function UnresolvedHeadingCorrections({
  scriptId, reloadKey,
}: {
  scriptId: string;
  /** Anything that changes when the breakdown is read again — the scene list. */
  reloadKey: unknown;
}): React.ReactElement | null {
  const [state, setState] = useState<{ kind: 'loaded'; list: Unresolved[] } | { kind: 'failed' } | { kind: 'idle' }>({ kind: 'idle' });

  useEffect(() => {
    let live = true;
    void fetch(`/api/scripts/${scriptId}/heading-corrections`)
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.json() as { unresolved?: Unresolved[] };
        if (live) setState({ kind: 'loaded', list: body.unresolved ?? [] });
      })
      .catch(() => { if (live) setState({ kind: 'failed' }); });
    return () => { live = false; };
  }, [scriptId, reloadKey]);

  if (state.kind === 'failed') {
    return (
      <span className="sheet-bar__unavailable" data-testid="heading-corrections-unavailable">
        heading corrections that lost their scene: UNKNOWN — not none. Reload to check.
      </span>
    );
  }
  if (state.kind !== 'loaded' || state.list.length === 0) return null;
  return (
    <span className="sheet-bar__unavailable" data-testid="heading-corrections-unresolved">
      {state.list.length} heading correction{state.list.length === 1 ? '' : 's'} no longer point
      {state.list.length === 1 ? 's' : ''} at a scene in this breakdown (the scene was re-parsed or merged):{' '}
      {state.list.map((u) => `#${u.seq} ${unresolvedWords(u)}`).join('; ')}
    </span>
  );
}
