/**
 * STUDENT REGISTRATIONS, FOR THE PEOPLE WHO DECIDE THEM — the studio's owner
 * sees every one, a teacher the ones that name them (0191's policy; nobody
 * else reads a row). Each is approved, or declined with a reason the student
 * reads. The student's ID file opens through a 60-second link, and each
 * opening is recorded in the studio's audit log.
 *
 * Rows are keyed and acted on by the registration's id, never by position.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { day, fileSize, STATUS_WORD, type QueueResponse, type QueueRow } from '../../lib/student-registration';
import { ClassLinkPanel } from './ClassLinkPanel';

const FILTERS = ['pending', 'approved', 'declined', 'all'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_WORD: Readonly<Record<Filter, string>> = { pending: 'Waiting', approved: 'Approved', declined: 'Declined', all: 'All' };
const EMPTY_WORDS: Readonly<Record<Filter, string>> = {
  pending: 'Nothing is waiting for you. A registration reaches the studio’s owner and the teacher its student names.',
  approved: 'None approved yet.',
  declined: 'None declined.',
  all: 'No student has named you, and none has registered with a studio you own.',
};

export function RegistrationQueue(): React.ReactElement {
  const [filter, setFilter] = useState<Filter>('pending');
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (f: Filter): Promise<void> => {
    const r = await fetch(`/api/students/registrations?status=${f}`, { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) { setRows(null); setError('The registrations could not be read just now. Try again in a moment.'); return; }
    setError(null);
    setRows(((await r.json()) as QueueResponse).registrations);
  }, []);
  useEffect(() => { void load(filter); }, [filter, load]);

  return (
    <div className="stu" data-testid="streg-queue" data-filter={filter}>
      <div className="stu__head">
        <div>
          {/* No heading: the page's head line already says Student Registrations (named once, the client, 20 December). */}
          <p className="stu__lede">Approve a student’s enrolment, or decline it with a reason they can act on. Nothing is approved without you.</p>
        </div>
        <div className="streg__filters" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f} type="button" className="button button--ghost button--small" aria-pressed={filter === f}
              onClick={() => { setRows(null); setFilter(f); }} data-testid="streg-filter" data-filter={f}>{FILTER_WORD[f]}</button>
          ))}
        </div>
      </div>
      <ClassLinkPanel />
      {error !== null ? <p className="streg__alert" role="alert" data-testid="streg-queue-error">{error}</p> : null}
      {error === null && rows === null ? <p className="stu__mini" data-testid="streg-queue-loading">Reading the registrations…</p> : null}
      {rows !== null && rows.length === 0 ? (
        <p className="stu__empty" data-testid="streg-queue-empty"><b>{FILTER_WORD[filter]}</b>{EMPTY_WORDS[filter]}</p>
      ) : null}
      {rows !== null && rows.length > 0 ? (
        <ul className="streg__queue" data-testid="streg-queue-list">
          {rows.map((r) => <li key={r.id}><QueueCard row={r} onDecided={() => { void load(filter); }} /></li>)}
        </ul>
      ) : null}
    </div>
  );
}

function QueueCard({ row, onDecided }: { row: QueueRow; onDecided: () => void }): React.ReactElement {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const decide = async (verb: 'approve' | 'decline'): Promise<void> => {
    if (verb === 'decline' && reason.trim() === '') { setNote('Say why it is declined: the student reads it and corrects their registration.'); return; }
    setBusy(true);
    setNote(null);
    const r = await fetch(`/api/students/registrations/${row.id}/${verb}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(verb === 'decline' ? { reason: reason.trim() } : {}),
    }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) {
      const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
      setNote(b?.error ?? 'It was not saved. Try again in a moment.');
      return;
    }
    onDecided();
  };

  const openFile = async (): Promise<void> => {
    setNote(null);
    const r = await fetch(`/api/students/registrations/${row.id}/id-file`, { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) {
      const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
      setNote(b?.error ?? 'The file could not be opened just now.');
      return;
    }
    setLink(((await r.json()) as { url: string }).url);
  };

  return (
    <article className="streg__card" data-testid="streg-queue-row" data-registration={row.id} data-status={row.status}>
      <div className="stu__card-top">
        <span className={`stu__badge ${row.status === 'approved' ? 'stu__badge--ok' : row.status === 'pending' ? 'stu__badge--ochre' : 'stu__badge--quiet'}`}>
          {STATUS_WORD[row.status]}
        </span>
        <span className="stu__mini">{row.reference} · sent {day(row.submittedAt)}</span>
      </div>
      <h3 className="stu__card-title">{row.student.name}</h3>
      <p className="stu__card-who">{row.student.email}</p>
      <dl className="streg__facts">
        <div><dt>Institute</dt><dd>{row.institute}</dd></div>
        <div><dt>Course</dt><dd>{row.course} · {row.yearOfStudy} year</dd></div>
        <div><dt>Mentor or faculty</dt><dd>{row.mentor === null ? 'None named' : row.decideAs === 'teacher' ? 'You' : row.mentor.name ?? 'A former member'}</dd></div>
        <div><dt>Interests</dt><dd>{row.interests.join(', ')}</dd></div>
        <div><dt>Wants from the studio</dt><dd>{row.goals.join(', ')}</dd></div>
        {row.portfolioUrl !== null ? (
          <div><dt>Portfolio</dt><dd><a href={row.portfolioUrl} target="_blank" rel="noreferrer">{row.portfolioUrl}</a></dd></div>
        ) : null}
        <div><dt>18 or older</dt><dd>{row.adult ? 'Yes' : 'No — under 18'}</dd></div>
        {row.guardian !== null ? (
          <div data-testid="streg-queue-guardian"><dt>Guardian</dt>
            <dd>{[row.guardian.name, row.guardian.email, row.guardian.phone].filter((x) => x !== null && x !== '').join(' · ')}
              {row.guardian.consentAt !== null ? ` — consent given ${day(row.guardian.consentAt)}` : ''}</dd>
          </div>
        ) : null}
        <div><dt>Student ID</dt><dd>{row.idFile.name} ({fileSize(row.idFile.byteSize)})</dd></div>
      </dl>
      {row.status !== 'pending' ? (
        <p className="stu__mini" data-testid="streg-queue-decided">
          {row.status === 'approved' ? 'Approved' : 'Declined'} by {row.decidedBy ?? 'a former member'} on {day(row.decidedAt)}
          {row.declineReason !== null ? <>: “{row.declineReason}”</> : '.'}
        </p>
      ) : null}
      <div className="streg__actions">
        {link === null
          ? <button type="button" className="button button--ghost button--small" onClick={() => { void openFile(); }} data-testid="streg-queue-id-file">Open the student ID</button>
          : <a className="button button--ghost button--small" href={link} target="_blank" rel="noreferrer" data-testid="streg-queue-id-file-link">Open {row.idFile.name} (60 seconds)</a>}
        {row.canDecide && !declining ? (
          <>
            <button type="button" className="button button--small" disabled={busy} onClick={() => { void decide('approve'); }} data-testid="streg-approve">Approve</button>
            <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => setDeclining(true)} data-testid="streg-decline">Decline…</button>
          </>
        ) : null}
      </div>
      {row.canDecide && declining ? (
        <div className="streg__decline">
          <label className="streg__field streg__field--full">
            <span>Why is it declined? The student reads this.</span>
            <textarea className="phx__input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="streg-decline-reason-input" />
          </label>
          <div className="streg__actions">
            <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => { void decide('decline'); }} data-testid="streg-decline-send">Decline with this reason</button>
            <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => { setDeclining(false); setNote(null); }}>Cancel</button>
          </div>
        </div>
      ) : null}
      {note !== null ? <p className="streg__alert" role="alert" data-testid="streg-queue-note">{note}</p> : null}
    </article>
  );
}
