'use client';

/**
 * ONE CONVERSATION WITH SIR'S ASSISTANT — his "CostumeAI assistant · version 1" (design/uploads/
 * assistant-v1-19-dec.html, 19 December 2026), its customer side, for the chat corner (components/studio/
 * StudioChat.tsx).
 *
 * It reads the corner's config for the page the person is on (`GET /api/assistant/config?path=`), and asks
 * `POST /api/assistant/chat` with the question, the lane they chose, that page, and a file when one is attached.
 * The library is the platform's first project (the customer side sends no project). Every reply is the API's:
 * passages quoted from the library with their sources, or one of the admin's fixed lines.
 *
 * Drawn for another website (lib/assistant-site.tsx, 0242), it asks that website's routes instead,
 * /api/sites/<siteId>/settings and …/messages, which answer from its published version and its own library.
 *
 * What the corner adds, as his file does: the second on-topic miss in a row brings the team-or-demo prompt, and so
 * does `idleSeconds` of silence after a reply. Both are counted here, because the API answers one question at a
 * time and keeps nothing.
 *
 * A new page is a new conversation (his `openChat` on a page change). Every entry carries an id minted when it is
 * made, and a reply replaces its "looking" line by that id, never by position.
 *
 * SAVED CHATS (0244): drawn inside ChatShell.tsx, a question also carries the chat it is saved in and the words of
 * the page it is asked on (lib/assistant-chats.tsx), a chat opened again shows its saved lines, and a file goes into
 * the chat, where it is read once and searched for every question after. Outside the shell, nothing changes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AssistantAsk, AssistantConfig, AssistantFile, AssistantLinkRead, AssistantReply, AssistantReplyKind, AssistantTalkAsk, AssistantTurn } from './assistant-contract';
import { answerText, PEOPLE_HINT, peopleOf, peopleText, sourceHref, writtenOf, type ShownPeople, type ShownWritten } from './assistant-answer';
import type { AssistantChatAsk, AssistantChatLine, AssistantChatSummary, AssistantShown } from './assistant-chats-contract';
import { useChatsBridge } from './assistant-chats';
import { afterReply, attachProblem, formatBytes, isAssistantConfig, isAssistantReply, mimeOf, saysOff } from './assistant-chat';
import { linkReadOf } from './assistant-share';
import { isVoiceName, questionOf, VOICE_OFF } from './voice-notes';
import { mediaOf, NO_MEDIA, type ShownMedia } from './assistant-media';
import { assistantRoutes, useAssistantSite } from './assistant-site';
import { newId } from './new-id';

/** 0246: the chat's line when a voice note is on its way. */
const VOICE_SENT = 'Your voice note is on its way. Its words will be asked as your question once they are heard.';

export type ConfigRead =
  | { status: 'loading' }
  /** The admin turned the assistant off, or its library has nothing searched yet (the API's assistant/config.ts). */
  | { status: 'off' }
  /** The config could not be read: never taken to mean off. */
  | { status: 'unread' }
  | { status: 'on'; config: AssistantConfig; quick: { id: string; text: string }[] };

export interface ShownReply {
  kind: AssistantReplyKind;
  text: string;
  passages: { id: string; text: string; source: number }[];
  /** `own`: the customer's own attached file (`itemId` null). `page`: a PDF's page, null when the source names none.
   *  `pasted` (0248): a page whose link was pasted in the chat, opening at its own address. */
  sources: { n: number; title: string; own: boolean; page: number | null; href?: string; pasted?: true }[];
  visit: { id: string; path: string; href: string }[];
  file: AssistantReply['file'];
  /** What Talk says for it, and the quoted notes' pictures (lib/assistant-media.ts). */
  media: ShownMedia;
  /** 0245: written from the sources or the exact passages, long or not, its PDF (lib/assistant-answer.ts). */
  written?: ShownWritten;
  /** "What did someone do?", answered from the activity log by code: a signed-in member, in Costume AI only. */
  people?: ShownPeople;
  /** 0247: it rests on members-only or staff-only material, so it is not offered for sharing. */
  restricted?: true;
  /** 0248: the link pasted in the question, read or not, and why not (lib/assistant-share.ts linkReadOf). */
  link?: AssistantLinkRead;
}

/** How one question ended, for Talk (lib/useTalk.ts): what the reply says aloud, the failure's words, or a new page. */
export type AskSettled =
  /** `ownFile`: the reply quotes the file the visitor attached, whose words Talk says on the device only. */
  | { kind: 'reply'; entryId: string; spoken: string | null; ownFile?: boolean }
  | { kind: 'failed'; text: string }
  | { kind: 'dropped' };

/** A question asked by voice: the reply carries the words to say, and `onSettled` hears how it ended. */
export interface AskOptions { talk: true; onSettled: (settled: AskSettled) => void }

export type ChatEntry =
  | { id: string; kind: 'asked'; text: string; file: string | null }
  | { id: string; kind: 'looking' }
  /** One of the admin's fixed lines, said by the bot (a file accepted). */
  | { id: string; kind: 'line'; text: string }
  /** Said by the corner, not the bot: a lane chosen, a file refused. */
  | { id: string; kind: 'note'; text: string; problem: 'type' | 'size' | 'read' | null }
  | { id: string; kind: 'reply'; reply: ShownReply }
  /** The team-or-demo prompt: after silence, or after two searches in a row found nothing. */
  | { id: string; kind: 'prompt'; text: string; why: 'idle' | 'misses' }
  | { id: string; kind: 'failed'; text: string }
  /** The human assistant's own words (her greeting, a command's answer), or a command the person spoke to her: shown
   * in the chat when her settings say so (lib/human-assistant.ts). `name` is hers. Never sent to the library. */
  | { id: string; kind: 'voice'; by: 'her' | 'person'; name: string; text: string };

export interface Attached { id: string; file: File; name: string; size: number }

const LANE_KEY = 'costumeai.assistant.lane';
const UNREACHED = 'The assistant could not be reached. Try again.';

const readLane = (): string | null => { try { return window.sessionStorage.getItem(LANE_KEY); } catch { return null; } };
const writeLane = (id: string): void => { try { window.sessionStorage.setItem(LANE_KEY, id); } catch { /* a private window keeps nothing */ } };

function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      const comma = url.indexOf(',');
      if (comma < 0) reject(new Error('the file could not be read')); else resolve(url.slice(comma + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('the file could not be read'));
    reader.readAsDataURL(file);
  });
}

function shown(reply: AssistantReply, question: string): ShownReply {
  return {
    kind: reply.kind,
    text: reply.text,
    passages: reply.passages.map((p) => ({ id: newId(), text: p.text, source: p.source })),
    // The page's own words, and a pasted link's page (0248), come with no library item either; only a visitor's file is their own.
    sources: reply.sources.map((s) => {
      const href = sourceHref(s);
      return {
        n: s.n, title: s.title, own: s.itemId === null && s.from !== 'page' && s.from !== 'link', page: s.page ?? null,
        ...(href === undefined ? {} : { href }), ...(s.from === 'link' ? { pasted: true as const } : {}),
      };
    }),
    visit: reply.visit.map((v) => ({ id: newId(), path: v.path, href: v.href })),
    file: reply.file,
    media: mediaOf(reply, reply.sources),
    written: writtenOf(question, reply, newId),
    ...(reply.restricted === true ? { restricted: true as const } : {}),
    ...linkReadOf(reply),
  };
}

/** A people answer as a reply: its words in `text` for Talk and a saved chat, drawn by AssistantAnswer.tsx. */
function peopleReply(people: ShownPeople): ShownReply {
  return { kind: 'answer', text: peopleText(people), passages: [], sources: [], visit: [], file: null, media: NO_MEDIA, people };
}

/** The turns shown before a question, oldest first, at most six, for a follow-up to be understood (0245). */
function historyOf(entries: readonly ChatEntry[]): AssistantTurn[] {
  const turns: AssistantTurn[] = [];
  for (const e of entries) {
    if (e.kind === 'asked') turns.push({ from: 'person', text: e.text });
    else if (e.kind === 'reply') {
      const text = e.reply.people === undefined ? answerText(e.reply) : e.reply.text;
      if (text.trim() !== '') turns.push({ from: 'bot', text: text.slice(0, 4000) });
    }
  }
  return turns.slice(-6);
}

/**
 * A saved reply, shown again: as it was, without the pictures and the spoken words, which are not kept. One written
 * by AI comes back written (0245), never as a quotation; its PDF is not kept, so Print stands in for it.
 */
export function shownAgain(s: AssistantShown, question = ''): ShownReply {
  return {
    kind: s.kind,
    text: s.text,
    passages: s.passages.map((p) => ({ id: newId(), text: p.text, source: p.source })),
    sources: s.sources.map((x) => ({ n: x.n, title: x.title, own: x.itemId === null && x.from !== 'page' && x.from !== 'link', page: x.page ?? null })),
    visit: s.visit.map((v) => ({ id: newId(), path: v.path, href: v.href })),
    file: null,
    media: NO_MEDIA,
    ...(s.writtenBy === undefined ? {} : { written: writtenOf(question, s, newId) }),
    ...(s.restricted === true ? { restricted: true as const } : {}),
  };
}

/** A saved chat's lines, as the conversation shows them; each reply with the question it answered. */
export function entriesOf(lines: readonly AssistantChatLine[]): ChatEntry[] {
  let asked = '';
  return lines.map((l): ChatEntry => {
    if (l.role === 'visitor') {
      asked = l.text;
      return { id: newId(), kind: 'asked', text: l.text, file: null };
    }
    return l.sources === null ? { id: newId(), kind: 'line', text: l.text } : { id: newId(), kind: 'reply', reply: shownAgain(l.sources, asked) };
  });
}

/** The chat the API saved a question in, from its answer; null when it saved none. */
function savedChat(answer: unknown): AssistantChatSummary | null {
  if (typeof answer !== 'object' || answer === null || !('chat' in answer)) return null;
  const c = (answer as { chat: unknown }).chat;
  if (typeof c !== 'object' || c === null) return null;
  const o = c as Record<string, unknown>;
  return typeof o['id'] === 'string' && typeof o['pageKey'] === 'string' && typeof o['title'] === 'string' ? c as AssistantChatSummary : null;
}

export function useAssistant(path: string, typing: () => boolean): {
  read: ConfigRead;
  entries: ChatEntry[];
  laneId: string | null;
  chooseLane: (id: string) => void;
  attached: Attached | null;
  attach: (file: File) => void;
  detach: () => void;
  ask: (question: string, talk?: AskOptions) => void;
  /** The customer typed: a silence already being timed starts again (his `input` listener). */
  touched: () => void;
  /** The corner closed: nobody is left to nudge. */
  quiet: () => void;
  /** The human assistant's line, or a command spoken to her, shown in the chat (her settings' "show as text"). */
  voiced: (by: 'her' | 'person', name: string, text: string) => void;
} {
  const site = useAssistantSite();
  const routes = assistantRoutes(site);
  const home = site === null;
  const chats = useChatsBridge();
  const configAt = routes.config;
  const chatAt = routes.chat;
  const [read, setRead] = useState<ConfigRead>({ status: 'loading' });
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const entriesNow = useRef<ChatEntry[]>(entries);
  entriesNow.current = entries;
  const [laneId, setLaneId] = useState<string | null>(null);
  const [attached, setAttached] = useState<Attached | null>(null);
  const misses = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armed = useRef(false);
  /* Bumped when a new page starts a new conversation: a reply to the old one is dropped, not added to the new. */
  const generation = useRef(0);
  const typingNow = useRef(typing);
  typingNow.current = typing;
  const config = read.status === 'on' ? read.config : null;
  const configNow = useRef<AssistantConfig | null>(config);
  configNow.current = config;

  const stopIdle = useCallback((): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    armed.current = false;
  }, []);

  const armIdle = useCallback((): void => {
    stopIdle();
    const c = configNow.current;
    if (c === null || !(c.idleSeconds > 0)) return;
    const gen = generation.current;
    armed.current = true;
    timer.current = setTimeout(() => {
      timer.current = null;
      armed.current = false;
      /* His rule: somebody halfway through typing is not quiet. */
      if (gen !== generation.current || typingNow.current()) return;
      const now = configNow.current;
      if (now === null) return;
      setEntries((e) => [...e, { id: newId(), kind: 'prompt', text: now.messages.nudge, why: 'idle' }]);
    }, c.idleSeconds * 1000);
  }, [stopIdle]);

  /* The page's config, read again when the page changes; a new page is a new conversation. */
  useEffect(() => {
    let live = true;
    generation.current += 1;
    misses.current = 0;
    stopIdle();
    setEntries([]);
    setAttached(null);
    void (async () => {
      let next: ConfigRead;
      try {
        const r = await fetch(`${configAt}${encodeURIComponent(path)}`, { cache: 'no-store' });
        const body: unknown = await r.json().catch(() => null);
        if (r.ok && saysOff(body)) next = { status: 'off' };
        else if (r.ok && isAssistantConfig(body) && body.on) next = { status: 'on', config: body, quick: body.opening.quick.map((text) => ({ id: newId(), text })) };
        else next = { status: 'unread' };
      } catch {
        next = { status: 'unread' };
      }
      if (!live) return;
      setRead(next);
      if (next.status === 'on') {
        const stored = readLane();
        const lanes = next.config.lanes;
        setLaneId((lanes.find((l) => l.id === stored) ?? lanes[0])?.id ?? null);
      }
    })();
    return () => { live = false; };
  }, [path, stopIdle, configAt]);

  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);

  /* A chat opened by the shell (coming back to this page, a past chat, New chat): its lines are what is shown, and a
     reply still on its way to the chat shown before is dropped. */
  const openedToken = chats?.opened.token ?? 0;
  const openedLines = useRef<readonly AssistantChatLine[]>([]);
  openedLines.current = chats?.opened.lines ?? [];
  useEffect(() => {
    if (openedToken === 0) return;
    generation.current += 1;
    misses.current = 0;
    stopIdle();
    setAttached(null);
    setEntries(entriesOf(openedLines.current));
  }, [openedToken, stopIdle]);

  const chooseLane = useCallback((id: string): void => {
    const lane = config?.lanes.find((l) => l.id === id);
    if (lane === undefined || id === laneId) return;
    setLaneId(id);
    writeLane(id);
    setEntries((e) => [...e, { id: newId(), kind: 'note', text: `Lane: ${lane.name}`, problem: null }]);
  }, [config, laneId]);

  const attach = useCallback((file: File): void => {
    if (config === null) return;
    /* In the shell a file goes into the chat: read once, in the background, and searched for every question after.
       Its type is checked as before; its size against the website's own limit for this person (0244). */
    if (chats !== null) {
      /* 0246: a voice note goes into the chat by the website's voice-note rules (lib/voice-notes.ts, the store). */
      if (isVoiceName(file.name)) {
        if (chats.voiceNotes?.on !== true) {
          setEntries((e) => [...e, { id: newId(), kind: 'note', text: VOICE_OFF, problem: 'type' }]);
          return;
        }
        setEntries((e) => [...e, { id: newId(), kind: 'line', text: VOICE_SENT }]);
        void chats.addFile(file).then((refused) => {
          if (refused !== null) setEntries((e) => [...e, { id: newId(), kind: 'note', text: refused, problem: 'type' }]);
        });
        return;
      }
      if (attachProblem({ name: file.name, size: 0 }, config.maxFileMB)?.kind === 'type') {
        setEntries((e) => [...e, { id: newId(), kind: 'note', text: `${file.name}: ${config.messages.fileType}`, problem: 'type' }]);
        return;
      }
      const limitMB = chats.maxFileMB;
      if (file.size > limitMB * 1024 * 1024) {
        const text = `${file.name} (${formatBytes(file.size)}): ${config.messages.fileSize} The limit is ${limitMB} MB.`;
        setEntries((e) => [...e, { id: newId(), kind: 'note', text, problem: 'size' }]);
        return;
      }
      setEntries((e) => [...e, { id: newId(), kind: 'line', text: config.messages.fileOk }]);
      void chats.addFile(file).then((refused) => {
        if (refused !== null) setEntries((e) => [...e, { id: newId(), kind: 'note', text: refused, problem: 'type' }]);
      });
      return;
    }
    const problem = attachProblem(file, config.maxFileMB);
    if (problem?.kind === 'type') {
      setEntries((e) => [...e, { id: newId(), kind: 'note', text: `${file.name}: ${config.messages.fileType}`, problem: 'type' }]);
      return;
    }
    if (problem?.kind === 'size') {
      const text = `${file.name} (${formatBytes(file.size)}): ${config.messages.fileSize} The limit is ${problem.limitMB} MB.`;
      setEntries((e) => [...e, { id: newId(), kind: 'note', text, problem: 'size' }]);
      return;
    }
    setAttached({ id: newId(), file, name: file.name, size: file.size });
    setEntries((e) => [...e, { id: newId(), kind: 'line', text: config.messages.fileOk }]);
  }, [config, chats]);

  const detach = useCallback((): void => setAttached(null), []);

  const ask = useCallback((question: string, talk?: AskOptions): void => {
    const q = question.trim();
    if (q === '' || config === null) {
      talk?.onSettled({ kind: 'dropped' });
      return;
    }
    stopIdle();
    const gen = generation.current;
    const looking = newId();
    const sending = attached;
    const history = historyOf(entriesNow.current);
    setAttached(null);
    setEntries((e) => [...e, { id: newId(), kind: 'asked', text: q, file: sending?.name ?? null }, { id: looking, kind: 'looking' }]);
    const settle = (entry: ChatEntry, after: (() => void) | null): void => {
      if (gen !== generation.current) {
        talk?.onSettled({ kind: 'dropped' });
        return;
      }
      setEntries((e) => e.map((x) => (x.id === looking ? entry : x)));
      after?.();
      if (talk === undefined) return;
      if (entry.kind === 'reply') {
        talk.onSettled({ kind: 'reply', entryId: entry.id, spoken: entry.reply.media.spoken, ownFile: entry.reply.sources.some((s) => s.own) });
      }
      else talk.onSettled({ kind: 'failed', text: entry.kind === 'failed' || entry.kind === 'note' ? entry.text : UNREACHED });
    };
    void (async () => {
      let file: AssistantFile | undefined;
      if (sending !== null) {
        try {
          file = { name: sending.name, type: mimeOf(sending.name, sending.file.type), data: await base64Of(sending.file) };
        } catch {
          settle({ id: looking, kind: 'note', text: `${sending.name} could not be read by this browser, so nothing was sent. Attach it again.`, problem: 'read' }, null);
          return;
        }
      }
      /* In Costume AI, "what did <member> do this week?" is answered from the activity log, by code, for a member who
         may read it (POST /api/activity-log/ask). Anybody else is refused there, and asks the library as before. */
      if (home && file === undefined && PEOPLE_HINT.test(q)) {
        const people = await fetch('/api/activity-log/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q }) })
          .then(async (r) => (r.ok ? peopleOf(q, await r.json().catch(() => null)) : null))
          .catch(() => null);
        if (people !== null) {
          settle({ id: looking, kind: 'reply', reply: peopleReply(people) }, () => { misses.current = 0; armIdle(); });
          return;
        }
      }
      /* In the shell: the chat it is saved in, and the words of the page it is asked on (read now, kept nowhere). */
      const page = chats === null ? null : await chats.readPage().catch(() => null);
      const body: AssistantAsk & AssistantTalkAsk & AssistantChatAsk = {
        question: q, path, ...(laneId === null ? {} : { laneId }), ...(file === undefined ? {} : { file }), ...(talk === undefined ? {} : { talk: true }),
        ...(history.length === 0 ? {} : { history }),
        ...(chats === null ? {} : { chatId: chats.chatId }), ...(page === null ? {} : { page }),
      };
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (chats !== null && chats.visitor !== null) headers['x-assistant-visitor'] = chats.visitor;
      try {
        const r = await fetch(chatAt, { method: 'POST', headers, body: JSON.stringify(body) });
        const answer: unknown = await r.json().catch(() => null);
        const chat = r.ok ? savedChat(answer) : null;
        if (chat !== null) chats?.saved(chat);
        if (r.ok && isAssistantReply(answer)) {
          settle({ id: looking, kind: 'reply', reply: shown(answer, q) }, () => {
            const next = afterReply(answer.kind, misses.current);
            misses.current = next.misses;
            if (next.prompt) setEntries((e) => [...e, { id: newId(), kind: 'prompt', text: config.messages.confused, why: 'misses' }]);
            if (next.idle) armIdle();
          });
          return;
        }
        /* The API's errors are worded for the person reading them (the contract); a 5xx or a broken body is not. */
        const said = r.status < 500 && typeof answer === 'object' && answer !== null && 'error' in answer && typeof answer.error === 'string' ? answer.error : UNREACHED;
        settle({ id: looking, kind: 'failed', text: said }, null);
      } catch {
        settle({ id: looking, kind: 'failed', text: UNREACHED }, null);
      }
    })();
  }, [config, attached, laneId, path, stopIdle, armIdle, chatAt, home, chats]);

  const touched = useCallback((): void => { if (armed.current) armIdle(); }, [armIdle]);

  /* 0246: a voice note sent in this visit is a question spoken: once its words are back, they are asked, once. */
  const heard = chats?.heard ?? null;
  const askedNotes = useRef(new Set<string>());
  const askNow = useRef(ask);
  askNow.current = ask;
  useEffect(() => {
    if (heard === null || askedNotes.current.has(heard.id)) return;
    askedNotes.current.add(heard.id);
    askNow.current(questionOf(heard.text));
  }, [heard]);

  /* The human assistant's line, or a command spoken to her, in the chat: never a question to the library. */
  const voiced = useCallback((by: 'her' | 'person', name: string, text: string): void => {
    const t = text.trim();
    if (t === '') return;
    setEntries((es) => [...es, { id: newId(), kind: 'voice', by, name, text: t }]);
  }, []);

  return { read, entries, laneId, chooseLane, attached, attach, detach, ask, touched, quiet: stopIdle, voiced };
}
