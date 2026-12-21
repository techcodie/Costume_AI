/**
 * Study boards — the interactive half of /students/moodboards. The server
 * component loads the first list; everything after (create, edit, pin, study,
 * delete) happens here and re-reads the list itself, the same split
 * MoodboardsWorkspace and SceneStudio already use.
 *
 * ── WHAT A STUDENT DOES HERE THAT A DESIGNER DOES NOT ──
 *
 * A designer's board serves a production. A student's board serves a question,
 * so it carries what coursework asks for: a BRIEF (what the board is for),
 * mood KEYWORDS, a PALETTE picked from the pins' own pixels, SOURCES for every
 * image used, and a printable page to hand in. The pins and their study marks
 * are the same rows and routes the Designer uses — see the page's own header.
 *
 * ── THE UPLOAD SEQUENCE ──
 *
 * Identical to MoodboardsWorkspace's (sha256 in the browser, PUT straight to
 * storage, then tell the API the digest — never a storage key). A pin can
 * arrive three ways, all ending in a File: the file picker, a drop, or a paste.
 * A dropped LINK is not fetched by anything: the student is told to save the
 * image first, because reading someone else's server is not this page's job.
 *
 * ── SELECTION LIVES IN THE URL ──
 *
 * `?board=` and `?pin=` are written with history.replaceState: a reload
 * reopens the same board and pin, Back still leaves the page in one step, and
 * Next does not re-render the server component on every click.
 *
 * ── HYDRATION ──
 *
 * The file input is guarded by `data-hydrated`, the same reason SceneStudio's
 * is: a change event fired before React attaches is lost, not queued.
 */
'use client';

import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useSearchParams } from 'next/navigation';

import {
  sha256, MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL as CATEGORY_LABEL,
  STUDY_BOARD_LIMITS as LIMITS,
  type MoodboardImage, type MoodboardImageCategory, type StudyBoard, type StudyBoardListResponse,
} from '../lib/api';
import { COLOR } from '../lib/tokens';
import { StudyPinViewer } from './StudyPinViewer';

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_BYTES = 25 * 1024 * 1024;

type UploadFailureCode =
  | 'TOO_LARGE' | 'WRONG_TYPE' | 'UPLOAD_URL_FAILED' | 'UPLOAD_FAILED' | 'STORAGE_UNREADABLE' | 'UNKNOWN';

/** One remedy per cause — the same vocabulary MoodboardsWorkspace uses, so one
 * failure is never worded two ways across the product. */
const UPLOAD_REMEDY: Record<UploadFailureCode, string> = {
  TOO_LARGE: `larger than the ${Math.round(MAX_BYTES / 1024 / 1024)}MB a pin can be.`,
  WRONG_TYPE: `not an image this board takes (${ACCEPTED_TYPES.join(', ')}).`,
  UPLOAD_URL_FAILED: 'could not get an upload URL. Check the connection and try again.',
  UPLOAD_FAILED: 'did not finish uploading. The link may have expired — try again.',
  STORAGE_UNREADABLE: 'did not reach storage in time. Try again in a moment.',
  UNKNOWN: 'could not be pinned.',
};

export interface PinUpload { category: MoodboardImageCategory; note: string | null }
export type PinUploadResult = { ok: true; imageId: string } | { ok: false; message: string };

type StudyField = 'name' | 'brief' | 'keywords' | 'palette' | 'sources';
type StudyPatch = Partial<Pick<StudyBoard, StudyField>>;

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

function errorText(body: Record<string, unknown>, fallback: string): string {
  return typeof body['error'] === 'string' ? body['error'] : fallback;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function marksOn(board: StudyBoard): number {
  return board.images.reduce((n, image) => n + image.annotations.length, 0);
}

/**
 * Selection is not a new place to go Back to, so the URL is REPLACED, never
 * pushed — the same reasoning MoodboardsWorkspace gives for `?category=`.
 */
function writeUrl(boardId: string | null, pinId: string | null): void {
  const params = new URLSearchParams(window.location.search);
  if (boardId === null) params.delete('board'); else params.set('board', boardId);
  if (pinId === null) params.delete('pin'); else params.set('pin', pinId);
  const qs = params.toString();
  window.history.replaceState(null, '', qs === '' ? window.location.pathname : `${window.location.pathname}?${qs}`);
}

/**
 * The SAME presign → PUT → register sequence MoodboardsWorkspace uses. Shared
 * by the file picker, a drop, a paste and the study view's cropped detail, so
 * a pin is made one way however it arrives.
 */
async function uploadPin(boardId: string, file: File, options: PinUpload): Promise<PinUploadResult> {
  const fail = (code: UploadFailureCode): PinUploadResult => ({ ok: false, message: UPLOAD_REMEDY[code] });
  if (!ACCEPTED_TYPES.includes(file.type)) return fail('WRONG_TYPE');
  if (file.size > MAX_BYTES) return fail('TOO_LARGE');

  const digest = await sha256(file);
  const presigned = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sha256: digest }),
  });
  if (!presigned.ok) return fail('UPLOAD_URL_FAILED');
  // ONLY THE URL IS USED. The response also carries a storage key; it is never
  // sent onward — the API derives its own.
  const { url } = await presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: file });
  if (!put.ok) return fail('UPLOAD_FAILED');

  const payload: Record<string, unknown> = { sha256: digest, mediaType: file.type, category: options.category };
  if (options.note !== null) payload['note'] = options.note;
  const added = await fetch(`/api/moodboards/${boardId}/images`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await readJson(added);
  if (!added.ok) {
    return { ok: false, message: errorText(body, UPLOAD_REMEDY[added.status === 409 ? 'STORAGE_UNREADABLE' : 'UNKNOWN']) };
  }
  if (typeof body['id'] !== 'string') return { ok: false, message: UPLOAD_REMEDY.UNKNOWN };
  return { ok: true, imageId: body['id'] };
}

export function StudentMoodboards({ initial }: { initial: StudyBoardListResponse }): React.ReactElement {
  // See the header — a change event fired before this flips true is lost.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const searchParams = useSearchParams();
  const [boards, setBoards] = useState<StudyBoard[]>(initial.studyBoards);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const wanted = searchParams.get('board');
    if (wanted !== null && initial.studyBoards.some((b) => b.id === wanted)) return wanted;
    // A DEFAULT, not an address: the board is identified by its id from here on.
    return initial.studyBoards[0]?.id ?? null;
  });
  const [openPinId, setOpenPinId] = useState<string | null>(() => searchParams.get('pin'));
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: StudyField | 'delete'; message: string } | null>(null);
  const [saved, setSaved] = useState<{ field: StudyField; state: 'saving' | 'saved' } | null>(null);
  const [uploadCategory, setUploadCategory] = useState<MoodboardImageCategory>('other');
  const [uploadsInFlight, setUploadsInFlight] = useState(0);
  const [uploadFailure, setUploadFailure] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const lastUrlRefresh = useRef(0);

  const selected = boards.find((b) => b.id === selectedId) ?? null;
  const openPin = selected?.images.find((i) => i.id === openPinId) ?? null;

  useEffect(() => {
    if (hydrated) writeUrl(selectedId, openPin === null ? null : openPin.id);
  }, [hydrated, selectedId, openPin]);

  // A board deleted or never present leaves nothing selected; fall back to the
  // first board in creation order rather than to an empty page.
  useEffect(() => {
    if (selectedId !== null && !boards.some((b) => b.id === selectedId)) {
      setSelectedId(boards[0]?.id ?? null);
    }
  }, [boards, selectedId]);

  useEffect(() => { setConfirmDelete(false); setFieldError(null); setSaved(null); }, [selectedId]);

  const refresh = useCallback(async (): Promise<StudyBoard[] | null> => {
    try {
      const response = await fetch('/api/study-boards', { cache: 'no-store' });
      if (!response.ok) {
        // A FAILED READ IS NOT AN EMPTY LIST: the boards already on screen stay,
        // and the page says they may be out of date.
        setRefreshError('Your boards could not be refreshed — what you see may be out of date.');
        return null;
      }
      const body = await response.json() as StudyBoardListResponse;
      setBoards(body.studyBoards);
      setRefreshError(null);
      return body.studyBoards;
    } catch {
      setRefreshError('Your boards could not be refreshed — what you see may be out of date.');
      return null;
    }
  }, []);

  /**
   * An image address is a presigned URL that expires a minute after it was
   * issued. An image that fails to load is usually that, so the list — and
   * every address in it — is re-read, at most once every fifteen seconds so a
   * genuinely broken image cannot start a loop.
   */
  const onImageError = useCallback(() => {
    const now = Date.now();
    if (now - lastUrlRefresh.current < 15_000) return;
    lastUrlRefresh.current = now;
    void refresh();
  }, [refresh]);

  const patchBoard = useCallback(async (id: string, patch: StudyPatch, field: StudyField): Promise<boolean> => {
    setFieldError(null);
    setSaved({ field, state: 'saving' });
    const response = await fetch(`/api/study-boards/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const body = await readJson(response);
    if (!response.ok) {
      setSaved(null);
      setFieldError({ field, message: errorText(body, 'That change could not be saved.') });
      await refresh();
      return false;
    }
    // THE SERVER'S RECORD of the study fields, never the request echoed back:
    // trimming and lowercasing happen there, and the screen shows what is kept.
    const kept = body as unknown as StudyBoard;
    setBoards((prev) => prev.map((b) => (b.id === id ? {
      ...b,
      name: kept.name,
      brief: kept.brief,
      keywords: kept.keywords,
      palette: kept.palette,
      sources: kept.sources,
      updatedAt: kept.updatedAt,
    } : b)));
    setSaved({ field, state: 'saved' });
    return true;
  }, [refresh]);

  const createBoard = useCallback(async (draft: { name: string; brief: string; keywords: string[] }): Promise<string | null> => {
    const payload: Record<string, unknown> = { name: draft.name };
    if (draft.brief.trim() !== '') payload['brief'] = draft.brief;
    if (draft.keywords.length > 0) payload['keywords'] = draft.keywords;
    const response = await fetch('/api/study-boards', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await readJson(response);
    if (!response.ok || typeof body['id'] !== 'string') return errorText(body, 'The board could not be created.');
    const id = body['id'];
    await refresh();
    setSelectedId(id);
    setOpenPinId(null);
    setCreateOpen(false);
    setStatus(`Created “${draft.name.trim()}”. Pin images to it below.`);
    return null;
  }, [refresh]);

  const deleteBoard = useCallback(async (board: StudyBoard) => {
    setFieldError(null);
    const response = await fetch(`/api/study-boards/${board.id}`, { method: 'DELETE' });
    const body = await readJson(response);
    if (!response.ok) {
      setFieldError({ field: 'delete', message: errorText(body, 'The board could not be deleted.') });
      return;
    }
    setConfirmDelete(false);
    setOpenPinId(null);
    // The counts the SERVER removed, not the ones this page predicted.
    const images = typeof body['removedImages'] === 'number' ? body['removedImages'] : null;
    const marks = typeof body['removedAnnotations'] === 'number' ? body['removedAnnotations'] : null;
    setStatus(images === null || marks === null
      ? `Deleted “${board.name}”.`
      : `Deleted “${board.name}” with ${plural(images, 'pin')} and ${plural(marks, 'study mark')}.`);
    const next = await refresh();
    if (next !== null) setSelectedId(next[0]?.id ?? null);
  }, [refresh]);

  const addFiles = useCallback(async (files: File[]) => {
    if (selected === null || files.length === 0) return;
    setUploadFailure(null);
    setStatus(null);
    const boardId = selected.id;
    const known = new Set(selected.images.map((i) => i.id));
    let added = 0;
    let duplicates = 0;
    const failures: string[] = [];
    setUploadsInFlight((n) => n + files.length);
    for (const file of files) {
      const result = await uploadPin(boardId, file, { category: uploadCategory, note: null });
      setUploadsInFlight((n) => n - 1);
      if (!result.ok) { failures.push(`“${file.name || 'pasted image'}” — ${result.message}`); continue; }
      // The API answers a repeat of the same picture with the row it already
      // has (one board, one object), so a repeat is reported as one.
      if (known.has(result.imageId)) duplicates += 1;
      else { added += 1; known.add(result.imageId); }
    }
    await refresh();
    const parts: string[] = [];
    if (added > 0) parts.push(`Pinned ${plural(added, 'image')}.`);
    if (duplicates > 0) parts.push(`${plural(duplicates, 'image')} ${duplicates === 1 ? 'was' : 'were'} already on this board.`);
    if (parts.length > 0) setStatus(parts.join(' '));
    if (failures.length > 0) setUploadFailure(failures.join(' '));
  }, [selected, uploadCategory, refresh]);

  /* PASTE AN IMAGE: anywhere on the page, unless the student is typing. */
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      if (!hydrated || selected === null || openPinId !== null) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) return;
      event.preventDefault();
      void addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [hydrated, selected, openPinId, addFiles]);

  const needle = query.trim().toLocaleLowerCase();
  const pinMatches = useCallback((pin: MoodboardImage): boolean => {
    if (needle === '') return true;
    return [pin.note ?? '', CATEGORY_LABEL[pin.category], ...pin.annotations.flatMap((a) => [a.label, a.comment])]
      .some((text) => text.toLocaleLowerCase().includes(needle));
  }, [needle]);
  const visibleBoards = useMemo(() => (needle === '' ? boards : boards.filter((b) => (
    [b.name, b.brief ?? '', b.sources ?? '', ...b.keywords].some((t) => t.toLocaleLowerCase().includes(needle))
    || b.images.some(pinMatches)
  ))), [boards, needle, pinMatches]);
  const visiblePins = selected === null ? [] : selected.images.filter(pinMatches);

  const closeViewer = useCallback((pinId: string) => {
    setOpenPinId(null);
    // Focus goes back to the pin that opened the study view, found by its id.
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-pin-id="${CSS.escape(pinId)}"]`)?.focus();
    });
  }, []);

  return (
    <div className="student-moodboards" data-testid="student-moodboards" data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="student-moodboards__toolbar">
        <label className="student-moodboards__search">
          <span className="visually-hidden">Search your boards</span>
          <input
            type="search"
            className="field__input"
            data-testid="student-moodboards-search"
            placeholder="Search your boards — names, keywords, notes, marks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="button button--ghost"
          data-testid="student-moodboards-new-board"
          aria-expanded={createOpen}
          onClick={() => setCreateOpen((open) => !open)}
        >
          New board
        </button>
      </div>

      {refreshError !== null ? (
        <p className="student-moodboards__error" role="alert" data-testid="student-moodboards-refresh-error">
          {refreshError}{' '}
          <button type="button" className="button button--ghost button--sm" onClick={() => void refresh()}>Try again</button>
        </p>
      ) : null}
      {status !== null ? (
        <p className="student-moodboards__status" role="status" data-testid="student-moodboards-status">{status}</p>
      ) : null}

      {createOpen || boards.length === 0 ? (
        <CreateBoardForm
          onCreate={createBoard}
          onCancel={boards.length === 0 ? null : () => setCreateOpen(false)}
        />
      ) : null}

      {boards.length === 0 ? (
        <section className="panel panel--empty" data-testid="student-moodboards-empty">
          <div className="panel__eyebrow">NO STUDY BOARDS YET</div>
          <h2 className="panel__headline">Start your first study board</h2>
          <p className="panel__detail">
            A study board gathers references for one question you are researching — a period,
            a silhouette, a mood. Name it above and say what it is for, then pin images to it,
            mark what you notice, pick out its colours and credit your sources. When it is ready,
            print it or save it as a PDF to hand in.
          </p>
        </section>
      ) : (
        <>
          <div className="sheet-bar">
            <span className="sheet-bar__label">YOUR BOARDS</span>
            <span className="sheet-bar__count" data-testid="student-moodboards-board-count">
              {needle === '' ? plural(boards.length, 'board') : `${visibleBoards.length} of ${plural(boards.length, 'board')} match`}
            </span>
            <span className="sheet-bar__rule" />
          </div>

          <ul className="student-moodboards__strip" data-testid="student-moodboards-strip" aria-label="Your study boards">
            {visibleBoards.map((board) => {
              const covers = board.images.filter((i) => i.available && i.url !== null).slice(0, 3);
              const isSelected = board.id === selectedId;
              return (
                <li key={board.id}>
                  <button
                    type="button"
                    className={`student-board-tile${isSelected ? ' is-selected' : ''}`}
                    data-testid="student-board-tile"
                    data-board-id={board.id}
                    data-board-name={board.name}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => { setSelectedId(board.id); setOpenPinId(null); setStatus(null); }}
                  >
                    <span className="student-board-tile__cover" aria-hidden="true">
                      {covers.length === 0 ? (
                        <span className="student-board-tile__empty">No pins yet</span>
                      ) : covers.map((image) => (
                        <img key={image.id} src={image.url ?? ''} alt="" onError={onImageError} />
                      ))}
                    </span>
                    <span className="student-board-tile__name" title={board.name}>{board.name}</span>
                    <span className="student-board-tile__count" data-testid="student-board-tile-count">
                      {plural(board.imagesTotal, 'pin')}
                    </span>
                  </button>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                className="student-board-tile student-board-tile--new"
                data-testid="student-board-tile-new"
                onClick={() => setCreateOpen(true)}
              >
                <span className="student-board-tile__plus" aria-hidden="true">+</span>
                <span className="student-board-tile__name">New board</span>
              </button>
            </li>
          </ul>

          {selected !== null ? (
            <section className="student-board" data-testid="student-board" data-board-id={selected.id} aria-label={`Study board ${selected.name}`}>
              <header className="student-board__head">
                <input
                  // UNCONTROLLED, KEYED ON THE BOARD: a controlled value
                  // re-synced from the server on every keystroke is how a
                  // field loses the second character typed into it.
                  key={selected.id}
                  className="student-board__name"
                  data-testid="student-board-name"
                  aria-label="Board name"
                  defaultValue={selected.name}
                  maxLength={LIMITS.name}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  onBlur={(e) => {
                    const value = e.target.value.trim();
                    if (value === '') { e.target.value = selected.name; return; }
                    if (value !== selected.name) void patchBoard(selected.id, { name: value }, 'name');
                  }}
                />
                <div className="student-board__actions">
                  <a
                    className="button button--ghost students-button-link"
                    data-testid="student-board-present"
                    href={`/students/moodboards/${selected.id}/present`}
                  >
                    Present or print
                  </a>
                  <button
                    type="button"
                    className="button button--ghost"
                    data-testid="student-board-delete"
                    aria-expanded={confirmDelete}
                    onClick={() => setConfirmDelete((open) => !open)}
                  >
                    Delete board
                  </button>
                </div>
              </header>

              {confirmDelete ? (
                <div className="student-board__confirm" role="group" aria-label="Confirm deleting this board" data-testid="student-board-delete-confirm">
                  <p className="student-board__confirm-text" data-testid="student-board-delete-summary">
                    Delete “{selected.name}”? This removes its {plural(selected.imagesTotal, 'pin')} and
                    {' '}{plural(marksOn(selected), 'study mark')}. It cannot be undone.
                  </p>
                  <div className="student-board__confirm-actions">
                    <button type="button" className="button button--danger" data-testid="student-board-delete-yes" onClick={() => void deleteBoard(selected)}>
                      Delete board
                    </button>
                    <button type="button" className="button button--ghost" data-testid="student-board-delete-no" onClick={() => setConfirmDelete(false)}>
                      Keep it
                    </button>
                  </div>
                </div>
              ) : null}

              {fieldError !== null ? (
                <p className="field__problem" role="alert" data-testid="student-board-field-error" data-field={fieldError.field}>
                  {fieldError.message}
                </p>
              ) : null}

              <div className="student-board__study">
                <label className="field student-board__field">
                  <span className="field__label">
                    Brief — what is this board for?
                    <SaveState field="brief" saved={saved} />
                  </span>
                  <textarea
                    key={`brief-${selected.id}`}
                    className="field__input student-board__textarea"
                    data-testid="student-board-brief"
                    defaultValue={selected.brief ?? ''}
                    maxLength={LIMITS.brief}
                    placeholder="e.g. Research for a 1920s Bengal character sheet: blouse cuts, drape and jewellery."
                    onBlur={(e) => {
                      const value = e.target.value.trim();
                      if (value === (selected.brief ?? '')) return;
                      void patchBoard(selected.id, { brief: value === '' ? null : value }, 'brief');
                    }}
                  />
                </label>

                <KeywordEditor
                  keywords={selected.keywords}
                  saved={saved}
                  onChange={(next) => patchBoard(selected.id, { keywords: next }, 'keywords')}
                />

                <PaletteEditor
                  palette={selected.palette}
                  saved={saved}
                  onChange={(next) => patchBoard(selected.id, { palette: next }, 'palette')}
                />

                <label className="field student-board__field">
                  <span className="field__label">
                    Sources &amp; credits
                    <SaveState field="sources" saved={saved} />
                  </span>
                  <textarea
                    key={`sources-${selected.id}`}
                    className="field__input student-board__textarea"
                    data-testid="student-board-sources"
                    defaultValue={selected.sources ?? ''}
                    maxLength={LIMITS.sources}
                    placeholder="Where each image came from — a book, a museum, a photographer, a website."
                    onBlur={(e) => {
                      const value = e.target.value.trim();
                      if (value === (selected.sources ?? '')) return;
                      void patchBoard(selected.id, { sources: value === '' ? null : value }, 'sources');
                    }}
                  />
                </label>
              </div>

              <div className="sheet-bar">
                <span className="sheet-bar__label">PINS</span>
                <span className="sheet-bar__count" data-testid="student-board-pin-count">
                  {needle === '' ? plural(selected.imagesTotal, 'pin') : `${visiblePins.length} of ${plural(selected.imagesTotal, 'pin')} match`}
                </span>
                {selected.imagesAvailable < selected.imagesTotal ? (
                  <span className="student-board__missing-count">
                    {selected.imagesTotal - selected.imagesAvailable} missing from storage
                  </span>
                ) : null}
                <span className="sheet-bar__rule" />
              </div>

              <div className="student-board__add-row">
                <label className="field">
                  <span className="field__label">Category for the next pin</span>
                  <select
                    className="field__input"
                    data-testid="student-board-upload-category"
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as MoodboardImageCategory)}
                  >
                    {MOODBOARD_IMAGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                    ))}
                  </select>
                </label>
                <input
                  ref={fileInput}
                  type="file"
                  accept={ACCEPTED_TYPES.join(',')}
                  multiple
                  hidden
                  data-testid="student-board-file-input"
                  // GUARDED ON HYDRATION — see the file header.
                  disabled={!hydrated}
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = '';
                    void addFiles(files);
                  }}
                />
                <button
                  type="button"
                  className="button"
                  data-testid="student-board-add-pin"
                  disabled={!hydrated}
                  onClick={() => fileInput.current?.click()}
                >
                  Add pin
                </button>
                <span className="student-board__hint">or drag images onto the board, or paste one</span>
              </div>

              {uploadsInFlight > 0 ? (
                <p className="student-board__uploading" role="status" data-testid="student-board-uploading">
                  Pinning {plural(uploadsInFlight, 'image')}…
                </p>
              ) : null}
              {uploadFailure !== null ? (
                <p className="moodboards__upload-error" role="alert" data-testid="student-board-upload-error">{uploadFailure}</p>
              ) : null}

              <div
                className={`student-board__pins${dropActive ? ' is-drop-target' : ''}`}
                data-testid="student-board-pins"
                data-drop-active={dropActive ? 'true' : 'false'}
                onDragOver={(e) => {
                  if (!hydrated) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  if (!dropActive) setDropActive(true);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  setDropActive(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropActive(false);
                  const files = [...e.dataTransfer.files];
                  if (files.length > 0) { void addFiles(files); return; }
                  const link = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
                  if (link.trim() !== '') {
                    setUploadFailure(
                      'That was a link, not an image file — nothing was fetched. Save the image to your '
                      + 'computer first, then drop the file here.',
                    );
                  }
                }}
              >
                {selected.images.length === 0 ? (
                  <p className="student-board__no-pins" data-testid="student-board-no-pins">
                    No pins yet. Choose “Add pin”, drag images here, or paste one.
                  </p>
                ) : visiblePins.length === 0 ? (
                  <p className="student-board__no-pins" data-testid="student-board-no-matches">
                    No pins on this board match “{query.trim()}”.
                  </p>
                ) : (
                  <ul className="student-board__masonry" aria-label={`Pins on ${selected.name}`}>
                    {visiblePins.map((pin) => (
                      <li key={pin.id} className="student-board__masonry-item">
                        <button
                          type="button"
                          className="student-pin"
                          data-testid="student-pin"
                          data-pin-id={pin.id}
                          data-category={pin.category}
                          data-available={pin.available ? 'true' : 'false'}
                          aria-label={`Study this ${CATEGORY_LABEL[pin.category].toLowerCase()} pin${pin.note === null ? '' : `: ${pin.note}`}${pin.annotations.length > 0 ? `, ${plural(pin.annotations.length, 'study mark')}` : ''}`}
                          onClick={() => setOpenPinId(pin.id)}
                        >
                          {pin.available && pin.url !== null ? (
                            <img className="student-pin__img" src={pin.url} alt="" onError={onImageError} />
                          ) : (
                            <span className="student-pin__missing" data-testid="student-pin-missing">missing from storage</span>
                          )}
                          <span className="student-pin__meta">
                            <span className="student-pin__category">{CATEGORY_LABEL[pin.category]}</span>
                            {pin.annotations.length > 0 ? (
                              <span className="student-pin__marks" data-testid="student-pin-marks">
                                {plural(pin.annotations.length, 'mark')}
                              </span>
                            ) : null}
                          </span>
                          {pin.note !== null ? (
                            <span className="student-pin__note" data-testid="student-pin-note">{pin.note}</span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ) : null}
        </>
      )}

      {selected !== null && openPin !== null ? (
        <StudyPinViewer
          board={selected}
          image={openPin}
          onClose={() => closeViewer(openPin.id)}
          onRefresh={refresh}
          onPaletteChange={(next) => patchBoard(selected.id, { palette: next }, 'palette')}
          uploadPin={(file, options) => uploadPin(selected.id, file, options)}
          onPinAdded={(message) => { setStatus(message); }}
          onRemoved={(message) => { setOpenPinId(null); setStatus(message); }}
          onImageError={onImageError}
        />
      ) : null}
    </div>
  );
}

function SaveState({ field, saved }: {
  field: StudyField; saved: { field: StudyField; state: 'saving' | 'saved' } | null;
}): React.ReactElement | null {
  if (saved === null || saved.field !== field) return null;
  return (
    <span className="student-board__save-state" data-testid={`student-board-${field}-save-state`} data-state={saved.state}>
      {saved.state === 'saving' ? ' · saving…' : ' · saved'}
    </span>
  );
}

/** Words typed in the create form, comma separated, checked here the same way
 * the API checks them so the student hears about a problem before sending. */
function parseKeywords(text: string): { words: string[]; problem: string | null } {
  const words = text.split(',').map((w) => w.trim()).filter((w) => w !== '');
  if (words.length > LIMITS.keywords) return { words, problem: `A board takes at most ${LIMITS.keywords} keywords.` };
  const seen = new Set<string>();
  for (const word of words) {
    if (word.length > LIMITS.keyword) return { words, problem: `“${word}” is longer than ${LIMITS.keyword} characters.` };
    const key = word.toLocaleLowerCase();
    if (seen.has(key)) return { words, problem: `“${word}” is listed twice — each keyword once.` };
    seen.add(key);
  }
  return { words, problem: null };
}

function CreateBoardForm({ onCreate, onCancel }: {
  onCreate: (draft: { name: string; brief: string; keywords: string[] }) => Promise<string | null>;
  onCancel: (() => void) | null;
}): React.ReactElement {
  const [name, setName] = useState('');
  const [brief, setBrief] = useState('');
  const [keywordText, setKeywordText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    if (name.trim() === '') { setError('Name the board before creating it.'); return; }
    const { words, problem } = parseKeywords(keywordText);
    if (problem !== null) { setError(problem); return; }
    setCreating(true);
    try {
      const failure = await onCreate({ name: name.trim(), brief, keywords: words });
      if (failure !== null) setError(failure);
    } finally {
      setCreating(false);
    }
  };

  return (
    <form className="student-board-create" data-testid="student-board-create" onSubmit={(e) => void submit(e)}>
      <div className="sheet-bar">
        <span className="sheet-bar__label">NEW STUDY BOARD</span>
        <span className="sheet-bar__rule" />
      </div>
      <div className="student-board-create__row">
        <label className="field field--wide">
          <span className="field__label">Name</span>
          <input
            className="field__input"
            data-testid="student-board-create-name"
            value={name}
            maxLength={LIMITS.name}
            placeholder="Bengal 1920s — silhouettes"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field field--wide">
          <span className="field__label">Keywords (optional, comma separated)</span>
          <input
            className="field__input"
            data-testid="student-board-create-keywords"
            value={keywordText}
            placeholder="faded, opulent, monsoon light"
            onChange={(e) => setKeywordText(e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        <span className="field__label">Brief (optional) — what is this board for?</span>
        <textarea
          className="field__input student-board__textarea"
          data-testid="student-board-create-brief"
          value={brief}
          maxLength={LIMITS.brief}
          placeholder="e.g. Research for a character sheet: blouse cuts, drape and jewellery of the period."
          onChange={(e) => setBrief(e.target.value)}
        />
      </label>
      {error !== null ? (
        <p className="field__problem" role="alert" data-testid="student-board-create-error">{error}</p>
      ) : null}
      <div className="student-board-create__actions">
        <button type="submit" className="button" data-testid="student-board-create-submit" disabled={creating}>
          {creating ? 'Creating…' : 'Create board'}
        </button>
        {onCancel !== null ? (
          <button type="button" className="button button--ghost" data-testid="student-board-create-cancel" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

function KeywordEditor({ keywords, saved, onChange }: {
  keywords: string[];
  saved: { field: StudyField; state: 'saving' | 'saved' } | null;
  onChange: (next: string[]) => Promise<boolean>;
}): React.ReactElement {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (): Promise<void> => {
    const word = text.trim().replace(/,+$/, '').trim();
    if (word === '') return;
    if (keywords.length >= LIMITS.keywords) { setProblem(`A board takes at most ${LIMITS.keywords} keywords.`); return; }
    if (word.length > LIMITS.keyword) { setProblem(`A keyword is at most ${LIMITS.keyword} characters.`); return; }
    if (keywords.some((k) => k.toLocaleLowerCase() === word.toLocaleLowerCase())) {
      setProblem(`“${word}” is already on this board.`);
      return;
    }
    setProblem(null);
    if (await onChange([...keywords, word])) setText('');
  };

  return (
    <div className="field student-board__field" data-testid="student-board-keywords">
      <span className="field__label" id="student-keywords-label">
        Keywords
        <SaveState field="keywords" saved={saved} />
      </span>
      <ul className="student-board__chips" aria-labelledby="student-keywords-label">
        {keywords.length === 0 ? <li className="student-board__chips-empty">None yet</li> : null}
        {keywords.map((word) => (
          // Keyed on the word: a chip is added or removed whole, never typed into.
          <li key={word.toLocaleLowerCase()} className="student-chip" data-testid="student-keyword" data-keyword={word}>
            <span>{word}</span>
            <button
              type="button"
              className="student-chip__remove"
              data-testid="student-keyword-remove"
              aria-label={`Remove keyword ${word}`}
              onClick={() => void onChange(keywords.filter((k) => k !== word))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="student-board__inline-add">
        <input
          className="field__input"
          data-testid="student-keyword-input"
          aria-label="Add a keyword"
          placeholder={keywords.length >= LIMITS.keywords ? 'Twelve is the most a board takes' : 'Add a keyword and press Enter'}
          value={text}
          maxLength={LIMITS.keyword + 1}
          disabled={keywords.length >= LIMITS.keywords}
          onChange={(e) => {
            if (e.target.value.endsWith(',')) { setText(e.target.value); void add(); return; }
            setText(e.target.value);
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
        />
        <button
          type="button"
          className="button button--ghost button--sm"
          data-testid="student-keyword-add"
          disabled={keywords.length >= LIMITS.keywords}
          onClick={() => void add()}
        >
          Add
        </button>
      </div>
      {problem !== null ? <p className="field__problem" role="alert" data-testid="student-keyword-error">{problem}</p> : null}
    </div>
  );
}

function PaletteEditor({ palette, saved, onChange }: {
  palette: string[];
  saved: { field: StudyField; state: 'saving' | 'saved' } | null;
  onChange: (next: string[]) => Promise<boolean>;
}): React.ReactElement {
  const [picked, setPicked] = useState<string>(COLOR.accent);
  const full = palette.length >= LIMITS.palette;
  const already = palette.includes(picked.toLowerCase());

  return (
    <div className="field student-board__field" data-testid="student-board-palette">
      <span className="field__label" id="student-palette-label">
        Palette
        <SaveState field="palette" saved={saved} />
      </span>
      <ul className="student-board__swatches" aria-labelledby="student-palette-label">
        {palette.length === 0 ? (
          <li className="student-board__chips-empty">No colours yet — pick one here, or find them in a pin’s colours</li>
        ) : null}
        {palette.map((hex) => (
          <li key={hex} className="student-swatch" data-testid="student-palette-swatch" data-hex={hex}>
            <span className="student-swatch__chip" style={{ background: hex }} aria-hidden="true" />
            <span className="student-swatch__hex">{hex}</span>
            <button
              type="button"
              className="student-chip__remove"
              data-testid="student-palette-remove"
              aria-label={`Remove colour ${hex}`}
              onClick={() => void onChange(palette.filter((c) => c !== hex))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="student-board__inline-add">
        <input
          type="color"
          className="student-board__colour-input"
          data-testid="student-palette-picker"
          aria-label="Choose a colour to add"
          value={picked}
          disabled={full}
          onChange={(e) => setPicked(e.target.value)}
        />
        <button
          type="button"
          className="button button--ghost button--sm"
          data-testid="student-palette-add"
          disabled={full || already}
          onClick={() => void onChange([...palette, picked.toLowerCase()])}
        >
          {already ? 'Already in the palette' : `Add ${picked.toLowerCase()}`}
        </button>
        {full ? <span className="student-board__hint" data-testid="student-palette-full">Twelve colours is the most a board takes.</span> : null}
      </div>
    </div>
  );
}
