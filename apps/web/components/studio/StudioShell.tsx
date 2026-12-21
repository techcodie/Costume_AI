'use client';

/**
 * THE TEACHER'S FRAME, 30 NOVEMBER — his top bar, his side menu of pastel
 * cards, his menu row and its dropdowns, around every page of the app.
 *
 * The markup is his, element for element, so his stylesheet (app/studio.css,
 * copied by scripts/studio-css.mts) draws it exactly; the behaviour is his
 * too — a dropdown opens on hover after 70 ms and closes 260 ms after the
 * pointer leaves, the side menu folds, his three colour dots switch the
 * frame between white, cream and light grey. What is the app's: where each
 * item goes, who is signed in, and every figure, which is real or absent.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { OPEN_CARE_EVENT, type CareContacts } from '../../lib/care';
import { applyTheme, currentTheme, DEFAULT_THEME, restoreBootAttributes, STUDIO_SIDE_STORAGE_KEY } from '../../lib/themes';
import type { NavCounts } from '../../lib/nav';
import { CODE_FRAME, addedKey, type Frame, type TopEntry } from '../../lib/site-menus';
import { chooseStudioTone, onStudioPrefs, readStudioPrefs } from '../../lib/studio-prefs';
import { STUDIO_ORDER, STUDIO_PATTERN, STUDIO_TOP, SV_COLOUR, type StudioGroup, type StudioMenu } from '../../lib/studio';
import { signOut as endSession } from '../../lib/sign-out';
import { useEvents } from '../../lib/use-events';
import { Arr, MixPanel, RegisterPanel } from './StudioMenuPanel';
import { ResearchIcon, StudioIcon } from './StudioIcon';
import { STUDIO_CHAT_EVENT } from '../../lib/studio-chat-event';
import { LazyStudioChat } from './LazyStudioChat';
import { ChatCornerAside } from './ChatCornerAside';
import { MenuRowMore } from './MenuRowMore';
import { afterLoadWhenIdle } from '../../lib/when-idle';

export interface StudioMe { name: string; roleLabel: string; plan: { name: string } | null }

/** A role's own bar (a tailor's, a student's): his buttons, holding that role's links. */
export type StudioBarItem =
  | { kind: 'menu'; menu: StudioMenu }
  | { kind: 'link'; key: string; label: string; href: string; testid: string }
  | { kind: 'research' };

type Up = 'search' | 'bell' | 'support' | 'lead';
type Tone = 'A' | 'B' | 'C';
const TONE_CLASS: Record<Tone, string> = { A: '', B: 'sv-tone-w', C: 'sv-tone-g' };

const read = (k: string): string | null => { try { return window.localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string): void => { try { window.localStorage.setItem(k, v); } catch { /* a private window keeps nothing; the default stands */ } };

/*
 * WHAT OPENS ON A CLICK (StudioPanels.tsx: the research box, Search, the bell, Support, Post a lead) is no first
 * screen's, so its code is fetched once the page has loaded and the browser is idle — or at once when one is opened
 * first. Kept for the page's lifetime, so a frame drawn again after a navigation has them at once. A panel asked for
 * before its code is here shows the moment it arrives; nothing else waits for it.
 */
type ClickPanels = typeof import('./StudioPanels');
let clickPanels: ClickPanels | null = null;

function useClickPanels(wanted: boolean): ClickPanels | null {
  const [panels, setPanels] = useState<ClickPanels | null>(() => clickPanels);
  useEffect(() => {
    if (panels !== null) return undefined;
    let live = true;
    let asked = false;
    const load = (): void => {
      if (asked) return;
      asked = true;
      import('./StudioPanels').then(
        (m) => { clickPanels = m; if (live) setPanels(m); },
        () => { asked = false; },
      );
    };
    if (wanted) load();
    const cancel = afterLoadWhenIdle(load);
    return () => { live = false; cancel(); };
  }, [panels, wanted]);
  return panels;
}

export function StudioShell({
  me, groups, bar, counts, menuCounts = {}, care, lit, active, show, chat, frame = CODE_FRAME, notice, children,
}: {
  me: StudioMe | null;
  groups: readonly StudioGroup[];
  /** Null: his full bar. Otherwise a role's own. */
  bar: readonly StudioBarItem[] | null;
  counts: NavCounts | null;
  /** Figures a page passes for menu entries (the Library's folders, a student's unread Chat), by key. */
  menuCounts?: Readonly<Record<string, number | null>>;
  care: CareContacts | null;
  /** The side-menu item this page lights. */
  lit: string | undefined;
  /** This page's own key: a role's own bar marks its link (his bar has no such mark). */
  active: string;
  /** Which of his top-bar utilities this account can use. */
  show: { lead: boolean; library: boolean; proposal: boolean; support: boolean; settings: boolean; help: boolean; newProject: boolean };
  /** His "Ask Costume AI" corner, now sir's assistant (StudioChat.tsx): the page it answers about, and who asks —
   *  null for a visitor or a guest, who have the assistant and not the members' helper. Null: no corner (Ask). */
  chat: { page: string; pageName: string; me: { name: string; email: string } | null } | null;
  /** His top bar and utility links as sir's CMS arranges them (lib/site-menus.ts); the code's when nothing is stored. */
  frame?: Frame;
  /** Calm notices (sample data, a trial's days), drawn in the top bar before the bell rather than as strips over the page. */
  notice?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const mrow = useRef<HTMLElement>(null);
  const tbE = useRef<HTMLDivElement>(null);
  const pnRef = useRef<HTMLDivElement>(null);
  const [tone, setTone] = useState<Tone>('B');
  /* His Settings › General › Reduce motion (lib/studio-prefs.ts): his `.reduce-motion` on the stage. */
  const [still, setStill] = useState(false);
  const [sbOff, setSbOff] = useState(false);
  /* Opened by hand: on a narrow window the side menu starts folded (app/studio-app.css) until this is set. */
  const [sbOn, setSbOn] = useState(false);
  const [cur, setCur] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  /* His pin: a double click on Costume AI Research keeps its box open until Close is pressed. */
  const [pinned, setPinned] = useState(false);
  const [pnPos, setPnPos] = useState<React.CSSProperties>({});
  const [up, setUp] = useState<Up | null>(null);
  const [upPos, setUpPos] = useState<React.CSSProperties>({});
  /* The button that opened a small panel gets focus back when Escape closes it. */
  const upOpener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [unread, setUnread] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /* The click-open panels' code (above): fetched at once if one is open, otherwise when the page is idle. */
  const panels = useClickPanels(up !== null || cur === 'rs');
  /* README rule 7: a control is disabled until React can answer it, so an early click is never swallowed. */
  const [hydrated, setHydrated] = useState(false);
  const ht = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lt = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ct = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tt = useRef<ReturnType<typeof setTimeout>>(undefined);

  /* What the boot script set on <html> (a stored theme, the hidden guides) is put back if a hydration
     rebuild dropped it — the frame's job since the old sidebar's (lib/themes.ts). */
  useLayoutEffect(() => {
    restoreBootAttributes();
    /* The app's own themes had a picker in the old sidebar; his frame has his three colour dots instead. A theme
       chosen before (Noir's light text, Marigold's faces) would sit in his white frame unreadable or in other
       fonts, so it gives way to the default, whose text and Inter are his. */
    if (currentTheme() !== DEFAULT_THEME) applyTheme(DEFAULT_THEME);
  }, []);

  useEffect(() => {
    setHydrated(true);
    const prefs = readStudioPrefs();
    setTone(prefs.tone);
    setStill(prefs.reduceMotion);
    if (read(STUDIO_SIDE_STORAGE_KEY) === 'off') setSbOff(true);
  }, []);
  /* The same two, chosen on Settings (or in another tab): the stage follows at once. */
  useEffect(() => onStudioPrefs((p) => { setTone(p.tone); setStill(p.reduceMotion); }), []);

  const say = useCallback((s: string) => {
    setToast(s);
    clearTimeout(tt.current);
    tt.current = setTimeout(() => setToast(null), 2200);
  }, []);
  const soon = useCallback((what: string) => say(`${what}: coming soon`), [say]);

  const readUnread = useCallback(async () => {
    const r = await fetch('/api/notifications/unread', { cache: 'no-store' }).catch(() => null);
    setUnread(r !== null && r.ok ? ((await r.json()) as { count: number }).count : null);
  }, []);
  useEffect(() => { if (me !== null) void readUnread(); }, [me, readUnread]);
  /* Signed out, there are no notifications to hear of: the stream and its 30-second re-read were each refused (401),
     every few seconds, on every public page (the UI sweep, 9 December 2026). */
  useEvents(me === null ? [] : ['notification'], () => { void readUnread(); });

  /*
   * What is open, mirrored for the handlers below. AN UPDATER FUNCTION MUST BE PURE: React calls it
   * again whenever it rebases a queued update — during a navigation's render, for one — and a timer,
   * a nested setState or a focus() inside it then runs mid-render. Closing a menu by Escape or a
   * click in the same event as a page's own router.replace (the moodboard studio's Customize and
   * Escape) left that navigation never committing. So the decisions read these refs, and every
   * setState below is a plain value.
   */
  const curRef = useRef<string | null>(null);
  const upRef = useRef<Up | null>(null);
  const pinnedRef = useRef(false);
  /* Every write goes through these, so a handler in the same event reads what was just set. */
  const putCur = useCallback((v: string | null) => { curRef.current = v; setCur(v); }, []);
  const putUp = useCallback((v: Up | null) => { upRef.current = v; setUp(v); }, []);

  /* His close(): the panel plays its closing animation for 170 ms, then hides. */
  const close = useCallback(() => {
    /* A hover that was about to open a dropdown does not, once it has been closed (a click, then Escape at once). */
    clearTimeout(ht.current);
    if (pinnedRef.current) { pinnedRef.current = false; setPinned(false); }
    if (curRef.current === null) return;
    putCur(null);
    setClosing(true);
    clearTimeout(ct.current);
    ct.current = setTimeout(() => { setClosing(false); setPnPos({}); }, 170);
  }, [putCur]);
  const closeUp = useCallback(() => putUp(null), [putUp]);

  /* His open(k, b): the dropdown spans the menu row's width, just below it — held to the window, as the row is. */
  const openMenu = useCallback((k: string) => {
    clearTimeout(ht.current);
    putUp(null);
    clearTimeout(ct.current);
    setClosing(false);
    const mr = mrow.current;
    if (mr !== null) {
      const m = mr.getBoundingClientRect();
      setPnPos({ top: `${m.bottom}px`, left: `${m.left}px`, right: `${document.documentElement.clientWidth - m.right}px` });
    }
    putCur(k);
  }, [putCur, putUp]);

  /* His openUp(u, b): a small panel under its button, kept inside the frame. */
  const openUp = useCallback((u: Up, b: HTMLElement) => {
    close();
    if (upRef.current === u) { putUp(null); return; }
    upOpener.current = b;
    const br = b.getBoundingClientRect();
    const l = Math.max(14, Math.min(br.right - 320, document.documentElement.clientWidth - 334));
    setUpPos({ left: `${l}px`, top: `${br.bottom + 8}px` });
    putUp(u);
  }, [close, putUp]);

  const sched = useCallback(() => {
    clearTimeout(lt.current);
    lt.current = setTimeout(() => {
      const hov = (e: Element | null): boolean => e !== null && e.matches(':hover');
      if (!hov(tbE.current) && !hov(mrow.current) && !hov(pnRef.current)) {
        /* His keep(): Research stays open while pinned, or while its box or link field holds your words. */
        const words = [...(pnRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.sv-ta, .sv-yt input') ?? [])].some((f) => f.value !== '');
        if (pinned || words) return;
        close();
      }
    }, 260);
  }, [close, pinned]);

  const hoverOpen = (k: string): void => {
    clearTimeout(ht.current);
    ht.current = setTimeout(() => { if (curRef.current !== k) openMenu(k); }, 70);
  };

  /* `openCare()` from anywhere in the app opens his Support panel, under its button. */
  useEffect(() => {
    const onCare = (): void => {
      const b = stage.current?.querySelector<HTMLElement>('[data-u="support"]');
      if (b !== null && b !== undefined) openUp('support', b);
    };
    window.addEventListener(OPEN_CARE_EVENT, onCare);
    return () => window.removeEventListener(OPEN_CARE_EVENT, onCare);
  }, [openUp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      close();
      if (upRef.current === null) return;
      putUp(null);
      upOpener.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, putUp]);

  const chooseTone = (t: Tone): void => {
    setTone(t);
    chooseStudioTone(t);
    say(t === 'B' ? 'White theme' : t === 'A' ? 'Cream theme' : 'Light grey theme');
  };
  /* The boot script's copy on <html> (lib/themes.ts) follows the choice, so it can never fold a menu opened by hand. */
  const side = (off: boolean): void => {
    setSbOff(off); setSbOn(!off); write(STUDIO_SIDE_STORAGE_KEY, off ? 'off' : 'on');
    if (off) document.documentElement.setAttribute('data-studio-side', 'off');
    else document.documentElement.removeAttribute('data-studio-side');
  };
  /* One click from every page: the top bar's Sign out, the side menu's and the account panel's all end here, and a
     second click while the first is on its way does nothing (lib/sign-out.ts). */
  const [signingOut, setSigningOut] = useState(false);
  const signOut = (): void => {
    if (signingOut) return;
    setSigningOut(true);
    void endSession();
  };
  /* The research box hands over the Research page's address, holding the question and what it is to be researched from. */
  const runResearch = (href: string): void => {
    close();
    router.push(href);
  };

  /* His mousemove: the pointer's position on a hovered button, for its glow. */
  const glow = (e: React.MouseEvent): void => {
    const c = (e.target as Element).closest('.sv-mrow .sv-nb, .sv-uu button, .sv-mxl .sv-cta, .sv-cmp2 .sv-rb button, .sv-cmp2 .sv-outs .sv-o, .sv-cmp2 .sv-try button');
    if (!(c instanceof HTMLElement)) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--sv-mx', `${e.clientX - r.left}px`);
    c.style.setProperty('--sv-my', `${e.clientY - r.top}px`);
  };

  const pin = (e: React.MouseEvent): void => {
    if (cur !== 'rs' || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    pinnedRef.current = true;
    setPinned(true);
    say('Pinned. It stays open until you press Close');
  };

  /* His bar's numbering follows the arranged order: the menus and links before and after Research, counted in turn. */
  const barNo = new Map(frame.top.filter((e) => e.kind !== 'research').map((e, x) => [e.kind === 'menu' ? e.k : e.id, x + 1] as const));
  /* A menu the admin renamed keeps its new name in its own dropdown; My Library and Send proposal take their link's. */
  const renamed = new Map<string, string>([
    ...frame.top.flatMap((e) => (e.kind === 'menu' ? [[e.k, e.label] as const] : [])),
    ...frame.utility.flatMap((u) => (u.kind === 'code' && (u.k === 'lib' || u.k === 'prop') ? [[u.k, u.label] as const] : [])),
  ]);
  const nb = (k: string, label?: string): React.ReactElement | null => {
    const m = STUDIO_TOP[k];
    if (m === undefined) return null;
    const idx = barNo.get(k) ?? (STUDIO_ORDER as readonly string[]).indexOf(k) + 1;
    return (
      <button key={k} type="button" className={`sv-nb${cur === k ? ' sv-on' : ''}`} data-k={k}
        style={{ '--sv-c': m.c, '--sv-tint': `${m.c}22` } as React.CSSProperties}
        aria-expanded={cur === k} aria-haspopup="true" data-testid={`menu-${k}`}
        onMouseEnter={() => hoverOpen(k)} onClick={() => { if (cur !== k) openMenu(k); }}>
        <span className="sv-nn">{String(idx).padStart(2, '0')}</span>
        <span className="sv-th" style={{ '--sv-pat': STUDIO_PATTERN[k] ?? '' } as React.CSSProperties}><StudioIcon n={m.i} s={17} /></span>
        <span className="sv-ib"><StudioIcon n={m.i} s={18} /></span>
        <span className="sv-tx">{label ?? m.n}</span>
        <i className="sv-cv"><StudioIcon n="chev" s={13} /></i>
      </button>
    );
  };
  const research = frame.top.find((e): e is Extract<TopEntry, { kind: 'research' }> => e.kind === 'research');
  const rs = (
    <button key="rs" type="button" className={`sv-nb sv-rs${cur === 'rs' ? ' sv-on' : ''}`} data-k="rs" style={{ '--sv-c': SV_COLOUR.research } as React.CSSProperties}
      aria-expanded={cur === 'rs'} data-testid="workspace-ai-research"
      onClick={() => { if (cur !== 'rs') openMenu('rs'); }} onDoubleClick={pin}>
      <span className="sv-rsi"><ResearchIcon s={20} /></span>
      <span className="sv-tx">{research?.label ?? 'Costume AI Research'}</span>
      <i className="sv-cv"><StudioIcon n="chev" s={13} /></i>
    </button>
  );
  /* A page the side menu holds is the side menu's to mark; the bar marks only what it alone holds. */
  const sideHolds = groups.some((g) => g.items.some((i) => i.key === active));
  const roleMenus = new Map((bar ?? []).flatMap((b) => (b.kind === 'menu' ? [[b.menu.k, b.menu] as const] : [])));
  const roleBtn = (b: StudioBarItem, x: number): React.ReactElement => {
    if (b.kind === 'research') return rs;
    if (b.kind === 'menu') return nb(b.menu.k) ?? (
      <button key={b.menu.k} type="button" className={`sv-nb${cur === b.menu.k ? ' sv-on' : ''}`} data-k={b.menu.k}
        style={{ '--sv-c': b.menu.c, '--sv-tint': `${b.menu.c}22` } as React.CSSProperties} data-testid={`menu-${b.menu.k}`}
        onMouseEnter={() => hoverOpen(b.menu.k)} onClick={() => openMenu(b.menu.k)}>
        <span className="sv-nn">{String(x + 1).padStart(2, '0')}</span>
        <span className="sv-ib"><StudioIcon n={b.menu.i} s={18} /></span>
        <span className="sv-tx">{b.menu.n}</span>
        <i className="sv-cv"><StudioIcon n="chev" s={13} /></i>
      </button>
    );
    return (
      <Link key={b.key} href={b.href} className={`sv-nb sv-a${b.key === active ? ' sv-on' : ''}`} data-k={b.key} data-testid={b.testid}
        aria-current={b.key === active && !sideHolds ? 'page' : undefined}>
        <span className="sv-nn">{String(x + 1).padStart(2, '0')}</span>
        <span className="sv-tx">{b.label}</span>
        {typeof menuCounts[b.key] === 'number' ? <span className="sv-bb" data-testid={`${b.testid}-count`}>{menuCounts[b.key]}</span> : null}
      </Link>
    );
  };

  /* An item the admin added to his bar: a link to its published page, drawn as his bar's own links are. */
  const topEntry = (e: TopEntry): React.ReactElement | null => {
    if (e.kind === 'research') return rs;
    if (e.kind === 'menu') return nb(e.k, e.label);
    return (
      <Link key={e.id} href={e.href} className={`sv-nb sv-a${`p-${e.href.replace(/^\/p\//, '')}` === active ? ' sv-on' : ''}`} data-k={addedKey(e.id)} data-testid={`menu-${addedKey(e.id)}`}>
        <span className="sv-nn">{String(barNo.get(e.id) ?? 0).padStart(2, '0')}</span>
        <span className="sv-tx">{e.label}</span>
      </Link>
    );
  };
  const researchAt = frame.top.findIndex((e) => e.kind === 'research');
  const barLeft = researchAt < 0 ? frame.top : frame.top.slice(0, researchAt);
  const barRight = researchAt < 0 ? [] : frame.top.slice(researchAt + 1);

  const menuOf = (k: string): StudioMenu | undefined => {
    const m = STUDIO_TOP[k] ?? roleMenus.get(k);
    const n = renamed.get(k);
    return m === undefined || n === undefined || roleMenus.has(k) ? m : { ...m, n };
  };
  /* The research box's panel shows once its code is here (useClickPanels), so it never opens empty. */
  const shown = (cur !== null && (cur !== 'rs' || panels !== null)) || closing;
  const pnClass = `sv-pn${shown ? ' sv-show' : ''}${cur === 'rs' ? ' sv-cmpw' : shown ? ' sv-dd' : ''}${closing ? ' sv-closing' : ''}${pinned ? ' sv-pinned' : ''}`;
  const stageClass = `sv-stage sv-var sv-v3 sv-sk-big sv-dk-mix${TONE_CLASS[tone] === '' ? '' : ` ${TONE_CLASS[tone]}`}${sbOff ? ' sv-sb-off' : ''}${sbOn ? ' sv-sb-on' : ''}${still ? ' sv-reduce-motion' : ''}`;

  return (
    <div className="sv-root">
      <div ref={stage} className={stageClass} data-dk="mix" data-hf="mix" data-testid="studio-frame" data-tone={tone} onMouseMove={glow}>
        <div ref={tbE} className="sv-tb sv-own" onMouseEnter={() => clearTimeout(lt.current)} onMouseLeave={() => { clearTimeout(ht.current); sched(); }}>
          <div className="sv-ub">
            <span className="sv-lg"><StudioIcon n="spark" s={19} sw={1.8} /></span>
            <span className="sv-ubt"><b>CostumeAI Studio</b><small>Designer House</small></span>
            <button type="button" className="sv-sbtog" data-sbtoggle="" title="Show or hide the side menu" aria-label="Show or hide the side menu"
              aria-pressed={!sbOff} disabled={!hydrated} data-testid="sidebar-menu"
              onClick={() => {
                /* Shown now: opened by hand, or not folded on a window wide enough to show it unasked. */
                const shown = !sbOff && (sbOn || window.matchMedia('(min-width: 768px)').matches);
                side(shown);
              }}>
              <StudioIcon n="menu" s={17} sw={2} />
            </button>
          </div>
          <div className="sv-tbr">
            <span className="sv-thm" role="group" aria-label="Colour theme" data-testid="theme-picker">
              {([['B', 'w', 'White (default)'], ['A', 'a', 'Cream (original colours)'], ['C', 'g', 'Light grey']] as const).map(([t, c, title]) => (
                <button key={t} type="button" disabled={!hydrated} className={`sv-td sv-${c}${tone === t ? ' sv-on' : ''}`} data-tone={t} title={title} aria-label={title}
                  aria-pressed={tone === t} onClick={() => chooseTone(t)} data-testid={`studio-tone-${t}`} />
              ))}
            </span>
            <button type="button" disabled={!hydrated} className="sv-tbi" data-u="search" title="Search" aria-label="Search" onClick={(e) => openUp('search', e.currentTarget)} data-testid="studio-search">
              <StudioIcon n="search" s={17} />
            </button>
            <div className="sv-uu ">
              {/* His utility links in the order, with the names, sir's CMS gives them; each still shown only where this
                  account can use it. The label is the button's accessible name too: one name, said and shown. */}
              {frame.utility.map((u) => {
                if (u.kind === 'link') {
                  return (
                    <Link key={u.id} href={u.href} className="sv-ub-b sv-a" data-tip={u.label} data-testid={`studio-${addedKey(u.id)}`}>
                      <span className="sv-ui"><StudioIcon n="arrow" s={16} /></span><span className="sv-ul">{u.label}</span>
                    </Link>
                  );
                }
                switch (u.k) {
                  case 'support': return show.support ? (
                    <button key="support" type="button" disabled={!hydrated} className="sv-ub-s" data-u="support" data-tip={u.label} aria-label={u.label} aria-expanded={up === 'support'} onClick={(e) => openUp('support', e.currentTarget)} data-testid="care-strip-care">
                      <span className="sv-ui"><StudioIcon n="headset" s={17} /></span><span className="sv-ul">{u.label}</span><i className="sv-dot" /><span className="sv-kb">S</span>
                    </button>
                  ) : null;
                  case 'lead': return show.lead ? (
                    <button key="lead" type="button" disabled={!hydrated} className="sv-ub-l" data-u="lead" data-tip={u.label} aria-label={u.label} aria-expanded={up === 'lead'} onClick={(e) => openUp('lead', e.currentTarget)} data-testid="studio-post-lead">
                      <span className="sv-ui"><StudioIcon n="plus" s={17} sw={2.2} /></span><span className="sv-ul">{u.label}</span><span className="sv-kb">P</span>
                    </button>
                  ) : null;
                  case 'prop': return show.proposal ? (
                    <button key="prop" type="button" disabled={!hydrated} className={`sv-ub-b${cur === 'prop' ? ' sv-on' : ''}`} data-k="prop" data-tip={u.label}
                      onMouseEnter={() => hoverOpen('prop')} onClick={() => openMenu('prop')} data-testid="menu-prop">
                      <span className="sv-ui"><StudioIcon n="send" s={16} /></span><span className="sv-ul">{u.label}</span>
                    </button>
                  ) : null;
                  case 'lib': return show.library && !roleMenus.has('library') ? (
                    <button key="lib" type="button" disabled={!hydrated} className={`sv-ub-b${cur === 'lib' ? ' sv-on' : ''}`} data-k="lib" data-tip={u.label}
                      onMouseEnter={() => hoverOpen('lib')} onClick={() => openMenu('lib')} data-testid="menu-library">
                      <span className="sv-ui"><StudioIcon n="book" s={16} /></span><span className="sv-ul">{u.label}</span>
                    </button>
                  ) : null;
                  case 'notepad': return (
                    <button key="notepad" type="button" disabled={!hydrated} className="sv-ub-b" data-note="" data-tip={u.label} onClick={() => { router.push('/notes?new=1'); }} data-testid="studio-notepad">
                      <span className="sv-ui"><StudioIcon n="notepad" s={16} /></span><span className="sv-ul">{u.label}</span>
                    </button>
                  );
                  /* His Register is for a visitor. Signed in, the same button is the account's menu (who you are, your
                     studios, Sign out), so it says Account and shows a person, not a plus. */
                  case 'reg': return (
                    <button key="reg" type="button" disabled={!hydrated} className={`sv-ub-l sv-ub-r${cur === 'reg' ? ' sv-on' : ''}`} data-k="reg" data-tip={me === null ? u.label : 'Account'}
                      onMouseEnter={() => hoverOpen('reg')} onClick={() => openMenu('reg')} data-testid="studio-register" data-signed-in={me === null ? 'false' : 'true'}>
                      <span className="sv-ui">{me === null ? <StudioIcon n="plus" s={17} sw={2.2} /> : <StudioIcon n="user" s={17} sw={2} />}</span><span className="sv-ul">{me === null ? u.label : 'Account'}</span>
                    </button>
                  );
                }
                return null;
              })}
              {/* Sign out in one click, wherever the person is: outside his configurable list, so no menu setting can
                  hide it, and its word is always shown (studio-app.css), never only an icon. */}
              {me === null ? null : (
                <button type="button" disabled={!hydrated || signingOut} className="sv-ub-b sv-so" onClick={signOut} data-testid="topbar-sign-out">
                  <span className="sv-ui"><StudioIcon n="arrowr" s={16} sw={2} /></span><span className="sv-ul">Sign out</span>
                </button>
              )}
            </div>
            {notice == null ? null : <span className="sv-tbn" data-testid="topbar-notices">{notice}</span>}
            {me === null ? null : (
              <button type="button" disabled={!hydrated} className="sv-tbi" data-u="bell" title={unread === null ? 'Notifications' : `Notifications, ${unread} unread`} onClick={(e) => openUp('bell', e.currentTarget)}
                aria-label={unread === null ? 'Notifications' : `Notifications, ${unread} unread`} data-testid="bell-button">
                <StudioIcon n="bell" s={17} />
                {unread !== null && unread > 0 ? <span className="sv-bb" data-testid="bell-count">{unread}</span> : null}
              </button>
            )}
          </div>
        </div>
        <div className="sv-body">
          <button type="button" disabled={!hydrated} className="sv-opn sv-own" data-sbopen="" aria-label="Show the side menu" onClick={() => side(false)}><StudioIcon n="menu" s={16} /></button>
          <aside className="sv-sb sv-own" data-sb="" data-testid="sidebar" aria-label="Sections">
            {/* The app's navigation landmark, around everything of his inside the side menu: an unstyled block, and
                his cards stay the side menu's 3rd to 8th children, which his grey tone colours by. */}
            <nav aria-label="Designer sections">
              <div className="sv-top">
                <div className="sv-brand">
                  <span className="sv-bn" data-bn="" data-testid="sidebar-profile-name">{me === null ? 'Guest workspace' : `${me.name}'s workspace`}</span>
                  <small className="sv-bwho" data-bwho="">
                    {me === null
                      ? <><span className="sv-bw-r">Not signed in</span><Link href="/sign-in" className="sv-l" data-testid="sidebar-sign-in"><u data-auth="login">Login</u></Link></>
                      : <><span className="sv-bw-r">{me.roleLabel}</span><u data-signout="" role="button" tabIndex={0} onClick={signOut}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') signOut(); }} data-testid="sidebar-sign-out">Sign out</u>
                          {me.plan === null ? null : <Link href="/plans" className="sv-l" data-testid="plan-chip"><u>{me.plan.name} plan ›</u></Link>}</>}
                  </small>
                </div>
                <button type="button" disabled={!hydrated} className="sv-x" data-sbclose="" title="Collapse" aria-label="Collapse" onClick={() => side(true)}><StudioIcon n="close" s={14} /></button>
              </div>
              {/* A guest starts no production (the API refuses them one), so a guest has no New Project: it opened a form
                  that could not save, whose Cancel led into the studio's own pages (the UI sweep, 9 December 2026). An
                  empty, hidden stand-in keeps his cards the 3rd to 8th children, which his grey tone colours by. */}
              {show.newProject
                ? <Link href="/projects/new" className="sv-newp sv-a" data-testid="sidebar-new-project">+ New Project</Link>
                : <span hidden />}
              {groups.map((g, gi) => {
                /* His side menu stays folded to three items whatever page is open (7 December): a group opens only when
                   somebody asks it to. The open page is still marked, its group's card is lit, and — folded or not — its
                   item stays in view, so the menu always shows where you are; "+N more" counts only what is hidden. */
                const expanded = open[g.slug] ?? false;
                const hiddenWhenShut = g.items.filter((i, x) => x > 2 && i.key !== lit).length;
                return (
                  <div key={g.slug} className={`sv-bg${expanded ? '' : ' sv-shut'}`} style={{ '--sv-c': g.c, '--sv-bgc': g.bg } as React.CSSProperties}
                    data-testid={`sidebar-group-${g.slug}`}>
                    <div className="sv-bgt">
                      <span className="sv-tile"><StudioIcon n={g.i} s={17} /></span>
                      {/* A group an admin added in the CMS has no page of its own: its title is not a link. */}
                      {g.hub === false
                        ? <span className="sv-bn" data-testid={`sidebar-hub-${g.slug}`}><b>{g.n}</b></span>
                        : <Link href={`/studio/${g.slug}`} className="sv-bn sv-a" data-hub={gi} title={`Open ${g.n}`} data-testid={`sidebar-hub-${g.slug}`}><b>{g.n}</b></Link>}
                      {/* His card's total ("253 sheets") is a prototype's example, so it is not drawn; its box is kept, empty
                          and invisible, so the card keeps his exact height. */}
                      <span className="sv-cnt" aria-hidden="true" style={{ visibility: 'hidden' }}><b>0</b><small>sheets</small></span>
                    </div>
                    {g.cap === '' ? null : <p>{g.cap}</p>}
                    <span className="sv-inside"><i>{g.items.length}</i> subjects inside</span>
                    <div className="sv-tg3">
                      {g.items.map((i, x) => (
                        <Link key={i.key} href={i.href} className={`sv-it sv-a${x > 2 && i.key !== lit ? ' sv-xt' : ''}${i.key === lit ? ' sv-act' : ''}`}
                          data-side={`${g.n}|${i.label}`} data-testid={`nav-${i.key}`} aria-current={i.key === lit ? 'page' : undefined}
                          data-built={i.href.startsWith('/soon/') ? 'false' : 'true'}>
                          {i.label}<Arr s={11} />
                        </Link>
                      ))}
                      {hiddenWhenShut > 0 ? (
                        <button type="button" disabled={!hydrated} className="sv-more" data-tgl="" aria-expanded={expanded} data-testid={`sidebar-fold-${g.slug}`}
                          onClick={() => setOpen((o) => ({ ...o, [g.slug]: !expanded }))}>
                          <span className="sv-pl">+{hiddenWhenShut} more</span><span className="sv-m">− Show less</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {show.settings ? <div className="sv-sbf">
                <Link href="/settings" className={`sv-sbs sv-a${lit === 'settings' ? ' sv-act' : ''}`} data-side="Footer|Settings" data-testid="nav-settings" data-built="true"
                  aria-current={lit === 'settings' ? 'page' : undefined}>
                  <span className="sv-sbi"><StudioIcon n="cog" s={18} sw={1.7} /></span>
                  <span className="sv-sbt"><b>Settings</b><small>Account, team, billing, preferences</small></span>
                  <StudioIcon n="chev" s={14} sw={2} />
                </Link>
              </div> : null}
            </nav>
          </aside>
          <div className="sv-rt">
            <nav ref={mrow} className="sv-nav sv-mrow sv-own" aria-label="Main menu" data-testid="menubar"
              onMouseEnter={() => clearTimeout(lt.current)} onMouseLeave={() => { clearTimeout(ht.current); sched(); }}>
              <div className="sv-cl">
                <div className="sv-cluster">
                  {bar === null ? (
                    <>
                      <div className="sv-cg sv-L">{barLeft.map(topEntry)}</div>
                      {researchAt < 0 ? null : rs}
                      <div className="sv-cg sv-R">{barRight.map(topEntry)}</div>
                    </>
                  ) : <div className="sv-cg sv-L">{bar.map(roleBtn)}</div>}
                </div>
              </div>
              <MenuRowMore />
            </nav>
            {children}
          </div>
          <div className="sv-veil" />
        </div>
        <div ref={pnRef} className={`${pnClass} sv-own`} data-pn="" style={pnPos}
          onMouseEnter={() => clearTimeout(lt.current)} onMouseLeave={sched} onDoubleClick={pin} data-testid="studio-panel">
          {cur === null ? null
            : cur === 'rs' ? (panels === null ? null : <panels.ResearchComposer onClose={close} onRun={runResearch} />)
              : cur === 'reg' ? <RegisterPanel me={me} onClose={close} onSignOut={signOut} />
                : (() => { const m = menuOf(cur); return m === undefined ? null : <MixPanel menu={m} no={bar === null ? barNo.get(cur) : undefined} counts={counts} pageCounts={menuCounts} onClose={close} onPick={close} />; })()}
        </div>
        {/* A small panel shows once its code is here (useClickPanels), so it never opens empty. */}
        <div className={`sv-up sv-own${up === null || panels === null ? '' : ' sv-show'}`} data-up="" style={upPos} data-testid="studio-up">
          {panels === null ? null
            : up === 'search' ? <panels.SearchPanel onClose={closeUp} />
              : up === 'bell' ? <panels.BellPanel unread={unread} onClose={closeUp} onRead={() => { void readUnread(); }} />
                : up === 'support' ? <panels.SupportPanel care={care} hasHelp={show.help} onClose={closeUp} onSoon={soon}
                  onChat={() => { closeUp(); window.dispatchEvent(new Event(STUDIO_CHAT_EVENT)); }} />
                  : up === 'lead' ? <panels.LeadPanel onClose={closeUp} onPost={(href) => { closeUp(); router.push(href); }} />
                    : null}
        </div>
        {chat === null ? null : <LazyStudioChat page={chat.page} pageName={chat.pageName} me={chat.me} care={care} />}
        {chat === null ? null : <ChatCornerAside />}
      </div>
      <div className={`sv-toast${toast === null ? '' : ' sv-on'}`} role="status" aria-live="polite" data-testid="studio-toast">{toast}</div>
    </div>
  );
}
