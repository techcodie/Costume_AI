/**
 * A CALL SHEET, FOR PAPER — the same derived sheet as /call-sheets/<id>, laid
 * out to print or save as a PDF from the browser. No app chrome. Each
 * character's call is their own where the team set one, else the general call.
 */
import { notFound } from 'next/navigation';

import { FactWithMark } from '../../../../components/CorrectedMark';
import { PrintSheetButton } from '../../../../components/schedule/PrintSheetButton';
import { NoSessionPrint } from '../../../../components/StatePanels';
import { formatEighths } from '../../../../lib/format';
import { apiFetch, readSession } from '../../../../lib/proxy';
import { scriptTimeWords, shownIntExt, shownTime } from '../../../../lib/heading-correction';
import { callSheetCorrectable, endText, longDate, type CallSheet } from '../../../../lib/schedule';

export const dynamic = 'force-dynamic';

export default async function CallSheetPrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this call sheet" />;
  const r = await apiFetch<CallSheet>(session, `/v1/call-sheets/${encodeURIComponent(id)}`).catch(() => null);
  if (r !== null && r.status === 404) notFound();
  if (r === null || !r.ok) {
    return <main className="pc-root pc-own" style={{ padding: 28 }}><p className="pc-mut" data-testid="call-sheet-print-unread">The call sheet could not be read just now.</p></main>;
  }
  const s = r.body;
  return (
    <main className="pc-root pc-own cs-paper" data-testid="call-sheet-print" data-event={s.day.id}>
      <div className="pc-wrap" style={{ maxWidth: 900 }}>
        <div className="pc-row cs-noprint" style={{ marginBottom: 12 }}><span className="pc-sp" /><PrintSheetButton /></div>
        <div className="pc-lab">{s.production.title} · call sheet</div>
        <h1 style={{ fontSize: 36 }}>{longDate(s.day.date)}</h1>
        <p className="pc-mono" style={{ fontSize: 13 }}>
          General call {s.day.startsAt ?? 'not set'}{s.day.endsAt === null ? '' : <> · wrap <span data-testid="call-sheet-print-wrap">{endText(s.day.startsAt, s.day.endsAt)}</span></>} · {s.day.place ?? 'place not set'}
        </p>

        <h3 style={{ fontSize: 20, marginTop: 18 }}>Scenes</h3>
        {s.scenes.length === 0 ? <p>No scenes on this day.</p> : (
          <table className="cs-table"><thead><tr><th>Scene</th><th>Int/Ext</th><th>Time</th><th>Length</th><th>Page</th></tr></thead>
            <tbody>{s.scenes.map((x) => (
              <tr key={x.key} data-scene={x.key}><td>{x.label}{x.resolved ? '' : ' — a scene no longer in the current draft'}</td>
                <td><FactWithMark shown={shownIntExt(callSheetCorrectable(x))} empty="—" testId="call-sheet-print-int-ext-corrected" /></td>
                <td><FactWithMark shown={shownTime(callSheetCorrectable(x))} script={scriptTimeWords(callSheetCorrectable(x))} empty="—" testId="call-sheet-print-time-corrected" /></td>
                <td>{formatEighths(x.eighths) ?? '—'}</td><td>{x.pageStart ?? '—'}</td></tr>
            ))}</tbody>
          </table>
        )}

        <h3 style={{ fontSize: 20, marginTop: 18 }}>Cast</h3>
        {s.cast.length === 0 ? <p>Nobody is called.</p> : (
          <table className="cs-table" data-testid="call-sheet-print-cast"><thead><tr><th>Character</th><th>Actor</th><th>Call</th><th>Costume</th><th>Note</th></tr></thead>
            <tbody>{s.cast.map((c) => (
              <tr key={c.characterId ?? c.name} data-testid="call-sheet-print-row" data-character={c.characterId ?? ''}>
                <td><b>{c.name}</b></td>
                <td>{c.actors.length === 0 ? 'No actor linked' : c.actors.map((a) => a.name).join(', ')}</td>
                <td data-testid="call-sheet-print-call">{c.callTime ?? s.day.startsAt ?? 'not set'}</td>
                <td>{c.costumes.length === 0 ? 'No costume set for these scenes' : c.costumes.map((x) => `${x.name} (${x.sceneLabel})`).join('; ')}</td>
                <td>{c.notes ?? ''}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {s.voiceOnly.length === 0 ? null : <p style={{ fontSize: 13 }}>Heard but not seen (not called to set): {s.voiceOnly.map((v) => v.name).join(', ')}.</p>}
        {s.sheet.notes === null ? null : (<><h3 style={{ fontSize: 20, marginTop: 18 }}>Notes</h3><p style={{ whiteSpace: 'pre-wrap' }}>{s.sheet.notes}</p></>)}
      </div>
    </main>
  );
}
