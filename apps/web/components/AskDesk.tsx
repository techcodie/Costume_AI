'use client';

/**
 * ASK COSTUME AI, FULL PAGE (preview36's "Costume AI" helper): the same
 * conversation as the floating helper on every page (Update 5, Prompt 10b),
 * with room to read it. Answers come from `POST /v1/ask` — Claude Haiku 5.5,
 * answering only from the app's own guides — and each says which model wrote
 * it; a question the guides do not cover is offered the team instead.
 *
 * "Email our team" and "Schedule a call" are sent to the care team (Update 5,
 * Prompt 7: components/CareForms.tsx). Voice typing is the browser's own (the
 * Web Speech API); reading answers aloud is the app's one Speaker
 * (lib/useReadAloud.ts), with a line saying whose voice it is. Both are offered
 * where the browser has them. Nothing asked here is kept.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { guideFor } from '../lib/ask';
import { useFeatures } from '../lib/features';
import { CLIP_NOTE, clipEarAvailable, clipTyping, EAR_NOTHING } from '../lib/clip-ear';
import { VOICE_NOTE, heard, hearingProblem, recognitionCtor, type Recognition } from '../lib/speech';
import { useAskTurns } from '../lib/use-ask';
import { useReadAloud } from '../lib/useReadAloud';
import { useServerVoice } from '../lib/useServerVoice';
import { BROWSER_VOICE_NOTE, voiceByLine } from '../lib/voice';
import { AskTurnView } from './AskConversation';

export function AskDesk({ from, me }: {
  /** The page key Ask was opened from, or null. */
  from: string | null;
  me: { name: string; email: string };
}): React.ReactElement {
  const page = from === null ? null : guideFor(from);
  const [question, setQuestion] = useState('');
  const [canListen, setCanListen] = useState(false);
  const [byClip, setByClip] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const [aloud, setAloud] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const aloudRef = useRef(aloud);
  aloudRef.current = aloud;

  /* The natural voice (feature.aiVoice, off to start), for the signed-in person this is drawn for. */
  const features = useFeatures();
  const serverVoice = features.aiVoice === true;
  /* Whose voice it is, as the server names it, and the pieces it takes. */
  const serverService = useServerVoice(serverVoice);
  const reader = useReadAloud(serverVoice, serverService.pieceChars);
  const { turns, ask } = useAskTurns(page?.key ?? null, (text) => {
    if (aloudRef.current) reader.speak(text);
  });

  /* Where the browser has no recogniser (Firefox, some Safari), the words are recorded and turned into words by the
     app (lib/clip-ear.ts): a second tap sends them. */
  const clip = useRef(clipTyping(setListening));
  useEffect(() => {
    setCanListen(recognitionCtor() !== null || clipEarAvailable());
    setByClip(recognitionCtor() === null && clipEarAvailable());
    setCanSpeak('speechSynthesis' in window);
    const typing = clip.current;
    return () => { rec.current?.stop(); typing.dispose(); };
  }, []);

  const send = (said: string): void => { ask(said); setQuestion(''); };

  const listen = (): void => {
    const Ctor = recognitionCtor();
    if (Ctor === null) {
      if (!clipEarAvailable()) { setVoiceProblem('Voice typing is not available in this browser.'); return; }
      setVoiceProblem(null);
      clip.current.toggle((r) => {
        if (r.kind === 'heard') send(r.text);
        else setVoiceProblem(r.kind === 'failed' ? r.problem : EAR_NOTHING);
      });
      return;
    }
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

  const chips = [...(page === null ? [] : ['How do I use this page?']), 'Email our team', 'Schedule a call', 'What is new in the app?'];

  return (
    <div className="ask" data-testid="ask">
      <p className="ask__intro" data-testid="ask-intro">
        Ask how to do something here. Answers come only from the app&rsquo;s own guides — each page&rsquo;s Help, the list of pages and
        what is new — and each says which model wrote it. When the guides do not cover a question, our team can help.
      </p>
      {page === null ? null : (
        <p className="know__hint" data-testid="ask-from">You came from <Link href={page.href}>{page.name}</Link>.</p>
      )}

      {turns.length === 0 ? null : (
        <ol className="ask__turns" data-testid="ask-turns">
          {turns.map((t) => <AskTurnView key={t.id} turn={t} me={me} pageName={page?.name ?? null} onAsk={send} />)}
        </ol>
      )}

      <div className="ask__chips" data-testid="ask-chips">
        {chips.map((c) => (
          <button key={c} type="button" className="ask__chip" onClick={() => send(c)} data-testid="ask-chip">{c}</button>
        ))}
      </div>
      <div className="ask__box">
        <input
          className="phx__input ask__input"
          aria-label="Your question"
          placeholder="How do I raise a purchase order?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send(question); } }}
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
        <button type="button" className="button button--primary" disabled={question.trim() === ''} onClick={() => send(question)} data-testid="ask-send">Ask</button>
      </div>
      <p className="know__hint" data-testid="ask-voice-note">
        {canListen
          ? (byClip ? CLIP_NOTE : VOICE_NOTE)
          : 'Voice typing is not available in this browser.'}
        {voiceProblem === null ? null : <> <span role="alert" data-testid="ask-voice-problem">{voiceProblem}</span></>}
        {/* Why the voice reading answers changed or stopped: a live region from the start, empty until needed. */}
        <span role="status" data-testid="ask-voice-fallback">{reader.note === null ? null : ` ${reader.note}`}</span>
      </p>
      <label className="ask__aloud">
        <input type="checkbox" checked={aloud} disabled={!canSpeak}
          onChange={(e) => { setAloud(e.target.checked); if (e.target.checked) reader.unlock(); else reader.stop(); }} data-testid="ask-aloud" />
        Read answers aloud{canSpeak ? '' : ' (not available in this browser)'}
      </label>
      {aloud ? <p className="know__hint" data-testid="ask-voice" data-voice={serverVoice ? serverService.service.toLowerCase() : 'browser'}>{serverVoice ? voiceByLine(serverService.service) : BROWSER_VOICE_NOTE}</p> : null}
    </div>
  );
}
