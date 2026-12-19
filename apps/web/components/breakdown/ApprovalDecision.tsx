/**
 * THE DIRECTOR'S DECISION ON ONE VERSION OF THE BREAKDOWN (0233).
 *
 * Two buttons and a comment. Approving needs nothing more; asking for changes
 * needs the comment to say what — the server refuses one without, and so does
 * this, before a request is made. On screen only: the printed document shows
 * the decisions themselves, never the controls.
 *
 * The buttons' visible words are their accessible names; nothing here is
 * labelled one way and read out another.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';

type Kind = 'approved' | 'changes';

export function ApprovalDecision({ approvalId, version, action }: {
  approvalId: string;
  version: number;
  /** Where the decision is posted. A director's link posts to its own route, which needs no session. */
  action?: string;
}): React.ReactElement {
  const router = useRouter();
  const commentId = useId();
  const titleId = useId();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState('');
  // The link page has no app shell, so no PageMain says when its buttons can answer: this section says it for itself.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const decide = async (kind: Kind): Promise<void> => {
    const text = comment.trim();
    if (kind === 'changes' && text === '') {
      setError('Say what should change in the comment, then press Request changes.');
      return;
    }
    setBusy(kind);
    setError(null);
    setDone('');
    try {
      const response = await fetch(action ?? `/api/portal/breakdown-approvals/${encodeURIComponent(approvalId)}/decisions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, comment: text === '' ? null : text }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (!response.ok) {
        setError(typeof body.error === 'string' ? body.error : 'The decision could not be saved. Try again.');
        return;
      }
      setComment('');
      setDone(kind === 'approved' ? `You approved version ${version}.` : `Your request for changes to version ${version} was sent to the costume team.`);
      // The decision is printed by the server half of the page: read it again.
      router.refresh();
    } catch {
      setError('The decision could not be saved. Check the connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bd__caveats no-print approval-decide" aria-labelledby={titleId} data-testid="approval-decide" data-decide-ready={hydrated ? 'true' : 'false'}>
      <h2 className="bd__caveats-title" id={titleId}>Your decision on version {version}</h2>
      <div className="field">
        <label className="field__label" htmlFor={commentId}>Comment</label>
        <textarea
          id={commentId}
          className="field__input field__input--area"
          rows={4}
          maxLength={2000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          data-testid="approval-comment"
        />
        <p className="print-sheet__note">Needed to request changes: say what should change. Optional with an approval.</p>
      </div>
      <div className="approval-decide__actions">
        <button type="button" className="button" disabled={busy !== null} onClick={() => { void decide('approved'); }} data-testid="approval-approve">
          Approve this breakdown
        </button>
        <button type="button" className="button button--ghost" disabled={busy !== null} onClick={() => { void decide('changes'); }} data-testid="approval-request-changes">
          Request changes
        </button>
      </div>
      {error === null ? null : <p className="approval-decide__error" role="alert" data-testid="approval-decide-error">{error}</p>}
      <p className="print-sheet__note" role="status" data-testid="approval-decide-done">{done}</p>
    </section>
  );
}
