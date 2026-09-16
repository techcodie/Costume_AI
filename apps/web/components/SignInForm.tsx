'use client';

/**
 * The sign-in screen.
 *
 * ── ONE MESSAGE FOR EVERY FAILURE ──
 *
 * Wrong email, wrong password, unknown field, malformed request: the API
 * answers all of them identically and this renders what it says without
 * elaborating. "No account with that email" is the classic mistake — it turns
 * the form into a lookup for which addresses are real, and with a single
 * credential the email is the half worth discovering.
 *
 * The 429 is the one exception, and only because it has to be: a user who
 * cannot sign in needs to know that waiting is the answer. It carries how long
 * and nothing about which account.
 *
 * ── WHAT IS ABSENT, NOT DISABLED ──
 *
 * No "forgot password" — there is no email to send one to and no reset flow;
 * a greyed-out link would promise a recovery that does not exist. No "create
 * account" — there is no signup, by design, and `no-signup.test.ts` asserts
 * the route table contains nothing that could create a user or an org. A
 * disabled control is a claim that the feature exists and is switched off.
 * These do not exist, so nothing renders.
 */
import { useCallback, useState } from 'react';
import { webFetch } from '../lib/base-path';

type Phase = 'idle' | 'submitting' | 'error';

export function SignInForm(): React.ReactElement {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const submit = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
    setPhase('submitting');
    setMessage(null);
    try {
      const response = await webFetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (response.ok) {
        /*
         * A FULL RELOAD, not a router push. The cookies were set by the
         * response that just arrived and every page here is a server
         * component: a client-side navigation would re-render against the
         * session the page was built with, which is no session.
         */
        window.location.reload();
        return;
      }
      const body = await response.json().catch(() => ({})) as {
        error?: string; retryAfterSeconds?: number;
      };
      if (response.status === 429) {
        const wait = typeof body.retryAfterSeconds === 'number' ? body.retryAfterSeconds : 60;
        setMessage(`Too many attempts. Try again in ${wait} second${wait === 1 ? '' : 's'}.`);
      } else {
        setMessage(body.error ?? 'Email or password is incorrect.');
      }
      setPhase('error');
    } catch {
      setMessage('Could not reach the sign-in service.');
      setPhase('error');
    }
  }, [email, password]);

  return (
    <form className="panel" onSubmit={submit} data-testid="sign-in">
      <div className="panel__eyebrow">SIGN IN</div>
      <h2 className="panel__headline">Costume AI</h2>

      <label className="field" htmlFor="signin-email">
        <span className="field__label">Email</span>
        <input
          id="signin-email"
          data-testid="sign-in-email"
          type="email"
          name="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>

      <label className="field" htmlFor="signin-password">
        <span className="field__label">Password</span>
        <input
          id="signin-password"
          data-testid="sign-in-password"
          type="password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>

      {/*
        role="alert" so a screen reader is told the attempt failed. The visible
        text and the announced text are THE SAME STRING — this repo has already
        been bitten by an accessible name carrying a different claim from the
        label beside it, and a login is the worst place for that.
      */}
      {message === null ? null : (
        <p className="field__error" role="alert" data-testid="sign-in-error">{message}</p>
      )}

      <button className="button" type="submit" data-testid="sign-in-submit" disabled={phase === 'submitting'}>
        {phase === 'submitting' ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
