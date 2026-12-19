'use client';

/**
 * THE TEXTS OF A DESIGNED PAGE (0228; lib/site-words.ts), and Live editing's
 * typing on them.
 *
 * For a visitor, <W> is the text and nothing else: the saved words for its key
 * when there are any, the design's own words otherwise, with no element added,
 * so the page is exactly the page it was.
 *
 * In Live editing the page is opened in a frame with `?words=edit`, for an
 * admin the API lets edit it. Then each <W> is a place to type, and the bar on
 * the admin's page (components/cms/pages/LiveEditing.tsx) drives it by message:
 * Undo, Discard, and collect the words to save. Nothing else on the page acts
 * while it is edited (lib/site-words.ts guardEvent): no link is followed, no
 * button pressed, no form sent, nothing typed into the page's own fields. The
 * one exception is a control the page marks `data-w-view`, which only changes
 * what is shown (a tab, a step, a dialog's opener or close), so the texts
 * behind it can be reached.
 *
 * One text is one key, and a key may be drawn in two places (a banner shown
 * twice): typing in one types in both.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { GUARDED_EVENTS, guardEvent, textKey, type GuardPlace, type Words, type WordsMessage } from '../../lib/site-words';

interface EditApi {
  register: (k: string, el: HTMLElement, original: string) => () => void;
  focus: (k: string, el: HTMLElement) => void;
  input: (k: string, el: HTMLElement) => void;
  blur: (k: string, el: HTMLElement) => void;
}

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'w-t': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { 'data-w'?: string };
    }
  }
}

const Ctx = createContext<{ words: Words; edit: EditApi | null }>({ words: {}, edit: null });
const OFF = { words: {}, edit: null };

/**
 * A shared part drawn on many pages (the menu bar's research box) shows the design's own words inside, never the
 * page's: what is typed over in Live editing belongs to the page it was typed on, and that part is not the page.
 */
export function WordsOff({ children }: { children: React.ReactNode }): React.ReactElement {
  return <Ctx.Provider value={OFF}>{children}</Ctx.Provider>;
}

/**
 * `contents`: the editor's wrapper takes no box of its own (display: contents), for a provider wrapped around a whole
 * page shell, whose layout must not gain an element. The designed About pages keep their wrapper as it was.
 */
export function WordsProvider({ page, words, edit, refused, contents = false, children }: {
  page: string; words: Words; edit: boolean; refused?: string | null; contents?: boolean; children: React.ReactNode;
}): React.ReactElement {
  const value = useMemo(() => ({ words, edit: null }), [words]);
  if (edit) return <WordsEditor page={page} base={words} contents={contents}>{children}</WordsEditor>;
  return (
    <Ctx.Provider value={value}>
      {refused === undefined || refused === null ? null : <Unavailable page={page} reason={refused} />}
      {children}
    </Ctx.Provider>
  );
}

/** A text of the page: `s` is its section, and the key is that and the design's words; `k` names it outright. */
export function W({ s, k, children }: { s?: string; k?: string; children: string }): React.ReactElement {
  const { words, edit } = useContext(Ctx);
  const key = k ?? textKey(s ?? 'page', children);
  const text = words[key] ?? children;
  if (edit === null) return <>{text}</>;
  return <EditableText k={key} original={children} start={text} edit={edit} />;
}

/**
 * A text's saved words as a value, for where the same text is said a second way — an accessible name, a title —
 * so the two never tell different stories. It follows what was saved, not what is being typed.
 */
export function useWord(s: string, text: string): string {
  const { words } = useContext(Ctx);
  return words[textKey(s, text)] ?? text;
}

/** The same as useWord, for a list: `word(s, text)` inside a map, where a hook cannot be called. */
export function useWordOf(): (s: string, text: string) => string {
  const { words } = useContext(Ctx);
  return (s, text) => words[textKey(s, text)] ?? text;
}

/** The first letter of a text's saved words (a team card's initial), following what was published. */
export function WInitial({ s, children }: { s: string; children: string }): React.ReactElement {
  const { words } = useContext(Ctx);
  return <>{(words[textKey(s, children)] ?? children).trim().charAt(0)}</>;
}

/** Inside Live editing's frame, the editor could not open: say so to the admin's page and on the page. */
function Unavailable({ page, reason }: { page: string; reason: string }): React.ReactElement | null {
  const [framed, setFramed] = useState(false);
  // Shown in Live editing's frame, the page is still the admin's real page: it does nothing there either.
  useInertPage(framed);
  useEffect(() => {
    if (window.parent === window) return;
    setFramed(true);
    const m: WordsMessage = { type: 'cms-words:unavailable', page, reason };
    window.parent.postMessage(m, window.location.origin);
  }, [page, reason]);
  if (!framed) return null;
  return <div role="alert" data-testid="words-unavailable" style={{ padding: '10px 16px', background: '#fff4e5', color: '#7a4100', font: '600 13px system-ui' }}>{reason}</div>;
}

/** A text's words as markup: escaped, so whatever was typed is only ever words. */
function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The place to type. It is a <w-t> of its own rather than a span, so no rule of the design written for its spans
 * (a chip's border, a marquee's ✦) is drawn a second time around the words. React writes its words once, as
 * markup, and never again: what is typed belongs to the editor, which keeps every copy of a key in step.
 */
function EditableText({ k, original, start, edit }: { k: string; original: string; start: string; edit: EditApi }): React.ReactElement {
  const ref = useRef<HTMLElement>(null);
  const [html] = useState(() => ({ __html: escapeText(start) }));
  useEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    const unregister = edit.register(k, el, original);
    const onFocus = (): void => edit.focus(k, el);
    // The typing is the text's alone: a form or a card around it never hears it (Enter is the page guard's: useInertPage).
    const onInput = (e: Event): void => { e.stopPropagation(); edit.input(k, el); };
    const onBlur = (): void => edit.blur(k, el);
    const onPaste = (e: ClipboardEvent): void => {
      // Words only: a pasted heading's styling or a line break never reaches the page.
      e.preventDefault();
      e.stopPropagation();
      document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') ?? '').replace(/\s+/g, ' '));
    };
    el.addEventListener('focus', onFocus);
    el.addEventListener('input', onInput);
    el.addEventListener('blur', onBlur);
    el.addEventListener('paste', onPaste);
    return () => {
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('input', onInput);
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('paste', onPaste);
      unregister();
    };
  }, [k, original, edit]);
  return <w-t ref={ref} data-w={k} contentEditable="plaintext-only" spellCheck dangerouslySetInnerHTML={html} />;
}

/** Anything a press can land on and act through: the nearest one to an event is the control it is for. */
const CONTROL = 'a, button, summary, label, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [tabindex], [data-w-view]';

/**
 * Where an event lands, read from the page (lib/site-words.ts GuardPlace): the first that holds, in that order. A
 * view is the nearest control itself carrying `data-w-view`: a mark on something with other controls inside it (a
 * dialog's backdrop, a card) never lets those through, so a Save inside a card that opens on a press stays refused.
 */
function placeOf(el: Element): GuardPlace {
  if (el.closest('[data-w]') !== null) return 'text';
  if (el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null) return 'field';
  if (el.closest('a[href]') !== null) return 'link';
  if (el.closest(CONTROL)?.hasAttribute('data-w-view') === true) return 'view';
  return 'page';
}

/** What a text may sit inside that would take the press for itself: there, the caret is put where the press was. */
const PRESSABLE = 'a, button, label, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"]';

/**
 * While `on`, the page does nothing but show its words: every event is decided by lib/site-words.ts guardEvent before
 * the page hears it. On the window, in the capture phase, so it comes first for the whole document — a dialog drawn
 * into the body, and the shell around the page, included — and one rule holds everywhere rather than page by page.
 */
function useInertPage(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    const guard = (e: Event): void => {
      const t = e.target;
      const el = t instanceof Element ? t : t instanceof Document ? t.body : t instanceof Node ? t.parentElement : null;
      if (el === null) return;
      // A Space let up while typing in a text inside a button makes the browser press the button: a click from the
      // keyboard (detail 0) on the button, not on the text. It is the text's typing, so it is refused as a press on
      // the text would be: "Your pieces" typed into "My listings" opened My listings at its space.
      const typing = document.activeElement;
      const keyed = e.type === 'click' && e instanceof MouseEvent && e.detail === 0 && typing instanceof HTMLElement
        && typing.hasAttribute('data-w') && el !== typing && el.contains(typing);
      const place = keyed ? 'text' : placeOf(el);
      const verdict = guardEvent(e.type, e instanceof KeyboardEvent ? e.key : '', place, el === document.body || el === document.documentElement);
      if (place === 'text' && e.type === 'mousedown' && e instanceof MouseEvent) {
        const w = el.closest<HTMLElement>('[data-w]');
        const host = w?.parentElement?.closest(PRESSABLE) ?? null;
        if (w !== null && host !== null) {
          // A text inside a button or a link: the button would take the press, so the caret goes where it was.
          e.preventDefault();
          w.focus();
          const at = document.caretRangeFromPoint?.(e.clientX, e.clientY) ?? null;
          if (at !== null && w.contains(at.startContainer)) { const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(at); }
        }
      }
      if (verdict === 'let') return;
      if (verdict !== 'stop' && e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      if (verdict === 'finish') el.closest<HTMLElement>('[data-w]')?.blur();
    };
    const opts = { capture: true } as const;
    const touch = { capture: true, passive: true } as const;
    for (const type of GUARDED_EVENTS) window.addEventListener(type, guard, type.startsWith('touch') ? touch : opts);
    document.documentElement.setAttribute('data-w-inert', '');
    return () => {
      for (const type of GUARDED_EVENTS) window.removeEventListener(type, guard, type.startsWith('touch') ? touch : opts);
      document.documentElement.removeAttribute('data-w-inert');
    };
  }, [on]);
}

const EDIT_LOOK = `
w-t{display:inline}
html[data-w-inert] :is(button,a[href],[role="button"],[role="link"],[role="tab"],select,input,textarea,label):not([data-w-view],[data-w-view] *){cursor:not-allowed}
html[data-w-inert] [data-w]{outline:1px dashed rgba(124,58,237,.55);outline-offset:2px;border-radius:2px;cursor:text}
html[data-w-inert] [data-w]:hover{background:rgba(124,58,237,.08)}
html[data-w-inert] [data-w]:focus{outline:2px solid #7c3aed;background:rgba(124,58,237,.12)}
html[data-w-inert] [data-w]:empty{display:inline-block;min-width:2ch;min-height:1em;background:rgba(220,38,38,.12)}
`;

function WordsEditor({ page, base, contents, children }: { page: string; base: Words; contents: boolean; children: React.ReactNode }): React.ReactElement {
  const els = useRef(new Map<string, Set<HTMLElement>>());
  const originals = useRef(new Map<string, string>());
  const saved = useRef<Record<string, string>>({ ...base });
  const typed = useRef(new Map<string, string>());
  const history = useRef<{ k: string; before: string; after: string }[]>([]);
  const started = useRef<{ k: string; text: string } | null>(null);
  const scheduled = useRef<number | null>(null);

  const api = useMemo(() => {
    const savedOf = (k: string): string => saved.current[k] ?? originals.current.get(k) ?? '';
    const valueOf = (k: string): string => typed.current.get(k) ?? savedOf(k);
    const show = (k: string, text: string, except: HTMLElement | null): void => {
      els.current.get(k)?.forEach((el) => { if (el !== except && el.textContent !== text) el.textContent = text; });
    };
    const tell = (m: WordsMessage): void => { if (window.parent !== window) window.parent.postMessage(m, window.location.origin); };
    const report = (): void => {
      let changes = 0;
      typed.current.forEach((v, k) => { if (v !== savedOf(k)) changes += 1; });
      const orphans = Object.keys(saved.current).filter((k) => !originals.current.has(k)).length;
      tell({ type: 'cms-words:state', page, changes, canUndo: history.current.length > 0 || started.current !== null, texts: originals.current.size, orphans });
    };
    const soon = (): void => {
      if (scheduled.current !== null) return;
      scheduled.current = window.setTimeout(() => { scheduled.current = null; report(); }, 60);
    };
    /** The text being typed in becomes one step of Undo. */
    const commit = (): void => {
      const s = started.current;
      if (s === null) return;
      started.current = null;
      const now = valueOf(s.k);
      if (now !== s.text) history.current.push({ k: s.k, before: s.text, after: now });
    };
    const set = (k: string, text: string): void => {
      if (text === savedOf(k)) typed.current.delete(k); else typed.current.set(k, text);
      show(k, text, null);
    };
    const edit: EditApi = {
      register: (k, el, original) => {
        const set1 = els.current.get(k) ?? new Set<HTMLElement>();
        set1.add(el);
        els.current.set(k, set1);
        originals.current.set(k, original);
        const now = valueOf(k);
        if (el.textContent !== now) el.textContent = now;
        soon();
        return () => { els.current.get(k)?.delete(el); };
      },
      focus: (k, el) => { commit(); started.current = { k, text: el.textContent ?? '' }; soon(); },
      input: (k, el) => {
        const text = el.textContent ?? '';
        typed.current.set(k, text);
        show(k, text, el);
        report();
      },
      blur: (k, el) => {
        if (started.current?.k === k) {
          const text = el.textContent ?? '';
          if (text === savedOf(k)) typed.current.delete(k);
        }
        commit();
        report();
      },
    };
    const undo = (): void => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.dataset['w'] !== undefined) active.blur();
      commit();
      const step = history.current.pop();
      if (step !== undefined) set(step.k, step.before);
      report();
    };
    const discard = (): void => {
      started.current = null;
      history.current = [];
      const keys = [...typed.current.keys()];
      typed.current.clear();
      keys.forEach((k) => show(k, savedOf(k), null));
      report();
    };
    const collect = (): void => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.dataset['w'] !== undefined) active.blur();
      commit();
      // Saved words for texts not drawn in this view (a closed dialog, another tab, a later step) are kept as they were.
      const words: Record<string, string> = { ...saved.current };
      let empty = 0;
      originals.current.forEach((original, k) => {
        const v = valueOf(k);
        if (v.trim() === '') empty += 1;
        if (v === original) delete words[k]; else words[k] = v;
      });
      tell({ type: 'cms-words:collected', page, words, empty });
    };
    const done = (words: Record<string, string>): void => {
      saved.current = { ...words };
      typed.current.clear();
      history.current = [];
      started.current = null;
      report();
    };
    return { edit, undo, discard, collect, done, report, tell };
  }, [page]);

  useEffect(() => {
    const onMessage = (e: MessageEvent): void => {
      if (e.source !== window.parent || e.origin !== window.location.origin) return;
      const m = e.data as WordsMessage | null;
      if (m === null || typeof m !== 'object') return;
      if (m.type === 'cms-words:undo') api.undo();
      else if (m.type === 'cms-words:discard') api.discard();
      else if (m.type === 'cms-words:collect') api.collect();
      else if (m.type === 'cms-words:saved') api.done(m.words);
    };
    window.addEventListener('message', onMessage);
    api.report();
    return () => {
      window.removeEventListener('message', onMessage);
      // The editor is going away (the frame opened another page): Live editing checks the frame and says so.
      api.tell({ type: 'cms-words:left', page });
    };
  }, [api, page]);
  useInertPage(true);

  const value = useMemo(() => ({ words: base, edit: api.edit }), [base, api]);
  return (
    <Ctx.Provider value={value}>
      <style>{EDIT_LOOK}</style>
      <div data-w-edit="" data-testid="words-editing" data-page={page} style={contents ? { display: 'contents' } : undefined}>
        {children}
      </div>
    </Ctx.Provider>
  );
}
