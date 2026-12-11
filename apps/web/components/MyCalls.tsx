'use client';

/**
 * THE CALLS YOU ASKED FOR (0152): each request, and where the team has got to
 * — requested, answered by email, confirmed or declined — as the platform team
 * set it in its console. Read again whenever a call is requested on this page.
 *
 * It also answers "Schedule a call" from the teacher's Support panel and the
 * About us pages: arriving with `?call=1` (or #call) brings the form into view
 * with its day field focused.
 */
import { useCallback, useEffect, useState } from 'react';

import { CALL_REQUESTED_EVENT } from '../lib/ask';

interface Call {
  id: string; topic: string; onDate: string; atTime: string; minutes: number; timeZone: string;
  /** 0190 · `cancelled`: the person cancelled a booked call from Consult us, Ask us more. */
  state: 'requested' | 'handled' | 'confirmed' | 'declined' | 'cancelled'; decidedAt: string | null; createdAt: string;
  /** 0168 · sir's five steps, the same a Consult us request shows; absent from an older server. */
  progress?: { steps: string[]; at: number; closed: boolean };
}

const STATE_WORDS: Record<Call['state'], string> = {
  requested: 'Requested — the team has not answered yet',
  handled: 'Answered by email',
  confirmed: 'Confirmed — the meeting link comes by email',
  declined: 'Declined — the team wrote to you',
  cancelled: 'Cancelled by you',
};

export function MyCalls(): React.ReactElement | null {
  const [calls, setCalls] = useState<Call[] | null | 'unread'>(null);
  const read = useCallback(async () => {
    const r = await fetch('/api/care/calls/mine', { cache: 'no-store' }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { calls?: Call[] } | null;
    setCalls(r !== null && r.ok && Array.isArray(body?.calls) ? body.calls : 'unread');
  }, []);
  useEffect(() => {
    void read();
    const again = (): void => { void read(); };
    window.addEventListener(CALL_REQUESTED_EVENT, again);
    return () => window.removeEventListener(CALL_REQUESTED_EVENT, again);
  }, [read]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('call') !== '1' && url.hash !== '#call') return;
    document.getElementById('call')?.scrollIntoView({ block: 'start' });
    document.getElementById('care-call-day')?.focus({ preventScroll: true });
  }, []);

  if (calls === null) return null;
  if (calls === 'unread') return <p className="tlib__error" role="alert" data-testid="care-calls-unread">Your call requests could not be read just now.</p>;
  if (calls.length === 0) return null;
  return (
    <div data-testid="care-calls" style={{ marginTop: 14 }}>
      <h4 className="iws__title" style={{ fontSize: 15 }}>Your call requests</h4>
      <ul className="ops__list">
        {calls.map((c) => (
          <li key={c.id} data-testid="care-call-row" data-call={c.id} data-state={c.state}>
            <span className="ops__grow"><b>{c.topic}</b> · {c.onDate} at {c.atTime} ({c.timeZone}), {c.minutes} minutes</span>
            <span className="ops__state" data-testid="care-call-state">{STATE_WORDS[c.state]}</span>
            {c.progress === undefined ? null : (
              <small className="ops__muted" style={{ flexBasis: '100%' }} data-testid="care-call-steps" data-at={c.progress.at}>
                {c.progress.steps.map((s, i) => <span key={s} data-done={i <= (c.progress?.at ?? -1) ? 'true' : 'false'} style={{ marginRight: 10 }}>{i <= (c.progress?.at ?? -1) ? '✓' : '○'} {s}</span>)}
                {c.progress.closed ? <span>· Closed</span> : null}
              </small>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
