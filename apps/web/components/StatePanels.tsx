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

export function NoSession(): React.ReactElement {
  return (
    <section className="panel panel--session" data-testid="no-session">
      <div className="panel__eyebrow">NOT SIGNED IN</div>
      <h2 className="panel__headline">Authentication is not built yet</h2>
      <p className="panel__detail">
        The API verifies a token it does not yet issue — there is no login page and no token
        endpoint. Rather than fake one, this screen says so.
      </p>
      <p className="panel__detail panel__detail--soft">
        In development, <code>pnpm dev</code> enables a login shim that signs you in as a
        seeded user. It refuses to start under <code>NODE_ENV=production</code>.
      </p>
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
