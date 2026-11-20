'use client';

/**
 * "Check your inbox to confirm <email>", with Resend — until the account's
 * email is confirmed (Update 5, Prompt 6). Inviting, publishing and paying
 * wait for it, and the API refuses them until then. Only accounts made with
 * a role carry it; an account from before roles is not asked.
 */
import { useState } from 'react';

export function VerifyBanner({ email }: { email: string }): React.ReactElement {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <p className="acct__banner" role="status" data-testid="verify-banner">
      Check your inbox to confirm <b>{email}</b>. Inviting people, publishing and paying wait for it.{' '}
      <button type="button" className="acct__link" data-testid="verify-resend" onClick={() => {
        void fetch('/api/account/verify-resend', { method: 'POST' }).then(async (r) => {
          const b = await r.json().catch(() => ({})) as { error?: string; verified?: boolean };
          setSaid(r.ok ? (b.verified === true ? 'Already confirmed — refresh the page.' : 'Sent again.') : (b.error ?? 'It could not be sent; try again.'));
        });
      }}>Resend</button>
      {said === null ? null : <span data-testid="verify-resend-said"> {said}</span>}
    </p>
  );
}
