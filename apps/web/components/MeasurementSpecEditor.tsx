/**
 * The garment measurement specification editor — ONE workspace: a
 * three-view measurement canvas and its POM/grading table, kept in sync.
 *
 * ── THE WORKFLOW, AND WHY THE FORM IS GONE ──
 *
 * A POM used to start life as a typed name and a typed base value. It now
 * starts as two clicks: arm "+ Measure", click a first point on any of the
 * front/side/back panels, click a second on that same panel, and the row
 * appears with a value already calculated from the sketch's scale — naming
 * happens after, in the table, because that is the order the real workflow
 * happens in. There is no longer an "Add POM" form; there is a canvas and a
 * table showing the same POMs from two angles.
 *
 * ── ONE HOOK INSTANCE PER EDITABLE FIELD, NOT PER ROW ──
 *
 * `useAutosave` is called once per header block, once per POM row (for its
 * name/base/grade/tolerance/notes), and once per POM×size CELL — each as its
 * own component instance (`PomRow`, `PomCell`) rather than in a loop inside
 * one component. A variable number of sibling component instances is fine in
 * React; a variable number of hook calls inside ONE component instance is
 * not, and a size range that grows or shrinks would trip exactly that.
 *
 * ── SKETCH ↔ TABLE IS ONE PIECE OF STATE, NOT TWO SYNCHRONISED ONES ──
 *
 * `selectedPomId` lives here, once, and is handed to both the canvas (to
 * highlight a line, on whichever of the three panels it belongs to) and the
 * table (to highlight a row). Clicking either side sets the same value —
 * there is nothing to keep "in sync" because there was only ever one thing.
 *
 * ── CALCULATED VS OVERRIDDEN IS ALWAYS VISIBLE, NEVER JUST STORED ──
 *
 * A cell whose value came from grading and a cell someone typed over look
 * different (`.is-override`) and behave differently (the override gets a
 * reset control the calculated cell does not need).
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  sha256,
  type Character, type MeasurementCategory, type MeasurementSpecificationDetail, type PomCellValue,
  type PomDefinition, type SketchView, type SpecificationPom,
} from '../lib/api';
import { MeasurementCanvas, type PendingStart } from './MeasurementCanvas';
import { PomPicker } from './PomPicker';
import { fromInput, toDisplay, unitLabel, type MeasurementUnit } from '../lib/units';
import { useAutosave, type SaveState } from '../lib/use-autosave';

const VIEWS: readonly SketchView[] = ['front', 'side', 'back'];
const ADDED_MESSAGE_MS = 2200;

/** Which PATCH field and which response field belong to a view — the one
 * place that pairing is spelled out, so the upload handler and the image
 * lookup below can never disagree about it. */
const IMAGE_KEY_FIELD: Record<SketchView, string> = {
  front: 'frontImageKey', side: 'sideImageKey', back: 'backImageKey',
};

function imageUrlForView(spec: MeasurementSpecificationDetail, view: SketchView): string | null {
  if (view === 'front') return spec.frontImageUrl;
  if (view === 'side') return spec.sideImageUrl;
  return spec.backImageUrl;
}

/**
 * A garment category's usual grid scale — a UI suggestion only, never
 * persisted as part of `measurement_categories`. The one example the
 * reference workflow gives (Jackets & Coats → 10cm) already matches the
 * database's own default, so this table is small on purpose: it exists to
 * SURFACE that default with the right label, not to replace it with a real
 * per-category setting nobody asked to store yet.
 */
const CATEGORY_DEFAULT_SCALE_CM: Record<string, number> = {
  'jackets & coats': 10, 'jackets and coats': 10, jackets: 10, coats: 10, outerwear: 10,
  tops: 8, shirts: 8, blouses: 8, knitwear: 8,
  dresses: 8, skirts: 8,
  trousers: 10, pants: 10, denim: 10,
};
function defaultScaleForCategory(categoryName: string | null): number {
  if (categoryName === null) return 10;
  return CATEGORY_DEFAULT_SCALE_CM[categoryName.trim().toLowerCase()] ?? 10;
}

async function json<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'save failed');
  return body as T;
}

/** Stable, human-readable, and safe as a DOM key even for a POM with no
 * marker labels yet — falls back to its id rather than the nullable code
 * that used to disambiguate rows before naming was optional. */
function rowKey(pom: SpecificationPom): string {
  return pom.startLabel !== null && pom.endLabel !== null
    ? `${pom.startLabel}${pom.endLabel}` : pom.id.slice(0, 8);
}

/** "+2", "-1" — never a bare "2" that leaves which direction a size grades
 * ambiguous. Safe to round-trip: `Number("+2")` parses fine, so this only
 * ever affects what re-syncs INTO the field, never what `fromInput` reads
 * back out of it. */
function formatSigned(numText: string): string {
  if (numText === '') return numText;
  const n = Number(numText);
  if (!Number.isFinite(n) || n <= 0) return numText;
  return `+${numText}`;
}

function StatusBadge({ state }: { state: SaveState }): React.ReactElement | null {
  if (state === 'idle') return null;
  const label = state === 'dirty' ? 'Unsaved changes'
    : state === 'saving' ? 'Saving…'
      : state === 'saved' ? 'Saved'
        : 'Save failed';
  return (
    <span className={`measure__status${state === 'error' ? ' is-bad' : state === 'saved' ? ' is-good' : ''}`}>
      {label}
    </span>
  );
}

export function MeasurementSpecEditor({
  initial, categories, poms, characters,
}: {
  initial: MeasurementSpecificationDetail;
  categories: MeasurementCategory[];
  poms: PomDefinition[];
  characters: Character[];
}): React.ReactElement {
  const router = useRouter();
  const [spec, setSpec] = useState(initial);
  const [unit, setUnit] = useState<MeasurementUnit>(initial.preferredUnit);
  const [newSize, setNewSize] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedPomId, setSelectedPomId] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [pendingStart, setPendingStart] = useState<PendingStart | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);
  const [gridVisible, setGridVisible] = useState(true);
  const [openPopover, setOpenPopover] = useState<'guide' | 'howto' | null>(null);
  const [uploadBusy, setUploadBusy] = useState<SketchView | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const frontFileInput = useRef<HTMLInputElement>(null);
  const sideFileInput = useRef<HTMLInputElement>(null);
  const backFileInput = useRef<HTMLInputElement>(null);
  const addedTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const header = useAutosave<MeasurementSpecificationDetail>();
  const range = useAutosave<MeasurementSpecificationDetail>();

  useEffect(() => () => {
    if (addedTimeout.current !== null) clearTimeout(addedTimeout.current);
  }, []);

  const fileInputFor = useCallback((view: SketchView): React.RefObject<HTMLInputElement | null> => {
    if (view === 'front') return frontFileInput;
    if (view === 'side') return sideFileInput;
    return backFileInput;
  }, []);

  const flashAdded = useCallback(() => {
    setJustAdded(true);
    if (addedTimeout.current !== null) clearTimeout(addedTimeout.current);
    addedTimeout.current = setTimeout(() => setJustAdded(false), ADDED_MESSAGE_MS);
  }, []);

  const saveHeader = useCallback((patch: Record<string, unknown>) => {
    header.trigger(
      () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH', body: JSON.stringify(patch),
      }),
      (result) => setSpec(result),
    );
  }, [header, spec.id]);

  const saveRange = useCallback((sizeLabels: string[], baseSizeLabel: string) => {
    range.triggerNow(
      () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH', body: JSON.stringify({ sizeLabels, baseSizeLabel }),
      }),
      (result) => setSpec(result),
    );
  }, [range, spec.id]);

  const addSize = useCallback(() => {
    const label = newSize.trim();
    if (label === '' || spec.sizeLabels.includes(label)) return;
    setNewSize('');
    saveRange([...spec.sizeLabels, label], spec.baseSizeLabel);
  }, [newSize, spec.sizeLabels, spec.baseSizeLabel, saveRange]);

  const removeSize = useCallback((label: string) => {
    if (label === spec.baseSizeLabel || spec.sizeLabels.length <= 1) return;
    saveRange(spec.sizeLabels.filter((s) => s !== label), spec.baseSizeLabel);
  }, [spec.sizeLabels, spec.baseSizeLabel, saveRange]);

  const setBase = useCallback((label: string) => {
    if (label === spec.baseSizeLabel) return;
    saveRange(spec.sizeLabels, label);
  }, [spec.sizeLabels, spec.baseSizeLabel, saveRange]);

  const replacePom = useCallback((updated: SpecificationPom) => {
    setSpec((current) => ({
      ...current, poms: current.poms.map((p) => (p.id === updated.id ? updated : p)),
    }));
  }, []);

  /**
   * Deleting closes the marker-label gap: the API re-sequences every
   * surviving sketch measurement ACROSS ALL THREE VIEWS ("A-B, C-D, E-F"
   * never shows a hole where a deleted "C-D" used to be, no matter which
   * panel each pair was clicked on), so removing one row locally and leaving
   * the rest as-is would show stale labels for every measurement after it. A
   * fresh read is simpler and safer than trying to replicate the relabelling
   * arithmetic twice.
   */
  const removePom = useCallback(async (pomId: string) => {
    await fetch(`/api/measurement-specs/${spec.id}/poms/${pomId}`, { method: 'DELETE' });
    const refreshed = await json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
      method: 'GET',
    });
    setSpec(refreshed);
    setSelectedPomId((current) => (current === pomId ? null : current));
  }, [spec.id]);

  /**
   * The two-click state machine, now spanning three panels instead of one.
   * A first click on ANY armed panel records a pending point tagged with
   * WHICH panel it was on (rendered by MeasurementCanvas as a "?" marker on
   * that panel only); the second click must land on that SAME panel to
   * complete the measurement — a POM's two points share one `view`, so
   * clicking a different panel instead restarts the pending point there
   * rather than drawing a line across two coordinate spaces. No form in
   * between, no name required yet: the row this returns has
   * `pomDefinitionId: null`, which is what makes the table's name cell start
   * as "name this measurement" rather than blank.
   */
  const handleCanvasClick = useCallback((view: SketchView, x: number, y: number) => {
    if (pendingStart === null || pendingStart.view !== view) {
      setPendingStart({ view, x, y });
      return;
    }
    const start = pendingStart;
    setPendingStart(null);
    setCreateError(null);
    json<SpecificationPom>(`/api/measurement-specs/${spec.id}/poms`, {
      method: 'POST',
      body: JSON.stringify({ view, startX: start.x, startY: start.y, endX: x, endY: y }),
    }).then((created) => {
      setSpec((current) => ({ ...current, poms: [...current.poms, created] }));
      setSelectedPomId(created.id);
      setArmed(false);
      flashAdded();
    }).catch((cause: unknown) => {
      setCreateError(cause instanceof Error ? cause.message : String(cause));
      setArmed(false);
    });
  }, [pendingStart, spec.id, flashAdded]);

  /**
   * The canvas already resolved WHICH interaction happened — moving one
   * endpoint, or stretching both symmetrically from the middle handle — into
   * a plain new coordinate set, so this only has to forward it. All four
   * coordinates travel together; the API treats a partial set as invalid,
   * the same way the database's own check constraint does.
   */
  const handleMovePoints = useCallback((
    pomId: string, coords: { startX: number; startY: number; endX: number; endY: number },
  ) => {
    json<SpecificationPom>(`/api/measurement-specs/${spec.id}/poms/${pomId}`, {
      method: 'PATCH', body: JSON.stringify(coords),
    }).then(replacePom).catch(() => { /* surfaced via the row's own save state on next edit */ });
  }, [spec.id, replacePom]);

  /**
   * Uploads a reference photo for the GIVEN view, reusing the exact
   * presigned-upload path scripts already use — the browser hashes the
   * file, asks the API for a URL, and PUTs straight to storage; no image
   * byte ever passes through this process. The only new step is the final
   * PATCH that tells the specification which key belongs to which view.
   */
  const uploadSketchImage = useCallback(async (view: SketchView, file: File) => {
    setUploadBusy(view);
    setUploadError(null);
    try {
      const digest = await sha256(file);
      const presign = await fetch('/api/uploads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sha256: digest }),
      });
      if (!presign.ok) {
        const body = await presign.json().catch(() => ({}));
        throw new Error(typeof body.error === 'string' ? body.error : 'Could not get an upload URL.');
      }
      const { url, storageKey } = await presign.json() as { url: string; storageKey: string };

      const put = await fetch(url, { method: 'PUT', body: file });
      if (!put.ok) throw new Error('The image did not finish uploading. Try again.');

      const updated = await json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [IMAGE_KEY_FIELD[view]]: storageKey }),
      });
      setSpec(updated);
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setUploadBusy(null);
    }
  }, [spec.id]);

  const deleteSpec = useCallback(async () => {
    setDeleteBusy(true);
    try {
      await fetch(`/api/measurement-specs/${spec.id}`, { method: 'DELETE' });
      router.push('/measurements/specs');
    } finally {
      setDeleteBusy(false);
    }
  }, [spec.id, router]);

  const suggestedScale = defaultScaleForCategory(spec.categoryName);
  const statusText = justAdded
    ? 'Measurement added.'
    : !armed
      ? 'Add POM: click two points — value auto-fills from the grid. Override in the table if needed.'
      : pendingStart === null
        ? 'Click the first point.'
        : 'Click the second point.';

  return (
    <section className="spec-editor" data-testid="spec-editor">
      <header className="spec-editor__head">
        <div className="spec-form__grid">
          <label className="field field--wide" htmlFor="spec-editor-name">
            <span className="field__label">Name</span>
            <span className="field__wrap">
              <input
                id="spec-editor-name"
                className="field__input"
                data-testid="spec-editor-name"
                value={spec.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setSpec((current) => ({ ...current, name }));
                  saveHeader({ name });
                }}
              />
            </span>
          </label>

          <label className="field field--wide" htmlFor="spec-editor-category">
            <span className="field__label">Category</span>
            <span className="field__wrap">
              <select
                id="spec-editor-category"
                className="field__input"
                data-testid="spec-editor-category"
                value={spec.categoryId ?? ''}
                onChange={(e) => {
                  const categoryId = e.target.value === '' ? null : e.target.value;
                  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? null;
                  const patch: Record<string, unknown> = { categoryId };
                  // Only nudges the scale for a still-untouched, still-empty
                  // spec — a category picked after measuring has already
                  // begun must never silently move the number new clicks
                  // will be converted by.
                  if (spec.poms.length === 0 && spec.sketchScaleCmPerUnit === 10) {
                    const suggested = defaultScaleForCategory(categoryName);
                    if (suggested !== spec.sketchScaleCmPerUnit) patch['sketchScaleCmPerUnit'] = suggested;
                  }
                  setSpec((current) => ({
                    ...current, categoryId, categoryName,
                    sketchScaleCmPerUnit: typeof patch['sketchScaleCmPerUnit'] === 'number'
                      ? patch['sketchScaleCmPerUnit'] : current.sketchScaleCmPerUnit,
                  }));
                  saveHeader(patch);
                }}
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </span>
          </label>

          <label className="field field--wide" htmlFor="spec-editor-character">
            <span className="field__label">Character</span>
            <span className="field__wrap">
              <select
                id="spec-editor-character"
                className="field__input"
                data-testid="spec-editor-character"
                value={spec.characterId ?? ''}
                onChange={(e) => {
                  const characterId = e.target.value === '' ? null : e.target.value;
                  const characterName = characters.find((c) => c.id === characterId)?.canonicalName ?? null;
                  setSpec((current) => ({ ...current, characterId, characterName }));
                  saveHeader({ characterId });
                }}
              >
                <option value="">General size chart</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>{c.canonicalName}</option>
                ))}
              </select>
            </span>
          </label>

          <div className="unit-toggle" role="group" aria-label="Units">
            {(['cm', 'in'] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={`unit-toggle__option${unit === option ? ' is-active' : ''}`}
                data-testid={`spec-unit-${option}`}
                aria-pressed={unit === option}
                onClick={() => { setUnit(option); saveHeader({ preferredUnit: option }); }}
              >
                {option}
              </button>
            ))}
          </div>
          <StatusBadge state={header.state} />
        </div>
      </header>

      <div className="spec-editor__sizes">
        <span className="control-group__label">SIZE RANGE — click a size to make it the base</span>
        <div className="chip-row" data-testid="size-chips">
          {spec.sizeLabels.map((label) => (
            <span key={label} className="size-chip-wrap">
              <button
                type="button"
                className={`chip${label === spec.baseSizeLabel ? ' is-active' : ''}`}
                aria-pressed={label === spec.baseSizeLabel}
                data-testid={`size-chip-${label}`}
                onClick={() => setBase(label)}
                title={label === spec.baseSizeLabel ? 'Base size' : 'Set as base size'}
              >
                {label}{label === spec.baseSizeLabel ? ' (base)' : ''}
              </button>
              {spec.sizeLabels.length > 1 && label !== spec.baseSizeLabel ? (
                <button
                  type="button"
                  className="swatch-row__clear"
                  aria-label={`Remove size ${label}`}
                  onClick={() => removeSize(label)}
                >
                  ×
                </button>
              ) : null}
            </span>
          ))}
          <input
            className="field__input"
            data-testid="new-size-input"
            style={{ width: '96px' }}
            value={newSize}
            placeholder="Add size"
            onChange={(e) => setNewSize(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSize(); } }}
          />
          <button type="button" className="button button--ghost" data-testid="add-size" onClick={addSize}>
            Add
          </button>
          <StatusBadge state={range.state} />
        </div>
      </div>

      <div className="spec-editor__canvas-block">
        <div className="canvas-toolbar">
          <button
            type="button"
            className={`button ${armed ? 'button--primary' : 'button--ghost'}`}
            data-testid="arm-measure"
            onClick={() => { setArmed((a) => !a); setPendingStart(null); setCreateError(null); }}
          >
            {armed
              ? (pendingStart === null ? 'Click the first point…' : 'Click the second point…')
              : '+ Measure'}
          </button>

          <button
            type="button"
            className={`button button--ghost${gridVisible ? ' is-active' : ''}`}
            data-testid="toggle-grid"
            aria-pressed={gridVisible}
            onClick={() => setGridVisible((v) => !v)}
          >
            ▦ Grid
          </button>

          <label className="field" htmlFor="spec-scale">
            <span className="field__label">Scale</span>
            <span className="field__wrap">
              1 square =
              <input
                id="spec-scale"
                className="field__input spec-table__num"
                data-testid="spec-scale-input"
                style={{ width: '56px' }}
                value={spec.sketchScaleCmPerUnit}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  if (!Number.isFinite(value) || value <= 0) return;
                  setSpec((current) => ({ ...current, sketchScaleCmPerUnit: value }));
                  saveHeader({ sketchScaleCmPerUnit: value });
                }}
              />
              cm
              {spec.categoryName !== null ? (
                <span className="canvas-toolbar__auto-scale" data-testid="scale-auto-set">
                  Auto-Set For {spec.categoryName}
                </span>
              ) : null}
            </span>
          </label>

          <div className="canvas-toolbar__spacer" />

          <span className="popover-anchor">
            <button
              type="button"
              className="button button--ghost"
              data-testid="measure-guide-toggle"
              onClick={() => setOpenPopover((p) => (p === 'guide' ? null : 'guide'))}
            >
              Measure guide
            </button>
            {openPopover === 'guide' ? (
              <div className="guide-popover" data-testid="measure-guide-popover">
                <button
                  type="button"
                  className="guide-popover__close"
                  aria-label="Close"
                  onClick={() => setOpenPopover(null)}
                >
                  ×
                </button>
                <h3>Measure guide</h3>
                <ul>
                  <li>Click a point of the garment, then a second — the line between them is one POM.</li>
                  <li>The value auto-fills from the canvas grid using the spec&rsquo;s scale.</li>
                  <li>Name the measurement in the table, from the categorized POM library or by typing your own.</li>
                  <li>Drag an endpoint to move it; drag the small square at the middle to stretch both ends at once.</li>
                </ul>
              </div>
            ) : null}
          </span>

          <span className="popover-anchor">
            <button
              type="button"
              className="button button--ghost"
              data-testid="how-to-use-toggle"
              onClick={() => setOpenPopover((p) => (p === 'howto' ? null : 'howto'))}
            >
              How to use
            </button>
            {openPopover === 'howto' ? (
              <div className="guide-popover" data-testid="how-to-use-popover">
                <button
                  type="button"
                  className="guide-popover__close"
                  aria-label="Close"
                  onClick={() => setOpenPopover(null)}
                >
                  ×
                </button>
                <h3>How to measure</h3>
                <ol>
                  <li>Select &ldquo;+ Measure&rdquo;.</li>
                  <li>Click the first point, on any of the three views.</li>
                  <li>Click the second point, on that same view.</li>
                  <li>The value is calculated from the grid.</li>
                  <li>Edit the value in the table if necessary.</li>
                </ol>
              </div>
            ) : null}
          </span>
        </div>

        <div className="canvas-uploads" data-testid="canvas-uploads">
          {VIEWS.map((view) => (
            <div key={view} className="canvas-uploads__item">
              <input
                ref={fileInputFor(view)}
                type="file"
                accept="image/*"
                className="visually-hidden"
                data-testid={`sketch-image-input-${view}`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ''; // same file picked twice still fires onChange
                  if (file !== undefined) void uploadSketchImage(view, file);
                }}
              />
              <button
                type="button"
                className="button button--ghost button--small"
                data-testid={`upload-sketch-image-${view}`}
                disabled={uploadBusy !== null}
                onClick={() => fileInputFor(view).current?.click()}
              >
                {uploadBusy === view ? 'Uploading…' : `Upload ${view} photo`}
              </button>
            </div>
          ))}
        </div>

        {createError !== null ? <div className="editor__error">{createError}</div> : null}
        {uploadError !== null ? <div className="editor__error">{uploadError}</div> : null}

        <MeasurementCanvas
          views={VIEWS}
          scaleCmPerUnit={spec.sketchScaleCmPerUnit}
          poms={spec.poms}
          unit={unit}
          imageUrls={{
            front: imageUrlForView(spec, 'front'),
            side: imageUrlForView(spec, 'side'),
            back: imageUrlForView(spec, 'back'),
          }}
          gridVisible={gridVisible}
          armed={armed}
          pendingStart={pendingStart}
          selectedPomId={selectedPomId}
          onCanvasClick={handleCanvasClick}
          onSelectPom={setSelectedPomId}
          onMovePoints={handleMovePoints}
        />

        <div className="canvas-status-bar" data-testid="canvas-status-bar">
          {statusText}
        </div>
      </div>

      <h2 className="spec-table__heading">Point of Measure / Size Grading</h2>
      <div className="table-wrap">
        <table className="spec-table" data-testid="spec-table">
          <thead>
            <tr>
              <th scope="col">Points</th>
              <th scope="col">POM</th>
              <th scope="col">Base ({unitLabel('length', unit)})</th>
              <th scope="col">Rules</th>
              <th scope="col">Tolerance (±)</th>
              {spec.sizeLabels.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className={label === spec.baseSizeLabel ? 'spec-table__base-col' : ''}
                >
                  {label}
                </th>
              ))}
              <th scope="col">Notes</th>
              <th scope="col"><span className="visually-hidden">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {spec.poms.length === 0 ? (
              <tr>
                <td colSpan={spec.sizeLabels.length + 6} className="spec-table__empty" data-testid="no-poms">
                  No measurements yet — click &ldquo;+ Measure&rdquo; above, then click two points on a view.
                </td>
              </tr>
            ) : (
              spec.poms.map((pom) => (
                <PomRow
                  key={pom.id}
                  specId={spec.id}
                  pom={pom}
                  poms={poms}
                  sizeLabels={spec.sizeLabels}
                  baseSizeLabel={spec.baseSizeLabel}
                  unit={unit}
                  isSelected={pom.id === selectedPomId}
                  onSelect={() => setSelectedPomId((current) => (current === pom.id ? null : pom.id))}
                  onChanged={replacePom}
                  onRemove={() => void removePom(pom.id)}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      <footer className="spec-editor__foot">
        <button
          type="button"
          className="button button--danger"
          data-testid="delete-spec"
          disabled={deleteBusy}
          onClick={() => void deleteSpec()}
        >
          {deleteBusy ? 'Deleting…' : 'Delete specification'}
        </button>
      </footer>
    </section>
  );
}

function PomRow({
  specId, pom, poms, sizeLabels, baseSizeLabel, unit, isSelected, onSelect, onChanged, onRemove,
}: {
  specId: string;
  pom: SpecificationPom;
  poms: PomDefinition[];
  sizeLabels: string[];
  baseSizeLabel: string;
  unit: MeasurementUnit;
  isSelected: boolean;
  onSelect: () => void;
  onChanged: (pom: SpecificationPom) => void;
  onRemove: () => void;
}): React.ReactElement {
  const name = useAutosave<SpecificationPom>();
  const base = useAutosave<SpecificationPom>();
  const grade = useAutosave<SpecificationPom>();
  const tolerance = useAutosave<SpecificationPom>();
  const notes = useAutosave<SpecificationPom>();

  const [nameText, setNameText] = useState(pom.pomName ?? '');
  const [baseText, setBaseText] = useState(toDisplay(pom.baseValueCm, unit, 'length'));
  const [gradeText, setGradeText] = useState(
    pom.gradeIncrementCm === null ? '' : formatSigned(toDisplay(pom.gradeIncrementCm, unit, 'length')),
  );
  const [toleranceText, setToleranceText] = useState(
    pom.toleranceCm === null ? '' : toDisplay(pom.toleranceCm, unit, 'length'),
  );
  const [notesText, setNotesText] = useState(pom.notes ?? '');

  /**
   * Re-sync the displayed text whenever the underlying value changes from
   * OUTSIDE this field — a size-range edit or the unit toggle replaces the
   * whole `pom` object, and dragging a point on the canvas changes
   * `baseValueCm` without this row's own base field ever firing.
   *
   * Gated on the field's OWN save state: never while a local edit of THIS
   * field is still dirty or in flight, so an unrelated update landing
   * mid-keystroke cannot clobber what the user is currently typing.
   */
  useEffect(() => {
    if (name.state === 'dirty' || name.state === 'saving') return;
    setNameText(pom.pomName ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pom.pomName]);
  useEffect(() => {
    if (base.state === 'dirty' || base.state === 'saving') return;
    setBaseText(toDisplay(pom.baseValueCm, unit, 'length'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pom.baseValueCm, unit]);
  useEffect(() => {
    if (grade.state === 'dirty' || grade.state === 'saving') return;
    setGradeText(pom.gradeIncrementCm === null ? '' : formatSigned(toDisplay(pom.gradeIncrementCm, unit, 'length')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pom.gradeIncrementCm, unit]);
  useEffect(() => {
    if (tolerance.state === 'dirty' || tolerance.state === 'saving') return;
    setToleranceText(pom.toleranceCm === null ? '' : toDisplay(pom.toleranceCm, unit, 'length'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pom.toleranceCm, unit]);
  useEffect(() => {
    if (notes.state === 'dirty' || notes.state === 'saving') return;
    setNotesText(pom.notes ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pom.notes]);

  const patchPom = useCallback((body: Record<string, unknown>): Promise<SpecificationPom> =>
    json<SpecificationPom>(`/api/measurement-specs/${specId}/poms/${pom.id}`, {
      method: 'PATCH', body: JSON.stringify(body),
    }), [specId, pom.id]);

  /**
   * Committed on BLUR, not on every keystroke. Naming find-or-creates a POM
   * library entry by the text as sent — debouncing on-type would create a
   * junk entry for every paused-mid-word state ("Ches", then "Chest"), which
   * a numeric field never risks because every partial number is already a
   * valid value.
   */
  const commitName = useCallback(() => {
    const trimmed = nameText.trim();
    if (trimmed === '' || trimmed === (pom.pomName ?? '')) return;
    name.triggerNow(() => patchPom({ pomName: trimmed }), onChanged);
  }, [nameText, pom.pomName, name, patchPom, onChanged]);

  /** Picking a library entry sends its id straight through, rather than
   * round-tripping via name-based find-or-create — the picker already knows
   * exactly which row it means. */
  const selectPomDefinition = useCallback((selected: PomDefinition) => {
    setNameText(selected.name);
    name.triggerNow(() => patchPom({ pomDefinitionId: selected.id }), onChanged);
  }, [name, patchPom, onChanged]);

  const key = rowKey(pom);
  /**
   * The marker-label pair, ALWAYS — never `pom.pomCode`. A code is not a
   * stable identity: renaming "Chest" to "Waist" changes it again, which
   * would otherwise move every field's data-testid out from under anything
   * that had just interacted with the row. The marker labels are re-sequenced
   * on delete (see relabelSketchPoms) but stable between deletions, which is
   * exactly the window a single render's data-testid needs to survive.
   */
  const testId = key;

  return (
    <tr data-testid="pom-row" className={isSelected ? 'is-selected' : ''} onClick={onSelect}>
      <td className="spec-table__points">
        {pom.startLabel !== null && pom.endLabel !== null ? `${pom.startLabel}–${pom.endLabel}` : '—'}
        <span className="spec-table__view-badge">{pom.view}</span>
      </td>
      <td className="spec-table__pom-name">
        <PomPicker
          poms={poms}
          value={nameText}
          testId={`name-${testId}`}
          placeholder="Name this measurement…"
          onChange={setNameText}
          onCommit={commitName}
          onSelect={selectPomDefinition}
        />
        <StatusBadge state={name.state} />
      </td>
      <td>
        <input
          className="field__input spec-table__num"
          data-testid={`base-${testId}`}
          value={baseText}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setBaseText(e.target.value);
            const cm = fromInput(e.target.value, unit, 'length');
            if (cm === null || Number.isNaN(cm)) return;
            base.trigger(() => patchPom({ baseValueCm: cm }), onChanged);
          }}
        />
        <StatusBadge state={base.state} />
      </td>
      <td>
        <input
          className="field__input spec-table__num"
          data-testid={`grade-${testId}`}
          placeholder="ungraded"
          title="Rules — the signed per-size grade increment"
          value={gradeText}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setGradeText(e.target.value);
            const raw = e.target.value.trim();
            const cm = raw === '' ? null : fromInput(raw, unit, 'length');
            if (cm !== null && Number.isNaN(cm)) return;
            grade.trigger(() => patchPom({ gradeIncrementCm: cm }), onChanged);
          }}
        />
        <StatusBadge state={grade.state} />
      </td>
      <td>
        <input
          className="field__input spec-table__num"
          data-testid={`tolerance-${testId}`}
          placeholder="none"
          value={toleranceText}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setToleranceText(e.target.value);
            const raw = e.target.value.trim();
            const cm = raw === '' ? null : fromInput(raw, unit, 'length');
            if (cm !== null && Number.isNaN(cm)) return;
            tolerance.trigger(() => patchPom({ toleranceCm: cm }), onChanged);
          }}
        />
        <StatusBadge state={tolerance.state} />
      </td>
      {sizeLabels.map((label) => (
        <PomCell
          key={label}
          specId={specId}
          pomId={pom.id}
          testId={testId}
          sizeLabel={label}
          isBase={label === baseSizeLabel}
          unit={unit}
          cell={pom.values[label]}
          onChanged={(cell) => onChanged({ ...pom, values: { ...pom.values, [label]: cell } })}
        />
      ))}
      <td>
        <input
          className="field__input"
          data-testid={`notes-${testId}`}
          value={notesText}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setNotesText(e.target.value);
            notes.trigger(() => patchPom({ notes: e.target.value }), onChanged);
          }}
        />
      </td>
      <td>
        <button
          type="button"
          className="swatch-row__clear"
          aria-label={`Remove ${pom.pomName ?? key}`}
          data-testid={`remove-pom-${testId}`}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
        >
          ×
        </button>
      </td>
    </tr>
  );
}

function PomCell({
  specId, pomId, testId, sizeLabel, isBase, unit, cell, onChanged,
}: {
  specId: string;
  pomId: string;
  testId: string;
  sizeLabel: string;
  isBase: boolean;
  unit: MeasurementUnit;
  cell: PomCellValue | undefined;
  onChanged: (cell: PomCellValue) => void;
}): React.ReactElement {
  const cellSave = useAutosave<PomCellValue>();
  const [text, setText] = useState(cell === undefined ? '' : toDisplay(cell.valueCm, unit, 'length'));

  /** Same re-sync discipline as PomRow's fields: a grade or base change on
   * this POM, a size-range edit, or the unit toggle all replace `cell` from
   * outside this component, and the input has to pick that up — but never
   * while THIS cell's own edit is still dirty or saving. */
  useEffect(() => {
    if (cellSave.state === 'dirty' || cellSave.state === 'saving') return;
    setText(cell === undefined ? '' : toDisplay(cell.valueCm, unit, 'length'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cell?.valueCm, cell?.source, unit]);

  const url = `/api/measurement-specs/${specId}/poms/${pomId}/values/${encodeURIComponent(sizeLabel)}`;
  const isOverride = cell?.source === 'override';

  return (
    <td
      className={`spec-table__cell${isBase ? ' spec-table__base-col' : ''}${isOverride ? ' is-override' : ''}`}
    >
      <input
        className="field__input spec-table__num"
        data-testid={`cell-${testId}-${sizeLabel}`}
        value={text}
        title={isOverride ? 'Manually overridden — reset to recalculate from base and grade' : 'Calculated'}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          setText(e.target.value);
          const cm = fromInput(e.target.value, unit, 'length');
          if (cm === null || Number.isNaN(cm)) return;
          cellSave.trigger(
            () => json<PomCellValue>(url, { method: 'PATCH', body: JSON.stringify({ valueCm: cm }) }),
            onChanged,
          );
        }}
      />
      {isOverride ? (
        <button
          type="button"
          className="spec-table__reset"
          data-testid={`reset-${testId}-${sizeLabel}`}
          title="Reset to calculated value"
          onClick={(e) => {
            e.stopPropagation();
            cellSave.triggerNow(
              () => json<PomCellValue>(url, { method: 'PATCH', body: JSON.stringify({ reset: true }) }),
              (result) => { setText(toDisplay(result.valueCm, unit, 'length')); onChanged(result); },
            );
          }}
        >
          ↺
        </button>
      ) : null}
      {cellSave.state === 'saving' ? <span className="spec-table__saving" aria-hidden="true" /> : null}
    </td>
  );
}
