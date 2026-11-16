'use client';

/**
 * WORKSHOP ACCESS, on a workshop's profile hero (Update 3, Prompt 4b, D8 = A):
 * the links that open this workshop's own desk — each by its label, with who
 * issued it and when, when it was last opened, and whether it was revoked —
 * and Issue a link / Revoke.
 *
 * A link carries a secret, and the API returns it ONCE, in the reply to the
 * issue; only its hash is stored. So the full address is shown here once, with
 * Copy, and forgotten when the dialog closes. A lost link is revoked and a new
 * one issued — nothing can show the old one again.
 */
import { useCallback, useRef, useState } from 'react';

import { addedBy } from '../lib/tailors';
import { ConfirmAction } from './ConfirmAction';

interface AccessLink {
  id: string; label: string; createdAt: string | null; createdBy: string | null;
  lastUsedAt: string | null; revokedAt: string | null; revokedBy: string | null; state: 'live' | 'revoked';
}

const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function WorkshopAccess({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [links, setLinks] = useState<AccessLink[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [label, setLabel] = useState('');
  const [issued, setIssued] = useState<{ id: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setFailed(false);
    const r = await fetch(`/api/tailors/${vendorId}/access-links`).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { links?: AccessLink[] } | null;
    if (r === null || !r.ok || body?.links === undefined) { setFailed(true); return; }
    setLinks(body.links);
  }, [vendorId]);

  const open = (): void => {
    setError(null); setIssued(null); setCopied(false); setLinks(null);
    setIsOpen(true);
    ref.current?.showModal();
    void load();
  };

  const issue = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null); setCopied(false); setBusy(true);
    try {
      const r = await fetch(`/api/tailors/${vendorId}/access-links`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: label.trim() }),
      });
      const body = await r.json().catch(() => ({})) as { link?: AccessLink; path?: string; error?: string };
      if (!r.ok || body.link === undefined || body.path === undefined) { setError(body.error ?? `No link was issued (${r.status}).`); return; }
      setIssued({ id: body.link.id, url: `${window.location.origin}${body.path}` });
      setLabel('');
      await load();
    } catch {
      setError('The request could not be sent. No link was issued — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string): Promise<void> => {
    setError(null);
    const r = await fetch(`/api/vendor-access-links/${id}`, { method: 'DELETE' }).catch(() => null);
    if (r === null || !r.ok) {
      const body = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
      setError(body?.error ?? 'The link was not revoked. Try again.');
      return;
    }
    if (issued?.id === id) setIssued(null);
    await load();
  };

  const copy = async (): Promise<void> => {
    if (issued === null) return;
    try {
      await navigator.clipboard.writeText(issued.url);
      setCopied(true);
    } catch {
      setError('This browser did not allow copying. Select the link above and copy it by hand.');
    }
  };

  return (
    <>
      <button type="button" className="button button--ghost button--sm" data-testid="workshop-access" onClick={open}>
        Workshop access
      </button>
      <dialog ref={ref} className="tlib__dialog" aria-labelledby="workshop-access-title" data-testid="workshop-access-dialog"
        onClose={() => { setIsOpen(false); setIssued(null); setCopied(false); }}>
        {isOpen ? (
          <div className="tlib__form">
            <h2 id="workshop-access-title" className="tlib__dialog-title">Workshop access — {vendorName}</h2>
            <p className="tsend__hint" data-testid="workshop-access-sentence">
              Whoever has this link can open the workshop&rsquo;s desk. Send it privately, and revoke it here if it leaks.
            </p>

            {issued === null ? null : (
              <div className="desk__issued" data-testid="workshop-access-issued" data-link={issued.id}>
                <label className="phx__label" htmlFor="workshop-access-url">The link — shown this once</label>
                <input id="workshop-access-url" className="phx__input" readOnly value={issued.url} data-testid="workshop-access-url"
                  onFocus={(e) => e.currentTarget.select()} />
                <div className="tlib__dialog-actions">
                  <span className="tsend__hint" role="status">{copied ? 'Copied.' : ''}</span>
                  <button type="button" className="button button--sm" data-testid="workshop-access-copy" onClick={() => { void copy(); }}>Copy link</button>
                </div>
                <p className="tsend__hint">It is not stored, so it cannot be shown again. If it is lost, revoke it and issue another.</p>
              </div>
            )}

            <form className="desk__issue-row" onSubmit={(e) => { void issue(e); }}>
              <label className="phx__label" htmlFor="workshop-access-label">Where is the link going?</label>
              <input id="workshop-access-label" className="phx__input" value={label} maxLength={80} data-testid="workshop-access-label"
                placeholder="e.g. Sent to the master tailor on WhatsApp" onChange={(e) => setLabel(e.target.value)} />
              <button type="submit" className="button button--sm" disabled={busy || label.trim() === ''} data-testid="workshop-access-issue">
                {busy ? 'Issuing…' : 'Issue a link'}
              </button>
            </form>

            {error === null ? null : <p className="tlib__error" role="alert" data-testid="workshop-access-error">{error}</p>}

            {failed ? (
              <p className="tlib__error" role="alert" data-testid="workshop-access-failed">
                The links could not be read. This is a failed request, not an empty list.
              </p>
            ) : links === null ? (
              <p className="tsend__hint">Reading the links…</p>
            ) : links.length === 0 ? (
              <p className="tsend__hint" data-testid="workshop-access-none">No link has been issued for this workshop.</p>
            ) : (
              <ul className="desk__links" data-testid="workshop-access-links">
                {links.map((l) => (
                  <li key={l.id} className={`desk__link${l.state === 'revoked' ? ' is-revoked' : ''}`} data-testid="workshop-access-link"
                    data-link={l.id} data-state={l.state}>
                    <div className="desk__link-text">
                      <b>{l.label}</b>
                      <small>Issued by {addedBy(l.createdBy ?? 'a member', l.createdAt)}</small>
                      <small>{l.lastUsedAt === null ? 'Never opened' : `Last opened ${day(l.lastUsedAt)}`}</small>
                      {l.state === 'revoked'
                        ? <small data-testid="workshop-access-revoked">Revoked by {addedBy(l.revokedBy ?? 'a member', l.revokedAt)}</small>
                        : null}
                    </div>
                    {l.state === 'live' ? (
                      <ConfirmAction label="Revoke" confirmLabel="Revoke this link" testid="workshop-access-revoke"
                        className="button button--ghost button--sm"
                        consequence="Whoever holds it loses the desk on their next click."
                        onConfirm={() => { void revoke(l.id); }} />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}

            <div className="tlib__dialog-actions">
              <button type="button" className="button button--ghost button--sm" data-testid="workshop-access-close" onClick={() => ref.current?.close()}>Close</button>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
