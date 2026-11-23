'use client';

/**
 * The small account forms (Update 5, Prompt 6): confirming an email from its
 * link, asking for a password reset, choosing a new password, and accepting
 * an invitation while signed in. Each posts to /api/account and says what
 * happened in words.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

async function post(path: string, body: unknown): Promise<{ ok: boolean; status: number; error: string | null; body: Record<string, unknown> }> {
  try {
    const r = await fetch(`/api/account/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await r.json().catch(() => ({})) as Record<string, unknown>;
    return { ok: r.ok, status: r.status, error: typeof answer['error'] === 'string' ? answer['error'] : null, body: answer };
  } catch {
    return { ok: false, status: 0, error: 'The studio could not be reached. Try again.', body: {} };
  }
}

export function VerifyEmail({ token }: { token: string | null }): React.ReactElement {
  const [state, setState] = useState<'working' | 'done' | 'failed'>(token === null ? 'failed' : 'working');
  const [message, setMessage] = useState(token === null ? 'This link has no token in it. Open the link from the email again.' : '');
  useEffect(() => {
    if (token === null) return;
    void post('verify', { token }).then((r) => {
      setState(r.ok ? 'done' : 'failed');
      setMessage(r.ok ? 'Your email is confirmed.' : (r.error ?? 'This link has expired or was already used.'));
    });
  }, [token]);
  return (
    <div className="acct" data-testid="verify" data-state={state}>
      <p role={state === 'failed' ? 'alert' : 'status'}>{state === 'working' ? 'Confirming your email…' : message}</p>
      {state === 'working' ? null : <p><Link className="button" href="/">Go to your home</Link></p>}
    </div>
  );
}

export function ForgotPassword(): React.ReactElement {
  const [email, setEmail] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="acct acct__form" data-testid="forgot" onSubmit={(e) => {
      e.preventDefault(); setBusy(true);
      void post('forgot', { email }).then((r) => { setBusy(false); setSaid(typeof r.body['message'] === 'string' ? r.body['message'] : (r.error ?? 'Try again.')); });
    }}>
      <label className="field"><span className="field__label">Your email</span>
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="forgot-email" /></label>
      <button className="button button--primary" type="submit" disabled={busy} data-testid="forgot-submit">Send me a link</button>
      {said === null ? null : <p role="status" data-testid="forgot-said">{said}</p>}
      <p className="acct__small"><Link href="/sign-in">Back to sign in</Link></p>
    </form>
  );
}

export function ResetPassword({ token }: { token: string }): React.ReactElement {
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  if (state === 'done') {
    return <div className="acct" data-testid="reset-done"><p role="status">Your password is changed, and every other sign-in has ended.</p><p><Link className="button" href="/sign-in">Sign in</Link></p></div>;
  }
  return (
    <form className="acct acct__form" data-testid="reset" onSubmit={(e) => {
      e.preventDefault(); setState('busy'); setProblem(null);
      void post('reset', { token, password }).then((r) => { if (r.ok) setState('done'); else { setState('idle'); setProblem(r.error ?? 'Try again.'); } });
    }}>
      <label className="field"><span className="field__label">A new password (at least 10 characters)</span>
        <input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="reset-password" /></label>
      {problem === null ? null : <p className="field__error" role="alert" data-testid="reset-error">{problem}</p>}
      <button className="button button--primary" type="submit" disabled={state === 'busy'} data-testid="reset-submit">Change my password</button>
    </form>
  );
}

export function AcceptInvitation({ token, label }: { token: string; label: string }): React.ReactElement {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="acct" data-testid="invite-accept">
      <button type="button" className="button button--primary" disabled={busy} data-testid="invite-accept-submit" onClick={() => {
        setBusy(true);
        void post(`invitations/${encodeURIComponent(token)}/accept`, {}).then((r) => {
          // `/` opens the role's own home (lib/role-nav.ts `homeFor`), as signing in does.
          if (r.ok) { window.location.assign('/'); return; }
          setBusy(false); setProblem(r.error ?? 'The invitation could not be accepted.');
        });
      }}>{label}</button>
      {problem === null ? null : <p className="field__error" role="alert" data-testid="invite-error">{problem}</p>}
    </div>
  );
}
