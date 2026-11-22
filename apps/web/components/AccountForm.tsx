'use client';

/**
 * SIGN IN, OR CREATE AN ACCOUNT AS ONE OF THE EIGHT ROLES — Update 5, Prompt 6
 * (preview36 `renderAuthRoles`, `renderAuthForm`, `doSignin`, `doSignup`).
 *
 * The role grid first; then two tabs. "Sign in" is email and password.
 * "Create account" is name, email, password and "5 quick questions for
 * <role>s" — the questions are the API's (`GET /v1/roles`), which also checks
 * the answers. Every failure that could say whether an email has an account
 * reads the same; the API decides that, this repeats it.
 *
 * Cast, crew and directors join from an invitation: opened from one, the role
 * is the invitation's and the email is the one it was sent to.
 */
import Link from 'next/link';
import { useState } from 'react';
import { FeatureOff } from './FeatureOff';
import { isOff, useFeatures } from '../lib/features';

export interface RoleQuestion { key: string; label: string; kind: 'text' | 'select' | 'multi'; options?: readonly string[] }
export interface RoleDef { key: string; label: string; description: string; questions: readonly RoleQuestion[] }
export interface InvitationFor { token: string; persona: string; email: string; inviter: string; production: string | null; organisation: string }

const OWN = new Set(['designer', 'production', 'tailor', 'freelancer', 'student']);

export function AccountForm({ roles, tab: initialTab, persona: initialPersona, next, invitation = null }: {
  roles: readonly RoleDef[];
  tab: 'signin' | 'signup';
  persona: string | null;
  /** Where to go once signed in (a path in this app); the role's home otherwise. */
  next: string | null;
  invitation?: InvitationFor | null;
}): React.ReactElement {
  const [tab, setTab] = useState<'signin' | 'signup'>(invitation === null ? initialTab : 'signup');
  const features = useFeatures();
  const [persona, setPersona] = useState<string | null>(invitation?.persona ?? initialPersona);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invitation?.email ?? '');
  const [password, setPassword] = useState('');
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const role = roles.find((r) => r.key === persona) ?? null;
  const go = (): void => {
    // Only a path in this app; anything else goes to the role's home. A full load: the cookies were just set.
    window.location.assign(next !== null && next.startsWith('/') && !next.startsWith('//') ? next : '/home');
  };

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true); setProblem(null);
    try {
      const signup = tab === 'signup';
      const r = await fetch(signup ? '/api/account/signup' : '/api/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(signup ? { persona, name, email, password, answers, ...(invitation === null ? {} : { invitation: invitation.token }) } : { email, password }),
      });
      const body = await r.json().catch(() => ({})) as { error?: string; retryAfterSeconds?: number };
      if (!r.ok) {
        setProblem(r.status === 429 ? `Too many attempts. Try again in ${body.retryAfterSeconds ?? 60} seconds.` : (body.error ?? 'That did not work. Try again.'));
        return;
      }
      go();
    } catch {
      setProblem('The studio could not be reached. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const setAnswer = (key: string, value: string | string[]): void => setAnswers((a) => ({ ...a, [key]: value }));

  return (
    <div className="acct" data-testid="account-form" data-tab={tab}>
      {invitation === null ? null : (
        <p className="acct__invite" data-testid="account-invitation">
          <b>{invitation.inviter}</b> invited you to <b>{invitation.production ?? invitation.organisation}</b> as {roles.find((r) => r.key === invitation.persona)?.label ?? invitation.persona}.
        </p>
      )}
      <div className="acct__tabs" role="tablist" aria-label="Sign in or create an account">
        <button type="button" role="tab" aria-selected={tab === 'signin'} className={`acct__tab${tab === 'signin' ? ' is-on' : ''}`} disabled={invitation !== null} onClick={() => setTab('signin')} data-testid="account-tab-signin">Sign in</button>
        <button type="button" role="tab" aria-selected={tab === 'signup'} className={`acct__tab${tab === 'signup' ? ' is-on' : ''}`} onClick={() => setTab('signup')} data-testid="account-tab-signup">Create account</button>
      </div>

      {/* Prompt 16e: sign-ups switched off by the platform team say so, in place of the form. */}
      {tab === 'signup' && isOff(features, 'signUps') ? <FeatureOff feature="signUps" /> : null}
      {tab === 'signup' && invitation === null && !isOff(features, 'signUps') ? (
        <fieldset className="acct__roles">
          <legend>I am a…</legend>
          <ul>
            {roles.map((r) => (
              <li key={r.key}>
                <button type="button" className={`acct__role${persona === r.key ? ' is-on' : ''}`} aria-pressed={persona === r.key} onClick={() => setPersona(r.key)} data-testid="account-role" data-role={r.key}>
                  <b>{r.label}</b><small>{r.description}</small>
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}

      {tab === 'signup' && isOff(features, 'signUps') ? null : (
      <form className="acct__form" onSubmit={(e) => { void submit(e); }} data-testid={tab === 'signin' ? 'sign-in' : 'sign-up'}>
        {tab === 'signup' && role !== null && invitation === null && !OWN.has(role.key) ? (
          <p className="acct__note" role="note" data-testid="account-needs-invitation">
            {role.label} accounts join a production from the invitation it sends you. Open the link in that email to sign up here.
          </p>
        ) : null}
        {tab === 'signup' ? (
          <label className="field"><span className="field__label">Your name</span>
            <input autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} data-testid="account-name" /></label>
        ) : null}
        <label className="field"><span className="field__label">Email</span>
          <input type="email" autoComplete="username" required value={email} readOnly={invitation !== null} onChange={(e) => setEmail(e.target.value)} data-testid={tab === 'signin' ? 'sign-in-email' : 'account-email'} /></label>
        <label className="field"><span className="field__label">Password</span>
          <input type="password" autoComplete={tab === 'signin' ? 'current-password' : 'new-password'} required minLength={tab === 'signup' ? 10 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} data-testid={tab === 'signin' ? 'sign-in-password' : 'account-password'} /></label>
        {tab === 'signup' && role !== null ? (
          <fieldset className="acct__questions" data-testid="account-questions">
            <legend>5 quick questions for {role.label.toLowerCase()}s</legend>
            {role.questions.map((q) => (
              <label key={q.key} className="field"><span className="field__label">{q.label}</span>
                {q.kind === 'text' ? (
                  <input value={typeof answers[q.key] === 'string' ? answers[q.key] as string : ''} onChange={(e) => setAnswer(q.key, e.target.value)} data-testid="account-answer" data-question={q.key} />
                ) : q.kind === 'select' ? (
                  <select value={typeof answers[q.key] === 'string' ? answers[q.key] as string : ''} onChange={(e) => setAnswer(q.key, e.target.value)} data-testid="account-answer" data-question={q.key}>
                    <option value="">Choose…</option>
                    {(q.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <span className="acct__multi" role="group" aria-label={q.label} data-testid="account-answer" data-question={q.key}>
                    {(q.options ?? []).map((o) => {
                      const on = Array.isArray(answers[q.key]) && (answers[q.key] as string[]).includes(o);
                      return (
                        <label key={o} className={`acct__chip${on ? ' is-on' : ''}`}>
                          <input type="checkbox" checked={on} onChange={() => setAnswer(q.key, on ? (answers[q.key] as string[]).filter((x) => x !== o) : [...(Array.isArray(answers[q.key]) ? answers[q.key] as string[] : []), o])} /> {o}
                        </label>
                      );
                    })}
                  </span>
                )}
              </label>
            ))}
          </fieldset>
        ) : null}
        {problem === null ? null : <p className="field__error" role="alert" data-testid={tab === 'signin' ? 'sign-in-error' : 'sign-up-error'}>{problem}</p>}
        <button className="button button--primary" type="submit" disabled={busy || (tab === 'signup' && role === null)} data-testid={tab === 'signin' ? 'sign-in-submit' : 'sign-up-submit'}>
          {busy ? 'One moment…' : tab === 'signin' ? 'Sign in' : role === null ? 'Choose your role above' : `Create my ${role.label.toLowerCase()} account`}
        </button>
        {tab === 'signin' ? <p className="acct__small"><Link href="/forgot" data-testid="account-forgot">Forgot your password?</Link></p> : null}
        <p className="acct__small"><Link href="/roles">What each of the eight roles does</Link></p>
      </form>
      )}
    </div>
  );
}
