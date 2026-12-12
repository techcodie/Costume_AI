'use client';

/**
 * On the sign-in page, for a browser that is already signed in: who it is, and Sign out in one click.
 *
 * Signing in below as somebody else also works (the new session's cookies replace the old ones), but nothing on the
 * page said an account was open, so a person wanting a second account in the same browser profile went looking for
 * a way out first and could not find one (13 December 2026).
 */
import { useEffect, useState } from 'react';

import { signOut } from '../lib/sign-out';

export function SignedInNote({ who }: { who: string }): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return (
    <div className="acct__note signin__who" role="note" data-testid="sign-in-signed-in-as">
      <span>You are signed in as <b>{who}</b>. Sign in below to switch to another account, or sign out.</span>
      <button type="button" className="button button--ghost button--sm" disabled={!hydrated || busy} data-testid="sign-in-sign-out"
        onClick={() => { setBusy(true); void signOut(); }}>
        Sign out
      </button>
    </div>
  );
}
