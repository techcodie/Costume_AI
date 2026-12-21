'use client';

/**
 * SCHEDULES — a production's fittings, shoot days and meetings, by month or as
 * a list (the teacher's My Space: "Schedules · Fittings and shoots"; his file
 * names it and draws no page, so this is drawn in his 2 December look).
 *
 * Every figure is the rows': a fitting names its character, that character's
 * linked actor and the costumes being fitted; a shoot day names its scenes by
 * key, in the day's order, and links to its call sheet. A scene a later draft
 * no longer has is shown as such, never dropped. Every write goes to the API
 * and the page is read again from the server; nothing is kept only here.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useState } from 'react';

import {
  KIND_COLOUR, KIND_LABEL, STATUS_LABEL, endText, eventName, longDate, monthGrid, monthName, monthOf, shiftMonth, shootDaysText, shortDate, timeText,
  type EventKind, type ScheduleEvent, type ScheduleOptions, type ScheduleSummary,
} from '../../lib/schedule';

type Filter = 'all' | EventKind;
type Editing = { mode: 'add'; date: string } | { mode: 'edit'; event: ScheduleEvent } | null;

async function send(method: 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.ok) return null;
    const b = (await r.json().catch(() => null)) as { error?: string } | null;
    return b?.error ?? `The studio answered ${r.status}.`;
  } catch {
    return 'The studio could not be reached.';
  }
}

export function ScheduleBoard({ projectId, events, summary, options, today }: {
  projectId: string; events: ScheduleEvent[]; summary: ScheduleSummary; options: ScheduleOptions; today: string;
}): React.ReactElement {
  const router = useRouter();
  const archived = options.production.archived;
  const upcoming = events.filter((e) => e.date >= today && e.status !== 'cancelled');
  const [view, setView] = useState<'month' | 'agenda'>('month');
  const [month, setMonth] = useState(monthOf(upcoming[0]?.date ?? today));
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Editing>(null);
  const [note, setNote] = useState<string | null>(null);
  const shown = events.filter((e) => filter === 'all' || e.kind === filter);
  const byDate = useMemo(() => {
    const m = new Map<string, ScheduleEvent[]>();
    for (const e of shown) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [shown]);
  const next = upcoming[0] ?? null;
  const fittings = events.filter((e) => e.kind === 'fitting' && e.status !== 'cancelled').length;

  const act = async (e: ScheduleEvent, change: { status: ScheduleEvent['status'] } | 'remove'): Promise<void> => {
    if (change === 'remove' && !window.confirm(`Remove ${eventName(e)} on ${longDate(e.date)}?${e.kind === 'shoot' ? ' Its call sheet goes with it.' : ''}`)) return;
    const error = change === 'remove'
      ? await send('DELETE', `/api/schedule/events/${e.id}`)
      : await send('PATCH', `/api/schedule/events/${e.id}`, change);
    setNote(error);
    if (error === null) router.refresh();
  };

  return (
    <div data-testid="schedule-board" data-production={projectId}>
      <div className="pc-card pc-ph" style={{ marginBottom: 14 }}>
        <div className="pc-lab">My Space · Schedules</div>
        <h1 style={{ fontSize: 38 }}>Schedules <em>fittings and shoot days</em></h1>
        <div className="pc-mut pc-mono" style={{ fontSize: 12 }}>{options.production.title}{archived ? ' · archived — read-only' : ''}</div>
        <div className="pc-stats">
          <div><b data-testid="schedule-shoot-days">{summary.scheduledShootDays}</b><span>{shootDaysText(summary).replace(/^\d+ /, '')}</span></div>
          <div><b data-testid="schedule-fittings">{fittings}</b><span>fitting{fittings === 1 ? '' : 's'}</span></div>
          <div><b data-testid="schedule-next">{next === null ? '—' : shortDate(next.date)}</b><span>{next === null ? 'nothing upcoming' : eventName(next)}</span></div>
        </div>
      </div>

      <div className="pc-row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="pc-pills" role="group" aria-label="View">
          {(['month', 'agenda'] as const).map((v) => (
            <button key={v} type="button" className={`pc-pill${view === v ? ' pc-on' : ''}`} aria-pressed={view === v} onClick={() => setView(v)} data-testid={`schedule-view-${v}`}>
              {v === 'month' ? 'Month' : 'List'}
            </button>
          ))}
        </div>
        <div className="pc-pills" role="group" aria-label="Show">
          {(['all', 'fitting', 'shoot', 'other'] as const).map((k) => (
            <button key={k} type="button" className={`pc-pill${filter === k ? ' pc-on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}
              data-testid="schedule-filter" data-kind={k}>{k === 'all' ? 'Everything' : `${KIND_LABEL[k]}s`}</button>
          ))}
        </div>
        <span className="pc-sp" />
        {archived ? null : (
          <button type="button" className="pc-btn pc-pri" onClick={() => setEditing({ mode: 'add', date: today })} data-testid="schedule-add">+ Add to the schedule</button>
        )}
      </div>
      {note === null ? null : <p className="pc-mut" role="alert" data-testid="schedule-note">{note}</p>}
      {editing === null ? null : (
        <EventForm key={editing.mode === 'edit' ? editing.event.id : `add-${editing.date}`} editing={editing} projectId={projectId} options={options}
          onDone={(saved) => { setEditing(null); if (saved) { setNote(null); router.refresh(); } }} />
      )}

      {view === 'month' ? (
        <div className="pc-card" data-testid="schedule-month" data-month={month}>
          <div className="pc-row" style={{ marginBottom: 10 }}>
            <button type="button" className="pc-btn pc-ghost" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" data-testid="schedule-prev">‹</button>
            <h3 style={{ fontSize: 22, margin: '0 10px' }} data-testid="schedule-month-label">{monthName(month)}</h3>
            <button type="button" className="pc-btn pc-ghost" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" data-testid="schedule-next-month">›</button>
            <span className="pc-sp" />
            <button type="button" className="pc-btn pc-ghost" onClick={() => setMonth(monthOf(today))} data-testid="schedule-today">This month</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="pc-lab" style={{ textAlign: 'center', fontSize: 10 }}>{d}</div>)}
            {monthGrid(month).map((d) => {
              const list = byDate.get(d.date) ?? [];
              return (
                <div key={d.date} data-testid="schedule-day" data-date={d.date} data-count={list.length}
                  // A day of the next or last month is drawn as an outline, not faded: fading the whole cell to .45 took
                  // its date to 2.6:1, under the 4.5:1 text needs (the picture tour, 21 December).
                  style={{ minHeight: 78, padding: 4, borderRadius: 8, background: d.inMonth ? 'var(--pc-soft)' : 'transparent',
                    boxShadow: d.inMonth ? undefined : 'inset 0 0 0 1px var(--pc-soft2)', overflow: 'hidden',
                    outline: d.date === today ? '2px solid var(--pc-ac)' : undefined }} data-in-month={d.inMonth ? 'true' : 'false'}>
                  <div className="pc-row" style={{ gap: 4 }}>
                    <span className="pc-mono" style={{ fontSize: 11, color: d.inMonth ? undefined : 'var(--pc-mut)' }}>{Number(d.date.slice(8))}</span>
                    <span className="pc-sp" />
                    {archived ? null : (
                      <button type="button" className="pc-ghost" style={{ border: 0, fontSize: 13, padding: 0, cursor: 'pointer' }}
                        aria-label={`Add on ${longDate(d.date)}`} onClick={() => setEditing({ mode: 'add', date: d.date })} data-testid="schedule-day-add">+</button>
                    )}
                  </div>
                  {list.map((e) => (
                    <button key={e.id} type="button" onClick={() => setEditing({ mode: 'edit', event: e })} data-testid="schedule-chip" data-event={e.id}
                      title={`${e.startsAt === null ? '' : `${e.startsAt} `}${eventName(e)}`}
                      style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, borderLeft: `3px solid ${KIND_COLOUR[e.kind]}`, background: 'var(--pc-card)',
                        borderRadius: 4, padding: '2px 4px', margin: '3px 0 0', fontSize: 10.5, cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        textDecoration: e.status === 'cancelled' ? 'line-through' : undefined }}>
                      {e.startsAt === null ? '' : `${e.startsAt} `}{eventName(e)}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="pc-card" style={{ marginTop: 14, display: view === 'agenda' ? undefined : 'none' }} data-testid="schedule-agenda">
        {shown.length === 0 ? (
          <p className="pc-mut" data-testid="schedule-empty">{events.length === 0 ? 'Nothing is scheduled yet. Add a fitting, a shoot day or a meeting.' : 'Nothing of this kind is scheduled.'}</p>
        ) : shown.map((e) => (
          <div key={e.id} data-testid="schedule-event" data-event={e.id} data-kind={e.kind} data-status={e.status}
            style={{ borderLeft: `3px solid ${KIND_COLOUR[e.kind]}`, padding: '8px 12px', marginBottom: 8, background: 'var(--pc-soft)', borderRadius: 8 }}>
            <div className="pc-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <b style={{ fontWeight: 600 }}>{longDate(e.date)}</b>
              <span className="pc-mono pc-mut" style={{ fontSize: 12 }}>{timeText(e)}</span>
              <span className="pc-tg">{KIND_LABEL[e.kind]}</span>
              {e.status === 'planned' ? null : <span className="pc-tg" data-testid="schedule-event-status">{STATUS_LABEL[e.status]}</span>}
              <span className="pc-sp" />
              {e.kind === 'shoot' ? <Link className="pc-btn pc-a" href={`/call-sheets/${e.id}`} data-testid="schedule-callsheet">Call sheet →</Link> : null}
              {archived ? null : (
                <>
                  <button type="button" className="pc-btn pc-ghost" onClick={() => setEditing({ mode: 'edit', event: e })} data-testid="schedule-edit">Edit</button>
                  {e.status === 'planned' ? (
                    <>
                      <button type="button" className="pc-btn pc-ghost" onClick={() => { void act(e, { status: 'done' }); }} data-testid="schedule-done">Done</button>
                      <button type="button" className="pc-btn pc-ghost" onClick={() => { void act(e, { status: 'cancelled' }); }} data-testid="schedule-cancel">Cancel</button>
                    </>
                  ) : <button type="button" className="pc-btn pc-ghost" onClick={() => { void act(e, { status: 'planned' }); }} data-testid="schedule-restore">Back to planned</button>}
                  <button type="button" className="pc-btn pc-ghost" onClick={() => { void act(e, 'remove'); }} data-testid="schedule-remove">Remove</button>
                </>
              )}
            </div>
            <div style={{ marginTop: 4, fontSize: 14 }} data-testid="schedule-event-name">{eventName(e)}</div>
            {e.kind === 'fitting' && e.character !== null ? (
              <div className="pc-mut" style={{ fontSize: 12.5 }}>
                {e.character.actors.length > 0 ? e.character.actors.join(', ') : 'No actor linked'}
                {' · '}{e.costumes.length === 0 ? 'no costume named' : e.costumes.map((c) => c.name).join(', ')}
              </div>
            ) : null}
            {e.kind === 'shoot' ? (
              <div className="pc-mut" style={{ fontSize: 12.5 }}>
                {e.scenes.length === 0 ? 'No scenes chosen yet' : e.scenes.map((s) => (
                  <span key={s.key} className="pc-tg" style={{ margin: '0 4px 4px 0' }} data-testid="schedule-event-scene" data-scene={s.key} data-resolved={s.resolved ? 'true' : 'false'}>
                    {s.label}{s.resolved ? '' : ' — no longer in the current draft'}
                  </span>
                ))}
              </div>
            ) : null}
            {e.place === null ? null : <div className="pc-mut" style={{ fontSize: 12.5 }}>{e.place}</div>}
            {e.notes === null ? null : <div style={{ fontSize: 12.5, marginTop: 2 }}>{e.notes}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function EventForm({ editing, projectId, options, onDone }: {
  editing: Exclude<Editing, null>; projectId: string; options: ScheduleOptions; onDone: (saved: boolean) => void;
}): React.ReactElement {
  const e = editing.mode === 'edit' ? editing.event : null;
  const uid = useId();
  const [kind, setKind] = useState<EventKind>(e?.kind ?? 'fitting');
  const [date, setDate] = useState(e?.date ?? (editing.mode === 'add' ? editing.date : ''));
  const [startsAt, setStartsAt] = useState(e?.startsAt ?? '');
  const [endsAt, setEndsAt] = useState(e?.endsAt ?? '');
  const [title, setTitle] = useState(e?.title ?? '');
  const [place, setPlace] = useState(e?.place ?? '');
  const [notes, setNotes] = useState(e?.notes ?? '');
  const [characterId, setCharacterId] = useState(e?.character?.id ?? '');
  const [costumeIds, setCostumeIds] = useState<string[]>(e?.costumes.map((c) => c.id) ?? []);
  // A shoot day's scenes, in the day's order, each by its key; a kept scene the draft no longer has stays until removed.
  const [scenes, setScenes] = useState<{ key: string; label: string; resolved: boolean }[]>(e?.scenes ?? []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const character = options.characters.find((c) => c.id === characterId) ?? null;
  const sceneLabel = new Map(options.scenes.map((s) => [s.key, s.label]));
  const free = options.scenes.filter((s) => !scenes.some((x) => x.key === s.key));

  const save = async (): Promise<void> => {
    setSaving(true);
    const body: Record<string, unknown> = { date, startsAt: startsAt === '' ? null : startsAt, endsAt: endsAt === '' ? null : endsAt, place, notes };
    if (e === null) { body['projectId'] = projectId; body['kind'] = kind; }
    if (kind !== 'fitting') body['title'] = title;
    if (kind === 'fitting') { body['characterId'] = characterId; body['costumeIds'] = costumeIds; }
    if (kind === 'shoot') body['scenes'] = scenes.map((s) => s.key);
    const r = await send(e === null ? 'POST' : 'PATCH', e === null ? '/api/schedule/events' : `/api/schedule/events/${e.id}`, body);
    setSaving(false);
    if (r === null) onDone(true); else setError(r);
  };
  const move = (i: number, by: -1 | 1): void => {
    setScenes((list) => {
      const j = i + by;
      if (j < 0 || j >= list.length) return list;
      const copy = [...list];
      const a = copy[i];
      const b = copy[j];
      if (a === undefined || b === undefined) return list;
      copy[i] = b;
      copy[j] = a;
      return copy;
    });
  };
  const field = (label: string, input: React.ReactElement, key: string): React.ReactElement => (
    <div className="pc-ifl" key={key}><label htmlFor={`${uid}-${key}`}>{label}</label>{input}</div>
  );

  return (
    <div className="pc-card" style={{ marginBottom: 14 }} data-testid="schedule-form" data-mode={editing.mode} data-kind={kind}>
      <div className="pc-row" style={{ marginBottom: 10 }}>
        <h3 style={{ fontSize: 22 }}>{e === null ? 'Add to the schedule' : `Change · ${eventName(e)}`}</h3>
        <span className="pc-sp" />
        <button type="button" className="pc-btn pc-ghost" onClick={() => onDone(false)} data-testid="sf-close">Close</button>
      </div>
      {e === null ? (
        <div className="pc-pills" role="radiogroup" aria-label="What is it" style={{ marginBottom: 12 }}>
          {(['fitting', 'shoot', 'other'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={`pc-pill${kind === k ? ' pc-on' : ''}`} onClick={() => setKind(k)}
              data-testid="sf-kind" data-kind={k}>{KIND_LABEL[k]}</button>
          ))}
        </div>
      ) : null}
      <div className="pc-f3">
        {field('Date', <input id={`${uid}-date`} type="date" value={date} onChange={(x) => setDate(x.target.value)} data-testid="sf-date" />, 'date')}
        {field(kind === 'shoot' ? 'General call' : 'Starts', <input id={`${uid}-start`} type="time" value={startsAt} onChange={(x) => setStartsAt(x.target.value)} data-testid="sf-start" />, 'start')}
        {field(kind === 'shoot' ? 'Wrap (optional)' : 'Ends (optional)', <input id={`${uid}-end`} type="time" value={endsAt} onChange={(x) => setEndsAt(x.target.value)} data-testid="sf-end" />, 'end')}
      </div>
      {/* An end earlier than the start is the next day (0159): said here as it will be shown everywhere else. */}
      {startsAt !== '' && endsAt !== '' && endsAt < startsAt
        ? <p className="pc-mut" style={{ fontSize: 12, margin: '4px 0 8px' }} data-testid="sf-next-day">Ends {endText(startsAt, endsAt)}, after midnight.</p> : null}
      <div className="pc-f2">
        {kind === 'fitting' ? field('Character', (
          <select id={`${uid}-character`} value={characterId} onChange={(x) => { setCharacterId(x.target.value); setCostumeIds([]); }} data-testid="sf-character"
            style={{ width: '100%', border: 0, borderBottom: '1.5px solid var(--pc-soft2)', background: 'transparent', padding: '6px 2px' }}>
            <option value="">Choose who…</option>
            {options.characters.map((c) => <option key={c.id} value={c.id}>{c.name}{c.actors.length > 0 ? ` — ${c.actors.join(', ')}` : ''}</option>)}
          </select>
        ), 'character') : field(kind === 'other' ? 'What is it' : 'Unit or label (optional)',
          <input id={`${uid}-title`} value={title} onChange={(x) => setTitle(x.target.value)} placeholder={kind === 'other' ? 'Look review with the director' : 'Second unit'} data-testid="sf-title" />, 'title')}
        {field('Place', <input id={`${uid}-place`} value={place} onChange={(x) => setPlace(x.target.value)} placeholder="Wardrobe room, Studio 4" data-testid="sf-place" />, 'place')}
      </div>

      {kind === 'fitting' && character !== null ? (
        <div style={{ marginBottom: 12 }}>
          <div className="pc-lab" style={{ marginBottom: 6 }}>Costumes to fit</div>
          {character.costumes.length === 0 ? <p className="pc-mut" style={{ fontSize: 13 }}>{character.name} has no costumes yet. Make one on the character&rsquo;s page.</p>
            : character.costumes.map((c) => (
              <label key={c.id} className="pc-row" style={{ gap: 6, fontSize: 13, marginBottom: 4 }}>
                <input type="checkbox" checked={costumeIds.includes(c.id)} data-testid="sf-costume" data-costume={c.id}
                  onChange={(x) => setCostumeIds((list) => (x.target.checked ? [...list, c.id] : list.filter((y) => y !== c.id)))} />
                {c.name}{c.sceneKey === null ? '' : <span className="pc-mut"> · {sceneLabel.get(c.sceneKey) ?? 'a scene no longer in the current draft'}</span>}
              </label>
            ))}
        </div>
      ) : null}

      {kind === 'shoot' ? (
        <div style={{ marginBottom: 12 }} data-testid="sf-scenes">
          <div className="pc-lab" style={{ marginBottom: 6 }}>Scenes shot this day, in order</div>
          {scenes.length === 0 ? <p className="pc-mut" style={{ fontSize: 13 }}>None chosen yet.</p> : scenes.map((s, i) => (
            <div key={s.key} className="pc-row" style={{ gap: 6, fontSize: 13, marginBottom: 4 }} data-testid="sf-scene" data-scene={s.key} data-resolved={s.resolved ? 'true' : 'false'}>
              <span className="pc-mono pc-mut" style={{ width: 18 }}>{i + 1}</span>
              <span>{sceneLabel.get(s.key) ?? s.label}{s.resolved ? '' : <span className="pc-mut"> — no longer in the current draft</span>}</span>
              <span className="pc-sp" />
              <button type="button" className="pc-ghost" style={{ border: 0, cursor: 'pointer' }} aria-label="Earlier" onClick={() => move(i, -1)} data-testid="sf-scene-up">↑</button>
              <button type="button" className="pc-ghost" style={{ border: 0, cursor: 'pointer' }} aria-label="Later" onClick={() => move(i, 1)} data-testid="sf-scene-down">↓</button>
              <button type="button" className="pc-ghost" style={{ border: 0, cursor: 'pointer' }} aria-label="Remove" onClick={() => setScenes((l) => l.filter((x) => x.key !== s.key))} data-testid="sf-scene-remove">✕</button>
            </div>
          ))}
          {options.script === null ? <p className="pc-mut" style={{ fontSize: 13 }}>No script yet: upload one in Scene Studio to pick its scenes.</p> : (
            <details style={{ marginTop: 6 }}>
              <summary className="pc-btn pc-ghost" style={{ display: 'inline-block' }} data-testid="sf-scene-picker">+ Add scenes from {options.script.filename}</summary>
              <div style={{ maxHeight: 220, overflow: 'auto', marginTop: 6 }}>
                {free.length === 0 ? <p className="pc-mut" style={{ fontSize: 13 }}>Every scene is on this day.</p> : free.map((s) => (
                  <button key={s.key} type="button" className="pc-pill" style={{ margin: '0 4px 4px 0' }} data-testid="sf-scene-add" data-scene={s.key}
                    onClick={() => setScenes((l) => [...l, { key: s.key, label: s.label, resolved: true }])}>{s.label}</button>
                ))}
                {options.unkeyed > 0 ? <p className="pc-mut" style={{ fontSize: 12 }}>{options.unkeyed} scene{options.unkeyed === 1 ? ' has' : 's have'} no key to schedule by.</p> : null}
              </div>
            </details>
          )}
        </div>
      ) : null}

      <div className="pc-ifl">
        <label htmlFor={`${uid}-notes`}>Notes</label>
        <textarea id={`${uid}-notes`} rows={2} value={notes} onChange={(x) => setNotes(x.target.value)} data-testid="sf-notes"
          style={{ width: '100%', border: 0, borderBottom: '1.5px solid var(--pc-soft2)', background: 'transparent', padding: '6px 2px', font: 'inherit' }} />
      </div>
      {error === null ? null : <p className="pc-mut" role="alert" data-testid="sf-error">{error}</p>}
      <div className="pc-row">
        <span className="pc-sp" />
        <button type="button" className="pc-btn pc-ghost" onClick={() => onDone(false)}>Cancel</button>
        <button type="button" className="pc-btn pc-pri" disabled={saving} onClick={() => { void save(); }} data-testid="sf-save">{saving ? 'Saving…' : e === null ? 'Add' : 'Save'}</button>
      </div>
    </div>
  );
}
