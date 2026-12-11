'use client';

/**
 * SIR'S 10 DECEMBER "ASK US MORE": book a consulting call, and follow it on his timeline.
 *
 * His page, his words: the head with the team's contacts, his five-step timeline, "Tell us what you need" beside
 * "Pick a date and time", and "Your queries" below with each call's own steps. Changed from his file, and why:
 *   - the booking is kept by the API (POST /v1/consult/bookings), not in the browser; the slot is held by the
 *     database, so two people cannot book one half hour;
 *   - the phone pill is the care settings' number (an admin sets it), never a number written into the page;
 *   - "We confirm by email": WhatsApp messages are not connected yet, so the page does not promise one;
 *   - each query can be cancelled only while its call is still to come, and the API decides that.
 */
import { useCallback, useEffect, useState } from 'react';

import { telHref } from '../../lib/care';
import { ASK_STEPS, CONFIDENTIAL, callIcs, clockWords, dayWords, istParts, type CallMine, type SlotsAnswer } from '../../lib/consult';
import { SlotPicker, type SlotChoice } from './SlotPicker';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const QUERY_MAX = 600;
/** His one sentence for a form that is not ready. */
const NOT_READY = 'Please add your name, a valid email, a phone number, a short query, a date and time.';

interface Booked { id: string; date: string; time: string; minutes: number; mode: string; topic: string }

/** Download his .ics for a booked call. */
export function addToCalendar(b: Booked): void {
  const url = URL.createObjectURL(new Blob([callIcs(b)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CostumeAI-consulting-call.ics';
  a.click();
  URL.revokeObjectURL(url);
}

/** His "Your queries": each booked call, its steps, and the cancel he offers. */
export function YourQueries({ calls, onCancelled }: { calls: CallMine[] | null | 'unread'; onCancelled: (message: string) => void }): React.ReactElement {
  const [busy, setBusy] = useState<string | null>(null);
  const booked = calls === null || calls === 'unread' ? [] : calls.filter((c) => c.booking !== null);
  const cancel = async (id: string): Promise<void> => {
    setBusy(id);
    const r = await fetch(`/api/consult/bookings/${id}/cancel`, { method: 'POST' }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
    setBusy(null);
    onCancelled(r !== null && r.ok ? 'Query cancelled' : body?.error ?? 'The call could not be cancelled just now. Try again.');
  };
  return (
    <div className="cu-q" data-testid="consult-queries">
      <h3>Your queries</h3>
      <p className="cu-s">Each query you send is tracked here, step by step.</p>
      {calls === 'unread' ? <div className="cu-hint" role="alert" data-testid="consult-queries-unread">Your queries could not be read just now.</div>
        : calls === null ? null
          : booked.length === 0 ? (
            <div className="cu-hint" data-testid="consult-queries-none">No queries yet. Send the form above and your query appears here, with its timeline, so you can follow it.</div>
          ) : (
            <div className="cu-ql">
              {booked.map((c) => {
                const b = c.booking;
                if (b === null) return null;
                const at = istParts(b.slot);
                return (
                  <div key={c.id} className="cu-qc" data-testid="consult-query" data-call={c.id} data-state={c.state}>
                    {b.canCancel ? (
                      <button type="button" className="cu-x" disabled={busy === c.id} data-testid="consult-query-cancel"
                        onClick={() => { void cancel(c.id); }}>{busy === c.id ? 'Cancelling…' : 'Cancel'}</button>
                    ) : null}
                    <div>
                      <small>{c.topic}</small>
                      <h4>{dayWords(at.date)}, {clockWords(at.time)} IST</h4>
                      <p>{b.query ?? 'Booked from your Design a movie project request.'}</p>
                      <div className="cu-qm"><span>{b.mode}</span><span>{c.minutes} min</span><span>{b.name}</span></div>
                    </div>
                    <div>
                      {c.state === 'cancelled' ? <div className="cu-closed" data-testid="consult-query-cancelled">Cancelled</div>
                        : b.progress.closed ? <div className="cu-closed">Closed</div> : null}
                      <div className="cu-mt" data-testid="consult-query-steps" data-at={b.progress.at}>
                        {b.progress.steps.map((s, i) => (
                          <s key={s} className={i <= b.progress.at ? 'dn' : i === b.progress.at + 1 && !b.progress.closed ? 'nx' : ''}
                            data-done={i <= b.progress.at ? 'true' : 'false'}>{s}</s>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
    </div>
  );
}

export function AskUsMore({ me, phone }: { me: { name: string; email: string }; phone: string | null }): React.ReactElement {
  const [meta, setMeta] = useState<SlotsAnswer | null | 'unread'>(null);
  const [f, setF] = useState({ topic: '', role: '', name: me.name, email: me.email, phone: '', house: '', query: '', mode: 'Video call', minutes: 30 });
  const [slot, setSlot] = useState<SlotChoice>({ date: null, time: null });
  const [bad, setBad] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Booked | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [calls, setCalls] = useState<CallMine[] | null | 'unread'>(null);
  const [refresh, setRefresh] = useState(0);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]): void => setF((x) => ({ ...x, [k]: v }));
  const choose = useCallback((v: SlotChoice) => setSlot(v), []);

  const readMine = useCallback(async () => {
    const r = await fetch('/api/care/calls/mine', { cache: 'no-store' }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { calls?: CallMine[] } | null;
    setCalls(r !== null && r.ok && Array.isArray(body?.calls) ? body.calls : 'unread');
  }, []);
  useEffect(() => {
    void (async () => {
      const r = await fetch('/api/consult/slots', { cache: 'no-store' }).catch(() => null);
      const body = r === null ? null : await r.json().catch(() => null) as SlotsAnswer | null;
      if (r !== null && r.ok && body !== null && Array.isArray(body.topics)) {
        setMeta(body);
        setF((x) => ({ ...x, topic: x.topic === '' ? body.topics[0] ?? '' : x.topic, role: x.role === '' ? body.roles[0] ?? '' : x.role }));
      } else setMeta('unread');
    })();
    void readMine();
  }, [readMine]);

  if (meta === null) return <div className="cu-root cu-ask" data-testid="consult-ask"><div className="cu-w"><div className="cu-hint">Reading the free times…</div></div></div>;
  if (meta === 'unread') {
    return <div className="cu-root cu-ask" data-testid="consult-ask"><div className="cu-w"><div className="cu-hint" role="alert" data-testid="consult-ask-unread">The calendar could not be read just now. Reload the page to try again.</div></div></div>;
  }

  const book = async (): Promise<void> => {
    const wrong = new Set<string>();
    if (f.name.trim().length < 2) wrong.add('name');
    if (!EMAIL.test(f.email.trim())) wrong.add('email');
    if (f.phone.replace(/\D/g, '').length < 8) wrong.add('phone');
    if (f.query.trim().length < 10) wrong.add('query');
    if (slot.date === null || slot.time === null) wrong.add('slot');
    setBad(wrong);
    if (wrong.size > 0 || slot.date === null || slot.time === null) { setProblem(NOT_READY); return; }
    setProblem(null);
    setBusy(true);
    const r = await fetch('/api/consult/bookings', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        topic: f.topic, role: f.role, mode: f.mode, minutes: f.minutes, date: slot.date, time: slot.time, name: f.name, email: f.email,
        phone: f.phone, house: f.house, query: f.query, page: '/consult/ask',
      }),
    }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { id?: string; date?: string; time?: string; minutes?: number; mode?: string; topic?: string; error?: string } | null;
    setBusy(false);
    setRefresh((n) => n + 1);
    if (r === null || !r.ok || body?.id === undefined || body.date === undefined || body.time === undefined || body.minutes === undefined
      || body.mode === undefined || body.topic === undefined) {
      setProblem(body?.error ?? 'The call could not be booked just now. Nothing was kept — try again.');
      return;
    }
    setDone({ id: body.id, date: body.date, time: body.time, minutes: body.minutes, mode: body.mode, topic: body.topic });
    setSaid('Query sent. We will confirm your slot within 24 hours.');
    void readMine();
  };

  return (
    <div className="cu-root cu-ask" data-testid="consult-ask">
      <div className="cu-w">
        <div className="cu-top">
          <div>
            <small>Consult us · Ask us more</small>
            <h1>Book a consulting call</h1>
            <p>Ask anything about your film or series. Send the form, pick a time and follow your query on the timeline below.</p>
          </div>
          <div className="cu-ct">
            {phone === null ? null : <a href={telHref(phone)} data-testid="consult-ask-phone">{phone}</a>}
            <span>Reply within 24 hours</span>
          </div>
        </div>

        <div className="cu-tl" data-testid="consult-ask-steps">
          {ASK_STEPS.map((s, i) => (
            <div key={s.name} className="cu-st"><i aria-hidden="true">{i + 1}</i><b>{s.name}</b><small>{s.says}</small><em>{s.when}</em></div>
          ))}
        </div>

        <div className="cu-g">
          <div className="cu-card cu-f">
            <h3>Tell us what you need</h3>
            <p className="cu-s">A short brief is enough. The admin team reads every query.</p>
            <span className="cu-lb" id="cu-topic">What is the call about</span>
            <div className="cu-ch" role="group" aria-labelledby="cu-topic">
              {meta.topics.map((t) => (
                <button key={t} type="button" className={f.topic === t ? 'on' : ''} aria-pressed={f.topic === t} data-testid="consult-topic" data-topic={t}
                  onClick={() => set('topic', t)}>{t}</button>
              ))}
            </div>
            <div className="cu-2">
              <label className={bad.has('name') ? 'bad' : ''}><span>Your name <em>*</em></span>
                <input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Full name" autoComplete="name" data-testid="consult-ask-name" /></label>
              <label className={bad.has('email') ? 'bad' : ''}><span>Email <em>*</em></span>
                <input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} placeholder="you@studio.com" autoComplete="email" data-testid="consult-ask-email" /></label>
              <label className={bad.has('phone') ? 'bad' : ''}><span>WhatsApp or phone <em>*</em></span>
                <input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98765 43210" autoComplete="tel" data-testid="consult-ask-phone-input" /></label>
              <label><span>Production house or label</span>
                <input value={f.house} onChange={(e) => set('house', e.target.value)} placeholder="Optional" data-testid="consult-ask-house" /></label>
            </div>
            <span className="cu-lb" id="cu-role">You are a</span>
            <div className="cu-ch" role="group" aria-labelledby="cu-role">
              {meta.roles.map((r) => (
                <button key={r} type="button" className={f.role === r ? 'on' : ''} aria-pressed={f.role === r} data-testid="consult-role" onClick={() => set('role', r)}>{r}</button>
              ))}
            </div>
            <label className={bad.has('query') ? 'bad' : ''}>
              <span>Your query <em>*</em><b className="cu-cnt" data-testid="consult-ask-count">{f.query.length} / {QUERY_MAX}</b></span>
              <textarea value={f.query} maxLength={QUERY_MAX} onChange={(e) => set('query', e.target.value)} data-testid="consult-ask-query"
                placeholder="Example: A 1940s war drama, 14 principal characters, shoot starts in March. We need a costume plan and a budget range." />
            </label>
            <span className="cu-lb" id="cu-mode">How should we call you</span>
            <div className="cu-ch" role="group" aria-labelledby="cu-mode">
              {meta.modes.map((m) => (
                <button key={m} type="button" className={f.mode === m ? 'on' : ''} aria-pressed={f.mode === m} data-testid="consult-mode" data-mode={m} onClick={() => set('mode', m)}>{m}</button>
              ))}
            </div>
            <span className="cu-lb" id="cu-len">Length</span>
            <div className="cu-ch" role="group" aria-labelledby="cu-len">
              {meta.lengths.map((n) => (
                <button key={n} type="button" className={f.minutes === n ? 'on' : ''} aria-pressed={f.minutes === n} data-testid="consult-length" data-minutes={n}
                  onClick={() => set('minutes', n)}>{n} min</button>
              ))}
            </div>
            <div className="cu-conf">{CONFIDENTIAL}</div>
          </div>

          <div className="cu-card">
            <h3>Pick a date and time</h3>
            <p className="cu-s">Calls run {meta.hoursInWords}. All times in Indian Standard Time.</p>
            <SlotPicker meta={meta} minutes={f.minutes} value={slot} onChange={choose} refresh={refresh} />
            <div className="cu-sum" data-testid="consult-ask-summary">
              <div>
                <b>{slot.date === null || slot.time === null ? 'No slot chosen yet' : `${dayWords(slot.date)}, ${clockWords(slot.time)} IST`}</b>
                <small>{f.mode} · {f.minutes} min · {f.topic}</small>
              </div>
              <button type="button" className="cu-bk" disabled={busy} onClick={() => { void book(); }} data-testid="consult-ask-book">{busy ? 'Booking…' : 'Book my call'}</button>
            </div>
            {problem === null ? null : <p className="cu-er" role="alert" data-testid="consult-ask-problem">{problem}</p>}
            {done === null ? null : (
              <div className="cu-ok" role="status" data-testid="consult-ask-done" data-call={done.id}>
                <i aria-hidden="true">✓</i>
                <div>
                  <b>Query received. Slot held for you.</b>
                  <p>{dayWords(done.date)}, {clockWords(done.time)} IST · {done.mode}. We confirm by email within 24 hours.</p>
                  <button type="button" onClick={() => addToCalendar(done)} data-testid="consult-ask-ics">Add to calendar</button>
                  <button type="button" data-testid="consult-ask-again" onClick={() => {
                    setDone(null); setSaid(null); setSlot({ date: null, time: null }); setF((x) => ({ ...x, query: '' }));
                  }}>Send another</button>
                </div>
              </div>
            )}
          </div>
        </div>

        {said === null ? null : <p className="cu-s" role="status" data-testid="consult-ask-said" style={{ marginTop: 12 }}>{said}</p>}
        <YourQueries calls={calls} onCancelled={(m) => { setSaid(m); setRefresh((n) => n + 1); void readMine(); }} />
      </div>
    </div>
  );
}
