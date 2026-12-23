'use client';

/**
 * The chat corner (StudioChat.tsx), fetched once the page has loaded and the browser is idle, or at once when
 * somebody asks for it, rather than with every page.
 *
 * The corner brings the assistant, the helper, voice and Talk with it, and every page drawn in the studio frame used
 * to download and run all of that before its first screen. What the corner looks like and does is unchanged: this
 * decides only WHEN its code arrives. Its stylesheets stay here, so they load as they always did and the launcher
 * never draws unstyled.
 *
 * The two ways of opening it from elsewhere — the Support panel's "Chat with us" (STUDIO_CHAT_EVENT) and a question
 * from the command palette (HELPER_ASK_EVENT) — can fire before the code is here. They are held, the code is fetched
 * at once, and they are sent again as soon as the corner is listening, so a first click is never lost.
 */
import '../../app/studio-assistant.css';
import '../../app/studio-assistant-media.css';
import '../../app/studio-chat-shell.css';
/* Every stylesheet the corner's code brings is loaded HERE, with the page, and none arrives with the code
   (unit/lazy-chat-styles.test.ts holds this). One that arrived late made React hold the corner's first draw until
   it loaded, and a key typed into the page meanwhile was put back: "oilcloth" typed as the page opened kept only
   "h". */
import '../../app/studio-assistant-answer.css';
import '../../app/studio-assistant-rules.css';
import '../../app/studio-voice-notes.css';

import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';

import { HELPER_ASK_EVENT } from '../../lib/actions';
import { STUDIO_CHAT_EVENT } from '../../lib/studio-chat-event';
import { afterLoadWhenIdle } from '../../lib/when-idle';
import type { ChatShell } from './ChatShell';

/* The corner comes in its shell (ChatShell.tsx, 0244): its three sizes and its saved chats. */
type ChatProps = ComponentProps<typeof ChatShell>;

/** Kept for the page's lifetime, so a frame drawn again after a navigation shows the corner at once. */
let fetched: ComponentType<ChatProps> | null = null;

export function LazyStudioChat(props: ChatProps) {
  const [Chat, setChat] = useState<ComponentType<ChatProps> | null>(() => fetched);
  const held = useRef<{ type: string; detail: unknown }[]>([]);

  useEffect(() => {
    if (Chat !== null) {
      /* The corner is listening now — a child's effects run before its parent's — so it is sent what arrived while
         its code was on the way. The holding listeners were removed by the cleanup below, before this ran. */
      for (const e of held.current.splice(0)) window.dispatchEvent(new CustomEvent(e.type, { detail: e.detail }));
      return undefined;
    }
    let live = true;
    let asked = false;
    const load = (): void => {
      if (asked) return;
      asked = true;
      import('./ChatShell').then(
        (m) => { fetched = m.ChatShell; if (live) setChat(() => m.ChatShell); },
        () => { asked = false; },
      );
    };
    const hold = (e: Event): void => {
      held.current.push({ type: e.type, detail: e instanceof CustomEvent ? e.detail : undefined });
      load();
    };
    window.addEventListener(STUDIO_CHAT_EVENT, hold);
    window.addEventListener(HELPER_ASK_EVENT, hold);
    const cancel = afterLoadWhenIdle(load);
    return () => {
      live = false;
      cancel();
      window.removeEventListener(STUDIO_CHAT_EVENT, hold);
      window.removeEventListener(HELPER_ASK_EVENT, hold);
    };
  }, [Chat]);

  return Chat === null ? null : <Chat {...props} />;
}
