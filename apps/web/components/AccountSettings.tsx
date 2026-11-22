'use client';

/**
 * YOUR ACCOUNT — Update 5, Prompt 6: your name, your role's answers (checked by
 * the API against the role's questions), a new password (which ends every
 * other sign-in), and your sessions, each with Revoke.
 */
import { useEffect, useState } from 'react';

import { usePreference } from '../lib/use-knowledge';
import type { RoleDef } from './AccountForm';
import { NUDGES_PREFERENCE } from './CostumeAiHelper';

interface Session { id: string; userAgent: string | null; lastSeenAt: string; current: boolean }

async function call(method: string, path: string, body?: unknown): Promise<{ ok: boolean; error: string | null; body: Record<string, unknown> }> {
  try {
    const r = await fetch(`/api/account/${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const b = r.status === 204 ? {} : await r.json().catch(() => ({})) as Record<string, unknown>;
    return { ok: r.ok, error: typeof b['error'] === 'string' ? b['error'] : r.ok ? null : `The studio answered ${r.status}.`, body: b };
  } catch {
    return { ok: false, error: 'The studio could not be reached.', body: {} };
  }
}

export function AccountSettings({ role, name: initialName, email, answers: initialAnswers }: {
  role: RoleDef | null; name: string; email: string; answers: Record<string, string | string[]>;
}): React.ReactElement {
  const [name, setName] = useState(initialName);
  const [answers, setAnswers] = useState(initialAnswers);
  const [saved, setSaved] = useState<string | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pwSaid, setPwSaid] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[] | null | 'unread'>(null);
  // Update 5, Prompt 10b: the Costume AI helper's first-visit tips, the same switch as the helper's own.
  const nudges = usePreference<boolean>(NUDGES_PREFERENCE, true);

  const loadSessions = (): void => {
    void call('GET', 'sessions').then((r) => setSessions(r.ok ? (r.body['sessions'] as Session[]) : 'unread'));
  };
  useEffect(loadSessions, []);

  return (
    <div className="acct acct--wide" data-testid="account-settings">
      <section className="acct__section" aria-label="You">
        <h3 className="acct__h">You</h3>
        <label className="field"><span className="field__label">Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} data-testid="account-settings-name" /></label>
        <p className="know__hint">Email: {email}</p>
        {role === null ? null : role.questions.map((q) => (
          <label key={q.key} className="field"><span className="field__label">{q.label}</span>
            {q.kind === 'select' ? (
              <select value={typeof answers[q.key] === 'string' ? answers[q.key] as string : ''} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} data-testid="account-settings-answer" data-question={q.key}>
                <option value="">Not answered</option>
                {(q.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : q.kind === 'multi' ? (
              <span className="acct__multi" role="group" aria-label={q.label} data-testid="account-settings-answer" data-question={q.key}>
                {(q.options ?? []).map((o) => {
                  const list = Array.isArray(answers[q.key]) ? answers[q.key] as string[] : [];
                  const on = list.includes(o);
                  return <label key={o} className={`acct__chip${on ? ' is-on' : ''}`}><input type="checkbox" checked={on} onChange={() => setAnswers({ ...answers, [q.key]: on ? list.filter((x) => x !== o) : [...list, o] })} /> {o}</label>;
                })}
              </span>
            ) : (
              <input value={typeof answers[q.key] === 'string' ? answers[q.key] as string : ''} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} data-testid="account-settings-answer" data-question={q.key} />
            )}
          </label>
        ))}
        <button type="button" className="button button--primary" data-testid="account-settings-save" onClick={() => {
          setSaved(null);
          void call('PATCH', 'me', { name, answers }).then((r) => setSaved(r.ok ? 'Saved.' : `Not saved: ${r.error ?? ''}`));
        }}>Save</button>
        {saved === null ? null : <p role="status" data-testid="account-settings-saved">{saved}</p>}
      </section>

      <section className="acct__section" aria-label="Password">
        <h3 className="acct__h">Password</h3>
        <label className="field"><span className="field__label">Current password</span>
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} data-testid="account-password-current" /></label>
        <label className="field"><span className="field__label">New password (at least 10 characters)</span>
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} data-testid="account-password-next" /></label>
        <button type="button" className="button" data-testid="account-password-save" onClick={() => {
          void call('POST', 'password', { current, next }).then((r) => {
            setPwSaid(r.ok ? 'Changed. Every other sign-in has ended.' : (r.error ?? 'Not changed.'));
            if (r.ok) { setCurrent(''); setNext(''); loadSessions(); }
          });
        }}>Change my password</button>
        {pwSaid === null ? null : <p role="status" data-testid="account-password-said">{pwSaid}</p>}
      </section>

      <section className="acct__section" aria-label="Costume AI tips">
        <h3 className="acct__h">Costume AI tips</h3>
        <label className="acct__chip">
          <input type="checkbox" checked={nudges.value !== false} disabled={nudges.state !== 'ready'}
            onChange={(e) => { void nudges.save(e.target.checked); }} data-testid="account-ask-nudges" />
          {' '}Show a tip from the Costume AI helper the first time I open a section
        </label>
        {nudges.state === 'unavailable' ? <p role="alert">This setting could not be read.</p> : null}
      </section>

      <section className="acct__section" aria-label="Where you are signed in">
        <h3 className="acct__h">Where you are signed in</h3>
        {sessions === null ? <p className="know__hint">Reading…</p> : sessions === 'unread' ? <p role="alert">Your sessions could not be read.</p> : (
          <ul className="acct__sessions">
            {sessions.map((s) => (
              <li key={s.id} data-testid="account-session" data-session={s.id}>
                <span>{s.userAgent ?? 'A browser'}{s.current ? ' — this one' : ''}</span>
                <small>Last seen {new Date(s.lastSeenAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                {s.current ? null : (
                  <button type="button" className="acct__link" data-testid="account-session-revoke" onClick={() => {
                    void call('DELETE', `sessions/${s.id}`).then(loadSessions);
                  }}>Revoke</button>
                )}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="button button--ghost" data-testid="account-sign-out" onClick={() => {
          void call('POST', 'logout', {}).then(() => window.location.assign('/sign-in'));
        }}>Sign out</button>
      </section>
    </div>
  );
}
