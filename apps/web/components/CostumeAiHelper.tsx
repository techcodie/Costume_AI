'use client';

/**
 * THE FLOATING COSTUME AI HELPER (preview36: `#aiWrap`, `aiToggle`, `aiReply`,
 * `aiOnSection`) — Update 5, Prompt 10b. Bottom right of every signed-in page
 * that has the page chrome (print routes have none, and so no helper).
 *
 * It answers questions about the page you are on, writes an email to the team
 * and asks for a call — the same conversation as the full `/ask` page
 * (`lib/use-ask.ts`), answered by `POST /v1/ask` from the app's own guides only,
 * each answer labelled with the model that wrote it.
 *
 * VOICE: the browser's speech recogniser for the microphone (with the note
 * saying where the sound goes), and the app's one Speaker for reading answers
 * aloud (lib/useReadAloud.ts, lib/speaker.ts) — the most natural voice the
 * browser has, and a line beside the button saying whose voice it is.
 *
 * THE NUDGE: the first time a person opens a section, a tip for seven seconds.
 * Sections already shown are kept per person (`ask.seen`), so it is shown once
 * and never twice, and anyone can turn it off here or on their account
 * (`ask.nudges`). None under `prefers-reduced-motion`. None on Scene Studio:
 * that screen is Ritik's, and rather than change it to say when a script is
 * loading, the helper never nudges there (its button is still there).
 */
import { useEffect, useRef, useState } from 'react';

import { HELPER_ASK_EVENT } from '../lib/actions';
import { useFeatures } from '../lib/features';
import { VOICE_NOTE, heard, hearingProblem, recognitionCtor, type Recognition } from '../lib/speech';
import { useAskTurns } from '../lib/use-ask';
import { usePreference } from '../lib/use-knowledge';
import { useReadAloud } from '../lib/useReadAloud';
import { useServerVoice } from '../lib/useServerVoice';
import { BROWSER_VOICE_NOTE, voiceByLine } from '../lib/voice';
import { AskTurnView } from './AskConversation';
import { FluentIcon } from './FluentIcon';

/** The HTML's `caSuggest`. */
const CHIPS = ['How do I use this page?', 'Email our team', 'Schedule a call', 'What is new in the app?'] as const;
export const NUDGES_PREFERENCE = 'ask.nudges';
export const SEEN_PREFERENCE = 'ask.seen';
const NUDGE_MS = 7_000;

export function CostumeAiHelper({ page, pageName, section, nudgeable, firstName, me }: {
  /** The page key, sent with every question. */
  page: string;
  /** What the panel's header says you are on. */
  pageName: string;
  /** The section a nudge is remembered by (the sidebar item the page lights). */
  section: string;
  /** False where a nudge must never show (Scene Studio). */
  nudgeable: boolean;
  firstName: string | null;
  me: { name: string; email: string };
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const [aloud, setAloud] = useState(false);
  const [nudge, setNudge] = useState(false);
  /** What was decided about this page's tip, on the root as `data-nudge`, so a test waits for the decision rather than for nothing. */
  const [nudgeState, setNudgeState] = useState<'pending' | 'shown' | 'seen' | 'off' | 'not-here' | 'reduced-motion'>('pending');
  const rec = useRef<Recognition | null>(null);
  const aloudRef = useRef(aloud);
  aloudRef.current = aloud;
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLLIElement>(null);

  const nudges = usePreference<boolean>(NUDGES_PREFERENCE, true);
  const seen = usePreference<string[]>(SEEN_PREFERENCE, []);
  const decided = useRef(false);

  /* The natural voice (feature.aiVoice, off to start), for the signed-in person this is drawn for. */
  const features = useFeatures();
  const serverVoice = features.aiVoice === true;
  /* Whose voice it is, OpenAI's or another service's such as Groq's, and the pieces it takes. */
  const serverService = useServerVoice(serverVoice);
  const reader = useReadAloud(serverVoice, serverService.pieceChars);
  const { turns, ask } = useAskTurns(page, (text) => {
    if (aloudRef.current) reader.speak(text);
  });

  useEffect(() => {
    setCanListen(recognitionCtor() !== null);
    setCanSpeak('speechSynthesis' in window);
    return () => { rec.current?.stop(); };
  }, []);

  // Decide the nudge once, when both preferences have been read.
  useEffect(() => {
    if (decided.current || nudges.state !== 'ready' || seen.state !== 'ready') return;
    decided.current = true;
    if (!nudgeable) { setNudgeState('not-here'); return; }
    if (nudges.value === false) { setNudgeState('off'); return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setNudgeState('reduced-motion'); return; }
    const already = Array.isArray(seen.value) ? seen.value.filter((s): s is string => typeof s === 'string') : [];
    if (already.includes(section)) { setNudgeState('seen'); return; }
    void seen.save([...already, section]);
    setNudgeState('shown');
    setNudge(true);
  }, [nudges.state, nudges.value, seen, section, nudgeable]);

  useEffect(() => {
    if (!nudge) return undefined;
    const t = setTimeout(() => setNudge(false), NUDGE_MS);
    return () => clearTimeout(t);
  }, [nudge]);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [turns]);

  /* Update 5, Prompt 15c: ⌘K's "Book a call" and "Email our team" open this
     panel on that question — the same two chips, started from the palette. */
  useEffect(() => {
    const onAsk = (e: Event): void => {
      const question = (e as CustomEvent<{ question?: unknown }>).detail?.question;
      if (typeof question !== 'string' || question.trim() === '') return;
      setOpen(true);
      ask(question);
    };
    window.addEventListener(HELPER_ASK_EVENT, onAsk);
    return () => window.removeEventListener(HELPER_ASK_EVENT, onAsk);
  }, [ask]);

  const send = (said: string): void => { ask(said); setQuestion(''); };

  const listen = (): void => {
    const Ctor = recognitionCtor();
    if (Ctor === null) { setVoiceProblem('Voice typing is not available in this browser.'); return; }
    if (rec.current !== null) { rec.current.stop(); return; }
    const r = new Ctor();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.onresult = (e) => { send(heard(e)); };
    r.onerror = (e) => { setVoiceProblem(hearingProblem(e.error)); };
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    setVoiceProblem(null);
    setListening(true);
    r.start();
  };

  return (
    <div className="caih" data-testid="ai-helper-root" data-nudge={nudgeState}>
      {nudge && !open ? (
        <div className="caih__nudge" role="status" data-testid="ai-helper-nudge" data-section={section}>
          {/* preview36's tip (`#aiNudge`): the page on its own line, its sentence, and "Ask ✦", which opens the helper. */}
          <b className="caih__nudge-page">{pageName}</b>
          Need a hand? Ask me, or I can email / schedule a call with our team.{' '}
          <button type="button" className="caih__nudge-ask" onClick={() => { setOpen(true); setNudge(false); }} data-testid="ai-helper-nudge-ask">Ask ✦</button>
          <button type="button" className="caih__x" aria-label="Close the tip" onClick={() => setNudge(false)}>×</button>
        </div>
      ) : null}
      {open ? (
        <section className="caih__panel" role="dialog" aria-modal="false" aria-labelledby="caih-title" data-testid="ai-helper">
          <header className="caih__head">
            <h2 id="caih-title" className="caih__title">✦ Costume AI <span data-testid="ai-helper-on">· You&rsquo;re on: {pageName}</span></h2>
            <button type="button" className={`caih__icon${aloud ? ' is-on' : ''}`} aria-pressed={aloud} disabled={!canSpeak}
              aria-label={canSpeak ? 'Read answers aloud' : 'Reading aloud is not available in this browser'}
              onClick={() => { const next = !aloud; setAloud(next); if (next) reader.unlock(); else reader.stop(); }} data-testid="ai-helper-aloud">🔊</button>
            <button type="button" className="caih__icon" aria-label="Close Costume AI" onClick={() => setOpen(false)} data-testid="ai-helper-close">×</button>
          </header>
          <ol className="caih__body ask__turns" aria-live="polite">
            <li className="caih__hello" data-testid="ai-helper-hello">
              Hi{firstName === null ? '' : ` ${firstName}`}! I&rsquo;m <b>Costume AI</b>. I can answer questions about whatever page you&rsquo;re on, write an email to our team, or help you set up a call.
            </li>
            {turns.map((t) => <AskTurnView key={t.id} turn={t} me={me} pageName={pageName} onAsk={send} />)}
            <li ref={end} aria-hidden="true" className="caih__end" />
          </ol>
          <div className="ask__chips caih__chips" data-testid="ai-helper-chips">
            {CHIPS.map((c) => <button key={c} type="button" className="ask__chip" onClick={() => send(c)} data-testid="ai-helper-chip">{c}</button>)}
          </div>
          <form className="caih__bar" onSubmit={(e) => { e.preventDefault(); send(question); }}>
            <input ref={input} className="phx__input" aria-label="Ask Costume AI" placeholder="Ask about this page…" value={question}
              onChange={(e) => setQuestion(e.target.value)} data-testid="ai-helper-input" />
            <button type="button" className={`caih__icon${listening ? ' is-on' : ''}`} aria-pressed={listening} disabled={!canListen}
              aria-label={listening ? 'Listening — tap to stop' : 'Say it'} onClick={listen} data-testid="ai-helper-mic">🎙</button>
            <button type="submit" className="button button--primary button--sm" disabled={question.trim() === ''} data-testid="ai-helper-send">Ask</button>
          </form>
          <p className="know__hint caih__note">
            {canListen ? VOICE_NOTE : 'Voice typing is not available in this browser.'}
            {voiceProblem === null ? null : <> <span role="alert">{voiceProblem}</span></>}
            {/* Why the voice reading answers changed or stopped: a live region from the start, empty until needed. */}
            <span role="status" data-testid="ai-helper-voice-note">{reader.note === null ? null : ` ${reader.note}`}</span>
          </p>
          {aloud ? <p className="know__hint caih__note" data-testid="ai-helper-voice" data-voice={serverVoice ? serverService.service.toLowerCase() : 'browser'}>{serverVoice ? voiceByLine(serverService.service) : BROWSER_VOICE_NOTE}</p> : null}
          <label className="caih__nudges">
            <input type="checkbox" checked={nudges.value !== false} disabled={nudges.state !== 'ready'}
              onChange={(e) => { void nudges.save(e.target.checked); }} data-testid="ai-helper-nudges" />
            Show a tip the first time I open a section
          </label>
        </section>
      ) : null}
      {/* Below 700px it shrinks to its ✦ (Update 5, Prompt 17.5): the label is then visually
          hidden, not removed, so the name stays "Costume AI", the same words as its tooltip. */}
      <button type="button" className="caih__fab" title="Costume AI help" aria-expanded={open} onClick={() => { setOpen(!open); setNudge(false); }} data-testid="ai-helper-toggle">
        {/* preview36's `#aiBtn`: the dress in a white disc, its words, the microphone in a soft disc — drawn as Fluent icons. */}
        <span className="caih__fab-mark" aria-hidden="true"><FluentIcon name="dress" size={20} /></span>
        <span className="caih__fab-label">Costume AI help</span>
        <span className="caih__fab-mic" aria-hidden="true"><FluentIcon name="studio-microphone" size={14} /></span>
      </button>
    </div>
  );
}
