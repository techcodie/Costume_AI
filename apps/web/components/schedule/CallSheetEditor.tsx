'use client';

/**
 * ONE SHOOT DAY'S CALL SHEET (0151) — the teacher's My Space: "Call sheets ·
 * Daily sheets". His file names it and draws no page; drawn in his 2 December
 * look until his design arrives.
 *
 * DERIVED, NOT TYPED: the day's scenes come from the current draft by their
 * keys; who is in them is the parser's; each actor is the one linked to the
 * character; each costume is one the team made for one of the day's scenes.
 * What the team adds is stored: a character's own call time and note, and the
 * sheet's notes. "Send to cast" emails each linked actor with an address and
 * records who could not be reached, and why — shown here, never skipped.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { formatEighths } from '../../lib/format';
import { scriptTimeWords, shownIntExt, shownTime } from '../../lib/heading-correction';
import { STATUS_LABEL, callSheetCorrectable, endText, longDate, timeText, type CallSheet, type CastRow } from '../../lib/schedule';
import { FactWithMark } from '../CorrectedMark';

const OUTCOME: Record<'queued' | 'no_actor' | 'no_email', string> = {
  queued: 'Emailed', no_actor: 'Not sent — no actor linked', no_email: 'Not sent — no email for the actor',
};

export function CallSheetEditor({ sheet }: { sheet: CallSheet }): React.ReactElement {
  const router = useRouter();
  const ro = sheet.production.archived;
  const id = sheet.day.id;
  const [notes, setNotes] = useState(sheet.sheet.notes ?? '');
  const [calls, setCalls] = useState(() => new Map(sheet.cast.map((c) => [c.characterId ?? c.name, { callTime: c.callTime ?? '', notes: c.notes ?? '' }])));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const set = (c: CastRow, patch: Partial<{ callTime: string; notes: string }>): void => {
    setCalls((m) => {
      const key = c.characterId ?? c.name;
      const copy = new Map(m);
      copy.set(key, { callTime: '', notes: '', ...m.get(key), ...patch });
      return copy;
    });
  };
  const save = async (): Promise<boolean> => {
    setSaving(true);
    const body = {
      notes,
      calls: sheet.cast.filter((c) => c.characterId !== null).map((c) => {
        const v = calls.get(c.characterId ?? '') ?? { callTime: '', notes: '' };
        return { characterId: c.characterId, callTime: v.callTime === '' ? null : v.callTime, notes: v.notes };
      }),
    };
    try {
      const r = await fetch(`/api/call-sheets/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => null)) as { error?: string } | null;
      setMessage(r.ok ? 'Saved.' : b?.error ?? `The studio answered ${r.status}.`);
      if (r.ok) router.refresh();
      return r.ok;
    } catch {
      setMessage('The studio could not be reached.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const sendToCast = async (): Promise<void> => {
    if (!window.confirm('Email this call sheet to every actor linked to the day\'s cast?')) return;
    if (!(await save())) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/call-sheets/${id}/send`, { method: 'POST' });
      const b = (await r.json().catch(() => null)) as { error?: string; queued?: number; unsent?: number } | null;
      setMessage(r.ok ? `Emailed ${b?.queued ?? 0} · not sent ${b?.unsent ?? 0} (see below for why).` : b?.error ?? `The studio answered ${r.status}.`);
      if (r.ok) router.refresh();
    } catch {
      setMessage('The studio could not be reached.');
    } finally {
      setSaving(false);
    }
  };
  const unresolved = sheet.scenes.filter((s) => !s.resolved).length;

  return (
    <div data-testid="call-sheet" data-event={id}>
      <div className="pc-row" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <Link className="pc-btn pc-a" href="/call-sheets" data-testid="call-sheet-back">← Call sheets</Link>
        <span className="pc-sp" />
        <Link className="pc-btn pc-a" href="/schedules" data-testid="call-sheet-schedule">Change the day in Schedules</Link>
        <Link className="pc-btn pc-a" href={`/call-sheets/${id}/print`} data-testid="call-sheet-print-link">Print / Save as PDF</Link>
      </div>
      <div className="pc-card pc-ph" style={{ marginBottom: 14 }}>
        <div className="pc-lab">Call sheet · {sheet.production.title}{ro ? ' · archived — read-only' : ''}</div>
        <h1 style={{ fontSize: 36 }} data-testid="call-sheet-date">{longDate(sheet.day.date)}</h1>
        <div className="pc-mut pc-mono" style={{ fontSize: 12 }}>
          General call <b data-testid="call-sheet-general">{sheet.day.startsAt ?? 'not set'}</b>
          {sheet.day.endsAt === null ? '' : <> · wrap <span data-testid="call-sheet-wrap">{endText(sheet.day.startsAt, sheet.day.endsAt)}</span></>} · {sheet.day.place ?? 'place not set'}
          {sheet.day.status === 'planned' ? '' : ` · ${STATUS_LABEL[sheet.day.status]}`}
        </div>
        <div className="pc-stats">
          <div><b data-testid="call-sheet-scene-count">{sheet.scenes.length}</b><span>scenes</span></div>
          <div><b data-testid="call-sheet-cast-count">{sheet.cast.length}</b><span>called</span></div>
          <div><b>{sheet.cast.filter((c) => c.actors.some((a) => a.hasEmail)).length}</b><span>with an email</span></div>
        </div>
      </div>

      <div className="pc-card" style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: 22 }}>Scenes</h3>
        {unresolved > 0 ? <p className="pc-mut" role="note" data-testid="call-sheet-unresolved">{unresolved} scene{unresolved === 1 ? ' is' : 's are'} no longer in the current draft — shown as picked; check the day in Schedules.</p> : null}
        {sheet.scenes.length === 0 ? <p className="pc-mut">No scenes on this day yet. Add them in Schedules.</p> : (
          <table className="cs-table" data-testid="call-sheet-scenes">
            <thead><tr><th>Scene</th><th>Int/Ext</th><th>Time</th><th>Length</th><th>Page</th></tr></thead>
            <tbody>
              {sheet.scenes.map((s) => (
                <tr key={s.key} data-testid="call-sheet-scene" data-scene={s.key} data-resolved={s.resolved ? 'true' : 'false'}>
                  <td>{s.label}{s.resolved ? '' : <span className="pc-mut"> — a scene no longer in the current draft</span>}</td>
                  <td><FactWithMark shown={shownIntExt(callSheetCorrectable(s))} empty="—" testId="call-sheet-int-ext-corrected" /></td>
                  <td><FactWithMark shown={shownTime(callSheetCorrectable(s))} script={scriptTimeWords(callSheetCorrectable(s))} empty="—" testId="call-sheet-time-corrected" /></td>
                  <td>{formatEighths(s.eighths) ?? '—'}</td><td>{s.pageStart ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="pc-card" style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: 22 }}>Cast called</h3>
        <p className="pc-mut" style={{ fontSize: 12.5, margin: '2px 0 8px' }}>Who is in the day&rsquo;s scenes, as the parser read the script. A character&rsquo;s own call replaces the general call for them.</p>
        {sheet.cast.length === 0 ? <p className="pc-mut" data-testid="call-sheet-no-cast">Nobody is called yet: the day has no scenes the current draft has, or nobody is in them.</p> : (
          <table className="cs-table" data-testid="call-sheet-cast">
            <thead><tr><th>Character</th><th>Actor</th><th>Scenes</th><th>Costume</th><th>Call</th><th>Note</th></tr></thead>
            <tbody>
              {sheet.cast.map((c) => {
                const v = calls.get(c.characterId ?? c.name) ?? { callTime: '', notes: '' };
                return (
                  <tr key={c.characterId ?? c.name} data-testid="call-sheet-row" data-character={c.characterId ?? ''}>
                    <td><b>{c.name}</b></td>
                    <td data-testid="call-sheet-actor">{c.actors.length === 0 ? <span className="pc-mut">No actor linked</span>
                      : c.actors.map((a) => `${a.name}${a.hasEmail ? '' : ' (no email)'}`).join(', ')}</td>
                    <td className="pc-mono">{c.sceneKeys.length}</td>
                    <td data-testid="call-sheet-costume">{c.costumes.length === 0 ? <span className="pc-mut">No costume set for these scenes</span>
                      : c.costumes.map((x) => x.name).join(', ')}</td>
                    <td>
                      {c.characterId === null ? (v.callTime || '—') : (
                        <input type="time" value={v.callTime} disabled={ro} aria-label={`${c.name}'s call`} onChange={(x) => set(c, { callTime: x.target.value })}
                          data-testid="call-sheet-call" />
                      )}
                    </td>
                    <td>
                      {c.characterId === null ? null : (
                        <input value={v.notes} disabled={ro} aria-label={`A note for ${c.name}`} placeholder="—" onChange={(x) => set(c, { notes: x.target.value })}
                          data-testid="call-sheet-row-note" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {sheet.voiceOnly.length === 0 ? null : (
          <p className="pc-mut" style={{ fontSize: 12.5, marginTop: 8 }} data-testid="call-sheet-voice-only">
            Heard but not seen (not called to set): {sheet.voiceOnly.map((v) => v.name).join(', ')}.
          </p>
        )}
      </div>

      <div className="pc-card" style={{ marginBottom: 14 }}>
        <div className="pc-ifl">
          <label htmlFor="call-sheet-notes">Notes for everyone</label>
          <textarea id="call-sheet-notes" rows={3} value={notes} disabled={ro} onChange={(x) => setNotes(x.target.value)} data-testid="call-sheet-notes"
            style={{ width: '100%', border: 0, borderBottom: '1.5px solid var(--pc-soft2)', background: 'transparent', padding: '6px 2px', font: 'inherit' }} />
        </div>
        {message === null ? null : <p className="pc-mut" role="status" data-testid="call-sheet-message">{message}</p>}
        {ro ? null : (
          <div className="pc-row">
            <span className="pc-sp" />
            <button type="button" className="pc-btn pc-ghost" disabled={saving} onClick={() => { void save(); }} data-testid="call-sheet-save">Save</button>
            <button type="button" className="pc-btn pc-pri" disabled={saving || sheet.cast.length === 0 || sheet.day.status === 'cancelled'}
              onClick={() => { void sendToCast(); }} data-testid="call-sheet-send">Send to cast</button>
          </div>
        )}
      </div>

      <div className="pc-card" data-testid="call-sheet-sends">
        <h3 style={{ fontSize: 22 }}>Sent</h3>
        {sheet.sends.length === 0 ? <p className="pc-mut">Not sent yet.</p> : sheet.sends.map((b) => (
          <div key={b.batchId} style={{ marginBottom: 10 }} data-testid="call-sheet-batch" data-batch={b.batchId}>
            <div className="pc-lab">{new Date(b.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{b.by === null ? '' : ` · by ${b.by}`}</div>
            {b.rows.map((r) => (
              <div key={`${r.characterName}|${r.performerName ?? ''}|${r.toEmail ?? ''}|${r.outcome}`} className="pc-row" style={{ gap: 6, fontSize: 13 }}
                data-testid="call-sheet-send-row" data-outcome={r.outcome}>
                <b style={{ fontWeight: 600 }}>{r.characterName}</b>
                <span>{r.performerName ?? '—'}</span>
                <span className="pc-mut">{r.toEmail ?? ''}</span>
                <span className="pc-sp" />
                <span className="pc-tg">{r.outcome === 'queued' ? r.mail?.label ?? OUTCOME.queued : OUTCOME[r.outcome]}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {timeText(sheet.day) === 'time not set'
        ? <p className="pc-mut" style={{ fontSize: 12, marginTop: 10 }} data-testid="call-sheet-no-call">The general call is not set yet: set it on the day in Schedules.</p> : null}
    </div>
  );
}
