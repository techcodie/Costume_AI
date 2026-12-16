'use client';

/**
 * HIRE REQUESTS TO YOUR STUDIO'S FREELANCERS (before the deploy, 23 November
 * 2026).
 *
 * Another studio's Hire on a profile you published (Community, Update 5,
 * Prompt 9) is mailed to the freelancer and kept for both studios
 * (`/v1/hire-requests`). Needs you lists a new one — and until now had nowhere
 * to open it: no screen showed a received request. Each is read here: who
 * asked, for whom, when, and their words. `asked` is the request Needs you
 * opened, by its id: it is marked and brought into view.
 *
 * Drawn only when there is something to show; a read that fails says so.
 */
import { useEffect, useState } from 'react';

import { formatDateTime } from '../lib/sizes';
import { W, useWordOf } from './site/Words';

interface HireRequest { id: string; profileName: string; from: string; message: string; status: string; at: string; sent: boolean }
type Read = { state: 'loading' } | { state: 'failed'; why: string } | { state: 'ok'; requests: HireRequest[] };

export function HireRequests({ asked = null }: { asked?: string | null }): React.ReactElement | null {
  const word = useWordOf();
  const [read, setRead] = useState<Read>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/hire-requests', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as { requests?: HireRequest[]; error?: string } | null;
        if (!live) return;
        setRead(r.ok && Array.isArray(body?.requests) ? { state: 'ok', requests: body.requests }
          : { state: 'failed', why: body?.error ?? `The studio answered ${r.status}.` });
      } catch {
        if (live) setRead({ state: 'failed', why: 'The studio could not be reached.' });
      }
    })();
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (asked === null || read.state !== 'ok') return undefined;
    const centre = (): void => {
      document.querySelector(`[data-testid="hire-request"][data-request="${CSS.escape(asked)}"]`)?.scrollIntoView({ block: 'center' });
    };
    centre();
    /* The teacher's Community studio sits above this list and can still be loading after the first scroll; when it
       grows it pushes the request out of view. Keep the request centred while the page settles — until the person
       scrolls, touches or types, or ten seconds pass — so the request the bell opened is the one on screen. */
    const main = document.querySelector('main') ?? document.body;
    const settle = new ResizeObserver(() => { centre(); });
    settle.observe(main);
    const stop = (): void => {
      settle.disconnect();
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    const timer = window.setTimeout(stop, 10_000);
    return () => { window.clearTimeout(timer); stop(); };
  }, [asked, read]);

  if (read.state === 'failed') return <p className="prj__note" role="alert" data-testid="hire-requests-unread">Hire requests could not be read: {read.why}</p>;
  if (read.state === 'loading') return asked === null ? null : <p className="know__hint" aria-busy="true">Reading hire requests…</p>;
  const received = read.requests.filter((r) => !r.sent);
  if (received.length === 0 && asked === null) return null;
  return (
    <section className="know__panel" aria-label={word('community.hire-requests', 'Hire requests')} data-testid="hire-requests">
      <h3 className="know__h"><W s="community.hire-requests">Hire requests</W> <span>{received.length}</span></h3>
      {received.length === 0 ? null : (
        <ul className="gig__list">
          {received.map((r) => (
            <li key={r.id} data-testid="hire-request" data-request={r.id} aria-current={r.id === asked ? 'true' : undefined}>
              <b>{r.from}</b> wants to hire <b>{r.profileName}</b> <small>{formatDateTime(r.at)}</small>
              <p className="know__hint">{r.message}</p>
            </li>
          ))}
        </ul>
      )}
      {asked !== null && !received.some((r) => r.id === asked)
        ? <p className="know__hint" data-testid="hire-request-missing">That hire request is not among your studio&rsquo;s.</p> : null}
    </section>
  );
}
