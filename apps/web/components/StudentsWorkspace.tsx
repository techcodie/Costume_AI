'use client';

/**
 * The Students workspace's screens (design 7733–8387): the hero, Assignments
 * and an assignment's detail, Instructor Feedback, Prints and Styles with
 * Share to class, Community, Chat and Fashion Laws.
 *
 * Every figure is a count of real rows. No GPA, no invented classmates, no
 * summary of a law that nobody wrote — "No summary yet — add one" instead.
 * A law card's number is its position in the filtered view and is never stored.
 */
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { addedBy } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { AssignmentBoard } from './AssignmentBoard';
import { LibraryGrid, type GridField } from './LibraryGrid';
import { Monogram } from './Monogram';
import { AssignmentWork, ScenePlan, sceneLabel, type DraftRead } from './StudentAssignmentWork';
import { TOAST_EVENT } from './Toast';
import { hrefFor } from '../lib/entities';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;
async function getJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url).catch(() => null);
  return r === null || !r.ok ? null : (await r.json()) as T;
}

/* ── the hero ───────────────────────────────────────────────────────────── */

export interface Overview { displayName: string | null; email: string; school: string | null; programme: string | null; activeAssignments: number; studyBoards: number; unread: number }

export function StudentHero(): React.ReactElement {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => { void getJson<Overview>('/api/students/overview').then(setO); }, []);
  if (o === null) return <section className="shero" aria-busy="true" data-testid="student-hero"><p className="tprof__muted">Loading…</p></section>;
  return (
    <section className="shero" data-testid="student-hero">
      <h2 className="shero__hello">Welcome back, <em data-testid="student-hero-name">{o.displayName ?? o.email.split('@')[0]}</em></h2>
      <p className="tprof__muted">Your coursework, references and class in one place — built on the same tools productions use.</p>
      {o.school === null && o.programme === null ? null : <p data-testid="student-hero-school">{[o.programme, o.school].filter((x) => x !== null).join(' · ')}</p>}
      <div className="tlib__chips">
        <span className="tprof__chip" data-testid="student-hero-assignments">{plural(o.activeAssignments, 'active assignment')}</span>
        <span className="tprof__chip" data-testid="student-hero-boards">{plural(o.studyBoards, 'study board')}</span>
      </div>
    </section>
  );
}

/* ── assignments ────────────────────────────────────────────────────────── */

export interface Submission {
  id: string; studentId: string; student: string; status: 'in_progress' | 'submitted' | 'graded'; projectId: string | null; projectTitle: string | null;
  file: { name: string; mediaType: string; url: string } | null; submittedAt: string | null; grade: string | null; feedback: string | null;
  gradedAt: string | null; gradedBy: string | null;
}
export interface Assignment {
  id: string; title: string; instructions: string | null; subject: string | null; marks: number | null; dueOn: string | null;
  publishedAt: string | null; projectTitle: string | null; dueSoon: boolean; overdue: boolean; author: string; isAuthor: boolean;
  createdAt: string; mySubmission: Submission | null;
  /** The caller's own work on it (0139): scenes in the last parse — null before one — and how many carry a plan. */
  myWork?: { scenes: number | null; notes: number };
}
type Chip = 'all' | 'due' | 'progress' | 'done';
const CHIP_LABEL: Record<Chip, string> = { all: 'All', due: 'Due soon', progress: 'In progress', done: 'Done' };
type State = 'draft' | 'todo' | 'progress' | 'submitted' | 'graded';
const stateOf = (a: Assignment): State => a.publishedAt === null ? 'draft'
  : a.mySubmission === null ? 'todo' : a.mySubmission.status === 'in_progress' ? 'progress' : a.mySubmission.status === 'graded' ? 'graded' : 'submitted';
/* preview36's three states — Not started, In progress, Submitted — and the two the app also keeps: graded work and a teacher's own draft. */
const STATE_LABEL: Record<State, string> = { draft: 'Draft — only you can see it', todo: 'Not started', progress: 'In progress', submitted: 'Submitted', graded: 'Graded' };
const STATE_TONE: Record<State, string> = { draft: 'quiet', todo: 'plain', progress: 'ochre', submitted: 'ok', graded: 'ok' };
const isDone = (s: State): boolean => s === 'submitted' || s === 'graded';

/** "21 May", as preview36 writes a due date; with the year only when it is not this year's. */
function dayMonth(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', thisYear ? { day: '2-digit', month: 'short' } : { day: '2-digit', month: 'short', year: 'numeric' });
}
/** A card's corner: when it is due and what it is worth, both read from the saved assignment — never a literal. */
function dueLine(a: Assignment): string {
  const due = a.dueOn === null ? 'No due date' : `${a.overdue ? 'Was due' : 'Due'} ${dayMonth(a.dueOn)}`;
  return a.marks === null ? due : `${due} · ${a.marks} marks`;
}
const byLine = (a: Assignment): string => (a.isAuthor ? 'Set by you' : a.author);

/** One assignment as preview36's card draws it (design 16493): status, due and marks, title, who and which course, the brief, Scenes and Notes, Open. */
function AssignmentCard({ a }: { a: Assignment }): React.ReactElement {
  const st = stateOf(a);
  const who = [byLine(a), a.subject].filter((x): x is string => x !== null && x !== '').join(' · ');
  return (
    <Link href={hrefFor('assignment', a.id)} className={`stu__card stu__card--${st}`} data-testid="assignment" data-assignment={a.id} data-state={st}>
      <span className="stu__card-top">
        <span className={`stu__badge stu__badge--${STATE_TONE[st]}`} data-testid="assignment-status">
          {STATE_LABEL[st]}{st === 'graded' && a.mySubmission?.grade != null ? ` · ${a.mySubmission.grade}` : ''}
        </span>
        <span className="stu__due" data-testid="assignment-due">{dueLine(a)}</span>
      </span>
      <strong className="stu__card-title">{a.title}</strong>
      <span className="stu__card-who">{who}</span>
      {a.instructions === null ? null : <span className="stu__card-brief">{a.instructions}</span>}
      <span className="stu__metrics">
        <span>Scenes<b data-testid="assignment-scenes">{a.myWork?.scenes ?? '—'}</b></span>
        <span>Notes<b data-testid="assignment-notes">{a.myWork?.notes ?? 0}</b></span>
      </span>
      <span className="stu__go" aria-hidden="true">Open →</span>
    </Link>
  );
}

export function AssignmentsBoard({ projects }: { projects: readonly { id: string; title: string }[] }): React.ReactElement {
  const [rows, setRows] = useState<Assignment[] | null>(null);
  const [chip, setChip] = useState<Chip>('all');
  const blank = { open: false, title: '', subject: '', marks: '', dueOn: '', instructions: '', projectId: '' };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const b = await getJson<{ assignments: Assignment[] }>('/api/assignments');
    if (b === null) { setError('Could not load assignments.'); return; }
    setRows(b.assignments);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const match = (a: Assignment, c: Chip): boolean => c === 'all'
    || (c === 'due' ? a.dueSoon && !isDone(stateOf(a)) : c === 'progress' ? stateOf(a) === 'progress' : isDone(stateOf(a)));
  const shown = (rows ?? []).filter((a) => match(a, chip));
  const create = async (publish: boolean): Promise<void> => {
    if (form.title.trim() === '') { setError('Give the assignment a title.'); return; }
    const r = await fetch('/api/assignments', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: form.title.trim(), subject: form.subject.trim() || null, marks: form.marks === '' ? null : Number(form.marks),
        dueOn: form.dueOn || null, instructions: form.instructions.trim() || null, projectId: form.projectId || null, publish }),
    });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setForm(blank); setError(null); toast(publish ? 'Assignment published' : 'Saved as a draft'); await load();
  };
  return (
    <div className="stu" data-testid="assignments">
      <header className="stu__head">
        <div>
          <h2 className="stu__title">Assignments</h2>
          <p className="stu__lede">Open an assignment to draft, parse the script into scenes and plan every character’s costume — by hand.</p>
        </div>
        <div className="stu__actions">
          <Link className="button button--ghost button--sm" href="/students/feedback" data-testid="assignments-feedback">Instructor feedback</Link>
          <button type="button" className="button button--primary button--sm" data-testid="assignments-new" onClick={() => setForm((f) => ({ ...f, open: !f.open }))}>+ New assignment</button>
        </div>
      </header>
      <div className="tlib__chips" role="group" aria-label="Filter assignments">
        {(Object.keys(CHIP_LABEL) as Chip[]).map((c) => (
          <button key={c} type="button" className={`tlib__chip${chip === c ? ' is-current' : ''}`} aria-pressed={chip === c} data-testid={`assignments-chip-${c}`} onClick={() => setChip(c)}>
            {CHIP_LABEL[c]} <span className="tlib__chip-count">{(rows ?? []).filter((a) => match(a, c)).length}</span>
          </button>
        ))}
      </div>
      {form.open ? (
        <section className="tprof__panel" data-testid="assignments-form">
          <p className="tprof__muted">Anyone in your organisation can set an assignment; you see and grade the submissions to yours.</p>
          <div className="dcreate__fields">
            <label className="dcreate__field"><span>Title</span><input className="phx__input" value={form.title} maxLength={200} data-testid="assignments-title" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Course</span><input className="phx__input" value={form.subject} maxLength={80} placeholder="e.g. Semester 5 · Costume history" data-testid="assignments-subject" onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Marks</span><input className="phx__input" type="number" min={1} value={form.marks} data-testid="assignments-marks" onChange={(e) => setForm((f) => ({ ...f, marks: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Due</span><input className="phx__input" type="date" value={form.dueOn} data-testid="assignments-due" onChange={(e) => setForm((f) => ({ ...f, dueOn: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Production</span>
              <select className="pid__select" value={form.projectId} onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}>
                <option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </label>
          </div>
          <label className="dcreate__field"><span>Brief</span><textarea className="phx__input" rows={4} maxLength={8000} value={form.instructions} data-testid="assignments-instructions" onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} /></label>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" data-testid="assignments-draft" onClick={() => { void create(false); }}>Save draft</button>
            <button type="button" className="button button--primary button--sm" data-testid="assignments-publish" onClick={() => { void create(true); }}>Publish</button>
          </div>
        </section>
      ) : null}
      {rows === null ? <p className="tprof__muted" aria-busy="true">Loading…</p>
        : shown.length === 0 ? <p className="stu__empty" data-testid="assignments-empty">{rows.length === 0 ? 'No assignments yet.' : `None ${CHIP_LABEL[chip].toLowerCase()}.`}</p> : (
          <ul className="stu__grid" data-testid="assignments-grid">
            {shown.map((a) => <li key={a.id}><AssignmentCard a={a} /></li>)}
          </ul>
        )}
    </div>
  );
}

/**
 * One assignment as preview36 draws it: the title, who set it and when it is
 * due, the status; then the draft and its scenes side by side, or one scene
 * opened to plan (`?scene=<key>`). The app's own parts of it follow underneath:
 * handing in a file or a production, a study board for it, the feedback, and —
 * for whoever set it — every submission to grade, each draft one click away
 * (`?student=<id>`, read-only).
 */
export function AssignmentDetail({ id, projects }: { id: string; projects: readonly { id: string; title: string }[] }): React.ReactElement {
  const params = useSearchParams();
  const sceneKey = params.get('scene');
  const studentParam = params.get('student');
  const [a, setA] = useState<Assignment | null | undefined>(undefined);
  const [subs, setSubs] = useState<Submission[] | null>(null);
  const [read, setRead] = useState<DraftRead | null | undefined>(undefined);
  const [projectId, setProjectId] = useState('');
  const [grades, setGrades] = useState<Record<string, { grade: string; feedback: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/assignments/${id}`).catch(() => null);
    if (r === null || !r.ok) { setA(null); return; }
    const b = (await r.json()) as { assignment: Assignment; submissions: Submission[] | null };
    setA(b.assignment); setSubs(b.submissions);
  }, [id]);
  const loadDraft = useCallback(async () => {
    const q = studentParam === null ? '' : `?student=${encodeURIComponent(studentParam)}`;
    const r = await fetch(`/api/assignments/${id}/draft${q}`).catch(() => null);
    setRead(r === null || !r.ok ? null : (await r.json()) as DraftRead);
  }, [id, studentParam]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadDraft(); }, [loadDraft]);
  const submit = async (status: 'in_progress' | 'submitted', file: File | null): Promise<void> => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { status };
      if (projectId !== '') body['projectId'] = projectId;
      if (file !== null) {
        const up = await uploadFile(file, ['application/pdf', ...IMAGE_TYPES.filter((t) => t !== 'image/gif')], MAX_IMAGE_BYTES);
        if ('error' in up) { setError(up.error); return; }
        Object.assign(body, up, { fileName: file.name.slice(0, 200) });
      }
      const r = await fetch(`/api/assignments/${id}/submission`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
      setError(null); toast(status === 'submitted' ? 'Submitted' : 'Saved'); await load();
    } finally { setBusy(false); }
  };
  const grade = async (s: Submission): Promise<void> => {
    const g = grades[s.id] ?? { grade: '', feedback: '' };
    const r = await fetch(`/api/submissions/${s.id}/grade`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grade: g.grade, feedback: g.feedback || null }) });
    if (!r.ok) { setError(await errorOf(r, 'Not graded.')); return; }
    setError(null); toast('Graded'); await load();
  };
  const publish = async (): Promise<void> => {
    const r = await fetch(`/api/assignments/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publish: true }) });
    if (!r.ok) { setError(await errorOf(r, 'Not published.')); return; }
    await load();
  };
  if (a === undefined) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  if (a === null) return <p className="tlib__empty" data-testid="assignment-missing">No such assignment — or it is a draft only its author can see.</p>;
  const mine = a.mySubmission;
  const reviewing = studentParam !== null && a.isAuthor;
  const reviewed = reviewing ? subs?.find((s) => s.studentId === studentParam) ?? null : null;
  const base = `/students/assignments/${id}${reviewing ? `?student=${encodeURIComponent(studentParam ?? '')}` : ''}`;
  const sceneHref = (key: string): string => `${base}${reviewing ? '&' : '?'}scene=${encodeURIComponent(key)}`;
  const scenes = read?.draft?.scenes ?? [];
  const openAt = sceneKey === null ? -1 : scenes.findIndex((s) => s.key === sceneKey);
  const openScene = scenes[openAt];
  const working = a.publishedAt !== null && (!a.isAuthor || reviewing);
  const status = mine === null ? 'todo' : mine.status;
  const lede = [byLine(a), a.subject, a.dueOn === null ? 'no due date' : `due ${dayMonth(a.dueOn)}`, a.marks === null ? null : `${a.marks} marks`]
    .filter((x): x is string => x !== null && x !== '').join(' · ');
  return (
    <div className="stu" data-testid="assignment-detail">
      <nav className="stu__crumbs" aria-label="Assignment">
        <Link href="/students/assignments">Assignments</Link>
        <span aria-hidden="true">›</span>
        {sceneKey === null ? <b>{a.title}</b> : (
          <>
            <Link href={base}>{a.title}</Link>
            <span aria-hidden="true">›</span>
            <b>{openScene === undefined ? 'Scene' : sceneLabel(openScene, openAt)}</b>
          </>
        )}
        {reviewing ? <span className="stu__crumbs-note" data-testid="assignment-reviewing">· {reviewed?.student ?? 'A student'}’s draft, read only</span> : null}
      </nav>
      {sceneKey !== null && working && read !== null && read !== undefined ? (
        <ScenePlan key={sceneKey} assignmentId={id} read={read} setRead={setRead} sceneKey={sceneKey} readOnly={reviewing || read.locked} sceneHref={sceneHref} />
      ) : (
        <>
          <header className="stu__head">
            <div>
              <h2 className="stu__title" data-testid="assignment-title">{a.title}</h2>
              <p className="stu__lede">{lede}</p>
            </div>
            {a.publishedAt !== null && !a.isAuthor ? (
              <label className="stu__status">
                <span className="studoc__sr">Status</span>
                <select className="pid__select" data-testid="assignment-status-select" value={status} disabled={busy || status === 'graded'}
                  onChange={(e) => { const v = e.target.value; if (v === 'in_progress' || v === 'submitted') void submit(v, null); }}>
                  <option value="todo" disabled={mine !== null}>Not started</option>
                  <option value="in_progress">In progress</option>
                  <option value="submitted">Submitted</option>
                  {status === 'graded' ? <option value="graded">Graded</option> : null}
                </select>
              </label>
            ) : null}
          </header>
          {a.publishedAt === null ? <p data-testid="assignment-draft">Draft — only you can see it. <button type="button" className="button button--ghost button--sm" data-testid="assignment-publish" onClick={() => { void publish(); }}>Publish</button></p> : null}
          {working ? (
            read === undefined ? <p className="tprof__muted" aria-busy="true">Loading…</p>
              : read === null ? <p className="tlib__error" role="alert" data-testid="assignment-work-unreadable">The draft could not be read just now.</p>
                : <AssignmentWork key={reviewing ? `review-${studentParam ?? ''}` : 'mine'} assignmentId={id} title={a.title} brief={a.instructions}
                    read={read} setRead={setRead} readOnly={reviewing} sceneHref={sceneHref} onStarted={() => { void load(); }} />
          ) : (
            <section className="stu__panel" data-testid="assignment-brief">
              <h3 className="stu__panel-title">Brief</h3>
              {a.instructions === null ? <p className="tprof__muted">No instructions.</p> : <p className="sasg__instructions">{a.instructions}</p>}
            </section>
          )}
          {a.publishedAt === null || a.isAuthor ? null : (
            <section className="stu__panel" data-testid="assignment-mine">
              <h3 className="stu__panel-title">Your submission</h3>
              <p data-testid="assignment-mine-status">{mine === null ? 'Not started' : mine.status === 'in_progress' ? 'In progress' : mine.status === 'submitted' ? `Submitted ${mine.submittedAt?.slice(0, 10) ?? ''}` : `Graded: ${mine.grade ?? ''}`}</p>
              {mine?.file == null ? null : <p><a href={mine.file.url} target="_blank" rel="noopener noreferrer">{mine.file.name}</a></p>}
              {mine?.projectTitle == null ? null : <p>Production: {mine.projectTitle}</p>}
              {mine?.status === 'graded' ? (
                <div className="tprof__panel" data-testid="assignment-feedback">
                  <p><strong>{mine.grade}</strong> · by {mine.gradedBy}</p>
                  <p>{mine.feedback ?? 'No written feedback.'}</p>
                </div>
              ) : (
                <>
                  <p className="stu__mini">Your draft above is handed in with it; add a production or a file if the brief asks for one.</p>
                  {/* Appendix J, J.6: a study board started from this assignment. */}
                  <AssignmentBoard title={a.title} instructions={a.instructions} />
                  <label className="dcreate__field"><span>Submit a production</span>
                    <select className="pid__select" value={projectId} data-testid="assignment-project" onChange={(e) => setProjectId(e.target.value)}>
                      <option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                  </label>
                  <label className="dcreate__field"><span>…or a file (PDF or image)</span>
                    <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" disabled={busy} data-testid="assignment-file"
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void submit('in_progress', f); }} />
                  </label>
                  <div className="tlib__dialog-actions">
                    <button type="button" className="button button--primary button--sm" disabled={busy} data-testid="assignment-submit" onClick={() => { void submit('submitted', null); }}>Submit</button>
                  </div>
                </>
              )}
            </section>
          )}
          {subs === null || reviewing ? null : (
            <section className="stu__panel" data-testid="assignment-submissions">
              <h3 className="stu__panel-title">Submissions <span className="tprof__pill">{subs.length}</span></h3>
              {subs.length === 0 ? <p className="tlib__empty">Nobody has submitted yet.</p> : (
                <ul className="dhome__activity">
                  {subs.map((s) => (
                    <li key={s.id} className="dhome__event" data-testid="submission" data-submission={s.id} data-status={s.status}>
                      <span className="dhome__event-what">
                        {s.student} — {s.status === 'graded' ? `graded ${s.grade ?? ''}` : s.status === 'submitted' ? 'submitted' : 'in progress'}
                        {s.file === null ? null : <> · <a href={s.file.url} target="_blank" rel="noopener noreferrer">{s.file.name}</a></>}
                        {s.projectTitle === null ? null : ` · ${s.projectTitle}`}
                        {' · '}<Link href={`/students/assignments/${id}?student=${encodeURIComponent(s.studentId)}`} data-testid={`submission-draft-${s.id}`}>Open the draft</Link>
                      </span>
                      {s.status !== 'submitted' ? null : (
                        <span className="tlib__form-row">
                          <input className="phx__input" placeholder="Grade" maxLength={20} aria-label={`Grade for ${s.student}`} value={grades[s.id]?.grade ?? ''} data-testid={`grade-${s.id}`}
                            onChange={(e) => setGrades((g) => ({ ...g, [s.id]: { grade: e.target.value, feedback: g[s.id]?.feedback ?? '' } }))} />
                          <input className="phx__input" placeholder="Feedback" maxLength={4000} aria-label={`Feedback for ${s.student}`} value={grades[s.id]?.feedback ?? ''} data-testid={`feedback-${s.id}`}
                            onChange={(e) => setGrades((g) => ({ ...g, [s.id]: { grade: g[s.id]?.grade ?? '', feedback: e.target.value } }))} />
                          <button type="button" className="button button--ghost button--sm" data-testid={`grade-save-${s.id}`} onClick={() => { void grade(s); }}>Grade</button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}

export function FeedbackBoard(): React.ReactElement {
  const [b, setB] = useState<{ received: (Submission & { assignmentTitle: string })[]; toGrade: (Submission & { assignmentTitle: string; assignmentId: string })[] } | null>(null);
  useEffect(() => { void getJson<typeof b>('/api/feedback').then(setB); }, []);
  if (b === null) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  return (
    <div className="dhome__stack" data-testid="feedback">
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Feedback you received <span className="tprof__pill">{b.received.length}</span></h3>
        {b.received.length === 0 ? <p className="tlib__empty" data-testid="feedback-received-empty">Nothing graded yet.</p> : (
          <ul className="dhome__activity">{b.received.map((s) => (
            <li key={s.id} className="dhome__event" data-testid="feedback-received">
              <span className="dhome__event-what"><strong>{s.assignmentTitle}</strong> — {s.grade} · by {s.gradedBy}<br />{s.feedback ?? 'No written feedback.'}</span>
            </li>
          ))}</ul>
        )}
      </section>
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Waiting for your grade <span className="tprof__pill">{b.toGrade.length}</span></h3>
        {b.toGrade.length === 0 ? <p className="tlib__empty">Nothing to grade.</p> : (
          <ul className="dhome__activity">{b.toGrade.map((s) => (
            <li key={s.id} className="dhome__event" data-testid="feedback-to-grade"><span className="dhome__event-what">{s.assignmentTitle} — {s.student}</span>
              <Link className="button button--ghost button--sm" href={hrefFor('assignment', s.assignmentId)}>Open</Link></li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

/* ── prints and styles ──────────────────────────────────────────────────── */

export function StudyLibrary({ kind }: { kind: 'prints' | 'styles' }): React.ReactElement {
  const [tab, setTab] = useState<'mine' | 'class'>('mine');
  const [klass, setKlass] = useState<{ id: string; title: string; technique: string | null; era: string | null; region: string | null; imageUrl: string | null; createdBy: string; createdAt: string }[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => { if (tab === 'class') void getJson<{ items: NonNullable<typeof klass> }>(`/api/class/${kind}`).then((b) => setKlass(b?.items ?? [])); }, [tab, kind]);
  const share = async (id: string): Promise<void> => {
    const r = await fetch(`/api/my/items/${id}/share`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (r.ok) { toast('Shared to class'); setVersion((v) => v + 1); }
  };
  const fields: readonly GridField[] = kind === 'prints'
    ? [{ key: 'title', label: 'Title', kind: 'text', required: true, max: 120 }, { key: 'technique', label: 'Technique', kind: 'text', max: 80 }, { key: 'era', label: 'Era', kind: 'text', max: 80 }, { key: 'note', label: 'Note', kind: 'textarea', max: 1000 }]
    : [{ key: 'title', label: 'Title', kind: 'text', required: true, max: 120 }, { key: 'era', label: 'Era', kind: 'text', max: 80 }, { key: 'region', label: 'Region', kind: 'text', max: 80 }, { key: 'note', label: 'Note', kind: 'textarea', max: 1000 }];
  return (
    <div className="dhome__stack" data-testid={`study-${kind}`}>
      <nav className="dbill__tabs" aria-label={kind}>
        {(['mine', 'class'] as const).map((t) => (
          <button key={t} type="button" className={`dhome__tab${tab === t ? ' is-current' : ''}`} aria-pressed={tab === t} data-testid={`study-tab-${t}`} onClick={() => setTab(t)}>
            {t === 'mine' ? 'Mine — private to you' : 'Shared with the class'}
          </button>
        ))}
      </nav>
      {tab === 'mine' ? (
        <LibraryGrid key={version} listUrl={`/api/my/${kind}`} itemBase="/api/library-items" noun={kind === 'prints' ? 'print' : 'style'} monogram search
          fields={fields} testid={`my-${kind}`} image metaKeys={kind === 'prints' ? ['technique', 'era'] : ['era', 'region']}
          empty={{ line: `No ${kind} yet — private to you until you share one.`, lineArt: 'document' }}
          itemAction={(item) => (item['shared'] === true ? <span className="tprof__pill">Shared</span> : (
            <button type="button" className="button button--ghost button--sm" data-testid={`share-${item.id}`} onClick={() => { void share(item.id); }}>Share to class</button>
          ))} />
      ) : klass === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : klass.length === 0 ? <p className="tlib__empty" data-testid="class-empty">Nothing shared with the class yet.</p> : (
        <ul className="dcreate__refs">{klass.map((i) => (
          <li key={i.id} data-testid="class-item">
            {i.imageUrl === null ? <Monogram name={i.title} /> : <img src={i.imageUrl} alt={i.title} />}
            <strong>{i.title}</strong>
            <span className="tprof__muted">{[i.technique, i.era, i.region].filter((x) => x !== null).join(' · ')}</span>
            <span className="tprof__muted">{addedBy(i.createdBy, i.createdAt)}</span>
          </li>
        ))}</ul>
      )}
    </div>
  );
}

/* ── community ──────────────────────────────────────────────────────────── */

interface Group { id: string; name: string; description: string | null; members: number; joined: boolean; posts: number }
interface Post { id: string; groupId: string | null; groupName: string | null; kind: string; body: string; author: string; createdAt: string; likes: number; liked: boolean; imageUrl: string | null; comments: { id: string; body: string; author: string }[] }

export function Community(): React.ReactElement {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [kind, setKind] = useState<'recent' | 'question' | 'showcase'>('recent');
  const [draft, setDraft] = useState({ kind: 'discussion', body: '', groupId: '' });
  const [file, setFile] = useState<File | null>(null);
  const [newGroup, setNewGroup] = useState('');
  const [comment, setComment] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [g, p] = await Promise.all([getJson<{ groups: Group[] }>('/api/community/groups'), getJson<{ posts: Post[] }>(`/api/community/posts${kind === 'recent' ? '' : `?kind=${kind}`}`)]);
    setGroups(g?.groups ?? []); setPosts(p?.posts ?? []);
  }, [kind]);
  useEffect(() => { void load(); }, [load]);
  const post = async (): Promise<void> => {
    if (draft.body.trim() === '') { setError('Write something first.'); return; }
    const body: Record<string, unknown> = { kind: draft.kind, body: draft.body.trim(), groupId: draft.groupId || null };
    if (file !== null) { const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES); if ('error' in up) { setError(up.error); return; } Object.assign(body, up); }
    const r = await fetch('/api/community/posts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { setError(await errorOf(r, 'Not posted.')); return; }
    setDraft({ kind: 'discussion', body: '', groupId: '' }); setFile(null); setError(null); await load();
  };
  const act = async (url: string, method = 'POST', payload?: unknown): Promise<void> => {
    const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload) });
    if (!r.ok) setError(await errorOf(r, 'Not saved.')); else await load();
  };
  return (
    <div className="dcreate__split dcreate__split--wide" data-testid="community">
      <div className="dhome__stack">
        <section className="tprof__panel" data-testid="community-composer">
          <textarea className="phx__input" rows={3} maxLength={4000} placeholder="Share work, ask the class, start a discussion" aria-label="Post" value={draft.body}
            data-testid="community-body" onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))} />
          <div className="tlib__form-row">
            <select className="pid__select" aria-label="Kind" value={draft.kind} data-testid="community-kind" onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value }))}>
              <option value="discussion">Discussion</option><option value="question">Question</option><option value="showcase">Showcase</option>
            </select>
            <select className="pid__select" aria-label="Group" value={draft.groupId} onChange={(e) => setDraft((d) => ({ ...d, groupId: e.target.value }))}>
              <option value="">Everyone</option>{(groups ?? []).filter((g) => g.joined).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <input type="file" accept={IMAGE_TYPES.join(',')} aria-label="Image" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <button type="button" className="button button--primary button--sm" data-testid="community-post" onClick={() => { void post(); }}>Post</button>
          </div>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
        </section>
        <div className="tlib__chips" role="group" aria-label="Feed">
          {(['recent', 'question', 'showcase'] as const).map((k) => (
            <button key={k} type="button" className={`tlib__chip${kind === k ? ' is-current' : ''}`} aria-pressed={kind === k} data-testid={`community-chip-${k}`} onClick={() => setKind(k)}>
              {k === 'recent' ? 'Recent' : k === 'question' ? 'Questions' : 'Showcase'}
            </button>
          ))}
        </div>
        {posts === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : posts.length === 0 ? <p className="tlib__empty" data-testid="community-empty">No posts yet.</p> : (
          <ul className="dhome__stack scomm__feed">
            {posts.map((p) => (
              <li key={p.id} className="tprof__panel" data-testid="community-post-item" data-post={p.id}>
                <p className="tprof__muted">{p.author} · {p.kind}{p.groupName === null ? '' : ` · ${p.groupName}`} · {p.createdAt.slice(0, 10)}</p>
                <p>{p.body}</p>
                {p.imageUrl === null ? null : <img className="scomm__image" src={p.imageUrl} alt="" />}
                <div className="tlib__actions">
                  <button type="button" className="button button--ghost button--sm" aria-pressed={p.liked} data-testid={`like-${p.id}`} onClick={() => { void act(`/api/community/posts/${p.id}/react`); }}>
                    {p.liked ? 'Liked' : 'Like'} · <span data-testid={`likes-${p.id}`}>{p.likes}</span>
                  </button>
                  <span className="tprof__muted" data-testid={`comments-${p.id}`}>{plural(p.comments.length, 'comment')}</span>
                </div>
                <ul>{p.comments.map((c) => <li key={c.id}><strong>{c.author}</strong> {c.body}</li>)}</ul>
                <div className="tlib__form-row">
                  <input className="phx__input" placeholder="Comment" aria-label="Comment" value={comment[p.id] ?? ''} data-testid={`comment-${p.id}`} onChange={(e) => setComment((c) => ({ ...c, [p.id]: e.target.value }))} />
                  <button type="button" className="button button--ghost button--sm" data-testid={`comment-send-${p.id}`}
                    onClick={() => { void act(`/api/community/posts/${p.id}/comments`, 'POST', { body: comment[p.id] ?? '' }).then(() => setComment((c) => ({ ...c, [p.id]: '' }))); }}>Comment</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside className="tprof__panel" data-testid="community-groups">
        <h3 className="tprof__panel-title">Groups</h3>
        {(groups ?? []).length === 0 ? <p className="tprof__muted">No groups yet.</p> : (
          <ul className="dhome__activity">{(groups ?? []).map((g) => (
            <li key={g.id} className="dhome__event" data-testid="community-group" data-group={g.id}>
              <span className="dhome__event-what"><strong>{g.name}</strong><br /><span className="tprof__muted" data-testid={`group-members-${g.id}`}>{plural(g.members, 'member')}</span></span>
              <button type="button" className="button button--ghost button--sm" data-testid={`group-join-${g.id}`}
                onClick={() => { void act(`/api/community/groups/${g.id}/join`, g.joined ? 'DELETE' : 'POST'); }}>{g.joined ? 'Leave' : 'Join'}</button>
            </li>
          ))}</ul>
        )}
        <div className="tlib__form-row">
          <input className="phx__input" placeholder="New group" aria-label="New group name" maxLength={80} value={newGroup} data-testid="group-new-name" onChange={(e) => setNewGroup(e.target.value)} />
          <button type="button" className="button button--ghost button--sm" data-testid="group-new" onClick={() => { void act('/api/community/groups', 'POST', { name: newGroup }).then(() => setNewGroup('')); }}>Create</button>
        </div>
      </aside>
    </div>
  );
}

/* ── chat ───────────────────────────────────────────────────────────────── */

interface Thread { id: string; kind: string; title: string; lastBody: string | null; lastAt: string | null; unread: number }
interface Message { id: string; body: string; author: string; mine: boolean; createdAt: string }

export function Chat(): React.ReactElement {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [members, setMembers] = useState<{ id: string; displayName: string }[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const openRef = useRef<string | null>(null);
  const loadThreads = useCallback(async () => { const b = await getJson<{ threads: Thread[] }>('/api/chat/threads'); if (b !== null) setThreads(b.threads); }, []);
  const loadMessages = useCallback(async (id: string) => {
    const b = await getJson<{ messages: Message[] }>(`/api/chat/threads/${id}/messages`);
    if (openRef.current !== id) return;
    setMessages(b?.messages ?? []);
    await fetch(`/api/chat/threads/${id}/read`, { method: 'POST' });
    await loadThreads();
  }, [loadThreads]);
  useEffect(() => {
    void loadThreads();
    void getJson<{ id: string; displayName: string }[] | { members: { id: string; displayName: string }[] }>('/api/org/members').then((b) => setMembers(Array.isArray(b) ? b : b?.members ?? []));
    // Polls, as the vendor thread panel does: there is no push channel.
    const t = window.setInterval(() => { void loadThreads(); if (openRef.current !== null) void loadMessages(openRef.current); }, 10_000);
    return () => window.clearInterval(t);
  }, [loadThreads, loadMessages]);
  const choose = (id: string): void => { openRef.current = id; setOpen(id); setMessages(null); void loadMessages(id); };
  const send = async (): Promise<void> => {
    if (open === null || text.trim() === '') return;
    const r = await fetch(`/api/chat/threads/${open}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body: text.trim() }) });
    if (!r.ok) { setError(await errorOf(r, 'Not sent.')); return; }
    setText(''); setError(null); await loadMessages(open);
  };
  const direct = async (userId: string): Promise<void> => {
    const r = await fetch('/api/chat/direct', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId }) });
    if (!r.ok) { setError(await errorOf(r, 'Could not open the thread.')); return; }
    const { id } = (await r.json()) as { id: string };
    await loadThreads(); choose(id);
  };
  return (
    <div className="dcreate__split" data-testid="chat">
      <aside className="dhome__stack" data-testid="chat-threads">
        <select className="pid__select" aria-label="Message a member" value="" data-testid="chat-direct" onChange={(e) => { if (e.target.value !== '') void direct(e.target.value); }}>
          <option value="">Message a member…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
        </select>
        {threads === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : threads.length === 0 ? <p className="tlib__empty" data-testid="chat-empty">No conversations yet.</p> : threads.map((t) => (
          <button key={t.id} type="button" className={`dcreate__person${open === t.id ? ' is-current' : ''}`} aria-pressed={open === t.id} data-testid="chat-thread" data-thread={t.id} onClick={() => choose(t.id)}>
            <Monogram name={t.title} size="sm" /><span>{t.title}<br /><span className="tprof__muted">{t.lastBody ?? 'No messages yet'}</span></span>
            {t.unread === 0 ? null : <span className="tprof__pill" data-testid={`chat-unread-${t.id}`}>{t.unread}</span>}
          </button>
        ))}
      </aside>
      <section className="tprof__panel" data-testid="chat-view">
        {open === null ? <p className="tprof__muted">Pick a conversation.</p> : messages === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : (
          <>
            <ul className="schat__messages">{messages.map((m) => <li key={m.id} className={m.mine ? 'is-mine' : undefined} data-testid="chat-message"><strong>{m.author}</strong> {m.body}</li>)}</ul>
            <div className="tlib__form-row">
              <input className="phx__input" placeholder="Write a message" aria-label="Message" maxLength={4000} value={text} data-testid="chat-text" onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void send(); }} />
              <button type="button" className="button button--primary button--sm" data-testid="chat-send" onClick={() => { void send(); }}>Send</button>
            </div>
          </>
        )}
        {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

/* ── fashion laws ───────────────────────────────────────────────────────── */

interface Law { id: string; title: string; jurisdiction: string; topics: string[]; year: number | null; summary: string | null; sourceUrl: string; addedBy: string; createdAt: string }
const JURIS: Record<string, string> = { india: 'India', international: 'International', eu: 'EU', usa: 'USA', uk: 'UK', france: 'France', other: 'Other' };
const TOPIC: Record<string, string> = { ip: 'IP & Trademark', labor: 'Labor', trade: 'Trade', sustainability: 'Sustainability', labelling: 'Labelling', heritage: 'Heritage' };
const LAW_TABS: readonly { key: string; label: string; test: (l: Law) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'india', label: 'India', test: (l) => l.jurisdiction === 'india' },
  { key: 'international', label: 'International', test: (l) => l.jurisdiction !== 'india' },
  { key: 'ip', label: 'IP & Trademark', test: (l) => l.topics.includes('ip') },
  { key: 'labor', label: 'Labor & Trade', test: (l) => l.topics.includes('labor') || l.topics.includes('trade') },
  { key: 'sustainability', label: 'Sustainability', test: (l) => l.topics.includes('sustainability') },
];

export function Laws(): React.ReactElement {
  const [laws, setLaws] = useState<Law[] | null>(null);
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const blank = { title: '', jurisdiction: 'india', year: '', sourceUrl: '', topics: [] as string[], summary: '' };
  const [form, setForm] = useState(blank);
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { const b = await getJson<{ laws: Law[] }>('/api/laws'); setLaws(b?.laws ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const q = query.trim().toLowerCase();
  const searched = useMemo(() => (laws ?? []).filter((l) => q === '' || `${l.title} ${l.summary ?? ''}`.toLowerCase().includes(q)), [laws, q]);
  const shown = searched.filter((l) => LAW_TABS.find((t) => t.key === tab)?.test(l) ?? true);
  const add = async (): Promise<void> => {
    const r = await fetch('/api/laws', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: form.title, jurisdiction: form.jurisdiction, year: form.year === '' ? null : Number(form.year), sourceUrl: form.sourceUrl, topics: form.topics, summary: form.summary || null }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setForm(blank); setAdding(false); setError(null); await load();
  };
  const saveSummary = async (id: string): Promise<void> => {
    const r = await fetch(`/api/laws/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ summary: summaries[id] ?? '' }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    await load();
  };
  return (
    <div className="dhome__stack" data-testid="laws">
      <div className="tlib__toolbar">
        <input className="phx__input tlib__search" type="search" placeholder="Search laws" aria-label="Search laws" value={query} data-testid="laws-search" onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="button button--primary button--sm" data-testid="laws-add" onClick={() => setAdding((a) => !a)}>+ Add law</button>
      </div>
      <div className="tlib__chips" role="group" aria-label="Laws">
        {LAW_TABS.map((t) => (
          <button key={t.key} type="button" className={`tlib__chip${tab === t.key ? ' is-current' : ''}`} aria-pressed={tab === t.key} data-testid={`laws-tab-${t.key}`} onClick={() => setTab(t.key)}>
            {t.label} <span className="tlib__chip-count">{searched.filter(t.test).length}</span>
          </button>
        ))}
      </div>
      {adding ? (
        <section className="tprof__panel" data-testid="laws-form">
          <div className="dcreate__fields">
            <label className="dcreate__field"><span>Title</span><input className="phx__input" value={form.title} maxLength={200} data-testid="laws-title" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Jurisdiction</span>
              <select className="pid__select" value={form.jurisdiction} onChange={(e) => setForm((f) => ({ ...f, jurisdiction: e.target.value }))}>{Object.entries(JURIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="dcreate__field"><span>Year</span><input className="phx__input" type="number" value={form.year} onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Official source (https://)</span><input className="phx__input" value={form.sourceUrl} data-testid="laws-source" onChange={(e) => setForm((f) => ({ ...f, sourceUrl: e.target.value }))} /></label>
          </div>
          <fieldset className="dcreate__field"><legend>Topics</legend>
            {Object.entries(TOPIC).map(([k, v]) => (
              <label key={k}><input type="checkbox" checked={form.topics.includes(k)} data-testid={`laws-topic-${k}`}
                onChange={(e) => setForm((f) => ({ ...f, topics: e.target.checked ? [...f.topics, k] : f.topics.filter((t) => t !== k) }))} /> {v}</label>
            ))}
          </fieldset>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="tlib__dialog-actions"><button type="button" className="button button--primary button--sm" data-testid="laws-save" onClick={() => { void add(); }}>Save</button></div>
        </section>
      ) : null}
      {laws === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : shown.length === 0 ? <p className="tlib__empty" data-testid="laws-empty">No laws here yet.</p> : (
        <ol className="slaw__list">
          {shown.map((l, n) => (
            <li key={l.id} className="tprof__panel" data-testid="law" data-law={l.id}>
              <p className="slaw__num" aria-hidden="true">{String(n + 1).padStart(2, '0')}</p>
              <strong>{l.title}</strong>
              <div className="tlib__chips"><span className="tprof__chip">{JURIS[l.jurisdiction] ?? l.jurisdiction}</span>{l.topics.map((t) => <span key={t} className="tprof__chip">{TOPIC[t] ?? t}</span>)}{l.year === null ? null : <span className="tprof__chip">{l.year}</span>}</div>
              {l.summary !== null ? <p>{l.summary}</p> : (
                <div className="tlib__form-row" data-testid={`law-nosummary-${l.id}`}>
                  <span className="tprof__muted">No summary yet — add one</span>
                  <input className="phx__input" aria-label={`Summary of ${l.title}`} maxLength={4000} value={summaries[l.id] ?? ''} onChange={(e) => setSummaries((s) => ({ ...s, [l.id]: e.target.value }))} />
                  <button type="button" className="button button--ghost button--sm" onClick={() => { void saveSummary(l.id); }}>Save summary</button>
                </div>
              )}
              <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer" data-testid={`law-source-${l.id}`}>Official source ↗</a>
              <span className="tprof__muted">{addedBy(l.addedBy, l.createdAt)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ── settings: school and programme ─────────────────────────────────────── */

export function SchoolFields(): React.ReactElement {
  const [form, setForm] = useState<{ school: string; programme: string } | null>(null);
  useEffect(() => { void getJson<Overview>('/api/students/overview').then((o) => setForm({ school: o?.school ?? '', programme: o?.programme ?? '' })); }, []);
  if (form === null) return <></>;
  const save = async (): Promise<void> => {
    const r = await fetch('/api/me/profile', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
    toast(r.ok ? 'Saved' : 'Not saved');
  };
  return (
    <section className="panel" data-testid="settings-school">
      <div className="panel__eyebrow">STUDENTS WORKSPACE — OPTIONAL</div>
      <div className="dcreate__fields">
        <label className="dcreate__field"><span>School</span><input className="phx__input" maxLength={120} value={form.school} data-testid="settings-school-name" onChange={(e) => setForm((f) => f === null ? f : { ...f, school: e.target.value })} /></label>
        <label className="dcreate__field"><span>Programme</span><input className="phx__input" maxLength={120} value={form.programme} data-testid="settings-programme" onChange={(e) => setForm((f) => f === null ? f : { ...f, programme: e.target.value })} /></label>
      </div>
      <button type="button" className="button button--sm" data-testid="settings-school-save" onClick={() => { void save(); }}>Save</button>
    </section>
  );
}

