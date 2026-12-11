'use client';

/**
 * SIR'S 10 DECEMBER "DESIGN A MOVIE PROJECT": his seven-step wizard, in his words and order — About, Characters,
 * Film scale, Budget, What we do, Remarks, Book a call.
 *
 * His lists (what it is, industry, genre, who you are looking for, a character's role, timeline, scope) are the
 * API's (GET /v1/consult/services), the same list that refuses a bad request. Changed from his file, and why:
 *   - the request is kept by the API, not in the browser, and a script PDF goes to the studio's files (presigned
 *     upload, the same path as every other document); only the admin team opens it from the CMS;
 *   - "Book a call" uses the same calendar as Ask us more, so its slots are the real free half hours;
 *   - "How should we call you" is his Ask us more list (Video call, Phone call, WhatsApp call), one list for both;
 *   - his sample garments under "Design only" are not drawn: the page shows no picture that is not this studio's;
 *   - WhatsApp and SMS updates are offered as his toggles, with the line that they start once the team connects
 *     them; email always goes.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  BUDGET_BANDS, CONFIDENTIAL, CONFIDENTIAL_POINTS, DESIGN_BANNERS, DESIGN_TABS, MAKE_STEPS, choicesOf, clockWords, dayWords, type ConsultMine,
  type ConsultServiceDef,
} from '../../lib/consult';
import { uploadFile } from '../../lib/files';
import { addToCalendar } from './AskUsMore';
import { SlotPicker, useSlotsMeta, type SlotChoice } from './SlotPicker';

interface CastRow { rid: number; name: string; role: string; look: string; ref: string; from: number; to: number }
let rowSeq = 0;
/** A row's identity is minted here and never changes while its name is typed: a React key built from the name would remount the row on each keystroke. */
const newRow = (): CastRow => { rowSeq += 1; return { rid: rowSeq, name: '', role: 'Lead', look: '', ref: '', from: 0, to: 100 }; };
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ACTS: readonly [string, number, number][] = [['Act I · Setup', 0, 25], ['Act II · Conflict', 25, 75], ['Act III · Resolution', 75, 100]];

function Stepper({ label, value, onChange, testId }: { label: string; value: number; onChange: (n: number) => void; testId: string }): React.ReactElement {
  return (
    // A div, not a label: a label forwards its click to the first button inside it.
    <div style={{ marginBottom: 12 }}><span className="cu-lb">{label}</span>
      <span className="cu-stp">
        <button type="button" aria-label={`${label}: one less`} onClick={() => onChange(Math.max(0, value - 1))}>−</button>
        <input type="number" min={0} value={value} aria-label={label} onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} data-testid={testId} />
        <button type="button" aria-label={`${label}: one more`} onClick={() => onChange(value + 1)}>+</button>
      </span>
    </div>
  );
}

function Chips({ items, chosen, onPick, testId, label }: {
  items: readonly { key: string; label: string }[]; chosen: readonly string[]; onPick: (key: string) => void; testId: string; label: string;
}): React.ReactElement {
  return (
    <div className="cu-ch" role="group" aria-label={label}>
      {items.map((c) => (
        <button key={c.key} type="button" className={chosen.includes(c.key) ? 'on' : ''} aria-pressed={chosen.includes(c.key)}
          data-testid={testId} data-choice={c.key} onClick={() => onPick(c.key)}>{c.label}</button>
      ))}
    </div>
  );
}

export function Confidential(): React.ReactElement {
  return (
    <div className="cu-sec" data-testid="consult-confidential">
      <div className="cu-sech"><span aria-hidden="true">⌂</span><b>{CONFIDENTIAL}</b></div>
      <div className="cu-secg">{CONFIDENTIAL_POINTS.map(([b, s]) => <div key={b}><b>{b}</b><small>{s}</small></div>)}</div>
    </div>
  );
}

export function DesignWizard({ def, me }: { def: ConsultServiceDef; me: { name: string; email: string } }): React.ReactElement {
  const meta = useSlotsMeta();
  const [tab, setTab] = useState(0);
  const [f, setF] = useState({
    kind: 'Feature film', title: '', industry: 'Bollywood', genres: ['Period drama'] as string[], brief: '',
    want: ['Lead characters'] as string[], characters: 0, refs: '', songs: 0, scenes: 0, locations: 0, shootDays: 0,
    budget: '₹10–25 lakh', exactBudget: '', timeline: '3–6 months', startOn: '', scope: 'design', whatsapp: false, sms: false,
    remarks: '', name: me.name, phone: '', email: me.email, mode: 'Video call',
  });
  const [cast, setCast] = useState<CastRow[]>(() => [newRow()]);
  const [script, setScript] = useState<{ id: string; name: string } | 'uploading' | null>(null);
  const [slot, setSlot] = useState<SlotChoice>({ date: null, time: null });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [booked, setBooked] = useState<{ id: string; date: string; time: string; minutes: number; mode: string; topic: string } | null>(null);
  const [mine, setMine] = useState<ConsultMine[] | null>(null);
  const [refresh, setRefresh] = useState(0);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]): void => setF((x) => ({ ...x, [k]: v }));
  const toggle = (k: 'genres' | 'want', v: string): void => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const choose = useCallback((v: SlotChoice) => setSlot(v), []);
  const readMine = useCallback(async () => {
    const r = await fetch('/api/consult/requests/mine', { cache: 'no-store' }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { requests?: ConsultMine[] } | null;
    setMine(r !== null && r.ok && Array.isArray(body?.requests) ? body.requests.filter((q) => q.service === 'design') : null);
  }, []);
  useEffect(() => { void readMine(); }, [readMine]);
  const named = useMemo(() => cast.filter((c) => c.name.trim() !== ''), [cast]);

  const upload = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    if (file.type !== 'application/pdf') { setProblem('Upload the script as a PDF.'); return; }
    setProblem(null);
    setScript('uploading');
    const r = await uploadFile(file, { kind: 'document' });
    if (!r.ok) { setScript(null); setProblem(r.error); return; }
    setScript({ id: r.file.id, name: r.file.originalName });
  };

  /** Sends the request once; answers its id, or null with the problem said. */
  const send = async (): Promise<string | null> => {
    if (sent !== null) return sent;
    if (f.brief.trim() === '' && (script === null || script === 'uploading')) {
      setTab(0); setProblem('Give us a short brief, or upload the script as a PDF.'); return null;
    }
    if (f.name.trim() === '' || !EMAIL.test(f.email.trim())) { setTab(5); setProblem('Add your name and an email so we can reply.'); return null; }
    const details: Record<string, unknown> = {
      kind: f.kind, industry: f.industry, ...(f.genres.length > 0 ? { genres: f.genres } : {}), ...(f.want.length > 0 ? { want: f.want } : {}),
      ...(f.characters > 0 ? { characters: f.characters } : {}),
      ...(named.length > 0 ? { cast: named.map((c) => ({ name: c.name, role: c.role, look: c.look, ref: c.ref, from: c.from, to: c.to })) } : {}),
      ...(f.refs.trim() === '' ? {} : { refs: f.refs }), ...(f.songs > 0 ? { songs: f.songs } : {}), ...(f.scenes > 0 ? { scenes: f.scenes } : {}),
      ...(f.locations > 0 ? { locations: f.locations } : {}), ...(f.shootDays > 0 ? { shootDays: f.shootDays } : {}),
      ...(f.exactBudget.trim() === '' ? {} : { exactBudget: f.exactBudget }), timeline: f.timeline, scope: f.scope,
      ...(f.remarks.trim() === '' ? {} : { remarks: f.remarks }),
    };
    const via = [f.whatsapp ? 'WhatsApp' : null, 'Email', f.sms ? 'SMS' : null].filter((x): x is string => x !== null).join(' + ');
    setBusy(true);
    const r = await fetch('/api/consult/requests', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        service: def.key, productionName: f.title, budget: f.budget, startOn: f.startOn, message: f.brief, details,
        contactName: f.name, contactEmail: f.email, contactPhone: f.phone.trim() === '' ? null : f.phone, page: '/consult/design', updatesVia: via,
        ...(script !== null && script !== 'uploading' ? { scriptFileId: script.id } : {}),
      }),
    }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { id?: string; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || body?.id === undefined) { setProblem(body?.error ?? 'The request could not be sent. Nothing was kept — try again.'); return null; }
    setProblem(null);
    setSent(body.id);
    void readMine();
    return body.id;
  };

  const book = async (): Promise<void> => {
    if (slot.date === null || slot.time === null) { setProblem('Pick a date and time first'); return; }
    if (f.phone.replace(/\D/g, '').length < 8) { setTab(5); setProblem('Add a phone number so we can call you: eight digits at least.'); return; }
    const id = await send();
    if (id === null) return;
    setBusy(true);
    const r = await fetch('/api/consult/bookings', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: 'Costume design for a movie', mode: f.mode, minutes: 30, date: slot.date, time: slot.time, name: f.name, email: f.email,
        phone: f.phone, consultRequestId: id, page: '/consult/design' }),
    }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { id?: string; date?: string; time?: string; minutes?: number; mode?: string; topic?: string; error?: string } | null;
    setBusy(false);
    setRefresh((n) => n + 1);
    if (r === null || !r.ok || body?.id === undefined || body.date === undefined || body.time === undefined || body.minutes === undefined
      || body.mode === undefined || body.topic === undefined) {
      setProblem(body?.error ?? 'The call could not be booked just now. Your request is with the team; pick another time.');
      return;
    }
    setProblem(null);
    setBooked({ id: body.id, date: body.date, time: body.time, minutes: body.minutes, mode: body.mode, topic: body.topic });
  };

  const pace = f.scenes > 0 && f.shootDays > 0 ? Math.round((f.scenes / f.shootDays) * 10) / 10 : null;
  const head = (n: number, title: string, sub: string): React.ReactElement => (
    <header><i>{String(n).padStart(2, '0')}</i><div><h3>{title}</h3><p>{sub}</p></div></header>
  );

  return (
    <div className="cu-root cu-svc" data-testid="consult-design">
      <div className="cu-w cu-f">
        <Link className="cu-back" href="/consult">← Consult us</Link>
        <div className="cu-top"><div><small>Consult us · Consult on costume design</small><h1>{def.label}</h1><p>{def.about}</p></div></div>
        <div className="cu-ban" data-testid="consult-banners">
          {DESIGN_BANNERS.map((b) => <div key={b.title}><em>{b.tag}</em><b>{b.title}</b><small>{b.line}</small></div>)}
        </div>
        <Confidential />

        <div className="cu-tabs" role="tablist" aria-label="Design a movie project">
          {DESIGN_TABS.map((n, i) => (
            <button key={n} type="button" role="tab" aria-selected={i === tab} className={i === tab ? 'on' : i < tab ? 'dn' : ''}
              data-testid="consult-design-tab" data-tab={i} onClick={() => setTab(i)}><i>{String(i + 1).padStart(2, '0')}</i><b>{n}</b></button>
          ))}
        </div>

        {tab === 0 ? (
          <section className="cu-sc" data-testid="consult-design-about">
            {head(1, 'About the movie', 'Scripts are secret, so give us a short brief, or upload the script as a PDF.')}
            <span className="cu-lb">What is it exactly?</span>
            <Chips items={choicesOf(def, 'kind')} chosen={[f.kind]} onPick={(k) => set('kind', k)} testId="consult-kind" label="What is it exactly?" />
            <div className="cu-g2">
              <label><span>Movie or series title</span><input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Working title is fine" data-testid="consult-design-title" /></label>
              <label><span>Industry</span>
                <select value={f.industry} onChange={(e) => set('industry', e.target.value)} data-testid="consult-design-industry">
                  {choicesOf(def, 'industry').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select></label>
            </div>
            <span className="cu-lb">Genre</span>
            <Chips items={choicesOf(def, 'genres')} chosen={f.genres} onPick={(k) => toggle('genres', k)} testId="consult-genre" label="Genre" />
            <span className="cu-lb">Script PDF (optional)</span>
            <label className="cu-up" data-testid="consult-design-upload">
              <span>{script === 'uploading' ? 'Uploading…' : script === null ? 'Upload a PDF script' : script.name}</span>
              <input type="file" accept="application/pdf" data-testid="consult-design-pdf" onChange={(e) => { void upload(e.target.files?.[0]); }} />
            </label>
            <p className="cu-cap">Your script remains confidential and intact with us.</p>
            <label><span>Brief about the movie</span>
              <textarea rows={5} value={f.brief} onChange={(e) => set('brief', e.target.value)} data-testid="consult-design-brief"
                placeholder="Story in a few lines, era and place, mood, what the costumes must say" /></label>
          </section>
        ) : null}

        {tab === 1 ? (
          <section className="cu-sc" data-testid="consult-design-characters">
            {head(2, 'Characters', 'Tell us who is in the story and the look you are after.')}
            <span className="cu-lb">Are you looking for</span>
            <Chips items={choicesOf(def, 'want')} chosen={f.want} onPick={(k) => toggle('want', k)} testId="consult-want" label="Are you looking for" />
            <Stepper label="Total characters" value={f.characters} onChange={(n) => set('characters', n)} testId="consult-design-characters-total" />
            {cast.map((c) => (
              <div key={c.rid} className="cu-row" data-testid="consult-cast-row" data-row={c.rid}>
                <label><span>Character name</span><input value={c.name} data-testid="consult-cast-name"
                  onChange={(e) => setCast((rows) => rows.map((r) => (r.rid === c.rid ? { ...r, name: e.target.value } : r)))} /></label>
                <label><span>Role</span>
                  <select value={c.role} onChange={(e) => setCast((rows) => rows.map((r) => (r.rid === c.rid ? { ...r, role: e.target.value } : r)))}>
                    {choicesOf(def, 'cast').map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select></label>
                <label><span>The look</span><textarea rows={2} value={c.look} placeholder="Age, body type, personality, the look you imagine"
                  onChange={(e) => setCast((rows) => rows.map((r) => (r.rid === c.rid ? { ...r, look: e.target.value } : r)))} /></label>
                <label><span>Reference</span><input value={c.ref} placeholder="Reference movie or YouTube link"
                  onChange={(e) => setCast((rows) => rows.map((r) => (r.rid === c.rid ? { ...r, ref: e.target.value } : r)))} /></label>
                <button type="button" aria-label={`Remove ${c.name.trim() === '' ? 'this character' : c.name}`}
                  onClick={() => setCast((rows) => (rows.length === 1 ? [newRow()] : rows.filter((r) => r.rid !== c.rid)))}>×</button>
                <div className="cu-rng">
                  <span>Appears in the film</span>
                  <input type="range" min={0} max={100} value={c.from} aria-label="From"
                    onChange={(e) => { const v = Number(e.target.value); setCast((rows) => rows.map((r) => (r.rid === c.rid ? { ...r, from: v, to: Math.max(v, r.to) } : r))); }} />
                  <input type="range" min={0} max={100} value={c.to} aria-label="To"
                    onChange={(e) => { const v = Number(e.target.value); setCast((rows) => rows.map((r) => (r.rid === c.rid ? { ...r, to: v, from: Math.min(v, r.from) } : r))); }} />
                  <span data-testid="consult-cast-range">{c.from}% to {c.to}%</span>
                </div>
              </div>
            ))}
            <button type="button" className="cu-sec2" onClick={() => setCast((rows) => [...rows, newRow()])} data-testid="consult-cast-add">+ Add a character</button>
            <span className="cu-lb" style={{ marginTop: 14 }}>Who appears when</span>
            <div className="cu-acts" data-testid="consult-acts">
              {ACTS.map(([act, a, b]) => (
                <div key={act}><b>{act}</b>{' · '}{named.filter((c) => c.from < b && c.to > a).map((c) => c.name).join(', ') || '—'}</div>
              ))}
            </div>
            <label><span>Reference movies or YouTube links for the overall look</span>
              <textarea rows={3} value={f.refs} onChange={(e) => set('refs', e.target.value)} placeholder="One per line: movie names, YouTube or Pinterest links" /></label>
          </section>
        ) : null}

        {tab === 2 ? (
          <section className="cu-sc" data-testid="consult-design-scale">
            {head(3, 'Scale of the film', 'These numbers shape the costume count and the plan.')}
            <div className="cu-g4">
              <Stepper label="Songs" value={f.songs} onChange={(n) => set('songs', n)} testId="consult-design-songs" />
              <Stepper label="Scenes" value={f.scenes} onChange={(n) => set('scenes', n)} testId="consult-design-scenes" />
              <Stepper label="Locations" value={f.locations} onChange={(n) => set('locations', n)} testId="consult-design-locations" />
              <Stepper label="Shoot days" value={f.shootDays} onChange={(n) => set('shootDays', n)} testId="consult-design-days" />
            </div>
            <div className="cu-hint" style={{ marginTop: 12 }} data-testid="consult-design-pace">
              <b>The film at a glance</b>{' · '}{pace === null ? 'Add scenes and shoot days to see the pace' : `About ${pace} scenes a day`}
            </div>
          </section>
        ) : null}

        {tab === 3 ? (
          <section className="cu-sc" data-testid="consult-design-budget">
            {head(4, 'Budget and timeline', 'A range is enough. We refine it together.')}
            <div className="cu-g2">
              <label><span>Costume budget</span>
                <select value={f.budget} onChange={(e) => set('budget', e.target.value)} data-testid="consult-design-band">
                  {BUDGET_BANDS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select></label>
              <label><span>Exact budget (optional)</span><input value={f.exactBudget} onChange={(e) => set('exactBudget', e.target.value)} placeholder="For example ₹18,00,000" /></label>
              <label><span>Timeline</span>
                <select value={f.timeline} onChange={(e) => set('timeline', e.target.value)}>
                  {choicesOf(def, 'timeline').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select></label>
              <label><span>Shoot start date</span><input type="date" value={f.startOn} onChange={(e) => set('startOn', e.target.value)} /></label>
            </div>
          </section>
        ) : null}

        {tab === 4 ? (
          <section className="cu-sc" data-testid="consult-design-scope">
            {head(5, 'What do you need from us', 'Choose design only, or design with manufacturing.')}
            <div className="cu-sc2">
              <button type="button" className={f.scope === 'design' ? 'on' : ''} aria-pressed={f.scope === 'design'} data-testid="consult-scope" data-scope="design"
                onClick={() => set('scope', 'design')}><b>Design only</b><small>Sketches, boards and fit sheets. You make the garments.</small></button>
              <button type="button" className={f.scope === 'make' ? 'on' : ''} aria-pressed={f.scope === 'make'} data-testid="consult-scope" data-scope="make"
                onClick={() => set('scope', 'make')}><b>Design and manufacture</b><small>We design, then make and deliver. You track every step on your dashboard.</small></button>
            </div>
            {f.scope === 'make' ? (
              <>
                <span className="cu-lb">How you get updates</span>
                <div className="cu-steps">{MAKE_STEPS.map(([b, s]) => <div key={b}><b>{b}</b><small>{s}</small></div>)}</div>
                <span className="cu-lb">Send my updates on</span>
                <div className="cu-ch">
                  <button type="button" className="on" aria-pressed="true" disabled>Email</button>
                  <button type="button" className={f.whatsapp ? 'on' : ''} aria-pressed={f.whatsapp} onClick={() => set('whatsapp', !f.whatsapp)}>WhatsApp</button>
                  <button type="button" className={f.sms ? 'on' : ''} aria-pressed={f.sms} onClick={() => set('sms', !f.sms)}>SMS</button>
                </div>
                {f.whatsapp || f.sms ? <p className="cu-s">Email always goes. WhatsApp and SMS start once the team connects them, and need your phone number.</p> : null}
              </>
            ) : null}
          </section>
        ) : null}

        {tab === 5 ? (
          <section className="cu-sc" data-testid="consult-design-remarks">
            {head(6, 'Your remarks', 'Anything else we should know.')}
            <label><span>Your remarks</span><textarea rows={4} value={f.remarks} onChange={(e) => set('remarks', e.target.value)} placeholder="Special requests, deadlines, people to involve" /></label>
            <div className="cu-g2">
              <label><span>Your name</span><input value={f.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" data-testid="consult-design-name" /></label>
              <label><span>Phone or WhatsApp</span><input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" data-testid="consult-design-phone" /></label>
              <label><span>Email</span><input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" data-testid="consult-design-email" /></label>
            </div>
          </section>
        ) : null}

        {tab === 6 ? (
          <section className="cu-sc" data-testid="consult-design-call">
            {head(7, 'Book a consulting call', 'Pick a time and we will call you.')}
            {meta === null ? <div className="cu-hint">Reading the free times…</div>
              : meta === 'unread' ? <div className="cu-hint" role="alert">The calendar could not be read just now. Send your request, and book the call from Ask us more.</div> : (
                <div className="cu-g">
                  <div>
                    <SlotPicker meta={meta} minutes={30} value={slot} onChange={choose} refresh={refresh} />
                  </div>
                  <div>
                    <span className="cu-lb">Call on</span>
                    <Chips items={meta.modes.map((m) => ({ key: m, label: m }))} chosen={[f.mode]} onPick={(m) => set('mode', m)} testId="consult-design-mode" label="Call on" />
                    <p className="cu-s">{slot.date === null || slot.time === null ? `Pick a date and a time. Calls run ${meta.hoursInWords}.` : `${dayWords(slot.date)}, ${clockWords(slot.time)} IST · ${f.mode} · 30 min`}</p>
                  </div>
                </div>
              )}
            <div className="cu-act">
              <button type="button" className="cu-pri" disabled={busy || sent !== null} onClick={() => { void send(); }} data-testid="consult-design-send">
                {sent === null ? 'Send to CostumeAI dashboard' : 'Sent to the CostumeAI dashboard'}</button>
              <button type="button" className="cu-sec2" disabled={busy || booked !== null} onClick={() => { void book(); }} data-testid="consult-design-book">Book consulting call</button>
              <span>Visible to the admin team only</span>
            </div>
          </section>
        ) : null}

        {problem === null ? null : <p className="cu-er" role="alert" data-testid="consult-design-problem">{problem}</p>}
        {sent === null ? null : (
          <div className="cu-ok" role="status" data-testid="consult-design-sent" data-request={sent}>
            <i aria-hidden="true">✓</i>
            <div>
              <b>Sent to the CostumeAI dashboard. Admin team only</b>
              {booked === null ? <p>We reply to {f.email.trim()}. Book a call on the last step, or follow your request under Consult us.</p> : (
                <>
                  <p data-testid="consult-design-booked" data-call={booked.id}>Call held: {dayWords(booked.date)}, {clockWords(booked.time)} IST · {booked.mode}. We confirm by email within 24 hours.</p>
                  <button type="button" onClick={() => addToCalendar(booked)}>Add to calendar</button>
                </>
              )}
            </div>
          </div>
        )}

        <div className="cu-nav">
          <button type="button" disabled={tab === 0} onClick={() => setTab((t) => t - 1)}>‹ Previous</button>
          <span data-testid="consult-design-step">Step {tab + 1} of {DESIGN_TABS.length} · {DESIGN_TABS[tab]}</span>
          <button type="button" disabled={tab === DESIGN_TABS.length - 1} onClick={() => setTab((t) => t + 1)}>Next ›</button>
        </div>

        <div className="cu-q">
          <h3>Your submissions</h3>
          {mine === null || mine.length === 0 ? <p className="cu-s">None yet.</p> : (
            <div className="cu-log" data-testid="consult-design-log">
              {mine.map((q) => (
                <div key={q.id} data-request={q.id}><b>{q.productionName ?? 'Untitled'}</b><span className="cu-s" style={{ margin: 0 }}>{q.statusLabel}</span></div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
