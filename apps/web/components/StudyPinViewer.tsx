/**
 * THE STUDY VIEW — one pin, large, and the tools a student studies it with.
 *
 *   - MARK what you noticed: a point on the image, what it is, and what you
 *     noticed about it. These are the same annotation rows the Designer's
 *     detail panel writes; a student's comment is an observation rather than
 *     an instruction, and the label says so.
 *   - FIND THE COLOURS in the image and add them to the board's palette:
 *     median cut over the pixels, in the browser, the same extraction the
 *     costume palette uses (lib/swatches.ts). No model, no cost, and the page
 *     says so.
 *   - CROP A DETAIL worth keeping on its own — a cuff, a weave — and pin it as
 *     a new image on the same board, through the same upload every pin uses.
 *   - CATEGORY and NOTE for the pin, and REMOVE it.
 *
 * ── COORDINATES ARE THE IMAGE'S OWN ──
 *
 * The image is shown at its natural aspect ratio inside a wrapper that is
 * exactly the image's box, so a point normalised to the wrapper is a point
 * normalised to the picture: a mark stays on the same stitch at any window
 * size, and a crop rectangle maps straight onto the image's pixels.
 *
 * ── THE PIXELS ARE READ FRESH ──
 *
 * An image address is a presigned URL that expires a minute after it was
 * issued, so colours and crops read the board again for a fresh address
 * before fetching the bytes — never the address that happened to be on screen.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ANNOTATION_TYPES, MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL as CATEGORY_LABEL,
  STUDY_BOARD_LIMITS as LIMITS,
  type AnnotationType, type MoodboardImage, type MoodboardImageAnnotation, type MoodboardImageCategory,
  type StudyBoard,
} from '../lib/api';
import { extractSwatches } from '../lib/swatches';
import type { PinUpload, PinUploadResult } from './StudentMoodboards';

const MARK_TYPE_LABEL: Record<AnnotationType, string> = {
  garment: 'Garment', silhouette: 'Silhouette', neckline: 'Neckline', sleeve: 'Sleeve', fabric: 'Fabric',
  print: 'Print', embroidery: 'Embroidery', color: 'Colour', detail: 'Detail', other: 'Other',
};

type Mode = 'view' | 'mark' | 'crop';
type Point = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };
type MarkDraft = { type: AnnotationType; label: string; comment: string };
const EMPTY_MARK: MarkDraft = { type: 'detail', label: '', comment: '' };

/** The smallest detail worth a pin, in the image's own pixels. */
const MIN_CROP_PX = 8;
/** A cropped detail is re-encoded no larger than this on its longest side. */
const MAX_CROP_PX = 2048;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const round4 = (v: number): number => Number(v.toFixed(4));

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

function errorText(body: Record<string, unknown>, fallback: string): string {
  return typeof body['error'] === 'string' ? body['error'] : fallback;
}

/** The image's bytes, through a FRESH presigned address — see the header. */
async function freshBytes(boardId: string, imageId: string): Promise<Blob> {
  const response = await fetch(`/api/study-boards/${boardId}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('The board could not be read again just now. Try once more.');
  const board = await response.json() as StudyBoard;
  const pin = board.images.find((i) => i.id === imageId);
  if (pin === undefined || !pin.available || pin.url === null) {
    throw new Error('This image is no longer in storage.');
  }
  const bytes = await fetch(pin.url);
  if (!bytes.ok) throw new Error('The image could not be downloaded from storage.');
  return bytes.blob();
}

export function StudyPinViewer({
  board, image, onClose, onRefresh, onPaletteChange, uploadPin, onPinAdded, onRemoved, onImageError,
}: {
  board: StudyBoard;
  image: MoodboardImage;
  onClose: () => void;
  onRefresh: () => Promise<StudyBoard[] | null>;
  onPaletteChange: (next: string[]) => Promise<boolean>;
  uploadPin: (file: File, options: PinUpload) => Promise<PinUploadResult>;
  onPinAdded: (message: string) => void;
  onRemoved: (message: string) => void;
  onImageError: () => void;
}): React.ReactElement {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<Mode>('view');
  const [noteState, setNoteState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [pinError, setPinError] = useState<string | null>(null);

  const [pending, setPending] = useState<Point | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MarkDraft>(EMPTY_MARK);
  /**
   * WHICH DRAFT IS ON SCREEN, as a number that changes whenever a new one is
   * started. A save that finishes clears the form only if the form still holds
   * the draft it saved. Without this, a student who placed a second mark while
   * the first was saving lost the second one — the first save's completion
   * cleared whatever was in the form by then. Found by driving the page, not by
   * reading it.
   */
  const draftVersion = useRef(0);
  const [markError, setMarkError] = useState<string | null>(null);
  /** The draft a save is in flight for, by its version — or null. Only THAT
   * draft's form is locked while it saves: a mark started meanwhile can be
   * typed and saved at once, and typing into a draft that is already being
   * sent (and would be cleared when the save lands) is not possible. */
  const [savingVersion, setSavingVersion] = useState<number | null>(null);
  const draftIsSaving = savingVersion !== null && savingVersion === draftVersion.current;
  const [selectedMarkId, setSelectedMarkId] = useState<string | null>(null);

  const [colours, setColours] = useState<
    { state: 'idle' } | { state: 'working' } | { state: 'done'; hexes: string[] } | { state: 'failed'; message: string }
  >({ state: 'idle' });

  const [rect, setRect] = useState<Rect>({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  const dragStart = useRef<Point | null>(null);
  const [cropCategory, setCropCategory] = useState<MoodboardImageCategory>(image.category);
  const [cropNote, setCropNote] = useState('');
  const [cropState, setCropState] = useState<{ saving: boolean; error: string | null }>({ saving: false, error: null });

  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  /** The picture's own proportions, once it has loaded: the stage is then sized
   * to exactly that ratio — scaled up or down to fit — so the stage's box and
   * the picture's box stay one and the same at any size. */
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  // A DIFFERENT PIN resets every half-finished action: a pending mark or an
  // open crop must never be saved against the wrong image.
  useEffect(() => {
    draftVersion.current += 1;
    setMode('view');
    setPending(null);
    setEditingId(null);
    setDraft(EMPTY_MARK);
    setMarkError(null);
    setSelectedMarkId(null);
    setColours({ state: 'idle' });
    setRect({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    setCropCategory(image.category);
    setCropNote('');
    setCropState({ saving: false, error: null });
    setConfirmRemove(false);
    setNoteState('idle');
    setPinError(null);
  }, [image.id, image.category]);

  useEffect(() => { setNatural(null); }, [image.id]);

  const cancelMark = useCallback(() => {
    draftVersion.current += 1;
    setPending(null);
    setEditingId(null);
    setDraft(EMPTY_MARK);
    setMarkError(null);
  }, []);

  /** Start a NEW mark at a point — a new draft, so a save still in flight for
   * the previous one will leave this one alone. */
  const startMark = (point: Point): void => {
    draftVersion.current += 1;
    setSelectedMarkId(null);
    setEditingId(null);
    setPending(point);
    setDraft(EMPTY_MARK);
    setMarkError(null);
  };

  /* Focus the dialog on open, keep focus inside it, and let Escape step back
     one level at a time: an open form first, then a tool, then the dialog. */
  useEffect(() => {
    dialogRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (pending !== null || editingId !== null) cancelMark();
        else if (confirmRemove) setConfirmRemove(false);
        else if (mode !== 'view') setMode('view');
        else onClose();
        return;
      }
      if (event.key !== 'Tab' || dialogRef.current === null) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((el) => el.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (first === undefined || last === undefined) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pending, editingId, confirmRemove, mode, cancelMark, onClose]);

  const pointFrom = (clientX: number, clientY: number): Point | null => {
    const stage = stageRef.current;
    if (stage === null) return null;
    const box = stage.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    return { x: round4(clamp01((clientX - box.left) / box.width)), y: round4(clamp01((clientY - box.top) / box.height)) };
  };

  const patchPin = async (patch: { category?: MoodboardImageCategory; note?: string | null }): Promise<boolean> => {
    setPinError(null);
    const response = await fetch(`/api/moodboards/${board.id}/images/${image.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      setPinError(errorText(await readJson(response), 'That change could not be saved.'));
      return false;
    }
    await onRefresh();
    return true;
  };

  const saveMark = async (): Promise<void> => {
    setMarkError(null);
    if (draft.label.trim() === '' || draft.comment.trim() === '') {
      setMarkError('Say what it is and what you noticed — both are needed.');
      return;
    }
    const savedVersion = draftVersion.current;
    setSavingVersion(savedVersion);
    try {
      const base = `/api/moodboards/${board.id}/images/${image.id}/annotations`;
      const response = editingId !== null
        ? await fetch(`${base}/${editingId}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ type: draft.type, label: draft.label, comment: draft.comment }),
        })
        : pending !== null
          ? await fetch(base, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...draft, x: pending.x, y: pending.y }),
          })
          : null;
      if (response === null) { setMarkError('Click the image to choose where the mark goes.'); return; }
      const body = await readJson(response);
      const stillOnScreen = draftVersion.current === savedVersion;
      if (!response.ok) {
        if (stillOnScreen) setMarkError(errorText(body, 'The mark could not be saved.'));
        return;
      }
      await onRefresh();
      // Only the draft this save was for is cleared — see `draftVersion`.
      if (stillOnScreen && draftVersion.current === savedVersion) {
        if (typeof body['id'] === 'string') setSelectedMarkId(body['id']);
        cancelMark();
      }
    } finally {
      // Clear the flag only if it is still THIS save's: a second draft saved
      // meanwhile owns it now.
      setSavingVersion((current) => (current === savedVersion ? null : current));
    }
  };

  const deleteMark = async (mark: MoodboardImageAnnotation): Promise<void> => {
    const response = await fetch(`/api/moodboards/${board.id}/images/${image.id}/annotations/${mark.id}`, { method: 'DELETE' });
    if (!response.ok) { setMarkError(errorText(await readJson(response), 'The mark could not be removed.')); return; }
    if (selectedMarkId === mark.id) setSelectedMarkId(null);
    if (editingId === mark.id) cancelMark();
    await onRefresh();
  };

  const findColours = async (): Promise<void> => {
    setColours({ state: 'working' });
    try {
      const blob = await freshBytes(board.id, image.id);
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      // Downscaled before sampling: the colours of an image do not change with
      // resolution, and a 200px read is instant.
      const scale = Math.min(1, 200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('This browser cannot read the image’s pixels.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // Median cut can return the same colour from several boxes of a flat
      // image; one colour is listed once.
      const hexes = [...new Set(extractSwatches(context.getImageData(0, 0, canvas.width, canvas.height).data, 6))];
      setColours({ state: 'done', hexes });
    } catch (error) {
      setColours({ state: 'failed', message: error instanceof Error ? error.message : 'The image could not be read.' });
    }
  };

  const saveCrop = async (): Promise<void> => {
    setCropState({ saving: true, error: null });
    try {
      const blob = await freshBytes(board.id, image.id);
      const bitmap = await createImageBitmap(blob);
      const sx = Math.round(rect.x * bitmap.width);
      const sy = Math.round(rect.y * bitmap.height);
      const sw = Math.round(rect.w * bitmap.width);
      const sh = Math.round(rect.h * bitmap.height);
      if (sw < MIN_CROP_PX || sh < MIN_CROP_PX) {
        setCropState({ saving: false, error: `Draw a larger area — at least ${MIN_CROP_PX} pixels each way on this image.` });
        return;
      }
      const scale = Math.min(1, MAX_CROP_PX / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('This browser cannot read the image’s pixels.');
      context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/png'); });
      if (png === null) throw new Error('The detail could not be encoded.');
      const note = cropNote.trim();
      const result = await uploadPin(
        new File([png], 'detail.png', { type: 'image/png' }),
        { category: cropCategory, note: note === '' ? null : note.slice(0, 500) },
      );
      if (!result.ok) { setCropState({ saving: false, error: `The detail ${result.message}` }); return; }
      await onRefresh();
      setCropState({ saving: false, error: null });
      setMode('view');
      setCropNote('');
      onPinAdded('Pinned the cropped detail as a new image on this board.');
    } catch (error) {
      setCropState({ saving: false, error: error instanceof Error ? error.message : 'The detail could not be saved.' });
    }
  };

  const removePin = async (): Promise<void> => {
    setRemoving(true);
    try {
      const response = await fetch(`/api/moodboards/${board.id}/images/${image.id}`, { method: 'DELETE' });
      if (!response.ok) {
        setPinError(errorText(await readJson(response), 'The pin could not be removed.'));
        return;
      }
      const marks = image.annotations.length;
      await onRefresh();
      onRemoved(marks === 0 ? 'Removed the pin.' : `Removed the pin and its ${plural(marks, 'study mark')}.`);
    } finally {
      setRemoving(false);
    }
  };

  /* Keyboard: in Mark mode Enter drops a mark at the centre and the arrows
     move it before it is saved; in Crop mode the arrows move the rectangle and
     Shift+arrows resize it. Neither tool needs a mouse. */
  const onStageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = 0.02;
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
    };
    const delta = arrows[event.key];
    if (mode === 'mark') {
      if (event.key === 'Enter' && pending === null && editingId === null) {
        event.preventDefault();
        startMark({ x: 0.5, y: 0.5 });
        return;
      }
      if (delta !== undefined && pending !== null) {
        event.preventDefault();
        setPending({ x: round4(clamp01(pending.x + delta.x)), y: round4(clamp01(pending.y + delta.y)) });
      }
      return;
    }
    if (mode === 'crop' && delta !== undefined) {
      event.preventDefault();
      setRect((r) => (event.shiftKey
        ? {
          ...r,
          w: round4(Math.min(1 - r.x, Math.max(0.02, r.w + delta.x))),
          h: round4(Math.min(1 - r.y, Math.max(0.02, r.h + delta.y))),
        }
        : {
          ...r,
          x: round4(Math.min(1 - r.w, Math.max(0, r.x + delta.x))),
          y: round4(Math.min(1 - r.h, Math.max(0, r.y + delta.y))),
        }));
    }
  };

  const marks = image.annotations;
  const palette = board.palette;
  const paletteFull = palette.length >= LIMITS.palette;

  return (
    <div className="study-viewer__backdrop">
      <div
        ref={dialogRef}
        className="study-viewer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="study-viewer-title"
        tabIndex={-1}
        data-testid="study-viewer"
        data-pin-id={image.id}
      >
        <header className="study-viewer__head">
          <div>
            <h2 id="study-viewer-title" className="study-viewer__title">Study this pin</h2>
            <p className="study-viewer__board">On <b>{board.name}</b> · {CATEGORY_LABEL[image.category]}</p>
          </div>
          <button type="button" className="study-viewer__close" data-testid="study-viewer-close" aria-label="Close the study view" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="study-viewer__body">
          <div className="study-viewer__stage-column">
            <div className="study-viewer__tools" role="group" aria-label="Study tools">
              <button
                type="button"
                className={`button button--ghost button--sm${mode === 'mark' ? ' is-active' : ''}`}
                data-testid="study-viewer-mode-mark"
                aria-pressed={mode === 'mark'}
                onClick={() => { cancelMark(); setMode(mode === 'mark' ? 'view' : 'mark'); }}
              >
                {mode === 'mark' ? 'Done marking' : 'Mark something'}
              </button>
              <button
                type="button"
                className={`button button--ghost button--sm${mode === 'crop' ? ' is-active' : ''}`}
                data-testid="study-viewer-mode-crop"
                aria-pressed={mode === 'crop'}
                disabled={!image.available}
                onClick={() => { cancelMark(); setCropState({ saving: false, error: null }); setMode(mode === 'crop' ? 'view' : 'crop'); }}
              >
                {mode === 'crop' ? 'Stop cropping' : 'Crop a detail'}
              </button>
              <span className="study-viewer__hint" data-testid="study-viewer-hint">
                {mode === 'mark' ? 'Click the image where you noticed something (or press Enter, then use the arrow keys).'
                  : mode === 'crop' ? 'Drag over the detail to keep (or use the arrow keys; Shift + arrows resize).'
                    : 'Choose a tool, or read the notes beside the image.'}
              </span>
            </div>

            <div className="study-viewer__stage-frame">
              {image.available && image.url !== null ? (
                <div
                  ref={stageRef}
                  className={`study-viewer__stage is-${mode}${natural === null ? '' : ' is-sized'}`}
                  style={natural === null ? undefined : {
                    aspectRatio: `${natural.w} / ${natural.h}`,
                    width: `min(100%, calc(62vh * ${(natural.w / natural.h).toFixed(4)}))`,
                  }}
                  data-testid="study-viewer-stage"
                  data-mode={mode}
                  tabIndex={mode === 'view' ? -1 : 0}
                  aria-label={mode === 'mark' ? 'The image — click or press Enter to place a mark'
                    : mode === 'crop' ? 'The image — drag or use the arrow keys to choose a detail' : 'The image'}
                  onKeyDown={onStageKeyDown}
                  onClick={(event) => {
                    if (mode !== 'mark') return;
                    const point = pointFrom(event.clientX, event.clientY);
                    if (point === null) return;
                    // A second click on an UNSAVED mark moves it and keeps what
                    // was typed; any other click starts a new mark.
                    if (pending !== null && editingId === null && !draftIsSaving) { setPending(point); return; }
                    startMark(point);
                  }}
                  onPointerDown={(event) => {
                    if (mode !== 'crop') return;
                    const point = pointFrom(event.clientX, event.clientY);
                    if (point === null) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    dragStart.current = point;
                    setRect({ x: point.x, y: point.y, w: 0, h: 0 });
                  }}
                  onPointerMove={(event) => {
                    const start = dragStart.current;
                    if (mode !== 'crop' || start === null) return;
                    const point = pointFrom(event.clientX, event.clientY);
                    if (point === null) return;
                    setRect({
                      x: Math.min(start.x, point.x), y: Math.min(start.y, point.y),
                      w: round4(Math.abs(point.x - start.x)), h: round4(Math.abs(point.y - start.y)),
                    });
                  }}
                  onPointerUp={() => { dragStart.current = null; }}
                >
                  <img
                    className="study-viewer__image"
                    data-testid="study-viewer-image"
                    src={image.url}
                    alt={image.note ?? `A ${CATEGORY_LABEL[image.category].toLowerCase()} reference on ${board.name}`}
                    draggable={false}
                    onLoad={(event) => {
                      const { naturalWidth: w, naturalHeight: h } = event.currentTarget;
                      if (w > 0 && h > 0) setNatural({ w, h });
                    }}
                    onError={onImageError}
                  />
                  {marks.map((mark, i) => (
                    <button
                      key={mark.id}
                      type="button"
                      className={`moodboards__annotation-marker${selectedMarkId === mark.id ? ' is-selected' : ''}`}
                      style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }}
                      data-testid="study-viewer-marker"
                      data-annotation-id={mark.id}
                      aria-label={`Mark ${i + 1}: ${mark.label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedMarkId(selectedMarkId === mark.id ? null : mark.id);
                      }}
                    >
                      {i + 1}
                    </button>
                  ))}
                  {pending !== null ? (
                    <span
                      className="moodboards__annotation-marker is-pending"
                      style={{ left: `${pending.x * 100}%`, top: `${pending.y * 100}%` }}
                      data-testid="study-viewer-pending-marker"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  ) : null}
                  {mode === 'crop' ? (
                    <span
                      className="study-viewer__crop-rect"
                      data-testid="study-viewer-crop-rect"
                      style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              ) : (
                <div className="moodboards__image-missing study-viewer__missing" role="img" aria-label="This image is no longer in storage">
                  missing from storage
                </div>
              )}
            </div>

            {mode === 'crop' ? (
              <div className="study-viewer__form" data-testid="study-viewer-crop-form">
                <div className="study-viewer__form-row">
                  <label className="field">
                    <span className="field__label">Category for the detail</span>
                    <select
                      className="field__input"
                      data-testid="study-viewer-crop-category"
                      value={cropCategory}
                      onChange={(e) => setCropCategory(e.target.value as MoodboardImageCategory)}
                    >
                      {MOODBOARD_IMAGE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                    </select>
                  </label>
                  <label className="field field--wide">
                    <span className="field__label">Note for the detail (optional)</span>
                    <input
                      className="field__input"
                      data-testid="study-viewer-crop-note"
                      value={cropNote}
                      maxLength={500}
                      placeholder="What this detail shows"
                      onChange={(e) => setCropNote(e.target.value)}
                    />
                  </label>
                </div>
                {cropState.error !== null ? (
                  <p className="field__problem" role="alert" data-testid="study-viewer-crop-error">{cropState.error}</p>
                ) : null}
                <div className="study-viewer__form-actions">
                  <button type="button" className="button" data-testid="study-viewer-crop-save" disabled={cropState.saving} onClick={() => void saveCrop()}>
                    {cropState.saving ? 'Pinning the detail…' : 'Pin this detail'}
                  </button>
                  <button type="button" className="button button--ghost" onClick={() => setMode('view')}>Cancel</button>
                </div>
              </div>
            ) : null}

            {pending !== null || editingId !== null ? (
              <div className="study-viewer__form" data-testid="study-viewer-mark-form" data-saving={draftIsSaving ? 'true' : 'false'}>
                <div className="study-viewer__form-row">
                  <label className="field">
                    <span className="field__label">Kind</span>
                    <select
                      className="field__input"
                      data-testid="study-viewer-mark-type"
                      value={draft.type}
                      disabled={draftIsSaving}
                      onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value as AnnotationType }))}
                    >
                      {ANNOTATION_TYPES.map((t) => <option key={t} value={t}>{MARK_TYPE_LABEL[t]}</option>)}
                    </select>
                  </label>
                  <label className="field field--wide">
                    <span className="field__label">What is it?</span>
                    <input
                      className="field__input"
                      data-testid="study-viewer-mark-label"
                      value={draft.label}
                      maxLength={120}
                      placeholder="Neckline"
                      readOnly={draftIsSaving}
                      onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                    />
                  </label>
                </div>
                <label className="field">
                  <span className="field__label">What I noticed</span>
                  <textarea
                    className="field__input"
                    data-testid="study-viewer-mark-comment"
                    value={draft.comment}
                    maxLength={1000}
                    placeholder="High, close collar — typical of the period."
                    readOnly={draftIsSaving}
                    onChange={(e) => setDraft((d) => ({ ...d, comment: e.target.value }))}
                  />
                </label>
                {markError !== null ? (
                  <p className="field__problem" role="alert" data-testid="study-viewer-mark-error">{markError}</p>
                ) : null}
                <div className="study-viewer__form-actions">
                  <button type="button" className="button" data-testid="study-viewer-mark-save" disabled={draftIsSaving} onClick={() => void saveMark()}>
                    {draftIsSaving ? 'Saving…' : editingId !== null ? 'Save changes' : 'Add mark'}
                  </button>
                  <button type="button" className="button button--ghost" data-testid="study-viewer-mark-cancel" onClick={cancelMark}>Cancel</button>
                </div>
              </div>
            ) : null}
          </div>

          <aside className="study-viewer__panel" aria-label="Notes on this pin">
            {pinError !== null ? (
              <p className="field__problem" role="alert" data-testid="study-viewer-pin-error">{pinError}</p>
            ) : null}

            <label className="field">
              <span className="field__label">Category</span>
              <select
                className="field__input"
                data-testid="study-viewer-category"
                value={image.category}
                onChange={(e) => void patchPin({ category: e.target.value as MoodboardImageCategory })}
              >
                {MOODBOARD_IMAGE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </select>
            </label>

            <label className="field">
              <span className="field__label">
                Why I pinned it
                {noteState === 'saving' ? ' · saving…' : noteState === 'saved' ? ' · saved' : noteState === 'failed' ? ' · not saved' : ''}
              </span>
              <textarea
                // UNCONTROLLED, KEYED ON THE PIN — see the board name's comment.
                key={image.id}
                className="field__input study-viewer__note"
                data-testid="study-viewer-note"
                data-save-state={noteState}
                defaultValue={image.note ?? ''}
                maxLength={500}
                placeholder="What this reference is for — a cut, a weave, a mood."
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value === (image.note ?? '')) return;
                  setNoteState('saving');
                  void patchPin({ note: value === '' ? null : value }).then((ok) => setNoteState(ok ? 'saved' : 'failed'));
                }}
              />
            </label>

            <section className="study-viewer__section" data-testid="study-viewer-marks">
              <h3 className="study-viewer__section-title">Study marks</h3>
              {marks.length === 0 ? (
                <p className="study-viewer__empty" data-testid="study-viewer-marks-empty">
                  No marks yet. Choose “Mark something”, then click the image.
                </p>
              ) : (
                <ol className="moodboards__annotation-list" data-testid="study-viewer-mark-list">
                  {marks.map((mark, i) => (
                    <li
                      key={mark.id}
                      className={`moodboards__annotation-item${selectedMarkId === mark.id ? ' is-selected' : ''}`}
                      data-testid="study-viewer-mark-item"
                      data-annotation-id={mark.id}
                    >
                      <div className="moodboards__annotation-item-head">
                        <span className="moodboards__annotation-item-number">{i + 1}</span>
                        <span className="moodboards__annotation-item-label">{mark.label}</span>
                        <span className="moodboards__annotation-item-type">{MARK_TYPE_LABEL[mark.type]}</span>
                      </div>
                      <p className="moodboards__annotation-item-comment">{mark.comment}</p>
                      <div className="moodboards__annotation-item-actions">
                        <button
                          type="button"
                          className="button button--ghost button--sm"
                          data-testid="study-viewer-mark-edit"
                          aria-label={`Edit mark ${i + 1}: ${mark.label}`}
                          onClick={() => {
                            draftVersion.current += 1;
                            setPending(null);
                            setSelectedMarkId(mark.id);
                            setEditingId(mark.id);
                            setDraft({ type: mark.type, label: mark.label, comment: mark.comment });
                            setMarkError(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="button button--ghost button--sm"
                          data-testid="study-viewer-mark-delete"
                          aria-label={`Delete mark ${i + 1}: ${mark.label}`}
                          onClick={() => void deleteMark(mark)}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="study-viewer__section" data-testid="study-viewer-colours">
              <h3 className="study-viewer__section-title">Colours in this image</h3>
              <p className="study-viewer__empty">
                Worked out from the image’s own pixels, in your browser. No AI, and the image is not sent anywhere.
              </p>
              <button
                type="button"
                className="button button--ghost button--sm"
                data-testid="study-viewer-find-colours"
                disabled={!image.available || colours.state === 'working'}
                onClick={() => void findColours()}
              >
                {colours.state === 'working' ? 'Reading the pixels…' : colours.state === 'done' ? 'Find them again' : 'Find the colours'}
              </button>
              {colours.state === 'failed' ? (
                <p className="field__problem" role="alert" data-testid="study-viewer-colours-error">{colours.message}</p>
              ) : null}
              {colours.state === 'done' ? (
                colours.hexes.length === 0 ? (
                  <p className="study-viewer__empty" data-testid="study-viewer-colours-none">
                    No solid colours could be read — the image may be mostly transparent.
                  </p>
                ) : (
                  <ul className="study-viewer__swatches" data-testid="study-viewer-swatches">
                    {colours.hexes.map((hex) => {
                      const inPalette = palette.includes(hex);
                      return (
                        <li key={hex} className="student-swatch" data-testid="study-viewer-swatch" data-hex={hex}>
                          <span className="student-swatch__chip" style={{ background: hex }} aria-hidden="true" />
                          <span className="student-swatch__hex">{hex}</span>
                          <button
                            type="button"
                            className="button button--ghost button--sm"
                            data-testid="study-viewer-swatch-add"
                            disabled={inPalette || paletteFull}
                            aria-label={inPalette ? `${hex} is already in the board’s palette` : `Add ${hex} to the board’s palette`}
                            onClick={() => void onPaletteChange([...palette, hex])}
                          >
                            {inPalette ? 'In palette' : paletteFull ? 'Palette full' : 'Add to palette'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : null}
            </section>

            <section className="study-viewer__section">
              {confirmRemove ? (
                <div className="student-board__confirm" role="group" aria-label="Confirm removing this pin" data-testid="study-viewer-remove-confirm">
                  <p className="student-board__confirm-text">
                    Remove this pin{marks.length > 0 ? ` and its ${plural(marks.length, 'study mark')}` : ''}? It cannot be undone.
                  </p>
                  <div className="student-board__confirm-actions">
                    <button type="button" className="button button--danger" data-testid="study-viewer-remove-yes" disabled={removing} onClick={() => void removePin()}>
                      {removing ? 'Removing…' : 'Remove pin'}
                    </button>
                    <button type="button" className="button button--ghost" onClick={() => setConfirmRemove(false)}>Keep it</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="button button--ghost button--sm" data-testid="study-viewer-remove" onClick={() => setConfirmRemove(true)}>
                  Remove this pin
                </button>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
