'use client';

/**
 * SIR'S CALENDAR (his 10 December Ask us more, and his wizard's "Book a call"): a month, Monday first, and the
 * chosen day's half hours in IST.
 *
 * Which days are open, the first and last day, and which half hours are free are the API's
 * (GET /v1/consult/slots): the call hours an admin set, the taken slots, and two hours' notice. Nothing here decides
 * a slot is free; a slot taken between reading and booking is refused by the database, and the page reads again.
 */
import { useEffect, useState } from 'react';

import { clockWords, dayWords, type CallSlot, type SlotsAnswer } from '../../lib/consult';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const ymd = (y: number, m: number, d: number): string => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** ISO weekday (1 Monday … 7 Sunday) of a YYYY-MM-DD. */
const weekday = (date: string): number => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };

export interface SlotChoice { date: string | null; time: string | null }

export function SlotPicker({ meta, minutes, value, onChange, refresh }: {
  meta: SlotsAnswer; minutes: number; value: SlotChoice; onChange: (v: SlotChoice) => void;
  /** Bumped by the page after a booking or a refusal, so the free times are read again. */
  refresh: number;
}): React.ReactElement {
  const [month, setMonth] = useState(() => ({ y: Number(meta.today.slice(0, 4)), m: Number(meta.today.slice(5, 7)) - 1 }));
  const [slots, setSlots] = useState<CallSlot[] | null | 'unread'>(null);
  const { date, time } = value;

  useEffect(() => {
    if (date === null) { setSlots(null); return; }
    let live = true;
    setSlots(null);
    void (async () => {
      const r = await fetch(`/api/consult/slots?date=${date}&minutes=${minutes}`, { cache: 'no-store' }).catch(() => null);
      const body = r === null ? null : await r.json().catch(() => null) as { slots?: CallSlot[] } | null;
      if (!live) return;
      setSlots(r !== null && r.ok && Array.isArray(body?.slots) ? body.slots : 'unread');
    })();
    return () => { live = false; };
  }, [date, minutes, refresh]);

  // A time that is no longer free (another length, or taken since) is not kept chosen.
  useEffect(() => {
    if (time === null || slots === null || slots === 'unread') return;
    if (!slots.some((s) => s.time === time && s.free)) onChange({ date, time: null });
  }, [slots, time, date, onChange]);

  const first = new Date(Date.UTC(month.y, month.m, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
  const firstMonth = meta.today.slice(0, 7);
  const lastMonth = meta.lastDay.slice(0, 7);
  const shown = ymd(month.y, month.m, 1).slice(0, 7);
  const step = (n: number): void => setMonth(({ y, m }) => { const t = new Date(Date.UTC(y, m + n, 1)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() }; });
  const open = (d: string): boolean => d >= meta.today && d <= meta.lastDay && meta.hours.days.includes(weekday(d));

  return (
    <div data-testid="consult-cal">
      <div className="cu-ch2">
        <button type="button" aria-label="Previous month" disabled={shown <= firstMonth} onClick={() => step(-1)}>‹</button>
        <b data-testid="consult-cal-month">{MONTHS[month.m]} {month.y}</b>
        <button type="button" aria-label="Next month" disabled={shown >= lastMonth} onClick={() => step(1)}>›</button>
      </div>
      <div className="cu-dw" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="cu-dg" role="group" aria-label={`${MONTHS[month.m]} ${month.y}`}>
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = ymd(month.y, month.m, i + 1);
          const can = open(d);
          return (
            <button key={d} type="button" className={`cu-d${d === meta.today ? ' td' : ''}${d === date ? ' on' : ''}`} disabled={!can}
              aria-pressed={d === date} aria-label={`${dayWords(d)}${can ? '' : ', closed'}`}
              data-testid="consult-day" data-date={d} data-open={can ? 'true' : 'false'}
              onClick={() => onChange({ date: d, time: null })}>{i + 1}</button>
          );
        })}
      </div>
      <div style={{ marginTop: 12 }}>
        {date === null ? (
          <div className="cu-hint" data-testid="consult-cal-hint">Pick a date to see the free times. {meta.hoursInWords}.</div>
        ) : (
          <>
            <span className="cu-lb">Free times · {dayWords(date)} · IST</span>
            {slots === null ? <div className="cu-hint">Reading the free times…</div>
              : slots === 'unread' ? <div className="cu-hint" role="alert">The free times could not be read just now. Pick the day again.</div>
                : slots.length === 0 ? <div className="cu-hint">No times on this day.</div> : (
                  <div className="cu-sl" data-testid="consult-slots">
                    {slots.map((s) => (
                      <button key={s.time} type="button" className={s.time === time ? 'on' : ''} disabled={!s.free} aria-pressed={s.time === time}
                        aria-label={`${clockWords(s.time)} IST${s.free ? '' : s.why === 'taken' ? ', taken' : ', too soon'}`}
                        data-testid="consult-slot" data-time={s.time} data-free={s.free ? 'true' : 'false'}
                        onClick={() => onChange({ date, time: s.time })}>{clockWords(s.time)}</button>
                    ))}
                  </div>
                )}
          </>
        )}
      </div>
    </div>
  );
}

/** The calendar's hours, first and last day, and his lists (topics, modes, roles, lengths), read once. */
export function useSlotsMeta(): SlotsAnswer | null | 'unread' {
  const [meta, setMeta] = useState<SlotsAnswer | null | 'unread'>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await fetch('/api/consult/slots', { cache: 'no-store' }).catch(() => null);
      const body = r === null ? null : await r.json().catch(() => null) as SlotsAnswer | null;
      if (!live) return;
      setMeta(r !== null && r.ok && body !== null && Array.isArray(body.modes) ? body : 'unread');
    })();
    return () => { live = false; };
  }, []);
  return meta;
}
