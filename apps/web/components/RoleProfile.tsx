'use client';

/**
 * YOUR ROLE AND YOUR ANSWERS (preview36's sign-up: a role, then its five
 * questions), kept in this browser for you — by your account's id — until
 * accounts per role exist (D17). Choosing a role here changes nothing you can
 * see: it records which role is yours, and the answers you give for it.
 */
import { orgKey } from '../lib/preview-store';
import { EMPTY_MY_ROLE, MY_ROLE, roleOf, type MyRoleDoc, type RoleKey, type RoleQuestion } from '../lib/roles';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewNote } from './Preview';

export function RoleProfile({ orgId, userId, role }: { orgId: string; userId: string; role: RoleKey }): React.ReactElement {
  const { state, value: doc, save } = usePreviewDoc<MyRoleDoc>(userId === '' ? null : orgKey(orgId, `${MY_ROLE}:${userId}`), EMPTY_MY_ROLE);
  const def = roleOf(role);
  const ready = state === 'ready';
  const mine = doc.role === role;
  const answers = doc.answers[role] ?? {};
  const set = (key: string, value: string | string[]): void => {
    void save({ ...doc, answers: { ...doc.answers, [role]: { ...answers, [key]: value } } });
  };

  if (userId === '') {
    return <p className="prj__note" role="alert" data-testid="role-profile-unread">Your account could not be read, so your role cannot be kept.</p>;
  }

  return (
    <section className="rol__profile" aria-label="Your profile" data-testid="role-profile">
      <h3 className="iws__title">Your profile</h3>
      <PreviewNote state={state} what="Your role and your answers" />
      {mine ? <p className="rol__mine" data-testid="role-mine">This is your role.</p> : (
        <div className="iws__tools">
          {doc.role === '' ? null : <p className="know__hint" data-testid="role-yours">Your role is {roleOf(doc.role).label}.</p>}
          <button type="button" className="button button--primary button--sm" disabled={!ready} onClick={() => { void save({ ...doc, role }); }} data-testid="role-choose">
            This is my role
          </button>
        </div>
      )}
      <div className="rol__questions">
        {def.questions.map((q) => <Question key={q.key} q={q} value={answers[q.key]} ready={ready} set={(v) => set(q.key, v)} />)}
      </div>
    </section>
  );
}

function Question({ q, value, ready, set }: { q: RoleQuestion; value: string | string[] | undefined; ready: boolean; set: (v: string | string[]) => void }): React.ReactElement {
  if (q.kind === 'multi') {
    const picked = Array.isArray(value) ? value : [];
    return (
      <div className="gig__field" data-testid="role-question" data-question={q.key}>
        <span>{q.label}</span>
        <div className="ask__chips">
          {(q.options ?? []).map((o) => {
            const on = picked.includes(o);
            return (
              <button key={o} type="button" className={`ask__chip${on ? ' is-on' : ''}`} aria-pressed={on} disabled={!ready} onClick={() => set(on ? picked.filter((x) => x !== o) : [...picked, o])} data-testid="role-option" data-option={o}>
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  const text = typeof value === 'string' ? value : '';
  if (q.kind === 'select') {
    return (
      <label className="gig__field" data-testid="role-question" data-question={q.key}><span>{q.label}</span>
        <select className="phx__input" value={text} disabled={!ready} onChange={(e) => set(e.target.value)} data-testid="role-answer">
          <option value="">Not answered</option>
          {(q.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select></label>
    );
  }
  return (
    <label className="gig__field" data-testid="role-question" data-question={q.key}><span>{q.label}</span>
      <input className="phx__input" value={text} disabled={!ready} onChange={(e) => set(e.target.value)} data-testid="role-answer" /></label>
  );
}
