/**
 * WHETHER THE DEVELOPMENT SHIM'S BANNER AND BUTTON RENDER AT ALL, DECIDED ON THE SERVER.
 *
 * They used to decide in the browser: each mounted, asked `GET /api/dev-login`,
 * and drew only on a 200. With the shim off — every production build, the live
 * site included — that route answers 404 by design, so EVERY page load made one
 * request that failed, and the browser logged it as a console error on every
 * page (the no-break sweep, 20 December 2026: 1,341 of them).
 *
 * ── THE SAME PREMISE, NOT A PROXY FOR IT ──
 *
 * The route answers 200 if and only if `DEV_LOGIN_ENABLED` is true
 * (app/api/dev-login/route.ts), and the route and this component run in the same
 * server process reading the same constant. So "the route said 200" and
 * "`DEV_LOGIN_ENABLED` is true here" are one fact, read at its source instead
 * of through a request. Nothing here reads a NEXT_PUBLIC copy, a build flag or
 * a guess: the banner still shows whenever the shim is on, and now from the
 * first paint rather than after a round trip.
 *
 * A server module (no 'use client'), imported only by server components
 * (PageShell, StatePanels). The drawing lives in DevBannerLive.tsx.
 */
import { DEV_LOGIN_ENABLED } from '../lib/dev-login';
import { DevBannerLive, DevSignInButton } from './DevBannerLive';

/** The shim's banner, on every page where the shim is live; nothing anywhere else. */
export function DevBanner(): React.ReactElement | null {
  return DEV_LOGIN_ENABLED ? <DevBannerLive /> : null;
}

/**
 * The development sign-in, under the real one on the signed-out panel.
 *
 * GATED ON THE SAME CONDITION as the banner. It rendered unconditionally at
 * first, which put a "Sign in as the development user" button on the
 * production no-session screen — a button that 404s, offering an entry that
 * does not exist. Caught by the production-build test, which is what that test
 * is for.
 */
export function DevSignIn(): React.ReactElement | null {
  return DEV_LOGIN_ENABLED ? <DevSignInButton /> : null;
}
