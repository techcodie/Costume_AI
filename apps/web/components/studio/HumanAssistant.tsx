'use client';

/**
 * THE HUMAN ASSISTANT IN THE CHAT CORNER — the client's assistant v2, tab 08 (22 December 2026), drawn as his file
 * draws her: a "Human assistant" button under the question box, and a panel at the bottom of the chat with her round
 * avatar, her name, what she is doing ("Waiting for you", "Listening…", "Speaking…"), what she says, a Speak button,
 * "Or type what you would say" with Send, his six quick chips, and "Back to chat".
 *
 * VOICE BY DEFAULT. The first time the corner opens, it asks "Voice or text?" (his rules, step 1: "Chooses voice or
 * text, and can switch at any time. A human assistant is one tap away"), and the answer is kept for the whole chat in
 * this browser. Voice opens her panel, she greets, and from then on she is hands-free: she listens, shows the words
 * as they are heard, answers aloud, and listens again, until "stop" (she waits) or "switch to chat" (her panel closes).
 *
 * SHE IS THE CORNER'S ONE VOICE. The loop is lib/useTalk.ts (the same one the corner's Talk was), the voice
 * lib/speaker.ts (the one every page that reads aloud uses), the commands lib/assistant-commands.ts, and her lines and
 * acts lib/human-assistant.ts. Every page she opens goes through lib/assistant-navigate.ts. Nothing here writes an
 * answer: a question goes to the library exactly as it was said, and its answer (quoted, or written by AI from the
 * library when the website's switch is on, 0245) is read as the API sent it.
 *
 * What she may do, how she sounds and what she says are her settings (/admin ▸ Assistant ▸ Human assistant, 0243).
 *
 * Test ids are Talk's where the thing is Talk's (assistant-talk-status, -heard, -stop, -end, -privacy, -paused,
 * -note, -unsupported), so what was proved about Talk is proved about her.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { answerOf, commandOf, type Place } from '../../lib/assistant-commands';
import { safeHref, withType } from '../../lib/assistant-chat';
import { markResume, openFromAssistant, setAssistantNavigator, takeResume } from '../../lib/assistant-navigate';
import { talkLine } from '../../lib/assistant-talk';
import {
  fillName, HER, placesFrom, readVoiceChoice, styleOf, turnFor, useHumanSettings, writeVoiceChoice, type HumanSettings, type VoiceChoice,
} from '../../lib/human-assistant';
import { CLIP_NOTE, clipEarAvailable } from '../../lib/clip-ear';
import { recognitionCtor, TALK_LISTENS_NOTE, TALK_NOTE } from '../../lib/speech';
import type { AskOptions, ChatEntry } from '../../lib/useAssistant';
import { talkTypeOnly, useTalk, type CommandTurn, type Talk } from '../../lib/useTalk';
import { ownFileLine, voiceByLine } from '../../lib/voice';
import { StudioIcon } from './StudioIcon';

/** His quick chips under her panel, his words; each is said to her as if spoken. */
export const HUMAN_CHIPS = ['Say that again', 'Slower', 'Put it in a PDF', 'Read the summary', 'What did I ask?', 'Talk to the team'] as const;

export const WAITING = 'Waiting for you';
/** 0246 · her status while she waits for a typed line, where the browser cannot listen. */
export const TYPE_STATUS = 'Waiting for what you type';
export const CHOOSE_QUESTION = 'Do you want answers in voice or text?';
export const CHOOSE_NOTE = 'Your choice applies to the whole chat. You can switch at any time.';

export interface Human {
  settings: HumanSettings;
  talk: Talk;
  /** Her panel is open. */
  open: boolean;
  /** The person's answer to "Voice or text?"; null before they have answered; 'unread' until this browser is read. */
  choice: VoiceChoice | null | 'unread';
  /** Her last line, shown in her panel. */
  line: string | null;
  /** The last thing she heard (or was typed to her), as it was taken: shown, so a wrong hearing is seen. */
  heard: string | null;
  /** "Put it in a PDF": bumped each time, so the chat's PDF sheet opens. */
  reportSignal: number;
  listenHindi: boolean;
  setListenHindi: (on: boolean) => void;
  /** This browser has no recogniser, and she listens by recording clips (a signed-in member: lib/clip-ear.ts). */
  byClip: boolean;
  /** Inside a tap: her panel opens, she greets (unless `quietly`), and she listens. */
  openPanel: (quietly?: boolean) => void;
  /** Back to chat: her panel closes, and the voice ends. */
  closePanel: () => void;
  /** The corner closed: the voice ends and her panel with it, and the person's choice stays as it was. */
  hide: () => void;
  choose: (choice: VoiceChoice) => void;
  /** Typed to her, or a chip: said to her as if spoken. */
  tell: (text: string) => void;
  /** Speak: listening again when she waits; waiting when she listens; while she speaks, she stops at once and listens. */
  speakButton: () => void;
}

interface HumanInputs {
  ask: (question: string, talk: AskOptions) => void;
  voiced: (by: 'her' | 'person', name: string, text: string) => void;
  entries: readonly ChatEntry[];
  /** The page's opening line and quick questions, the contact page: from the assistant's config. */
  opening: string;
  quick: readonly string[];
  contactHref: string;
  /** 0248: the website's demo page ('' none): "book a demo" goes there, else to the contact page as before. */
  demoHref?: string;
  /** The assistant is on and its config read: until then she is not offered, and a resumed voice waits. */
  ready: boolean;
  path: string;
  push: (href: string) => void;
  /** Signed in: the natural voice may be asked, and a browser that cannot listen may send a clip. */
  signedIn: boolean;
  serverVoice: boolean;
  pieceChars: number | null;
  /** The corner opens (a resumed voice opens it on the next page). */
  openCorner: () => void;
  /**
   * In a website's frame (lib/assistant-site.tsx): the website whose settings she speaks with, and how a page she
   * opens is opened there, by the website's own page. Absent in this app.
   */
  site?: { publicId: string; follow: (href: string) => void };
}

export function useHuman(i: HumanInputs): Human {
  const { settings, siteMenus } = useHumanSettings(i.site?.publicId ?? null);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<VoiceChoice | null | 'unread'>('unread');
  const [line, setLine] = useState<string | null>(null);
  const [reportSignal, setReportSignal] = useState(0);
  const [listenHindi, setListenHindi] = useState(false);
  const [byClip, setByClip] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const speed = useRef(1);
  /** What she has just asked: "Shall I …? Say yes or no", or "Did you mean A or B?". One sentence long. */
  const asking = useRef<{ kind: 'confirm'; href: string; then: string } | { kind: 'choosing'; places: Place[] } | null>(null);
  const now = useRef({ i, settings, siteMenus, line, open });
  now.current = { i, settings, siteMenus, line, open };

  const command = useCallback((said: string): CommandTurn | null => {
    const { i: inputs, settings: s, siteMenus: menus, line: last } = now.current;
    setHeard(said.trim() === '' ? null : said.trim());
    const waiting = asking.current;
    asking.current = null;
    const show = (say: string): void => {
      if (!s.showText) return;
      inputs.voiced('person', s.name, said);
      inputs.voiced('her', s.name, say);
    };
    // "Shall I …? Say yes or no": yes goes, no stays; anything else is taken as it was said.
    if (waiting?.kind === 'confirm') {
      const answer = answerOf(said);
      if (answer === 'yes') {
        show(waiting.then);
        return { say: waiting.then, after: () => { openFromAssistant(waiting.href); } };
      }
      if (answer === 'no') {
        show(HER.notNow);
        return { say: HER.notNow };
      }
    }
    const visits = inputs.entries.flatMap((e) => (e.kind === 'reply' ? e.reply.visit : []));
    const cmd = commandOf(said, placesFrom(visits, menus), { name: s.name, choosing: waiting?.kind === 'choosing' ? waiting.places : undefined });
    if (cmd.kind === 'ask') return null;
    const lastAnswer = [...inputs.entries].reverse().find((e) => e.kind === 'reply' && e.reply.kind === 'answer' && e.reply.passages.length > 0);
    const contact = safeHref(inputs.contactHref);
    const turn = turnFor(cmd, {
      settings: s, last, speed: speed.current,
      asked: inputs.entries.flatMap((e) => (e.kind === 'asked' ? [e.text] : [])),
      lastAnswer: lastAnswer?.kind === 'reply' ? lastAnswer.reply.passages[0]?.text ?? null : null,
      opening: inputs.opening, quick: inputs.quick,
      teamHref: contact === null ? null : withType(contact, 'team'),
      demoHref: safeHref(inputs.demoHref ?? '') ?? (contact === null ? null : withType(contact, 'demo')),
    });
    show(turn.say);
    const act = turn.act;
    switch (act.kind) {
      case 'speed': return { say: turn.say, now: () => { speed.current = act.speed; } };
      case 'report': return { say: turn.say, now: () => setReportSignal((n) => n + 1) };
      case 'wait': return { say: turn.say, after: () => talkRef.current?.end() };
      case 'close': return { say: turn.say, after: () => closeRef.current() };
      case 'go': return { say: turn.say, after: () => { openFromAssistant(act.href); } };
      case 'confirm': asking.current = act; return { say: turn.say };
      case 'choosing': asking.current = act; return { say: turn.say };
      case 'none': return { say: turn.say };
    }
  }, []);

  const talk = useTalk(i.ask, {
    // 0246: the natural voice only where this website's settings choose it (this app's own does; absent until read).
    serverVoice: i.serverVoice && settings.voiceSource !== 'browser',
    pieceChars: i.pieceChars,
    style: () => styleOf(now.current.settings, speed.current),
    command,
    listenLang: listenHindi ? 'hi-IN' : settings.lang,
    ear: i.signedIn,
    typeIfDeaf: true,
  });
  const talkRef = useRef<Talk | null>(talk);
  talkRef.current = talk;

  /* What she says now is her last line: an answer read from the library, or a line of her own. */
  const speaking = talk.state.mode === 'speaking' ? talk.state.text : null;
  useEffect(() => { if (speaking !== null) setLine(speaking); }, [speaking]);

  useEffect(() => { setChoice(readVoiceChoice()); }, []);
  /* Read in the browser only: the page is drawn on the server first, where there is no microphone to ask about. */
  useEffect(() => { setByClip(i.signedIn && recognitionCtor() === null && clipEarAvailable()); }, [i.signedIn]);

  const closePanel = useCallback((): void => {
    talkRef.current?.end();
    setOpen(false);
    setChoice('text');
    writeVoiceChoice('text');
  }, []);
  const closeRef = useRef(closePanel);
  closeRef.current = closePanel;
  const hide = useCallback((): void => {
    talkRef.current?.end();
    setOpen(false);
  }, []);

  const openPanel = useCallback((quietly = false): void => {
    const { settings: s } = now.current;
    // 0246: where the browser can neither listen nor record, she still opens, greets, says plainly to type instead,
    // and answers aloud what is typed (lib/useTalk.ts, typeIfDeaf).
    const typing = talkTypeOnly(now.current.i.signedIn);
    const greeting = typing ? `${fillName(s.greeting, s.name)} ${HER.typeInstead}` : fillName(s.greeting, s.name);
    if (talkRef.current?.start(quietly ? undefined : greeting) !== true) return;
    setOpen(true);
    setChoice('voice');
    writeVoiceChoice('voice');
    if (!quietly) {
      setLine(greeting);
      if (s.showText) now.current.i.voiced('her', s.name, greeting);
    }
  }, []);

  const choose = useCallback((c: VoiceChoice): void => {
    if (c === 'voice') openPanel();
    else { setChoice('text'); writeVoiceChoice('text'); }
  }, [openPanel]);

  const tell = useCallback((text: string): void => {
    const t = text.trim();
    const k = talkRef.current;
    if (t === '' || k === null) return;
    if (!k.on) k.start();
    k.say(t);
  }, []);

  const speakButton = useCallback((): void => {
    const k = talkRef.current;
    if (k === null) return;
    if (!k.on) k.start();
    else if (k.state.mode === 'paused') k.resume();
    else if (k.state.mode === 'listening') k.end();
    // While she speaks (or an answer is on its way), the tap is an interruption: she stops at once and listens.
    else if (k.state.mode === 'speaking' || k.state.mode === 'asking') k.hush();
  }, []);

  /* Every page she opens goes through one module; before an address in this app, she notes that her voice carries on. */
  const push = i.push;
  const away = i.site?.follow;
  useEffect(() => {
    setAssistantNavigator({ push, leaving: () => { if (now.current.open) markResume(true); }, ...(away === undefined ? {} : { away }) });
    return () => setAssistantNavigator(null);
  }, [push, away]);

  /* A new page is a new conversation: the voice ends with the old one — and carries on here if she opened this page. */
  const pending = useRef<boolean | null>(null);
  const end = talk.end;
  useEffect(() => {
    end();
    const r = takeResume();
    if (r !== null) pending.current = r.voice;
  }, [i.path, end]);
  const ready = i.ready;
  const openCorner = i.openCorner;
  useEffect(() => {
    if (!ready || pending.current === null) return;
    const voice = pending.current;
    pending.current = null;
    openCorner();
    if (voice) openPanel(true);
  }, [ready, i.path, openCorner, openPanel]);

  /* Quiet for her patience: the quiet line, once, until something is said or asked. */
  const nudged = useRef(false);
  const mode = talk.state.mode;
  const turnNo = talk.state.turn;
  useEffect(() => {
    if (mode === 'asking' || mode === 'off') nudged.current = false;
    if (!open || mode !== 'listening' || nudged.current) return undefined;
    const t = setTimeout(() => {
      const { settings: s } = now.current;
      nudged.current = true;
      const quiet = fillName(s.quietLine, s.name);
      if (s.showText) now.current.i.voiced('her', s.name, quiet);
      talkRef.current?.speak(quiet);
    }, Math.max(3, settings.patienceSeconds) * 1000);
    return () => clearTimeout(t);
  }, [open, mode, turnNo, settings.patienceSeconds]);

  return {
    settings, talk, open, choice, line, heard, reportSignal, listenHindi, setListenHindi, byClip, openPanel, closePanel, hide, choose, tell, speakButton,
  };
}

/* ── what is drawn ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** The first question, once per browser: voice or text, for the whole chat. */
export function VoiceChooser({ human }: { human: Human }): React.ReactElement | null {
  if (human.choice !== null) return null;
  return (
    <div className="sv-ha-choose" role="group" aria-labelledby="sv-ha-choose-q" data-testid="assistant-choose">
      <p id="sv-ha-choose-q">{CHOOSE_QUESTION}</p>
      <div>
        <button type="button" onClick={() => human.choose('voice')} data-testid="assistant-choose-voice"><StudioIcon n="mic" s={14} sw={2} />Voice</button>
        <button type="button" onClick={() => human.choose('text')} data-testid="assistant-choose-text"><StudioIcon n="chat" s={14} sw={2} />Text</button>
      </div>
      <small>{CHOOSE_NOTE}</small>
    </div>
  );
}

/** "Human assistant", under the question box: pressed while her panel is open. */
export function HumanButton({ human }: { human: Human }): React.ReactElement {
  return (
    <div className="sv-ha-row">
      <button type="button" className="sv-ha-btn" aria-pressed={human.open} onClick={() => (human.open ? human.closePanel() : human.openPanel())}
        data-testid="assistant-talk" data-mode={human.talk.state.mode}>
        <StudioIcon n="user" s={13} sw={2} />Human assistant
      </button>
    </div>
  );
}

/**
 * Where what is said goes, and whose voice answers: the browser's own services (TALK_NOTE), the server's natural voice
 * (whose it is, as its maker asks), and, where the browser cannot listen, the clip sent to the app's speech service.
 */
export function privacyLine(byClip: boolean, serverVoice: boolean, service: string, typeOnly = false): string {
  const voice = serverVoice ? `${voiceByLine(service)} ${ownFileLine(service)}` : 'Answers are read in your browser’s own voice.';
  // 0246: where nothing is listened to, nothing is said about listening.
  if (typeOnly) return voice;
  if (byClip) return `${CLIP_NOTE} ${voice}`;
  return serverVoice ? `${TALK_LISTENS_NOTE} ${voice}` : TALK_NOTE;
}

/** Her panel, at the bottom of the chat. */
export function HumanPanel({ human, serverService }: { human: Human; serverService: string }): React.ReactElement {
  const { talk, settings } = human;
  const s = talk.state;
  const [typed, setTyped] = useState('');
  const why = talk.on ? null : talk.unsupported;
  const status = !talk.on ? WAITING : talk.typeOnly && s.mode === 'listening' ? TYPE_STATUS : talkLine(s);
  const listening = s.mode === 'listening';
  const send = (): void => { human.tell(typed); setTyped(''); };
  return (
    <>
      {human.open ? (
        <section className="sv-ha" aria-label={`${settings.name}, the human assistant`} data-testid="assistant-talk-bar" data-mode={talk.on ? s.mode : 'waiting'}>
          <div className="sv-ha-av" aria-hidden="true" data-mode={talk.on ? s.mode : 'waiting'}><StudioIcon n="user" s={30} sw={1.6} /></div>
          <div className="sv-ha-main">
            <div className="sv-ha-head">
              <b data-testid="assistant-human-name">{settings.name}</b>
              <p data-testid="assistant-talk-status">{status}</p>
            </div>
            {/* What she says. For the eye: her voice says it to the ear, and a screen reader is not asked to as well. */}
            <p className="sv-ha-says" data-testid="assistant-human-says">{human.line ?? fillName(settings.greeting, settings.name)}</p>
            {/* The words as they are heard: for the eye only, so a screen reader is not read every half-word. */}
            {talk.hearing === null ? null : <q className="sv-talk-heard" aria-hidden="true" data-testid="assistant-talk-heard">{talk.hearing}</q>}
            {/* What she took the last line to be, so a wrong hearing is seen, not silent. */}
            {talk.hearing !== null || human.heard === null ? null : (
              <p className="sv-ha-heard" data-testid="assistant-human-heard">{`You said: “${human.heard}”`}</p>
            )}
            {/* Kept in view once her line has moved on; while she is still saying it, once is enough. */}
            {talk.typeOnly && !(human.line ?? '').includes(HER.typeInstead) ? (
              <p className="sv-ha-heard" role="status" data-testid="assistant-human-type-only">{HER.typeInstead}</p>
            ) : null}
            <form className="sv-ha-talk" onSubmit={(e) => { e.preventDefault(); send(); }}>
              {talk.typeOnly ? null : talk.recording ? (
                <button type="button" className="sv-ha-speak" onClick={talk.doneSpeaking} data-testid="assistant-human-done">Done speaking</button>
              ) : (
                <button type="button" className="sv-ha-speak" aria-pressed={listening} onClick={human.speakButton} data-testid="assistant-human-speak">
                  {listening ? 'Listening…' : 'Speak'}
                </button>
              )}
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={talk.typeOnly ? 'Type what you would say' : 'Or type what you would say'}
                aria-label={talk.typeOnly ? 'Type what you would say' : 'Or type what you would say'} data-testid="assistant-human-input" />
              <button type="submit" className="sv-ha-send" data-testid="assistant-human-send">Send</button>
            </form>
            {s.mode === 'speaking' || s.mode === 'asking' ? (
              <button type="button" className="sv-ha-stop" onClick={talk.hush} data-testid="assistant-talk-stop">Stop speaking</button>
            ) : null}
            {s.mode === 'paused' ? <button type="button" className="sv-ha-stop" onClick={talk.resume} data-testid="assistant-talk-resume">Listen again</button> : null}
            <div className="sv-ha-chips" role="group" aria-label={`Ask ${settings.name}`} data-testid="assistant-human-chips">
              {HUMAN_CHIPS.map((c) => <button key={c} type="button" onClick={() => human.tell(c)} data-testid="assistant-human-chip">{c}</button>)}
            </div>
            <div className="sv-ha-foot">
              {talk.typeOnly ? null : (
                <button type="button" className="sv-ha-lang" aria-pressed={human.listenHindi} onClick={() => human.setListenHindi(!human.listenHindi)}
                  data-testid="assistant-human-hindi">{human.listenHindi ? 'Listening in Hindi' : 'Listen in Hindi'}</button>
              )}
              <button type="button" className="sv-ha-back" onClick={human.closePanel} data-testid="assistant-talk-end">Back to chat</button>
            </div>
            <small className="sv-talk-privacy" data-testid="assistant-talk-privacy" data-voice={talk.serverVoice ? serverService.toLowerCase() : 'browser'}>
              {privacyLine(human.byClip, talk.serverVoice, serverService, talk.typeOnly)}
            </small>
            {/* Why the voice paused, for the ear: the status line says it to the eye. */}
            <span className="visually-hidden" role="status" data-testid="assistant-talk-paused">{s.mode === 'paused' ? talkLine(s) : null}</span>
            <small className="sv-talk-note" role="status" data-testid="assistant-talk-note">{talk.note}</small>
          </div>
        </section>
      ) : null}
      <p className={why === null ? 'sv-talk-why' : 'sv-talk-bar sv-talk-why'} role="status" data-testid="assistant-talk-unsupported">{why}</p>
    </>
  );
}

