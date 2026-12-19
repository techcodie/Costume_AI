/**
 * A DIRECTOR'S LINK COUNTS AS OPENED ONLY WHEN SOMEBODY OUTSIDE THE STUDIO OPENS IT (0233).
 *
 * The costume team checking a link it sent is not the director reading it. The
 * session cookies are sameSite strict, so a link clicked in a mail or chat site
 * renders the page WITHOUT them: the render cannot tell the team from the
 * director. The page's own report of the opening is a same-origin fetch and
 * carries them, so the report's route is where it is decided.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POST } from '../app/api/breakdown-links/[token]/opened/route';
import { API_BASE, SESSION_COOKIE } from '../lib/api';
import { teamHoldsLink } from '../lib/breakdown-approval';

const ORG = '0f3c2b1a-1111-4222-8333-444455556666';
const OTHER_ORG = '9e8d7c6b-5555-4666-8777-888899990000';
const TOKEN = `${ORG}.${'A'.repeat(43)}`;

/** The page's report, as the browser sends it: with whatever cookies that browser holds. */
async function report(cookie: string | null): Promise<{ status: number; forwarded: string[] }> {
  const forwarded: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    forwarded.push(url);
    return new Response(null, { status: 204 });
  }));
  const request = new NextRequest(`http://localhost:3000/api/breakdown-links/${TOKEN}/opened`, {
    method: 'POST',
    headers: cookie === null ? {} : { cookie },
  });
  const r = await POST(request, { params: Promise.resolve({ token: TOKEN }) });
  return { status: r.status, forwarded };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the report that a director’s link was opened', () => {
  it('records nothing from a browser signed in to the studio that made the link', async () => {
    const r = await report(`${SESSION_COOKIE.token}=a-session; ${SESSION_COOKIE.org}=${ORG}`);
    expect(r.status).toBe(204);
    expect(r.forwarded, 'the team’s own browser was recorded as the director opening the link').toEqual([]);
  });

  it('passes the opening on from a browser with no session — the director’s', async () => {
    const r = await report(null);
    expect(r.status).toBe(204);
    expect(r.forwarded).toEqual([`${API_BASE}/v1/breakdown-links/${TOKEN}/opened`]);
  });

  it('passes it on from a browser signed in to a different studio, or holding a studio cookie and no session', async () => {
    expect((await report(`${SESSION_COOKIE.token}=a-session; ${SESSION_COOKIE.org}=${OTHER_ORG}`)).forwarded).toHaveLength(1);
    expect((await report(`${SESSION_COOKIE.org}=${ORG}`)).forwarded).toHaveLength(1);
    expect((await report(`${SESSION_COOKIE.token}=; ${SESSION_COOKIE.org}=${ORG}`)).forwarded).toHaveLength(1);
  });
});

describe('teamHoldsLink', () => {
  it('is the studio’s own session, matched on the org id the token begins with — never a prefix of it', () => {
    expect(teamHoldsLink({ token: 's', org: ORG }, TOKEN)).toBe(true);
    expect(teamHoldsLink({ token: undefined, org: ORG }, TOKEN)).toBe(false);
    expect(teamHoldsLink({ token: 's', org: undefined }, TOKEN)).toBe(false);
    expect(teamHoldsLink({ token: 's', org: OTHER_ORG }, TOKEN)).toBe(false);
    expect(teamHoldsLink({ token: 's', org: ORG.slice(0, 8) }, TOKEN)).toBe(false);
    expect(teamHoldsLink({ token: 's', org: '' }, TOKEN)).toBe(false);
  });
});
