/**
 * REGISTER AS A STUDENT — sir's 10 December Studio file, "Register as
 * Student", in four steps: Profile, Work profile, Verification, Review & send;
 * then his "Sent for approval" screen with its reference and timeline.
 *
 * What differs from his prototype, and why:
 *
 *  - Profile does not ask again for the name, e-mail, mobile, password or
 *    city: the student is signed in, so those are their account's (shown here,
 *    changed on Settings). The portfolio link is the one new fact.
 *  - "Mentor or faculty" is chosen from the studio's own teachers, because
 *    the teacher named is one of the two people who can approve it (the
 *    studio's owner is the other). Leaving it empty sends it to the owner.
 *  - "I am 18 or older, or I have my guardian's consent" is two questions,
 *    because the database refuses an under-18 registration without a
 *    guardian's name, a way to reach them, and their consent (0191).
 *  - The file is really sent and kept, privately: only the student, the
 *    teacher named and the studio's owner can open it.
 *  - Nothing approves by itself: there is no "Simulate approval".
 */
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import {
  decidersInWords, day, fileSize, ID_FILE_ACCEPT, ID_FILE_TYPES,
  type RegistrationView, type StudentRegistration,
} from '../../lib/student-registration';

const STEPS = ['Profile', 'Work profile', 'Verification', 'Review & send'] as const;
const PORTFOLIO = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,22}$/;

interface Draft {
  portfolioUrl: string;
  institute: string;
  course: string;
  yearOfStudy: string;
  mentorId: string;
  interests: string[];
  goals: string[];
  adult: boolean | null;
  guardianName: string;
  guardianEmail: string;
  guardianPhone: string;
  guardianConsent: boolean;
  confirmAccurate: boolean;
  agreeContact: boolean;
}

interface PickedFile { name: string; size: number; dataUrl: string }

const EMPTY: Draft = {
  portfolioUrl: '', institute: '', course: '', yearOfStudy: '', mentorId: '', interests: [], goals: [], adult: null,
  guardianName: '', guardianEmail: '', guardianPhone: '', guardianConsent: false, confirmAccurate: false, agreeContact: false,
};

/** A registration sent before, as the form's starting point. Consent and the two confirmations are asked again. */
function draftFrom(r: StudentRegistration): Draft {
  return {
    portfolioUrl: r.portfolioUrl ?? '', institute: r.institute, course: r.course, yearOfStudy: r.yearOfStudy,
    mentorId: r.mentor?.id ?? '', interests: [...r.interests], goals: [...r.goals], adult: r.adult,
    guardianName: r.guardian?.name ?? '', guardianEmail: r.guardian?.email ?? '', guardianPhone: r.guardian?.phone ?? '',
    guardianConsent: false, confirmAccurate: false, agreeContact: false,
  };
}

/** What stops a step: the same rules the API applies, so a refusal there is rare and still shown. */
function problems(step: number, d: Draft, file: PickedFile | null, hasFile: boolean): string[] {
  const out: string[] = [];
  if (step === 0 && d.portfolioUrl.trim() !== '' && !PORTFOLIO.test(d.portfolioUrl.trim())) out.push('Enter a valid link for portfolio or Instagram, or leave it empty.');
  if (step === 1) {
    if (d.institute.trim() === '') out.push('Institute is required.');
    if (d.course.trim() === '') out.push('Course is required.');
    if (d.yearOfStudy === '') out.push('Year of study is required.');
    if (d.interests.length === 0) out.push('Interests is required: choose at least one.');
    if (d.goals.length === 0) out.push('What do you want from the studio? is required: choose at least one.');
  }
  if (step === 2) {
    if (file === null && !hasFile) out.push('Student ID or admission letter is required.');
    if (d.adult === null) out.push('Say whether you are 18 or older.');
    if (d.adult === false) {
      if (d.guardianName.trim() === '') out.push('Your guardian’s full name is required.');
      const email = d.guardianEmail.trim();
      const phone = d.guardianPhone.trim();
      if (email === '' && phone === '') out.push('Give your guardian’s e-mail or phone.');
      if (email !== '' && !EMAIL.test(email)) out.push('Enter a valid e-mail for your guardian.');
      if (phone !== '' && !PHONE.test(phone)) out.push('Enter your guardian’s phone with digits, and a + for the country code.');
      if (!d.guardianConsent) out.push('Tick the box once your guardian has agreed.');
    }
  }
  if (step === 3 && (!d.confirmAccurate || !d.agreeContact)) out.push('Please tick both confirmations to send your registration.');
  return out;
}

export function StudentRegistrationPage(): React.ReactElement {
  const [view, setView] = useState<RegistrationView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    const r = await fetch('/api/students/registration', { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) {
      const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
      setLoadError(b?.error ?? 'Your registration could not be read just now. Try again in a moment.');
      return;
    }
    const v = (await r.json()) as RegistrationView;
    setLoadError(null);
    setView(v);
    if (v.registration !== null) setDraft(draftFrom(v.registration));
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loadError !== null) {
    return <p className="streg__alert" role="alert" data-testid="streg-load-error">{loadError}</p>;
  }
  if (view === null) return <p className="stu__mini" data-testid="streg-loading">Reading your registration…</p>;

  const reg = view.registration;
  if (reg !== null && !editing) {
    return <Receipt view={view} reg={reg} onEdit={() => { setDraft(draftFrom(reg)); setFile(null); setStep(0); setErrors([]); setEditing(true); }} />;
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K]): void => setDraft((d) => ({ ...d, [k]: v }));
  const toggle = (k: 'interests' | 'goals', option: string): void =>
    setDraft((d) => ({ ...d, [k]: d[k].includes(option) ? d[k].filter((x) => x !== option) : [...d[k], option] }));

  const go = (to: number): void => {
    if (to > step) {
      const bad = problems(step, draft, file, reg !== null);
      if (bad.length > 0) { setErrors(bad); return; }
    }
    setErrors([]);
    setStep(to);
  };

  const pick = (f: File | undefined): void => {
    setFileNote(null);
    if (f === undefined) return;
    if (!ID_FILE_TYPES.includes(f.type)) { setFile(null); setFileNote('Attach a PDF, JPG, PNG or WebP.'); return; }
    if (f.size > view.options.idFileMaxBytes) { setFile(null); setFileNote(`The file is ${fileSize(f.size)}; it can be ${fileSize(view.options.idFileMaxBytes)} at most.`); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setFile({ name: f.name, size: f.size, dataUrl: reader.result });
    };
    reader.onerror = () => setFileNote('The file could not be read. Choose it again.');
    reader.readAsDataURL(f);
  };

  const send = async (): Promise<void> => {
    const bad = problems(3, draft, file, reg !== null);
    if (bad.length > 0) { setErrors(bad); return; }
    setSending(true);
    setErrors([]);
    const body: Record<string, unknown> = {
      institute: draft.institute, course: draft.course, yearOfStudy: draft.yearOfStudy,
      mentorId: draft.mentorId === '' ? null : draft.mentorId,
      interests: draft.interests, goals: draft.goals,
      portfolioUrl: draft.portfolioUrl.trim() === '' ? null : draft.portfolioUrl.trim(),
      adult: draft.adult === true,
      confirmAccurate: draft.confirmAccurate, agreeContact: draft.agreeContact,
      ...(draft.adult === false ? {
        guardianName: draft.guardianName, guardianEmail: draft.guardianEmail.trim() === '' ? null : draft.guardianEmail,
        guardianPhone: draft.guardianPhone.trim() === '' ? null : draft.guardianPhone, guardianConsent: draft.guardianConsent,
      } : {}),
      ...(file === null ? {} : { idFile: { name: file.name, dataUrl: file.dataUrl } }),
    };
    const r = await fetch('/api/students/registration', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (r === null || !r.ok) {
      const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
      setErrors([b?.error ?? 'Your registration was not sent. Try again in a moment.']);
      setSending(false);
      return;
    }
    setFile(null);
    setEditing(false);
    setSending(false);
    await load();
  };

  const field = (k: 'institute' | 'course', label: string): React.ReactElement => (
    <label className="streg__field">
      <span>{label} <b aria-hidden="true">*</b></span>
      <input className="phx__input" value={draft[k]} maxLength={120} required onChange={(e) => set(k, e.target.value)} data-testid={`streg-${k}`} />
    </label>
  );
  const chips = (k: 'interests' | 'goals', label: string, options: string[]): React.ReactElement => (
    <fieldset className="streg__field streg__field--full">
      <legend>{label} <b aria-hidden="true">*</b></legend>
      <div className="streg__chips">
        {options.map((o) => (
          <button key={o} type="button" className="streg__chip" aria-pressed={draft[k].includes(o)} onClick={() => toggle(k, o)}
            data-testid={`streg-${k}-chip`} data-option={o}>{o}</button>
        ))}
      </div>
    </fieldset>
  );
  const mentorName = view.teachers.find((t) => t.id === draft.mentorId)?.name ?? null;

  const reviewRows: { section: string; step: number; rows: [string, string][] }[] = [
    { section: 'Profile', step: 0, rows: [['Full name', view.account.name], ['E-mail', view.account.email], ['Portfolio or Instagram', draft.portfolioUrl.trim()]] },
    { section: 'Work profile', step: 1, rows: [
      ['Institute', draft.institute.trim()], ['Course', draft.course.trim()], ['Year of study', draft.yearOfStudy],
      ['Mentor or faculty', mentorName ?? 'None named — the studio’s owner decides'], ['Interests', draft.interests.join(', ')],
      ['What do you want from the studio?', draft.goals.join(', ')],
    ] },
    { section: 'Verification', step: 2, rows: [
      ['Student ID or admission letter', file !== null ? `${file.name} (${fileSize(file.size)})` : reg !== null ? `${reg.idFile.name} (kept from before)` : ''],
      ['18 or older', draft.adult === true ? 'Yes' : draft.adult === false ? 'No — with my guardian’s consent' : ''],
      ...(draft.adult === false ? [
        ['Guardian', draft.guardianName.trim()] as [string, string],
        ['Guardian’s e-mail', draft.guardianEmail.trim()] as [string, string],
        ['Guardian’s phone', draft.guardianPhone.trim()] as [string, string],
      ] : []),
    ] },
  ];

  return (
    <div className="streg" data-testid="streg-form" data-step={step}>
      <aside className="streg__aside" aria-label="Steps">
        <div className="streg__role"><b>Student</b><small>Learners — assignments, moodboards &amp; community.</small></div>
        <ol className="streg__steps">
          {STEPS.map((s, i) => {
            const state = i < step ? 'done' : i === step ? 'now' : 'todo';
            return (
              <li key={s} className={`streg__step streg__step--${state}`}>
                <button type="button" disabled={i > step} onClick={() => go(i)} aria-current={i === step ? 'step' : undefined} data-testid="streg-step" data-step-name={s}>
                  <span className="streg__node" aria-hidden="true">{state === 'done' ? '✓' : i + 1}</span>
                  <span><b>{s}</b><small>{state === 'done' ? 'Completed · select to edit' : state === 'now' ? 'You are here' : 'Locked until the step before'}</small></span>
                </button>
              </li>
            );
          })}
        </ol>
        {reg !== null ? (
          <button type="button" className="button button--ghost button--small" onClick={() => { setEditing(false); setErrors([]); }} data-testid="streg-cancel-edit">
            Keep the registration as sent
          </button>
        ) : null}
      </aside>

      <div className="streg__main">
        <div className="streg__bar" aria-hidden="true"><i style={{ transform: `scaleX(${(step + 1) / STEPS.length})` }} /></div>
        <p className="streg__count">Step {step + 1} of {STEPS.length}</p>
        <h2 className="streg__title">{step === 3 ? 'Review & send for approval' : STEPS[step]}</h2>

        {step === 0 ? (
          <div className="streg__grid">
            <div className="streg__field"><span>Full name</span><output className="streg__fixed" data-testid="streg-account-name">{view.account.name}</output></div>
            <div className="streg__field"><span>E-mail</span><output className="streg__fixed" data-testid="streg-account-email">{view.account.email}</output></div>
            <p className="stu__mini streg__field--full">Your name, e-mail, mobile and password are your account’s — change them on <Link href="/settings">Settings</Link>.</p>
            <label className="streg__field streg__field--full">
              <span>Portfolio or Instagram (optional)</span>
              <input className="phx__input" type="url" inputMode="url" value={draft.portfolioUrl} maxLength={500} placeholder="https://"
                onChange={(e) => set('portfolioUrl', e.target.value)} data-testid="streg-portfolio" />
            </label>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="streg__grid">
            {field('institute', 'Institute')}
            {field('course', 'Course')}
            <label className="streg__field">
              <span>Year of study <b aria-hidden="true">*</b></span>
              <select className="phx__input" value={draft.yearOfStudy} required onChange={(e) => set('yearOfStudy', e.target.value)} data-testid="streg-year">
                <option value="">Choose…</option>
                {view.options.yearsOfStudy.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <label className="streg__field">
              <span>Mentor or faculty (optional)</span>
              <select className="phx__input" value={draft.mentorId} onChange={(e) => set('mentorId', e.target.value)} data-testid="streg-mentor">
                <option value="">None — the studio’s owner decides</option>
                {view.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <small className="stu__mini">The teacher you name, or the studio’s owner, approves your registration.</small>
              {view.deciders.length === 0 && draft.mentorId === '' ? (
                <small className="stu__mini stu__mini--warn" data-testid="streg-name-a-teacher">
                  {view.teachers.length === 0
                    ? 'This studio has no teacher and no owner apart from you, so nobody here could approve it. Ask your teacher for their class link, which brings you into their studio.'
                    : 'You are this studio’s only owner: name your teacher, or nobody here can approve it.'}
                </small>
              ) : null}
            </label>
            {chips('interests', 'Interests', view.options.interests)}
            {chips('goals', 'What do you want from the studio?', view.options.goals)}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="streg__grid">
            <label className="streg__field streg__field--full">
              <span>Student ID or admission letter <b aria-hidden="true">*</b></span>
              <input type="file" accept={ID_FILE_ACCEPT} onChange={(e) => pick(e.target.files?.[0])} data-testid="streg-file" />
              <small className="stu__mini" data-testid="streg-file-note">
                {fileNote ?? (file !== null ? `Attached: ${file.name} (${fileSize(file.size)})`
                  : reg !== null ? `Kept from before: ${reg.idFile.name}. Choose a file only to replace it.`
                    : `A PDF, JPG, PNG or WebP, ${fileSize(view.options.idFileMaxBytes)} at most. Only you, the teacher you name and the studio’s owner can open it.`)}
              </small>
            </label>
            <fieldset className="streg__field streg__field--full">
              <legend>Are you 18 or older? <b aria-hidden="true">*</b></legend>
              <div className="streg__choice">
                <label><input type="radio" name="streg-adult" checked={draft.adult === true} onChange={() => set('adult', true)} data-testid="streg-adult-yes" /> Yes</label>
                <label><input type="radio" name="streg-adult" checked={draft.adult === false} onChange={() => set('adult', false)} data-testid="streg-adult-no" /> No, I am under 18</label>
              </div>
            </fieldset>
            {draft.adult === false ? (
              <div className="streg__guardian streg__field--full" data-testid="streg-guardian">
                <p className="stu__mini">Under 18, your guardian’s consent is needed. Give their name and at least one way to reach them.</p>
                <div className="streg__grid">
                  <label className="streg__field streg__field--full">
                    <span>Guardian’s full name <b aria-hidden="true">*</b></span>
                    <input className="phx__input" value={draft.guardianName} maxLength={120} onChange={(e) => set('guardianName', e.target.value)} data-testid="streg-guardian-name" />
                  </label>
                  <label className="streg__field">
                    <span>Guardian’s e-mail</span>
                    <input className="phx__input" type="email" value={draft.guardianEmail} maxLength={200} onChange={(e) => set('guardianEmail', e.target.value)} data-testid="streg-guardian-email" />
                  </label>
                  <label className="streg__field">
                    <span>Guardian’s phone</span>
                    <input className="phx__input" type="tel" value={draft.guardianPhone} maxLength={30} placeholder="+91 …" onChange={(e) => set('guardianPhone', e.target.value)} data-testid="streg-guardian-phone" />
                  </label>
                  <label className="streg__check streg__field--full">
                    <input type="checkbox" checked={draft.guardianConsent} onChange={(e) => set('guardianConsent', e.target.checked)} data-testid="streg-guardian-consent" />
                    My guardian has agreed to this registration.
                  </label>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <>
            <p className="stu__lede">Check your details. Your teacher or the studio’s owner reads every registration before approving it.</p>
            {reviewRows.map((sec) => (
              <section key={sec.section} className="streg__review" data-testid="streg-review" data-section={sec.section}>
                <div className="streg__review-head"><b>{sec.section}</b>
                  <button type="button" className="streg__link" onClick={() => go(sec.step)}>Edit</button>
                </div>
                <dl>
                  {sec.rows.filter(([, v]) => v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
              </section>
            ))}
            <label className="streg__check">
              <input type="checkbox" checked={draft.confirmAccurate} onChange={(e) => set('confirmAccurate', e.target.checked)} data-testid="streg-confirm-accurate" />
              I confirm the information is accurate.
            </label>
            <label className="streg__check">
              <input type="checkbox" checked={draft.agreeContact} onChange={(e) => set('agreeContact', e.target.checked)} data-testid="streg-agree-contact" />
              I agree that CostumeAI Studio may use this information to review my registration and contact me.
            </label>
          </>
        ) : null}

        {errors.length > 0 ? (
          <ul className="streg__alert" role="alert" data-testid="streg-error">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        ) : null}

        <div className="streg__actions">
          {step > 0 ? <button type="button" className="button button--ghost" onClick={() => go(step - 1)} data-testid="streg-back">← Back</button> : <span />}
          {step < 3
            ? <button type="button" className="button" onClick={() => go(step + 1)} data-testid="streg-next">Continue →</button>
            : <button type="button" className="button" disabled={sending} onClick={() => { void send(); }} data-testid="streg-send">{sending ? 'Sending…' : 'Send for approval →'}</button>}
        </div>
      </div>
    </div>
  );
}

/** Sir's "Sent for approval", and what it becomes once somebody has decided. */
function Receipt({ view, reg, onEdit }: { view: RegistrationView; reg: StudentRegistration; onEdit: () => void }): React.ReactElement {
  const [link, setLink] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const deciders = decidersInWords(view.deciders);
  const steps = ['Submitted', 'Under review', reg.status === 'declined' ? 'Declined' : 'Approved'];
  const reached = reg.status === 'pending' ? 1 : 2;

  const openFile = async (): Promise<void> => {
    setLinkNote(null);
    const r = await fetch('/api/students/registration/id-file', { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) { setLinkNote('The file could not be opened just now.'); return; }
    setLink(((await r.json()) as { url: string }).url);
  };

  return (
    <section className={`streg__done streg__done--${reg.status}`} data-testid="streg-receipt" data-status={reg.status}>
      <div className="streg__ok" aria-hidden="true">{reg.status === 'declined' ? '!' : '✓'}</div>
      <h2 className="streg__title">{reg.status === 'pending' ? 'Sent for approval' : reg.status === 'approved' ? 'Your registration is approved' : 'Your registration was declined'}</h2>
      <p className="stu__lede">
        {reg.status === 'pending'
          ? <>Thank you. Your <b>Student</b> registration is with {deciders ?? 'the studio'}. We will write to <b>{view.account.email}</b> when it is decided.</>
          : reg.status === 'approved'
            ? <>Approved by <b>{reg.decidedBy ?? 'the studio'}</b> on {day(reg.decidedAt)}.</>
            : <>Declined by <b>{reg.decidedBy ?? 'the studio'}</b> on {day(reg.decidedAt)}.</>}
      </p>
      {reg.status === 'declined' && reg.declineReason !== null ? (
        <blockquote className="streg__reason" data-testid="streg-decline-reason">{reg.declineReason}</blockquote>
      ) : null}
      <p className="streg__ref">Reference <b data-testid="streg-reference">{reg.reference}</b> · sent {day(reg.submittedAt)}</p>
      <ol className="streg__timeline" aria-label="Where your registration is">
        {steps.map((s, i) => (
          <li key={s} className={i < reached ? 'is-done' : i === reached ? (reg.status === 'pending' ? 'is-now' : `is-done is-${reg.status}`) : ''}
            aria-current={i === reached && reg.status === 'pending' ? 'step' : undefined}>
            <b aria-hidden="true">{i < reached ? '✓' : reg.status === 'declined' ? '×' : reg.status === 'approved' ? '✓' : i + 1}</b><span>{s}</span>
          </li>
        ))}
      </ol>
      {reg.status === 'pending' && deciders === null ? (
        <p className="streg__alert" role="note" data-testid="streg-no-decider">
          Nobody here can approve it yet. Only the studio’s owner or the teacher you name can, and this studio has neither apart from you. Ask your teacher for their class link: opening it brings you into their studio, where you register.
        </p>
      ) : null}
      <p className="streg__next" data-testid="streg-next-words">
        {reg.status === 'pending'
          ? 'Your teacher or the studio’s owner checks your details and your student ID, then approves it or tells you what to correct. Your assignments, moodboards and the community stay open meanwhile.'
          : reg.status === 'approved'
            ? 'Your enrolment is confirmed. Assignments, moodboards and the community are yours to use.'
            : 'Correct what the reason above asks for and send it again: it goes back for approval.'}
      </p>
      <div className="streg__actions streg__actions--centre">
        {reg.status === 'approved'
          ? <Link className="button" href="/students" data-testid="streg-open-workspace">Open my workspace →</Link>
          : <button type="button" className="button" onClick={onEdit} data-testid="streg-edit">{reg.status === 'declined' ? 'Correct and send again' : 'Change something'}</button>}
        {link === null
          ? <button type="button" className="button button--ghost" onClick={() => { void openFile(); }} data-testid="streg-id-file-open">See the ID file you sent</button>
          : <a className="button button--ghost" href={link} target="_blank" rel="noreferrer" data-testid="streg-id-file-link">Open {reg.idFile.name}</a>}
      </div>
      {link !== null ? <p className="stu__mini">This link works for 60 seconds.</p> : null}
      {linkNote !== null ? <p className="streg__alert" role="alert">{linkNote}</p> : null}
    </section>
  );
}
