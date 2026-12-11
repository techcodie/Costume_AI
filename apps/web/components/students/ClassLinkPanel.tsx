/**
 * THE CLASS JOIN LINK (0191), on the registrations page, for the people who
 * teach in the studio (owners, admins and designers; never a student
 * account — the API answers `canManage: false` and this renders nothing).
 *
 * The link is shown ONCE, when it is made: the studio keeps only a hash of it.
 * After that this says until when it works, and "Make a new link" replaces it
 * (the old one stops) when it needs sharing again.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { day, type ClassLinkView, type MadeClassLink } from '../../lib/student-registration';

export function ClassLinkPanel(): React.ReactElement | null {
  const [view, setView] = useState<ClassLinkView | null>(null);
  const [made, setMade] = useState<MadeClassLink | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    const r = await fetch('/api/students/invites', { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) { setNote('The class link could not be read just now.'); return; }
    setView((await r.json()) as ClassLinkView);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (method: 'POST' | 'DELETE', path: string): Promise<void> => {
    setBusy(true);
    setNote(null);
    setCopied(false);
    const r = await fetch(`/api/students/${path}`, { method, headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) {
      const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
      setNote(b?.error ?? 'That did not work just now. Try again in a moment.');
      return;
    }
    setMade(method === 'POST' ? (await r.json()) as MadeClassLink : null);
    await load();
  };

  const copy = async (url: string): Promise<void> => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setNote('Copying was not allowed here: select the link and copy it.'); }
  };

  if (view === null) return note === null ? null : <p className="streg__alert" role="alert" data-testid="streg-link-error">{note}</p>;
  if (!view.canManage) return null;
  const link = view.link;
  const state = link === null ? 'none' : link.expired ? 'expired' : 'live';

  return (
    <section className="streg__invite" data-testid="streg-link" data-state={state}>
      <h3 className="stu__panel-title">Class join link</h3>
      <p className="stu__mini">
        Give it to your class. A student who opens it joins this studio as a student, registers, and you approve them here.
        It works for 30 days, and only one works at a time.
      </p>
      {made !== null ? (
        <div className="streg__made" data-testid="streg-link-made">
          <label className="streg__field streg__field--full">
            <span>Your class link</span>
            <input className="phx__input" readOnly value={made.url} onFocus={(e) => e.target.select()} data-testid="streg-link-url" />
          </label>
          <div className="streg__actions">
            <button type="button" className="button button--small" onClick={() => { void copy(made.url); }} data-testid="streg-link-copy">{copied ? 'Copied' : 'Copy the link'}</button>
          </div>
          <p className="stu__mini stu__mini--warn">Copy it now: the studio keeps only a fingerprint of it, so it cannot be shown again. Make a new link to share it later.</p>
        </div>
      ) : null}
      {link === null ? (
        <p className="stu__mini" data-testid="streg-link-none">There is no class link now.</p>
      ) : (
        <p className="stu__mini" data-testid="streg-link-until">
          {link.expired ? `The link made by ${link.madeBy} expired on ${day(link.expiresAt)}.` : `A link made by ${link.madeBy} on ${day(link.createdAt)} works until ${day(link.expiresAt)}.`}
        </p>
      )}
      <div className="streg__actions">
        {link === null || link.expired
          ? <button type="button" className="button button--small" disabled={busy} onClick={() => { void act('POST', 'invites'); }} data-testid="streg-link-make">Make a class link</button>
          : (
            <>
              <button type="button" className="button button--small" disabled={busy} onClick={() => { void act('POST', 'invites/regenerate'); }} data-testid="streg-link-regenerate">Make a new link (this one stops)</button>
              <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => { void act('DELETE', 'invites'); }} data-testid="streg-link-stop">Stop the link</button>
            </>
          )}
      </div>
      {note !== null ? <p className="streg__alert" role="alert" data-testid="streg-link-note">{note}</p> : null}
    </section>
  );
}
