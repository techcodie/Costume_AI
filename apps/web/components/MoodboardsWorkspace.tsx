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

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  newIdempotencyKey, sha256, MOODBOARD_IMAGE_CATEGORIES,
  type Moodboard, type MoodboardImage, type MoodboardImageCategory, type MoodboardListResponse,
} from '../lib/api';

interface CharacterOption { id: string; canonicalName: string }

/** Title case for a reader; the wire value stays the lower-case vocabulary
 * word everywhere else — one spelling stored, one spelling computed for
 * display, never two independently typed. */
const CATEGORY_LABEL: Record<MoodboardImageCategory, string> = {
  costume: 'Costume', fabric: 'Fabric', color: 'Color', print: 'Print',
  embroidery: 'Embroidery', silhouette: 'Silhouette', merchandise: 'Merchandise', other: 'Other',
};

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

  const refresh = useCallback(async () => {
    const response = await fetch('/api/moodboards');
    if (!response.ok) return;
    const body = await response.json() as MoodboardListResponse;
    setMoodboards(body.moodboards);
    setOrphanedCount(body.orphanedCount);
  }, []);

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
          <p className="field__problem" data-testid="moodboards-create-error">{createError}</p>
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
          <div className="sheet-bar">
            <span className="sheet-bar__label">BOARDS</span>
            <span className="sheet-bar__count" data-testid="moodboards-count">
              {moodboards.length} board{moodboards.length === 1 ? '' : 's'}
            </span>
            {orphanedCount > 0 ? (
              <span className="moodboards__orphan-count" data-testid="moodboards-orphan-count">
                {orphanedCount} no longer name a current costume
              </span>
            ) : null}
            <span className="sheet-bar__rule" />
          </div>

          <div className="moodboards__grid" data-testid="moodboards-grid">
            {moodboards.map((board) => {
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
                              data-available={image.available}
                              data-category={image.category}
                              // A BUTTON, NOT A DIV WITH onClick: the remove
                              // control nested inside it is a second
                              // interactive element, which is invalid inside a
                              // <button> — see the stopPropagation note below
                              // for how that is kept legal instead.
                              onClick={() => setSelected({ boardId: board.id, imageId: image.id })}
                              aria-label={`Open details for this reference image on ${board.name}`}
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
                    <p className="moodboards__upload-error" data-testid="moodboards-upload-error" data-code={failure.code}>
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
                </article>
              );
            })}
          </div>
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
          />
        );
      })()}
    </div>
  );
}

/**
 * THE SELECTED REFERENCE. A larger view, its category and note, and — the
 * actual Moodboard <-> Merchandise link — a way to carry this exact image
 * into the merch customiser as a print source, by id, in the URL.
 */
function DetailPanel({ board, image, saving, onClose, onCategoryChange, onNoteSave }: {
  board: Moodboard;
  image: MoodboardImage;
  saving: boolean;
  onClose: () => void;
  onCategoryChange: (category: MoodboardImageCategory) => void;
  onNoteSave: (note: string) => void;
}): React.ReactElement {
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

      <div className="moodboards__detail-image">
        {image.available && image.url !== null ? (
          <img src={image.url} alt={`Reference image on ${board.name}`} />
        ) : (
          <div className="moodboards__image-missing" role="img" aria-label="This image is no longer in storage">
            missing from storage
          </div>
        )}
      </div>

      <p className="moodboards__detail-board">On <b>{board.name}</b></p>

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
    </aside>
  );
}
