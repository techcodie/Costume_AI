/**
 * The Students dashboard's two registration panels (0191), rendered on the
 * server from the same reads the form and the queue make:
 *
 *  - YOUR ENROLMENT: the student's own registration in this studio — not sent,
 *    waiting (and with whom), approved, or declined with the reason — and the
 *    one thing to do next.
 *  - REGISTRATIONS FOR YOU: only for someone a registration has reached (the
 *    studio's owner, or a teacher a student named), with how many wait for them.
 *
 * Every number here is a count of rows the API returned. A read that failed
 * says so; it is never shown as "none".
 */
import Link from 'next/link';

import { day, decidersInWords, type QueueRow, type RegistrationView } from '../../lib/student-registration';

export function EnrolmentPanel({ view }: { view: RegistrationView | null }): React.ReactElement {
  if (view === null) {
    return (
      <section className="panel" data-testid="students-registration" data-status="unread">
        <div className="panel__eyebrow">YOUR ENROLMENT</div>
        <p className="panel__detail">Your registration could not be read just now.</p>
      </section>
    );
  }
  const reg = view.registration;
  const deciders = decidersInWords(view.deciders);
  if (reg === null) {
    return (
      <section className="panel" data-testid="students-registration" data-status="none">
        <div className="panel__eyebrow">YOUR ENROLMENT</div>
        <h2 className="panel__headline">Register as a student</h2>
        <p className="panel__detail">
          Tell the studio your institute, course and year, and send your student ID or admission letter. Your teacher or the
          studio’s owner approves it.
        </p>
        {deciders === null && view.teachers.length === 0 ? (
          <p className="panel__detail panel__detail--soft" data-testid="students-registration-no-decider">
            This studio has no teacher and no owner apart from you, so nobody here could approve it. Ask your teacher for their class
            link: opening it brings you into their studio, where you register.
          </p>
        ) : null}
        <Link className="button students-button-link" href="/students/register" data-testid="students-registration-open">Register as a student</Link>
      </section>
    );
  }
  return (
    <section className="panel" data-testid="students-registration" data-status={reg.status}>
      <div className="panel__eyebrow">YOUR ENROLMENT</div>
      <h2 className="panel__headline">
        {reg.status === 'pending' ? 'Waiting for approval' : reg.status === 'approved' ? 'Approved' : 'Declined — correct it and send again'}
      </h2>
      <p className="panel__detail">
        {reg.status === 'pending'
          ? `Sent on ${day(reg.submittedAt)}, reference ${reg.reference}. ${deciders === null ? 'Nobody here can approve it yet.' : `With ${deciders}.`}`
          : reg.status === 'approved'
            ? `Approved by ${reg.decidedBy ?? 'the studio'} on ${day(reg.decidedAt)}. Reference ${reg.reference}.`
            : `Declined by ${reg.decidedBy ?? 'the studio'} on ${day(reg.decidedAt)}.`}
      </p>
      {reg.status === 'declined' && reg.declineReason !== null ? (
        <blockquote className="streg__reason" data-testid="students-registration-reason">{reg.declineReason}</blockquote>
      ) : null}
      <Link className="button students-button-link" href="/students/register" data-testid="students-registration-open">
        {reg.status === 'declined' ? 'Correct your registration' : 'See your registration'}
      </Link>
    </section>
  );
}

/** Rendered only when at least one registration has reached the reader. */
export function RegistrationsForYouPanel({ rows }: { rows: QueueRow[] }): React.ReactElement | null {
  if (rows.length === 0) return null;
  const waiting = rows.filter((r) => r.canDecide).length;
  return (
    <section className="panel" data-testid="students-registrations-for-you" data-waiting={waiting}>
      <div className="panel__eyebrow">STUDENT REGISTRATIONS FOR YOU</div>
      <h2 className="panel__headline">
        {waiting === 0 ? 'Nothing is waiting for you' : `${waiting} ${waiting === 1 ? 'registration waits' : 'registrations wait'} for your decision`}
      </h2>
      <p className="panel__detail">Approve a student’s enrolment, or decline it with a reason they can act on.</p>
      <Link className="button students-button-link" href="/students/registrations" data-testid="students-registrations-open">Open the registrations</Link>
    </section>
  );
}
