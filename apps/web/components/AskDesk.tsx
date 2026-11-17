'use client';

/**
 * ASK COSTUME AI (preview36's "Costume AI" helper), as far as it can go
 * without an AI: a question answered from the app's own page guides, by its
 * words (lib/ask.ts), with a link to each page found. The page says no AI
 * wrote the answers (D13).
 *
 * "Email our team" and "Book a call" draft the whole message and say it was
 * not sent: where it goes is not decided yet (D19). The design also made a
 * calendar file for the call; a calendar entry for a call nobody has been
 * asked about would look booked, so it is not made.
 *
 * Voice typing and reading answers aloud are the browser's own (the Web
 * Speech API), offered where the browser has them. The design's nudge on
 * every page is not built: the helper is reached from Help and from each
 * page's guide. Nothing asked here is kept.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import {
  CALL_LENGTHS, CALL_SLOTS, CALL_TOPICS, callText, emailText, guideAnswers, guideFor, intentOf, todayInput,
  type GuideAnswer,
} from '../lib/ask';
import { newId } from '../lib/preview-store';
import { toast } from './Preview';

type Reply =
  | { kind: 'guides'; answers: GuideAnswer[] }
  | { kind: 'none' }
  | { kind: 'email' }
  | { kind: 'call' };
interface Turn { id: string; asked: string; reply: Reply }

/** The Web Speech API's recogniser, as much of it as this page uses: no DOM typing ships for it. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function replyText(r: Reply): string {
  if (r.kind === 'guides') return r.answers.map((a) => `${a.name}. ${a.help.purpose} ${a.help.steps.join(' ')}`).join(' ');
  if (r.kind === 'none') return 'No page guide holds those words. You can email our team or book a call.';
  if (r.kind === 'email') return 'Write your email below.';
  return 'Choose a day and a time below.';
}

function copy(text: string): void {
  if (navigator.clipboard === undefined) { toast('This browser would not copy it: select the text instead.'); return; }
  navigator.clipboard.writeText(text).then(
    () => toast('Copied.'),
    () => toast('This browser would not copy it: select the text instead.'),
  );
}

export function AskDesk({ from, me }: {
  /** The page key Ask was opened from, or null. */
  from: string | null;
  me: { name: string; email: string };
}): React.ReactElement {
  const page = from === null ? null : guideFor(from);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const [aloud, setAloud] = useState(false);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => {
    setCanListen(recognitionCtor() !== null);
    setCanSpeak('speechSynthesis' in window);
    return () => { rec.current?.stop(); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, []);

  const ask = (said: string): void => {
    const asked = said.trim();
    if (asked === '') return;
    const intent = intentOf(asked);
    let reply: Reply;
    if (intent === 'email') reply = { kind: 'email' };
    else if (intent === 'call') reply = { kind: 'call' };
    else if (intent === 'this-page' && page !== null) reply = { kind: 'guides', answers: [page] };
    else {
      const answers = guideAnswers(asked);
      reply = answers.length === 0 ? { kind: 'none' } : { kind: 'guides', answers };
    }
    setTurns((t) => [...t, { id: newId(), asked, reply }]);
    setQuestion('');
    if (aloud && canSpeak) {
      const u = new SpeechSynthesisUtterance(replyText(reply));
      u.lang = 'en-IN';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    }
  };

  const listen = (): void => {
    const Ctor = recognitionCtor();
    if (Ctor === null) { setVoiceProblem('Voice typing is not available in this browser.'); return; }
    if (rec.current !== null) { rec.current.stop(); return; }
    const r = new Ctor();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.onresult = (e) => { ask(e.results[0]?.[0]?.transcript ?? ''); };
    r.onerror = (e) => {
      setVoiceProblem(e.error === 'not-allowed' ? 'This site is not allowed to use the microphone.' : `Your browser could not hear you (${e.error}).`);
    };
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    setVoiceProblem(null);
    setListening(true);
    r.start();
  };

  const chips = [...(page === null ? [] : ['How do I use this page?']), 'Email our team', 'Book a call'];

  return (
    <div className="ask" data-testid="ask">
      <p className="ask__intro" data-testid="ask-intro">
        Ask how to do something here. Answers come from the app&rsquo;s own page guides, the words of each page&rsquo;s Help, matched to yours.
        No AI is connected yet.
      </p>
      {page === null ? null : (
        <p className="know__hint" data-testid="ask-from">You came from <Link href={page.href}>{page.name}</Link>.</p>
      )}

      {turns.length === 0 ? null : (
        <ol className="ask__turns" data-testid="ask-turns">
          {turns.map((t) => (
            <li key={t.id} className="ask__turn" data-testid="ask-turn" data-turn={t.id}>
              <p className="ask__asked">{t.asked}</p>
              <div className="ask__reply">
                {t.reply.kind === 'guides' ? <Guides answers={t.reply.answers} /> : null}
                {t.reply.kind === 'none' ? (
                  <div data-testid="ask-none">
                    <p>No page guide holds those words. Our team can help:</p>
                    <div className="ask__chips">
                      <button type="button" className="ask__chip" onClick={() => ask('Email our team')}>Email our team</button>
                      <button type="button" className="ask__chip" onClick={() => ask('Book a call')}>Book a call</button>
                    </div>
                  </div>
                ) : null}
                {t.reply.kind === 'email' ? <EmailForm me={me} page={page?.name ?? null} /> : null}
                {t.reply.kind === 'call' ? <CallForm me={me} page={page?.name ?? null} /> : null}
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="ask__chips" data-testid="ask-chips">
        {chips.map((c) => (
          <button key={c} type="button" className="ask__chip" onClick={() => ask(c)} data-testid="ask-chip">{c}</button>
        ))}
      </div>
      <div className="ask__box">
        <input
          className="phx__input ask__input"
          aria-label="Your question"
          placeholder="How do I raise a purchase order?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ask(question); } }}
          data-testid="ask-question"
        />
        <button
          type="button"
          className={`button button--ghost ask__mic${listening ? ' is-listening' : ''}`}
          aria-pressed={listening}
          disabled={!canListen}
          onClick={listen}
          data-testid="ask-mic"
        >
          {listening ? 'Listening… tap to stop' : 'Speak'}
        </button>
        <button type="button" className="button button--primary" disabled={question.trim() === ''} onClick={() => ask(question)} data-testid="ask-send">Ask</button>
      </div>
      <p className="know__hint" data-testid="ask-voice-note">
        {canListen
          ? 'Voice typing is your browser’s own: Chrome and Edge send the sound to their speech service to turn it into words.'
          : 'Voice typing is not available in this browser.'}
        {voiceProblem === null ? null : <> <span role="alert" data-testid="ask-voice-problem">{voiceProblem}</span></>}
      </p>
      <label className="ask__aloud">
        <input type="checkbox" checked={aloud} disabled={!canSpeak} onChange={(e) => { setAloud(e.target.checked); if (!e.target.checked && canSpeak) window.speechSynthesis.cancel(); }} data-testid="ask-aloud" />
        Read answers aloud{canSpeak ? '' : ' (not available in this browser)'}
      </label>
    </div>
  );
}

function Guides({ answers }: { answers: GuideAnswer[] }): React.ReactElement {
  return (
    <div className="ask__guides">
      {answers.map((a) => (
        <article key={a.key} className="ask__guide" data-testid="ask-guide" data-guide={a.key}>
          <b>{a.name}</b>
          <p>{a.help.purpose}</p>
          <ol className="ask__steps">{a.help.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <Link href={a.href} data-testid="ask-guide-go">Take me there →</Link>
        </article>
      ))}
      <small className="know__hint" data-testid="ask-no-ai">From the app&rsquo;s page guides, by the words of your question. No AI wrote this.</small>
    </div>
  );
}

function EmailForm({ me, page }: { me: { name: string; email: string }; page: string | null }): React.ReactElement {
  const [d, setD] = useState({ subject: '', message: '', name: me.name, contact: me.email });
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null) {
    return (
      <div className="ask__done" data-testid="ask-email-draft">
        <pre className="ask__draft">{draft}</pre>
        <p className="prj__note" data-testid="ask-email-not-sent">Not connected yet: this was not sent, and where it goes is still to be decided (D19). Copy it to send it yourself.</p>
        <div className="ask__chips">
          <button type="button" className="button button--ghost button--sm" onClick={() => copy(draft)}>Copy</button>
          <button type="button" className="button button--ghost button--sm" onClick={() => setDraft(null)}>Change it</button>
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
        setDraft(emailText({ subject: d.subject.trim(), message: d.message.trim(), name: d.name.trim(), contact: d.contact.trim(), page }));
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
      <button type="submit" className="button button--primary button--sm" data-testid="ask-email-write">Write the email</button>
    </form>
  );
}

function CallForm({ me, page }: { me: { name: string; email: string }; page: string | null }): React.ReactElement {
  const [today] = useState(() => todayInput(new Date()));
  const [c, setC] = useState({ date: today, time: '11:30', minutes: 30, topic: CALL_TOPICS[0] ?? '', name: me.name, email: me.email });
  const [problem, setProblem] = useState<string | null>(null);
  const [request, setRequest] = useState<string | null>(null);
  if (request !== null) {
    return (
      <div className="ask__done" data-testid="ask-call-request">
        <pre className="ask__draft">{request}</pre>
        <p className="prj__note" data-testid="ask-call-not-sent">Not connected yet: the request was not sent and no call was booked (D19). Copy it to send it yourself.</p>
        <div className="ask__chips">
          <button type="button" className="button button--ghost button--sm" onClick={() => copy(request)}>Copy</button>
          <button type="button" className="button button--ghost button--sm" onClick={() => setRequest(null)}>Change it</button>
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
        setRequest(callText({
          topic: c.topic, date: c.date, time: c.time, minutes: c.minutes,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          name: c.name.trim(), email: c.email.trim(), page,
        }));
      }}
    >
      <label className="gig__field"><span>Day</span>
        <input className="phx__input" type="date" min={today} value={c.date} onChange={(e) => setC({ ...c, date: e.target.value })} data-testid="ask-call-date" /></label>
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
      <button type="submit" className="button button--primary button--sm" data-testid="ask-call-write">Write the request</button>
    </form>
  );
}
