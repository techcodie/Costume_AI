'use client';

/**
 * The teacher's "Ask Costume AI" corner (his `CHAT`), answering with the
 * app's own helper: the same questions, the same guides, the same email and
 * call forms as Ask (lib/use-ask.ts). His chips are asked as questions; his
 * phone and WhatsApp buttons use the studio's care number, and are not drawn
 * until one is set (Platform settings → Customer care).
 */
import { useEffect, useRef, useState } from 'react';

import { HELPER_ASK_EVENT } from '../../lib/actions';
import type { CareContacts } from '../../lib/care';
import { heard, hearingProblem, recognitionCtor, type Recognition } from '../../lib/speech';
import { useAskTurns } from '../../lib/use-ask';
import type { StudioIconName } from '../../lib/studio-icons';
import { AskTurnView } from '../AskConversation';
import { StudioIcon, WhatsAppIcon } from './StudioIcon';

/* His `CHIPS`, asked of the helper word for word. */
const CHIPS: readonly [string, StudioIconName][] = [['Pricing & credits', 'calc'], ['Image generation', 'image'], ['Closet & looks', 'shirt'], ['Team & storage', 'users'], ['Find a tailor', 'send'], ['Book a demo', 'cal']];

/** Opens the corner from anywhere — his Support panel's "Chat with us". */
export const STUDIO_CHAT_EVENT = 'studio:chat';

export function StudioChat({ page, pageName, me, care }: {
  page: string;
  pageName: string;
  me: { name: string; email: string };
  care: CareContacts | null;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  /* README rule 7: the corner's button waits for React, so an early click is never swallowed. */
  const [hydrated, setHydrated] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const msgs = useRef<HTMLDivElement>(null);
  const { turns, ask } = useAskTurns(page);

  useEffect(() => { setHydrated(true); return () => { rec.current?.stop(); }; }, []);
  useEffect(() => { if (open) { const t = setTimeout(() => input.current?.focus({ preventScroll: true }), 50); return () => clearTimeout(t); } return undefined; }, [open]);
  useEffect(() => { const m = msgs.current; if (m !== null) m.scrollTop = m.scrollHeight; }, [turns]);
  useEffect(() => {
    const onAsk = (e: Event): void => {
      const q = (e as CustomEvent<{ question?: unknown }>).detail?.question;
      if (typeof q !== 'string' || q.trim() === '') return;
      setOpen(true);
      ask(q);
    };
    const onOpen = (): void => setOpen(true);
    window.addEventListener(HELPER_ASK_EVENT, onAsk);
    window.addEventListener(STUDIO_CHAT_EVENT, onOpen);
    return () => { window.removeEventListener(HELPER_ASK_EVENT, onAsk); window.removeEventListener(STUDIO_CHAT_EVENT, onOpen); };
  }, [ask]);

  const send = (said: string): void => { if (said.trim() === '') return; ask(said); setQuestion(''); };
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
  const typing = question.trim() !== '';
  const phone = care?.phone ?? null;

  return (
    <div className={`sv-chat sv-own${open ? ' sv-open' : ''}`} data-chat="" data-testid="ai-helper-root">
      <div className="sv-cwin" role="dialog" aria-label="Costume AI" aria-hidden={!open} data-testid={open ? 'ai-helper' : undefined}>
        <div className="sv-cw-top">
          <span className="sv-av"><StudioIcon n="spark" s={18} sw={1.8} /></span>
          <div>
            <b>Costume AI</b>
            {phone === null ? null : <a className="sv-cph" href={`tel:${phone.replace(/\s+/g, '')}`} data-nophone=""><StudioIcon n="phone" s={11} sw={2} /> {phone}</a>}
          </div>
          {phone === null ? null : (
            <a className="sv-wa" href={`https://wa.me/${phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" title="Chat on WhatsApp"><WhatsAppIcon s={17} /></a>
          )}
          <span className="sv-gtm"><StudioIcon n="spark" s={12} sw={2} /> Assistant</span>
          <button type="button" className="sv-mn" data-cmin="" title="Minimise" aria-label="Close Costume AI" onClick={() => setOpen(false)} data-testid="ai-helper-close">
            <StudioIcon n="close" s={14} sw={2} />
          </button>
        </div>
        <div className={`sv-cw-body${turns.length > 0 ? ' sv-has' : ''}`} data-cb="">
          <div className="sv-cw-hero" data-testid="ai-helper-hello">
            <small>TURN IDEAS INTO LOOKS</small>
            <h2>How can I help <em>you</em> today?</h2>
          </div>
          <div ref={msgs} className="sv-cmsgs" data-cm="" aria-live="polite">
            {turns.length === 0 ? null : (
              <div className="sv-cm sv-bot">Hi{me.name === '' ? '' : ` ${me.name.split(/\s+/)[0] ?? ''}`}, I am Costume AI. Ask me about this page, or I can email our team or set up a call.</div>
            )}
            {turns.map((t) => (
              <AskTurnView key={t.id} turn={t} me={me} pageName={pageName} onAsk={send}
                classes={{ turn: 'sv-turn', asked: 'sv-cm sv-me', reply: t.reply.kind === 'thinking' ? 'sv-cm sv-bot sv-rich sv-typing' : 'sv-cm sv-bot sv-rich' }} />
            ))}
          </div>
          <div className="sv-cchips" data-cc="" data-testid="ai-helper-chips">
            {open ? CHIPS.map(([c, i]) => (
              <button key={c} type="button" onClick={() => send(c)} data-testid="ai-helper-chip"><StudioIcon n={i} s={16} />{c}</button>
            )) : null}
          </div>
        </div>
        {voiceProblem === null ? null : <p className="sv-cvp" role="alert">{voiceProblem}</p>}
        <form className={`sv-cin${typing ? ' sv-typing' : ''}`} data-cin="" onSubmit={(e) => { e.preventDefault(); send(question); }}>
          <button type="button" className="sv-ca" title="Attach" data-act="Attach" aria-label="Attach" disabled><StudioIcon n="plus" s={17} sw={2} /></button>
          <input ref={input} placeholder="Ask Costume AI anything…" data-ci="" aria-label="Ask Costume AI" value={question}
            onChange={(e) => setQuestion(e.target.value)} data-testid="ai-helper-input" />
          {typing ? (
            <button type="submit" className="sv-cs" data-csend="" title="Send" aria-label="Send" data-testid="ai-helper-send">
              <span className="sv-i-mic"><StudioIcon n="mic" s={17} /></span><span className="sv-i-send"><StudioIcon n="send" s={16} /></span>
            </button>
          ) : (
            <button type="button" className="sv-cs" data-csend="" title={listening ? 'Listening — tap to stop' : 'Say it'} aria-pressed={listening}
              aria-label={listening ? 'Listening — tap to stop' : 'Say it'} onClick={listen} data-testid="ai-helper-mic">
              <span className="sv-i-mic"><StudioIcon n="mic" s={17} /></span><span className="sv-i-send"><StudioIcon n="send" s={16} /></span>
            </button>
          )}
        </form>
      </div>
      <button type="button" className="sv-clau" data-copen="" aria-expanded={open} disabled={!hydrated} onClick={() => setOpen(!open)} data-testid="ai-helper-toggle">
        <span className="sv-pulse" />
        <span className="sv-av"><StudioIcon n="spark" s={18} sw={1.8} /></span>
        <span><b>Ask Costume AI</b><small>Online · replies instantly</small></span>
      </button>
    </div>
  );
}
