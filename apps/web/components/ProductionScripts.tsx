/**
 * THE SCRIPTS IN A PRODUCTION, AND THE ONE WAY ONE LEAVES IT.
 *
 * `DELETE /v1/scripts/:id` (migration 0078) has existed since the October
 * integration and nothing on screen called it, so a script uploaded by mistake
 * stayed forever. This is that control, on the Productions page — beside the
 * other things a production is made of — rather than in Scene Studio's draft
 * picker, which is shared with a surface this page does not own.
 *
 * ── NOTHING HAPPENS ON THE FIRST CLICK ──
 *
 * "Delete…" opens a confirmation that says what goes, what stays, and who is
 * allowed. The API is all-or-nothing (storage first, then one transaction with
 * its audit row), so the screen can promise "nothing was removed" on every
 * failure without hedging.
 *
 * ── EVERY OUTCOME IS THE SERVER'S ──
 *
 * The counts after a deletion are the API's own, per table, printed as it sent
 * them. A refusal says which refusal it was: only an owner or admin may delete
 * (403), or a moodboard still uses the script (409) — and the boards are named,
 * because "something references this" is a sentence nobody can act on.
 */
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { utcDate } from '../lib/format';

export interface ProductionScript {
  id: string;
  filename: string | null;
  status: string;
  sceneCount: number | null;
  uploadedAt: string;
}

/** What the API reports after a deletion. */
interface Deleted {
  filename: string | null;
  rowsRemoved: Record<string, number>;
  unlinked: Record<string, number>;
  objectsDeleted: number;
  objectsKept: number;
}

type Outcome =
  | { kind: 'deleted'; scriptId: string; result: Deleted }
  | { kind: 'refused'; scriptId: string; message: string; boards: { id: string; name: string }[] }
  | { kind: 'failed'; scriptId: string; message: string };

/** `scene_characters` → `scene characters`. The table's own name, made readable. */
function tableLabel(table: string): string {
  return table.replace(/_/g, ' ');
}

/** The non-zero counts, in the API's own order, as `name n`. */
function counted(counts: Record<string, number>): string[] {
  return Object.entries(counts).filter(([, n]) => n > 0).map(([t, n]) => `${tableLabel(t)} ${String(n)}`);
}

function OutcomeNote({ outcome }: { outcome: Outcome }): React.ReactElement {
  if (outcome.kind === 'deleted') {
    const { result } = outcome;
    const removed = counted(result.rowsRemoved);
    const unlinked = counted(result.unlinked);
    return (
      <div className="panel__detail" role="status" data-testid="prod-script-outcome" data-kind="deleted">
        <b>Deleted {result.filename ?? 'the script'}.</b>{' '}
        Removed: {removed.length === 0 ? 'nothing beyond the script itself' : removed.join(' · ')}.
        {unlinked.length > 0 ? (
          <> Kept, without their scene link: {unlinked.join(' · ')}.</>
        ) : null}
        {' '}Stored files removed: {result.objectsDeleted}
        {result.objectsKept > 0
          ? `; kept ${String(result.objectsKept)}, because a moodboard image is the same file.`
          : '.'}
        {' '}The deletion is recorded with who did it.
      </div>
    );
  }
  if (outcome.kind === 'refused') {
    return (
      <div className="warning-strip" role="alert" data-testid="prod-script-outcome" data-kind="refused">
        <p className="warning-strip__line">{outcome.message} Nothing was deleted.</p>
        {outcome.boards.length > 0 ? (
          <ul data-testid="prod-script-blocking-boards">
            {outcome.boards.map((b) => (
              <li key={b.id} data-testid="prod-script-blocking-board" data-board={b.id}>{b.name}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  return (
    <div className="warning-strip" role="alert" data-testid="prod-script-outcome" data-kind="failed">
      <p className="warning-strip__line">{outcome.message}</p>
    </div>
  );
}

export function ProductionScripts({ scripts }: { scripts: ProductionScript[] }): React.ReactElement {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const open = (id: string): void => {
    setConfirming(id);
    setReason('');
    setOutcome(null);
  };

  const remove = async (script: ProductionScript): Promise<void> => {
    setBusy(true);
    try {
      const trimmed = reason.trim();
      const response = await fetch(`/api/scripts/${script.id}`, {
        method: 'DELETE',
        ...(trimmed === '' ? {} : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ reason: trimmed }),
        }),
      });
      const body = await response.json().catch(() => null) as
        | (Deleted & { error?: string; moodboards?: { id: string; name: string }[] })
        | null;
      if (response.ok && body !== null) {
        setOutcome({ kind: 'deleted', scriptId: script.id, result: body });
        setConfirming(null);
        router.refresh();
      } else if (response.status === 403) {
        setOutcome({
          kind: 'refused', scriptId: script.id, boards: [],
          message: 'Only an owner or admin of this organisation can delete a script.',
        });
      } else if (response.status === 409) {
        setOutcome({
          kind: 'refused', scriptId: script.id, boards: body?.moodboards ?? [],
          message: 'These moodboards still use this script. Delete them, or point them at another script, first:',
        });
      } else if (response.status === 404) {
        setOutcome({ kind: 'failed', scriptId: script.id, message: 'That script is already gone.' });
        setConfirming(null);
        router.refresh();
      } else {
        setOutcome({
          kind: 'failed', scriptId: script.id,
          message: `The delete did not happen — the server answered ${String(response.status)}. `
            + 'Deleting is all or nothing, so nothing was removed.',
        });
      }
    } catch {
      setOutcome({
        kind: 'failed', scriptId: script.id,
        message: 'The server could not be reached, so nothing was deleted.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (scripts.length === 0) {
    return (
      <>
        {outcome !== null ? <OutcomeNote outcome={outcome} /> : null}
        <p className="panel__detail" data-testid="prod-scripts-empty">
          No script has been uploaded to this production yet.
        </p>
      </>
    );
  }

  return (
    <>
      {/* Shown inside the confirmation while that is open, and here otherwise —
          a deletion closes it, and so does a script that is already gone. */}
      {outcome !== null && confirming !== outcome.scriptId ? <OutcomeNote outcome={outcome} /> : null}
      <div className="table-scroll">
        <table className="summary__places" data-testid="prod-scripts-table">
          <thead>
            <tr><th>Script</th><th>Scenes</th><th>Uploaded</th><th></th></tr>
          </thead>
          <tbody>
            {scripts.map((script) => (
              <tr key={script.id} data-testid="prod-script-row" data-script={script.id}>
                <td>{script.filename ?? <span className="summary__unset">no filename</span>}</td>
                <td data-testid="prod-script-scenes">
                  {script.sceneCount === null
                    ? <span className="summary__unset">{script.status}</span>
                    : script.sceneCount}
                </td>
                <td>{utcDate(script.uploadedAt)}</td>
                <td>
                  {confirming === script.id ? (
                    <div className="warning-strip" data-testid="prod-script-confirm">
                      <p className="warning-strip__line">
                        <b>Delete {script.filename ?? 'this script'} permanently?</b> Its scenes,
                        breakdown edits, costume looks, garment choices, vendor assignments and
                        recorded spend go with it. Costumes and measurement specifications linked to
                        its scenes are kept, without that link. It cannot be undone.
                      </p>
                      <p className="warning-strip__line">
                        Only an owner or admin of this organisation can delete a script; anyone
                        else is refused and nothing changes. The deletion is recorded with who did it.
                      </p>
                      <label className="warning-strip__line" htmlFor={`delete-reason-${script.id}`}>
                        Reason, kept with that record (optional)
                      </label>
                      <textarea
                        id={`delete-reason-${script.id}`}
                        className="warning-strip__reason"
                        data-testid="prod-script-reason"
                        maxLength={500}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <div className="warning-strip__actions">
                        <button
                          type="button"
                          className="button button--danger"
                          data-testid="prod-script-confirm-delete"
                          disabled={busy}
                          onClick={() => { void remove(script); }}
                        >
                          {busy ? 'Deleting…' : 'Delete permanently'}
                        </button>
                        <button
                          type="button"
                          className="button button--ghost"
                          data-testid="prod-script-cancel"
                          disabled={busy}
                          onClick={() => { setConfirming(null); setOutcome(null); }}
                        >
                          Cancel
                        </button>
                      </div>
                      {outcome !== null && outcome.scriptId === script.id
                        ? <OutcomeNote outcome={outcome} /> : null}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      data-testid="prod-script-delete"
                      onClick={() => open(script.id)}
                    >
                      Delete…
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
