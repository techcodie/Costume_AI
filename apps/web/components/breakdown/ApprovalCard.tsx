/**
 * "DIRECTOR APPROVAL" — Scene Studio's card for the breakdown sent for approval (0233).
 *
 * Where the newest version stands, in sir's words (Approved, Changes requested,
 * or waiting), with the director's comment when they asked for changes, a link
 * to the document, and the form that sends the breakdown on screen as the next
 * version. It reads the production's versions again whenever the live stream
 * says something changed, so a decision shows here without a reload.
 *
 * The newest version is found by its NUMBER, not by its place in the list the
 * server sent. And when the newest version was made from another script than
 * the one on screen, the card says so — "approved" must never be read as being
 * about a script nobody sent.
 *
 * Nor about a breakdown that has moved on since: for the people who send, the
 * card compares the breakdown on screen with the newest version (the send
 * preview, nothing saved) when it opens or a version is sent, and says when it
 * checked, with a way to check again — never refreshed silently behind a claim.
 */
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { utcDateTime } from '../../lib/format';
import { hrefFor } from '../../lib/entities';
import {
  driftWords, newestDecision, remindWords, sentToWords, stateWords,
  type ApprovalSummary, type RemindResult, type SendPreview, type StudioApprovals,
} from '../../lib/breakdown-approval';
import { useEvents } from '../../lib/use-events';
import { SendForApproval } from './SendForApproval';
import { SendByLink, WithdrawLinks } from './SendByLink';

type Read = { state: 'loading' } | { state: 'unreadable' } | { state: 'ready'; data: StudioApprovals };
/** The breakdown on screen against one version (`forId`), as last checked. */
type Drift =
  | { forId: string; status: 'checking' }
  | { forId: string; status: 'failed' }
  | { forId: string; status: 'done'; at: string; words: ReturnType<typeof driftWords> };

/** The card's line about it: what was found and when, or that it could not be; nothing when it says nothing. */
function DriftLine({ drift, version, onCheck }: { drift: Drift; version: number; onCheck: () => void }): React.ReactElement | null {
  if (drift.status === 'checking') {
    return <p className="sstudio-side__line" role="status" data-testid="approval-card-drift" data-state="checking">Comparing the breakdown on screen with version {version}…</p>;
  }
  let state: string;
  let text: string;
  if (drift.status === 'failed') {
    state = 'failed';
    text = `Whether the breakdown on screen has changed since version ${version} could not be worked out.`;
  } else {
    if (drift.words === null) return null;
    state = drift.words.state;
    text = `${drift.words.text} Checked ${utcDateTime(drift.at)}.`;
  }
  return (
    <p className="sstudio-side__line" role="status" data-testid="approval-card-drift" data-state={state}>
      {text}{' '}
      <button type="button" className="button button--ghost button--sm" onClick={onCheck} data-testid="approval-card-drift-check">
        Check again
      </button>
    </p>
  );
}

/** The newest version, by its number. */
function newest(versions: readonly ApprovalSummary[]): ApprovalSummary | null {
  let top: ApprovalSummary | null = null;
  for (const v of versions) if (top === null || v.version > top.version) top = v;
  return top;
}

export function ApprovalCard({ projectId, script }: {
  projectId: string;
  /** The script on screen, or null when there is none. */
  script: { id: string; filename: string | null } | null;
}): React.ReactElement {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [sending, setSending] = useState(false);
  const [linking, setLinking] = useState(false);
  const [drift, setDrift] = useState<Drift | null>(null);
  /** The answer to the last Remind, for the version it was about (never shown under a later one). */
  const [reminder, setReminder] = useState<{ forId: string; text: string; failed: boolean } | null>(null);
  const [reminding, setReminding] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch('/api/breakdown-approvals');
      if (!response.ok) { setRead({ state: 'unreadable' }); return; }
      setRead({ state: 'ready', data: (await response.json()) as StudioApprovals });
    } catch {
      setRead({ state: 'unreadable' });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEvents(['activity', 'notification'], () => { void load(); });

  const top = read.state === 'ready' ? newest(read.data.versions) : null;
  const last = top === null ? null : newestDecision(top.decisions);
  const status = read.state !== 'ready' ? read.state : top === null ? 'not-sent' : top.state;

  // Only the newest check may set the line: an answer that arrives after a later check began is dropped.
  const driftCheck = useRef(0);
  const checkDrift = useCallback(async (version: { id: string; version: number }, scriptId: string): Promise<void> => {
    const mine = driftCheck.current + 1;
    driftCheck.current = mine;
    const settle = (next: Drift): void => { if (driftCheck.current === mine) setDrift(next); };
    setDrift({ forId: version.id, status: 'checking' });
    try {
      const response = await fetch(`/api/breakdown-approvals/preview?script=${encodeURIComponent(scriptId)}`);
      if (!response.ok) { settle({ forId: version.id, status: 'failed' }); return; }
      const body = (await response.json()) as Partial<SendPreview>;
      if (typeof body.sceneCount !== 'number') { settle({ forId: version.id, status: 'failed' }); return; }
      // driftWords names no scene, so the numbering fact is carried, not required.
      const preview: SendPreview = { sceneCount: body.sceneCount, numbered: body.numbered === true, previous: body.previous ?? null, changes: body.changes ?? null };
      settle({ forId: version.id, status: 'done', at: new Date().toISOString(), words: driftWords(preview, version) });
    } catch {
      settle({ forId: version.id, status: 'failed' });
    }
  }, []);

  // Checked when the newest version or the script on screen changes — not on every live event, which would rebuild
  // the whole breakdown for each edit anybody makes. The line says when it checked instead.
  const canSend = read.state === 'ready' && read.data.canSend;
  const topId = top?.id ?? null;
  const topVersion = top?.version ?? null;
  const sameScript = top !== null && script !== null && top.scriptId === script.id;
  const scriptId = script?.id ?? null;
  useEffect(() => {
    if (!canSend || !sameScript || topId === null || topVersion === null || scriptId === null) return;
    void checkDrift({ id: topId, version: topVersion }, scriptId);
  }, [canSend, sameScript, topId, topVersion, scriptId, checkDrift]);

  const remind = useCallback(async (version: { id: string; version: number }): Promise<void> => {
    setReminding(true);
    try {
      const response = await fetch(`/api/breakdown-approvals/${encodeURIComponent(version.id)}/remind`, { method: 'POST' });
      const body = (await response.json().catch(() => ({}))) as Partial<RemindResult> & { error?: unknown };
      if (!response.ok || !Array.isArray(body.reminded) || !Array.isArray(body.toldRecently)) {
        setReminder({ forId: version.id, failed: true, text: typeof body.error === 'string' ? body.error : 'The reminder could not be sent. Try again.' });
        return;
      }
      setReminder({ forId: version.id, failed: false, text: remindWords({ reminded: body.reminded, toldRecently: body.toldRecently }, version.version) });
    } catch {
      setReminder({ forId: version.id, failed: true, text: 'The reminder could not be sent. Check the connection and try again.' });
    } finally {
      setReminding(false);
    }
  }, []);

  const driftLine = top === null || script === null || !sameScript || drift === null || drift.forId !== top.id ? null : (
    <DriftLine drift={drift} version={top.version} onCheck={() => { void checkDrift({ id: top.id, version: top.version }, script.id); }} />
  );

  return (
    <section className="panel sstudio-side__card" aria-labelledby="sstudio-approval-title" data-testid="approval-card" data-state={status}>
      <h2 className="sstudio-side__title" id="sstudio-approval-title">Director approval</h2>
      {read.state === 'loading' ? <p className="sstudio-side__line" role="status">Reading the versions sent…</p> : null}
      {read.state === 'unreadable' ? (
        <p className="sstudio-side__line is-error" role="alert" data-testid="approval-card-unreadable">The versions sent for approval could not be read. Reload to try again.</p>
      ) : null}
      {read.state === 'ready' && top === null ? (
        <p className="sstudio-side__line" data-testid="approval-card-none">The breakdown has not been sent to the director yet.</p>
      ) : null}
      {top === null ? null : (
        <>
          <p className="sstudio-side__sub" data-testid="approval-card-version" data-approval={top.id}>
            Version {top.version} · sent {utcDateTime(top.sentAt)}{top.to.length + top.links.length === 0 ? '' : ` to ${sentToWords(top)}`}
          </p>
          <p className="sstudio-side__line" data-testid="approval-card-state" data-state={top.state}>
            <b>{stateWords(top.state)}</b>
            {last !== null && last.comment !== null ? <>: <q data-testid="approval-card-comment">{last.comment}</q></> : null}
          </p>
          {script !== null && top.scriptId !== script.id ? (
            <p className="sstudio-side__line" data-testid="approval-card-other-script">
              Version {top.version} was made from {top.scriptFilename ?? 'another script'}, not the script on screen.
            </p>
          ) : null}
          {driftLine}
          {/* Only while the director has a decision to make, and only to the people it went to with an account. */}
          {canSend && top.state === 'waiting' && top.to.length > 0 ? (
            <p className="sstudio-side__line">
              <button type="button" className="button button--ghost button--sm" disabled={reminding}
                onClick={() => { void remind({ id: top.id, version: top.version }); }} data-testid="approval-card-remind">
                {reminding ? 'Reminding…' : 'Remind the director'}
              </button>
            </p>
          ) : null}
          {reminder !== null && reminder.forId === top.id ? (
            <p className={reminder.failed ? 'sstudio-side__line is-error' : 'sstudio-side__line'} role={reminder.failed ? 'alert' : 'status'}
              data-testid="approval-card-remind-result" data-state={reminder.failed ? 'failed' : 'done'}>
              {reminder.text}
            </p>
          ) : null}
          <Link className="sstudio-side__go" href={`/breakdown/approvals/${top.id}`} data-testid="approval-card-open">Open version {top.version} →</Link>
          {' '}
          <Link className="sstudio-side__go" href={hrefFor('production', projectId, { view: 'scenes', hash: 'breakdown-approvals' })} data-testid="approval-card-all">All versions →</Link>
          {read.state === 'ready' && read.data.canSend ? (
            <WithdrawLinks key={`withdraw-${top.id}`} approvalId={top.id} links={top.links} onWithdrawn={() => { void load(); }} />
          ) : null}
          {read.state === 'ready' && read.data.canSend ? (
            linking
              // Keyed by the version: a link made for version 2 is never shown under version 3.
              ? <SendByLink key={top.id} approvalId={top.id} version={top.version} onMade={() => { void load(); }} />
              : (
                <p className="sstudio-side__line">
                  <button type="button" className="button button--ghost button--sm" onClick={() => setLinking(true)} data-testid="approval-card-link">
                    Send version {top.version} by link
                  </button>
                </p>
              )
          ) : null}
        </>
      )}
      {read.state === 'ready' && read.data.canSend && script !== null ? (
        sending ? (
          <SendForApproval
            directors={read.data.directors}
            scriptId={script.id}
            scriptFilename={script.filename}
            onSent={() => { void load(); }}
          />
        ) : (
          <button type="button" className="button button--ghost button--sm" onClick={() => setSending(true)} data-testid="approval-card-send">
            {top === null ? 'Send to the director for approval' : 'Send a new version'}
          </button>
        )
      ) : null}
    </section>
  );
}
