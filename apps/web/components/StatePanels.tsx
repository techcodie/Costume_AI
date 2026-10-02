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
import { DevSignIn } from './DevBanner';
import { SignInForm } from './SignInForm';

/**
 * THE SIGN-IN SCREEN, which is now a real one.
 *
 * This used to say "authentication is not built yet" and offer a button that
 * signed anybody in as a seeded user. That sentence was true and the button
 * was the authentication. There is a credential now, so the form is the
 * primary path and the shim sits underneath it, visible only in development,
 * labelled as what it is.
 */
export function NoSession(): React.ReactElement {
  return (
    <section className="panel panel--session" data-testid="no-session">
      <SignInForm />
      {/*
        Renders nothing unless DEV_LOGIN is on and NODE_ENV is not production —
        the gate is inside DevSignIn. Kept BELOW the form rather than instead of
        it so that even in development the real path is the obvious one.
      */}
      <DevSignIn />
    </section>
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
