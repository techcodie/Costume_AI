'use client';

/**
 * SIR'S ASSISTANT, THE ADMIN SIDE (design/uploads/assistant-v1-19-dec.html, 19 December 2026): /admin ▸ Site ▸
 * Assistant. His six tabs, in his order and his words: Chatbot, Add data, Menus and links, Page openings, Bot
 * messages, Settings. Everything is read from and written to /v1/admin/cms/assistant (lib/assistant-contract.ts).
 * From his assistant v2 (22 December), an eighth: Human assistant, her voice and lines (0243, HumanAssistantTab.tsx).
 *
 * ONE ASSISTANT, MANY WEBSITES (0242). A seventh tab, Websites, adds the other websites the same chatbot serves,
 * publishes each, and gives its embed line. The website picked above the tabs is the one every tab reads and writes
 * (`?website=`): its own settings, lines, menus, lanes, page openings and library. This app is the first website,
 * and is picked to start with, so the page opens as it always did. Each tab is drawn afresh for each website, so a
 * half-typed draft for one is never saved to another.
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
import { Btn, Empty, Note, Tabs } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { AddDataTab } from './AddDataTab';
import { AnswerOptionsTab } from './AnswerOptionsTab';
import { CustomerRulesTab } from './CustomerRulesTab';
import { MenuLinksTab } from './MenuLinksTab';
import { ChatTab, type TryRequest } from './ChatTab';
import { HumanAssistantTab } from './HumanAssistantTab';
import { LetterheadTab } from './LetterheadTab';
import { MenusTab } from './MenusTab';
import { MessagesTab } from './MessagesTab';
import { atWebsite, PATH } from './model';
import { PagesTab } from './PagesTab';
import type { Method, TabProps } from './parts';
import { SettingsTab } from './SettingsTab';
import { ShareDemoTab } from './ShareDemoTab';
import { WebsitesTab } from './WebsitesTab';

const TABS = [
  { k: 'chat', l: 'Chatbot' },
  { k: 'add', l: 'Add data' },
  { k: 'menus', l: 'Menus and links' },
  { k: 'pages', l: 'Page openings' },
  { k: 'msgs', l: 'Bot messages' },
  { k: 'set', l: 'Settings' },
  { k: 'sites', l: 'Websites' },
  // The client's assistant v2, tab 07: AI-written answers, long answers as a PDF, and the letterhead (0245).
  { k: 'letter', l: 'Answers and letterhead' },
  // The client's assistant v2, tab 08 (22 December): her own settings, one row per website (0243).
  { k: 'human', l: 'Human assistant' },
  // The client's assistant v2, tabs 09–11 (0247): answer options, customer rules, menu links.
  { k: 'rag', l: 'Answer options' },
  { k: 'rules', l: 'Customer rules' },
  { k: 'links', l: 'Menu links' },
  // The client's assistant v2, tabs 13 and 15: sharing an answer, the demo page and its tutorials (0248).
  { k: 'share', l: 'Share and demo' },
] as const;
type Tab = (typeof TABS)[number]['k'];
const isTab = (k: string | undefined): k is Tab => TABS.some((t) => t.k === k);

/** His tab survives leaving the page and coming back, as Menus and pages' does; so does the website picked. */
let lastTab: Tab = 'chat';
let lastWebsite: string | null = null;

/**
 * One website's state, read once and again after every write. A re-read that fails keeps what is shown and says so.
 * `website` null: the server's first website, this app. Another website starts as "loading", never as the last one.
 */
function useAssistantState(website: string | null): { load: Load<AssistantAdminState>; refresh: () => Promise<string | null> } {
  const [load, setLoad] = useState<Load<AssistantAdminState>>({ state: 'loading' });
  const shown = useRef(false);
  const asked = useRef(website);
  const refresh = useCallback(async (): Promise<string | null> => {
    const l = await getJson<AssistantAdminState>(website === null ? PATH : atWebsite(PATH, website));
    // A read for a website no longer picked is dropped.
    if (asked.current !== website) return null;
    if (l.state === 'ok') {
      shown.current = true;
      setLoad(l);
      return null;
    }
    if (!shown.current) setLoad(l);
    return l.state === 'refused' ? l.error : null;
  }, [website]);
  useEffect(() => {
    asked.current = website;
    shown.current = false;
    setLoad({ state: 'loading' });
    void refresh();
  }, [website, refresh]);
  return { load, refresh };
}

export function Assistant({ initialTab }: { initialTab?: string }): React.ReactElement {
  const { toast } = useLayer();
  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : 'chat');
  /* The tab last open in this browser, when the address names none — after hydration, as Menus and pages does. */
  useEffect(() => { if (!isTab(initialTab)) setTab(lastTab); }, [initialTab]);
  useEffect(() => { lastTab = tab; }, [tab]);
  const [website, setWebsite] = useState<string | null>(lastWebsite);
  useEffect(() => { lastWebsite = website; }, [website]);
  const { load, refresh } = useAssistantState(website);
  const [tryReq, setTryReq] = useState<TryRequest | null>(null);
  const seq = useRef(0);
  /* The website every write is for: the one whose state is on screen. */
  const shownWebsite = load.state === 'ok' ? load.value.website.id : null;
  const pick = useCallback((id: string) => setWebsite(id), []);

  const write = useCallback(async <T,>(path: string, method: Method, body?: unknown): Promise<{ error: string | null; value: T | null }> => {
    if (shownWebsite === null) return { error: 'The website is still being read. Try again.', value: null };
    const r = await send<T>(atWebsite(`${PATH}${path}`, shownWebsite), method, body);
    if (r.error !== null) return { error: r.error, value: null };
    const stale = await refresh();
    if (stale !== null) toast(stale);
    return { error: null, value: r.value };
  }, [refresh, toast, shownWebsite]);

  const tryPage = useCallback((pageId: string) => {
    seq.current += 1;
    setTryReq({ pageId, seq: seq.current });
    setTab('chat');
  }, []);

  if (load.state === 'loading') return <Empty>Reading the assistant…</Empty>;
  if (load.state === 'refused') {
    return (
      <div className={cx('card')}>
        <Note>{load.error}</Note>
        {website === null ? null : <Btn onClick={() => setWebsite(null)} testId="cms-as-site-home">Back to this app’s assistant</Btn>}
      </div>
    );
  }
  const s = load.value;
  const props: TabProps = { s, write };

  return (
    <div data-testid="cms-assistant">
      <p className={cx('as-lead')}>
        A chatbot that answers only from the material you add, stays on costume topics, shows its source, links to the right menu, opens with a line that fits the page the customer is on, and offers your team or a demo when the customer goes quiet. With a website’s “Write answers with AI” on (Answers and letterhead), answers are written by AI from your library and show their sources; with it off, or whenever AI cannot answer, it quotes your library word for word and says so. These tabs control all of it.
      </p>
      <div className={cx('row as-site')} data-testid="cms-as-site-picker" data-site={s.website.id}>
        <label className={cx('sub')} htmlFor="cms-as-website">Website</label>
        <select id="cms-as-website" value={s.website.id} onChange={(e) => setWebsite(e.target.value)} style={{ width: 'auto' }} data-testid="cms-as-website">
          {s.websites.map((w) => <option key={w.id} value={w.id}>{w.home ? `${w.name} (this app)` : w.name}</option>)}
        </select>
        <span className={cx('sub')} data-testid="cms-as-site-line">
          {s.website.home ? 'This app’s own chat corner reads these tabs as they are saved.' : s.website.version === null
            ? 'Nothing published yet: publish it in Websites to show it.'
            : `Version ${s.website.version} is live${s.website.changed ? '; the tabs have changed since. Publish in Websites to show the change.' : '.'}`}
        </span>
      </div>
      <Tabs cur={tab} onPick={(k) => { if (isTab(k)) setTab(k); }} tabs={TABS.map((t) => ({ k: t.k, l: t.l }))} />
      {/* Every tab stays drawn while hidden, so a chat, a half-typed note or unsaved messages survive a look at another
          tab. Each is drawn afresh for another website (the key), so nothing typed for one is kept for the next. */}
      <div key={s.website.id}>
        <section className={cx('as-view')} hidden={tab !== 'chat'} data-testid="cms-as-view-chat"><ChatTab {...props} tryReq={tryReq} /></section>
        <section className={cx('as-view')} hidden={tab !== 'add'} data-testid="cms-as-view-add"><AddDataTab {...props} /></section>
        <section className={cx('as-view')} hidden={tab !== 'menus'} data-testid="cms-as-view-menus"><MenusTab {...props} /></section>
        <section className={cx('as-view')} hidden={tab !== 'pages'} data-testid="cms-as-view-pages"><PagesTab {...props} onTry={tryPage} /></section>
        <section className={cx('as-view')} hidden={tab !== 'msgs'} data-testid="cms-as-view-msgs"><MessagesTab {...props} /></section>
        <section className={cx('as-view')} hidden={tab !== 'set'} data-testid="cms-as-view-set"><SettingsTab {...props} /></section>
        <section className={cx('as-view')} hidden={tab !== 'sites'} data-testid="cms-as-view-sites"><WebsitesTab {...props} pick={pick} /></section>
        <section className={cx('as-view')} hidden={tab !== 'letter'} data-testid="cms-as-view-letter"><LetterheadTab website={s.website.id} /></section>
        <section className={cx('as-view')} hidden={tab !== 'human'} data-testid="cms-as-view-human"><HumanAssistantTab website={s.website.id} /></section>
        <section className={cx('as-view')} hidden={tab !== 'rag'} data-testid="cms-as-view-rag"><AnswerOptionsTab {...props} openLetterhead={() => setTab('letter')} /></section>
        <section className={cx('as-view')} hidden={tab !== 'rules'} data-testid="cms-as-view-rules"><CustomerRulesTab {...props} /></section>
        <section className={cx('as-view')} hidden={tab !== 'links'} data-testid="cms-as-view-links"><MenuLinksTab {...props} /></section>
        <section className={cx('as-view')} hidden={tab !== 'share'} data-testid="cms-as-view-share"><ShareDemoTab website={s.website.id} /></section>
      </div>
    </div>
  );
}
