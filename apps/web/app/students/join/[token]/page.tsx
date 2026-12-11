/**
 * /students/join/<token> — a class join link (0191). Signed out: sign in, or
 * make a student account, and come back here. Signed in as a student: which
 * studio it is, and Join; the session then moves to that studio and the
 * registration opens with its teachers. Any other account, an expired link
 * and a stopped one are each told so, plainly.
 *
 * The page never names the studio to somebody signed out: the link is read
 * only for a signed-in person (GET /v1/students/invites/:token).
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { AccountPage } from '../../../../components/AccountPage';
import { JoinClass } from '../../../../components/students/JoinClass';
import { day } from '../../../../lib/student-registration';
import { apiFetch, readSession } from '../../../../lib/proxy';

export const metadata: Metadata = { title: 'Join a class — CostumeAI Studio' };
export const dynamic = 'force-dynamic';

interface ClassLink {
  organisation: string; madeBy: string; expiresAt: string; state: 'open' | 'expired' | 'revoked';
  student: boolean; alreadyMember: boolean; canJoin: boolean;
}

export default async function JoinClassPage({ params }: { params: Promise<{ token: string }> }): Promise<React.ReactElement> {
  const { token } = await params;
  const back = encodeURIComponent(`/students/join/${encodeURIComponent(token)}`);
  const session = await readSession();
  if (session === null) {
    return (
      <AccountPage title="Join your class">
        <div className="acct" data-testid="join-signed-out">
          <p>Your teacher sent you a class link. Sign in with your student account, or make one, and you come back here to join.</p>
          <Link className="button button--primary" href={`/sign-up/student?next=${back}`} data-testid="join-sign-up">Create a student account</Link>
          <Link className="button button--ghost" href={`/sign-in?next=${back}`} data-testid="join-sign-in">I have an account: sign in</Link>
        </div>
      </AccountPage>
    );
  }
  const read = await apiFetch<ClassLink & { error?: string }>(session, `/v1/students/invites/${encodeURIComponent(token)}`).catch(() => null);
  if (read === null || (!read.ok && read.status !== 404)) {
    return <AccountPage title="Join your class"><p role="alert" data-testid="join-unreadable">The class link could not be read just now. Refresh to try again.</p></AccountPage>;
  }
  if (!read.ok) {
    return <AccountPage title="Join your class"><p role="alert" data-testid="join-closed" data-state="unknown">{read.body.error ?? 'This class link is not one we know. Ask your teacher for the current link.'}</p></AccountPage>;
  }
  const link = read.body;
  const title = `Join ${link.organisation}`;
  if (link.state !== 'open') {
    return (
      <AccountPage title={title}>
        <p role="alert" data-testid="join-closed" data-state={link.state}>
          {link.state === 'expired'
            ? `This class link expired on ${day(link.expiresAt)}. Ask ${link.madeBy} for a new one.`
            : `This class link was stopped by the studio. Ask ${link.madeBy} for the current link.`}
        </p>
      </AccountPage>
    );
  }
  if (!link.student) {
    return (
      <AccountPage title={title}>
        <p role="alert" data-testid="join-not-student">
          A class link is for student accounts. You are signed in with an account made for another role, so it cannot join a class.
          Sign out and sign in with your student account, or make one.
        </p>
      </AccountPage>
    );
  }
  return (
    <AccountPage title={title}>
      <div className="acct" data-testid="join-open">
        <p>
          {link.madeBy} invited their class to <b>{link.organisation}</b>. {link.alreadyMember
            ? 'You are already a member: joining opens it and your registration there.'
            : 'You join it as a student, then register there for your teacher’s approval.'}
        </p>
        <p className="acct__small">This link works until {day(link.expiresAt)}.</p>
        <JoinClass token={token} label={link.alreadyMember ? `Open ${link.organisation}` : `Join ${link.organisation}`} />
      </div>
    </AccountPage>
  );
}
