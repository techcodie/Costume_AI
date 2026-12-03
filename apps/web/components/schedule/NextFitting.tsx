/**
 * A CHARACTER'S NEXT FITTING, on their profile's Overview — read from the
 * production's schedule (0151), never typed here. Says plainly when none is
 * scheduled, and when the schedule could not be read.
 */
import Link from 'next/link';

import { apiFetch, readSession } from '../../lib/proxy';
import { longDate, timeText, type ScheduleEvent } from '../../lib/schedule';

export async function NextFitting({ characterId, projectId, name }: { characterId: string; projectId: string; name: string }): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  const r = await apiFetch<{ events: ScheduleEvent[] }>(session,
    `/v1/schedule?projectId=${encodeURIComponent(projectId)}&characterId=${encodeURIComponent(characterId)}`).catch(() => null);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const fittings = r !== null && r.ok ? r.body.events.filter((e) => e.kind === 'fitting') : null;
  const next = fittings?.find((e) => e.status === 'planned' && e.date >= today) ?? null;
  const done = fittings?.filter((e) => e.status === 'done').length ?? 0;
  return (
    <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-next-fitting" data-event={next?.id ?? ''}>
      <div className="pc-row">
        <h3 style={{ fontSize: 22 }}>Next fitting</h3>
        <span className="pc-sp" />
        <Link className="pc-btn pc-a" href="/schedules" data-testid="pc-next-fitting-schedule">Schedules →</Link>
      </div>
      {fittings === null ? <p className="pc-mut" role="alert">The schedule could not be read just now.</p>
        : next === null ? <p className="pc-mut" data-testid="pc-next-fitting-none">No fitting is scheduled for {name}.{done > 0 ? ` ${done} done so far.` : ''}</p> : (
          <p style={{ margin: '4px 0 0', fontSize: 14 }} data-testid="pc-next-fitting-when">
            <b>{longDate(next.date)}</b> · {timeText(next)}{next.place === null ? '' : ` · ${next.place}`}
            {next.costumes.length === 0 ? '' : ` · ${next.costumes.map((c) => c.name).join(', ')}`}
            {done > 0 ? <span className="pc-mut"> · {done} done so far</span> : null}
          </p>
        )}
    </div>
  );
}
