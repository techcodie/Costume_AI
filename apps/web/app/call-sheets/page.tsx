/**
 * CALL SHEETS (My Space) — one for every shoot day of the production the
 * session is in (0151). The teacher's file names the page and draws none:
 * drawn in his 2 December look until his design arrives. A sheet's scenes,
 * cast, actors and costumes are derived when it is opened; this list says how
 * many of each the current draft gives, and when it was last sent.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { STATUS_LABEL, longDate, timeText, type CallSheetListRow } from '../../lib/schedule';

export const dynamic = 'force-dynamic';

export default async function CallSheets(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Call <em>sheets</em></>;
  if (session === null) return <PageShell active="call-sheets" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const r = await apiFetch<{ production: { title: string; archived: boolean }; sheets: CallSheetListRow[] }>(
    session, `/v1/call-sheets?projectId=${encodeURIComponent(session.projectId)}`).catch(() => null);
  if (r === null || !r.ok) {
    return (
      <PageShell active="call-sheets" title={title} crumb="Could not be read">
        <ApiUnreachable what="the call sheets — an empty list looks exactly like a production with no shoot days." />
      </PageShell>
    );
  }
  const { production, sheets } = r.body;
  return (
    <PageShell active="call-sheets" title={title} crumb={production.title} bare keepCrumbs>
      <div className="pc-root pc-own">
        <div className="pc-wrap" data-testid="call-sheets">
          <div className="pc-card pc-ph" style={{ marginBottom: 14 }}>
            <div className="pc-lab">My Space · Call sheets</div>
            <h1 style={{ fontSize: 38 }}>Call sheets <em>one for every shoot day</em></h1>
            <div className="pc-mut pc-mono" style={{ fontSize: 12 }}>{production.title}{production.archived ? ' · archived — read-only' : ''}</div>
          </div>
          {sheets.length === 0 ? (
            <div className="pc-card" data-testid="call-sheets-empty">
              <p style={{ margin: 0 }}>No shoot days yet. A call sheet is made for each shoot day: add one in <Link className="pc-a" href="/schedules" style={{ textDecoration: 'underline' }}>Schedules</Link>.</p>
            </div>
          ) : sheets.map((s) => (
            <Link key={s.day.id} href={`/call-sheets/${s.day.id}`} className="pc-card pc-a" style={{ display: 'block', marginBottom: 10 }}
              data-testid="call-sheets-row" data-event={s.day.id} data-status={s.day.status}>
              <div className="pc-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <b style={{ fontSize: 17 }}>{longDate(s.day.date)}</b>
                <span className="pc-mono pc-mut" style={{ fontSize: 12 }}>call {timeText(s.day)}</span>
                {s.day.status === 'planned' ? null : <span className="pc-tg">{STATUS_LABEL[s.day.status]}</span>}
                <span className="pc-sp" />
                <span className="pc-tg" data-testid="call-sheets-sent">
                  {s.lastSent === null ? 'Not sent yet' : `Sent ${new Date(s.lastSent.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${s.lastSent.queued} emailed${s.lastSent.unsent > 0 ? ` · ${s.lastSent.unsent} not sent` : ''}`}
                </span>
              </div>
              <div className="pc-mut" style={{ fontSize: 13, marginTop: 4 }} data-testid="call-sheets-figures">
                {s.scenes} scene{s.scenes === 1 ? '' : 's'} · {s.cast === null ? 'cast not known — no scene of the day is in the current draft' : `${s.cast} called`}
                {s.unresolved > 0 ? ` · ${s.unresolved} no longer in the current draft` : ''}{s.day.place === null ? '' : ` · ${s.day.place}`}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </PageShell>
  );
}
