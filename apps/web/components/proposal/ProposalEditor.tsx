'use client';

/**
 * PREPARE A PROPOSAL — sir's 7 December editor (`viewPrep`, his paging engine
 * `go` / `fit` / `tidy`, his toolbar and his right-hand panel), on one
 * production's real proposal.
 *
 * ── THE DOCUMENT ──
 *
 * It starts from the production's records (lib/proposal-editor.ts
 * `buildDocument`, one of his twelve templates) and is edited page by page on
 * his A4 pages. "Save draft" stores the pages (PATCH /api/project-records/
 * <id>/proposal, 0182); the stored document is what is printed and what the
 * production house's link opens. Until it is saved, nothing is stored and the
 * screen says so.
 *
 * The pages are plain DOM that this component manages itself, as his engine
 * does: React draws the frame and never re-renders the pages, so typing is
 * never interrupted by a render. Each page is rebuilt from the allowlist when
 * it is drawn and again when it is saved (lib/proposal-page.ts).
 *
 * ── HIS "AI" ──
 *
 * His AI pill opens chips that insert text after a "Writing…" pause. Here the
 * pill reads "From the project": Introduction, Investment and Timeline are
 * filled from this production's records, and Terms is starting text with
 * blanks. No model writes anything, and the panel says so. His "Improve
 * selected text", "Make shorter" and free "Ask AI" box are left out: they were
 * fixed word swaps, not writing help.
 *
 * ── A SENT PROPOSAL ──
 *
 * Once its mail is queued, the document is read-only (the API refuses changes
 * too): the house reads what was sent.
 */
/* Sir's 7 December Send proposal: our glue for his frame and his stored pages, loaded wherever these are drawn. */
import '../../app/studio-s7-proposal.css';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';

import {
  CLAUSES, TERMS_BLOCK, analyze, buildDocument, fileName, introBlock, investmentBlock, maskText, templateOf, templateOrFilm, timelineBlock,
  type Block, type ProposalFacts, type TemplateKey,
} from '../../lib/proposal-editor';
import { blocksOfHtml, blocksOfPages, cleanPage, download, pasted, wordFile, type PageImage } from '../../lib/proposal-page';
import { dayWords, type KeptProposal, type OpenProduction, type ProposalRow } from '../../lib/proposal-studio';
import { TOAST_EVENT } from '../Toast';
import { StudioIcon } from '../studio/StudioIcon';
import { ProposalSide, TOOL_GROUPS, type SideTab, type SideView } from './ProposalSide';

const say = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const todayWords = (): string => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
/** His Size menu: the size, and the `fontSize` step his editor sends for it. */
const SIZES: readonly [string, string][] = [['12', '2'], ['14', '3'], ['16', '4'], ['18', '5']];

export interface EditorHandle {
  dirty: () => boolean;
  save: () => Promise<KeptProposal | null>;
  applyTemplate: (key: TemplateKey) => void;
}

export interface EditorProps {
  production: OpenProduction;
  productions: readonly { id: string; title: string }[];
  facts: ProposalFacts;
  images: readonly PageImage[];
  record: KeptProposal | null;
  /** This production's row in the studio's list (opened by the house, decided), when it has one. */
  row: ProposalRow | null;
  startTemplate: TemplateKey | null;
  hidden: boolean;
  onRecord: (r: KeptProposal) => void;
  onSend: () => void;
  onProduction: (id: string) => void;
  printHref: string;
}

type Pop = { kind: 'file' | 'g0' | 'g1' | 'g2' | 'link' | 'image'; left: number; top: number } | null;

export const ProposalEditor = forwardRef<EditorHandle, EditorProps>(function ProposalEditor(props, ref) {
  const { production, facts, record, images } = props;
  const trRef = useRef<HTMLDivElement>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cur = useRef(0);
  const range = useRef<Range | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageMap = useMemo(() => new Map(images.map((i) => [i.id, i])), [images]);
  const locked = record !== null && (record.status !== 'draft' || record.sending !== null);
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  const [title, setTitle] = useState(record?.title ?? `${production.title} · costume proposal`);
  const [templateKey, setTemplateKey] = useState<TemplateKey | null>(() => templateOf(record?.templateKey)?.key ?? null);
  const [watermark, setWatermark] = useState<string | null>(record?.watermark ?? null);
  const wmRef = useRef(watermark);
  wmRef.current = watermark;
  const [signing, setSigning] = useState<string[]>(record?.signingChecks ?? []);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const [pop, setPop] = useState<Pop>(null);
  const [link, setLink] = useState('');
  const [side, setSide] = useState<SideTab>('cmp');
  const [view, setView] = useState<SideView>('cmp');
  const [nav, setNav] = useState({ page: 0, count: 1 });
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [baseline, setBaseline] = useState<{ pages: string[]; label: string }>({ pages: [], label: 'the template' });
  const analysis = useMemo(() => analyze(blocks), [blocks]);
  const baselineBlocks = useMemo(() => (baseline.pages.length === 0 ? [] : blocksOfHtml(baseline.pages)), [baseline]);

  /* ── his engine ── */

  const pages = useCallback((): HTMLElement[] => (trRef.current === null ? [] : Array.from(trRef.current.querySelectorAll<HTMLElement>(':scope > .sv-pr-pg'))), []);

  const newPage = useCallback((html: string): HTMLElement => {
    const p = document.createElement('div');
    p.className = 'sv-pr-pg';
    p.setAttribute('data-testid', 'proposal-page');
    if (wmRef.current !== null) p.setAttribute('data-wm', wmRef.current);
    p.innerHTML = html === '' ? '<p><br></p>' : html;
    trRef.current?.appendChild(p);
    return p;
  }, []);

  const go = useCallback((n: number, focus = false): void => {
    const ps = pages();
    if (ps.length === 0) return;
    const k = Math.max(0, Math.min(ps.length - 1, n));
    cur.current = k;
    ps.forEach((p, i) => {
      const on = i === k;
      p.classList.toggle('sv-pgc', on);
      p.contentEditable = on && !lockedRef.current ? 'true' : 'false';
      p.setAttribute('aria-label', `Page ${i + 1} of ${ps.length}`);
      if (on) { p.setAttribute('role', 'textbox'); p.setAttribute('aria-multiline', 'true'); } else { p.removeAttribute('role'); p.removeAttribute('aria-multiline'); }
      p.setAttribute('data-page', String(i + 1));
    });
    const vp = vpRef.current;
    const tr = trRef.current;
    const p = ps[k];
    if (vp !== null && tr !== null && p !== undefined) tr.style.transform = `translateX(${Math.round(vp.clientWidth / 2 - (p.offsetLeft + p.offsetWidth / 2))}px)`;
    setNav({ page: k, count: ps.length });
    if (focus && p !== undefined && !lockedRef.current) p.focus();
  }, [pages]);

  const refresh = useCallback((): void => { setBlocks(blocksOfPages(pages())); }, [pages]);
  const later = useCallback((): void => {
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(refresh, 400);
  }, [refresh]);

  /** His `tidy`: an empty page at the end goes, unless it is the one being written on. */
  const tidy = useCallback((): void => {
    const ps = pages();
    for (let i = ps.length - 1; i > 0; i -= 1) {
      const p = ps[i];
      if (p !== undefined && (p.textContent ?? '').trim() === '' && p.querySelector('table,img') === null && i !== cur.current) p.remove();
      else break;
    }
    const n = pages().length;
    if (cur.current >= n) cur.current = n - 1;
    go(cur.current);
  }, [go, pages]);

  /**
   * His `fit`: while a page overflows, its last block moves to the top of the
   * next page (a list gives up its last item to a continuation list; a single
   * block taller than the page gives up its last word to a continuation
   * paragraph), and the caret follows what it was in.
   */
  const fit = useCallback(function fitPage(i: number): void {
    const p = pages()[i];
    if (p === undefined) return;
    let moved = false;
    let guard = 0;
    let caretEnd = false;
    const sel = window.getSelection();
    const an = sel?.anchorNode ?? null;
    const ao = sel?.anchorOffset ?? 0;
    const inP = an !== null && p.contains(an);
    if (inP && sel !== null && sel.rangeCount > 0 && sel.isCollapsed && p.lastElementChild !== null) {
      const r = document.createRange();
      r.selectNodeContents(p.lastElementChild);
      try { r.setStart(an, ao); caretEnd = r.toString().length === 0; } catch { /* the caret is before the last block */ }
    }
    while (p.scrollHeight > p.clientHeight + 1 && guard < 400) {
      guard += 1;
      const nx = pages()[i + 1] ?? newPage('');
      const last = p.lastElementChild;
      if (last !== null && (last.tagName === 'UL' || last.tagName === 'OL') && last.children.length > 1) {
        const first = nx.firstElementChild;
        let list: Element;
        if (first !== null && first.tagName === last.tagName && first.getAttribute('data-cont') === '1') list = first;
        else {
          list = document.createElement(last.tagName.toLowerCase());
          list.setAttribute('data-cont', '1');
          nx.insertBefore(list, nx.firstChild);
        }
        const li = last.lastElementChild;
        if (li === null) break;
        list.insertBefore(li, list.firstChild);
        moved = true;
      } else if (p.children.length > 1 && last !== null) {
        nx.insertBefore(last, nx.firstChild);
        moved = true;
      } else {
        const el = p.firstElementChild;
        if (el === null || el.tagName === 'TABLE') break;
        let txt: Node | null = el.lastChild;
        while (txt !== null && txt.nodeType === Node.ELEMENT_NODE) txt = txt.lastChild;
        if (txt === null || txt.nodeType !== Node.TEXT_NODE) break;
        const v = txt.nodeValue ?? '';
        const m = v.replace(/[\s ]+$/, '');
        const k = Math.max(m.lastIndexOf(' '), m.lastIndexOf(' '));
        if (k < 0) break;
        const tail = v.slice(k + 1);
        txt.nodeValue = v.slice(0, k + 1);
        let c = nx.firstElementChild;
        if (c === null || !c.classList.contains('cont')) {
          c = document.createElement('p');
          c.className = 'cont';
          nx.insertBefore(c, nx.firstChild);
        }
        c.textContent = tail + (c.textContent === null || c.textContent === '' ? '' : ` ${c.textContent}`);
        moved = true;
      }
    }
    if (moved) {
      const nxp = pages()[i + 1];
      if (nxp !== undefined && nxp.scrollHeight > nxp.clientHeight + 1) fitPage(i + 1);
      if (inP && sel !== null && (caretEnd || (an !== null && !p.contains(an) && an.isConnected))) {
        const all = pages();
        const at = all.findIndex((q) => an !== null && an.isConnected && q.contains(an));
        const ni = at >= 0 ? at : i + 1;
        go(ni, true);
        const q = pages()[ni];
        if (q !== undefined) {
          const r = document.createRange();
          if (at >= 0 && an !== null) {
            try { r.setStart(an, Math.min(ao, an.nodeType === Node.TEXT_NODE ? (an.nodeValue ?? '').length : an.childNodes.length)); } catch { r.selectNodeContents(q); }
            r.collapse(true);
          } else {
            r.selectNodeContents(q.firstElementChild ?? q);
            r.collapse(false);
          }
          sel.removeAllRanges();
          sel.addRange(r);
        }
      }
    }
    tidy();
  }, [go, newPage, pages, tidy]);

  const fitAll = useCallback((): void => { for (let i = 0; i < pages().length; i += 1) fit(i); }, [fit, pages]);

  /** Put a document on the pages: each page rebuilt from the allowlist for drawing. */
  const load = useCallback((list: readonly string[]): void => {
    const tr = trRef.current;
    if (tr === null) return;
    tr.replaceChildren();
    for (const h of list.length === 0 ? ['<p><br></p>'] : list) newPage(cleanPage(h, 'display', imageMap));
    cur.current = 0;
    requestAnimationFrame(() => { fitAll(); go(0); refresh(); });
  }, [fitAll, go, imageMap, newPage, refresh]);

  const mark = useCallback((): void => { setDirty(true); setProblem(null); }, []);

  /* ── the first document: what was saved, else the records in a template ── */
  useEffect(() => {
    const today = todayWords();
    if (record?.body != null) {
      load(record.body);
      setBaseline({ pages: record.body, label: 'your last saved draft' });
      if (props.startTemplate !== null) setNotice(`${production.title} already has a saved document, so the ${templateOf(props.startTemplate)?.name ?? ''} template was not applied. Choose it in the Template library to replace the document.`);
      return;
    }
    const key = props.startTemplate ?? templateOf(record?.templateKey)?.key ?? null;
    const start = buildDocument(key ?? 'film', facts, today);
    setTemplateKey(key ?? 'film');
    load(start);
    setBaseline({ pages: start, label: `the ${templateOf(key ?? 'film')?.name ?? ''} template` });
    // Once, on purpose: a later read of the same production must never replace pages being written.
  }, []);

  useEffect(() => { for (const p of pages()) { if (watermark === null) p.removeAttribute('data-wm'); else p.setAttribute('data-wm', watermark); } }, [watermark, pages]);
  useEffect(() => { go(cur.current); }, [locked, go]);
  // A hidden page has no height, so nothing could be paged while another tab showed: page it now it can be measured.
  useEffect(() => { if (!props.hidden) requestAnimationFrame(() => { fitAll(); go(cur.current); }); }, [props.hidden, fitAll, go]);
  useEffect(() => {
    const onResize = (): void => go(cur.current);
    const onSel = (): void => {
      const s = window.getSelection();
      const p = pages()[cur.current];
      if (s !== null && s.rangeCount > 0 && s.anchorNode !== null && p !== undefined && p.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange();
    };
    const onLeave = (e: BeforeUnloadEvent): void => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener('resize', onResize);
    document.addEventListener('selectionchange', onSel);
    window.addEventListener('beforeunload', onLeave);
    return () => { window.removeEventListener('resize', onResize); document.removeEventListener('selectionchange', onSel); window.removeEventListener('beforeunload', onLeave); };
  }, [go, pages]);

  /* ── editing ── */

  const restoreSel = (): HTMLElement | null => {
    const p = pages()[cur.current];
    if (p === undefined || lockedRef.current) return null;
    p.focus();
    const r = range.current;
    if (r !== null && p.contains(r.startContainer)) {
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
    }
    return p;
  };
  const exec = (cmd: string, value?: string): void => {
    if (restoreSel() === null) return;
    document.execCommand(cmd, false, value);
    fit(cur.current);
    mark();
    later();
  };
  /** His `insertAI`: at the caret on this page, or at its end. */
  const insertHtml = (html: string): void => {
    const p = restoreSel();
    if (p === null) return;
    const s = window.getSelection();
    if (s !== null && s.rangeCount > 0 && s.anchorNode !== null && p.contains(s.anchorNode)) document.execCommand('insertHTML', false, html);
    else p.insertAdjacentHTML('beforeend', html);
    fit(cur.current);
    mark();
    later();
  };
  /** His `addClauses` and form blocks: at the end of the last page, then that page. */
  const append = (html: string, message: string): void => {
    if (lockedRef.current) return;
    const ps = pages();
    const last = ps[ps.length - 1];
    if (last === undefined) return;
    last.insertAdjacentHTML('beforeend', html);
    fit(ps.length - 1);
    go(pages().length - 1);
    mark();
    refresh();
    say(message);
  };
  const addClauses = (ids: readonly string[]): void => {
    const list = CLAUSES.filter((c) => ids.includes(c.id));
    if (list.length === 0) return;
    append(list.map((c) => c.starter({ studio: facts.studio })).join(''), list.length === 1 ? `Added “${list[0]?.label ?? ''}” at the end` : `Added ${list.length} clauses at the end`);
  };
  /** Go to a page; with `blank`, select its first blank to fill. */
  const goTo = (page: number, blank = false): void => {
    if (page < 0) { say('Not in the proposal yet'); return; }
    go(page, true);
    if (!blank) return;
    const p = pages()[page];
    if (p === undefined) return;
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
      const at = (n.nodeValue ?? '').search(/_{3,}/);
      if (at < 0) continue;
      const len = /_{3,}/.exec((n.nodeValue ?? '').slice(at))?.[0].length ?? 3;
      const r = document.createRange();
      r.setStart(n, at);
      r.setEnd(n, at + len);
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
      range.current = r.cloneRange();
      return;
    }
  };
  const maskAll = (): void => {
    let n = 0;
    for (const p of pages()) {
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const nodes: Node[] = [];
      for (let x = walk.nextNode(); x !== null; x = walk.nextNode()) nodes.push(x);
      for (const t of nodes) { const m = maskText(t.nodeValue ?? ''); if (m.n > 0) { t.nodeValue = m.text; n += m.n; } }
    }
    if (n > 0) mark();
    refresh();
    say(`${n} item${n === 1 ? '' : 's'} masked`);
  };
  const applyTemplate = (key: TemplateKey): void => {
    if (lockedRef.current) return;
    const t = templateOf(key);
    if (t === null) return;
    if ((dirtyRef.current || record?.body != null) && !window.confirm(`Replace the document with the ${t.name} template, filled from ${production.title}'s records? Changes not saved are lost; the saved draft stays until you save again.`)) return;
    const start = buildDocument(key, facts, todayWords());
    setTemplateKey(key);
    setTitle(`${production.title} · ${t.name.toLowerCase()}`);
    load(start);
    setBaseline({ pages: start, label: `the ${t.name} template` });
    setNotice(null);
    mark();
    say(`Opened “${t.name}” template`);
  };

  /* ── saving ── */

  const save = async (): Promise<KeptProposal | null> => {
    if (lockedRef.current) return record;
    const body = pages().map((p) => cleanPage(p.innerHTML, 'store'));
    setBusy(true);
    setProblem(null);
    const r = await fetch(`/api/project-records/${encodeURIComponent(production.id)}/proposal`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: title.trim() === '' ? null : title.trim(), templateKey, body, watermark }),
    }).catch(() => null);
    const answer = r === null ? null : await r.json().catch(() => null) as { proposal?: KeptProposal; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || answer?.proposal === undefined) {
      setProblem(answer?.error ?? (r === null ? 'The studio could not be reached. Nothing was saved.' : `It was not saved: the studio answered ${r.status}.`));
      return null;
    }
    setDirty(false);
    setBaseline({ pages: body, label: 'your last saved draft' });
    setNotice(null);
    props.onRecord(answer.proposal);
    return answer.proposal;
  };
  const toggleSigning = async (key: string): Promise<void> => {
    const next = signing.includes(key) ? signing.filter((k) => k !== key) : [...signing, key];
    const before = signing;
    setSigning(next);
    const r = await fetch(`/api/project-records/${encodeURIComponent(production.id)}/proposal`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signingChecks: next }),
    }).catch(() => null);
    const answer = r === null ? null : await r.json().catch(() => null) as { proposal?: KeptProposal; error?: string } | null;
    if (r === null || !r.ok || answer?.proposal === undefined) { setSigning(before); setProblem(answer?.error ?? 'The tick could not be saved.'); return; }
    props.onRecord(answer.proposal);
  };

  useImperativeHandle(ref, () => ({ dirty: () => dirtyRef.current, save, applyTemplate }));

  /* ── the toolbar's pop-overs ── */

  const openPop = (kind: NonNullable<Pop>['kind'], e: React.MouseEvent<HTMLElement>): void => {
    if (pop?.kind === kind) { setPop(null); return; }
    const w = wrapRef.current?.getBoundingClientRect();
    const b = e.currentTarget.getBoundingClientRect();
    setPop({ kind, left: Math.max(0, b.left - (w?.left ?? 0)), top: b.bottom - (w?.top ?? 0) + 6 });
  };
  useEffect(() => {
    if (pop === null) return undefined;
    const close = (e: MouseEvent): void => {
      const t = e.target as Element | null;
      if (t?.closest('.sv-pr-pop, [data-pop]') == null) setPop(null);
    };
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setPop(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [pop]);
  const keep = (e: React.MouseEvent): void => { e.preventDefault(); };

  const pdf = (): void => {
    setPop(null);
    if (dirtyRef.current || record?.body == null) { setProblem('Save the draft first: the PDF is printed from what is saved.'); return; }
    window.open(props.printHref, '_blank', 'noopener');
  };
  const word = (): void => {
    setPop(null);
    download(`${fileName(title)}.doc`, wordFile(title, pages().map((p) => cleanPage(p.innerHTML, 'store')), watermark));
  };

  const status = locked
    ? record?.status === 'draft' ? `Being sent to ${production.houseName ?? 'the production house'}: the document stays as it is being sent.`
      : `Sent ${dayWords(record?.sentOn === '' || record === null ? null : record.sentOn)}: the document stays as it was sent.`
    : dirty ? 'Changes not saved yet'
      : record?.bodySavedAt != null ? `Saved ${new Date(record.bodySavedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
        : `Not saved yet: this document was started from ${production.title}'s records.`;
  const groupBadge = record === null || record.status === 'draft' ? (record?.sending != null ? 'sending' : '') : record.status === 'accepted' ? 'approved' : record.status === 'declined' ? 'declined' : 'in-review';

  return (
    <div className="sv-pr-ed" hidden={props.hidden} data-testid="proposal-editor" data-project={production.id} data-dirty={dirty} data-locked={locked}>
      <div className="sv-pr-main">
        <div className="sv-pr-meta">
          <input value={title} onChange={(e) => { setTitle(e.target.value); mark(); }} placeholder="Proposal title" aria-label="Title" readOnly={locked} data-testid="proposal-title" />
          <select
            value={production.id}
            aria-label="Project"
            onChange={(e) => {
              const id = e.target.value;
              if (dirtyRef.current && !window.confirm('Leave this proposal? Changes not saved are lost.')) { e.target.value = production.id; return; }
              dirtyRef.current = false;
              props.onProduction(id);
            }}
            data-testid="proposal-project"
          >
            {props.productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <input value={production.houseName ?? ''} readOnly placeholder="No production house set" aria-label="Production house" data-testid="proposal-client" />
        </div>

        <div className="sv-pr-tbw" ref={wrapRef}>
          <div className="sv-pr-tb" role="toolbar" aria-label="Format the proposal">
            <div className="sv-r">
              <button type="button" className="sv-pill" data-pop onClick={(e) => openPop('file', e)} aria-expanded={pop?.kind === 'file'} data-testid="proposal-file"><StudioIcon n="file" s={14} sw={2} /> File ▾</button>
              <span className="sv-sp" />
              <button type="button" title="Undo" aria-label="Undo" disabled={locked} onMouseDown={keep} onClick={() => exec('undo')}>↶</button>
              <button type="button" title="Redo" aria-label="Redo" disabled={locked} onMouseDown={keep} onClick={() => exec('redo')}>↷</button>
              <span className="sv-sp" />
              <select data-sel="block" title="Style" aria-label="Style" defaultValue="p" disabled={locked} onChange={(e) => exec('formatBlock', e.target.value)}>
                <option value="p">¶ Normal</option><option value="h1">Heading</option><option value="h2">Subheading</option>
              </select>
              <select data-sel="size" title="Size" aria-label="Size" defaultValue="" disabled={locked} onChange={(e) => { const step = SIZES.find(([s]) => s === e.target.value)?.[1]; if (step !== undefined) exec('fontSize', step); }}>
                <option value="" disabled>Size</option>
                {SIZES.map(([s]) => <option key={s} value={s}>{s}</option>)}
              </select>
              <span className="sv-sp" />
              <button type="button" title="Bold" aria-label="Bold" disabled={locked} onMouseDown={keep} onClick={() => exec('bold')}><b>B</b></button>
              <button type="button" title="Italic" aria-label="Italic" disabled={locked} onMouseDown={keep} onClick={() => exec('italic')}><i>I</i></button>
              <button type="button" title="Underline" aria-label="Underline" disabled={locked} onMouseDown={keep} onClick={() => exec('underline')}><u>U</u></button>
              <span className="sv-sp" />
              <button type="button" title="Align left" aria-label="Align left" disabled={locked} onMouseDown={keep} onClick={() => exec('justifyLeft')}><StudioIcon n="menu" s={15} sw={2} /></button>
              <button type="button" title="Centre" aria-label="Centre" disabled={locked} onMouseDown={keep} onClick={() => exec('justifyCenter')}>≡</button>
              <span className="sv-sp" />
              <button type="button" title="Bullets" aria-label="Bullets" disabled={locked} onMouseDown={keep} onClick={() => exec('insertUnorderedList')}><StudioIcon n="list" s={15} sw={2} /></button>
              <button type="button" title="Numbered list" aria-label="Numbered list" disabled={locked} onMouseDown={keep} onClick={() => exec('insertOrderedList')}>1.</button>
              <span className="sv-sp" />
              <button type="button" title="Pricing table" aria-label="Pricing table" disabled={locked} onMouseDown={keep}
                onClick={() => insertHtml('<table><tbody><tr><th>Item</th><th>Qty</th><th>Amount</th></tr><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>')}
                data-testid="proposal-table"><StudioIcon n="layers" s={15} sw={2} /></button>
              <button type="button" title="Link" aria-label="Link" disabled={locked} data-pop onMouseDown={keep} onClick={(e) => openPop('link', e)}><StudioIcon n="globe" s={15} sw={2} /></button>
              <button type="button" title="Picture from the mood boards" aria-label="Picture from the mood boards" disabled={locked} data-pop onMouseDown={keep} onClick={(e) => openPop('image', e)} data-testid="proposal-image"><StudioIcon n="image" s={15} sw={2} /></button>
              <span className="sv-sp" />
              <div className="sv-pr-ct" aria-label="Contract tools">
                {TOOL_GROUPS.map((g, i) => {
                  const on = side === 'cmp' && g.tools.some((t) => t.v === view);
                  return (
                    <button type="button" key={g.name} className={`sv-tg ${g.tone}${on ? ' sv-on' : ''}`} data-pop title={g.name} onClick={(e) => openPop(`g${i}` as 'g0' | 'g1' | 'g2', e)} aria-expanded={pop?.kind === `g${i}`} data-testid={`proposal-group-${i}`}>
                      <StudioIcon n={g.icon} s={13} sw={2} />{g.short} ▾{i === 2 ? <i data-testid="proposal-group-badge">{groupBadge}</i> : null}
                    </button>
                  );
                })}
              </div>
              <button type="button" className={`sv-ai sv-pill${panel ? ' sv-on' : ''}`} aria-expanded={panel} onClick={() => { setPanel((x) => !x); requestAnimationFrame(() => go(cur.current)); }} data-testid="proposal-fill-pill">
                <StudioIcon n="spark" s={14} sw={2} /> From the project
              </button>
            </div>
          </div>
          {pop === null ? null : (
            <div className="sv-pr-pop" style={{ left: pop.left, top: pop.top }} role="menu" data-testid={`proposal-pop-${pop.kind}`}>
              {pop.kind === 'file' ? (
                <>
                  <button type="button" role="menuitem" disabled={locked || busy} onClick={() => { setPop(null); void save(); }}>Save draft</button>
                  <button type="button" role="menuitem" onClick={pdf}>Download PDF</button>
                  <button type="button" role="menuitem" onClick={word}>Download Word</button>
                  <button type="button" role="menuitem" disabled={locked} onClick={() => { setPop(null); applyTemplate(templateKey ?? 'film'); }}>Start again from the records</button>
                  <button type="button" role="menuitem" disabled={locked} onClick={() => {
                    setPop(null);
                    if (!window.confirm('Start a blank proposal? Changes not saved are lost; the saved draft stays until you save again.')) return;
                    setTemplateKey(null);
                    load(['<p><br></p>']);
                    mark();
                  }}>New blank proposal</button>
                </>
              ) : pop.kind === 'link' ? (
                <form onSubmit={(e) => {
                  e.preventDefault();
                  const v = link.trim();
                  const url = /^(https?:\/\/|mailto:)/i.test(v) ? v : /^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(v) ? `https://${v}` : null;
                  setPop(null);
                  if (url === null) { setProblem('A link must be a web address (https://…) or an email (mailto:…).'); return; }
                  exec('createLink', url);
                  setLink('');
                }}>
                  <input placeholder="https://…" aria-label="Link address" value={link} onChange={(e) => setLink(e.target.value)} autoFocus />
                  <button type="submit">Apply</button>
                </form>
              ) : pop.kind === 'image' ? (
                images.length === 0 ? <p className="s7p-pop-note">No pictures on {production.title}&rsquo;s mood boards yet.</p> : (
                  <div className="s7p-pics">
                    {images.map((img) => (
                      <button type="button" key={img.id} onMouseDown={keep} title={img.label} data-testid="proposal-image-pick" data-image={img.id}
                        onClick={() => { setPop(null); insertHtml(`<p>${cleanPage(`<img data-image="${img.id}" alt="${img.label.replace(/["<>&]/g, '')}">`, 'display', imageMap)}</p>`); }}>
                        <img src={img.url} alt={img.label} />
                      </button>
                    ))}
                  </div>
                )
              ) : (TOOL_GROUPS[Number(pop.kind.slice(1))]?.tools ?? []).map((t) => (
                <button type="button" role="menuitem" key={t.v} className={`sv-gt ${t.tone}`} onClick={() => { setPop(null); setSide('cmp'); setView(t.v); }} data-testid="proposal-tool" data-tool={t.v}>
                  <StudioIcon n={t.icon} s={14} sw={2} /><span><b>{t.name}</b><small>{t.line}</small></span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="sv-pr-ai" hidden={!panel} data-testid="proposal-fill">
          <div className="sv-pr-aic">
            <button type="button" disabled={locked} onMouseDown={keep} onClick={() => insertHtml(introBlock(facts))} data-testid="proposal-fill-intro">Introduction</button>
            <button type="button" disabled={locked} onMouseDown={keep} onClick={() => insertHtml(investmentBlock(facts))} data-testid="proposal-fill-investment">Investment table</button>
            <button type="button" disabled={locked} onMouseDown={keep} onClick={() => insertHtml(timelineBlock(facts, templateOrFilm(templateKey)))} data-testid="proposal-fill-timeline">Timeline</button>
            <button type="button" disabled={locked} onMouseDown={keep} onClick={() => insertHtml(TERMS_BLOCK)} data-testid="proposal-fill-terms">Terms (to fill in)</button>
          </div>
          <span className="sv-pr-ais">Filled from {production.title}&rsquo;s records as they stand now · no model writes here · review before sending</span>
        </div>

        <div className="sv-pr-vp" ref={vpRef} data-vp role="region" aria-roledescription="carousel" aria-label="Proposal pages">
          <div
            className="sv-pr-tr"
            data-tr
            ref={trRef}
            onInput={() => { if (lockedRef.current) return; fit(cur.current); mark(); later(); }}
            onMouseDown={(e) => {
              const pg = (e.target as Element).closest('.sv-pr-pg');
              if (pg !== null && !pg.classList.contains('sv-pgc')) { e.preventDefault(); go(pages().indexOf(pg as HTMLElement), true); }
            }}
            onPaste={(e) => {
              if (lockedRef.current) return;
              e.preventDefault();
              document.execCommand('insertHTML', false, pasted(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain'), imageMap));
              fit(cur.current);
              mark();
              later();
            }}
            data-testid="proposal-pages"
            data-count={nav.count}
          />
        </div>

        <div className="sv-pr-nav">
          <button type="button" aria-label="Previous page" disabled={nav.page === 0} onClick={() => go(cur.current - 1, true)} data-testid="proposal-prev">‹</button>
          <span data-pgn data-testid="proposal-page-of">Page {nav.page + 1} of {nav.count}</span>
          <div className="sv-pr-dots">
            {Array.from({ length: nav.count }, (_, i) => (
              // A page has no identity but its place in the document: the dot IS the page number.
              <i key={`page-${i + 1}`} className={i === nav.page ? 'sv-on' : ''} role="button" tabIndex={0} aria-label={`Page ${i + 1}`} onClick={() => go(i, true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') go(i, true); }} />
            ))}
          </div>
          <button type="button" aria-label="Next page" disabled={nav.page >= nav.count - 1} onClick={() => go(cur.current + 1, true)} data-testid="proposal-next">›</button>
          <button type="button" className="sv-add" disabled={locked} onClick={() => { newPage(''); go(pages().length - 1, true); mark(); }} data-testid="proposal-add-page">+ Add page</button>
        </div>

        <div className="sv-pr-act">
          <button type="button" className="sv-p" disabled={locked || busy} onClick={() => { void save(); }} data-testid="proposal-save"><StudioIcon n="bookmark" s={15} sw={2} /> {busy ? 'Saving…' : 'Save draft'}</button>
          <button type="button" onClick={pdf} data-testid="proposal-pdf"><StudioIcon n="upload" s={14} sw={2} /> PDF</button>
          <button type="button" onClick={word} data-testid="proposal-word"><StudioIcon n="upload" s={14} sw={2} /> Word</button>
          <span className="sv-fl" />
          <button type="button" className="sv-p2" onClick={props.onSend} data-testid="proposal-to-send"><StudioIcon n="send" s={15} sw={2} /> Send…</button>
        </div>
        <p className="s7p-status" aria-live="polite" data-testid="proposal-status-line">{status}</p>
        {notice === null ? null : <p className="s7p-status s7p-notice" data-testid="proposal-notice">{notice}</p>}
        {problem === null ? null : <p className="s7p-status s7p-problem" role="alert" data-testid="proposal-problem">{problem}</p>}
      </div>

      <ProposalSide
        tab={side}
        view={view}
        onTab={setSide}
        onView={setView}
        analysis={analysis}
        blocks={blocks}
        baseline={{ blocks: baselineBlocks, label: baseline.label }}
        locked={locked}
        signing={signing}
        onSigning={(k) => { void toggleSigning(k); }}
        onAdd={addClauses}
        onGo={goTo}
        onMask={maskAll}
        onInsert={(html, name) => append(html, `${name} added at the end`)}
        watermark={watermark}
        onWatermark={(w) => { setWatermark(w); mark(); }}
        templateKey={templateKey}
        onTemplate={applyTemplate}
        facts={{ title: production.title, studio: facts.studio, house: production.houseName }}
        standing={{
          status: record?.status ?? 'draft',
          sending: record?.sending != null && record.status === 'draft',
          savedAt: record?.bodySavedAt ?? null,
          sentAt: props.row?.sentAt ?? null,
          viewedAt: props.row?.viewedAt ?? null,
          decidedAt: props.row?.decidedAt ?? null,
        }}
      />
    </div>
  );
});
