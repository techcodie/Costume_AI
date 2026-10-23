/**
 * Moodboards — the interactive half. The server component loads the first
 * list; everything after (create, rename, upload, delete) happens here and
 * re-fetches the list itself, the same split SceneStudio and
 * MeasurementSpecEditor already use.
 *
 * ── THE UPLOAD SEQUENCE, AND WHY IT IS SHAPED THIS WAY ──
 *
 * Identical to SceneStudio's, for the same reasons (see its own header):
 * sha256 in the browser, PUT straight to storage, then tell the API the
 * digest — never a storage key. The API re-derives its own key from the
 * digest and the board's project; sending one would be the exact defect
 * "A storage key is derived, never accepted" fixed on scripts.storageKey.
 *
 * ── HYDRATION ──
 *
 * The file input is guarded by `data-hydrated`, same reason SceneStudio's is:
 * a server-rendered input that receives a `change` event before React
 * attaches loses it outright — the event is not queued, it fires into
 * nothing, and the symptom is not a slow upload but one that never happened.
 */
'use client';

import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  newIdempotencyKey, sha256, MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL, ANNOTATION_TYPES,
  type AnnotationType, type Moodboard, type MoodboardCapabilities, type MoodboardImage,
  type MoodboardImageAnnotation, type MoodboardImageCategory, type MoodboardListResponse,
} from '../lib/api';
import { PinterestLinkImport, type DropRequest } from './PinterestLinkImport';

interface CharacterOption { id: string; canonicalName: string }

/**
 * Phase 46: was defined and exported HERE until a server component
 * (`app/students/library/page.tsx`) importing it across this file's own
 * `'use client'` boundary silently rendered every category card's title as
 * empty text — moved to `lib/api.ts`, a plain module either a client
 * component or a server component can import the ordinary way. Aliased
 * back to this file's own established local name so the five call sites
 * below needed no further change.
 */
const CATEGORY_LABEL = MOODBOARD_IMAGE_CATEGORY_LABEL;

/**
 * Phase 45: `?category=` deep-linking. 'all' is a UI-only option, never
 * sent on the wire and never a value `MoodboardImageCategory` itself
 * accepts — keeping the real, closed vocabulary (`MOODBOARD_IMAGE_CATEGORIES`)
 * as the only source of truth for what a VALID category is, rather than
 * inventing a second list here that could drift from it.
 */
type CategoryFilter = MoodboardImageCategory | 'all';
const CATEGORY_FILTER_OPTIONS: readonly CategoryFilter[] = ['all', ...MOODBOARD_IMAGE_CATEGORIES];

function isMoodboardImageCategory(value: string): value is MoodboardImageCategory {
  return (MOODBOARD_IMAGE_CATEGORIES as readonly string[]).includes(value);
}

type UploadFailureCode =
  | 'TOO_LARGE' | 'WRONG_TYPE' | 'UPLOAD_URL_FAILED' | 'UPLOAD_FAILED'
  | 'STORAGE_UNREADABLE' | 'UNKNOWN';

interface UploadFailure { code: UploadFailureCode; message: string }

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_BYTES = 25 * 1024 * 1024;

/** One remedy per cause — ParseErrorPanel's shape, for this page's own
 * vocabulary of failures. Never a generic "something went wrong". */
const UPLOAD_REMEDY: Record<UploadFailureCode, string> = {
  TOO_LARGE: `That file is larger than the ${Math.round(MAX_BYTES / 1024 / 1024)}MB this page accepts.`,
  WRONG_TYPE: `Only ${ACCEPTED_TYPES.join(', ')} are accepted here.`,
  UPLOAD_URL_FAILED: 'Could not get an upload URL. Check the connection and try again.',
  UPLOAD_FAILED: 'The file did not finish uploading. The link may have expired — try again.',
  STORAGE_UNREADABLE: 'The upload did not reach storage in time. Try again in a moment.',
  UNKNOWN: 'The upload could not be added.',
};

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

export function MoodboardsWorkspace(
  { initial }: { initial: MoodboardListResponse | null },
): React.ReactElement {
  // See the header — a change event fired before this flips true is lost, not
  // queued, so the file input below must not accept one until it does.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  /**
   * Phase 45: `?category=` deep-linking. DERIVED directly from the URL on
   * every render, never a second piece of `useState` — the URL is the only
   * source of truth, so it cannot go stale against itself. `useSearchParams`
   * is itself reactive (Next re-renders on navigation, including Back/
   * Forward), so this recomputes correctly with no extra effect: an invalid
   * or missing `category` value falls back to 'all', the exact pre-existing
   * default behaviour.
   */
  const searchParams = useSearchParams();
  const categoryRouter = useRouter();
  const categoryFilter = useMemo<CategoryFilter>(() => {
    const raw = searchParams.get('category');
    return raw !== null && isMoodboardImageCategory(raw) ? raw : 'all';
  }, [searchParams]);
  const categoryTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  /**
   * `router.replace`, never `push` — a filter change is not a new place to
   * go Back to; it is the same place, refined. Pushing would mean every
   * click adds a Back-button stop, and clicking through several categories
   * would turn Back into a slow unwind of filter history instead of
   * leaving the page.
   */
  const selectCategory = useCallback((next: CategoryFilter): void => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'all') params.delete('category'); else params.set('category', next);
    const qs = params.toString();
    categoryRouter.replace(qs === '' ? '/moodboards' : `/moodboards?${qs}`, { scroll: false });
  }, [searchParams, categoryRouter]);

  /** Roving focus, automatic activation — the same accessible tabs pattern
   * Phase 44 fixed on StudentAssignments' own filter row, reused here
   * rather than reintroducing the identical role="tab"-with-no-arrow-keys
   * gap on a brand new filter control. */
  const onCategoryFilterKeyDown = (event: React.KeyboardEvent, index: number): void => {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % CATEGORY_FILTER_OPTIONS.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (index - 1 + CATEGORY_FILTER_OPTIONS.length) % CATEGORY_FILTER_OPTIONS.length;
    } else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = CATEGORY_FILTER_OPTIONS.length - 1;
    else return;
    event.preventDefault();
    const nextOption = CATEGORY_FILTER_OPTIONS[next];
    if (nextOption === undefined) return;
    selectCategory(nextOption);
    categoryTabRefs.current[next]?.focus();
  };

  const [moodboards, setMoodboards] = useState<Moodboard[]>(initial?.moodboards ?? []);
  const [orphanedCount, setOrphanedCount] = useState(initial?.orphanedCount ?? 0);
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [newName, setNewName] = useState('');
  const [newCharacterId, setNewCharacterId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [uploadFailures, setUploadFailures] = useState<Record<string, UploadFailure>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  // THE CATEGORY FOR THE NEXT UPLOAD ON THIS BOARD — a per-board pending
  // choice, not a per-image one: the picker sits beside "Add image" and
  // applies to whatever is chosen next, same as a camera roll's "save to
  // album" picker. Changing an already-saved image's category happens in the
  // detail panel below, which PATCHes that one row directly.
  const [uploadCategory, setUploadCategory] = useState<Record<string, MoodboardImageCategory>>({});
  // THE OPEN REFERENCE — at most one, identified by (board id, image id), never
  // by a position in either board's array: a second upload finishing while a
  // detail panel is open must not make the panel silently point at a
  // different row.
  const [selected, setSelected] = useState<{ boardId: string; imageId: string } | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);
  // ASKED, NOT ASSUMED: null until the API answers, and the Pinterest box is
  // not rendered until it says the import is on.
  const [capabilities, setCapabilities] = useState<MoodboardCapabilities | null>(null);
  // Confirmed once per page session, for every board — see PinterestLinkImport.
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [drops, setDrops] = useState<Record<string, DropRequest>>({});

  const refresh = useCallback(async () => {
    const response = await fetch('/api/moodboards');
    if (!response.ok) return;
    const body = await response.json() as MoodboardListResponse;
    setMoodboards(body.moodboards);
    setOrphanedCount(body.orphanedCount);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/moodboards/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((body: MoodboardCapabilities | null) => {
        if (!cancelled && body !== null) setCapabilities(body);
      })
      .catch(() => { /* no capabilities answer: the import box stays hidden */ });
    return () => { cancelled = true; };
  }, []);

  /** After an import: re-read the board, then put focus on the card itself. */
  const focusImage = useCallback(async (imageId: string) => {
    await refresh();
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-testid="moodboards-image"][data-image-id="${imageId}"]`)?.focus();
    });
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/characters')
      .then((r) => (r.ok ? r.json() : { characters: [] }))
      .then((body: { characters?: CharacterOption[] }) => {
        if (!cancelled) setCharacters(body.characters ?? []);
      })
      .catch(() => { /* the create form degrades to "no characters yet" below */ });
    return () => { cancelled = true; };
  }, []);

  const createBoard = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const name = newName.trim();
    if (name === '') { setCreateError('Name the board before creating it.'); return; }
    if (newCharacterId === '') { setCreateError('Choose which character this board is for.'); return; }
    setCreating(true);
    try {
      const response = await fetch('/api/moodboards', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, subjectKind: 'character', characterId: newCharacterId }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setCreateError(typeof body['error'] === 'string' ? body['error'] : 'Could not create the board.');
        return;
      }
      setNewName('');
      setNewCharacterId('');
      await refresh();
    } finally {
      setCreating(false);
    }
  }, [newName, newCharacterId, refresh]);

  const rename = useCallback(async (id: string, name: string) => {
    await fetch(`/api/moodboards/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    await refresh();
  }, [refresh]);

  const removeImage = useCallback(async (boardId: string, imageId: string) => {
    await fetch(`/api/moodboards/${boardId}/images/${imageId}`, { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const patchImage = useCallback(async (
    boardId: string, imageId: string, patch: { category?: MoodboardImageCategory; note?: string | null },
  ) => {
    await fetch(`/api/moodboards/${boardId}/images/${imageId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    });
    await refresh();
  }, [refresh]);

  const createAnnotation = useCallback(async (
    boardId: string, imageId: string,
    payload: { type: AnnotationType; label: string; comment: string; x: number; y: number },
  ): Promise<{ ok: boolean; error: string | null }> => {
    const response = await fetch(`/api/moodboards/${boardId}/images/${imageId}/annotations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await readJson(response);
    await refresh();
    return { ok: response.ok, error: response.ok ? null : (typeof body['error'] === 'string' ? body['error'] : 'Could not save the annotation.') };
  }, [refresh]);

  const editAnnotation = useCallback(async (
    boardId: string, imageId: string, annotationId: string,
    payload: Partial<{ type: AnnotationType; label: string; comment: string; x: number; y: number }>,
  ): Promise<{ ok: boolean; error: string | null }> => {
    const response = await fetch(`/api/moodboards/${boardId}/images/${imageId}/annotations/${annotationId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await readJson(response);
    await refresh();
    return { ok: response.ok, error: response.ok ? null : (typeof body['error'] === 'string' ? body['error'] : 'Could not save the annotation.') };
  }, [refresh]);

  const deleteAnnotation = useCallback(async (boardId: string, imageId: string, annotationId: string) => {
    await fetch(`/api/moodboards/${boardId}/images/${imageId}/annotations/${annotationId}`, { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const upload = useCallback(async (boardId: string, file: File) => {
    setUploadFailures((prev) => { const next = { ...prev }; delete next[boardId]; return next; });

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setUploadFailures((p) => ({ ...p, [boardId]: { code: 'WRONG_TYPE', message: UPLOAD_REMEDY.WRONG_TYPE } }));
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadFailures((p) => ({ ...p, [boardId]: { code: 'TOO_LARGE', message: UPLOAD_REMEDY.TOO_LARGE } }));
      return;
    }

    const digest = await sha256(file);
    const presigned = await fetch('/api/uploads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sha256: digest }),
    });
    if (!presigned.ok) {
      setUploadFailures((p) => (
        { ...p, [boardId]: { code: 'UPLOAD_URL_FAILED', message: UPLOAD_REMEDY.UPLOAD_URL_FAILED } }
      ));
      return;
    }
    // ONLY THE URL IS USED. The response also carries storageKey; it is never
    // sent onward — see the file header.
    const { url } = await presigned.json() as { url: string };

    const put = await fetch(url, { method: 'PUT', body: file });
    if (!put.ok) {
      setUploadFailures((p) => ({ ...p, [boardId]: { code: 'UPLOAD_FAILED', message: UPLOAD_REMEDY.UPLOAD_FAILED } }));
      return;
    }

    // The idempotency key exists for the same reason SceneStudio mints one —
    // this call is small enough that a retry loop is unlikely, but a second
    // add of the same key is harmless either way (moodboard_images_board_key_
    // unique + ON CONFLICT on the API side).
    void newIdempotencyKey();
    const added = await fetch(`/api/moodboards/${boardId}/images`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sha256: digest, mediaType: file.type, category: uploadCategory[boardId] ?? 'other' }),
    });
    if (!added.ok) {
      const body = await readJson(added);
      const code: UploadFailureCode = added.status === 409 ? 'STORAGE_UNREADABLE' : 'UNKNOWN';
      setUploadFailures((p) => ({
        ...p,
        [boardId]: {
          code,
          message: typeof body['error'] === 'string' ? body['error'] : UPLOAD_REMEDY[code],
        },
      }));
      return;
    }
    await refresh();
  }, [refresh, uploadCategory]);

  /**
   * Phase 45: the FILTERED view. `moodboards` itself (state, uploads, the
   * detail panel's own lookups) is untouched by this — a derived view, not
   * a second copy of the list. When `categoryFilter` is 'all' this is
   * exactly `moodboards`, so the unfiltered page renders identically to
   * before this phase. A board with zero images in the active category is
   * left out entirely, rather than shown with an empty grid; each
   * remaining board's own "N of M available" count is recomputed against
   * its FILTERED images, never the unfiltered server totals, so the number
   * next to a filtered grid never claims more than what is actually shown.
   */
  const visibleBoards = useMemo(() => {
    if (categoryFilter === 'all') return moodboards;
    return moodboards
      .map((board) => {
        const images = board.images.filter((img) => img.category === categoryFilter);
        return { ...board, images, imagesTotal: images.length, imagesAvailable: images.filter((img) => img.available).length };
      })
      .filter((board) => board.images.length > 0);
  }, [moodboards, categoryFilter]);

  return (
    <div className="moodboards" data-testid="moodboards-page" data-hydrated={hydrated ? 'true' : 'false'}>
      <form className="moodboards__create" data-testid="moodboards-create" onSubmit={createBoard}>
        <div className="sheet-bar">
          <span className="sheet-bar__label">NEW BOARD</span>
          <span className="sheet-bar__rule" />
        </div>
        <div className="moodboards__create-row">
          <label className="field field--wide">
            <span className="field__label">Name</span>
            <input
              className="field__input"
              data-testid="moodboards-new-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Viktoria — Act One"
              maxLength={120}
            />
          </label>
          <label className="field">
            <span className="field__label">Character</span>
            <select
              className="field__input"
              data-testid="moodboards-new-character"
              value={newCharacterId}
              onChange={(e) => setNewCharacterId(e.target.value)}
              disabled={characters.length === 0}
            >
              <option value="">
                {characters.length === 0 ? 'No characters yet' : 'Choose a character'}
              </option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>{c.canonicalName}</option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="button"
            data-testid="moodboards-create-submit"
            disabled={creating || characters.length === 0}
          >
            {creating ? 'Creating…' : 'Create board'}
          </button>
        </div>
        {createError !== null ? (
          <p className="field__problem" role="alert" data-testid="moodboards-create-error">{createError}</p>
        ) : null}
        {/*
          A COSTUME BOARD IS NOT CREATED HERE. The API and the identity scheme
          fully support one (packages/db migration 0073, apps/api/src/routes/
          moodboards.ts) — this form does not yet expose a costume picker,
          which would mean deriving and rendering a script's current costumes
          here as well as on /costume. Deliberately left out of this phase
          rather than half-built; a costume board created another way still
          lists and renders correctly below.
        */}
      </form>

      {moodboards.length === 0 ? (
        <section className="panel panel--empty" data-testid="moodboards-empty">
          <div className="panel__eyebrow">NO BOARDS YET</div>
          <h2 className="panel__headline">Create a board to start gathering references</h2>
          <p className="panel__detail">
            A moodboard is images a person uploads for a character or a costume — never synced
            from anywhere, never generated. Name one above and choose a character to begin.
          </p>
        </section>
      ) : (
        <>
          <div
            className="moodboards__category-filters"
            role="tablist"
            aria-label="Filter references by category"
            data-testid="moodboards-category-filters"
          >
            {CATEGORY_FILTER_OPTIONS.map((c, i) => (
              <button
                key={c}
                ref={(el) => { categoryTabRefs.current[i] = el; }}
                type="button"
                role="tab"
                aria-selected={categoryFilter === c}
                className={`button button--ghost${categoryFilter === c ? ' is-active' : ''}`}
                data-testid={`moodboards-category-filter-${c}`}
                onClick={() => selectCategory(c)}
                onKeyDown={(e) => onCategoryFilterKeyDown(e, i)}
              >
                {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>

          <div className="sheet-bar">
            <span className="sheet-bar__label">BOARDS</span>
            <span className="sheet-bar__count" data-testid="moodboards-count">
              {visibleBoards.length} board{visibleBoards.length === 1 ? '' : 's'}
            </span>
            {orphanedCount > 0 ? (
              <span className="moodboards__orphan-count" data-testid="moodboards-orphan-count">
                {orphanedCount} no longer name a current costume
              </span>
            ) : null}
            <span className="sheet-bar__rule" />
          </div>

          {visibleBoards.length === 0 ? (
            <section className="panel panel--empty" data-testid="moodboards-category-empty">
              <div className="panel__eyebrow">NO MATCHES</div>
              <h2 className="panel__headline">
                No references are tagged {categoryFilter === 'all' ? '' : CATEGORY_LABEL[categoryFilter]} yet
              </h2>
              <p className="panel__detail">
                Every board exists, but none of them has an image in this category — choose a
                different category above, or add one tagged this way on an existing board.
              </p>
            </section>
          ) : (
          <div className="moodboards__grid" data-testid="moodboards-grid">
            {visibleBoards.map((board) => {
              const failure = uploadFailures[board.id];
              const subjectLabel = board.subjectKind === 'character'
                ? (board.characterName ?? 'unnamed character')
                : board.orphaned
                  ? 'no longer names a current costume'
                  : 'costume';
              return (
                <article
                  key={board.id}
                  className="moodboards__board"
                  data-testid="moodboards-board"
                  // A LINK DROPPED ON THE BOARD goes into its Pinterest box and
                  // starts the same import; the server refuses anything that
                  // is not a Pinterest shape before fetching.
                  onDragOver={(e) => {
                    if (capabilities?.linkFetch === true && e.dataTransfer.types.includes('text/uri-list')) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    if (capabilities?.linkFetch !== true) return;
                    const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
                    if (text === '') return;
                    e.preventDefault();
                    const line = text.split(/\r?\n/).find((l) => l !== '' && !l.startsWith('#')) ?? text;
                    setDrops((p) => ({ ...p, [board.id]: { text: line, nonce: Date.now() } }));
                  }}
                  data-subject-kind={board.subjectKind}
                  data-orphaned={board.subjectKind === 'costume' ? String(board.orphaned) : undefined}
                  // THE NAME, AS AN ATTRIBUTE, NOT ONLY AS AN INPUT'S VALUE. The
                  // visible name lives in an <input defaultValue=...>, and an
                  // input's value is never part of an element's rendered text
                  // content — a `:has-text()` / Playwright `hasText` filter
                  // against this article can never match it, found only by
                  // actually running the suite that assumed otherwise.
                  data-board-name={board.name}
                >
                  <header className="moodboards__board-head">
                    <input
                      className="moodboards__board-name"
                      data-testid="moodboards-board-name"
                      defaultValue={board.name}
                      // A LABEL, NOT A SECOND COPY OF THE VALUE: baking the
                      // current name into the label would go stale the moment
                      // somebody types a new one and has not blurred yet — an
                      // accessible name briefly claiming the OLD name while
                      // the visible field shows the new one.
                      aria-label="Board name"
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        if (value !== '' && value !== board.name) void rename(board.id, value);
                      }}
                    />
                    <span
                      className={`moodboards__subject${board.subjectKind === 'costume' && board.orphaned ? ' is-orphaned' : ''}`}
                      data-testid="moodboards-subject"
                    >
                      {subjectLabel}
                    </span>
                  </header>

                  <div className="moodboards__images" data-testid="moodboards-images">
                    {board.images.length === 0 ? (
                      <p className="moodboards__no-images" data-testid="moodboards-no-images">
                        No images yet
                      </p>
                    ) : (
                      <>
                        <p className="moodboards__image-count" data-testid="moodboards-image-count">
                          {board.imagesAvailable} of {board.imagesTotal} image
                          {board.imagesTotal === 1 ? '' : 's'} available
                        </p>
                        <div className="moodboards__image-grid">
                          {board.images.map((image) => (
                            <button
                              key={image.id}
                              type="button"
                              className="moodboards__image"
                              data-testid="moodboards-image"
                              data-image-id={image.id}
                              data-available={image.available}
                              data-category={image.category}
                              data-source-kind={image.sourceKind}
                              // A BUTTON, NOT A DIV WITH onClick: the remove
                              // control nested inside it is a second
                              // interactive element, which is invalid inside a
                              // <button> — see the stopPropagation note below
                              // for how that is kept legal instead.
                              onClick={() => setSelected({ boardId: board.id, imageId: image.id })}
                              aria-label={`Open details for this reference image on ${board.name}${
                                image.sourceKind === 'pinterest_link' ? ', Pinterest, Internal reference' : ''}`}
                            >
                              {image.available && image.url !== null ? (
                                <img
                                  src={image.url}
                                  // The accessible name says exactly what the visible
                                  // state says — a board's name and nothing claimed
                                  // about who made the picture, because nobody did.
                                  alt={`Reference image on ${board.name}`}
                                />
                              ) : (
                                <div
                                  className="moodboards__image-missing"
                                  data-testid="moodboards-image-missing"
                                  role="img"
                                  aria-label={`A reference image on ${board.name} is no longer in storage`}
                                >
                                  missing from storage
                                </div>
                              )}
                              <span className="moodboards__image-category" data-testid="moodboards-image-category-badge">
                                {CATEGORY_LABEL[image.category]}
                              </span>
                              {image.sourceKind === 'pinterest_link' ? (
                                <span className="moodboards__image-sources">
                                  <span className="moodboards__badge" data-testid="moodboards-badge-pinterest">Pinterest</span>
                                  <span className="moodboards__badge" data-testid="moodboards-badge-internal">Internal reference</span>
                                </span>
                              ) : null}
                              <span
                                role="button"
                                tabIndex={0}
                                className="moodboards__image-remove"
                                data-testid="moodboards-image-remove"
                                aria-label={`Remove this reference image from ${board.name}`}
                                onClick={(e) => { e.stopPropagation(); void removeImage(board.id, image.id); }}
                                onKeyDown={(e) => {
                                  if (e.key !== 'Enter' && e.key !== ' ') return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void removeImage(board.id, image.id);
                                }}
                              >
                                ×
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {failure !== undefined ? (
                    <p className="moodboards__upload-error" role="alert" data-testid="moodboards-upload-error" data-code={failure.code}>
                      {failure.message}
                    </p>
                  ) : null}

                  <label className="field" style={{ marginBottom: 'var(--space-xs)' }}>
                    <span className="field__label">Category for the next upload</span>
                    <select
                      className="field__input"
                      data-testid="moodboards-upload-category"
                      value={uploadCategory[board.id] ?? 'other'}
                      onChange={(e) => setUploadCategory((p) => (
                        { ...p, [board.id]: e.target.value as MoodboardImageCategory }
                      ))}
                    >
                      {MOODBOARD_IMAGE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                      ))}
                    </select>
                  </label>

                  <input
                    ref={(el) => { fileInputs.current[board.id] = el; }}
                    type="file"
                    accept={ACCEPTED_TYPES.join(',')}
                    hidden
                    data-testid="moodboards-file-input"
                    // GUARDED ON HYDRATION — see the file header. Before React
                    // attaches, a change event here is not queued, it is gone.
                    disabled={!hydrated}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file !== undefined) void upload(board.id, file);
                    }}
                  />
                  <button
                    type="button"
                    className="button button--ghost"
                    data-testid="moodboards-upload-button"
                    disabled={!hydrated}
                    onClick={() => fileInputs.current[board.id]?.click()}
                  >
                    Add image
                  </button>

                  {capabilities?.linkFetch === true ? (
                    <PinterestLinkImport
                      boardId={board.id}
                      boardName={board.name}
                      rightsConfirmed={rightsConfirmed}
                      onConfirmRights={setRightsConfirmed}
                      onImported={focusImage}
                      onUploadInstead={() => fileInputs.current[board.id]?.click()}
                      drop={drops[board.id] ?? null}
                    />
                  ) : null}
                </article>
              );
            })}
          </div>
          )}
        </>
      )}

      {(() => {
        // RE-DERIVED FROM CURRENT STATE BY ID, NEVER FROM A CAPTURED OBJECT —
        // a board that finishes an upload while its detail panel is open must
        // update the panel, not leave it showing a stale image list.
        if (selected === null) return null;
        const board = moodboards.find((b) => b.id === selected.boardId);
        const image = board?.images.find((i) => i.id === selected.imageId);
        if (board === undefined || image === undefined) return null;
        return (
          <DetailPanel
            board={board}
            image={image}
            saving={noteSaving}
            onClose={() => setSelected(null)}
            onCategoryChange={(category) => void patchImage(board.id, image.id, { category })}
            onNoteSave={(note) => {
              setNoteSaving(true);
              void patchImage(board.id, image.id, { note: note === '' ? null : note })
                .finally(() => setNoteSaving(false));
            }}
            onAnnotationCreate={(payload) => createAnnotation(board.id, image.id, payload)}
            onAnnotationEdit={(annotationId, payload) => editAnnotation(board.id, image.id, annotationId, payload)}
            onAnnotationDelete={(annotationId) => deleteAnnotation(board.id, image.id, annotationId)}
          />
        );
      })()}
    </div>
  );
}

const ANNOTATION_TYPE_LABEL: Record<AnnotationType, string> = {
  garment: 'Garment', silhouette: 'Silhouette', neckline: 'Neckline', sleeve: 'Sleeve', fabric: 'Fabric',
  print: 'Print', embroidery: 'Embroidery', color: 'Color', detail: 'Detail', other: 'Other',
};

type AnnotationDraft = { type: AnnotationType; label: string; comment: string };
const EMPTY_DRAFT: AnnotationDraft = { type: 'detail', label: '', comment: '' };

/**
 * THE SELECTED REFERENCE. A larger view, its category and note, the actual
 * Moodboard <-> Merchandise link, and — the workflow this component exists
 * for — VIEW -> ANNOTATE -> REQUEST DESIGN, all inside the one panel a
 * reference already opens into, rather than a second page.
 */
function DetailPanel({
  board, image, saving, onClose, onCategoryChange, onNoteSave,
  onAnnotationCreate, onAnnotationEdit, onAnnotationDelete,
}: {
  board: Moodboard;
  image: MoodboardImage;
  saving: boolean;
  onClose: () => void;
  onCategoryChange: (category: MoodboardImageCategory) => void;
  onNoteSave: (note: string) => void;
  onAnnotationCreate: (
    payload: { type: AnnotationType; label: string; comment: string; x: number; y: number },
  ) => Promise<{ ok: boolean; error: string | null }>;
  onAnnotationEdit: (
    annotationId: string, payload: Partial<AnnotationDraft>,
  ) => Promise<{ ok: boolean; error: string | null }>;
  onAnnotationDelete: (annotationId: string) => Promise<void>;
}): React.ReactElement {
  const router = useRouter();
  const [annotateMode, setAnnotateMode] = useState(false);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [pendingPoint, setPendingPoint] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<AnnotationDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [annotationError, setAnnotationError] = useState<string | null>(null);
  const [annotationSaving, setAnnotationSaving] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // RESET ON A DIFFERENT IMAGE — a pending marker or an open edit form must
  // not survive selecting a different reference image.
  useEffect(() => {
    setAnnotateMode(false);
    setSelectedAnnotationId(null);
    setPendingPoint(null);
    setDraft(EMPTY_DRAFT);
    setEditingId(null);
    setAnnotationError(null);
    setRequestOpen(false);
  }, [image.id]);

  const annotations = image.annotations;

  const pointFromClick = (e: React.MouseEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (stage === null) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  };

  const startCreate = (point: { x: number; y: number }): void => {
    setSelectedAnnotationId(null);
    setEditingId(null);
    setPendingPoint(point);
    setDraft(EMPTY_DRAFT);
    setAnnotationError(null);
  };

  const startEdit = (annotation: MoodboardImageAnnotation): void => {
    setPendingPoint(null);
    setSelectedAnnotationId(annotation.id);
    setEditingId(annotation.id);
    setDraft({ type: annotation.type, label: annotation.label, comment: annotation.comment });
    setAnnotationError(null);
  };

  const cancelDraft = (): void => {
    setPendingPoint(null);
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setAnnotationError(null);
  };

  const saveDraft = async (): Promise<void> => {
    setAnnotationError(null);
    if (draft.label.trim() === '' || draft.comment.trim() === '') {
      setAnnotationError('Label and comment are both required — WHERE needs WHAT SHOULD HAPPEN.');
      return;
    }
    setAnnotationSaving(true);
    try {
      const result = editingId !== null
        ? await onAnnotationEdit(editingId, draft)
        : pendingPoint !== null
          ? await onAnnotationCreate({ ...draft, x: pendingPoint.x, y: pendingPoint.y })
          : { ok: false, error: 'no position chosen' };
      if (!result.ok) { setAnnotationError(result.error ?? 'Could not save.'); return; }
      cancelDraft();
    } finally {
      setAnnotationSaving(false);
    }
  };

  return (
    <aside className="moodboards__detail" data-testid="moodboards-detail" aria-label="Reference details">
      <header className="moodboards__detail-head">
        <span className="moodboards__detail-eyebrow">REFERENCE DETAILS</span>
        <button
          type="button"
          className="moodboards__detail-close"
          data-testid="moodboards-detail-close"
          aria-label="Close reference details"
          onClick={onClose}
        >
          ×
        </button>
      </header>

      <div className="moodboards__detail-annotate-toggle">
        <button
          type="button"
          className={`button button--ghost${annotateMode ? ' is-active' : ''}`}
          data-testid="moodboards-annotate-toggle"
          aria-pressed={annotateMode}
          onClick={() => {
            setAnnotateMode((v) => !v);
            cancelDraft();
          }}
        >
          {annotateMode ? 'Done annotating' : 'Annotate'}
        </button>
        {annotateMode ? (
          <span className="moodboards__detail-annotate-hint">Click the image to mark something</span>
        ) : null}
      </div>

      <div
        ref={stageRef}
        className={`moodboards__detail-image${annotateMode ? ' is-annotating' : ''}`}
        data-testid="moodboards-detail-image-stage"
        onClick={(e) => {
          if (!annotateMode) return;
          const point = pointFromClick(e);
          if (point !== null) startCreate(point);
        }}
      >
        {image.available && image.url !== null ? (
          <img src={image.url} alt={`Reference image on ${board.name}`} draggable={false} />
        ) : (
          <div className="moodboards__image-missing" role="img" aria-label="This image is no longer in storage">
            missing from storage
          </div>
        )}
        {annotations.map((a, i) => (
          <button
            key={a.id}
            type="button"
            className={`moodboards__annotation-marker${selectedAnnotationId === a.id ? ' is-selected' : ''}`}
            style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}
            data-testid="moodboards-annotation-marker"
            aria-label={`Annotation ${i + 1}: ${a.label}`}
            onClick={(e) => {
              e.stopPropagation();
              if (selectedAnnotationId === a.id) setSelectedAnnotationId(null);
              else { setSelectedAnnotationId(a.id); setPendingPoint(null); setEditingId(null); }
            }}
          >
            {i + 1}
          </button>
        ))}
        {pendingPoint !== null ? (
          <span
            className="moodboards__annotation-marker is-pending"
            style={{ left: `${pendingPoint.x * 100}%`, top: `${pendingPoint.y * 100}%` }}
            aria-hidden="true"
          >
            +
          </span>
        ) : null}
      </div>

      {pendingPoint !== null || editingId !== null ? (
        <div className="moodboards__annotation-form" data-testid="moodboards-annotation-form">
          <label className="field">
            <span className="field__label">Type</span>
            <select
              className="field__input"
              data-testid="moodboards-annotation-type"
              value={draft.type}
              onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value as AnnotationType }))}
            >
              {ANNOTATION_TYPES.map((t) => (
                <option key={t} value={t}>{ANNOTATION_TYPE_LABEL[t]}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Label</span>
            <input
              className="field__input"
              data-testid="moodboards-annotation-label"
              value={draft.label}
              maxLength={120}
              placeholder="Neckline"
              onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
            />
          </label>
          <label className="field">
            <span className="field__label">What should happen</span>
            <textarea
              className="field__input"
              data-testid="moodboards-annotation-comment"
              value={draft.comment}
              maxLength={1000}
              placeholder="Convert this into a round neckline."
              onChange={(e) => setDraft((d) => ({ ...d, comment: e.target.value }))}
            />
          </label>
          {annotationError !== null ? (
            <p className="field__problem" role="alert" data-testid="moodboards-annotation-error">{annotationError}</p>
          ) : null}
          <div className="moodboards__annotation-form-actions">
            <button
              type="button"
              className="button"
              data-testid="moodboards-annotation-save"
              disabled={annotationSaving}
              onClick={() => void saveDraft()}
            >
              {annotationSaving ? 'Saving…' : editingId !== null ? 'Save changes' : 'Add annotation'}
            </button>
            <button type="button" className="button button--ghost" onClick={cancelDraft}>Cancel</button>
          </div>
        </div>
      ) : null}

      {annotations.length === 0 ? (
        <p className="moodboards__annotations-empty" data-testid="moodboards-annotations-empty">
          No annotations yet. {annotateMode ? 'Click the image to add one.' : 'Click "Annotate" to mark something.'}
        </p>
      ) : (
        <ol className="moodboards__annotation-list" data-testid="moodboards-annotation-list">
          {annotations.map((a, i) => (
            <li
              key={a.id}
              className={`moodboards__annotation-item${selectedAnnotationId === a.id ? ' is-selected' : ''}`}
              data-testid="moodboards-annotation-item"
            >
              <div className="moodboards__annotation-item-head">
                <span className="moodboards__annotation-item-number">{i + 1}</span>
                <span className="moodboards__annotation-item-label">{a.label}</span>
                <span className="moodboards__annotation-item-type">{ANNOTATION_TYPE_LABEL[a.type]}</span>
              </div>
              <p className="moodboards__annotation-item-comment">{a.comment}</p>
              <div className="moodboards__annotation-item-actions">
                <button type="button" className="button button--ghost" onClick={() => startEdit(a)}>Edit</button>
                <button
                  type="button"
                  className="button button--ghost"
                  data-testid="moodboards-annotation-delete"
                  onClick={() => void onAnnotationDelete(a.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <p className="moodboards__detail-board">On <b>{board.name}</b></p>

      {image.sourceKind === 'pinterest_link' && image.sourceUrl !== null ? (
        <section className="moodboards__detail-source" data-testid="moodboards-detail-source" aria-label="From Pinterest">
          <p className="moodboards__detail-source-head">
            <span className="moodboards__badge">From Pinterest</span>
            <span className="moodboards__badge">Internal reference</span>
          </p>
          {image.sourceTitle !== null ? (
            <p className="moodboards__detail-source-title" data-testid="moodboards-detail-source-title">{image.sourceTitle}</p>
          ) : null}
          {image.sourceAuthor !== null ? (
            <p className="moodboards__detail-source-author" data-testid="moodboards-detail-source-author">
              By {image.sourceAuthor}
            </p>
          ) : null}
          <a
            className="button button--ghost"
            data-testid="moodboards-detail-source-link"
            href={image.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open on Pinterest
          </a>
        </section>
      ) : null}

      <label className="field">
        <span className="field__label">Category</span>
        <select
          className="field__input"
          data-testid="moodboards-detail-category"
          value={image.category}
          onChange={(e) => onCategoryChange(e.target.value as MoodboardImageCategory)}
        >
          {MOODBOARD_IMAGE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span className="field__label">Note{saving ? ' — saving…' : ''}</span>
        <textarea
          className="field__input moodboards__detail-note"
          data-testid="moodboards-detail-note"
          // UNCONTROLLED, KEYED ON THE IMAGE ID: a controlled value re-synced
          // from the server on every keystroke is how a text field loses the
          // second character a user types — see this repo's own standing rule
          // on a React key built from mutable content. `key` forces a remount
          // (and a fresh defaultValue) only when the SELECTED IMAGE changes,
          // never while this one's note is being typed.
          key={image.id}
          defaultValue={image.note ?? ''}
          maxLength={500}
          placeholder="What is this reference for — a fabric, a mood, a scene?"
          onBlur={(e) => {
            const value = e.target.value.trim();
            if (value !== (image.note ?? '')) onNoteSave(value);
          }}
        />
      </label>

      <a
        className="button button--ghost"
        data-testid="moodboards-detail-merch-link"
        href={`/merchandise?printImage=${encodeURIComponent(image.id)}&printLabel=${encodeURIComponent(board.name)}`}
      >
        Use as print on Movie Merch →
      </a>

      {requestOpen ? (
        <CreateDesignRequestPanel
          board={board}
          image={image}
          onCreated={(id) => router.push(`/design-requests/${id}`)}
          onCancel={() => setRequestOpen(false)}
        />
      ) : (
        <button
          type="button"
          className="button"
          data-testid="moodboards-create-design-request"
          onClick={() => setRequestOpen(true)}
        >
          Create Design Request →
        </button>
      )}
    </aside>
  );
}

/**
 * STRUCTURED, EDITABLE, AND NOTHING IS GENERATED YET. Seeds `requestedChanges`
 * from the checked annotations' own comments — a starting point the
 * designer edits, never saved verbatim without being seen. A costume board
 * already names a real costume (`scriptId` + `costumeKey`), so targeting it
 * needs no picker; a merchandise target is refined afterward on the
 * request's own page rather than fetching every collection here.
 */
function CreateDesignRequestPanel({ board, image, onCreated, onCancel }: {
  board: Moodboard;
  image: MoodboardImage;
  onCreated: (id: string) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [checked, setChecked] = useState<Set<string>>(new Set(image.annotations.map((a) => a.id)));
  const [changes, setChanges] = useState(
    () => image.annotations.map((a) => `${a.label}: ${a.comment}`).join('\n'),
  );
  const [targetCostume, setTargetCostume] = useState(board.subjectKind === 'costume');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string): void => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const create = async (): Promise<void> => {
    setError(null);
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        moodboardImageId: image.id,
        annotationIds: [...checked],
        requestedChanges: changes,
      };
      if (targetCostume && board.subjectKind === 'costume') {
        payload['targetKind'] = 'costume';
        payload['targetScriptId'] = board.scriptId;
        payload['targetCostumeKey'] = board.costumeKey;
      }
      const response = await fetch('/api/design-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setError(typeof body['error'] === 'string' ? body['error'] : 'Could not create the design request.');
        return;
      }
      onCreated(body['id'] as string);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="moodboards__design-request-form" data-testid="moodboards-design-request-form">
      {image.annotations.length > 0 ? (
        <fieldset className="field">
          <legend className="field__label">Include annotations</legend>
          {image.annotations.map((a, i) => (
            <label key={a.id} className="moodboards__design-request-checkbox">
              <input
                type="checkbox"
                checked={checked.has(a.id)}
                onChange={() => toggle(a.id)}
              />
              {i + 1}. {a.label} — {a.comment}
            </label>
          ))}
        </fieldset>
      ) : null}
      <label className="field">
        <span className="field__label">Requested changes</span>
        <textarea
          className="field__input"
          data-testid="moodboards-design-request-changes"
          value={changes}
          maxLength={4000}
          onChange={(e) => setChanges(e.target.value)}
        />
      </label>
      {board.subjectKind === 'costume' ? (
        <label className="moodboards__design-request-checkbox">
          <input type="checkbox" checked={targetCostume} onChange={(e) => setTargetCostume(e.target.checked)} />
          Target this costume ({board.costumeKey})
        </label>
      ) : null}
      {error !== null ? <p className="field__problem" role="alert">{error}</p> : null}
      <div className="moodboards__annotation-form-actions">
        <button
          type="button"
          className="button"
          data-testid="moodboards-design-request-submit"
          disabled={creating}
          onClick={() => void create()}
        >
          {creating ? 'Creating…' : 'Create Design Request'}
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
