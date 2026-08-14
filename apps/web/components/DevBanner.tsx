/**
 * The shim announces itself, permanently and in the interface.
 *
 * Every other guard around the dev login is invisible in a screenshot. This one
 * is the point: a stub that looks like the real thing is what quietly becomes
 * the real thing, and nobody demos a screen with an orange bar across the top
 * and calls it finished.
 */
'use client';

import { useEffect, useState } from 'react';

/**
 * Ask the SERVER whether the shim is live. The route answers 404 when it is
 * not, which is also what a production build does — so nothing here peeks at an
 * env var, and nothing renders on a guess.
 */
function useDevShim(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    fetch('/api/dev-login').then((r) => setOn(r.ok)).catch(() => setOn(false));
  }, []);
  return on;
}

export function DevBanner(): React.ReactElement | null {
  const on = useDevShim();
  if (!on) return null;
  return (
    <div className="dev-banner" role="note" data-testid="dev-banner">
      <b>DEVELOPMENT LOGIN</b>
      <span>
        You are signed in as a seeded user with no password and no authentication of any kind.
        This shim exists so the app can be used before the auth service is built, and it refuses
        to start under NODE_ENV=production.
      </span>
    </div>
  );
}

/**
 * Signs in, then reloads so the server components pick up the cookies.
 *
 * GATED ON THE SAME PROBE as the banner. It rendered unconditionally at first,
 * which put a "Sign in as the development user" button on the production
 * no-session screen — a button that 404s, offering an entry that does not
 * exist. Caught by the production-build test, which is what that test is for.
 */
export function DevSignIn(): React.ReactElement | null {
  const on = useDevShim();
  if (!on) return null;
  return (
    <button
      type="button"
      className="button"
      data-testid="dev-signin"
      onClick={() => {
        void fetch('/api/dev-login', { method: 'POST' }).then(() => window.location.reload());
      }}
    >
      Sign in as the development user
    </button>
  );
}
