'use client';

/**
 * SIGN IN, OR CREATE AN ACCOUNT AS ONE OF THE EIGHT ROLES — Update 5, Prompt 6
 * (preview36 `renderAuthRoles`, `renderAuthForm`, `doSignin`, `doSignup`),
 * laid out as Prompt 18 draws it (Figures 7 and 8).
 *
 * FIRST THE ROLES, AS THE HTML DOES. "Inside the studio" (eight areas, not
 * links: nothing opens before sign-in; choosing one lights the roles that use
 * it), "Sign in to CostumeAI", and the eight role cards — one tab stop, the
 * arrow keys move between them, Enter opens one. Each card's name is its
 * title; its description is read as its description (`aria-describedby`).
 *
 * THEN THE CHOSEN ROLE'S FORM: "← Change role", the role's head, and two tabs.
 * "Sign in" is email and password (the account decides where it lands; the
 * role chosen is a guide, not a claim). "Create account" adds the name and
 * "5 quick questions for <role>s" — the questions are the API's (`GET
 * /v1/roles`), which also checks the answers. Every failure that could say
 * whether an email has an account reads the same; the API decides that, this
 * repeats it. The primary is the gold pill; an error sits under it, in words.
 *
 * Cast, crew and directors join from an invitation: opened from one, the role
 * is the invitation's and the email is the one it was sent to.
 *
 * THE DEMO LINK IS NOT DRAWN. The pack offers "Continue with the demo <role>
 * account" only when DEMO_MODE=1, and this repository retired DEMO_MODE: set,
 * it is a boot failure (lib/dev-login.ts).
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import type { CareContacts } from '../lib/care';
import { isOff, useFeatures } from '../lib/features';
import { sameSitePath } from '../lib/next-path';
import { ROLE_LOOK, STUDIO_AREAS, rolesUsing } from '../lib/sign-in';
import { FeatureOff } from './FeatureOff';
import { FluentIcon } from './FluentIcon';

export interface RoleQuestion { key: string; label: string; kind: 'text' | 'select' | 'multi'; options?: readonly string[] }
export interface RoleDef { key: string; label: string; description: string; questions: readonly RoleQuestion[] }
export interface InvitationFor { token: string; persona: string; email: string; inviter: string; production: string | null; organisation: string }

const OWN = new Set(['designer', 'production', 'tailor', 'freelancer', 'student']);

/** The colour tokens a role card is drawn in (app/look.css reads --t and --k). */
function tones(key: string): React.CSSProperties {
  const tone = ROLE_LOOK[key]?.tone ?? 'designer';
  return { '--t': `var(--role-${tone}-tile)`, '--k': `var(--role-${tone}-ink)` } as React.CSSProperties;
}

/** The roles, before one is chosen: Figure 7's glass panel. */
function RolePicker({ roles, onPick, care, hydrated }: {
  roles: readonly RoleDef[];
  onPick: (key: string) => void;
  care: CareContacts | null | undefined;
  /** Whether React has hydrated the form; a click before that does nothing. */
  hydrated: boolean;
}): React.ReactElement {
  const [area, setArea] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = STUDIO_AREAS.find((a) => a.key === area) ?? null;
  const lit = chosen === null ? new Set<string>() : rolesUsing(chosen, roles.map((r) => r.key));

  /* Roving tabindex: the grid is one tab stop; the arrows move by one, or by a row. */
  const move = (e: React.KeyboardEvent): void => {
    const columns = grid.current === null ? 1 : Math.max(1, getComputedStyle(grid.current).gridTemplateColumns.split(' ').length);
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns };
    let next = focus;
    if (e.key in step) next = Math.min(roles.length - 1, Math.max(0, focus + (step[e.key] ?? 0)));
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = roles.length - 1;
    else return;
    e.preventDefault();
    setFocus(next);
    cards.current[next]?.focus();
  };

  return (
    <div className="signin" data-testid="account-form" data-state="roles" data-hydrated={hydrated ? 'true' : 'false'}>
      <ul className="signin__studio" aria-label="Inside the studio" data-testid="signin-studio">
        {STUDIO_AREAS.map((a) => (
          <li key={a.key} className="signin__studio-item">
            <button
              type="button"
              className={`signin__area${a.gold === true ? ' signin__area--gold' : ''}`}
              aria-pressed={area === a.key}
              aria-describedby={`signin-tip-${a.key}`}
              onClick={() => setArea(area === a.key ? null : a.key)}
              data-testid="signin-area"
              data-area={a.key}
            >
              <FluentIcon name={a.icon} size={26} />
              <span>{a.label}</span>
            </button>
            <span className="signin__tip" role="tooltip" id={`signin-tip-${a.key}`}>{a.tip}</span>
          </li>
        ))}
      </ul>
      <h1 className="signin__title">Sign in to CostumeAI</h1>
      <p className="signin__sub">Choose how you work on a production. Each role gets its own workspace.</p>
      <div ref={grid} className="signin__roles" role="group" aria-label="Roles" onKeyDown={move} data-testid="signin-roles">
        {/*
          The card is one target, but its button holds only the title: a button
          whose text were title and description could not have the title alone
          as its name (WCAG 2.5.3, label in name — axe said so). The button's
          ::after covers the card, so the whole card still opens the role.
        */}
        {roles.map((r, i) => (
          <div key={r.key} className={`rcard${lit.has(r.key) ? ' is-lit' : ''}`} style={tones(r.key)}>
            <span className="rcard__tile"><FluentIcon name={ROLE_LOOK[r.key]?.icon ?? 'sparkles'} size={32} /></span>
            <button
              ref={(el) => { cards.current[i] = el; }}
              type="button"
              className="rcard__title"
              tabIndex={i === focus ? 0 : -1}
              aria-describedby={`role-desc-${r.key}`}
              onFocus={() => setFocus(i)}
              onClick={() => onPick(r.key)}
              data-testid="account-role"
              data-role={r.key}
              data-lit={lit.has(r.key) ? 'true' : undefined}
            >
              {r.label}
            </button>
            <span className="rcard__desc" id={`role-desc-${r.key}`}>{r.description}</span>
            <span className="rcard__go" aria-hidden="true">→</span>
          </div>
        ))}
      </div>
      <div className="signin__foot">
        <Link href="/roles" className="signin__who" data-testid="signin-who">Who uses CostumeAI?</Link>
        <SignInHelp care={care} />
      </div>
    </div>
  );
}

/** "🎧 CostumeAI Help": the care emails and hours, read with no session (GET /v1/care/public). */
function SignInHelp({ care }: { care: CareContacts | null | undefined }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = (): void => { setOpen(false); button.current?.focus(); };
  return (
    <div className="signin__help-wrap">
      <button
        ref={button}
        type="button"
        className="signin__help"
        aria-expanded={open}
        aria-controls="signin-help-pop"
        onClick={() => setOpen(!open)}
        data-testid="signin-help"
      >
        <FluentIcon name="headphone" size={20} />
        <span>CostumeAI Help</span>
      </button>
      {open ? (
        <div
          id="signin-help-pop"
          className="signin__help-pop"
          role="dialog"
          aria-labelledby="signin-help-title"
          onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
          data-testid="signin-help-pop"
        >
          <h2 id="signin-help-title" className="signin__help-title">We’re here to help</h2>
          {care === null || care === undefined ? (
            <p className="field__error" role="alert" data-testid="signin-help-unread">The help addresses could not be read. Refresh to try again.</p>
          ) : (
            <dl className="signin__help-list">
              <div><dt>Software help</dt><dd><a href={`mailto:${care.emailSoftware}`}>{care.emailSoftware}</a></dd></div>
              <div><dt>Costume designer help</dt><dd><a href={`mailto:${care.emailDesigner}`}>{care.emailDesigner}</a></dd></div>
              {care.phone === null ? null : <div><dt>Customer care</dt><dd><a href={`tel:${care.phone}`}>{care.phone}</a></dd></div>}
              <div><dt>Hours</dt><dd>{care.hours}</dd></div>
            </dl>
          )}
          <p className="signin__help-more"><Link href="/roles">Read about the eight roles</Link></p>
          <button type="button" className="button button--ghost button--sm" onClick={close}>Close</button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Where the browser goes once the account is made or signed in: `next` when it
 * is a path on this site, `/` otherwise, which opens the role's own home. The
 * test is lib/next-path.ts's, by the browser's own URL parser: a prefix check
 * let `/\host` through, which a browser reads as `//host`.
 */
export function destinationAfterAccount(next: string | null): string {
  return sameSitePath(next) ?? '/';
}

export function AccountForm({ roles, tab: initialTab, persona: initialPersona, next, invitation = null, care }: {
  roles: readonly RoleDef[];
  tab: 'signin' | 'signup';
  persona: string | null;
  /** Where to go once signed in (a path in this app); the role's home otherwise. */
  next: string | null;
  invitation?: InvitationFor | null;
  /** The public care details for the help pill; undefined where the page has none to offer. */
  care?: CareContacts | null;
}): React.ReactElement {
  const [tab, setTab] = useState<'signin' | 'signup'>(invitation === null ? initialTab : 'signup');
  const features = useFeatures();
  /* Marked on the form, as other forms here mark theirs, so a test waits for React before its first click or key:
     every page streams in behind the root loading skeleton (Prompt 15j). */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const [persona, setPersona] = useState<string | null>(invitation?.persona ?? initialPersona);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invitation?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const role = roles.find((r) => r.key === persona) ?? null;
  const go = (): void => {
    // Only a path in this app; anything else goes to `/`, which opens the role's own home (lib/role-nav.ts `homeFor`).
    // A full load: the cookies were just set.
    window.location.assign(destinationAfterAccount(next));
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
      const body = await r.json().catch(() => ({})) as { error?: string; retryAfterSeconds?: number; pending?: boolean; message?: string };
      if (!r.ok) {
        setProblem(r.status === 429 ? `Too many attempts. Try again in ${body.retryAfterSeconds ?? 60} seconds.` : (body.error ?? 'That did not work. Try again.'));
        return;
      }
      // Sir's approval queue (0165): the account exists but waits for the CostumeAI team, so there is no home to go to yet.
      if (body.pending === true) { setWaiting(body.message ?? 'Your account is waiting for approval.'); return; }
      go();
    } catch {
      setProblem('The studio could not be reached. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const setAnswer = (key: string, value: string | string[]): void => setAnswers((a) => ({ ...a, [key]: value }));

  if (role === null) return <RolePicker roles={roles} care={care} hydrated={hydrated} onPick={(key) => { setPersona(key); setProblem(null); }} />;

  const look = ROLE_LOOK[role.key];
  /* On an invitation the page's own title is the h1; the role's name is then a level below it. */
  const RoleHeading = invitation === null ? 'h1' : 'h2';
  const signup = tab === 'signup';

  return (
    <div className="signin signin--form" data-testid="account-form" data-state="form" data-tab={tab} data-hydrated={hydrated ? 'true' : 'false'}>
      {invitation === null ? (
        <button type="button" className="signin__back" onClick={() => { setPersona(null); setProblem(null); }} data-testid="account-change-role">
          <span aria-hidden="true">←</span> Change role
        </button>
      ) : (
        <p className="acct__invite" data-testid="account-invitation">
          <b>{invitation.inviter}</b> invited you to <b>{invitation.production ?? invitation.organisation}</b> as {roles.find((r) => r.key === invitation.persona)?.label ?? invitation.persona}.
        </p>
      )}
      <div className="signin__rolehead" style={tones(role.key)} data-testid="account-role-head" data-role={role.key}>
        <span className="rcard__tile"><FluentIcon name={look?.icon ?? 'sparkles'} size={32} /></span>
        <div>
          <RoleHeading className="signin__role-title">{role.label}</RoleHeading>
          <p className="signin__role-desc">{role.description}</p>
        </div>
      </div>
      <div className="signin__tabs" role="tablist" aria-label="Sign in or create an account">
        <button type="button" role="tab" aria-selected={!signup} className={`signin__tab${!signup ? ' is-on' : ''}`} disabled={invitation !== null} onClick={() => { setTab('signin'); setProblem(null); }} data-testid="account-tab-signin">Sign in</button>
        <button type="button" role="tab" aria-selected={signup} className={`signin__tab${signup ? ' is-on' : ''}`} onClick={() => { setTab('signup'); setProblem(null); }} data-testid="account-tab-signup">Create account</button>
      </div>

      {/* Prompt 16e: sign-ups switched off by the platform team say so, in place of the form; signing in still works. */}
      {waiting !== null ? <p className="acct__note" role="status" data-testid="sign-up-waiting">{waiting}</p> : signup && isOff(features, 'signUps') ? <FeatureOff feature="signUps" /> : (
      <form className="signin__form" onSubmit={(e) => { void submit(e); }} data-testid={signup ? 'sign-up' : 'sign-in'}>
        {signup && invitation === null && !OWN.has(role.key) ? (
          <p className="acct__note" role="note" data-testid="account-needs-invitation">
            {role.label} accounts join a production from the invitation it sends you. Open the link in that email to sign up here.
          </p>
        ) : null}
        <div className="signin__grid">
          {signup ? (
            <label className="field"><span className="field__label">Full name</span>
              <input autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} data-testid="account-name" /></label>
          ) : null}
          <label className={`field${signup ? '' : ' signin__full'}`}><span className="field__label">Email</span>
            <input type="email" autoComplete="username" required value={email} readOnly={invitation !== null} onChange={(e) => setEmail(e.target.value)} data-testid={signup ? 'account-email' : 'sign-in-email'} /></label>
          <div className="field signin__full">
            <span className="signin__pw-head">
              <label className="field__label" htmlFor="signin-password">Password</label>
              {signup ? null : <Link href="/forgot" className="signin__forgot" data-testid="account-forgot">Forgot password?</Link>}
            </span>
            <span className="signin__pw">
              <input id="signin-password" type={showPassword ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 10 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} data-testid={signup ? 'account-password' : 'sign-in-password'} />
              <button type="button" className="signin__show" aria-pressed={showPassword} aria-controls="signin-password" onClick={() => setShowPassword(!showPassword)} data-testid="account-password-show">
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </span>
          </div>
          {signup ? (
            <fieldset className="signin__questions" data-testid="account-questions">
              <legend className="signin__divider">5 quick questions for {role.label.toLowerCase()}s</legend>
              <div className="signin__qgrid">
              {role.questions.map((q, i) => (
                q.kind === 'multi' ? (
                  <fieldset key={q.key} className="field signin__full signin__q">
                    <legend className="field__label signin__q-label"><span className="signin__qn" aria-hidden="true">{i + 1}</span>{q.label}</legend>
                    <span className="signin__chips" data-testid="account-answer" data-question={q.key}>
                      {(q.options ?? []).map((o) => {
                        const list = Array.isArray(answers[q.key]) ? answers[q.key] as string[] : [];
                        const on = list.includes(o);
                        return (
                          <label key={o} className={`signin__chip${on ? ' is-on' : ''}`}>
                            <input type="checkbox" checked={on} onChange={() => setAnswer(q.key, on ? list.filter((x) => x !== o) : [...list, o])} /> {o}
                          </label>
                        );
                      })}
                    </span>
                  </fieldset>
                ) : (
                  <label key={q.key} className="field signin__q">
                    <span className="field__label signin__q-label"><span className="signin__qn" aria-hidden="true">{i + 1}</span>{q.label}</span>
                    {q.kind === 'text' ? (
                      <input value={typeof answers[q.key] === 'string' ? answers[q.key] as string : ''} onChange={(e) => setAnswer(q.key, e.target.value)} data-testid="account-answer" data-question={q.key} />
                    ) : (
                      <select value={typeof answers[q.key] === 'string' ? answers[q.key] as string : ''} onChange={(e) => setAnswer(q.key, e.target.value)} data-testid="account-answer" data-question={q.key}>
                        <option value="">Choose…</option>
                        {(q.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    )}
                  </label>
                )
              ))}
              </div>
            </fieldset>
          ) : null}
        </div>
        <div className="signin__actions">
          <button className="button button--gold signin__primary" type="submit" disabled={busy} data-testid={signup ? 'sign-up-submit' : 'sign-in-submit'}>
            {busy ? 'One moment…' : <>{signup ? 'Create account' : 'Sign in'} <span aria-hidden="true">→</span></>}
          </button>
        </div>
        {problem === null ? null : <p className="field__error signin__error" role="alert" data-testid={signup ? 'sign-up-error' : 'sign-in-error'}>{problem}</p>}
      </form>
      )}
    </div>
  );
}
