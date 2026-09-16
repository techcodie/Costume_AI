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
import { webFetch } from '../lib/base-path';

/** What commit the answering server booted at. Null until the probe returns. */
interface ServerIdentity {
  sha: string | null;
  branch: string | null;
  startedAt: string;
}

/**
 * Ask the SERVER whether the shim is live. The route answers 404 when it is
 * not, which is also what a production build does — so nothing here peeks at an
 * env var, and nothing renders on a guess.
 *
 * The same response now carries WHICH server answered — see
 * `lib/dev-server-identity.ts`. One request, two facts.
 */
function useDevShim(): { on: boolean; server: ServerIdentity | null } {
  const [on, setOn] = useState(false);
  const [server, setServer] = useState<ServerIdentity | null>(null);
  useEffect(() => {
    webFetch('/api/dev-login')
      .then(async (r) => {
        setOn(r.ok);
        if (!r.ok) return;
        const body = await r.json() as { server?: ServerIdentity };
        setServer(body.server ?? null);
      })
      .catch(() => setOn(false));
  }, []);
  return { on, server };
}

/**
 * How long this server has been up, in the units a reader acts on.
 *
 * THE AGE IS THE POINT, not the timestamp. "Started 4 days ago" is the sentence
 * that would have ended the investigation; an ISO string is a fact somebody
 * still has to do arithmetic on. Both are rendered — the age to be read, the
 * timestamp to be quoted.
 */
function age(startedAt: string): string {
  const ms = Date.now() - new Date(startedAt).getTime();
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function DevBanner(): React.ReactElement | null {
  const { on, server } = useDevShim();
  if (!on) return null;
  return (
    <div className="dev-banner" role="note" data-testid="dev-banner">
      <b>DEVELOPMENT LOGIN</b>
      <span>
        You are signed in as a seeded user with no password and no authentication of any kind.
        This shim exists so the app can be used before the auth service is built, and it refuses
        to start under NODE_ENV=production.
      </span>
      {/*
        ── WHICH SERVER IS ANSWERING ──

        A next-server ran FOUR DAYS against a deleted `.next` and 404'd the
        chunk of every route newer than itself. Nothing on screen said the
        server was old, so the symptom — one page failing to load — was
        indistinguishable from a broken import, and the diagnosis needed
        process start times from a terminal.

        This is the dev-side twin of a deployed-commit endpoint. Read at boot
        from git and from process uptime, so it goes stale exactly when the
        server does and cannot report freshness it does not have.
      */}
      {server === null ? null : (
        <span className="dev-banner__server" data-testid="dev-banner-server">
          serving <code data-testid="dev-banner-sha">{server.sha ?? 'unknown commit'}</code>
          {server.branch === null ? null : <> on <code>{server.branch}</code></>}
          {' · started '}
          <time dateTime={server.startedAt} title={server.startedAt}>
            {age(server.startedAt)}
          </time>
        </span>
      )}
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
  const { on } = useDevShim();
  if (!on) return null;
  return (
    <button
      type="button"
      className="button"
      data-testid="dev-signin"
      onClick={() => {
        void webFetch('/api/dev-login', { method: 'POST' }).then(() => window.location.reload());
      }}
    >
      Sign in as the development user (no password)
    </button>
  );
}
