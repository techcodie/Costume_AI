/**
 * SCHEDULES (My Space) — the production's fittings, shoot days and meetings
 * (0151; components/schedule/ScheduleBoard.tsx). The teacher's file names the
 * page and draws none: this is his 2 December look until his design arrives.
 * Read for the production the session is in.
 */
import { PageShell } from '../../components/PageShell';
import { ScheduleBoard } from '../../components/schedule/ScheduleBoard';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import type { ScheduleEvent, ScheduleOptions, ScheduleSummary } from '../../lib/schedule';

export const dynamic = 'force-dynamic';

export default async function Schedules(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Sched<em>ules</em></>;
  if (session === null) return <PageShell active="schedules" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const p = encodeURIComponent(session.projectId);
  const [list, options] = await Promise.all([
    apiFetch<{ events: ScheduleEvent[]; summary: ScheduleSummary }>(session, `/v1/schedule?projectId=${p}`).catch(() => null),
    apiFetch<ScheduleOptions>(session, `/v1/schedule/options?projectId=${p}`).catch(() => null),
  ]);
  if (list === null || !list.ok || options === null || !options.ok) {
    return (
      <PageShell active="schedules" title={title} crumb="Could not be read">
        <ApiUnreachable what="the schedule — an empty calendar looks exactly like a production with nothing planned." />
      </PageShell>
    );
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return (
    <PageShell active="schedules" title={title} crumb={options.body.production.title} bare keepCrumbs>
      <div className="pc-root pc-own">
        <div className="pc-wrap">
          <ScheduleBoard projectId={session.projectId} events={list.body.events} summary={list.body.summary} options={options.body} today={today} />
        </div>
      </div>
    </PageShell>
  );
}
