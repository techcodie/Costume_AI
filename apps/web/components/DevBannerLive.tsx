/**
 * The shim announces itself, permanently and in the interface.
 *
 * Every other guard around the dev login is invisible in a screenshot. This one
 * is the point: a stub that looks like the real thing is what quietly becomes
 * the real thing, and nobody demos a screen with an orange bar across the top
 * and calls it finished.
 *
 * ── RENDERED ONLY WHERE THE SHIM IS LIVE ──
 *
 * `DevBanner.tsx` decides, on the server, whether these render at all; this
 * file is what a page with the shim on draws. So nothing here asks whether the
 * shim is on any more: by the time this runs, it is.
 *
 * ── REACT'S OWN JSX, SAID OUT LOUD ──
 *
 * The pragma below changes nothing in the app (React is Next's JSX source
 * already). It is for tests/scene-studio.spec.ts, which renders this banner's
 * real markup itself, because a production build never draws it: Playwright
 * compiles any TSX a spec imports into its own component-test objects unless
 * the file names its JSX source, and React cannot render those.
 */
/** @jsxImportSource react */
'use client';

import { useEffect, useState } from 'react';

/** What commit the answering server booted at. Null until the probe returns. */
export interface ServerIdentity {
  sha: string | null;
  branch: string | null;
  startedAt: string;
}

/**
 * WHICH server answered — see `lib/dev-server-identity.ts`. Asked of
 * `GET /api/dev-login`, which answers 200 exactly when the shim is live, and
 * this is only ever mounted when it is.
 */
function useServerIdentity(): ServerIdentity | null {
  const [server, setServer] = useState<ServerIdentity | null>(null);
  useEffect(() => {
    fetch('/api/dev-login')
      .then(async (r) => {
        if (!r.ok) return;
        const body = await r.json() as { server?: ServerIdentity };
        setServer(body.server ?? null);
      })
      .catch(() => setServer(null));
  }, []);
  return server;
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

/** The banner as drawn, given which server answered (null until it has). */
export function DevBannerView({ server }: { server: ServerIdentity | null }): React.ReactElement {
  return (
    <div className="dev-banner" role="note" data-testid="dev-banner">
      <b>DEVELOPMENT LOGIN</b>
      <span>You are signed in as a seeded user, with no password.</span>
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
      <details className="dev-banner__why">
        <summary>Why?</summary>
        This shim exists so the app can be used before the auth service is built, and it
        refuses to start under NODE_ENV=production.
      </details>
    </div>
  );
}

/** The banner on a page where the server has said the shim is live (`DevBanner.tsx`). */
export function DevBannerLive(): React.ReactElement {
  return <DevBannerView server={useServerIdentity()} />;
}

/** Signs in, then reloads so the server components pick up the cookies. Rendered only where the shim is live. */
export function DevSignInButton(): React.ReactElement {
  return (
    <button
      type="button"
      className="button"
      data-testid="dev-signin"
      onClick={() => {
        void fetch('/api/dev-login', { method: 'POST' }).then(() => window.location.reload());
      }}
    >
      Sign in as the development user (no password)
    </button>
  );
}
