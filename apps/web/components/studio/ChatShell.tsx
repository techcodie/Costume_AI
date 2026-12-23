'use client';

/**
 * THE CHAT IN THREE SIZES, WITH ITS CHATS KEPT (0244) — drawn around the chat corner (StudioChat.tsx), which is
 * unchanged inside it but for three places this shell fills (`ChatShellSlots`).
 *
 *   Corner      the corner window, as it always was
 *   Side panel  the right half of the window, full height, the page still in view on the left
 *   Full view   the whole window: the person's past chats on the left, by the page each belongs to, newest first,
 *               and the conversation on the right
 *
 * One conversation in all three: switching size changes the layout only. Escape, in the side panel or the full view,
 * goes back to the corner; Close closes it and it opens in the corner next time. On a phone every size is the whole
 * screen. In this app the sizes are drawn here; in a website's frame (EmbedCorner.tsx) the website's page draws its
 * frame at the size asked (public/embed.js), and the full view's list is drawn inside it.
 *
 * Kept: the chat each page's questions are saved in (the page's newest opens when the person comes back, in a day
 * or in a month), New chat, past chats, deleting one (its files with it), and files added to the chat, read once in
 * the background with "Reading page 340 of 1000" and "Get the text". lib/assistant-chats.tsx keeps them.
 *
 * The look: the website's accent, font, corners, side and light or dark, as the admin set them, else as the
 * website's own page looks (lib/assistant-chats.tsx lookOf).
 */
import '../../app/studio-chat-shell.css';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ComponentProps } from 'react';

import type { AssistantChatFile } from '../../lib/assistant-chats-contract';
import {
  appVisitor, byPage, ChatsBridgeProvider, fileLine, lookOf, pageLabel, SYSTEM_FONTS, useChatStore, type ChatSize, type ChatsBridge, type ChatStore,
} from '../../lib/assistant-chats';
import { useAssistantSite } from '../../lib/assistant-site';
import { pageText } from '../../lib/page-text';
import { StudioChat } from './StudioChat';
import { StudioIcon } from './StudioIcon';

type Props = Omit<ComponentProps<typeof StudioChat>, 'shell'>;

const SIZES: readonly { id: ChatSize; label: string; box: string }[] = [
  { id: 'corner', label: 'Corner', box: 'M13 13h7v7h-7z' },
  { id: 'side', label: 'Side panel', box: 'M12 4h8v16h-8z' },
  { id: 'full', label: 'Full view', box: 'M4 4h16v16H4z' },
];

function SizeIcon({ box }: { box: string }): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d={box} fill="currentColor" stroke="none" />
    </svg>
  );
}

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

function Tools({ size, setSize, store, kept }: { size: ChatSize; setSize: (s: ChatSize) => void; store: ChatStore; kept: boolean }): React.ReactElement {
  return (
    <div className="sv-shell-tools">
      {kept ? (
        <button type="button" className="sv-shell-tool" onClick={store.newChat} title="New chat" aria-label="New chat" data-testid="chat-new">
          <StudioIcon n="plus" s={14} sw={2} />
        </button>
      ) : null}
      <div className="sv-shell-sizes" role="group" aria-label="Chat size">
        {SIZES.map((s) => (
          <button key={s.id} type="button" className="sv-shell-tool" aria-pressed={size === s.id} title={s.label} aria-label={s.label}
            onClick={() => setSize(s.id)} data-testid="chat-size" data-size={s.id}>
            <SizeIcon box={s.box} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Chats({ store }: { store: ChatStore }): React.ReactElement {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const groups = byPage(store.chats);
  const remove = async (id: string): Promise<void> => {
    setConfirming(null);
    setProblem(await store.removeChat(id));
  };
  return (
    <aside className="sv-shell-chats" aria-label="Your chats" data-testid="chat-list">
      <div className="sv-shell-chats-head">
        <b>Your chats</b>
        <button type="button" onClick={store.newChat} data-testid="chat-new-full"><StudioIcon n="plus" s={13} sw={2} /> New chat</button>
      </div>
      {problem === null ? null : <p className="sv-shell-bad" role="alert">{problem}</p>}
      {groups.length === 0 ? <p className="sv-shell-none">Your questions are kept here, by the page you asked them on.</p> : groups.map((g) => (
        <section key={g.pageKey} data-testid="chat-group" data-page={g.pageKey}>
          <h4>{pageLabel(g.pageKey)}</h4>
          <ul>
            {g.chats.map((c) => (
              <li key={c.id}>
                <button type="button" className="sv-shell-chat" aria-current={c.id === store.chatId ? 'true' : undefined}
                  onClick={() => void store.openChat(c.id)} data-testid="chat-item" data-chat-id={c.id}>
                  <span>{c.title}</span><small>{when(c.updatedAt)}</small>
                </button>
                {confirming === c.id ? (
                  <button type="button" className="sv-shell-del sv-shell-sure" onClick={() => void remove(c.id)} data-testid="chat-delete-sure">Delete</button>
                ) : (
                  <button type="button" className="sv-shell-del" onClick={() => setConfirming(c.id)} title="Delete this chat" aria-label={`Delete the chat “${c.title}”`}
                    data-testid="chat-delete"><StudioIcon n="close" s={12} sw={2} /></button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <small className="sv-shell-kept">
        {store.state?.signedIn === true ? 'Kept with your account.' : 'Kept in this browser, and deleted after a while.'} Deleting a chat deletes its files.
      </small>
    </aside>
  );
}

/** 0246: a voice note's words, shown under it on "Show the words" and hidden again on "Hide the words". */
function VoiceWords({ f, store, visitor }: { f: AssistantChatFile; store: ChatStore; visitor: string | null }): React.ReactElement {
  const [words, setWords] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = async (): Promise<void> => {
    if (shown) { setShown(false); return; }
    setProblem(null);
    if (words === null) {
      const r = await fetch(store.textHref(f.id), { cache: 'no-store', headers: visitor === null ? {} : { 'x-assistant-visitor': visitor } }).catch(() => null);
      const text = r !== null && r.ok ? await r.text().catch(() => null) : null;
      if (text === null) { setProblem('The words of this voice note could not be fetched. Try again.'); return; }
      setWords(text.trim());
    }
    setShown(true);
  };
  const id = `chat-voice-words-${f.id}`;
  return (
    <>
      <button type="button" onClick={() => void toggle()} aria-expanded={shown} aria-controls={id} data-testid="chat-voice-words-toggle">
        {shown ? 'Hide the words' : 'Show the words'}
      </button>
      {shown && words !== null ? <p id={id} className="sv-shell-words" data-testid="chat-voice-words">{words}</p> : null}
      {problem === null ? null : <small className="sv-shell-bad" role="alert">{problem}</small>}
    </>
  );
}

function Files({ store, visitor }: { store: ChatStore; visitor: string | null }): React.ReactElement | null {
  const [problem, setProblem] = useState<string | null>(null);
  if (store.files.length === 0) return null;
  const download = async (f: AssistantChatFile): Promise<void> => {
    setProblem(null);
    const r = await fetch(store.textHref(f.id), { headers: visitor === null ? {} : { 'x-assistant-visitor': visitor } }).catch(() => null);
    if (r === null || !r.ok) { setProblem(`The text of ${f.name} could not be fetched. Try again.`); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `${f.name.replace(/\.[^.]+$/, '')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const scope = store.state?.prefs.filesOn === 'site' ? 'on every page' : 'on the page they were added on';
  return (
    <div className="sv-shell-files" data-testid="chat-files">
      {store.files.map((f) => (
        <div key={f.id} className="sv-shell-file" data-testid="chat-file" data-status={f.status} data-file-id={f.id} data-kind={f.kind}>
          <StudioIcon n={f.kind === 'voice' ? 'wave' : 'file'} s={15} />
          <span>
            <b>{f.name}</b>
            <small data-testid="chat-file-line" role={f.status === 'failed' ? 'alert' : undefined}>{fileLine(f)}</small>
            {f.status === 'reading' && f.pagesTotal !== null ? <progress max={f.pagesTotal} value={f.pagesDone} aria-hidden="true" /> : null}
          </span>
          {f.status !== 'ready' ? null : f.kind === 'voice' ? <VoiceWords f={f} store={store} visitor={visitor} /> : (
            <button type="button" onClick={() => void download(f)} data-testid="chat-file-text">Get the text</button>
          )}
        </div>
      ))}
      {problem === null ? null : <small className="sv-shell-bad" role="alert">{problem}</small>}
      <small className="sv-shell-kept">Files answer questions {scope}.</small>
    </div>
  );
}

export function ChatShell(props: Props): React.ReactElement {
  const site = useAssistantSite();
  const appPath = usePathname();
  const path = site === null ? appPath : site.hostPath;
  const [ownVisitor, setOwnVisitor] = useState<string | null>(null);
  useEffect(() => { if (site === null) setOwnVisitor(appVisitor()); }, [site]);
  const visitor = site === null ? ownVisitor : site.visitor ?? null;
  const base = `/api/assistant-chats/${site === null ? 'home' : encodeURIComponent(site.publicId)}`;
  const store = useChatStore(base, path, visitor);
  const [size, setSize] = useState<ChatSize>('corner');
  const look = lookOf(store.state?.prefs.look ?? {}, site?.hostLook ?? null);

  /* In a website's frame, its page draws the frame at this size, on this side, and its button in this colour. */
  const layout = site?.layout;
  useEffect(() => { layout?.(size, look.side, look.accent); }, [layout, size, look.side, look.accent]);

  const readPage = useCallback(async (): Promise<{ text: string; title: string } | null> => {
    if (site !== null) return site.readPage === undefined ? null : site.readPage();
    const text = pageText(document.querySelector('main') ?? document.body);
    return text === null ? null : { text, title: document.title };
  }, [site]);

  const bridge = useMemo<ChatsBridge | null>(() => (visitor === null || store.status === 'unread' ? null : {
    chatId: store.chatId, opened: store.opened, visitor, readPage, saved: store.saved, addFile: store.addFile,
    maxFileMB: store.state?.prefs.maxFileMB ?? 5,
    voiceNotes: store.state?.voiceNotes ?? null, heard: store.heard,
  }), [visitor, store.status, store.chatId, store.opened, readPage, store.saved, store.addFile, store.state, store.heard]);

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || size === 'corner') return;
    e.stopPropagation();
    setSize('corner');
  };
  const style = {
    ...(look.accent === null ? {} : { '--sv-ac': look.accent }),
    ...(look.font === null ? {} : { '--sv-fb': `${look.font}, ${SYSTEM_FONTS}` }),
  } as React.CSSProperties;
  const kept = bridge !== null;
  return (
    <ChatsBridgeProvider value={bridge}>
      <div className="sv-shell" data-size={size} data-host={site === null ? 'app' : 'site'} data-side={look.side} data-theme={look.theme}
        data-corners={look.corners ?? undefined} data-chats={store.status} style={style} onKeyDown={onKeyDown} data-testid="chat-shell">
        <StudioChat {...props} shell={{
          tools: <Tools size={size} setSize={setSize} store={store} kept={kept} />,
          ...(kept ? { aside: <Chats store={store} />, tray: <Files store={store} visitor={visitor} /> } : {}),
          onClose: () => setSize('corner'),
        }} />
      </div>
    </ChatsBridgeProvider>
  );
}
