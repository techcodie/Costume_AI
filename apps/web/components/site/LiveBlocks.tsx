'use client';

/**
 * SIR'S LIVE EDITING (Costume CMS, 14 December: VIEWS.live, "Click any text
 * and type"): a CMS page drawn as the site draws it, with every word field a
 * place to type.
 *
 * Two places use it. On the site, a CMS admin whose role has Content sees an
 * "Edit this page" button on a CMS page (LivePage); a visitor is served the
 * page exactly as before, and never this file's editing parts. In the CMS,
 * /admin/live draws the page with his sitemap beside it (LiveEditing.tsx).
 *
 * Only words change here. Pictures, and adding, moving or removing sections,
 * are the Page designer's; a formatted text is drawn as it is and changed in
 * the Form editor. Saving is PUT /api/admin/cms/live/pages/:id, which keeps
 * everything else about the page and refuses a save if the page's sections
 * changed meanwhile (routes/cms-live.ts).
 *
 * A field is named by identity — its section's id and, for a card or a
 * question, the item's id, both minted here and never stored — so nothing is
 * found by its place on the page.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { Block } from '../../lib/site-blocks';
import { CmsBlocks, keyedByPlace, type KeyedBlock, type LiveEdit, type SiteRecords } from './CmsBlocks';

interface Ed { id: string; block: Block; itemIds: string[] }

let seq = 0;
const mint = (): string => { seq += 1; return `lv${seq}`; };
const itemsOf = (b: Block): readonly unknown[] => ('items' in b ? b.items : []);
const edOf = (blocks: readonly Block[]): Ed[] => blocks.map((block) => ({ id: mint(), block, itemIds: itemsOf(block).map(() => mint()) }));

const NAMES: Record<string, string> = {
  title: 'Heading', h: 'Heading', sub: 'Text', body: 'Text', text: 'Text', btn: 'Button', label: 'Button', cap: 'Caption', tag: 'Tag',
  q: 'Question or quote', a: 'Answer', name: 'Name', role: 'Role',
};

/** One field to type in. Uncontrolled: the words typed are the field's, so a redraw never moves the caret. */
function LiveText({ text, multi, field, onText }: { text: string; multi: boolean; field: string; onText: (v: string) => void }): React.ReactElement {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [start] = useState(text);
  useEffect(() => { if (ref.current !== null) ref.current.textContent = start; }, [start]);
  return (
    <span ref={ref} className="cms-lv-tx" data-live="" data-field={field} data-multi={multi ? '' : undefined}
      contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" aria-multiline={multi} aria-label={NAMES[field] ?? 'Text'}
      onKeyDown={(ev) => { if (!multi && ev.key === 'Enter') ev.preventDefault(); }}
      onInput={(ev) => {
        const el = ev.currentTarget;
        onText(multi ? el.innerText.replace(/\n$/, '') : (el.textContent ?? '').replace(/\s*\n\s*/g, ' '));
      }} />
  );
}

/** How many words-fields differ between two versions of a page with the same sections. */
function differences(a: unknown, b: unknown): number {
  if (typeof a === 'string' || typeof b === 'string') return a === b ? 0 : 1;
  if (Array.isArray(a) && Array.isArray(b)) return a.reduce<number>((n, x, i) => n + differences(x, b[i]), 0);
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const ao = a as Record<string, unknown>, bo = b as Record<string, unknown>;
    return Object.keys(ao).reduce((n, k) => n + differences(ao[k], bo[k]), 0);
  }
  return 0;
}

export interface Live {
  keyed: KeyedBlock[];
  blocks: Block[];
  edit: LiveEdit;
  changes: number;
  canUndo: boolean;
  undo: () => void;
  discard: () => void;
  saved: () => void;
}

/** A page's words being edited: Undo for each run of typing in one field, Discard back to what is saved. */
export function useLive(start: readonly Block[]): Live {
  const [eds, setEds] = useState<Ed[]>(() => edOf(start));
  const [kept, setKept] = useState<Block[]>(() => start.slice());
  const [hist, setHist] = useState<Ed[][]>([]);
  const [gen, setGen] = useState(0);
  const typing = useRef<string | null>(null);
  const current = useRef(eds);
  current.current = eds;

  const set = (at: string, text: string): void => {
    if (typing.current !== at) { const now = current.current; setHist((h) => [...h.slice(-59), now]); typing.current = at; }
    const [bid, a, b] = at.split('|');
    setEds((list) => list.map((e) => {
      if (e.id !== bid) return e;
      if (b === undefined) return a === undefined ? e : { ...e, block: { ...e.block, [a]: text } as Block };
      const j = e.itemIds.indexOf(a ?? '');
      if (j < 0) return e;
      return { ...e, block: { ...e.block, items: itemsOf(e.block).map((it, k) => (k === j ? { ...(it as object), [b]: text } : it)) } as Block };
    }));
  };
  const blocks = eds.map((e) => e.block);
  const edit: LiveEdit = (at, text, multi) => (
    <LiveText key={`${at}#${gen}`} text={text} multi={multi} field={at.split('|').pop() ?? ''} onText={(v) => set(at, v)} />
  );
  return {
    keyed: eds.map((e) => ({ key: e.id, block: e.block, itemKeys: e.itemIds })),
    blocks,
    edit,
    changes: differences(kept, blocks),
    canUndo: hist.length > 0,
    undo: () => {
      const last = hist[hist.length - 1];
      if (last === undefined) return;
      setHist(hist.slice(0, -1));
      typing.current = null;
      setEds(last);
      setGen((g) => g + 1);
    },
    discard: () => { setEds(edOf(kept)); setHist([]); typing.current = null; setGen((g) => g + 1); },
    saved: () => { setKept(blocks); setHist([]); typing.current = null; },
  };
}

/** While editing, a link or a question's toggle is a place to type, not somewhere to go. */
export const holdStill = (ev: React.MouseEvent): void => {
  const t = ev.target as HTMLElement;
  if (t.closest('a') !== null || t.closest('summary') !== null) ev.preventDefault();
};

export const changesLine = (n: number): string => (n === 0 ? 'No unsaved changes' : n === 1 ? '1 unsaved change' : `${n} unsaved changes`);

/**
 * On the site, for a CMS admin with Content: the page as visitors see it, and
 * "Edit this page". Saving keeps the page published, so visitors see the new
 * words at once; the page is then read again from the server.
 */
export function LivePage({ pageId, blocks, records }: { pageId: string; blocks: readonly Block[]; records: SiteRecords | undefined }): React.ReactElement {
  const router = useRouter();
  const live = useLive(blocks);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!on) {
    return (
      <>
        <CmsBlocks blocks={keyedByPlace(blocks)} site records={records} />
        <button type="button" className="cms-lv-open" onClick={() => { setNote(null); setOn(true); }} data-testid="live-edit">Edit this page</button>
      </>
    );
  }
  const save = async (): Promise<void> => {
    setBusy(true);
    setNote(null);
    const r = await fetch(`/api/admin/cms/live/pages/${encodeURIComponent(pageId)}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ blocks: live.blocks, status: 'Published' }),
    }).catch(() => null);
    const answer = r === null ? null : ((await r.json().catch(() => null)) as { error?: string } | null);
    setBusy(false);
    if (r === null || !r.ok) { setNote(answer?.error ?? 'Nothing was saved. Try again.'); return; }
    live.saved();
    setNote('Saved. Visitors see it now.');
    router.refresh();
  };
  return (
    <>
      <div className="cms-lvbar" role="region" aria-label="Editing this page" data-testid="live-bar">
        <b>Editing this page</b>
        <span className={live.changes > 0 ? 'cms-lvbar-n on' : 'cms-lvbar-n'} data-testid="live-state">{changesLine(live.changes)}</span>
        <span className="cms-lvbar-sp" />
        {note !== null ? <span role="status" className="cms-lvbar-note" data-testid="live-note">{note}</span> : null}
        <button type="button" onClick={live.undo} disabled={!live.canUndo} data-testid="live-undo">Undo</button>
        <button type="button" onClick={live.discard} disabled={live.changes === 0} data-testid="live-discard">Discard</button>
        <button type="button" className="cms-lvbar-go" onClick={() => void save()} disabled={live.changes === 0 || busy} data-testid="live-save">Save</button>
        <button type="button" onClick={() => setOn(false)} disabled={live.changes > 0} title={live.changes > 0 ? 'Save or discard your changes first.' : undefined} data-testid="live-done">Done</button>
      </div>
      <p className="cms-lvbar-hint">Click any text and type. Pictures, and adding, moving or removing sections, are changed in the Page designer; formatted text in the Form editor.</p>
      <div onClickCapture={holdStill} data-testid="live-page">
        <CmsBlocks blocks={live.keyed} site records={records} edit={live.edit} />
      </div>
    </>
  );
}
