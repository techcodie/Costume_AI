/**
 * The two states every data screen has to be able to be.
 *
 * Both existed inline in the Scene Studio page and are now shared, because the
 * words matter more than the markup: "authentication is not built" and "the API
 * is unreachable" are claims about the system, and three screens each phrasing
 * them slightly differently is three chances to imply something untrue.
 *
 * Neither is a fallback that renders data. An unreachable API shows THIS, never
 * an empty list — an empty roster and a dead service look identical otherwise,
 * and only one of them is the user's problem to fix.
 */
import Link from 'next/link';
import { Suspense } from 'react';

import { DevSignIn } from './DevBanner';
import { SignInLink } from './SignInLink';
import { WorkshopSignedInNote } from './WorkshopSignedInNote';

/**
 * THE SIGNED-OUT PANEL. Since Update 5, Prompt 6 the way in is /sign-in (the
 * role grid, Sign in and Create account); this links there with the page as
 * `next`, rather than holding a form of its own. The history follows.
 *
 * THE SIGN-IN SCREEN, which is now a real one.
 *
 * This used to say "authentication is not built yet" and offer a button that
 * signed anybody in as a seeded user. That sentence was true and the button
 * was the authentication. There is a credential now, so the form is the
 * primary path and the shim sits underneath it, visible only in development,
 * labelled as what it is.
 *
 * A browser that holds a workshop's desk session instead is told so above the
 * form (Prompt 4b) — it is signed in, just not as a member.
 */
export function NoSession(): React.ReactElement {
  return (
    <section className="panel panel--session" data-testid="no-session">
      <WorkshopSignedInNote />
      {/* useSearchParams needs a boundary when a page around it renders statically. */}
      <Suspense fallback={null}><SignInLink /></Suspense>
      {/*
        Renders nothing unless DEV_LOGIN is on and NODE_ENV is not production —
        the gate is inside DevSignIn. Kept BELOW the form rather than instead of
        it so that even in development the real path is the obvious one.
      */}
      <DevSignIn />
    </section>
  );
}

/**
 * THE SAME REFUSAL, FOR A PRINT SURFACE.
 *
 * The four print routes — the two breakdown sheets, the costume sheet and the
 * measurement specification — each had their own bare `<p>Not signed in.</p>`:
 * no test id, four copies, and nothing to get a reader from there to a login.
 *
 * ── WHY IT IS NOT `NoSession` ──
 *
 * A sign-in FORM does not belong on a page whose whole purpose is to be
 * printed. A sheet that renders a password field would put one on paper. So
 * this refuses and says where to go, rather than offering the credential here.
 *
 * ── WHY IT IS A COMPONENT AT ALL ──
 *
 * One spelling. `/scene` is the recorded case: it kept its own inline copy of
 * the signed-out panel, the shared one changed when the login was built, and
 * the inline one went on saying "authentication is not built yet" underneath a
 * working login. Four copies is four chances at that.
 *
 * The test id is the other half — a refusal nothing can scan is a refusal that
 * can quietly become an empty sheet, and an empty sheet in a binder reads as a
 * production with nothing in it.
 */
export function NoSessionPrint({ what, next }: {
  what: string;
  /**
   * The page itself, for a print surface somebody reaches from a mailed link
   * (0233: the director's breakdown). It adds a LINK to the sign-in page that
   * comes back here, never a form; without it the refusal is as it was.
   */
  next?: string;
}): React.ReactElement {
  return (
    <main className="print-sheet">
      <p data-testid="print-no-session">
        <b>Not signed in,</b> so {what} is not printed. Nothing here is cached or
        invented — sign in on any other screen and come back to this one. An empty
        sheet and a refused one look identical on paper, and only one of them
        should go in a binder.
      </p>
      {next === undefined ? null : (
        <p className="no-print">
          {/*
            Signed in already? A link opened from webmail or a chat app arrives without the session (its cookies are
            sameSite strict); a click here is same-site and carries it. A plain <a>, so it is a real page load and
            not a client-side navigation that could reuse this refusal.
          */}
          <a className="link" href={next} data-testid="print-reopen-link">Open this page again</a>
          {' '}if you are already signed in: a link opened from a mail or chat app arrives without your session.
          {' '}Not signed in?{' '}
          <Link className="link" href={`/sign-in?next=${encodeURIComponent(next)}`} data-testid="print-sign-in-link">
            Sign in, and this page opens again
          </Link>
        </p>
      )}
    </main>
  );
}

/**
 * A print page a guest of the studio opened by its address, for a page that is not open to their role (PageShell's
 * "Not open to your role", lib/role-nav.ts guestMayOpen). Said plainly: "could not be read, refresh" would send them
 * to refresh a page that will never print for them.
 */
export function NotOpenPrint({ what }: { what: string }): React.ReactElement {
  return (
    <main className="print-sheet">
      <p data-testid="print-not-open">
        <b>Not open to your role,</b> so {what} is not printed. This page is for the studio&rsquo;s own team; you were
        invited as a guest, so you see what was shared with you.
      </p>
    </main>
  );
}

export function ApiUnreachable({ what }: { what: string }): React.ReactElement {
  return (
    <section className="panel panel--error" data-testid="api-unreachable">
      <div className="panel__eyebrow">
        <span className="panel__eyebrow-mark" aria-hidden="true">⊘</span> API UNREACHABLE
      </div>
      <h2 className="panel__headline">Cannot reach the breakdown service</h2>
      <p className="panel__primary">Start the API, then reload</p>
      <p className="panel__detail">
        Nothing is shown rather than an empty list, because {what}
      </p>
    </section>
  );
}
