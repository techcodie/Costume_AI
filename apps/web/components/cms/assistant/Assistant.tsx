'use client';

/**
 * SIR'S ASSISTANT, THE ADMIN SIDE (design/uploads/assistant-v1-19-dec.html, 19 December 2026): /admin ▸ Site ▸
 * Assistant. His six tabs, in his order and his words: Chatbot, Add data, Menus and links, Page openings, Bot
 * messages, Settings; and from his assistant v2 (22 December), Human assistant. Everything is read from and written to /v1/admin/cms/assistant (lib/assistant-contract.ts).
 *
 * The bot quotes the library and nothing else: no model writes an answer. His file ran in the browser on invented
 * sample passages, sizes and links; none of them is drawn here, and an empty library says so. The switch in Settings
 * puts the bot in the chat corner only while the library has something to quote: with nothing searched, the corner
 * stays the members' helper over the guides, and Add data says so.
 *
 * Where this departs from his file, and why:
 *   - His tabs saved into the browser as you typed. Here each thing saves to the server with its own Save, and says
 *     "Unsaved changes" until then: half-typed numbers ("1" of "12" seconds) are never sent, and a save that is
 *     refused says why.
 *   - His "Test a question" ranked menus by keywords in the browser. Here it asks the server what the bot itself
 *     would offer, so it can never disagree with the bot.
 *   - His "Reset everything" is not offered: it would delete the whole library, and nothing on the server does that
 *     in one step. "Reset all messages" puts his wording back into the form, kept once Save is pressed.
 *   - Adding a menu asks for its link as well, and adding a lane or a page asks for its details first: what is
 *     added is on the site at once, so it never goes live as "New lane" or with a link to nowhere.
 *   - "Add the app's help guides" is not in his file: it fills the library from the app's own help pages
 *     (the contract's import-guides), marked "App guide".
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AssistantAdminState } from '../../../lib/assistant-contract';
import { getJson, send, type Load } from '../api';
import { Empty, Note, Tabs } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { AddDataTab } from './AddDataTab';
import { ChatTab, type TryRequest } from './ChatTab';
import { HumanAssistantTab } from './HumanAssistantTab';
import { MenusTab } from './MenusTab';
import { MessagesTab } from './MessagesTab';
import { PATH } from './model';
import { PagesTab } from './PagesTab';
import type { Method, TabProps } from './parts';
import { SettingsTab } from './SettingsTab';

const TABS = [
  { k: 'chat', l: 'Chatbot' },
  { k: 'add', l: 'Add data' },
  { k: 'menus', l: 'Menus and links' },
  { k: 'pages', l: 'Page openings' },
  { k: 'msgs', l: 'Bot messages' },
  { k: 'set', l: 'Settings' },
  // The client's assistant v2, tab 08 (22 December): her own settings, in her own table (0243).
  { k: 'human', l: 'Human assistant' },
] as const;
type Tab = (typeof TABS)[number]['k'];
const isTab = (k: string | undefined): k is Tab => TABS.some((t) => t.k === k);

/** His tab survives leaving the page and coming back, as Menus and pages' does. */
let lastTab: Tab = 'chat';

/** The page's state, read once and again after every write. A re-read that fails keeps what is shown and says so. */
function useAssistantState(): { load: Load<AssistantAdminState>; refresh: () => Promise<string | null> } {
  const [load, setLoad] = useState<Load<AssistantAdminState>>({ state: 'loading' });
  const shown = useRef(false);
  const refresh = useCallback(async (): Promise<string | null> => {
    const l = await getJson<AssistantAdminState>(PATH);
    if (l.state === 'ok') {
      shown.current = true;
      setLoad(l);
      return null;
    }
    if (!shown.current) setLoad(l);
    return l.state === 'refused' ? l.error : null;
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { load, refresh };
}

export function Assistant({ initialTab }: { initialTab?: string }): React.ReactElement {
  const { toast } = useLayer();
  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : 'chat');
  /* The tab last open in this browser, when the address names none — after hydration, as Menus and pages does. */
  useEffect(() => { if (!isTab(initialTab)) setTab(lastTab); }, [initialTab]);
  useEffect(() => { lastTab = tab; }, [tab]);
  const { load, refresh } = useAssistantState();
  const [tryReq, setTryReq] = useState<TryRequest | null>(null);
  const seq = useRef(0);

  const write = useCallback(async <T,>(path: string, method: Method, body?: unknown): Promise<{ error: string | null; value: T | null }> => {
    const r = await send<T>(`${PATH}${path}`, method, body);
    if (r.error !== null) return { error: r.error, value: null };
    const stale = await refresh();
    if (stale !== null) toast(stale);
    return { error: null, value: r.value };
  }, [refresh, toast]);

  const tryPage = useCallback((pageId: string) => {
    seq.current += 1;
    setTryReq({ pageId, seq: seq.current });
    setTab('chat');
  }, []);

  if (load.state === 'loading') return <Empty>Reading the assistant…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const s = load.value;
  const props: TabProps = { s, write };

  return (
    <div data-testid="cms-assistant">
      <p className={cx('as-lead')}>
        A chatbot that answers only from the material you add, stays on costume topics, shows its source, links to the right menu, opens with a line that fits the page the customer is on, and offers your team or a demo when the customer goes quiet. It quotes your library word for word; nothing it says is written by a model. These tabs control all of it.
      </p>
      <Tabs cur={tab} onPick={(k) => { if (isTab(k)) setTab(k); }} tabs={TABS.map((t) => ({ k: t.k, l: t.l }))} />
      {/* Every tab stays drawn while hidden, so a chat, a half-typed note or unsaved messages survive a look at another tab. */}
      <section className={cx('as-view')} hidden={tab !== 'chat'} data-testid="cms-as-view-chat"><ChatTab {...props} tryReq={tryReq} /></section>
      <section className={cx('as-view')} hidden={tab !== 'add'} data-testid="cms-as-view-add"><AddDataTab {...props} /></section>
      <section className={cx('as-view')} hidden={tab !== 'menus'} data-testid="cms-as-view-menus"><MenusTab {...props} /></section>
      <section className={cx('as-view')} hidden={tab !== 'pages'} data-testid="cms-as-view-pages"><PagesTab {...props} onTry={tryPage} /></section>
      <section className={cx('as-view')} hidden={tab !== 'msgs'} data-testid="cms-as-view-msgs"><MessagesTab {...props} /></section>
      <section className={cx('as-view')} hidden={tab !== 'set'} data-testid="cms-as-view-set"><SettingsTab {...props} /></section>
      <section className={cx('as-view')} hidden={tab !== 'human'} data-testid="cms-as-view-human"><HumanAssistantTab /></section>
    </div>
  );
}
