'use client';

/**
 * SAVED CHATS, A VISITOR'S FILES AND THE CHAT'S LOOK, IN THE BROWSER (0244; lib/assistant-chats-contract.ts).
 *
 * The chat corner (components/studio/StudioChat.tsx) is drawn inside ChatShell.tsx, which keeps, for the page the
 * person is on: the chat questions are saved in, the person's past chats, the files added to the chat and how far
 * each has been read. It hands the conversation (lib/useAssistant.ts) what it needs through one context, `ChatsBridge`:
 * which chat to save in, the lines of a chat opened again, the page's words for each question, and where a file goes.
 * Absent (null), the conversation is exactly what it was: nothing saved, one file sent with one question.
 *
 * Whose chats: a signed-in member's in this app, by their session; anybody else's by a random id their browser keeps
 * (this app's own storage here; on a website, that website's page keeps it: public/embed.js). The server keeps only
 * its sha256.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import type {
  AssistantChat, AssistantChatFile, AssistantChatFileStarted, AssistantChatLine, AssistantChatsState, AssistantChatsVoiceState, AssistantChatSummary, AssistantLook,
  AssistantVoiceNotesFor,
} from './assistant-chats-contract';
import { durationOf, isVoiceName, VOICE_OFF, voiceFileLine, voiceTooBigLine, voiceTooLongLine } from './voice-notes';

export type ChatSize = 'corner' | 'side' | 'full';

/** What the conversation is handed by the shell. */
export interface ChatsBridge {
  /** The chat a question is saved in; null before the first question (the API starts one with it). */
  chatId: string | null;
  /** A chat opened (coming back to a page, a past chat picked, New chat): its lines replace what is shown. */
  opened: { token: number; lines: readonly AssistantChatLine[] };
  /** The visitor's random id, sent as `x-assistant-visitor`; null until known. */
  visitor: string | null;
  /** The words of the page the question is asked on, or null. */
  readPage: () => Promise<{ text: string; title: string } | null>;
  /** A question and its reply were saved in this chat. */
  saved: (chat: AssistantChatSummary) => void;
  /** A file added to the chat: null when it is on its way, else why not, in the person's words. */
  addFile: (file: File) => Promise<string | null>;
  /** The largest file this person may add (a visitor's or a member's, as the website set it). */
  maxFileMB: number;
  /** 0246: whether this person may send voice notes here, and the website's largest and longest; null before 0246. */
  voiceNotes: AssistantVoiceNotesFor | null;
  /** 0246: the words of the last voice note sent in this visit, once they are back: the chat asks what it says. */
  heard: { id: string; text: string } | null;
}

const Bridge = createContext<ChatsBridge | null>(null);
export const ChatsBridgeProvider = Bridge.Provider;
export function useChatsBridge(): ChatsBridge | null { return useContext(Bridge); }

/* ── the visitor's id, in this app ── */

const VISITOR_KEY = 'costumeai.visitor';
let memoryVisitor: string | null = null;

/** A random id: 32 hex digits. */
export function mintVisitor(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const VISITOR_SHAPE = /^[A-Za-z0-9_-]{16,100}$/;

/** This browser's id for the chat, minted once and kept; a private window that keeps nothing has one for the visit. */
export function appVisitor(): string {
  try {
    const kept = window.localStorage.getItem(VISITOR_KEY);
    if (kept !== null && VISITOR_SHAPE.test(kept)) return kept;
    const id = mintVisitor();
    window.localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    memoryVisitor ??= mintVisitor();
    return memoryVisitor;
  }
}

/* ── what is shown, worked out ── */

/** The look a website's page offers (public/embed.js reads it from the page's first button and its body). */
export interface HostLook { accent?: string; font?: string; radius?: string }

export interface ShownLook {
  accent: string | null;
  /** A font stack ending in the system's, so a font the frame does not have falls back. */
  font: string | null;
  corners: 'none' | 'small' | 'round' | null;
  side: 'right' | 'left';
  theme: 'light' | 'dark';
}

export const SYSTEM_FONTS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const FONT_SHAPE = /^[A-Za-z0-9 ,'"._-]{1,200}$/;

/** `rgb(…)`/`rgba(…)` or `#rrggbb` as `#rrggbb`; null for anything else, a see-through colour, or one too pale to read white on. */
export function accentOf(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const v = raw.trim().toLowerCase();
  let rgb: [number, number, number] | null = null;
  const hex = /^#([0-9a-f]{6})$/.exec(v);
  if (hex !== null) {
    const h = hex[1] ?? '';
    rgb = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  } else {
    const m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
    if (m === null) return null;
    const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    if (!(alpha > 0.5)) return null;
    rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  if (rgb.some((c) => !(c >= 0 && c <= 255))) return null;
  const [r, g, b] = rgb;
  const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (light > 0.82) return null;
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** A host's `font-family`, when it is a plain list of names. */
export function fontOf(raw: string | undefined): string | null {
  const v = (raw ?? '').trim();
  return v !== '' && FONT_SHAPE.test(v) ? v : null;
}

/** A host button's border-radius as the chat's corners: square, a little round, or round. */
export function cornersOf(raw: string | undefined): ShownLook['corners'] {
  const m = /^([\d.]+)px/.exec((raw ?? '').trim());
  if (m === null) return null;
  const px = Number(m[1]);
  return px < 2 ? 'none' : px <= 10 ? 'small' : 'round';
}

/** The look drawn: what the admin set wins; else the website's own, when "Use my website's look" is on; else the chat's. */
export function lookOf(admin: AssistantLook, host: HostLook | null): ShownLook {
  const site = admin.useSite !== false && host !== null ? host : null;
  return {
    accent: admin.accent ?? accentOf(site?.accent),
    font: admin.font ?? fontOf(site?.font),
    corners: admin.corners ?? cornersOf(site?.radius),
    side: admin.side ?? 'right',
    theme: admin.theme ?? 'light',
  };
}

/** A page key as a person reads it. */
export function pageLabel(pageKey: string): string {
  return pageKey === '*' ? 'Whole website' : pageKey === '/' ? 'Home page' : pageKey;
}

/** Past chats by the page they belong to: the page with the newest chat first, and newest first within each. */
export function byPage(chats: readonly AssistantChatSummary[]): { pageKey: string; chats: AssistantChatSummary[] }[] {
  const sorted = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  const groups = new Map<string, AssistantChatSummary[]>();
  for (const c of sorted) groups.set(c.pageKey, [...(groups.get(c.pageKey) ?? []), c]);
  return [...groups].map(([pageKey, list]) => ({ pageKey, chats: list }));
}

/** How far a file has been read, in words. */
export function fileLine(f: AssistantChatFile): string {
  if (f.kind === 'voice') return voiceFileLine(f);
  switch (f.status) {
    case 'waiting': return 'Sending…';
    case 'reading': return f.pagesTotal === null ? 'Reading…' : `Reading page ${Math.min(f.pagesDone + 1, f.pagesTotal)} of ${f.pagesTotal}`;
    case 'ready': {
      const pages = f.pagesTotal ?? f.pagesDone;
      return `Ready · ${pages} ${pages === 1 ? 'page' : 'pages'}`;
    }
    case 'failed': return f.reason ?? 'This file could not be read.';
  }
}

export const FILE_KINDS = /\.(pdf|docx|txt)$/i;
export const FILE_KINDS_LINE = 'Add a PDF, a Word file (.docx) or a text file. Scanned pages and photos can\'t be read yet.';

/* ── the shell's state ── */

export interface ChatStore {
  status: 'loading' | 'ready' | 'unread';
  state: (AssistantChatsState & Partial<AssistantChatsVoiceState>) | null;
  chatId: string | null;
  opened: ChatsBridge['opened'];
  files: AssistantChatFile[];
  chats: AssistantChatSummary[];
  openChat: (id: string) => Promise<void>;
  newChat: () => void;
  removeChat: (id: string) => Promise<string | null>;
  saved: (chat: AssistantChatSummary) => void;
  addFile: (file: File) => Promise<string | null>;
  textHref: (fileId: string) => string;
  /** 0246: see ChatsBridge.heard. */
  heard: ChatsBridge['heard'];
}

async function json<T>(r: Response | null): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  if (r === null) return { ok: false, error: 'The chat could not be reached. Try again.' };
  const body: unknown = await r.json().catch(() => null);
  if (r.ok && body !== null) return { ok: true, value: body as T };
  const said = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : null;
  return { ok: false, error: r.status < 500 && said !== null ? said : 'The chat could not be reached. Try again.' };
}

/**
 * The shell's chats for `path`: read again when the page changes (the page's newest chat opens), and each file being
 * read asked about every second and a half until it is ready or has failed.
 */
export function useChatStore(base: string, path: string, visitor: string | null): ChatStore {
  const [status, setStatus] = useState<ChatStore['status']>('loading');
  const [state, setState] = useState<ChatStore['state']>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [opened, setOpened] = useState<ChatsBridge['opened']>({ token: 0, lines: [] });
  const [files, setFiles] = useState<AssistantChatFile[]>([]);
  const [chats, setChats] = useState<AssistantChatSummary[]>([]);
  const chatNow = useRef<string | null>(null);
  chatNow.current = chatId;
  const pageNow = useRef<string | null>(null);
  pageNow.current = state?.pageKey ?? null;
  /* 0246: voice notes sent in this visit, whose words the chat asks once they are back (never a note of an old chat). */
  const toAsk = useRef(new Set<string>());
  const [heard, setHeard] = useState<ChatStore['heard']>(null);

  const headers = useCallback((extra?: Record<string, string>): Record<string, string> => ({
    ...(visitor === null ? {} : { 'x-assistant-visitor': visitor }), ...extra,
  }), [visitor]);

  const show = useCallback((chat: AssistantChat | null): void => {
    setChatId(chat?.id ?? null);
    setFiles(chat?.files ?? []);
    setOpened((o) => ({ token: o.token + 1, lines: chat?.messages ?? [] }));
  }, []);

  useEffect(() => {
    if (visitor === null) return undefined;
    let live = true;
    setStatus('loading');
    /* A question asked before the new page's chats are read starts a chat of its own, never the last page's. */
    setChatId(null);
    setFiles([]);
    void (async () => {
      const r = await fetch(`${base}?path=${encodeURIComponent(path)}`, { cache: 'no-store', headers: headers() }).catch(() => null);
      const got = await json<AssistantChatsState & Partial<AssistantChatsVoiceState>>(r);
      if (!live) return;
      if (!got.ok) { setStatus('unread'); return; }
      setState(got.value);
      setChats(got.value.chats);
      show(got.value.current);
      setStatus('ready');
    })();
    return () => { live = false; };
  }, [base, path, visitor, headers, show]);

  /* A file being read is asked about until it is done; nothing is asked when none is. */
  const reading = files.filter((f) => f.status === 'reading' || f.status === 'waiting').map((f) => f.id).join(',');
  useEffect(() => {
    if (reading === '') return undefined;
    let live = true;
    const t = setTimeout(() => {
      void (async () => {
        for (const id of reading.split(',')) {
          const r = await fetch(`${base}/files/${encodeURIComponent(id)}`, { cache: 'no-store', headers: headers() }).catch(() => null);
          const got = await json<AssistantChatFile>(r);
          if (!live) return;
          if (!got.ok) continue;
          setFiles((fs) => fs.map((f) => (f.id === got.value.id ? got.value : f)));
          const note = got.value;
          if (note.status !== 'reading' && note.status !== 'waiting' && toAsk.current.delete(note.id) && note.status === 'ready') {
            const words = await fetch(`${base}/files/${encodeURIComponent(note.id)}/text`, { cache: 'no-store', headers: headers() })
              .then(async (t) => (t.ok ? t.text() : null)).catch(() => null);
            /* Not gated on `live`: showing the note's new status re-runs this effect, and the words are still this note's. */
            if (words !== null && words.trim() !== '') setHeard({ id: note.id, text: words.trim() });
          }
        }
      })();
    }, 1500);
    return () => { live = false; clearTimeout(t); };
  }, [reading, base, headers, files]);

  const openChat = useCallback(async (id: string): Promise<void> => {
    const r = await fetch(`${base}/${encodeURIComponent(id)}`, { cache: 'no-store', headers: headers() }).catch(() => null);
    const got = await json<AssistantChat>(r);
    if (got.ok) show(got.value);
  }, [base, headers, show]);

  const newChat = useCallback((): void => show(null), [show]);

  const removeChat = useCallback(async (id: string): Promise<string | null> => {
    const r = await fetch(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers() }).catch(() => null);
    const got = await json<{ removed: true }>(r);
    if (!got.ok) return got.error;
    setChats((cs) => cs.filter((c) => c.id !== id));
    if (chatNow.current === id) show(null);
    return null;
  }, [base, headers, show]);

  const saved = useCallback((chat: AssistantChatSummary): void => {
    setChats((cs) => [chat, ...cs.filter((c) => c.id !== chat.id)]);
    /* A reply that arrives after the person moved to another page belongs to the old page's chat. */
    if (chat.id === chatNow.current || chat.pageKey === pageNow.current) setChatId(chat.id);
  }, []);

  const addFile = useCallback(async (file: File): Promise<string | null> => {
    /* 0246: a voice note, by the website's voice-note rules; its length read here, and checked again by the server. */
    const voice = isVoiceName(file.name) ? state?.voiceNotes ?? null : null;
    let seconds: number | null = null;
    if (isVoiceName(file.name)) {
      if (voice === null || !voice.on) return VOICE_OFF;
      if (file.size > voice.maxMB * 1024 * 1024) return voiceTooBigLine(file.name, voice.maxMB);
      if (file.size === 0) return `${file.name} is empty.`;
      seconds = await durationOf(file);
      if (seconds !== null && seconds > voice.maxMinutes * 60) return voiceTooLongLine(voice.maxMinutes);
    } else {
      if (!FILE_KINDS.test(file.name)) return `${file.name}: ${FILE_KINDS_LINE}`;
      const limit = state?.prefs.maxFileMB ?? 5;
      if (file.size > limit * 1024 * 1024) return `${file.name} is larger than ${limit} MB, the most this chat takes.`;
      if (file.size === 0) return `${file.name} is empty.`;
    }
    const r = await fetch(`${base}/files`, {
      method: 'POST', headers: headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({ chatId: chatNow.current, path, name: file.name, type: file.type, size: file.size, ...(seconds === null ? {} : { seconds }) }),
    }).catch(() => null);
    const got = await json<AssistantChatFileStarted>(r);
    if (!got.ok) return got.error;
    const started = got.value;
    saved(started.chat);
    setChatId(started.chat.id);
    setFiles((fs) => [...fs.filter((f) => f.id !== started.file.id), started.file]);
    const put = await fetch(started.upload.url, { method: 'PUT', body: file }).catch(() => null);
    if (put === null || !put.ok) {
      setFiles((fs) => fs.map((f) => (f.id === started.file.id ? { ...f, status: 'failed', reason: 'The file could not be sent. Add it again.' } : f)));
      return null;
    }
    const done = await fetch(`${base}/files/${encodeURIComponent(started.file.id)}/uploaded`, { method: 'POST', headers: headers() }).catch(() => null);
    const marked = await json<AssistantChatFile>(done);
    if (marked.ok && marked.value.kind === 'voice' && marked.value.status === 'reading') toAsk.current.add(marked.value.id);
    setFiles((fs) => fs.map((f) => (f.id === started.file.id ? (marked.ok ? marked.value : { ...f, status: 'failed', reason: marked.error }) : f)));
    return null;
  }, [base, headers, path, saved, state]);

  const textHref = useCallback((fileId: string): string => `${base}/files/${encodeURIComponent(fileId)}/text`, [base]);

  return { status, state, chatId, opened, files, chats, openChat, newChat, removeChat, saved, addFile, textHref, heard };
}
