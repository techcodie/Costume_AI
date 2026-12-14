'use client';

/** The unsubscribe page's choice (app/unsubscribe/page.tsx): one button, and the way back. */
import { useState } from 'react';

type State = 'subscribed' | 'unsubscribed' | 'not_subscribed';

export function UnsubscribeChoice({ token, email, state: first }: { token: string; email: string; state: State }): React.ReactElement {
  const [state, setState] = useState<State>(first);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const choose = async (on: boolean): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const r = await fetch(`/api/unsubscribe/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) }).catch(() => null);
    const body = r === null ? null : ((await r.json().catch(() => null)) as { state?: string; error?: string } | null);
    setBusy(false);
    if (r === null || !r.ok || (body?.state !== 'subscribed' && body?.state !== 'unsubscribed')) { setProblem(body?.error ?? 'This could not be saved. Try again.'); return; }
    setState(body.state);
  };
  return (
    <div className="acct" data-testid="unsub" data-state={state}>
      {state === 'unsubscribed' ? (
        <>
          <p role="status" data-testid="unsub-done">{email} is unsubscribed. You will get no more newsletters or offers from Costume AI Studio.</p>
          <p>Emails about your own account, like a password reset or an order, still come.</p>
          <button type="button" className="button" disabled={busy} onClick={() => void choose(true)} data-testid="unsub-again">Subscribe again</button>
        </>
      ) : (
        <>
          <p>{state === 'subscribed' ? `${email} gets newsletters and offers from Costume AI Studio.` : `Stop newsletters and offers to ${email}.`}</p>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void choose(false)} data-testid="unsub-go">Unsubscribe</button>
        </>
      )}
      {problem === null ? null : <p className="field__error" role="alert">{problem}</p>}
    </div>
  );
}
