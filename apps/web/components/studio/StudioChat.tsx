'use client';

/**
 * THE CHAT CORNER — the teacher's "Ask Costume AI" (his `CHAT`, 30 November 2026), which is now his assistant
 * (his "CostumeAI assistant · version 1", 19 December 2026: design/uploads/assistant-v1-19-dec.html).
 *
 * His frame stays as he drew it: the launcher, the window, the voice mic, and his phone and WhatsApp buttons, which
 * use the studio's care number and are not drawn until one is set (Platform settings → Customer care).
 *
 * WHEN THE ASSISTANT IS ON (sir's /admin ▸ Site ▸ Assistant) AND ITS LIBRARY HAS SOMETHING TO QUOTE (the API's
 * assistant/config.ts: the switch alone is not enough), the corner is his assistant for everybody, signed in or not
 * (lib/useAssistant.ts): the page's opening line and its quick questions where his chips were, the lanes,
 * answers from the library with [1] [2] and their sources, "You could also visit", the team-or-demo prompt
 * after silence or a second miss in a row, and one attached file. With the website's "Write answers with AI" on
 * (0245), an answer is written by AI from the passages found and says so; otherwise, and whenever AI cannot answer,
 * the passages are quoted and the reply says that. Either way it shows where each part came from
 * (AssistantAnswer.tsx draws what 0245 added: the written paragraphs, long answers, sharing, and people questions).
 *
 * WHEN IT IS OFF, OR ON WITH AN EMPTY LIBRARY (as a fresh database starts), or its settings cannot be read, the
 * corner is what it was: for the studio's members, the app's helper over the guides (lib/use-ask.ts); for a visitor
 * or a guest, who had no corner, none. An empty library could only answer "not found", where the guides answer.
 *
 * ON ANOTHER WEBSITE (0242: /embed/<siteId>, drawn in that website's page by public/embed.js) it is this same
 * corner, told which website by lib/assistant-site.tsx: open from the start, on the path of the website's page, and
 * a link it draws, or its close button, is handed to that page. Nothing costume-specific is said there.
 *
 * ITS THREE SIZES AND ITS SAVED CHATS (0244) are ChatShell.tsx's, drawn around it: this file only puts the shell's
 * buttons in the top bar, its past chats beside the conversation, and its files over the question box (`shell`).
 */
import '../../app/studio-assistant.css';
import '../../app/studio-assistant-media.css';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { HELPER_ASK_EVENT } from '../../lib/actions';
import { useFeatures } from '../../lib/features';
import { intentOf } from '../../lib/ask';
import { ATTACH_ACCEPT, fileReadLine, fillBot, formatBytes, launcherLine, pageMark, safeHref, withType } from '../../lib/assistant-chat';
import type { AssistantMessages, AssistantShare } from '../../lib/assistant-contract';
import { mediaLine, sourceMark } from '../../lib/assistant-media';
import type { CareContacts } from '../../lib/care';
import { useAssistantSite } from '../../lib/assistant-site';
import { useChatsBridge } from '../../lib/assistant-chats';
import { VOICE_ACCEPT } from '../../lib/voice-notes';
import { STUDIO_CHAT_EVENT } from '../../lib/studio-chat-event';
import { heard, hearingProblem, recognitionCtor, type Recognition } from '../../lib/speech';
import { openFromAssistant } from '../../lib/assistant-navigate';
import { clipEarAvailable, clipTyping, EAR_NOTHING } from '../../lib/clip-ear';
import { useAskTurns } from '../../lib/use-ask';
import { useAssistant, type ChatEntry, type ShownReply } from '../../lib/useAssistant';
import { useServerVoice } from '../../lib/useServerVoice';
import type { StudioIconName } from '../../lib/studio-icons';
import { AskTurnView } from '../AskConversation';
import { WRITTEN_HOW } from '../../lib/assistant-answer';
import { shareFrom } from '../../lib/assistant-share';
import { QUOTED_LINE } from '../../lib/assistant-document';
import { AnswerTools, ExactMarker, openAnswerPdf, PeopleAnswer, pdfRouteOf, WrittenAnswer } from './AssistantAnswer';
import { SaveChat } from './AssistantDocument';
import { AssistantPictures } from './AssistantPictures';
import { AssistantRules } from './AssistantRules';
import { HumanButton, HumanPanel, useHuman, VoiceChooser } from './HumanAssistant';
import { StudioIcon, WhatsAppIcon } from './StudioIcon';
import { VoiceNoteButton } from './VoiceNoteButton';

/* His `CHIPS`, asked of the helper word for word — the corner's chips while the assistant is off. */
const CHIPS: readonly [string, StudioIconName][] = [['Pricing & credits', 'calc'], ['Image generation', 'image'], ['Closet & looks', 'shirt'], ['Team & storage', 'users'], ['Find a tailor', 'send'], ['Book a demo', 'cal']];

/* Opens the corner from anywhere — his Support panel's "Chat with us". Defined in lib/, so the frame can send it
   without loading this file (LazyStudioChat.tsx). */
export { STUDIO_CHAT_EVENT };

/**
 * A link the corner draws: inside the app by the router, anywhere else in a new tab, and never an unsafe address. A
 * plain click goes through the one module every page the assistant opens goes through (lib/assistant-navigate.ts),
 * so the human assistant's voice carries on to the page; a click to open it elsewhere is left to the browser.
 */
function Go({ href, className, testId, children }: { href: string; className?: string; testId: string; children: React.ReactNode }): React.ReactElement {
  const site = useAssistantSite();
  const safe = safeHref(href);
  if (safe === null) return <span className={className} data-testid={testId}>{children}</span>;
  /* A plain click goes through the one module every page the assistant opens goes through: in this app, by the router;
     in a website's frame (lib/assistant-site.tsx), to the website's own page. A click asking for a new tab gets one. */
  const go = (e: React.MouseEvent<HTMLAnchorElement>): void => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openFromAssistant(safe);
  };
  return safe.startsWith('/')
    ? <Link href={safe} className={className} onClick={go} data-testid={testId}>{children}</Link>
    : <a href={safe} className={className} target="_blank" rel="noopener noreferrer" onClick={site === null ? undefined : go} data-testid={testId}>{children}</a>;
}

/**
 * His "Talk to our team", to the contact page with `?type=team`, and "Book a demo": the website's demo page (0248),
 * or the contact page with `?type=demo` from an API before it. A website's demo page is on this app's address, which
 * its page will not follow, so in its frame it opens in a tab of its own.
 */
function TeamOrDemo({ contactHref, demoHref, messages }: { contactHref: string; demoHref: string; messages: AssistantMessages }): React.ReactElement | null {
  const site = useAssistantSite();
  const team = safeHref(contactHref) === null ? null : withType(contactHref, 'team');
  const page = demoHref === '' ? null : safeHref(demoHref);
  const demo = page ?? (team === null ? null : withType(contactHref, 'demo'));
  if (team === null && demo === null) return null;
  return (
    <div className="sv-asst-ctas">
      {team === null ? null : <Go href={team} testId="assistant-team">{messages.team}</Go>}
      {demo === null ? null : site !== null && page !== null
        ? <a href={page} target="_blank" rel="noopener noreferrer" data-testid="assistant-demo">{messages.demo}</a>
        : <Go href={demo} testId="assistant-demo">{messages.demo}</Go>}
    </div>
  );
}

/** 0248: a link pasted in the question: read, and opening where it points; or why it could not be read. */
function LinkRead({ link }: { link: NonNullable<ShownReply['link']> }): React.ReactElement {
  const href = safeHref(link.url);
  if (link.read === 'failed') return <p className="sv-asst-fread" data-testid="assistant-link-read" data-read="failed">That page could not be read: {link.reason ?? 'it could not be reached'}.</p>;
  return (
    <p className="sv-asst-fread" data-testid="assistant-link-read" data-read="text">
      Read the page {href === null ? <>“{link.title ?? link.url}”</> : <a href={href} target="_blank" rel="noopener noreferrer nofollow">“{link.title ?? link.url}”</a>}
    </p>
  );
}

/** One reply from the library: the passages with their [n], the sources they came from, and where else to look. */
/** What a reply needs from the corner since 0245 (AssistantAnswer.tsx). */
interface ReplyFrame {
  bot: string; writes: boolean; member: boolean; pdfRoute: string;
  /** 0248: the website's share settings, and the page the person is on (its address for {link}; this page when absent). */
  share: AssistantShare; pageLink?: string;
}

function Reply({ entryId, reply, messages, contactHref, frame }: {
  entryId: string; reply: ShownReply; messages: AssistantMessages; contactHref: string; frame: ReplyFrame;
}): React.ReactElement {
  const sourceId = (n: number): string => `${entryId}-src-${n}`;
  const show = (n: number): void => { document.getElementById(sourceId(n))?.focus({ preventScroll: false }); };
  const written = reply.written;
  const byAi = written?.by === 'ai' && written.paragraphs !== null;
  const question = written?.question ?? reply.people?.question ?? '';
  if (reply.people !== undefined) {
    return (
      <div className="sv-cm sv-bot sv-rich sv-asst-reply" data-testid="assistant-reply" data-kind="people">
        <PeopleAnswer people={reply.people} />
        <AnswerTools reply={reply} bot={frame.bot} question={question} member={frame.member} pdfRoute={frame.pdfRoute} share={frame.share} pageLink={frame.pageLink} />
      </div>
    );
  }
  return (
    <div className="sv-cm sv-bot sv-rich sv-asst-reply" data-testid="assistant-reply" data-kind={reply.kind} data-written={written?.by ?? ''}>
      {reply.kind === 'answer' ? (
        <>
          {byAi && written !== undefined ? <WrittenAnswer reply={reply} written={written} onCite={show} pdfRoute={frame.pdfRoute} /> : (
          <p className="sv-asst-quote" data-testid="assistant-quote">
            {reply.passages.map((p) => (
              <span key={p.id} data-testid="assistant-passage" data-source={p.source}>
                {p.text}{' '}
                <button type="button" className="sv-asst-cite" onClick={() => show(p.source)} data-testid="assistant-cite" data-source={p.source}>{sourceMark(p.source)}</button>{' '}
              </span>
            ))}
          </p>
          )}
          {written?.by === 'extract' && frame.writes ? <ExactMarker /> : null}
          <AssistantPictures groups={reply.media.bySource} />
          {mediaLine(reply.media) === null ? null : <p className="sv-asst-fread" data-testid="assistant-pictures-unread">{mediaLine(reply.media)}</p>}
          {reply.sources.length === 0 ? null : (
            <div className="sv-asst-src">
              <small id={`${entryId}-src`}>{byAi ? 'Written by AI from' : 'Quoted from'}</small>
              <ul aria-labelledby={`${entryId}-src`} data-testid="assistant-sources">
                {reply.sources.map((s) => (
                  <li key={s.n} id={sourceId(s.n)} tabIndex={-1} data-testid="assistant-source" data-n={s.n} data-own={s.own ? 'yes' : 'no'}
                    data-page={s.page ?? undefined}>
                    {sourceMark(s.n)} {s.href === undefined ? s.title : s.pasted === true
                      ? <a href={safeHref(s.href) ?? undefined} target="_blank" rel="noopener noreferrer nofollow" data-testid="assistant-source-link">{s.title}</a>
                      : <Go href={s.href} testId="assistant-source-link">{s.title}</Go>}{pageMark(s.page)}{s.own ? ' · your file' : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : <p>{reply.text}</p>}
      {reply.file === null ? null : <p className="sv-asst-fread" data-testid="assistant-file-read" data-read={reply.file.read}>{fileReadLine(reply.file)}</p>}
      {reply.link === undefined ? null : <LinkRead link={reply.link} />}
      {reply.visit.length === 0 ? null : (
        <div className="sv-asst-visit" data-testid="assistant-visit">
          <small>{messages.visit}</small>
          {reply.visit.map((v) => <Go key={v.id} href={v.href} testId="assistant-visit-link">{v.path}</Go>)}
        </div>
      )}
      {reply.kind === 'confused' || written?.offerTeam === true ? <TeamOrDemo contactHref={contactHref} demoHref={frame.share.demoHref} messages={messages} /> : null}
      <AnswerTools reply={reply} bot={frame.bot} question={question} member={frame.member} pdfRoute={frame.pdfRoute} share={frame.share} pageLink={frame.pageLink} />
    </div>
  );
}

function Entry({ entry, messages, contactHref, frame }: { entry: ChatEntry; messages: AssistantMessages; contactHref: string; frame: ReplyFrame }): React.ReactElement {
  switch (entry.kind) {
    case 'asked':
      return (
        <div className="sv-cm sv-me" data-testid="assistant-asked">
          {entry.text}
          {entry.file === null ? null : <small className="sv-asst-att" data-testid="assistant-asked-file">Attached: {entry.file}</small>}
        </div>
      );
    case 'looking': return <div className="sv-cm sv-bot sv-typing" data-testid="assistant-looking">Looking in our library…</div>;
    case 'line': return <div className="sv-cm sv-bot" data-testid="assistant-line">{entry.text}</div>;
    case 'note': return <div className={`sv-asst-note${entry.problem === null ? '' : ' sv-bad'}`} data-testid="assistant-note" data-problem={entry.problem ?? ''}>{entry.text}</div>;
    case 'reply': return <Reply entryId={entry.id} reply={entry.reply} messages={messages} contactHref={contactHref} frame={frame} />;
    case 'prompt':
      return (
        <div className="sv-cm sv-bot sv-asst-cta" data-testid="assistant-prompt" data-why={entry.why}>
          <p>{entry.text}</p>
          <TeamOrDemo contactHref={contactHref} demoHref={frame.share.demoHref} messages={messages} />
        </div>
      );
    case 'failed': return <div className="sv-asst-note sv-bad" data-testid="assistant-failed">{entry.text}</div>;
    // The human assistant: what was spoken to her, and her own lines (his "Spoken to Meera" and "Meera · voice").
    case 'voice':
      return entry.by === 'person' ? (
        <div className="sv-cm sv-me" data-testid="assistant-voice-said">{entry.text}<small className="sv-asst-att">Spoken to {entry.name}</small></div>
      ) : (
        <div className="sv-cm sv-bot" data-testid="assistant-voice-line"><small className="sv-ha-who">{entry.name} · voice</small>{entry.text}</div>
      );
  }
}

/** What ChatShell.tsx draws inside the corner while the assistant is on (0244). */
export interface ChatShellSlots {
  /** The top bar's sizes and New chat, before Close. */
  tools?: React.ReactNode;
  /** The past chats, beside the conversation (shown in the full view). */
  aside?: React.ReactNode;
  /** The chat's files and how far each has been read, over the question box. */
  tray?: React.ReactNode;
  /** The corner was closed. */
  onClose?: () => void;
}

export function StudioChat({ page, pageName, me, care, shell }: {
  page: string;
  pageName: string;
  /** Who asks, for the helper's email and call forms; null for a visitor or a guest, who have the assistant only. */
  me: { name: string; email: string } | null;
  care: CareContacts | null;
  shell?: ChatShellSlots;
}): React.ReactElement | null {
  const site = useAssistantSite();
  const appPath = usePathname();
  const path = site === null ? appPath : site.hostPath;
  const router = useRouter();
  const [open, setOpen] = useState(site !== null);
  const [question, setQuestion] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const chatsBridge = useChatsBridge();
  /* The typing microphone where the browser has no recogniser: a clip, for a signed-in member. */
  const clip = useRef(clipTyping(setListening));
  useEffect(() => () => clip.current.dispose(), []);
  /* README rule 7: the corner's button waits for React, so an early click is never swallowed. */
  const [hydrated, setHydrated] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const msgs = useRef<HTMLDivElement>(null);
  const typed = useRef('');
  /* Talk on: nobody is typing, but nobody is quiet either — the corner is listening. No team-or-demo nudge then. */
  const talking = useRef(false);
  const titleId = useId();
  const { turns, ask: askHelper } = useAskTurns(page);
  const assistant = useAssistant(path, () => typed.current.trim() !== '' || talking.current);
  const features = useFeatures();
  /* Null: the helper, as before — for a member, while the assistant is off, its library is empty, or its settings
     could not be read. */
  const on = assistant.read.status === 'on' ? assistant.read : null;
  /* The natural voice (feature.aiVoice, off to start): for a signed-in member only — a visitor has no session and a
     guest is refused it, so either would only hear the fallback line. Whose voice it is, as the server names it, is
     read once (lib/useServerVoice.ts). */
  const serverVoice = me !== null && features.aiVoice === true;
  const serverService = useServerVoice(serverVoice);
  const openCorner = useCallback((): void => setOpen(true), []);
  const push = useCallback((href: string): void => router.push(href), [router]);
  /* The human assistant (the client's assistant v2, tab 08): the corner's one voice. */
  const human = useHuman({
    ask: assistant.ask, voiced: assistant.voiced, entries: assistant.entries,
    opening: on === null ? '' : fillBot(on.config.opening.text, on.config.bot).trim(), quick: on === null ? [] : on.quick.map((q) => q.text),
    contactHref: on === null ? '' : on.config.contactHref, demoHref: shareFrom(on?.config.share).demoHref, ready: on !== null, path, push, signedIn: me !== null,
    serverVoice, pieceChars: serverService.pieceChars, openCorner,
    ...(site === null ? {} : { site: { publicId: site.publicId, follow: site.follow } }),
  });
  const talk = human.talk;
  /* "Put it in a PDF", said to her: the latest reply's own PDF on the website's letterhead when the website has set
     one, and the chat's print sheet otherwise (AssistantDocument.tsx), as before 0245. */
  const pdfRoute = pdfRouteOf(site);
  const [printSignal, setPrintSignal] = useState(0);
  const entriesNow = useRef(assistant.entries);
  entriesNow.current = assistant.entries;
  useEffect(() => {
    if (human.reportSignal === 0) return;
    const replies = entriesNow.current.filter((e) => e.kind === 'reply');
    const latest = replies[replies.length - 1];
    const pdf = latest?.kind === 'reply' ? latest.reply.written?.pdf ?? null : null;
    if (pdf !== null && pdf.letterhead) void openAnswerPdf(pdfRoute, pdf, null);
    else setPrintSignal((n) => n + 1);
  }, [human.reportSignal, pdfRoute]);

  useEffect(() => { typed.current = question; }, [question]);
  /* Talk has the microphone to itself: the typing mic stops when Talk starts, and what it had half heard is dropped
     rather than sent to Talk as a question. */
  useEffect(() => {
    talking.current = talk.on;
    const typingMic = rec.current;
    if (talk.on && typingMic !== null) { typingMic.onresult = null; typingMic.stop(); }
  }, [talk.on]);
  /* A new page is a new conversation (useAssistant): the voice ends with the old one (HumanAssistant.tsx useHuman),
     and carries on when she opened the page. */
  const talkSay = talk.say;
  useEffect(() => { setHydrated(true); return () => { rec.current?.stop(); }; }, []);
  useEffect(() => { if (open) { const t = setTimeout(() => input.current?.focus({ preventScroll: true }), 50); return () => clearTimeout(t); } return undefined; }, [open]);
  useEffect(() => { const m = msgs.current; if (m !== null) m.scrollTop = m.scrollHeight; }, [turns, assistant.entries]);

  const askNow = on === null ? askHelper : assistant.ask;
  const assisting = on !== null;
  useEffect(() => {
    const onAsk = (e: Event): void => {
      const q = (e as CustomEvent<{ question?: unknown }>).detail?.question;
      if (typeof q !== 'string' || q.trim() === '') return;
      /* The palette's "Email our team" and "Book a call" opened the helper's forms. The assistant quotes the library
         and has no forms, so while it is on they go to Customer care, which has both. */
      const intent = assisting ? intentOf(q) : null;
      if (intent === 'email' || intent === 'call') { router.push(intent === 'call' ? '/care?call=1#call' : '/care'); return; }
      setOpen(true);
      /* While Talk is on, a question from the palette is asked as a typed one is: its answer is said. */
      if (!(assisting && talkSay(q))) askNow(q);
    };
    const onOpen = (): void => setOpen(true);
    window.addEventListener(HELPER_ASK_EVENT, onAsk);
    window.addEventListener(STUDIO_CHAT_EVENT, onOpen);
    return () => { window.removeEventListener(HELPER_ASK_EVENT, onAsk); window.removeEventListener(STUDIO_CHAT_EVENT, onOpen); };
  }, [askNow, assisting, router, talkSay]);

  /* A visitor or a guest has a corner only while the assistant is on (switched on, with a library). A member's is
     drawn at once, and waits to be opened until the assistant's settings have been read, so it never changes under
     somebody mid-question. */
  if (on === null && me === null) return null;
  const settled = hydrated && assistant.read.status !== 'loading';

  /* While Talk is on, a typed or tapped question is asked the same way, and its answer said. */
  const send = (said: string): void => { if (said.trim() === '') return; if (!(on !== null && talk.say(said))) askNow(said); setQuestion(''); };
  /* On another website the frame is the window: its page hides the frame, and the conversation waits in it. */
  const close = (): void => { human.hide(); assistant.quiet(); shell?.onClose?.(); if (site === null) setOpen(false); else site.close(); };
  /* The launcher, inside the tap: a person who chose voice is greeted and heard (iPhone lets the page speak only from
     a tap). */
  const launch = (): void => {
    if (open) { close(); return; }
    setOpen(true);
    if (on !== null && human.choice === 'voice') human.openPanel();
  };
  const listen = (): void => {
    const Ctor = recognitionCtor();
    if (Ctor === null) {
      // No recogniser here (Firefox, some Safari): a signed-in member's words are recorded and turned into words by the
      // app (lib/clip-ear.ts); anybody else is told plainly.
      if (me === null || !clipEarAvailable()) { setVoiceProblem('Voice typing is not available in this browser.'); return; }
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
  const typing = question.trim() !== '';
  const phone = care?.phone ?? null;
  const name = on === null ? 'Costume AI' : on.config.bot;
  const frame: ReplyFrame = {
    bot: name, writes: on?.config.writes === true, member: me !== null && site === null, pdfRoute, share: shareFrom(on?.config.share),
    ...(site === null ? {} : { pageLink: site.hostPage ?? '' }),
  };
  const started = on === null ? turns.length > 0 : assistant.entries.length > 0;
  const opening = on === null ? '' : fillBot(on.config.opening.text, on.config.bot).trim();
  const lanes = on === null ? [] : on.config.lanes;
  const attached = on === null ? null : assistant.attached;
  /* 0246: voice notes, where the website lets this person send them: in the picker, and "Record a voice note". */
  const voiceNotes = chatsBridge?.voiceNotes ?? null;
  const voiceOn = on !== null && voiceNotes !== null && voiceNotes.on;

  return (
    <div className={`sv-chat sv-own${open ? ' sv-open' : ''}${on === null ? '' : ' sv-asst'}`} data-chat="" data-testid="ai-helper-root"
      data-mode={on !== null ? 'assistant' : assistant.read.status === 'loading' ? 'loading' : 'helper'}>
      <div className="sv-cwin" role="dialog" aria-labelledby={titleId} aria-hidden={!open} data-testid={open ? 'ai-helper' : undefined}>
        {on === null ? null : shell?.aside}
        <div className="sv-cw-top">
          <span className="sv-av"><StudioIcon n="spark" s={18} sw={1.8} /></span>
          <div>
            <b id={titleId} data-testid="assistant-name">{name}</b>
            {phone === null ? null : <a className="sv-cph" href={`tel:${phone.replace(/\s+/g, '')}`} data-nophone=""><StudioIcon n="phone" s={11} sw={2} /> {phone}</a>}
          </div>
          {phone === null ? null : (
            <a className="sv-wa" href={`https://wa.me/${phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" title="Chat on WhatsApp" aria-label="Chat on WhatsApp"><WhatsAppIcon s={17} /></a>
          )}
          <span className="sv-gtm"><StudioIcon n="spark" s={12} sw={2} /> Assistant</span>
          {on === null ? null : <SaveChat entries={assistant.entries} bot={name} pageName={pageName} path={path} openSignal={printSignal} />}
          {on === null ? null : shell?.tools}
          <button type="button" className="sv-mn" data-cmin="" title={`Close ${name}`} aria-label={`Close ${name}`} onClick={close} data-testid="ai-helper-close">
            <StudioIcon n="close" s={14} sw={2} />
          </button>
        </div>
        {on === null ? (
          <div className={`sv-cw-body${started ? ' sv-has' : ''}`} data-cb="">
            <div className="sv-cw-hero" data-testid="ai-helper-hello">
              <small>TURN IDEAS INTO LOOKS</small>
              <h2>How can I help <em>you</em> today?</h2>
            </div>
            <div ref={msgs} className="sv-cmsgs" data-cm="" aria-live="polite">
              {turns.length === 0 || me === null ? null : (
                <div className="sv-cm sv-bot">Hi{me.name === '' ? '' : ` ${me.name.split(/\s+/)[0] ?? ''}`}, I am Costume AI. Ask me about this page, or I can email our team or set up a call.</div>
              )}
              {me === null ? null : turns.map((t) => (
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
        ) : (
          <div className={`sv-cw-body${started ? ' sv-has' : ''}`} data-cb="">
            {lanes.length < 2 ? null : (
              <div className="sv-asst-lanes" role="group" aria-label="Lanes" data-testid="assistant-lanes">
                {lanes.map((l) => (
                  <button key={l.id} type="button" aria-pressed={l.id === assistant.laneId} onClick={() => assistant.chooseLane(l.id)}
                    data-testid="assistant-lane" data-lane={l.id}>{l.name}</button>
                ))}
              </div>
            )}
            <div className="sv-cw-hero" data-testid="ai-helper-hello">
              {site === null ? <small>TURN IDEAS INTO LOOKS</small> : null}
              <h2>How can I help <em>you</em> today?</h2>
              <p className="sv-asst-how" data-testid="assistant-how" data-writes={on.config.writes === true ? 'yes' : 'no'}>{on.config.writes === true ? WRITTEN_HOW : QUOTED_LINE}</p>
            </div>
            {/* While Talk is on the voice reads each answer, so a screen reader is not asked to read it over the voice. */}
            <div ref={msgs} className="sv-cmsgs" data-cm="" aria-live={talk.on ? 'off' : 'polite'} data-testid="assistant-log">
              {opening === '' ? null : <div className="sv-cm sv-bot" data-testid="assistant-opening" data-page={on.config.opening.pageId ?? ''}>{opening}</div>}
              {assistant.entries.map((e) => <Entry key={e.id} entry={e} messages={on.config.messages} contactHref={on.config.contactHref} frame={frame} />)}
            </div>
            <div className="sv-cchips" data-cc="" data-testid="ai-helper-chips">
              {open ? on.quick.map((q) => (
                <button key={q.id} type="button" onClick={() => send(q.text)} data-testid="assistant-quick"><StudioIcon n="chat" s={16} />{q.text}</button>
              )) : null}
            </div>
          </div>
        )}
        {attached === null ? null : (
          <div className="sv-asst-file" data-testid="assistant-attached">
            <span><b>{attached.name}</b><small>{formatBytes(attached.size)} · sent with your next question</small></span>
            <button type="button" onClick={assistant.detach} title={`Remove ${attached.name}`} aria-label={`Remove ${attached.name}`} data-testid="assistant-detach">×</button>
          </div>
        )}
        {on === null ? null : shell?.tray}
        {on === null || !open ? null : <VoiceChooser human={human} />}
        {voiceProblem === null ? null : <p className="sv-cvp" role="alert">{voiceProblem}</p>}
        {/* While her panel is open it is the chat's way in: it has its own line to type in and its own Back to chat. */}
        {human.open ? null : (
        <form className={`sv-cin${typing ? ' sv-typing' : ''}`} data-cin="" onSubmit={(e) => { e.preventDefault(); send(question); }}>
          {on === null ? (
            <button type="button" className="sv-ca" title="Attach" data-act="Attach" aria-label="Attach" disabled><StudioIcon n="plus" s={17} sw={2} /></button>
          ) : (
            <>
              {/* 0247: "Visitors' files" off takes away the picker; a voice note answers to its own switch (0246). */}
              {on.config.visitorFiles === false ? null : (
                <>
                  <button type="button" className="sv-ca" title="Attach a file" aria-label="Attach a file" onClick={() => picker.current?.click()} data-testid="assistant-attach">
                    <StudioIcon n="plus" s={17} sw={2} />
                  </button>
                  <input ref={picker} type="file" accept={voiceOn ? `${ATTACH_ACCEPT},${VOICE_ACCEPT}` : ATTACH_ACCEPT} hidden data-testid="assistant-file"
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) assistant.attach(f); }} />
                </>
              )}
              {voiceOn && voiceNotes !== null ? <VoiceNoteButton maxMinutes={voiceNotes.maxMinutes} onFile={assistant.attach} onProblem={setVoiceProblem} /> : null}
            </>
          )}
          <input ref={input} placeholder={on === null ? 'Ask Costume AI anything…' : site !== null ? 'Ask a question…' : 'Ask about costumes, sizes, scenes…'} data-ci=""
            aria-label={on === null ? 'Ask Costume AI' : site !== null ? 'Ask a question' : 'Ask about costumes, sizes, scenes'} value={question}
            onChange={(e) => { setQuestion(e.target.value); assistant.touched(); }} data-testid="ai-helper-input" />
          {typing ? (
            <button type="submit" className="sv-cs" data-csend="" title="Send" aria-label="Send" data-testid="ai-helper-send">
              <span className="sv-i-mic"><StudioIcon n="mic" s={17} /></span><span className="sv-i-send"><StudioIcon n="send" s={16} /></span>
            </button>
          ) : (
            <button type="button" className="sv-cs" data-csend="" title={listening ? 'Listening — tap to stop' : 'Say it'} aria-pressed={listening}
              aria-label={listening ? 'Listening — tap to stop' : 'Say it'} onClick={listen} disabled={talk.on} data-testid="ai-helper-mic">
              <span className="sv-i-mic"><StudioIcon n="mic" s={17} /></span><span className="sv-i-send"><StudioIcon n="send" s={16} /></span>
            </button>
          )}
        </form>
        )}
        {on === null || human.open ? null : <HumanButton human={human} />}
        {/* 0247: the website's rules, and what this chat really does. */}
        {on === null || human.open ? null : <AssistantRules site={site} path={path} />}
        {on === null ? null : <HumanPanel human={human} serverService={serverService.service} />}
      </div>
      <button type="button" className="sv-clau" data-copen="" aria-expanded={open} disabled={!settled} onClick={launch} data-testid="ai-helper-toggle">
        <span className="sv-pulse" />
        <span className="sv-av"><StudioIcon n="spark" s={18} sw={1.8} /></span>
        <span><b>Ask Costume AI</b><small data-testid="ai-helper-launcher-line">{launcherLine(on !== null)}</small></span>
      </button>
    </div>
  );
}
