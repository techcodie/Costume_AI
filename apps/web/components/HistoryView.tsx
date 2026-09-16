/**
 * The client half: reverting is a POST, and the list is refetched from the
 * server rather than patched locally.
 *
 * A local patch would be a SECOND implementation of "what the history looks
 * like after an undo", living next to the server's. They would agree until
 * they did not — a revert refused by the apply path would still have appeared
 * to work on screen. The list on screen is always what the API returned.
 */
'use client';

import { useCallback, useState } from 'react';
import { HistoryPage, type DraftRow, type ScriptHistory } from './HistoryPage';
import { webFetch } from '../lib/base-path';

export function HistoryView({
  initial, drafts, scriptId,
}: {
  initial: ScriptHistory;
  drafts: DraftRow[];
  scriptId: string;
}): React.ReactElement {
  const [history, setHistory] = useState<ScriptHistory>(initial);

  const revert = useCallback(async (seq: number): Promise<string | null> => {
    try {
      const response = await webFetch(`/api/scripts/${scriptId}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'undo', undoes: seq }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as
          { message?: unknown; error?: unknown };
        // The server's own wording. A refused revert has a reason and the UI
        // has no business inventing a friendlier one.
        return typeof body.message === 'string' ? body.message
          : typeof body.error === 'string' ? body.error
            : `The revert was refused (${response.status}).`;
      }
      const refreshed = await webFetch(`/api/scripts/${scriptId}/history`);
      if (!refreshed.ok) {
        return 'The revert was recorded, but the history could not be reloaded. Refresh the page.';
      }
      setHistory(await refreshed.json() as ScriptHistory);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }, [scriptId]);

  return (
    <HistoryPage
      history={history}
      drafts={drafts}
      currentScriptId={scriptId}
      onRevert={revert}
    />
  );
}
