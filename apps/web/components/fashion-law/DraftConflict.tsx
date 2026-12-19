'use client';

/**
 * A DRAFT CHANGED ELSEWHERE (lib/fashion-law/draft-saver.ts, 'conflict'): another tab or device saved this draft after
 * this page read it, so what was typed here was not saved, and nothing of it is sent until the person chooses.
 *
 *   Load the newer version     the stored draft is read and shown; what was typed here and not saved is dropped.
 *   Keep what I typed here     what was typed here is sent over the stored draft.
 *
 * Drawn where the tab says how its saving went; nothing at all while the draft is not in a conflict.
 */
import { useState } from 'react';

import type { DraftKind } from '../../lib/fashion-law/draft-saver';
import { W } from '../site/Words';
import { useLawActions } from './LawProvider';

export function DraftConflict({ kind }: { kind: DraftKind }): React.ReactElement | null {
  const { drafts, loadNewer, keepMine } = useLawActions();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  if (drafts[kind].status !== 'conflict') return null;

  const load = async (): Promise<void> => {
    setLoading(true);
    setFailed(null);
    try {
      const r = await loadNewer(kind);
      if (!r.ok) setFailed(r.error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <span className="fl-conflict" role="alert" data-testid="fl-conflict" data-kind={kind}>
      <span><W s="fashion-law.drafts">This was changed in another tab or on another device, so what you typed here is not saved.</W>{failed === null ? null : <> {failed}</>}</span>
      <button type="button" className="fl-btn fl-o fl-s" disabled={loading} data-testid="fl-conflict-load" onClick={() => void load()}>
        <W s="fashion-law.drafts">Load the newer version</W>
      </button>
      <button type="button" className="fl-btn fl-s" disabled={loading} data-testid="fl-conflict-keep" onClick={() => keepMine(kind)}>
        <W s="fashion-law.drafts">Keep what I typed here</W>
      </button>
    </span>
  );
}
