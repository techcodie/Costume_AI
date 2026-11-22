/**
 * THE CUSTOMIZE STUDIO — a full-screen editor for one reference and its back
 * view. Layout and feel from the prototype's `custStudio`; three of its
 * behaviours deliberately not copied: it measured clicks against the canvas
 * (pins drifted on a letterboxed image), it used the array index as a pin's
 * identity, and its Undo/Redo/Snapshot only showed a toast. Here a position is
 * the image's own 0..1, a pin is its annotation id, and undo really undoes.
 *
 * Pins ARE `moodboard_image_annotations`: type, label (the Part) and comment
 * (the Change). Adding and deleting save at once, a move saves on drop, typing
 * saves through one `useAutosave` per pin editor. Everything shown comes back
 * from the API; the AI request tab shows exactly what `edit-preview` returns
 * and never builds its own text.
 */
'use client';

import {
  useCallback, useEffect, useId, useMemo, useRef, useState,
} from 'react';

import type {
  Moodboard, MoodboardEdit, MoodboardImage, MoodboardImageAnnotation,
} from '../lib/api';
import { AiApply } from './studio/AiApply';
import {
  anchorLabel, CommentsPanel, ThreadMarkers, useMembers, useThreads, type NewAnchor,
} from './studio/Comments';
import { ComparePanel, VersionStrip } from './studio/Versions';
import { CreateDesignRequestPanel } from './CreateDesignRequestPanel';
import { PinEditor, type PinFields } from './studio/PinEditor';
import { StudioView, type ViewPin } from './studio/StudioView';
import {
  COMMENT_TOOL, ordered, PIN_INSTRUCTIONS, round6, TOOLS, toolForType, type Tool,
} from './studio/pins';
import { STYLE_OPTIONS as EMBROIDERY_STYLES, THREADS } from '../lib/embroidery';
import { hrefFor } from '../lib/entities';

type Tab = 'pins' | 'colour' | 'fabric' | 'embroidery' | 'ai' | 'comments';
const TABS: { key: Tab; label: string }[] = [
  { key: 'pins', label: 'Pins' },
  { key: 'colour', label: 'Colour' },
  { key: 'fabric', label: 'Fabric' },
  { key: 'embroidery', label: 'Embroidery' },
  { key: 'ai', label: 'AI request' },
  { key: 'comments', label: 'Comments' },
];

interface Placed { x: number; y: number }
type PinSnapshot = PinFields & Placed;

type HistoryEntry =
  | { kind: 'add' | 'delete'; imageId: string; pinId: string; pin: PinSnapshot }
  | { kind: 'move'; imageId: string; pinId: string; from: Placed; to: Placed }
  | { kind: 'edit'; imageId: string; pinId: string; from: PinFields; to: PinFields };

interface Pickers {
  palette: { name: string; colours: { word: string; hex: string | null; role: string }[] } | null;
  fabrics: string[];
}

interface PreviewView { imageId: string; view: string; pinCount: number; lines: string[]; prompt: string | null }

// One fixed locale and zone, so the server's render and the browser's agree.
const ADDED = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

const snapshotOf = (p: MoodboardImageAnnotation): PinSnapshot => ({
  type: p.type, label: p.label, comment: p.comment, x: p.x, y: p.y,
});

export function MoodboardStudio({
  board, front, back, candidates, onClose, refresh, upload,
}: {
  board: Moodboard;
  front: MoodboardImage;
  back: MoodboardImage | null;
  /** Images on this board that could become the back view. */
  candidates: readonly MoodboardImage[];
  onClose: () => void;
  refresh: () => Promise<void>;
  /** The board's upload sequence; resolves to the new image id, or null with the reason already shown. */
  upload: (file: File) => Promise<string | null>;
}): React.ReactElement {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const instructionsId = useId();
  const [armed, setArmed] = useState<Tool | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ kind: 'draft'; imageId: string; point: Placed; tool: Tool } | { kind: 'pin'; pinId: string } | null>(null);
  const [injected, setInjected] = useState<{ text: string; nonce: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [greyscale, setGreyscale] = useState(false);
  const [tab, setTab] = useState<Tab>('pins');
  const [newAnchor, setNewAnchor] = useState<NewAnchor | null>(null);
  const [selectedThread, setSelectedThread] = useState<string | null>(null);
  const clearAnchor = useCallback(() => setNewAnchor(null), []);
  const members = useMembers();
  // Loaded at once (the canvas shows comment markers); polled while the
  // Comments tab is open.
  const threads = useThreads(board.id, front.id, tab === 'comments');
  const [narrow, setNarrow] = useState(false);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [live, setLive] = useState('');
  const [op, setOp] = useState<{ state: 'idle' | 'saving' | 'saved' } | { state: 'error'; retry: () => void }>({ state: 'idle' });
  const [overrides, setOverrides] = useState<Record<string, Placed>>({});
  const [pickers, setPickers] = useState<Pickers | null | 'failed'>(null);
  const [eyeDropper, setEyeDropper] = useState(false);
  const [backProblem, setBackProblem] = useState<string | null>(null);
  const [backBusy, setBackBusy] = useState(false);
  const [pickBack, setPickBack] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const flushRef = useRef<(() => void) | null>(null);
  const undoStack = useRef<HistoryEntry[]>([]);
  const redoStack = useRef<HistoryEntry[]>([]);
  const remap = useRef(new Map<string, string>());
  const [, bumpHistory] = useState(0);
  const [edits, setEdits] = useState<MoodboardEdit[] | null | 'failed'>(null);
  const [comparing, setComparing] = useState<string | null>(null);
  const [startFrom, setStartFromState] = useState<Record<'front' | 'back', string | null>>({ front: null, back: null });

  // Versions are read from the API, and re-read on a load failure: their URLs
  // live 60 seconds, and a studio stays open far longer.
  const loadEdits = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(`/api/moodboards/${board.id}/images/${front.id}/edits`);
      if (!response.ok) { setEdits('failed'); return; }
      setEdits((await response.json() as { edits: MoodboardEdit[] }).edits);
    } catch {
      setEdits('failed');
    }
  }, [board.id, front.id]);
  useEffect(() => { void loadEdits(); }, [loadEdits]);

  useEffect(() => { setHydrated(true); }, []);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const apply = (): void => setNarrow(query.matches);
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);
  useEffect(() => { setEyeDropper(typeof window !== 'undefined' && 'EyeDropper' in window); }, []);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/moodboards/pickers')
      .then(async (r) => (r.ok ? await r.json() as Pickers : 'failed' as const))
      .then((body) => { if (!cancelled) setPickers(body); })
      .catch(() => { if (!cancelled) setPickers('failed'); });
    return () => { cancelled = true; };
  }, []);

  // Focus starts inside the dialog.
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('[data-testid="studio-close"]')?.focus();
  }, []);

  const resolve = (id: string): string => {
    let current = id;
    for (let i = 0; i < 50 && remap.current.has(current); i += 1) current = remap.current.get(current) ?? current;
    return current;
  };

  const views = useMemo(() => {
    const list: { image: MoodboardImage; label: string | null; side: 'front' | 'back' }[] = back === null
      ? [{ image: front, label: null, side: 'front' }]
      : [{ image: front, label: 'Front', side: 'front' }, { image: back, label: 'Back', side: 'back' }];
    return list.map((v) => ({
      ...v,
      pins: ordered(v.image.annotations).map((pin, i): ViewPin => ({
        pin: overrides[pin.id] === undefined ? pin : { ...pin, ...overrides[pin.id] }, number: i + 1,
      })),
    }));
  }, [front, back, overrides]);

  const findPin = (pinId: string): { pin: MoodboardImageAnnotation; number: number; imageId: string } | null => {
    for (const v of views) {
      const found = v.pins.find((p) => p.pin.id === pinId);
      if (found !== undefined) return { ...found, imageId: v.image.id };
    }
    return null;
  };

  /* ── the API, with a status the top bar can show ── */

  // ONE AT A TIME, in the order they were made: two quick keyboard moves must
  // not land on the server in the opposite order and leave the older position.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback((task: () => Promise<boolean>): Promise<boolean> => {
    const next = queue.current.then(async () => {
      setOp({ state: 'saving' });
      let ok = false;
      try { ok = await task(); } catch { ok = false; }
      if (ok) {
        await refresh();
        setOp({ state: 'saved' });
      } else {
        setOp({ state: 'error', retry: () => { void run(task); } });
      }
      return ok;
    });
    queue.current = next.catch(() => undefined);
    return next;
  }, [refresh]);

  const base = (imageId: string): string => `/api/moodboards/${board.id}/images/${imageId}/annotations`;

  const createPin = async (imageId: string, pin: PinSnapshot): Promise<{ id: string } | { error: string }> => {
    const response = await fetch(base(imageId), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(pin),
    });
    const body = await readJson(response);
    if (!response.ok || typeof body['id'] !== 'string') {
      return { error: typeof body['detail'] === 'string' ? body['detail'] : typeof body['error'] === 'string' ? body['error'] : 'The pin could not be saved.' };
    }
    return { id: body['id'] };
  };
  const patchPin = async (imageId: string, pinId: string, patch: Partial<PinSnapshot>): Promise<boolean> => {
    const response = await fetch(`${base(imageId)}/${pinId}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch),
    });
    return response.ok;
  };
  const deletePin = async (imageId: string, pinId: string): Promise<boolean> => {
    const response = await fetch(`${base(imageId)}/${pinId}`, { method: 'DELETE' });
    return response.ok || response.status === 204;
  };

  const record = (entry: HistoryEntry): void => {
    undoStack.current.push(entry);
    redoStack.current = [];
    bumpHistory((n) => n + 1);
  };

  /* ── placing, moving, deleting ── */

  const place = (imageId: string, point: Placed): void => {
    if (armed === null) return;
    if (armed.key === 'comment') {
      const side = back !== null && imageId === back.id ? ' on the back' : back !== null ? ' on the front' : '';
      setNewAnchor({ kind: 'point', imageId, x: round6(point.x), y: round6(point.y), label: `a point${side}` });
      setTab('comments');
      setArmed(null);
      return;
    }
    setEditor({ kind: 'draft', imageId, point, tool: armed });
    setArmed(null); // one pin per arming
    setSelected(null);
  };

  const saveDraft = async (fields: PinFields): Promise<string | null> => {
    if (editor?.kind !== 'draft') return 'Nothing to save.';
    const { imageId, point } = editor;
    const pin = { ...fields, x: round6(point.x), y: round6(point.y) };
    setOp({ state: 'saving' });
    const created = await createPin(imageId, pin);
    if ('error' in created) { setOp({ state: 'idle' }); return created.error; }
    record({ kind: 'add', imageId, pinId: created.id, pin });
    await refresh();
    setOp({ state: 'saved' });
    setEditor(null);
    setSelected(created.id);
    return null;
  };

  /** Show `to` at once; drop the local position once the saved one is back,
   * unless a newer move has replaced it meanwhile. */
  const moveTo = (imageId: string, pinId: string, to: Placed): void => {
    setOverrides((o) => ({ ...o, [pinId]: to }));
    void run(() => patchPin(imageId, pinId, to)).finally(() => {
      setOverrides((o) => {
        const current = o[pinId];
        if (current === undefined || current.x !== to.x || current.y !== to.y) return o;
        const n = { ...o };
        delete n[pinId];
        return n;
      });
    });
  };

  const moveEnd = (pinId: string, from: Placed, to: Placed): void => {
    const found = findPin(pinId);
    if (found === null) return;
    record({ kind: 'move', imageId: found.imageId, pinId, from, to });
    moveTo(found.imageId, pinId, to);
  };

  const keyMove = (pinId: string, dx: number, dy: number): void => {
    const found = findPin(pinId);
    if (found === null) return;
    const from = { x: found.pin.x, y: found.pin.y };
    const to = { x: round6(from.x + dx), y: round6(from.y + dy) };
    setLive(`Pin ${found.number} moved to ${Math.round(to.x * 100)}%, ${Math.round(to.y * 100)}%`);
    record({ kind: 'move', imageId: found.imageId, pinId, from, to });
    moveTo(found.imageId, pinId, to);
  };

  const remove = (pinId: string): void => {
    const found = findPin(pinId);
    if (found === null) return;
    record({ kind: 'delete', imageId: found.imageId, pinId, pin: snapshotOf(found.pin) });
    if (editor?.kind === 'pin' && editor.pinId === pinId) setEditor(null);
    if (selected === pinId) setSelected(null);
    setLive(`Pin ${found.number} removed`);
    void run(() => deletePin(found.imageId, pinId));
  };

  /* ── undo and redo, of real saves ── */

  const apply = async (entry: HistoryEntry, direction: 'undo' | 'redo'): Promise<boolean> => {
    const id = resolve(entry.pinId);
    if (entry.kind === 'move') return patchPin(entry.imageId, id, direction === 'undo' ? entry.from : entry.to);
    if (entry.kind === 'edit') return patchPin(entry.imageId, id, direction === 'undo' ? entry.from : entry.to);
    const recreate = (entry.kind === 'add') === (direction === 'redo');
    if (!recreate) return deletePin(entry.imageId, id);
    // The API mints a new id; later history steps follow it through `remap`.
    const created = await createPin(entry.imageId, entry.pin);
    if ('error' in created) return false;
    remap.current.set(id, created.id);
    return true;
  };

  const undo = (): void => {
    const entry = undoStack.current.pop();
    if (entry === undefined) return;
    bumpHistory((n) => n + 1);
    void run(async () => {
      const ok = await apply(entry, 'undo');
      if (ok) redoStack.current.push(entry); else undoStack.current.push(entry);
      return ok;
    });
  };
  const redo = (): void => {
    const entry = redoStack.current.pop();
    if (entry === undefined) return;
    bumpHistory((n) => n + 1);
    void run(async () => {
      const ok = await apply(entry, 'redo');
      if (ok) undoStack.current.push(entry); else redoStack.current.push(entry);
      return ok;
    });
  };

  /* ── selection, pan into view ── */

  const select = (pinId: string, panTo = false): void => {
    setSelected(pinId);
    if (!panTo || zoom <= 1) return;
    const found = findPin(pinId);
    if (found === null) return;
    // Centre the pin: with transform scale(z) translate(t%), a frame point p
    // sits at the centre when t = 50 - 100p.
    setPan({ x: Math.max(-50, Math.min(50, 50 - found.pin.x * 100)), y: Math.max(-50, Math.min(50, 50 - found.pin.y * 100)) });
  };

  /* ── closing, which saves first ── */

  const close = (): void => {
    flushRef.current?.();
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const target = e.target as HTMLElement;
    const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
    if (e.key === 'Escape') {
      e.preventDefault();
      if (editor !== null) {
        if (editor.kind === 'pin') flushRef.current?.();
        setEditor(null);
        return;
      }
      if (armed !== null) { setArmed(null); return; }
      // In a comment box, Escape leaves the box rather than the studio.
      if (typing) { target.blur(); return; }
      close();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = [...(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]):not([type="file"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? [])].filter((el) => el.offsetParent !== null);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (first === undefined || last === undefined) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };

  const onWheel = useCallback((e: WheelEvent): void => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom((z) => Math.min(4, Math.max(1, Number((z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)).toFixed(3)))));
    }
  }, []);
  useEffect(() => { if (zoom === 1) setPan({ x: 0, y: 0 }); }, [zoom]);

  /* ── pickers fill the Change text ── */

  const applyChange = (text: string): void => {
    if (editor !== null) { setInjected({ text, nonce: Date.now() }); return; }
    if (selected !== null) {
      setEditor({ kind: 'pin', pinId: selected });
      setInjected({ text, nonce: Date.now() });
      return;
    }
    setLive('Select a pin first, then pick.');
  };

  const pickFromScreen = async (): Promise<void> => {
    const Ctor = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (Ctor === undefined) return;
    try {
      const { sRGBHex } = await new Ctor().open();
      applyChange(`Change to colour ${sRGBHex}`);
    } catch {
      // The person pressed Escape in the picker: nothing to apply.
    }
  };

  /* ── copy a pin to the other side ── */

  const copyAcross = async (pinId: string): Promise<void> => {
    const found = findPin(pinId);
    if (found === null || back === null) return;
    const target = found.imageId === front.id ? back.id : front.id;
    const pin = { ...snapshotOf(found.pin), x: round6(1 - found.pin.x), y: found.pin.y };
    setOp({ state: 'saving' });
    const created = await createPin(target, pin);
    if ('error' in created) { setOp({ state: 'error', retry: () => { void copyAcross(pinId); } }); return; }
    record({ kind: 'add', imageId: target, pinId: created.id, pin });
    await refresh();
    setOp({ state: 'saved' });
    setSelected(created.id);
    setEditor({ kind: 'pin', pinId: created.id });
  };

  /* ── back view ── */

  const linkBack = async (backImageId: string): Promise<void> => {
    setBackBusy(true);
    setBackProblem(null);
    const response = await fetch(`/api/moodboards/${board.id}/images/${front.id}/back-view`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ backImageId }),
    });
    const body = await readJson(response);
    setBackBusy(false);
    if (!response.ok) {
      setBackProblem(`${typeof body['detail'] === 'string' ? body['detail'] : 'The back view could not be linked.'} The picture is on the board; choose it below to link it again.`);
      await refresh();
      return;
    }
    await refresh();
  };

  const uploadBack = async (file: File): Promise<void> => {
    setBackBusy(true);
    setBackProblem(null);
    const id = await upload(file);
    setBackBusy(false);
    if (id === null) { setBackProblem('The back view did not upload. Try again.'); return; }
    setPickBack(id);
    await linkBack(id);
  };

  const unlinkBack = async (): Promise<void> => {
    setBackBusy(true);
    const response = await fetch(`/api/moodboards/${board.id}/images/${front.id}/back-view`, { method: 'DELETE' });
    setBackBusy(false);
    if (!response.ok && response.status !== 204) { setBackProblem('The back view could not be removed. Try again.'); return; }
    setSide('front');
    await refresh();
  };

  /* ── the AI request, exactly as the API will send it ── */

  const [preview, setPreview] = useState<{ state: 'loading' } | { state: 'ok'; views: PreviewView[] } | { state: 'empty' } | { state: 'failed' }>({ state: 'loading' });
  const pinSignature = views.map((v) => v.pins.map((p) => `${p.pin.id}:${p.pin.label}:${p.pin.comment}:${p.pin.x}:${p.pin.y}`).join('|')).join('/');
  const loadPreview = useCallback(async () => {
    setPreview({ state: 'loading' });
    try {
      const response = await fetch(`/api/moodboards/${board.id}/images/${front.id}/edit-preview`);
      const body = await readJson(response);
      if (response.status === 400 && body['error'] === 'nothing_to_change') { setPreview({ state: 'empty' }); return; }
      if (!response.ok) { setPreview({ state: 'failed' }); return; }
      setPreview({ state: 'ok', views: body['views'] as PreviewView[] });
    } catch {
      setPreview({ state: 'failed' });
    }
  }, [board.id, front.id]);
  useEffect(() => { if (tab === 'ai') void loadPreview(); }, [tab, pinSignature, loadPreview]);

  /* ── render ── */

  const editorPin = editor?.kind === 'pin' ? findPin(editor.pinId) : null;
  const pinThreadCounts = new Map<string, number>();
  for (const t of threads.data?.threads ?? []) {
    if (t.anchor.kind === 'pin' && !t.anchor.removed) pinThreadCounts.set(t.anchor.annotationId, (pinThreadCounts.get(t.anchor.annotationId) ?? 0) + 1);
  }
  const draftFor = (imageId: string): Placed | null => (editor?.kind === 'draft' && editor.imageId === imageId ? editor.point : null);
  const characterLabel = board.subjectKind === 'character' ? (board.characterName ?? 'unnamed character') : 'costume';
  const title = front.sourceTitle ?? 'Reference';
  const shownViews = narrow && back !== null ? views.filter((v) => v.side === side) : views;
  const canUndo = undoStack.current.length > 0;
  const canRedo = redoStack.current.length > 0;
  const backCandidates = candidates.filter((c) => c.id !== front.id);

  return (
    <div
      ref={dialogRef}
      className="studio"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="studio"
      data-image-id={front.id}
      onKeyDown={onKeyDown}
    >
      <header className="studio__topbar">
        <div className="studio__titles">
          <h2 className="studio__title" id={titleId}>Customize: <em>{title}</em></h2>
          <p className="studio__crumb">{board.name} · {characterLabel}</p>
        </div>
        <div className="studio__actions">
          <span className="studio__op-status" role="status" data-testid="studio-op-status">
            {op.state === 'saving' ? 'Saving…' : op.state === 'saved' ? 'Saved' : null}
          </span>
          {op.state === 'error' ? (
            <span className="studio__op-status is-error" role="alert" data-testid="studio-op-error">
              Couldn&apos;t save -{' '}
              <button type="button" className="button button--ghost" onClick={op.retry}>Retry</button>
            </span>
          ) : null}
          <button type="button" className="button button--ghost" data-testid="studio-undo" disabled={!canUndo} onClick={undo}>Undo</button>
          <button type="button" className="button button--ghost" data-testid="studio-redo" disabled={!canRedo} onClick={redo}>Redo</button>
          <button type="button" className="studio__close" data-testid="studio-close" aria-label="Close the Customize studio" onClick={close}>×</button>
        </div>
      </header>

      <div className="studio__body">
        <nav className="studio__rail" aria-label="Tools">
          <p className="studio__rail-label">Pick a tool, then click the picture</p>
          {TOOLS.map((tool) => (
            <button
              key={tool.key}
              type="button"
              className={`studio__tool${armed?.key === tool.key ? ' is-armed' : ''}`}
              data-testid={`studio-tool-${tool.key}`}
              aria-pressed={armed?.key === tool.key}
              onClick={() => { setEditor(null); setArmed((a) => (a?.key === tool.key ? null : tool)); }}
            >
              <span className="studio__tool-dot" style={{ background: tool.colourVar }} aria-hidden="true" />
              {tool.label}
            </button>
          ))}
          <button
            type="button"
            className={`studio__tool${armed?.key === 'comment' ? ' is-armed' : ''}`}
            data-testid="studio-tool-comment"
            aria-pressed={armed?.key === 'comment'}
            onClick={() => { setEditor(null); setArmed((a) => (a?.key === 'comment' ? null : COMMENT_TOOL)); }}
          >
            <span className="studio__tool-dot is-bubble" style={{ background: COMMENT_TOOL.colourVar }} aria-hidden="true" />
            Comment
          </button>
          <hr className="studio__rail-rule" />
          <div className="studio__zoom" role="group" aria-label="Zoom">
            <button type="button" className="button button--ghost" data-testid="studio-zoom-out" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, Number((z / 1.25).toFixed(3))))}>−</button>
            <span className="studio__zoom-label" data-testid="studio-zoom-label">{Math.round(zoom * 100)}%</span>
            <button type="button" className="button button--ghost" data-testid="studio-zoom-in" aria-label="Zoom in" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, Number((z * 1.25).toFixed(3))))}>+</button>
          </div>
          {zoom > 1 ? (
            <div className="studio__pan" role="group" aria-label="Move the view">
              <button type="button" className="button button--ghost" aria-label="Move the view left" onClick={() => setPan((p) => ({ ...p, x: Math.min(50, p.x + 10) }))}>←</button>
              <button type="button" className="button button--ghost" aria-label="Move the view up" onClick={() => setPan((p) => ({ ...p, y: Math.min(50, p.y + 10) }))}>↑</button>
              <button type="button" className="button button--ghost" aria-label="Move the view down" onClick={() => setPan((p) => ({ ...p, y: Math.max(-50, p.y - 10) }))}>↓</button>
              <button type="button" className="button button--ghost" aria-label="Move the view right" onClick={() => setPan((p) => ({ ...p, x: Math.max(-50, p.x - 10) }))}>→</button>
            </div>
          ) : null}
          <button
            type="button"
            className={`studio__tool${greyscale ? ' is-armed' : ''}`}
            data-testid="studio-greyscale"
            aria-pressed={greyscale}
            onClick={() => setGreyscale((g) => !g)}
          >
            Grey-scale
          </button>
        </nav>

        <section className="studio__canvas" aria-label="The picture">
          {/* Always present on the picture, so arming a tool never moves it
              under the pointer; left out while comparing, where pins can't be
              placed and it would push the compare bar down. */}
          {comparing === null ? (
            <p className={`studio__hint${armed === null ? ' is-idle' : ''}`} data-testid="studio-placing-hint" aria-live="polite">
              {armed === null
                ? 'Pick a tool, then click the picture where something should change.'
                : armed.key === 'comment'
                  ? 'Click the picture to place a comment · Esc to cancel'
                  : `Click the picture to place a ${armed.label.toLowerCase()} pin · Esc to cancel`}
            </p>
          ) : null}
          {narrow && back !== null ? (
            <div className="studio__side-switch" role="group" aria-label="Which side">
              {(['front', 'back'] as const).map((s) => (
                <button key={s} type="button" className={`button button--ghost${side === s ? ' is-active' : ''}`} aria-pressed={side === s} data-testid={`studio-side-${s}`} onClick={() => setSide(s)}>
                  {s === 'front' ? 'Front' : 'Back'}
                </button>
              ))}
            </div>
          ) : null}
          {comparing !== null && Array.isArray(edits) ? (() => {
            const edit = edits.find((e) => e.id === comparing);
            const side = edit === undefined ? null : views.find((v) => v.image.id === edit.imageId);
            if (edit === undefined || side === undefined || side === null) return null;
            return (
              <ComparePanel
                image={side.image}
                edits={edits.filter((e) => e.imageId === side.image.id)}
                editId={comparing}
                onSelect={setComparing}
                onClose={() => setComparing(null)}
                onEditAgain={(chosen) => {
                  setStartFromState((s) => ({ ...s, [side.side]: chosen.id }));
                  setComparing(null);
                  setTab('ai');
                }}
                onExpired={loadEdits}
                internalReference={side.image.sourceKind === 'pinterest_link'}
                extra={(
                  <>
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="studio-comment-version"
                      onClick={() => {
                        setNewAnchor({ kind: 'edit', imageId: side.image.id, editId: edit.id, label: `v${edit.seq + 1}` });
                        setTab('comments');
                      }}
                    >
                      Comment on this version
                    </button>
                    {(() => {
                      // CARRIED FORWARD: open threads on the version this one started from.
                      const baseId = edit.baseEditId;
                      const carried = baseId === null || threads.data === null ? []
                        : threads.data.threads.filter((t) => t.status === 'open' && t.anchor.kind === 'edit' && t.anchor.editId === baseId);
                      if (carried.length === 0) return null;
                      const base = edits.find((e) => e.id === baseId);
                      return (
                        <section className="studio__carried" data-testid="studio-carried-threads" aria-label="Open on the version this started from">
                          <h4 className="studio__pin-group-title">Open on v{base === undefined ? '?' : base.seq + 1} (the version this started from)</h4>
                          <ul className="studio__ai-lines">
                            {carried.map((t) => (
                              <li key={t.id} data-testid="studio-carried-thread" data-thread-id={t.id}>
                                <button type="button" className="button button--ghost" onClick={() => { setSelectedThread(t.id); setTab('comments'); }}>
                                  {anchorLabel(t)}
                                </button>{' '}
                                {t.comments[0]?.deleted === false ? t.comments[0].body.slice(0, 120) : 'Comment removed'}
                              </li>
                            ))}
                          </ul>
                        </section>
                      );
                    })()}
                  </>
                )}
              />
            );
          })() : null}
          {/* Compare replaces the pin views while it is open. */}
          {comparing === null ? (
          <div className={`studio__views${shownViews.length > 1 ? ' is-pair' : ''}`}>
            {shownViews.map((v) => (
              <div key={v.image.id} className="studio__view-cell">
              <StudioView
                image={v.image}
                label={v.label}
                pins={v.pins}
                selectedPinId={selected}
                armedTool={armed}
                draftPoint={draftFor(v.image.id)}
                zoom={zoom}
                pan={pan}
                greyscale={greyscale}
                instructionsId={instructionsId}
                onPlace={(point) => place(v.image.id, point)}
                onSelect={(pinId) => select(pinId)}
                onOpenEditor={(pinId) => { setSelected(pinId); setEditor({ kind: 'pin', pinId }); }}
                onMoveEnd={moveEnd}
                onKeyMove={keyMove}
                onDelete={remove}
                onExpired={refresh}
                onWheel={onWheel}
                pinThreadCounts={pinThreadCounts}
                overlay={threads.data === null ? null : (
                  <ThreadMarkers
                    threads={threads.data.threads}
                    imageId={v.image.id}
                    selectedThreadId={selectedThread}
                    onSelect={(id) => { setSelectedThread(id); setTab('comments'); }}
                  />
                )}
              />
              {edits === 'failed' ? (
                <p className="field__problem" role="alert">
                  The versions could not be read. <button type="button" className="button button--ghost" onClick={() => void loadEdits()}>Retry</button>
                </p>
              ) : Array.isArray(edits) ? (
                <VersionStrip
                  image={v.image}
                  edits={edits.filter((e) => e.imageId === v.image.id)}
                  comparing={comparing}
                  onCompare={setComparing}
                  onExpired={loadEdits}
                  onOriginalExpired={refresh}
                  label={v.label?.toLowerCase() ?? 'picture'}
                />
              ) : <p className="studio__empty" role="status">Reading versions…</p>}
              </div>
            ))}
          </div>
          ) : null}
          <p className="visually-hidden" id={instructionsId}>{PIN_INSTRUCTIONS}</p>
          <p className="visually-hidden" aria-live="polite" data-testid="studio-live">{live}</p>

          <div className="studio__back-controls" data-testid="studio-back-controls">
            {back === null ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  hidden
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  data-testid="studio-back-file"
                  disabled={!hydrated}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file !== undefined) void uploadBack(file);
                  }}
                />
                <button type="button" className="button button--ghost" data-testid="studio-add-back-upload" disabled={!hydrated || backBusy} onClick={() => fileRef.current?.click()}>
                  Add back view
                </button>
                {backCandidates.length > 0 ? (
                  <span className="studio__back-pick">
                    <label className="field">
                      <span className="field__label">Or link a picture on this board as the back</span>
                      <select className="field__input" data-testid="studio-back-pick" value={pickBack} onChange={(e) => setPickBack(e.target.value)}>
                        <option value="">Choose a picture</option>
                        {backCandidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.sourceTitle ?? `Picture added ${ADDED.format(new Date(c.createdAt))} UTC`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="button" className="button button--ghost" data-testid="studio-back-link" disabled={pickBack === '' || backBusy} onClick={() => void linkBack(pickBack)}>
                      Link as back view
                    </button>
                  </span>
                ) : null}
              </>
            ) : (
              <button type="button" className="button button--ghost" data-testid="studio-remove-back" disabled={backBusy} onClick={() => void unlinkBack()}>
                Remove back view
              </button>
            )}
            {backBusy ? <span className="studio__op-status" role="status">Working…</span> : null}
            {backProblem !== null ? <p className="field__problem" role="alert" data-testid="studio-back-problem">{backProblem}</p> : null}
          </div>
        </section>

        <aside className="studio__panel" aria-label="Pins and changes">
          {editor !== null ? (
            editor.kind === 'draft' ? (
              <PinEditor
                key={`draft-${editor.imageId}-${editor.point.x}-${editor.point.y}`}
                mode="draft"
                initial={{ type: editor.tool.types[0] ?? 'detail', label: '', comment: '' }}
                tool={editor.tool}
                number={null}
                onSaveDraft={saveDraft}
                onCancel={() => setEditor(null)}
                save={async () => {}}
                onClose={() => setEditor(null)}
                registerFlush={(f) => { flushRef.current = f; }}
                injectedComment={injected}
              />
            ) : editorPin !== null ? (
              <PinEditor
                key={editorPin.pin.id}
                mode="existing"
                initial={{ type: editorPin.pin.type, label: editorPin.pin.label, comment: editorPin.pin.comment }}
                tool={toolForType(editorPin.pin.type)}
                number={editorPin.number}
                onSaveDraft={async () => null}
                onCancel={() => setEditor(null)}
                save={async (patch) => {
                  const ok = await patchPin(editorPin.imageId, editorPin.pin.id, patch);
                  if (!ok) throw new Error('save failed');
                  await refresh();
                }}
                onClose={(before, after) => {
                  if (before.label !== after.label || before.comment !== after.comment || before.type !== after.type) {
                    record({ kind: 'edit', imageId: editorPin.imageId, pinId: editorPin.pin.id, from: before, to: after });
                  }
                  setEditor(null);
                }}
                registerFlush={(f) => { flushRef.current = f; }}
                injectedComment={injected}
                extraActions={(
                  <>
                    {back !== null ? (
                      <button type="button" className="button button--ghost" data-testid="studio-copy-across" onClick={() => void copyAcross(editorPin.pin.id)}>
                        {editorPin.imageId === front.id ? 'Copy to back' : 'Copy to front'}
                      </button>
                    ) : null}
                    <button type="button" className="button button--ghost" data-testid="studio-pin-delete" onClick={() => remove(editorPin.pin.id)}>
                      Delete pin
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="studio-pin-comment"
                      onClick={() => {
                        flushRef.current?.();
                        setNewAnchor({
                          kind: 'pin', imageId: editorPin.imageId, annotationId: editorPin.pin.id,
                          label: `Pin ${editorPin.number} - ${editorPin.pin.label}`,
                        });
                        setEditor(null);
                        setTab('comments');
                      }}
                    >
                      Comment
                    </button>
                  </>
                )}
              />
            ) : null
          ) : null}

          <div className="studio__tabs" role="tablist" aria-label="Studio panels">
            {TABS.map((t, i) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`studio-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls={`studio-tabpanel-${t.key}`}
                tabIndex={tab === t.key ? 0 : -1}
                className={`studio__tab${tab === t.key ? ' is-active' : ''}`}
                data-testid={`studio-tab-${t.key}`}
                onClick={() => setTab(t.key)}
                onKeyDown={(e) => {
                  const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                  if (delta === 0) return;
                  e.preventDefault();
                  const next = TABS[(i + delta + TABS.length) % TABS.length];
                  if (next === undefined) return;
                  setTab(next.key);
                  document.getElementById(`studio-tab-${next.key}`)?.focus();
                }}
              >
                {t.key === 'comments' && threads.data !== null ? `Comments (${threads.data.openCount})` : t.label}
              </button>
            ))}
          </div>

          <div className="studio__tabpanel" role="tabpanel" id={`studio-tabpanel-${tab}`} aria-labelledby={`studio-tab-${tab}`}>
            {tab === 'pins' ? (
              views.every((v) => v.pins.length === 0) ? (
                <p className="studio__empty" data-testid="studio-pins-empty">No pins yet. Pick a tool on the left, then click the picture where something should change.</p>
              ) : (
                views.map((v) => (
                  <div key={v.image.id} className="studio__pin-group">
                    {v.label !== null ? <h3 className="studio__pin-group-title">{v.label}</h3> : null}
                    {v.pins.length === 0 ? <p className="studio__empty">No pins on the {v.label?.toLowerCase() ?? 'picture'}.</p> : (
                      <ol className="studio__pin-list" data-testid="studio-pin-list">
                        {v.pins.map(({ pin, number }) => (
                          <li key={pin.id}>
                            <button
                              type="button"
                              className={`studio__pin-row${selected === pin.id ? ' is-selected' : ''}`}
                              data-testid="studio-pin-row"
                              data-annotation-id={pin.id}
                              aria-current={selected === pin.id ? 'true' : undefined}
                              onClick={() => { select(pin.id, true); setEditor({ kind: 'pin', pinId: pin.id }); }}
                            >
                              <span className="studio__pin-row-number" style={{ background: toolForType(pin.type).colourVar }}>{number}</span>
                              <span className="studio__pin-row-text"><b>{pin.label}</b> {pin.comment}</span>
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ))
              )
            ) : null}

            {tab === 'colour' ? (
              <div data-testid="studio-colour-panel">
                {eyeDropper ? (
                  <button type="button" className="button button--ghost" data-testid="studio-eyedropper" onClick={() => void pickFromScreen()}>
                    Pick a colour from the screen
                  </button>
                ) : null}
                {pickers === null ? <p className="studio__empty" role="status">Loading the palette…</p>
                  : pickers === 'failed' ? <p className="field__problem" role="alert">The palette could not be loaded. Type the colour into Change instead.</p>
                    : pickers.palette === null || pickers.palette.colours.length === 0 ? (
                      <p className="studio__empty" data-testid="studio-palette-empty">
                        This production has no palette yet. Set one on the Costume page, or type the colour into Change.
                      </p>
                    ) : (
                      <>
                        <p className="studio__panel-note">{pickers.palette.name} — select a pin, then a colour.</p>
                        <ul className="studio__swatches">
                          {pickers.palette.colours.map((c) => (
                            <li key={c.word}>
                              <button type="button" className="studio__swatch" data-testid="studio-palette-colour" data-word={c.word} onClick={() => applyChange(`Change to ${c.word}`)}>
                                <span className="studio__swatch-chip" style={c.hex === null ? undefined : { background: c.hex }} aria-hidden="true" />
                                {c.word}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
              </div>
            ) : null}

            {tab === 'fabric' ? (
              <div data-testid="studio-fabric-panel">
                {pickers === null ? <p className="studio__empty" role="status">Loading fabrics…</p>
                  : pickers === 'failed' ? <p className="field__problem" role="alert">The fabric list could not be loaded. Type the fabric into Change instead.</p>
                    : pickers.fabrics.length === 0 ? (
                      <p className="studio__empty">No fabric words in this production&apos;s vocabulary yet. Type the fabric into Change.</p>
                    ) : (
                      <ul className="studio__word-list">
                        {pickers.fabrics.map((f) => (
                          <li key={f}><button type="button" className="button button--ghost" data-testid="studio-fabric" onClick={() => applyChange(`Change the fabric to ${f}`)}>{f}</button></li>
                        ))}
                      </ul>
                    )}
              </div>
            ) : null}

            {tab === 'embroidery' ? (
              <div data-testid="studio-embroidery-panel">
                <p className="studio__empty">The Embroidery Studio has no named motifs yet. Its stitch styles and threads are below; free text in Change always works.</p>
                <ul className="studio__word-list">
                  {EMBROIDERY_STYLES.map((style) => (
                    <li key={style.key}><button type="button" className="button button--ghost" onClick={() => applyChange(`Add ${style.label.toLowerCase()} embroidery here`)}>{style.label}</button></li>
                  ))}
                </ul>
                <ul className="studio__word-list">
                  {THREADS.map((t) => (
                    <li key={t.key}><button type="button" className="button button--ghost" onClick={() => applyChange(`Embroider in ${t.name.toLowerCase()} thread`)}>{t.name} thread</button></li>
                  ))}
                </ul>
              </div>
            ) : null}

            {tab === 'comments' ? (
              <CommentsPanel
                boardId={board.id}
                data={threads.data}
                failed={threads.failed}
                reload={threads.reload}
                members={members}
                newAnchor={newAnchor}
                onAnchorUsed={clearAnchor}
                selectedThreadId={selectedThread}
                onSelectThread={setSelectedThread}
                startOptions={back === null
                  ? [{ kind: 'image', imageId: front.id, label: 'the image' }]
                  : [{ kind: 'image', imageId: front.id, label: 'the front' }, { kind: 'image', imageId: back.id, label: 'the back' }]}
              />
            ) : null}

            {tab === 'ai' ? (
              <div data-testid="studio-ai-panel">
                <AiApply
                  boardId={board.id}
                  front={front}
                  back={back}
                  edits={Array.isArray(edits) ? edits : []}
                  startFrom={startFrom}
                  setStartFrom={(side, id) => setStartFromState((s) => ({ ...s, [side]: id }))}
                  pinSignature={pinSignature}
                  onRunFinished={loadEdits}
                />
                {preview.state === 'loading' ? <p className="studio__empty" role="status">Reading the request…</p> : null}
                {preview.state === 'failed' ? (
                  <p className="field__problem" role="alert">
                    The request could not be read. <button type="button" className="button button--ghost" onClick={() => void loadPreview()}>Retry</button>
                  </p>
                ) : null}
                {preview.state === 'empty' ? (
                  <p className="studio__empty" data-testid="studio-ai-empty">No pins yet. Place a pin saying what should change, and the request appears here.</p>
                ) : null}
                {preview.state === 'ok' ? preview.views.map((v) => (
                  <section key={v.imageId} className="studio__ai-view" data-testid="studio-ai-view" data-view={v.view}>
                    <h3 className="studio__pin-group-title">{v.view === 'single' ? 'The picture' : v.view === 'front' ? 'Front' : 'Back'} · {v.pinCount} pin{v.pinCount === 1 ? '' : 's'}</h3>
                    {v.prompt === null ? <p className="studio__empty">No pins on the {v.view}.</p> : (
                      <>
                        {/* The lines carry their own numbers, exactly as sent. */}
                        <ul className="studio__ai-lines" data-testid="studio-ai-lines">
                          {v.lines.map((line) => <li key={line} data-testid="studio-ai-line">{line}</li>)}
                        </ul>
                        <details>
                          <summary>The full instruction</summary>
                          <pre className="studio__ai-prompt" data-testid="studio-ai-prompt">{v.prompt}</pre>
                        </details>
                      </>
                    )}
                  </section>
                )) : null}
                {requestOpen ? (
                  <CreateDesignRequestPanel
                    board={board}
                    image={front}
                    onCreated={(id) => { window.location.href = hrefFor('design-request', id); }}
                    onCancel={() => setRequestOpen(false)}
                  />
                ) : (
                  <button type="button" className="button button--ghost" data-testid="studio-design-request" onClick={() => setRequestOpen(true)}>
                    Create Design Request →
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
