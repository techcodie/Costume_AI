'use client';

/**
 * EMAIL OUR TEAM, AND ASK FOR A CALL (Update 5, Prompt 7): the two forms that
 * reach the care team, used on Customer care, on the full-page Ask, and inside
 * the floating Costume AI helper (Prompt 10b).
 *
 * The email goes with Reply-To the contact given; the call request goes with a
 * calendar invitation to the team and to the person, marked tentative — the
 * team confirms it and sends the meeting link. Each says where its mail is.
 *
 * Moved here from AskDesk.tsx unchanged, so the helper and Ask can both use them.
 */
import { useState } from 'react';

import { CALL_LENGTHS, CALL_REQUESTED_EVENT, CALL_SLOTS, CALL_TOPICS, callText, emailText, todayInput } from '../lib/ask';
import { MailState } from './MailState';
import { toast } from './Toast';

function copy(text: string): void {
  if (navigator.clipboard === undefined) { toast('This browser would not copy it: select the text instead.'); return; }
  navigator.clipboard.writeText(text).then(
    () => toast('Copied.'),
    () => toast('This browser would not copy it: select the text instead.'),
  );
}

/** Sends a care request; the answer's mail id is what says whether it went. */
async function sendCare(path: 'messages' | 'calls', body: unknown): Promise<{ ok: true; mailId: string; to?: string } | { ok: false; error: string }> {
  try {
    const r = await fetch(`/api/care/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const a = await r.json().catch(() => ({})) as { mailId?: string; to?: string; error?: string };
    return r.ok && typeof a.mailId === 'string' ? { ok: true, mailId: a.mailId, ...(a.to === undefined ? {} : { to: a.to }) } : { ok: false, error: a.error ?? `The studio answered ${r.status}.` };
  } catch {
    return { ok: false, error: 'The studio could not be reached. Nothing was sent.' };
  }
}

/** The email to the care team — sent (Update 5, Prompt 7), Reply-To the contact given, with where it is. Also on Customer care. */
export function EmailForm({ me, page }: { me: { name: string; email: string }; page: string | null }): React.ReactElement {
  const [d, setD] = useState({ subject: '', message: '', name: me.name, contact: me.email });
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [sent, setSent] = useState<{ mailId: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (draft !== null && sent !== null) {
    return (
      <div className="ask__done" data-testid="ask-email-draft">
        <pre className="ask__draft">{draft}</pre>
        <p className="prj__note" data-testid="ask-email-sent">To the care team ({sent.to}), with replies to {d.contact.trim() || me.email}: <MailState mailId={sent.mailId} /></p>
        <div className="ask__chips">
          <button type="button" className="button button--ghost button--sm" onClick={() => copy(draft)}>Copy</button>
          <button type="button" className="button button--ghost button--sm" onClick={() => { setDraft(null); setSent(null); }}>Write another</button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="ask__form"
      noValidate
      data-testid="ask-email-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (d.subject.trim() === '' || d.message.trim() === '') { setProblem('Write a subject and what you would like to say.'); return; }
        setProblem(null);
        setBusy(true);
        void sendCare('messages', { subject: d.subject.trim(), body: d.message.trim(), name: d.name.trim(), contact: d.contact.trim(), page }).then((r) => {
          setBusy(false);
          if (!r.ok) { setProblem(r.error); return; }
          setDraft(emailText({ subject: d.subject.trim(), message: d.message.trim(), name: d.name.trim(), contact: d.contact.trim(), page }));
          setSent({ mailId: r.mailId, to: r.to ?? 'the care team' });
        });
      }}
    >
      <label className="gig__field"><span>Subject</span>
        <input className="phx__input" value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} data-testid="ask-email-subject" /></label>
      <label className="gig__field"><span>What you would like to say</span>
        <textarea className="phx__input" rows={3} value={d.message} onChange={(e) => setD({ ...d, message: e.target.value })} data-testid="ask-email-message" /></label>
      <label className="gig__field"><span>Your name</span>
        <input className="phx__input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></label>
      <label className="gig__field"><span>Phone or email for the reply</span>
        <input className="phx__input" value={d.contact} onChange={(e) => setD({ ...d, contact: e.target.value })} data-testid="ask-email-contact" /></label>
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      <button type="submit" className="button button--primary button--sm" disabled={busy} data-testid="ask-email-write">{busy ? 'Sending…' : 'Send the email'}</button>
    </form>
  );
}

/** A call request — sent to the care team with a calendar invitation, and a copy to you (Update 5, Prompt 7). Also on Customer care. */
export function CallForm({ me, page }: { me: { name: string; email: string }; page: string | null }): React.ReactElement {
  const [today] = useState(() => todayInput(new Date()));
  // His Support panel offers "Pick a 15-minute slot": fifteen is where the length starts.
  const [c, setC] = useState({ date: today, time: '11:30', minutes: 15, topic: CALL_TOPICS[0] ?? '', name: me.name, email: me.email });
  const [problem, setProblem] = useState<string | null>(null);
  const [request, setRequest] = useState<string | null>(null);
  const [mailId, setMailId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (request !== null && mailId !== null) {
    return (
      <div className="ask__done" data-testid="ask-call-request">
        <pre className="ask__draft">{request}</pre>
        <p className="prj__note" data-testid="ask-call-sent">Requested — the team confirms and sends the meeting link. A calendar invitation is on its way to you too. <MailState mailId={mailId} /></p>
        <div className="ask__chips">
          <button type="button" className="button button--ghost button--sm" onClick={() => copy(request)}>Copy</button>
          <button type="button" className="button button--ghost button--sm" onClick={() => { setRequest(null); setMailId(null); }}>Request another</button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="ask__form"
      noValidate
      data-testid="ask-call-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (c.date === '' || c.date < today) { setProblem('Choose today or a later day.'); return; }
        if (c.time === '') { setProblem('Choose a time.'); return; }
        if (c.name.trim() === '') { setProblem('Write the name to put on the request.'); return; }
        setProblem(null);
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        setBusy(true);
        void sendCare('calls', { topic: c.topic, date: c.date, time: c.time, minutes: c.minutes, timeZone, name: c.name.trim(), email: c.email.trim(), page }).then((r) => {
          setBusy(false);
          if (!r.ok) { setProblem(r.error); return; }
          setMailId(r.mailId);
          window.dispatchEvent(new Event(CALL_REQUESTED_EVENT));
          setRequest(callText({ topic: c.topic, date: c.date, time: c.time, minutes: c.minutes, timeZone, name: c.name.trim(), email: c.email.trim(), page }));
        });
      }}
    >
      <label className="gig__field"><span>Day</span>
        <input id="care-call-day" className="phx__input" type="date" min={today} value={c.date} onChange={(e) => setC({ ...c, date: e.target.value })} data-testid="ask-call-date" /></label>
      <div className="gig__field"><span>Time</span>
        <div className="ask__slots">
          {CALL_SLOTS.map((s) => (
            <button key={s} type="button" className={`ask__chip${c.time === s ? ' is-on' : ''}`} aria-pressed={c.time === s} onClick={() => setC({ ...c, time: s })} data-testid="ask-call-slot">{s}</button>
          ))}
          <input className="phx__input" type="time" aria-label="Another time" value={c.time} onChange={(e) => setC({ ...c, time: e.target.value })} data-testid="ask-call-time" />
        </div>
      </div>
      <label className="gig__field"><span>How long</span>
        <select className="phx__input" value={c.minutes} onChange={(e) => setC({ ...c, minutes: Number(e.target.value) })} data-testid="ask-call-length">
          {CALL_LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select></label>
      <label className="gig__field"><span>About</span>
        <select className="phx__input" value={c.topic} onChange={(e) => setC({ ...c, topic: e.target.value })} data-testid="ask-call-topic">
          {CALL_TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select></label>
      <label className="gig__field"><span>Your name</span>
        <input className="phx__input" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} data-testid="ask-call-name" /></label>
      <label className="gig__field"><span>Your email</span>
        <input className="phx__input" type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></label>
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      <button type="submit" className="button button--primary button--sm" disabled={busy} data-testid="ask-call-write">{busy ? 'Sending…' : 'Request the call'}</button>
    </form>
  );
}
