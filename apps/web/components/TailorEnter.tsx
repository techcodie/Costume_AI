'use client';

/**
 * "Open the desk" — the one button on a workshop's link (Update 3, Prompt 4b).
 *
 * Opening the link does not sign in by itself: a chat app's link preview
 * fetches the address, and a preview must not use up — or record a use of — a
 * link nobody has clicked. The click posts the link; the page then REPLACES
 * itself with the desk, so the link is not left in the back history.
 *
 * KEEPING IT ON YOUR ACCOUNT (D34; preview36 completion). When this browser is
 * signed in to a tailor's own account, the first button keeps the desk on that
 * account once, then opens it: afterwards the account's own sign-in opens the
 * desk. "Open without keeping it" is the link's way in, unchanged — and with no
 * tailor's account signed in, that is the only button, as before.
 */
import { useEffect, useState } from 'react';

export function TailorEnter({ token, account = null }: { token: string; account?: { name: string } | null }): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const enter = async (keep: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(keep ? '/api/workshop-desks/claim' : '/api/tailor-enter', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }),
      }).catch(() => null);
      const answer = await r?.json().catch(() => ({})) as { ok?: boolean; error?: string; retryAfterSeconds?: number } | undefined;
      if (r?.status === 429) {
        // Too many attempts from here: waiting is the answer, so say how long, as the member's sign-in does.
        const wait = typeof answer?.retryAfterSeconds === 'number' ? answer.retryAfterSeconds : 60;
        setError(`Too many attempts. Try again in ${wait} second${wait === 1 ? '' : 's'}.`);
        return;
      }
      if (r === null || r === undefined || !r.ok || answer?.ok !== true) {
        setError(answer?.error ?? 'This link does not open a workshop desk. Ask for a new one.');
        return;
      }
      window.location.replace('/tailor');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="desk__enter">
      {account === null ? null : (
        <>
          <button type="button" className="button button--primary" disabled={busy || !hydrated} data-testid="desk-enter-keep" onClick={() => { void enter(true); }}>
            {busy ? 'Opening…' : 'Open and keep on my account'}
          </button>
          <p className="know__hint" data-testid="desk-enter-account">Afterwards, signing in as {account.name} opens this desk; the link keeps working too.</p>
        </>
      )}
      <button type="button" className={account === null ? 'button' : 'button button--ghost'} disabled={busy || !hydrated} data-testid="desk-enter-open" onClick={() => { void enter(false); }}>
        {busy ? 'Opening…' : account === null ? 'Open the desk' : 'Open without keeping it'}
      </button>
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-enter-error">{error}</p>}
    </div>
  );
}
