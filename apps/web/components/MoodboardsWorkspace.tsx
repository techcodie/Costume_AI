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
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  newIdempotencyKey, sha256, MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL,
  type Moodboard, type MoodboardCapabilities, type MoodboardImage,
  type MoodboardImageCategory, type MoodboardListResponse,
} from '../lib/api';
import { SectionHead } from './SectionHead';
import { PinterestLinkImport, type DropRequest } from './PinterestLinkImport';
import { CreateDesignRequestPanel } from './CreateDesignRequestPanel';
import { MoodboardStudio } from './MoodboardStudio';
import { PinterestLinks } from './PinterestLinks';
import { ReferencePictures } from './ReferencePictures';
import { StockSearch } from './StockSearch';
import { RefreshingImage } from './studio/RefreshingImage';
import { ordered, TYPE_LABEL } from './studio/pins';
import { CommentsPanel, useMembers, useThreads } from './studio/Comments';
import { hrefFor } from '../lib/entities';
import { useFeatures } from '../lib/features';
import { BoardGenerations } from './BoardGenerations';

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
  { initial, projectTitle = null }: {
    initial: MoodboardListResponse | null;
    /** The production the boards are for, named in preview36's "Moodboard Studio" line. Absent: the line names none. */
    projectTitle?: string | null;
  },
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
  const categoryFilter = useMemo<CategoryFilter>(() => {
    const raw = searchParams.get('category');
    return raw !== null && isMoodboardImageCategory(raw) ? raw : 'all';
  }, [searchParams]);
  const categoryTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  /**
   * A replace, never a push — a filter change is not a new place to go Back
   * to; it is the same place, refined. Pushing would mean every click adds a
   * Back-button stop, and clicking through several categories would turn Back
   * into a slow unwind of filter history instead of leaving the page.
   *
   * THROUGH THE HISTORY API, NOT `router.replace`. `?category=`, `?view=` and
   * `?studio=` are this screen's own state; the server page never reads them.
   * `router.replace` re-rendered the whole page on the server for each one,
   * and in the teacher's frame that navigation intermittently never committed:
   * Customize did nothing, and Escape left the studio open (seen in the e2e
   * run of 2 December 2026, with the server's answer complete in 51 ms). Next
   * keeps `useSearchParams` in step with `history.replaceState`, so the URL is
   * still the one source of truth, a reload still reopens the same view, and
   * there is no server round trip to lose.
   */
  const replaceQuery = useCallback((params: URLSearchParams): void => {
    const qs = params.toString();
    window.history.replaceState(null, '', qs === '' ? '/moodboards' : `/moodboards?${qs}`);
  }, []);
  const selectCategory = useCallback((next: CategoryFilter): void => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'all') params.delete('category'); else params.set('category', next);
    replaceQuery(params);
  }, [searchParams, replaceQuery]);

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
  const [imageService, setImageService] = useState<NonNullable<MoodboardListResponse['imageService']> | null>(initial?.imageService ?? null);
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
  // A delete that takes more with it asks first; the dialog names what goes.
  const [confirmDelete, setConfirmDelete] = useState<{
    boardId: string; imageId: string; impact: { pins: number; versions: number; threads: number; backView: boolean };
  } | null>(null);

  /**
   * `?studio=<imageId>` — the Customize studio is part of the URL, so a reload
   * reopens it. Derived from the URL on every render, like `?category=`.
   */
  const studioImageId = searchParams.get('studio');
  /* Update 5, Prompt 15b: `?board=<id>`, the board a chip or a rail opened — scrolled to once it is on the page. */
  const openBoard = searchParams.get('board');
  useEffect(() => {
    if (openBoard === null) return;
    document.getElementById(`board-${openBoard}`)?.scrollIntoView({ block: 'start' });
  }, [openBoard]);
  // THE PAGE'S SECTIONS, in the URL like everything else here. Coming back from
  // Pinterest (`?pinterest=connected|failed`) opens the Pinterest tab.
  const pinterestOutcome = searchParams.get('pinterest');
  const rawView = searchParams.get('view');
  const view: 'boards' | 'pinterest' | 'stock' = rawView === 'pinterest' || rawView === 'stock' ? rawView
    : pinterestOutcome !== null ? 'pinterest' : 'boards';
  const setView = useCallback((next: 'boards' | 'pinterest' | 'stock'): void => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('pinterest');
    if (next === 'boards') params.delete('view'); else params.set('view', next);
    replaceQuery(params);
  }, [searchParams, replaceQuery]);
  const setStudio = useCallback((imageId: string | null): void => {
    const params = new URLSearchParams(searchParams.toString());
    if (imageId === null) params.delete('studio'); else params.set('studio', imageId);
    replaceQuery(params);
  }, [searchParams, replaceQuery]);

  const refresh = useCallback(async () => {
    const response = await fetch('/api/moodboards');
    if (!response.ok) return;
    const body = await response.json() as MoodboardListResponse;
    setMoodboards(body.moodboards);
    setOrphanedCount(body.orphanedCount);
    setImageService(body.imageService ?? null);
  }, []);

  // 0234: the switches, read once for every board's "Generate images from my notes".
  const features = useFeatures();
  const onBoardGenerated = useCallback(() => { void refresh(); }, [refresh]);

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

  /**
   * Straight delete when nothing goes with the image; otherwise a confirmation
   * naming what goes, with counts read from the API (pins, the back view, AI
   * versions, comment threads) — never estimated here.
   */
  const requestRemove = async (board: Moodboard, image: MoodboardImage): Promise<void> => {
    const response = await fetch(`/api/moodboards/${board.id}/images/${image.id}/delete-impact`);
    if (!response.ok) {
      setUploadFailures((p) => ({ ...p, [board.id]: { code: 'UNKNOWN', message: 'Could not check what deleting this picture would remove. Try again.' } }));
      return;
    }
    const impact = await response.json() as { pins: number; versions: number; threads: number; backView: boolean };
    if (impact.pins === 0 && impact.versions === 0 && impact.threads === 0 && !impact.backView) {
      void removeImage(board.id, image.id);
      return;
    }
    setConfirmDelete({ boardId: board.id, imageId: image.id, impact });
  };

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

  const upload = useCallback(async (boardId: string, file: File): Promise<string | null> => {
    setUploadFailures((prev) => { const next = { ...prev }; delete next[boardId]; return next; });

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setUploadFailures((p) => ({ ...p, [boardId]: { code: 'WRONG_TYPE', message: UPLOAD_REMEDY.WRONG_TYPE } }));
      return null;
    }
    if (file.size > MAX_BYTES) {
      setUploadFailures((p) => ({ ...p, [boardId]: { code: 'TOO_LARGE', message: UPLOAD_REMEDY.TOO_LARGE } }));
      return null;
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
      return null;
    }
    // ONLY THE URL IS USED. The response also carries storageKey; it is never
    // sent onward — see the file header.
    const { url } = await presigned.json() as { url: string };

    const put = await fetch(url, { method: 'PUT', body: file });
    if (!put.ok) {
      setUploadFailures((p) => ({ ...p, [boardId]: { code: 'UPLOAD_FAILED', message: UPLOAD_REMEDY.UPLOAD_FAILED } }));
      return null;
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
      return null;
    }
    const created = await readJson(added);
    await refresh();
    return typeof created['id'] === 'string' ? created['id'] : null;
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
        return {
          ...board, images, imagesTotal: images.length, imagesAvailable: images.filter((img) => img.available).length,
          backViewCount: images.filter((img) => img.backOfImageId !== null).length,
        };
      })
      .filter((board) => board.images.length > 0);
  }, [moodboards, categoryFilter]);

  /* preview36's "Moodboard Studio" line: the pins across the boards, counted from what is kept. Its heading is not
     drawn: the head line above already names the page (the client, 20 December 2026). */
  const pins = moodboards.reduce((n, b) => n + b.imagesTotal, 0);
  return (
    // 0227 · sir's reference pictures: the consent form, the watermark and saving turned off. Never over the
    // Pinterest view: Pinterest's rules forbid marking a pin.
    <ReferencePictures mark={view === 'pinterest' ? 'none' : 'page'}>
    <div className="moodboards" data-testid="moodboards-page" data-hydrated={hydrated ? 'true' : 'false'}>
      <SectionHead testid="moodboards-head"
        line={`${projectTitle === null ? 'Curated references' : `Curated references for ${projectTitle}`} — ${pins} pin${pins === 1 ? '' : 's'} across ${moodboards.length} board${moodboards.length === 1 ? '' : 's'}.`}
        aside={view === 'boards' ? <a className="button button--sm" href="#moodboards-new-board" data-testid="moodboards-head-new">+ New Board</a> : undefined} />
      <nav className="moodboards__views" aria-label="Moodboards sections">
        {([['boards', 'Boards'], ['pinterest', 'Pinterest'], ['stock', 'Stock photos']] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={view === key ? 'page' : undefined}
            className={`button button--ghost${view === key ? ' is-active' : ''}`}
            data-testid={`moodboards-view-${key}`}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
        {/* Design Requests is Mood board's tab (navigation as preview36), in this one row: a second row above it
            selected "Boards" too (the client, 20 December 2026). */}
        <Link className="button button--ghost" href="/design-requests" data-testid="mood-tab-requests">Design requests</Link>
      </nav>

      {view === 'pinterest' ? (
        // 0227 · Pinterest shown by Pinterest's own embed: no app, no sign-in, nothing copied.
        <PinterestLinks board={null} canEdit title="Your Pinterest"
          intro="Paste the link of a Pinterest board, a profile or a single pin. Pinterest shows it here, live, exactly as it is on Pinterest." />
      ) : null}

      {view === 'stock' ? (
        <StockSearch available={capabilities?.stockSearch === true} boards={moodboards} onAdded={refresh} />
      ) : null}

      {view === 'boards' ? (<>
      <form className="moodboards__create" id="moodboards-new-board" data-testid="moodboards-create" onSubmit={createBoard}>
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
            A moodboard is pictures your team adds for a character or a costume: uploads,
            Pinterest links and stock photos, each added by a person and never synced. Name
            one above and choose a character to begin.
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
                  id={`board-${board.id}`}
                  className={`moodboards__board${openBoard === board.id ? ' is-open' : ''}`}
                  data-testid="moodboards-board"
                  /* Update 5, Prompt 15b: the board a link opened (`?board=`), by its id. */
                  data-board={board.id}
                  data-open={openBoard === board.id ? 'true' : undefined}
                  /*
                   * THE STORED NAME, AS AN ATTRIBUTE, BECAUSE THE VISIBLE ONE
                   * IS AN INPUT VALUE.
                   *
                   * The name is rendered into an editable field, so it is not
                   * text content and nothing that matches on text can find it —
                   * a test filtering the board by its name got zero every time,
                   * while the board sat on the page with the right name in it.
                   *
                   * This is the SERVER's name, re-rendered when a rename is
                   * saved, so matching on it asserts what was stored rather
                   * than what somebody typed into an uncontrolled input.
                   */
                  data-board-name={board.name}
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
                          {board.backViewCount > 0
                            ? `, ${board.backViewCount} of them ${board.backViewCount === 1 ? 'a back view' : 'back views'}`
                            : ''}
                        </p>
                        <div className="moodboards__image-grid">
                          {/* A back view is folded into its front's card. */}
                          {board.images.filter((image) => image.backOfImageId === null).map((image) => {
                            const backView = board.images.find((b) => b.backOfImageId === image.id);
                            return (
                            <div key={image.id} className="moodboards__image-cell">
                            <button
                              key={image.id}
                              type="button"
                              className="moodboards__image"
                              data-testid="moodboards-image"
                              data-image-id={image.id}
                              data-has-back={backView !== undefined}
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
                                image.sourceKind === 'pinterest_link' ? ', Pinterest, Internal reference' : ''}${
                                backView !== undefined ? ', Front + back' : ''}${
                                (image.unreadComments ?? 0) + (backView?.unreadComments ?? 0) > 0
                                  ? `, ${(image.unreadComments ?? 0) + (backView?.unreadComments ?? 0)} unread` : ''}`}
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
                              {(image.unreadComments ?? 0) + (backView?.unreadComments ?? 0) > 0 ? (
                                <span className="moodboards__badge moodboards__badge--unread" data-testid="moodboards-badge-unread">
                                  {(image.unreadComments ?? 0) + (backView?.unreadComments ?? 0)} unread
                                </span>
                              ) : null}
                              {image.sourceKind === 'pinterest_link' || backView !== undefined ? (
                                <span className="moodboards__image-sources">
                                  {image.sourceKind === 'pinterest_link' ? (
                                    <>
                                      <span className="moodboards__badge" title="Pinterest" data-testid="moodboards-badge-pinterest">Pinterest</span>
                                      <span className="moodboards__badge" title="Internal reference" data-testid="moodboards-badge-internal">Internal reference</span>
                                    </>
                                  ) : null}
                                  {backView !== undefined ? (
                                    <span className="moodboards__badge" title="Front + back" data-testid="moodboards-badge-front-back">Front + back</span>
                                  ) : null}
                                </span>
                              ) : null}
                              <span
                                role="button"
                                tabIndex={0}
                                className="moodboards__image-remove"
                                data-testid="moodboards-image-remove"
                                aria-label={`Remove this reference image from ${board.name}`}
                                onClick={(e) => { e.stopPropagation(); void requestRemove(board, image); }}
                                onKeyDown={(e) => {
                                  if (e.key !== 'Enter' && e.key !== ' ') return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void requestRemove(board, image);
                                }}
                              >
                                ×
                              </span>
                            </button>
                            {image.sourceKind === 'stock' && image.sourceAuthor !== null ? (
                              <p className="moodboards__credit" data-testid="moodboards-stock-credit">Photo by {image.sourceAuthor} on Pexels</p>
                            ) : null}
                            <button
                              type="button"
                              className="moodboards__image-customize"
                              data-testid="moodboards-image-customize"
                              aria-label={`Customize this reference image on ${board.name}`}
                              onClick={() => setStudio(image.id)}
                            >
                              Customize
                            </button>
                            {confirmDelete?.imageId === image.id ? (
                              <DeleteConfirm
                                impact={confirmDelete.impact}
                                onConfirm={() => { setConfirmDelete(null); void removeImage(board.id, image.id); }}
                                onCancel={() => setConfirmDelete(null)}
                              />
                            ) : null}
                            </div>
                            );
                          })}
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

                  {/* 0234: sir's "remarks become a prompt, and the prompt gives images" — apart from the uploads above. */}
                  <BoardGenerations
                    boardId={board.id}
                    generated={board.generated ?? []}
                    generatedTotal={board.generatedTotal ?? 0}
                    features={features}
                    imageService={imageService}
                    onGenerated={onBoardGenerated}
                  />
                </article>
              );
            })}
          </div>
          )}
        </>
      )}

      </>) : null}

      {(() => {
        if (studioImageId === null) return null;
        const board = moodboards.find((b) => b.images.some((i) => i.id === studioImageId));
        const named = board?.images.find((i) => i.id === studioImageId);
        if (board === undefined || named === undefined) return null;
        // Opened from a back view, the studio still shows the pair from the front.
        const front = named.backOfImageId === null ? named : board.images.find((i) => i.id === named.backOfImageId) ?? named;
        const back = board.images.find((i) => i.backOfImageId === front.id) ?? null;
        const candidates = board.images.filter((i) => i.backOfImageId === null && i.id !== front.id
          && !board.images.some((b) => b.backOfImageId === i.id));
        return (
          <MoodboardStudio
            key={front.id}
            board={board}
            front={front}
            back={back}
            candidates={candidates}
            // Re-read on close: unread badges change once comments are opened.
            onClose={() => { setStudio(null); void refresh(); }}
            refresh={refresh}
            upload={(file) => upload(board.id, file)}
          />
        );
      })()}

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
            onCustomize={() => { setSelected(null); setStudio(image.id); }}
            onExpired={refresh}
          />
        );
      })()}
    </div>
    </ReferencePictures>
  );
}

/**
 * THE SELECTED REFERENCE. A larger view, its pins (read-only here — pins are
 * placed and edited in the Customize studio), category and note, the
 * Moodboard <-> Merchandise link, and "Create Design Request".
 */
function DetailPanel({
  board, image, saving, onClose, onCategoryChange, onNoteSave, onCustomize, onExpired,
}: {
  board: Moodboard;
  image: MoodboardImage;
  saving: boolean;
  onClose: () => void;
  onCategoryChange: (category: MoodboardImageCategory) => void;
  onNoteSave: (note: string) => void;
  onCustomize: () => void;
  onExpired: () => Promise<void>;
}): React.ReactElement {
  const router = useRouter();
  const [requestOpen, setRequestOpen] = useState(false);
  useEffect(() => { setRequestOpen(false); }, [image.id]);
  const annotations = ordered(image.annotations);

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

      <div className="moodboards__detail-image" data-testid="moodboards-detail-image-stage">
        {image.available && image.url !== null ? (
          <RefreshingImage src={image.url} alt={`Reference image on ${board.name}`} onExpired={onExpired} />
        ) : (
          <div className="moodboards__image-missing" role="img" aria-label="This image is no longer in storage">
            missing from storage
          </div>
        )}
        {annotations.map((a, i) => (
          <span
            key={a.id}
            className="moodboards__annotation-marker"
            style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}
            data-testid="moodboards-annotation-marker"
            data-annotation-id={a.id}
            aria-hidden="true"
          >
            {i + 1}
          </span>
        ))}
      </div>

      {image.sourceKind === 'stock' && image.sourceUrl !== null ? (
        <section className="moodboards__detail-source" data-testid="moodboards-detail-stock" aria-label="Stock photo">
          <p className="moodboards__detail-source-author">
            Photo by{' '}
            {image.sourceAuthorUrl != null
              ? <a href={image.sourceAuthorUrl} target="_blank" rel="noopener noreferrer">{image.sourceAuthor}</a>
              : image.sourceAuthor}{' '}
            on <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer">Pexels</a>
          </p>
          {image.sourceTitle !== null ? <p className="moodboards__detail-source-title">{image.sourceTitle}</p> : null}
        </section>
      ) : null}

      <button type="button" className="button" data-testid="moodboards-detail-customize" onClick={onCustomize}>
        Customize
      </button>

      <DetailComments boardId={board.id} imageId={image.id} />

      {annotations.length === 0 ? (
        <p className="moodboards__annotations-empty" data-testid="moodboards-annotations-empty">
          No pins yet. Open Customize to mark what should change.
        </p>
      ) : (
        <ol className="moodboards__annotation-list" data-testid="moodboards-annotation-list">
          {annotations.map((a, i) => (
            <li key={a.id} className="moodboards__annotation-item" data-testid="moodboards-annotation-item" data-annotation-id={a.id}>
              <div className="moodboards__annotation-item-head">
                <span className="moodboards__annotation-item-number">{i + 1}</span>
                <span className="moodboards__annotation-item-label">{a.label}</span>
                <span className="moodboards__annotation-item-type">{TYPE_LABEL[a.type]}</span>
              </div>
              <p className="moodboards__annotation-item-comment">{a.comment}</p>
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
          onCreated={(id) => router.push(hrefFor('design-request', id))}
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
 * A DELETE THAT TAKES MORE WITH IT, said before it happens. Every count is
 * what the API counted: pins (on the picture and its back view), the back
 * view, AI versions and comment threads.
 */
function DeleteConfirm({ impact, onConfirm, onCancel }: {
  impact: { pins: number; versions: number; threads: number; backView: boolean };
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactElement {
  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const parts = [
    impact.pins > 0 ? plural(impact.pins, 'pin', 'pins') : null,
    impact.backView ? 'its back view' : null,
    impact.versions > 0 ? plural(impact.versions, 'AI version', 'AI versions') : null,
    impact.threads > 0 ? plural(impact.threads, 'comment thread', 'comment threads') : null,
  ].filter((p): p is string => p !== null);
  const joined = parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  const sentence = joined.charAt(0).toUpperCase() + joined.slice(1);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { confirmRef.current?.focus(); }, []);
  return (
    <div className="moodboards__confirm" role="alertdialog" aria-modal="false" aria-label="Delete this picture?" data-testid="moodboards-delete-confirm">
      <p data-testid="moodboards-delete-confirm-text">
        Delete this picture? {sentence} will be deleted with it.
      </p>
      <div className="moodboards__annotation-form-actions">
        <button ref={confirmRef} type="button" className="button" data-testid="moodboards-delete-confirm-yes" onClick={onConfirm}>Delete</button>
        <button type="button" className="button button--ghost" data-testid="moodboards-delete-confirm-no" onClick={onCancel}>Keep it</button>
      </div>
    </div>
  );
}

/** The detail panel's comments: the same panel as the studio's, on the image as a whole. */
function DetailComments({ boardId, imageId }: { boardId: string; imageId: string }): React.ReactElement {
  const threads = useThreads(boardId, imageId, true);
  const members = useMembers();
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <section className="moodboards__detail-comments" data-testid="moodboards-detail-comments" aria-label="Comments">
      <h3 className="moodboards__detail-eyebrow">
        Comments{threads.data !== null ? ` · ${threads.data.openCount} open` : ''}
        {threads.data !== null && threads.data.unreadCount > 0 ? ` · ${threads.data.unreadCount} unread` : ''}
      </h3>
      <CommentsPanel
        boardId={boardId}
        data={threads.data}
        failed={threads.failed}
        reload={threads.reload}
        members={members}
        newAnchor={null}
        onAnchorUsed={() => {}}
        selectedThreadId={selected}
        onSelectThread={setSelected}
        startOptions={[{ kind: 'image', imageId, label: 'the image' }]}
      />
    </section>
  );
}
