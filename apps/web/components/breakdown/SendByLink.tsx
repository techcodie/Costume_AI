/**
 * A DIRECTOR'S LINK — the breakdown, for a director with no account here (0233).
 *
 * `SendByLink` makes a link to the newest version (POST /api/breakdown-approvals/
 * <id>/links); `MadeLinkNote` shows a link once it is made, by this form or with
 * a send. The link is answered ONCE: only its secret's hash is kept, so it is
 * shown here to copy, and a lost one is replaced by making another.
 *
 * The server mails it to the address given. Whether that mail leaves depends on
 * the studio's email being set up, which this form cannot see, so it says so in
 * words rather than claiming the mail was sent.
 *
 * `WithdrawLinks` lists a version's links that still open it, each with a way to
 * withdraw it — for a link sent to the wrong address, or forwarded too far.
 */
'use client';

import { useId, useState } from 'react';

import { utcDateTime } from '../../lib/format';
import { linkStanding, type ApprovalLink, type MadeLink } from '../../lib/breakdown-approval';

/** The link just made: the address to copy, until when it works, and where the mail went. */
export function MadeLinkNote({ made, name, email }: { made: Pick<MadeLink, 'path' | 'expiresAt'>; name: string; email: string }): React.ReactElement {
  const urlId = useId();
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const url = typeof window === 'undefined' ? made.path : `${window.location.origin}${made.path}`;
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };
  return (
    <div className="approval-link" data-testid="approval-link-made">
      <label className="field__label" htmlFor={urlId}>Link for {name}</label>
      <div className="approval-link__row">
        <input id={urlId} className="field__input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} data-testid="approval-link-url" />
        <button type="button" className="button button--ghost button--sm" onClick={() => { void copy(); }} data-testid="approval-link-copy">
          Copy the link
        </button>
      </div>
      <p className="print-sheet__note" role="status">
        {copied === 'yes' ? 'Copied. ' : copied === 'failed' ? 'It could not be copied here: select it and copy it. ' : ''}
        A mail with this link is queued to {email}. If email is not set up for this studio it is not sent, so send the link
        yourself. It works until {utcDateTime(made.expiresAt)}, opens this version only, and is shown this once.
      </p>
    </div>
  );
}

/** The two fields a director's link needs, shared by the send form and this one. */
export function LinkFields({ name, email, onName, onEmail }: {
  name: string; email: string; onName: (v: string) => void; onEmail: (v: string) => void;
}): React.ReactElement {
  const nameId = useId();
  const emailId = useId();
  return (
    <>
      <div className="field">
        <label className="field__label" htmlFor={nameId}>Director’s name</label>
        <input id={nameId} className="field__input" maxLength={120} autoComplete="off" value={name}
          onChange={(e) => onName(e.target.value)} data-testid="approval-link-name" />
      </div>
      <div className="field">
        <label className="field__label" htmlFor={emailId}>Their email address</label>
        <input id={emailId} className="field__input" type="email" maxLength={320} autoComplete="off" value={email}
          onChange={(e) => onEmail(e.target.value)} data-testid="approval-link-email" />
      </div>
    </>
  );
}

export function SendByLink({ approvalId, version, onMade }: { approvalId: string; version: number; onMade: () => void }): React.ReactElement {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ link: MadeLink; name: string; email: string } | null>(null);

  const submit = async (): Promise<void> => {
    if (name.trim() === '' || email.trim() === '') { setError('Enter the director’s name and email address.'); return; }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/breakdown-approvals/${encodeURIComponent(approvalId)}/links`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email }),
      });
      const body = (await response.json().catch(() => ({}))) as Partial<MadeLink> & { error?: unknown };
      if (!response.ok || typeof body.id !== 'string' || typeof body.path !== 'string' || typeof body.expiresAt !== 'string') {
        setError(typeof body.error === 'string' ? body.error : 'The link could not be made. Try again.');
        return;
      }
      setMade({ link: { id: body.id, path: body.path, expiresAt: body.expiresAt, mailId: typeof body.mailId === 'string' ? body.mailId : '' }, name: name.trim(), email: email.trim().toLowerCase() });
      setName('');
      setEmail('');
      onMade();
    } catch {
      setError('The link could not be made. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="approval-send" data-testid="approval-link-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <p className="print-sheet__note">
        For a director without an account here. The link opens version {version} only; whoever holds it can approve it or
        request changes, as the director named here.
      </p>
      <LinkFields name={name} email={email} onName={setName} onEmail={setEmail} />
      <button type="submit" className="button button--sm" disabled={busy} data-testid="approval-link-make">
        {busy ? 'Making the link…' : `Make the link to version ${version}`}
      </button>
      {error === null ? null : <p className="sstudio-side__line is-error" role="alert" data-testid="approval-link-error">{error}</p>}
      {made === null ? null : <MadeLinkNote made={made.link} name={made.name} email={made.email} />}
    </form>
  );
}

/** The links of one version that still open it, each with its Withdraw button; nothing at all when there are none. */
export function WithdrawLinks({ approvalId, links, onWithdrawn }: {
  approvalId: string;
  links: readonly ApprovalLink[];
  onWithdrawn: () => void;
}): React.ReactElement | null {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = links.filter((l) => {
    const standing = linkStanding(l);
    return standing === 'opened' || standing === 'not opened yet';
  });
  if (live.length === 0 && error === null) return null;

  const withdraw = async (link: ApprovalLink): Promise<void> => {
    setBusy(link.id);
    setError(null);
    try {
      const response = await fetch(`/api/breakdown-approvals/${encodeURIComponent(approvalId)}/links/${encodeURIComponent(link.id)}/withdraw`, { method: 'POST' });
      const body = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (!response.ok) {
        setError(typeof body.error === 'string' ? body.error : 'The link could not be withdrawn. Try again.');
        return;
      }
      onWithdrawn();
    } catch {
      setError('The link could not be withdrawn. Check the connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-testid="approval-links">
      <ul className="approval-list">
        {live.map((l) => (
          <li key={l.id} data-testid="approval-link-live" data-link={l.id}>
            {l.name}, by link ({linkStanding(l)}) · works until {utcDateTime(l.expiresAt)}{' '}
            <button type="button" className="button button--ghost button--sm" disabled={busy !== null}
              onClick={() => { void withdraw(l); }} data-testid="approval-link-withdraw">
              Withdraw {l.name}’s link
            </button>
          </li>
        ))}
      </ul>
      {error === null ? null : <p className="sstudio-side__line is-error" role="alert" data-testid="approval-link-withdraw-error">{error}</p>}
    </div>
  );
}
