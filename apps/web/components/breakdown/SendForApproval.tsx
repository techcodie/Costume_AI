/**
 * SEND THE BREAKDOWN ON SCREEN TO THE DIRECTOR (0233).
 *
 * The production's directors, each a checkbox keyed by their account (never
 * by position or name), and an optional message. Nothing here predicts the
 * version number: it is counted by the server when the version is saved, and
 * said afterwards ("Sent as version 3"), because two people sending at once
 * would otherwise both be told "version 3".
 *
 * Before anything is sent it says what the send would change since the last
 * version, by scene key (`GET /v1/breakdown-approvals/preview`, which saves
 * nothing), so nobody sends the director the same breakdown twice unawares.
 *
 * A director without an account is reached BY LINK: a name and an address,
 * sent with the version (so a production with no director member can still
 * send one). The link is answered once and shown here to copy. A production
 * with no director member says so, and links to where one is invited
 * (Settings → Team) as the other way.
 */
'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';

import { previewWords, type MadeLink, type SendPreview, type StudioApprovals } from '../../lib/breakdown-approval';
import { LinkFields, MadeLinkNote } from './SendByLink';

type PreviewRead =
  | { state: 'loading' }
  | { state: 'unreadable'; error: string | null }
  | { state: 'refused'; error: string }
  | { state: 'ready'; preview: SendPreview };

/** What the send would change, as the server works it out now; a failed read says so and blocks nothing. */
function Preview({ read }: { read: PreviewRead }): React.ReactElement {
  if (read.state === 'loading') {
    return <p className="print-sheet__note" role="status" data-testid="approval-send-preview" data-state="loading">Comparing the breakdown on screen with the last version sent…</p>;
  }
  if (read.state === 'refused') {
    // The server refuses a send of this breakdown for this reason, so it is said alone: no document is promised.
    return <p className="print-sheet__note" data-testid="approval-send-preview" data-state="refused">{read.error}</p>;
  }
  if (read.state === 'unreadable') {
    return (
      <p className="print-sheet__note" data-testid="approval-send-preview" data-state="unreadable">
        {read.error ?? 'What changed since the last version could not be worked out.'} The document says what changed once it is sent.
      </p>
    );
  }
  const words = previewWords(read.preview);
  return (
    <div data-testid="approval-send-preview" data-state="ready">
      <p className="print-sheet__note" data-testid="approval-send-preview-headline">{words.headline}</p>
      {words.lines.length === 0 ? null : (
        <ul className="approval-list">
          {words.lines.map((line) => <li key={line.key} data-testid="approval-send-preview-line" data-kind={line.kind}>{line.text}</li>)}
        </ul>
      )}
      {words.more === 0 ? null : <p className="print-sheet__note">And {words.more} more, every one listed on the document once it is sent.</p>}
    </div>
  );
}

export function SendForApproval({ directors, scriptId, scriptFilename, onSent }: {
  directors: StudioApprovals['directors'];
  scriptId: string;
  scriptFilename: string | null;
  onSent: (sent: { id: string; version: number }) => void;
}): React.ReactElement {
  const messageId = useId();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(directors.length === 1 ? directors.map((d) => d.userId) : []));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ id: string; version: number } | null>(null);
  const [linkName, setLinkName] = useState('');
  const [linkEmail, setLinkEmail] = useState('');
  const [madeLink, setMadeLink] = useState<{ link: MadeLink; name: string; email: string } | null>(null);
  const [preview, setPreview] = useState<PreviewRead>({ state: 'loading' });
  const nobody = directors.length === 0;

  // Read again after each send: what the next one would change is then measured against the version just sent.
  useEffect(() => {
    let live = true;
    setPreview({ state: 'loading' });
    void (async () => {
      try {
        const response = await fetch(`/api/breakdown-approvals/preview?script=${encodeURIComponent(scriptId)}`);
        const body = (await response.json().catch(() => ({}))) as Partial<SendPreview> & { error?: unknown };
        if (!live) return;
        if (response.status === 409 && typeof body.error === 'string') {
          setPreview({ state: 'refused', error: body.error });
          return;
        }
        // Without the script-level numbering fact a scene's label would be a guess, so the preview is unreadable.
        if (!response.ok || typeof body.sceneCount !== 'number' || typeof body.numbered !== 'boolean') {
          setPreview({ state: 'unreadable', error: typeof body.error === 'string' ? body.error : null });
          return;
        }
        setPreview({ state: 'ready', preview: { sceneCount: body.sceneCount, numbered: body.numbered, previous: body.previous ?? null, changes: body.changes ?? null } });
      } catch {
        if (live) setPreview({ state: 'unreadable', error: null });
      }
    })();
    return () => { live = false; };
  }, [scriptId, sent]);

  const toggle = (userId: string): void => {
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId); else next.add(userId);
      return next;
    });
  };

  const send = async (): Promise<void> => {
    const byLink = linkName.trim() !== '' || linkEmail.trim() !== '';
    if (chosen.size === 0 && !byLink) {
      setError(nobody ? 'Enter the director’s name and email address to send it by link.' : 'Choose the director to send it to, or send it by link.');
      return;
    }
    setBusy(true);
    setError(null);
    setSent(null);
    setMadeLink(null);
    try {
      const response = await fetch('/api/breakdown-approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scriptId, to: [...chosen], message: message.trim() === '' ? null : message,
          link: byLink ? { name: linkName, email: linkEmail } : null,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { id?: unknown; version?: unknown; link?: Partial<MadeLink> | null; error?: unknown };
      if (!response.ok || typeof body.id !== 'string' || typeof body.version !== 'number') {
        setError(typeof body.error === 'string' ? body.error : 'The breakdown could not be sent. Try again.');
        return;
      }
      const done = { id: body.id, version: body.version };
      setSent(done);
      setMessage('');
      const l = body.link;
      if (l !== undefined && l !== null && typeof l.id === 'string' && typeof l.path === 'string' && typeof l.expiresAt === 'string') {
        setMadeLink({ link: { id: l.id, path: l.path, expiresAt: l.expiresAt, mailId: typeof l.mailId === 'string' ? l.mailId : '' }, name: linkName.trim(), email: linkEmail.trim().toLowerCase() });
        setLinkName('');
        setLinkEmail('');
      }
      onSent(done);
    } catch {
      setError('The breakdown could not be sent. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="approval-send" data-testid="approval-send" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {nobody ? (
        <p className="sstudio-side__line" data-testid="approval-no-director">
          No director with an account is on this production yet. Send it by link below, or <Link className="link" href="/settings?tab=team">invite the director in Settings → Team</Link>.
        </p>
      ) : (
        <fieldset className="approval-send__to">
          <legend className="field__label">Send to</legend>
          {directors.map((d) => (
            <label key={d.userId} className="approval-send__person">
              <input type="checkbox" checked={chosen.has(d.userId)} onChange={() => toggle(d.userId)} data-testid="approval-send-to" data-person={d.userId} />
              {' '}{d.name} <span className="print-sheet__note">{d.email}</span>
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="approval-send__to" data-testid="approval-send-by-link">
        <legend className="field__label">{nobody ? 'By link, to a director without an account' : 'Or also by link, to a director without an account (optional)'}</legend>
        <LinkFields name={linkName} email={linkEmail} onName={setLinkName} onEmail={setLinkEmail} />
      </fieldset>
      <div className="field">
        <label className="field__label" htmlFor={messageId}>Message (optional)</label>
        <textarea id={messageId} className="field__input field__input--area" rows={3} maxLength={2000} value={message}
          onChange={(e) => setMessage(e.target.value)} data-testid="approval-send-message" />
      </div>
      <p className="print-sheet__note">
        Sends the breakdown of {scriptFilename ?? 'the script on screen'} as it is now, saved as the next numbered version.
        Later changes do not alter what was sent.
      </p>
      <Preview read={preview} />
      <button type="submit" className="button button--sm" disabled={busy} data-testid="approval-send-button">
        {busy ? 'Sending…' : 'Send for approval'}
      </button>
      {error === null ? null : <p className="sstudio-side__line is-error" role="alert" data-testid="approval-send-error">{error}</p>}
      <p className="sstudio-side__line" role="status" data-testid="approval-send-done">
        {sent === null ? null : <>Sent as version {sent.version}. <Link className="link" href={`/breakdown/approvals/${sent.id}`}>Open version {sent.version}</Link></>}
      </p>
      {madeLink === null ? null : <MadeLinkNote made={madeLink.link} name={madeLink.name} email={madeLink.email} />}
    </form>
  );
}
