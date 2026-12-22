/**
 * The garment measurement specification editor — ONE workspace: optional
 * context (scene/character/location/section), a three-view measurement
 * canvas, its POM/grading table, and a body-simulation panel, kept in sync.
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
 * ── ONE ENGINE, TWO PRESENTATIONS ──
 *
 * There is no second measurement system for "character-specific"
 * measurements. A spec whose `characterId` is set and whose `sizeLabels` is
 * a single label — `spec.baseSizeLabel` itself — IS a character measurement
 * set: the grading engine already produces exactly one value per POM (there
 * is nowhere else to grade to), and this component just renders that as a
 * "Value" column instead of a size grid. Switching modes RESHAPES the size
 * range only when the spec has zero POMs yet (nothing to corrupt); once
 * measurements exist, the mode buttons only change `characterId` and the
 * table falls back to the ordinary grid rather than silently collapsing
 * real per-size data into one column.
 *
 * ── SCENE AND LOCATION ARE INDEPENDENT OPTIONAL CONTEXT ──
 *
 * Neither is required, and they are not the same fact: `sceneId` links the
 * authoritative screenplay scene (when this project has one); `locationNote`
 * is free text that works with NO scene at all — the shape a supply-base
 * embedding with no `scenes` table needs. See the schema's own comment on
 * `measurement_specifications` for the full reasoning.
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
 *
 * ── FINALIZING IS A UI LOCK, NOT AN APPROVAL WORKFLOW ──
 *
 * `status === 'final'` disables the inputs that would change a number —
 * naming, base/grade/tolerance/cells, adding a measurement, dragging a
 * point, editing the size range. It does not version, audit, or require a
 * second signoff; "Reopen" flips it straight back. That is a deliberate,
 * stated scope limit, not an oversight.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  sha256, BODY_REGIONS_HEAD_TO_TOE, MEASUREMENT_TYPE_LABELS, REGION_LABELS, proposedTypeFor,
  TOLERANCE_SOURCES, TOLERANCE_SOURCE_LABELS, TOLERANCE_SOURCE_UNSTATED, type ToleranceSource,
  type BodyRegion, type Character, type FitProfile, type GarmentIdentity, type GarmentType,
  type MeasurementCategory, type MeasurementSpecificationDetail,
  type MeasurementType, type PomCellValue,
  type PomDefinition, type SceneSummary, type ScriptSummary, type SimulationBodyKind,
  type SketchView, type SpecificationPom, type SpecificationSection, type ValueSource,
} from '../lib/api';
import { ActorReferenceWorkspace } from './ActorReferenceWorkspace';
import type { AddGarmentRequest } from './BodySimulationPanel';
import { lazyPart, usePartsWhenIdle } from './LazyPart';
import { WARP_REGIONS } from '../lib/body-warp';
import { mergeReference, type WarpReference } from '../lib/body-photo';
import {
  closestStandIn, standInBands, standInById, standInKind, standInMeasured, standInName, standInSrc, standInsOf,
  standInWarpBands, BUILD_LABEL, KIND_LABEL, STAND_IN_WHY, type StandInBasis,
} from '../lib/stand-ins';
import { MeasurementCanvas, type PendingStart } from './MeasurementCanvas';
import { PomPicker } from './PomPicker';
import { garmentFit, resolveGarments, LEGACY_GARMENT_ID } from '../lib/garment';
import { bodyByRegion, fitForPom, type FitStatus, type PomFit } from '../lib/fit';
import {
  fromInput, toDisplay, unitLabel, type MeasurementStandard, type MeasurementUnit,
} from '../lib/units';
import { MeasurementStandardSelect } from './MeasurementStandardSelect';
import { useAutosave, type SaveState } from '../lib/use-autosave';
import { json } from '../lib/http';
import type { BodyView } from '../lib/body-points';
import type { ReferenceSource } from '../lib/body-reference';
import { hrefFor } from '../lib/entities';
import { specSceneOptions } from '../lib/spec-scene-options';

const VIEWS: readonly SketchView[] = ['front', 'side', 'back'];

/*
 * The fitting workspace opens on the photograph; Live Body and Simulation are a click away and no first screen draws
 * them, so their code is fetched once the page has loaded and is idle (components/LazyPart.tsx) rather than with the
 * page. They are the same components, with the same props.
 */
const ActorBodySimulatorPart = lazyPart(() => import('./ActorBodySimulator').then((m) => m.ActorBodySimulator));
const BodySimulationPanelPart = lazyPart(() => import('./BodySimulationPanel').then((m) => m.BodySimulationPanel));
const ActorBodySimulator = ActorBodySimulatorPart.Part;
const BodySimulationPanel = BodySimulationPanelPart.Part;

/*
 * The landmark vocabulary, its labels and `proposedTypeFor` used to be spelled
 * out here AND again in the actor workspace. Two lists that must agree, edited
 * in two files, is the drift this codebase keeps re-finding in other clothes —
 * so they live in lib/api.ts beside the `BodyRegion` type they enumerate, and
 * both surfaces import them.
 */

const ADDED_MESSAGE_MS = 2200;
const GENERIC_SIZE_LABELS = ['XS', 'S', 'M', 'L', 'XL'];
const GENERIC_BASE_LABEL = 'M';

/** Which PATCH field and which response field belong to a view — the one
 * place that pairing is spelled out, so the upload handler and the image
 * lookup below can never disagree about it. */
const IMAGE_KEY_FIELD: Record<SketchView, string> = {
  front: 'frontImageSha256', side: 'sideImageSha256', back: 'backImageSha256',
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

/**
 * The figure the Live Body surface falls back to when no photograph has been
 * uploaded, so the projection is demonstrable before anybody has taken one.
 *
 * A DRAWN figure, authored for this repository and served from our own origin —
 * not a photograph of a real person, and deliberately not named after one. It
 * is a stand-in for the actor's own reference, and the caption on that surface
 * says which of the two is on screen.
 */
const FALLBACK_ACTOR_IMAGE = '/actor-references/stand-in-mannequin.svg';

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

/**
 * ── WHAT THE USER HAS TYPED BUT THE SERVER HAS NOT CONFIRMED ──
 *
 * The measurement table is authoritative once a PATCH lands, but a PATCH is
 * debounced 700ms and then has to make a round trip. Anything reading only
 * `spec.poms` therefore lags a keystroke by the better part of a second —
 * fine for a table (the input shows its own text meanwhile), fatal for the
 * body simulation, whose entire claim is that it moves WITH the number.
 *
 * So a keystroke records its value here immediately, and the panel renders
 * `spec.poms` merged with it. This is NOT a second measurement store: an
 * entry lives only between a keystroke and its own save landing, it is
 * never persisted, never read by the table, the canvas, grading or export,
 * and it holds exactly the values the user has already typed on screen.
 */
interface LiveEdit {
  /** A base/value-column keystroke, in centimetres. */
  baseValueCm?: number;
  /** A grade-column keystroke, in centimetres per size step. Null is
   * ungraded, and is a real value here rather than an absence — "the user
   * just cleared the grade" and "the user has not touched the grade" have to
   * stay distinguishable. */
  gradeIncrementCm?: number | null;
  /** Cell keystrokes by size label, in centimetres. */
  cells?: Record<string, number>;
}

/**
 * A size's value from the base value and the grade — MIRRORS
 * `calculateSizeValues` in apps/api/src/measurement-grading.ts, which stays
 * the authority.
 *
 * Reproduced rather than imported because that module is server code (it
 * takes a transaction handle elsewhere in the file and pulls in the API's
 * dependency tree), and this needs to run on a keystroke in the browser.
 * It is a preview of the server's answer, discarded the moment the real one
 * lands — `live grading matches what the server then stores` in
 * tests/body-simulation.spec.ts asserts the two agree, so a change to the
 * rule on either side fails rather than drifts.
 */
function previewSizeValues(
  sizeLabels: string[], baseSizeLabel: string, baseValueCm: number, gradeIncrementCm: number | null,
): Map<string, number> {
  const baseIndex = sizeLabels.indexOf(baseSizeLabel);
  const increment = gradeIncrementCm ?? 0;
  const values = new Map<string, number>();
  for (const [index, label] of sizeLabels.entries()) {
    const raw = baseIndex === -1 ? baseValueCm : baseValueCm + increment * (index - baseIndex);
    values.set(label, Math.round(Math.max(0, raw) * 100) / 100);
  }
  return values;
}

/**
 * `spec.poms` with unconfirmed keystrokes applied — the same objects the
 * table renders, only newer.
 *
 * The one rule below mirrors `recalculatePomValues` in
 * apps/api/src/measurement-grading.ts, and only at the BASE size: a size's
 * value is `baseValueCm + increment * steps`, and at the base size `steps`
 * is zero, so the base cell simply IS the base value — unless that cell has
 * been hand-overridden, which recalculation deliberately leaves alone.
 * Nothing else about grading is reproduced here, and nothing needs to be:
 * every other size keeps whatever the server last said until it answers.
 */
function withLiveEdits(
  poms: SpecificationPom[], edits: Record<string, LiveEdit>,
  sizeLabels: string[], baseSizeLabel: string,
): SpecificationPom[] {
  if (Object.keys(edits).length === 0) return poms;
  return poms.map((pom) => {
    const edit = edits[pom.id];
    if (edit === undefined) return pom;
    const values = { ...pom.values };
    const baseValueCm = edit.baseValueCm ?? pom.baseValueCm;
    const gradeIncrementCm = edit.gradeIncrementCm !== undefined
      ? edit.gradeIncrementCm : pom.gradeIncrementCm;

    /**
     * Re-grade every size, not just the base. The panel can be previewing
     * any size in the range, and leaving the others stale would freeze the
     * figure for exactly the reader who asked to see size XL.
     *
     * Overridden cells are skipped, which is what recalculation does
     * server-side — a hand-entered number is not replaced because something
     * else changed.
     */
    if (edit.baseValueCm !== undefined || edit.gradeIncrementCm !== undefined) {
      for (const [label, valueCm] of previewSizeValues(
        sizeLabels, baseSizeLabel, baseValueCm, gradeIncrementCm,
      )) {
        if (values[label]?.source !== 'override') values[label] = { valueCm, source: 'calculated' };
      }
    }
    for (const [label, valueCm] of Object.entries(edit.cells ?? {})) {
      values[label] = { valueCm, source: 'override' };
    }
    return { ...pom, baseValueCm, gradeIncrementCm, values };
  });
}

function StatusBadge({ state, testId }: { state: SaveState; testId?: string }): React.ReactElement | null {
  if (state === 'idle') return null;
  const label = state === 'dirty' ? 'Unsaved changes'
    : state === 'saving' ? 'Saving…'
      : state === 'saved' ? 'Saved'
        : 'Save failed';
  return (
    <span
      className={`measure__status${state === 'error' ? ' is-bad' : state === 'saved' ? ' is-good' : ''}`}
      data-testid={testId}
    >
      {label}
    </span>
  );
}

/**
 * The table's own save indicator — a dot, not a text badge. `useAutosave`'s
 * `state` never reverts to 'idle' on its own (see the hook's own doc
 * comment): once a cell has ever been edited, `state` sits at 'saved'
 * forever, which means the full-text `StatusBadge` used elsewhere would
 * show a permanent "Saved" label in every touched cell of every row — in a
 * table this dense that is not a status indicator any more, it is
 * wallpaper, and it doesn't even fit (verified live: it renders clipped to
 * "Sav" by the next column, since the cell width is set by the picker/input
 * next to it, not by this text).
 *
 * This fades its own 'saved' dot out after a beat instead — a transient
 * pulse the same shape PomCell's own `.spec-table__saving` dot already
 * uses, not a new pattern. 'error' stays lit, because a silently-swallowed
 * save failure is the one state that must never go quiet.
 */
function SaveDot({ state }: { state: SaveState }): React.ReactElement | null {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (state === 'saving' || state === 'error') { setShow(true); return; }
    if (state === 'saved') {
      setShow(true);
      const timer = setTimeout(() => setShow(false), 1400);
      return () => clearTimeout(timer);
    }
    setShow(false);
    return undefined;
  }, [state]);

  if (!show) return null;
  const cls = state === 'error' ? 'is-bad' : state === 'saving' ? 'is-saving' : 'is-good';
  const title = state === 'error' ? 'Save failed' : state === 'saving' ? 'Saving…' : 'Saved';
  return <span className={`save-dot ${cls}`} title={title} aria-hidden="true" />;
}

/** Downloads a client-built blob without any server round trip or new
 * dependency — the browser already knows how to save a file it is handed. */
function downloadBlob(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

type CanvasLayout = 'single' | 'split' | 'triple';

interface PomCoords { startX: number; startY: number; endX: number; endY: number }

/** One reversible canvas action. See the undo/redo state's own doc comment
 * (by `recordAction`) for why this covers create/move and not delete. */
type CanvasAction =
  | { kind: 'create'; view: SketchView; startX: number; startY: number; endX: number; endY: number; pomId: string }
  | { kind: 'move'; pomId: string; from: PomCoords; to: PomCoords };

/**
 * A collapsible chrome shared by the three main workspace blocks
 * (Actor Fitting & Measurement / Technical Sketch / Measurement Table) —
 * purely a UI grouping, no effect on what any of them do. Defaults OPEN:
 * nothing in this feature is ever hidden behind a click the first time a spec
 * loads.
 */
function CollapsibleSection({
  title, defaultOpen = true, actions, children,
}: {
  title: string;
  defaultOpen?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`workspace-section${open ? '' : ' is-collapsed'}`}>
      <div className="workspace-section__head">
        <button
          type="button"
          className="workspace-section__toggle"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="workspace-section__chevron" aria-hidden="true">{open ? '−' : '+'}</span>
          <span className="workspace-section__title">{title}</span>
        </button>
        {open && actions !== undefined ? <div className="workspace-section__actions">{actions}</div> : null}
      </div>
      {open ? <div className="workspace-section__body">{children}</div> : null}
    </section>
  );
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** One row per POM, one column per size (or one "Value" column in character
 * mode) — the same shape the printable view and the table itself use, so
 * "what you exported" and "what you saw" can never quietly disagree. */
function specToCsv(spec: MeasurementSpecificationDetail, characterMode: boolean): string {
  const sizeCols = characterMode ? ['Value'] : spec.sizeLabels;
  const header = ['Points', 'POM', 'Base', 'Rules', 'Tolerance', ...sizeCols, 'Notes'];
  const lines = [header.map(csvCell).join(',')];
  for (const pom of spec.poms) {
    const points = pom.startLabel !== null && pom.endLabel !== null ? `${pom.startLabel}-${pom.endLabel}` : '';
    const values = characterMode
      ? [String(pom.values[spec.baseSizeLabel]?.valueCm ?? pom.baseValueCm)]
      : spec.sizeLabels.map((label) => String(pom.values[label]?.valueCm ?? ''));
    lines.push([
      points, pom.pomName ?? '', String(pom.baseValueCm),
      pom.gradeIncrementCm === null ? '' : String(pom.gradeIncrementCm),
      pom.toleranceCm === null ? '' : String(pom.toleranceCm),
      ...values, pom.notes ?? '',
    ].map(csvCell).join(','));
  }
  return lines.join('\n');
}

interface ScenePickerProps {
  projectId: string;
  scripts: ScriptSummary[];
  spec: MeasurementSpecificationDetail;
  locked: boolean;
  onSetScene: (sceneId: string | null) => void;
}

/**
 * A project can hold more than one script — every upload is a new draft, not
 * a replacement (see `scripts.ts`'s own comment on why scenes are scoped to
 * ONE script rather than unioned across a project) — so this is a two-step
 * Script → Scene picker rather than one flat scene dropdown, reusing the
 * existing `/api/scripts/:id/scenes` route with no new backend endpoint.
 */
function ScenePicker({ projectId, scripts, spec, locked, onSetScene }: ScenePickerProps): React.ReactElement {
  const [scriptId, setScriptId] = useState('');
  const [scenes, setScenes] = useState<SceneSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (scriptId === '') { setScenes([]); return; }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/scripts/${scriptId}/scenes?limit=200`)
      .then((r) => r.json())
      .then((body: { scenes?: SceneSummary[] }) => {
        if (!cancelled) setScenes(body.scenes ?? []);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [scriptId]);

  if (spec.sceneId !== null) {
    return (
      <div className="scene-picker" data-testid="scene-current">
        <span className="scene-picker__current">{spec.sceneSlug}</span>
        {!locked ? (
          <button
            type="button"
            className="swatch-row__clear"
            aria-label="Clear scene"
            data-testid="scene-clear"
            onClick={() => onSetScene(null)}
          >
            ×
          </button>
        ) : null}
      </div>
    );
  }

  if (scripts.length === 0) {
    return <span className="scene-picker__empty">No scripts in this project — location can still be typed below.</span>;
  }

  return (
    <div className="scene-picker">
      <select
        className="field__input"
        data-testid="scene-picker-script"
        disabled={locked}
        value={scriptId}
        onChange={(e) => setScriptId(e.target.value)}
      >
        <option value="">Choose a script…</option>
        {scripts.map((s) => (
          <option key={s.id} value={s.id}>{s.filename ?? s.id.slice(0, 8)}</option>
        ))}
      </select>
      <select
        className="field__input"
        data-testid="scene-picker-scene"
        disabled={locked || scriptId === '' || loading}
        value=""
        onChange={(e) => { if (e.target.value !== '') onSetScene(e.target.value); }}
      >
        <option value="">{loading ? 'Loading scenes…' : 'Choose a scene…'}</option>
        {/* A scene merged or added in Scene Studio is listed but cannot be
            picked: the specification route links a scene by its row, and
            those have none (lib/spec-scene-options.ts). */}
        {specSceneOptions(scenes).map((o) => (
          <option key={o.id} value={o.id} disabled={!o.linkable}>{o.label}</option>
        ))}
      </select>
      <input type="hidden" data-project-id={projectId} />
    </div>
  );
}

export function MeasurementSpecEditor({
  initial, categories, poms, characters, scripts,
}: {
  initial: MeasurementSpecificationDetail;
  categories: MeasurementCategory[];
  poms: PomDefinition[];
  characters: Character[];
  scripts: ScriptSummary[];
}): React.ReactElement {
  const router = useRouter();
  const [spec, setSpec] = useState(initial);
  usePartsWhenIdle(ActorBodySimulatorPart, BodySimulationPanelPart);

  /*
   * ── A PHOTO LINK EXPIRES; THE PHOTO SHOULD NOT ──
   *
   * An uploaded photograph is served from a signed link that lasts a minute.
   * Any surface that mounts later — Live Body, the reference tab's body, the
   * body points — asked for it again and got a 403, and the actor's photo
   * vanished with "could not be displayed". So a failed load of a signed link
   * fetches the specification again and takes ONLY its fresh photo links:
   * every other field stays as this editor holds it, so an unsaved edit is
   * never replaced by the server's older copy. At most once every ten seconds,
   * so a photo that is genuinely gone cannot start a loop.
   */
  const photoRefreshAt = useRef(0);
  const refreshPhotoLinks = useCallback(() => {
    const now = Date.now();
    if (now - photoRefreshAt.current < 10_000) return;
    photoRefreshAt.current = now;
    void json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`)
      .then((fresh) => setSpec((c) => ({
        ...c,
        frontImageUrl: fresh.frontImageUrl,
        sideImageUrl: fresh.sideImageUrl,
        backImageUrl: fresh.backImageUrl,
      })))
      .catch(() => { /* the surface already says the photo could not be shown */ });
  }, [spec.id]);
  const editorRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = editorRef.current;
    if (root === null) return undefined;
    /* `error` does not bubble, so it is caught on the way down. */
    const onError = (e: Event): void => {
      const t = e.target;
      if (t instanceof HTMLImageElement && t.src.includes('X-Amz-')) refreshPhotoLinks();
    };
    root.addEventListener('error', onError, true);
    return () => root.removeEventListener('error', onError, true);
  }, [refreshPhotoLinks]);
  const [unit, setUnit] = useState<MeasurementUnit>(initial.preferredUnit);
  /* The unit header autosaves on every choice, so "Current" here is the unit
     the specification was OPENED in — the one it was written in — rather than
     whatever the last click saved a moment ago. */
  const [openedUnit] = useState<MeasurementUnit>(initial.preferredUnit);
  const [standard, setStandard] = useState<MeasurementStandard>('current');
  const [newSize, setNewSize] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedPomId, setSelectedPomId] = useState<string | null>(null);
  /** See `withLiveEdits` — keystrokes not yet confirmed by the server. */
  const [liveEdits, setLiveEdits] = useState<Record<string, LiveEdit>>({});
  const [armed, setArmed] = useState(false);
  const [pendingStart, setPendingStart] = useState<PendingStart | null>(null);
  /** Which region the NEXT measurement will be created with. Persists across
   * consecutive measurements on purpose — measuring a chest usually means
   * measuring several chest-adjacent things in a row, and re-picking every
   * time is the "large complicated form" this workflow exists to avoid. */
  const [draftRegion, setDraftRegion] = useState<BodyRegion | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);
  const [gridVisible, setGridVisible] = useState(true);
  const [openPopover, setOpenPopover] = useState<'guide' | 'howto' | null>(null);
  const [layout, setLayoutState] = useState<CanvasLayout>('triple');
  const [activeViews, setActiveViews] = useState<SketchView[]>(['front', 'side', 'back']);
  const [uploadBusy, setUploadBusy] = useState<SketchView | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const frontFileInput = useRef<HTMLInputElement>(null);
  const sideFileInput = useRef<HTMLInputElement>(null);
  const backFileInput = useRef<HTMLInputElement>(null);
  const addedTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  /*
   * ── A DISCRETE CONTROL HAS NOTHING TO DEBOUNCE ──
   *
   * A select, a toggle, a button: one interaction is one event. The 700ms
   * debounce is there to absorb a keystroke storm, and a click cannot produce
   * one — so all it did was leave the change unsaved for 700ms.
   *
   * That is not cosmetic. "Generate Printable" is a plain link to a
   * server-rendered route, so clicking a control and opening the sheet inside
   * that window PRINTS THE OLD VALUE — onto paper, which does not refresh. It
   * is how `measurement-specs.spec.ts:2000` failed: the section patch was still
   * inside its debounce when the preview loaded.
   *
   * ── AND IT IS A SEPARATE INSTANCE, NOT `header.triggerNow` ──
   *
   * `trigger` and `triggerNow` BOTH clear this instance's pending timer. One
   * instance shared across every header field therefore means a later save
   * REPLACES an earlier pending one outright — so calling `triggerNow` on
   * `header` would cancel a half-typed name rather than merely being prompt.
   *
   * `useAutosave`'s own header says ONE INSTANCE PER FIELD, and this restores
   * that for the discrete half.
   */
  const headerNow = useAutosave<MeasurementSpecificationDetail>();
  /*
   * ── ONE INSTANCE PER TEXT FIELD, WHICH IS WHAT THE HOOK ASKS FOR ──
   *
   * `useAutosave`'s header says ONE HOOK INSTANCE PER FIELD, and `header` was
   * one instance shared by every field on this form. `trigger` clears the
   * pending timer and installs the NEW task, so a second field typed inside the
   * 700ms window did not delay the first — it REPLACED it, and the first
   * field's PATCH was never sent. Typing a name and then a location lost the
   * name outright.
   *
   * Three fields, three timers. `header` itself is gone; every remaining caller
   * is either one of these or the discrete `headerNow`.
   */
  const nameSave = useAutosave<MeasurementSpecificationDetail>();
  const locationSave = useAutosave<MeasurementSpecificationDetail>();
  const scaleSave = useAutosave<MeasurementSpecificationDetail>();
  /**
   * The DRAG's own save state.
   *
   * `handleMovePoints` used to `.catch(() => {})` under a comment claiming the
   * failure was "surfaced via the row's own save state on next edit" — and it
   * never went through `useAutosave` at all, so there WAS no save state to
   * surface it. A refused move vanished: no badge, no log, and the row rolled
   * back to the server's value with nothing saying why.
   *
   * `triggerNow`, not `trigger`: a drop is a discrete act and there is nothing
   * to coalesce. Its own instance so a failed move does not clear a pending
   * text save, and vice versa — the rule the rest of this component now follows.
   */
  const moveSave = useAutosave<SpecificationPom>();
  /** The ease fields' own instance. Discrete-ish — committed on blur, never
   * mid-keystroke — so it shares one instance the way `headerNow` does rather
   * than needing one per region: a second commit landing while the first is
   * in flight is a real save of a real value either way, because each names
   * its own region in the URL. */
  const easeSave = useAutosave<MeasurementSpecificationDetail>();
  /** Its own instance: adding, renaming, retyping, hiding and reordering a
   * garment are discrete acts on discrete controls, and sharing one autosave
   * with the allowance fields would let a garment change cancel a pending ease
   * save that was already on its way. */
  const garmentSave = useAutosave<MeasurementSpecificationDetail>();
  /** Its own instance again, for the same reason `garmentSave` is separate from
   * `easeSave`: editing the PIECE and editing this scene's use of it are
   * discrete acts, and one must not cancel the other's pending save. */
  const identitySave = useAutosave<MeasurementSpecificationDetail>();
  const range = useAutosave<MeasurementSpecificationDetail>();

  /**
   * ── THE PRODUCTION'S WARDROBE ──
   *
   * Every recurring costume piece this project owns, for the picker. Held apart
   * from `spec` because it is not part of one costume: it is the list a costume
   * person chooses FROM, and most of it is worn in other scenes.
   *
   * It is never what gets drawn. Only the garments of THIS specification become
   * layers, so a piece nobody has added here has no allowance and no effect on
   * any number on screen.
   */
  const [identities, setIdentities] = useState<readonly GarmentIdentity[]>([]);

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

  /**
   * Free text: debounced, on the instance belonging to THAT field.
   *
   * Typing must not emit a PATCH per keystroke, and one field's coalescing must
   * not swallow another's — which is why the instance is a parameter rather
   * than a single shared one.
   */
  /**
   * THE BADGE SUMMARISES EVERY HEADER SAVE, not whichever instance happens to
   * be wired to it.
   *
   * It read `header.state` when one instance served the whole form. With one
   * per field, showing any single one would say "saved" while another field was
   * still in flight — a status indicator that is wrong exactly when it matters.
   *
   * Ordered by what a user needs to know first: an error outranks work in
   * progress, which outranks unsent keystrokes.
   */
  const headerState: SaveState = [
    nameSave, locationSave, scaleSave, headerNow, moveSave, easeSave, garmentSave,
  ]
    .map((f) => f.state)
    .reduce<SaveState>((worst, s2) => {
      if (worst === 'error' || s2 === 'error') return 'error';
      if (worst === 'saving' || s2 === 'saving') return 'saving';
      if (worst === 'dirty' || s2 === 'dirty') return 'dirty';
      return s2 === 'saved' || worst === 'saved' ? 'saved' : 'idle';
    }, 'idle');

  const saveText = useCallback((
    field: ReturnType<typeof useAutosave<MeasurementSpecificationDetail>>,
    patch: Record<string, unknown>,
  ) => {
    field.trigger(
      () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH', body: JSON.stringify(patch),
      }),
      (result) => setSpec(result),
    );
  }, [spec.id]);

  /**
   * Discrete controls: sent immediately. See `headerNow` above for why this is
   * a second instance rather than `header.triggerNow`.
   */
  const saveHeaderNow = useCallback((patch: Record<string, unknown>) => {
    headerNow.triggerNow(
      () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH', body: JSON.stringify(patch),
      }),
      (result) => setSpec(result),
    );
  }, [headerNow, spec.id]);

  /**
   * ONE REGION'S ALLOWANCE, ADDRESSED DIRECTLY.
   *
   * A PUT on the region rather than a merged `easeOverrides` object on the
   * spec PATCH. With a merged object every ease control has to send the WHOLE
   * map, so two of them edited inside one autosave window each send their own
   * snapshot and the later silently discards the earlier — the same defect
   * that cost this editor a typed name once already, in a shape nothing would
   * flag. Addressing the region makes it impossible instead of unlikely.
   *
   * `null` clears the override back to the fit profile's own answer, which is
   * a different state from a stored `0`.
   */
  /**
   * ── WHICH ENDPOINT AN ALLOWANCE GOES TO, AND THE ONE PLACE THAT IS DECIDED ──
   *
   * A garment whose id is `LEGACY_GARMENT_ID` has no row: it IS the
   * specification's own `garmentType`/`fitProfile`, so its allowance is written
   * on the specification. Every other garment writes on itself.
   *
   * This function and `saveGarment` below are the ONLY two places in the whole
   * application that know the difference. Everything else — the panel, the
   * table, the figure, the print sheet, the tests — is handed a resolved
   * `GarmentConfig` and never asks where it came from.
   */
  const setEase = useCallback((garmentId: string, region: BodyRegion, cm: number | null) => {
    const url = garmentId === LEGACY_GARMENT_ID
      ? `/api/measurement-specs/${spec.id}/ease/${region}`
      : `/api/measurement-specs/${spec.id}/garments/${garmentId}/ease/${region}`;
    easeSave.triggerNow(
      () => json<MeasurementSpecificationDetail>(url, {
        method: 'PUT', body: JSON.stringify({ easeCm: cm }),
      }),
      (result) => setSpec(result),
    );
  }, [easeSave, spec.id]);

  /**
   * ADD A GARMENT.
   *
   * The name is the type's label to start with, because that is what a costume
   * person would type first and renaming it is one click away. The server may
   * return TWO new garments rather than one — it carries an existing costume
   * across when the first explicit garment is added — which is why the whole
   * specification comes back rather than the created row.
   *
   * The new garment becomes the active one. Adding something and then having to
   * find it in a list is the kind of small friction that makes a feature feel
   * like a database editor.
   */
  const refreshIdentities = useCallback(async () => {
    const result = await json<{ identities: GarmentIdentity[] }>(
      `/api/projects/${spec.projectId}/garment-identities`,
    );
    setIdentities(result.identities);
  }, [spec.projectId]);

  useEffect(() => { void refreshIdentities(); }, [refreshIdentities]);

  /**
   * THE PIECE ITSELF — its name, its type, its default fit, its notes.
   *
   * Two reads follow the write, and both are necessary. The piece's own row
   * comes back from the PATCH, but every garment in THIS costume carries a copy
   * of it for rendering, so the specification has to be re-read or the panel
   * would keep showing the old name while the database held the new one. This
   * is the cost of sending the piece with the fitting, and it is paid here, in
   * one place, rather than by every consumer doing a join.
   */
  const saveIdentity = useCallback((identityId: string, patch: {
    name?: string; garmentType?: GarmentType | null;
    defaultFitProfile?: FitProfile; notes?: string | null;
  }) => {
    identitySave.triggerNow(
      async () => {
        await json<GarmentIdentity>(`/api/garment-identities/${identityId}`, {
          method: 'PATCH', body: JSON.stringify(patch),
        });
        const [detail] = await Promise.all([
          json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`),
          refreshIdentities(),
        ]);
        return detail;
      },
      (result) => setSpec(result),
    );
  }, [identitySave, spec.id, refreshIdentities]);

  /** A PIECE'S own allowance for one region — the tier between this scene's
   * override and the fit profile's table. Same PUT-per-region shape as every
   * other ease write, so two fields edited close together cannot overwrite one
   * another. */
  const setIdentityEase = useCallback((
    identityId: string, region: BodyRegion, cm: number | null,
  ) => {
    identitySave.triggerNow(
      async () => {
        await json<GarmentIdentity>(`/api/garment-identities/${identityId}/ease/${region}`, {
          method: 'PUT', body: JSON.stringify({ easeCm: cm }),
        });
        const [detail] = await Promise.all([
          json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`),
          refreshIdentities(),
        ]);
        return detail;
      },
      (result) => setSpec(result),
    );
  }, [identitySave, spec.id, refreshIdentities]);

  /** Cut a garment loose from its recurring piece, or attach it to one. The
   * server writes the piece's name, type and effective fit into the row on the
   * way out, so nothing a person can see changes at the moment of unlinking —
   * only what a later change to the piece would reach. */
  const linkGarment = useCallback((garmentId: string, identityId: string | null) => {
    garmentSave.triggerNow(
      async () => {
        const result = await json<MeasurementSpecificationDetail>(
          `/api/measurement-specs/${spec.id}/garments/${garmentId}`,
          { method: 'PATCH', body: JSON.stringify({ identityId }) },
        );
        /* Same reason as `addGarment`: the costume on screen is fully
           described by `result`, and the picker can catch up. */
        void refreshIdentities();
        return result;
      },
      (result) => setSpec(result),
    );
  }, [garmentSave, spec.id, refreshIdentities]);

  const addGarment = useCallback((request: AddGarmentRequest) => {
    const before = new Set(spec.garments.map((g) => g.id));
    /* Assigned inside the task and read in the callback that runs after it, so
       "which garment did I just ask for" survives a piece being created on the
       way. */
    let wanted: string | null = 'identityId' in request ? request.identityId : null;
    garmentSave.triggerNow(
      async () => {
        /*
         * A REUSABLE GARMENT IS CREATED ONCE AND USED MANY TIMES, and those are
         * two requests because they are two facts. Choosing an existing one
         * makes only the second — which is what stops "add the jacket to scene
         * 27" from minting a fourth jacket.
         */
        if (!('identityId' in request) && request.reusable) {
          const created = await json<GarmentIdentity>(
            `/api/projects/${spec.projectId}/garment-identities`,
            {
              method: 'POST',
              body: JSON.stringify({ name: request.name, garmentType: request.garmentType }),
            },
          );
          wanted = created.id;
        }
        const body = wanted !== null
          ? { identityId: wanted }
          : { name: 'name' in request ? request.name : 'New garment',
            garmentType: 'garmentType' in request ? request.garmentType : null,
            fitProfile: 'regular' };
        const result = await json<MeasurementSpecificationDetail>(
          `/api/measurement-specs/${spec.id}/garments`,
          { method: 'POST', body: JSON.stringify(body) },
        );
        /*
         * NOT AWAITED, AND THAT IS THE POINT.
         *
         * The wardrobe list is a PICKER — every number the screen shows about
         * this costume is already in `result`. Awaiting a second round trip
         * here delays the moment the editor learns its new garment exists, and
         * during that gap the panel still resolves the specification's own
         * legacy garment: a click landing in it writes the fit onto the
         * SPECIFICATION instead of onto the garment, and nothing errors.
         *
         * Found exactly that way — the Phase 8 suite went red on a fit change
         * that had been correct for a phase, because a response arriving is not
         * the same instant as a component knowing about it.
         */
        void refreshIdentities();
        return result;
      },
      (result) => {
        setSpec(result);
        /*
         * WHICH ROW WE JUST MADE, FOUND BY WHAT WE ASKED FOR — not by taking
         * the last one. The server may return TWO new garments rather than
         * one: adding the first explicit garment to a classified specification
         * carries the existing costume across in the same transaction, and
         * which of the two lands last is a fact about `sort_order` that this
         * callback has no business assuming.
         */
        const fresh = result.garments.filter((g) => !before.has(g.id));
        const mine = wanted !== null
          ? fresh.find((g) => g.identityId === wanted)
          : fresh.find((g) => g.name === ('name' in request ? request.name : 'New garment'));
        if (mine !== undefined) setSelectedGarmentId(mine.id);
      },
    );
  }, [garmentSave, spec.id, spec.projectId, spec.garments, refreshIdentities]);

  /** Remove one garment. Its allowances go with it and nothing else does — the
   * measurements are the actor's and belong to no garment. */
  const removeGarment = useCallback((garmentId: string) => {
    garmentSave.triggerNow(
      () => json<MeasurementSpecificationDetail>(
        `/api/measurement-specs/${spec.id}/garments/${garmentId}`, { method: 'DELETE' },
      ),
      (result) => {
        setSpec(result);
        setSelectedGarmentId((current) => (current === garmentId ? null : current));
      },
    );
  }, [garmentSave, spec.id]);

  /** A garment's own name, type, fit, order or visibility. The legacy garment
   * writes to the specification's columns; the same patch, a different URL. */
  const saveGarment = useCallback((garmentId: string, patch: Record<string, unknown>) => {
    const url = garmentId === LEGACY_GARMENT_ID
      ? `/api/measurement-specs/${spec.id}`
      : `/api/measurement-specs/${spec.id}/garments/${garmentId}`;
    garmentSave.triggerNow(
      () => json<MeasurementSpecificationDetail>(url, {
        method: 'PATCH', body: JSON.stringify(patch),
      }),
      (result) => setSpec(result),
    );
  }, [garmentSave, spec.id]);

  const saveRange = useCallback((patch: Record<string, unknown>) => {
    range.triggerNow(
      () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH', body: JSON.stringify(patch),
      }),
      (result) => setSpec(result),
    );
  }, [range, spec.id]);

  /** What the body simulation reads: the table's own POMs, plus whatever has
   * been typed since the last confirmed save. Recomputed only when one of the
   * three actually changes — this runs on every keystroke by design. */
  const livePoms = useMemo(
    () => withLiveEdits(spec.poms, liveEdits, spec.sizeLabels, spec.baseSizeLabel),
    [spec.poms, liveEdits, spec.sizeLabels, spec.baseSizeLabel],
  );

  /**
   * Measurements with NO region from either explicit source — not their own
   * `bodyRegion`, not the library entry's. Those, and only those, are the
   * rows `regionFor` can still reach its name fallback for, which is exactly
   * what the note below this count claims. Counting anything wider would make
   * the sentence false for a row the library already tags.
   */
  /**
   * ── THE ALLOWANCES THIS TABLE READS, AND WHERE THEY COME FROM ──
   *
   * The SAME `easeFor` the simulation and the production sheet call, on the
   * same three fields of the same specification. The table does not compute an
   * allowance; it looks one up, and every Body/Ease/Garment figure below comes
   * out of `fitForPom` rather than out of a `+` written in JSX.
   *
   * Recomputed when the costume or the fit changes, which is why picking a
   * garment in the panel moves these columns without a save landing first.
   */
  /**
   * ── THE COSTUME, RESOLVED ONCE ──
   *
   * `resolveGarments` turns a specification into a list of garments whether it
   * has explicit rows or only its own two columns, so nothing below this line —
   * not the table, not the panel, not the print sheet — ever branches on which
   * kind it is.
   */
  const garments = useMemo(() => resolveGarments(spec), [spec]);

  /**
   * WHICH GARMENT THE TABLE IS ABOUT. Pure UI state (§43): it never reaches a
   * POM value, a body measurement, an anchor, a calibration or a grade. It
   * decides which allowances the Ease and Garment columns show, and nothing
   * else.
   *
   * Held as an id and RESOLVED against the current list on every render rather
   * than kept as an object, so deleting the active garment falls back to the
   * first one instead of leaving a selection pointing at a row that is gone.
   */
  const [selectedGarmentId, setSelectedGarmentId] = useState<string | null>(null);
  const activeGarment = useMemo(
    () => garments.find((g) => g.id === selectedGarmentId) ?? garments[0],
    [garments, selectedGarmentId],
  );
  const activeGarmentId = activeGarment?.id ?? LEGACY_GARMENT_ID;

  /** The active garment paired with the allowances it produces — the unit
   * `fitForPom` takes, so the table's Ease and Garment columns are that
   * garment's and cannot be another's. */
  const activeFit = useMemo(
    () => garmentFit(activeGarment ?? {
      id: LEGACY_GARMENT_ID, name: 'Costume', type: null, fit: 'regular',
      visible: true, overrides: {}, fromSpecification: true,
      identity: null, identityDefaults: {}, fitSource: 'own',
    }, BODY_REGIONS_HEAD_TO_TOE),
    [activeGarment],
  );

  /**
   * How many measurements share each region — the count the FIGURE averages.
   * A row whose region carries more than one measurement says so, because the
   * croquis has one chest and the table may hold two chest measurements, and
   * that is a difference in question rather than a disagreement in answer.
   */
  const regionCounts = useMemo(() => {
    const counts: Partial<Record<BodyRegion, number>> = {};
    for (const [region, entry] of Object.entries(bodyByRegion(livePoms, spec.baseSizeLabel))) {
      if (entry !== undefined) counts[region as BodyRegion] = entry.count;
    }
    return counts;
  }, [livePoms, spec.baseSizeLabel]);

  /** The live poms by id — so a row can be rendered from `spec.poms` and still
   * derive its garment figure from the value the user has just typed. */
  const liveById = useMemo(() => new Map(livePoms.map((p) => [p.id, p])), [livePoms]);

  const untaggedCount = useMemo(
    () => spec.poms.filter((p) => p.bodyRegion === null && p.pomBodyRegion === null).length,
    [spec.poms],
  );

  const locked = spec.status === 'final';
  const characterMode = spec.characterId !== null;
  /** The single source of truth for what the workspace SHOWS — the table
   * shape, AND (see the mode-switching block below) the two mode chips'
   * active state. Only true once the range has ACTUALLY been collapsed to
   * one label; a spec that is tagged to a character but still carries a
   * real multi-size range (populated before the tag was confirmed) reads as
   * Generic here, honestly, rather than a chip claiming a shape the table
   * does not have. */
  const characterTable = characterMode && spec.sizeLabels.length === 1;

  /**
   * A purely local display choice — WHICH panels render, never how a
   * measurement is stored or calculated (a POM keeps its own `view` no
   * matter which panels happen to be on screen). Switching layout re-derives
   * `activeViews` from whatever was already showing, so toggling Triple →
   * Single → Triple never loses "which view was I looking at."
   */
  const setLayout = useCallback((next: CanvasLayout) => {
    setLayoutState(next);
    setActiveViews((current) => {
      if (next === 'triple') return [...VIEWS];
      if (next === 'single') return [current[0] ?? 'front'];
      if (current.length >= 2) return current.slice(0, 2);
      const fill = VIEWS.find((v) => !current.includes(v)) ?? 'side';
      return [...current, fill].slice(0, 2);
    });
  }, []);

  const toggleView = useCallback((view: SketchView) => {
    if (layout === 'single') { setActiveViews([view]); return; }
    if (layout === 'triple') return;
    setActiveViews((current) => {
      if (current.includes(view)) {
        return current.length > 1 ? current.filter((v) => v !== view) : current;
      }
      if (current.length < 2) return [...current, view];
      return [current[1] ?? view, view];
    });
  }, [layout]);

  const addSize = useCallback(() => {
    const label = newSize.trim();
    if (label === '' || spec.sizeLabels.includes(label)) return;
    setNewSize('');
    saveRange({ sizeLabels: [...spec.sizeLabels, label], baseSizeLabel: spec.baseSizeLabel });
  }, [newSize, spec.sizeLabels, spec.baseSizeLabel, saveRange]);

  const removeSize = useCallback((label: string) => {
    if (label === spec.baseSizeLabel || spec.sizeLabels.length <= 1) return;
    saveRange({ sizeLabels: spec.sizeLabels.filter((s) => s !== label), baseSizeLabel: spec.baseSizeLabel });
  }, [spec.sizeLabels, spec.baseSizeLabel, saveRange]);

  const setBase = useCallback((label: string) => {
    if (label === spec.baseSizeLabel) return;
    saveRange({ sizeLabels: spec.sizeLabels, baseSizeLabel: label });
  }, [spec.sizeLabels, spec.baseSizeLabel, saveRange]);

  /**
   * ── MODE SWITCHING: NEVER A SILENT SEMANTIC CONVERSION ──
   *
   * `characterTable` (below) is the single source of truth for what the
   * table currently SHOWS — the two mode chips read it too, not the raw
   * presence of `characterId`, so the UI can never claim "Character
   * Measurements" while actually rendering the five-size grid, or the
   * reverse. That mismatch was the exact bug this replaces: previously the
   * chip mirrored `characterId !== null` on its own, which could go true
   * while `sizeLabels` was still a real multi-size range underneath it.
   *
   * Three primitives, each named for exactly what it touches:
   *  - `retagCharacter`  — ONLY `characterId`. Never deletes a cell, because
   *    it never changes which cells exist. Safe to call any time.
   *  - `reshapeToCharacter` — collapses the range to one label. Safe on an
   *    EMPTY spec (nothing to lose) or when the range is ALREADY one label
   *    (a rename — `recalculatePomValues` deletes the old label's cell and
   *    computes the new one fresh, but a single-label range always
   *    recalculates to the same `baseValueCm`, so the number survives even
   *    though the row underneath it technically changes). On a REAL
   *    multi-size range it would silently drop every size but the base —
   *    so nothing below calls it in that case without confirmation first.
   *  - `reshapeToGeneric` — expands to the standard range. Always safe: it
   *    only ever ADDS size columns, all seeded from the value already
   *    stored, so there is nothing to lose calling it, ever.
   *
   * `requestGenericMode`/`requestCharacterMode` are what the UI actually
   * calls; they pick the safe primitive when no data is at risk, and open
   * `confirmSwitch` — a plain "here's exactly what will and won't happen"
   * popover, never a browser `confirm()` — the one time an action WOULD
   * otherwise reinterpret real per-size data. `confirmModeSwitch` always
   * resolves to `retagCharacter` on the "→ character" branch specifically
   * BECAUSE that is the one direction that can lose data — Continue still
   * never collapses a real range; it only tags it, so `spec.poms` is
   * provably unaffected by every path through this block, confirmed or not.
   */
  const [confirmSwitch, setConfirmSwitch] = useState<
    { to: 'generic' } | { to: 'character'; characterId: string } | null
  >(null);

  const retagCharacter = useCallback((characterId: string | null) => {
    saveHeaderNow({ characterId });
  }, [saveHeaderNow]);

  const reshapeToCharacter = useCallback((characterId: string) => {
    const label = characters.find((c) => c.id === characterId)?.canonicalName ?? 'Character';
    saveHeaderNow({ characterId, sizeLabels: [label], baseSizeLabel: label });
  }, [characters, saveHeaderNow]);

  const reshapeToGeneric = useCallback(() => {
    saveHeaderNow({ characterId: null, sizeLabels: GENERIC_SIZE_LABELS, baseSizeLabel: GENERIC_BASE_LABEL });
  }, [saveHeaderNow]);

  const requestCharacterMode = useCallback((characterId: string) => {
    if (characterId === '') return;
    if (spec.poms.length === 0 || characterTable) { reshapeToCharacter(characterId); return; }
    setConfirmSwitch({ to: 'character', characterId });
  }, [spec.poms.length, characterTable, reshapeToCharacter]);

  const requestGenericMode = useCallback(() => {
    if (spec.poms.length === 0) { reshapeToGeneric(); return; }
    if (!characterTable) { retagCharacter(null); return; }
    setConfirmSwitch({ to: 'generic' });
  }, [spec.poms.length, characterTable, reshapeToGeneric, retagCharacter]);

  const confirmModeSwitch = useCallback(() => {
    if (confirmSwitch === null) return;
    if (confirmSwitch.to === 'generic') reshapeToGeneric();
    else retagCharacter(confirmSwitch.characterId);
    setConfirmSwitch(null);
  }, [confirmSwitch, reshapeToGeneric, retagCharacter]);

  const cancelModeSwitch = useCallback(() => setConfirmSwitch(null), []);

  /**
   * ── FINALIZE: A WORKFLOW STATE, NEVER A DATA TRANSFORMATION ──
   *
   * Finalizing sends nothing but `{ status: 'final' }` — the same PATCH
   * shape this button already sent before this confirmation existed. No
   * value, grade, tolerance, override, coordinate, character link, or scene
   * link is touched; `locked` (below) is the ONLY thing that changes
   * behaviourally, by disabling the inputs that would otherwise let a
   * "finalized" number quietly drift.
   *
   * Only THIS direction is confirmed. Reopening is the recovery path for
   * "I finalized too early" — asking the user to confirm the one action
   * that UNDOES a mistake would be exactly the "trap the user" failure mode
   * the brief calls out, so Reopen stays the single, immediate click it
   * always was.
   *
   * ── RE-FINALIZATION, AND WHY NOTHING ELSE HAD TO CHANGE FOR IT ──
   *
   * The product question was: what happens when someone edits a finalized
   * spec? The answer already existed in this file before this task —
   * `locked` already disables every input that could change a number, and
   * "Reopen" is already the only door back in, already setting `status`
   * straight to `'draft'` in the same PATCH. That means editing a finalized
   * spec was NEVER silently possible, and reopening ALREADY both re-enables
   * editing and demotes the status in one atomic action — exactly the
   * "smallest clean implementation consistent with the existing
   * architecture" the brief asked for, not a new state machine bolted on
   * top. What this task actually added is making that story legible: the
   * `finalized-note` next to the status badge (below) says outright that
   * reopening returns the spec to Draft, so nobody has to infer it from a
   * button whose label just changes from "Finalize" to "Reopen".
   */
  const [confirmFinalize, setConfirmFinalize] = useState(false);

  const requestFinalize = useCallback(() => {
    if (locked) { saveHeaderNow({ status: 'draft' }); return; } // Reopen: immediate, never confirmed
    setConfirmFinalize(true);
  }, [locked, saveHeaderNow]);

  const confirmFinalizeAction = useCallback(() => {
    saveHeaderNow({ status: 'final' });
    setConfirmFinalize(false);
  }, [saveHeaderNow]);

  const cancelFinalize = useCallback(() => setConfirmFinalize(false), []);

  /**
   * Record a keystroke so the body simulation can render it now. Merged over
   * `spec.poms` by `withLiveEdits`; discarded by `replacePom` once the server
   * confirms this exact value.
   */
  const noteLiveEdit = useCallback((pomId: string, patch: LiveEdit) => {
    setLiveEdits((current) => {
      const existing = current[pomId];
      return {
        ...current,
        [pomId]: {
          ...existing,
          ...patch,
          cells: { ...existing?.cells, ...patch.cells },
        },
      };
    });
  }, []);

  /**
   * ── A MEASUREMENT WRITTEN FROM THE BODY SIMULATOR ──
   *
   * The same two steps the table's own value field takes: note the keystroke
   * so every surface renders it immediately, then save. There is no second
   * measurement state — the slider does not hold a number, it moves the POM.
   *
   * PENDING SAVES ARE KEYED BY POM, not held as one. `useAutosave` keeps a
   * single pending task, so dragging the chest slider and then the waist one
   * inside the same window would REPLACE the chest's save rather than delay it,
   * and the chest change would be live on screen and absent from the database
   * until something else happened to write it. A map keyed on the measurement
   * lets a later edit supersede only its own predecessor, which is the same
   * identity-not-position rule the rest of this codebase is built on.
   *
   * Stale responses need no handling here: `replacePom` below drops the live
   * overlay only where the server AGREES with it, so an older answer landing
   * late cannot pull a newer number backwards.
   */
  /* Each pending write carries where its number came from (0131): typed on
     the Body tab, a body-type preset, a reference's estimate, or Live Body's
     "Save these as the measurements". */
  const pendingBodyValues = useRef<Map<string, { cm: number; source: ValueSource }>>(new Map());
  const bodyValueTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (bodyValueTimer.current !== null) clearTimeout(bodyValueTimer.current);
  }, []);

  const replacePom = useCallback((updated: SpecificationPom) => {
    setSpec((current) => ({
      ...current, poms: current.poms.map((p) => (p.id === updated.id ? updated : p)),
    }));
    /**
     * Drop the overlay only where the server now AGREES with it. A response
     * can land while the user is still typing — that response answers an
     * older keystroke, and clearing wholesale would snap the figure back to a
     * value the user has already moved past, then forward again when the next
     * save lands. Comparing instead means the overlay survives exactly as
     * long as it is still newer than the server.
     */
    setLiveEdits((current) => {
      const edit = current[updated.id];
      if (edit === undefined) return current;
      const remaining: LiveEdit = {};
      if (edit.baseValueCm !== undefined && edit.baseValueCm !== updated.baseValueCm) {
        remaining.baseValueCm = edit.baseValueCm;
      }
      if (edit.gradeIncrementCm !== undefined && edit.gradeIncrementCm !== updated.gradeIncrementCm) {
        remaining.gradeIncrementCm = edit.gradeIncrementCm;
      }
      const cells: Record<string, number> = {};
      for (const [label, valueCm] of Object.entries(edit.cells ?? {})) {
        if (updated.values[label]?.valueCm !== valueCm) cells[label] = valueCm;
      }
      if (Object.keys(cells).length > 0) remaining.cells = cells;
      if (remaining.baseValueCm === undefined && remaining.gradeIncrementCm === undefined
          && remaining.cells === undefined) {
        const { [updated.id]: _done, ...rest } = current;
        return rest;
      }
      return { ...current, [updated.id]: remaining };
    });
  }, []);

  /**
   * ── UNDO/REDO: SCOPED TO WHAT CAN BE REVERSED LOSSLESSLY ──
   *
   * Covers placing a measurement and dragging its points — the two actions
   * a live pointer produces by accident. Deliberately does NOT cover
   * deleting one: undoing a delete would mean resurrecting a POM with its
   * exact old id and label, but labels are re-sequenced server-side across
   * all three views on every delete (see `removePom`'s own comment) — there
   * is no "old label" left to restore once that has run. Delete stays a
   * direct, immediate action via its own button, the same as it always was.
   *
   * A flat stack, not per-view: measurements already cross views (the
   * marker-label sequence is shared), so the undo history does too — undo
   * always reverses the single most recent action, wherever it happened.
   * `recordAction` clears `future` the same way every real undo/redo
   * implementation does — a new action after an undo makes "redo" back to
   * the undone state meaningless, so that path is discarded, not kept
   * around to surprise a later redo click.
   */
  const [past, setPast] = useState<CanvasAction[]>([]);
  const [future, setFuture] = useState<CanvasAction[]>([]);

  /**
   * The body sliders' own save state. This path deliberately does NOT use
   * `useAutosave` — that hook holds one pending task, so a second slider would
   * cancel the first one's save — so it has no `SaveState` of its own, and
   * without one the surface writes to the database with nothing on screen
   * saying so. Tracked here, beside the writes it describes, and rendered by
   * the existing `SaveDot`; the simulator is handed the ELEMENT, so no second
   * indicator exists to disagree with this one.
   */
  const [bodySave, setBodySave] = useState<SaveState>('idle');

  /** The projection's before-picture. Here rather than in the simulator so it
   * survives the Photo/Live Body tab switch, which unmounts that component —
   * see `BodySimulatorProps.reference`. */
  const [bodyReference, setBodyReference] = useState<WarpReference | null>(null);
  /** Adds regions the reference has not seen yet; never changes one it has. */
  const extendBodyReference = useCallback((found: WarpReference) => {
    setBodyReference((current) => mergeReference(current, found));
  }, []);
  /**
   * WHAT LIVE BODY'S SLIDERS SAY, AND NOTHING ELSE SAYS (14g). The sliders move
   * this and never a measurement; "Save these as the measurements" is the only
   * write. Here, beside the reference and for the same reason: switching to
   * another tab unmounts Live Body, and a projection that silently vanished on
   * a glance at the Photo tab would be a preview that quietly stops previewing.
   */
  const [bodyProjection, setBodyProjection] = useState<WarpReference>({});

  /**
   * ── WHICH STAND-IN PHOTOGRAPH, WHEN THE ACTOR HAS NONE (lib/stand-ins.ts) ──
   *
   * Only for a specification marked woman or man; otherwise the mannequin. The
   * figure is chosen from the BEFORE-picture's measurements, not the live ones:
   * the projection redraws the picture by the ratio of now to before, so the
   * picture has to show the before. A figure that followed every keystroke
   * would swap bodies under the projection and count the change twice. A
   * person can pick another figure; the pick is this screen's only, never saved.
   */
  const [standInPick, setStandInPick] = useState<string | null>(null);
  const standInBody = useMemo(() => {
    if (bodyReference !== null) return bodyReference;
    const byRegion = bodyByRegion(livePoms, spec.baseSizeLabel);
    const out: WarpReference = {};
    for (const region of WARP_REGIONS) {
      const entry = byRegion[region];
      if (entry !== undefined) out[region] = entry.cm;
    }
    return out;
  }, [bodyReference, livePoms, spec.baseSizeLabel]);
  const standInOf = standInKind(spec.simulationBodyKind);
  const standIn = useMemo(() => {
    if (standInOf === null) return null;
    const picked = standInPick === null ? null : standInById(standInPick);
    const closest = closestStandIn(standInOf, standInBody);
    const basis: StandInBasis = standInMeasured(standInBody) ? 'closest' : 'unmeasured';
    return picked !== null && picked.kind === standInOf
      ? { figure: picked, basis: picked.id === closest.id ? basis : 'chosen' as const }
      : { figure: closest, basis };
  }, [standInOf, standInPick, standInBody]);
  /** One stable object per side, so the simulator's bands are not rebuilt on every render. */
  const standInBySide = useMemo(() => {
    if (standIn === null) return null;
    const side = (view: 'front' | 'side' | 'back') => ({
      name: standInName(standIn.figure), bands: standInWarpBands(standInBands(standIn.figure, view)), why: STAND_IN_WHY[standIn.basis],
    });
    return { front: side('front'), side: side('side'), back: side('back') };
  }, [standIn]);
  /*
   * ── TAKEN FROM THE SAVED MEASUREMENTS THE PAGE OPENED WITH ──
   *
   * It used to be taken by Live Body when that tab first opened, from the LIVE
   * values. Measurements edited anywhere before that — the Body tab, the table
   * — became the before-picture: every ratio read 1.000 and neither photograph
   * moved, while the outline had.
   *
   * ONCE, from the specification as loaded. Not from later saves: a
   * measurement is created with the length of the line drawn on the sketch and
   * only then given its real value, so "the first value saved" is a sketch
   * length, not a body. A specification that opened with no girths gets its
   * reference when a surface that redraws the photograph first opens — see
   * `ActorReferenceWorkspace` — which is what Live Body always did.
   */
  const loadedPoms = useRef(spec.poms);
  const loadedSize = useRef(spec.baseSizeLabel);
  useEffect(() => {
    const saved = bodyByRegion(loadedPoms.current, loadedSize.current);
    const found: WarpReference = {};
    for (const region of WARP_REGIONS) {
      const entry = saved[region];
      if (entry !== undefined) found[region] = entry.cm;
    }
    extendBodyReference(found);
  }, [extendBodyReference]);

  const setBodyValue = useCallback((pomId: string, valueCm: number, source: ValueSource = 'typed') => {
    noteLiveEdit(pomId, { baseValueCm: valueCm });
    pendingBodyValues.current.set(pomId, { cm: valueCm, source });
    setBodySave('dirty');
    if (bodyValueTimer.current !== null) clearTimeout(bodyValueTimer.current);
    bodyValueTimer.current = setTimeout(() => {
      const batch = [...pendingBodyValues.current.entries()];
      pendingBodyValues.current.clear();
      setBodySave('saving');
      void Promise.allSettled(batch.map(([id, write]) => json<SpecificationPom>(
        `/api/measurement-specs/${spec.id}/poms/${id}`,
        { method: 'PATCH', body: JSON.stringify({ baseValueCm: write.cm, valueSource: write.source }) },
      ).then(replacePom))).then((results) => {
        /* One failure is a failure. The live overlay still holds every value,
           so the screen stays truthful about what the user asked for, and the
           next edit retries — but "some of that did not reach the database" is
           not something to keep to ourselves. */
        setBodySave(results.some((r) => r.status === 'rejected') ? 'error' : 'saved');
      });
    }, 400);
  }, [noteLiveEdit, replacePom, spec.id]);

  const recordAction = useCallback((action: CanvasAction) => {
    setPast((p) => [...p, action]);
    setFuture([]);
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

  /** The bare POST — pulled out of the two-click handler so undo/redo can
   * create a measurement from known coordinates without going through the
   * "click once, wait for a second click" state machine, which only makes
   * sense for a live pointer. */
  const createPom = useCallback((
    view: SketchView, startX: number, startY: number, endX: number, endY: number,
  ): Promise<SpecificationPom> => json<SpecificationPom>(`/api/measurement-specs/${spec.id}/poms`, {
    method: 'POST',
    /**
     * Semantics travel WITH the creation, in the same request that makes the
     * row — not as a follow-up PATCH. A measurement that exists for even one
     * render without knowing its own region is the bug this phase fixes; two
     * requests would reintroduce it as a window rather than a state.
     */
    body: JSON.stringify({
      view, startX, startY, endX, endY,
      bodyRegion: draftRegion,
      measurementType: proposedTypeFor(draftRegion),
    }),
  }).then((created) => {
    setSpec((current) => ({ ...current, poms: [...current.poms, created] }));
    return created;
  }), [spec.id, draftRegion]);

  /**
   * The two-click state machine, spanning three panels. A first click on ANY
   * armed panel records a pending point tagged with WHICH panel it was on
   * (rendered by MeasurementCanvas as a "?" marker on that panel only); the
   * second click must land on that SAME panel to complete the measurement —
   * a POM's two points share one `view`, so clicking a different panel
   * instead restarts the pending point there rather than drawing a line
   * across two coordinate spaces. No form in between, no name required yet.
   */
  const handleCanvasClick = useCallback((view: SketchView, x: number, y: number) => {
    if (pendingStart === null || pendingStart.view !== view) {
      setPendingStart({ view, x, y });
      return;
    }
    const start = pendingStart;
    setPendingStart(null);
    setCreateError(null);
    createPom(view, start.x, start.y, x, y).then((created) => {
      recordAction({
        kind: 'create', view, startX: start.x, startY: start.y, endX: x, endY: y, pomId: created.id,
      });
      setSelectedPomId(created.id);
      setArmed(false);
      flashAdded();
    }).catch((cause: unknown) => {
      setCreateError(cause instanceof Error ? cause.message : String(cause));
      setArmed(false);
    });
  }, [pendingStart, createPom, flashAdded, recordAction]);

  /**
   * The canvas already resolved WHICH interaction happened — moving one
   * endpoint, or stretching both symmetrically from the middle handle — into
   * a plain new coordinate set, so this only has to forward it. A pure
   * "apply these coordinates" primitive, deliberately without any history
   * recording of its own — undo/redo call this directly to REPLAY a move,
   * and recording THAT would corrupt the history instead of restoring it.
   * The live-drag path records separately, in `recordAndMove` below.
   */
  const handleMovePoints = useCallback((pomId: string, coords: PomCoords) => {
    moveSave.triggerNow(
      () => json<SpecificationPom>(`/api/measurement-specs/${spec.id}/poms/${pomId}`, {
        method: 'PATCH', body: JSON.stringify(coords),
      }).catch((cause: unknown) => {
        /*
         * THE SERVER'S OWN WORDS, TO THE CONSOLE, BEFORE RETHROWING.
         *
         * `json()` throws an Error carrying `body.error` — "that measurement is
         * longer than this spec can store", "startX, startY, endX and endY must
         * all be provided together". The old `.catch(() => {})` discarded
         * exactly that, and it cost a CI investigation: the trace showed a 400
         * with no body, so which of the route's branches fired was unknowable
         * from the artifact.
         *
         * Rethrown so `useAutosave` still reaches its error state — this logs,
         * it does not handle.
         */
        // eslint-disable-next-line no-console
        console.error(
          `[measurement-spec] move refused for pom ${pomId}:`,
          cause instanceof Error ? cause.message : cause,
        );
        throw cause;
      }),
      replacePom,
    );
  }, [spec.id, replacePom, moveSave]);

  /**
   * The drag handler actually wired to the canvas: captures the point's
   * PRE-drag coordinates from the current spec (the only place they still
   * exist once the drag itself has already moved the on-screen line),
   * records that as an undoable action, and then applies the move via the
   * same primitive undo/redo use to replay it.
   */
  const recordAndMove = useCallback((pomId: string, coords: PomCoords) => {
    const previous = spec.poms.find((p) => p.id === pomId);
    if (previous !== undefined) {
      recordAction({
        kind: 'move',
        pomId,
        from: {
          startX: previous.startX ?? 0, startY: previous.startY ?? 0,
          endX: previous.endX ?? 0, endY: previous.endY ?? 0,
        },
        to: coords,
      });
    }
    handleMovePoints(pomId, coords);
  }, [spec.poms, handleMovePoints, recordAction]);

  /**
   * Reads `past`/`future` from the closure rather than a `setPast` updater
   * function on purpose: the DELETE and POST this has to fire are side
   * effects, and a setState updater is expected to be pure — React 18 Strict
   * Mode intentionally double-invokes one to catch exactly that mistake,
   * which would fire the API call twice in dev. (The same trap bit the
   * canvas's own auto-fit-zoom effect earlier in this feature; same fix
   * here — do the side effect in the event handler, keep the setState calls
   * to plain, repeatable array-shape updates.)
   */
  const undo = useCallback(() => {
    const action = past.at(-1);
    if (action === undefined) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [...f, action]);
    if (action.kind === 'move') {
      handleMovePoints(action.pomId, action.from);
    } else {
      void removePom(action.pomId);
    }
  }, [past, handleMovePoints, removePom]);

  /**
   * Redoing a 'create' re-POSTs the same coordinates rather than restoring
   * the undone POM by id — undo already deleted it, and a delete is not
   * reversible (see `recordAction`'s doc comment). This still lands on the
   * same marker label the original had, because `recordAction` clears
   * `future` on any new action: redo is only ever reachable immediately
   * after its matching undo, with nothing else having changed the sequence
   * in between. The action is rewritten with the NEW id before going back
   * onto `past`, so a following undo targets the record that actually
   * exists rather than the one undo just deleted.
   */
  const redo = useCallback(() => {
    const action = future.at(-1);
    if (action === undefined) return;
    setFuture((f) => f.slice(0, -1));
    if (action.kind === 'move') {
      handleMovePoints(action.pomId, action.to);
      setPast((p) => [...p, action]);
    } else {
      createPom(action.view, action.startX, action.startY, action.endX, action.endY).then((created) => {
        setPast((p) => [...p, { ...action, pomId: created.id }]);
      }).catch(() => { /* surfaced via the canvas status bar on the next action */ });
    }
  }, [future, handleMovePoints, createPom]);

  /** Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z — skipped while an input, select, or
   * textarea has focus, so undoing a drag never eats a keystroke out of the
   * name field or the notes column mid-type. */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const active = document.activeElement;
      const tag = active?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo]);

  /**
   * Uploads a reference photo for the GIVEN view, reusing the exact
   * presigned-upload path scripts already use.
   */
  /**
   * THE PRESIGNED-UPLOAD PATH scripts already use, and the only way bytes
   * leave this editor: hash, ask for a PUT, put. Returns the DIGEST — the one
   * thing the API takes back; the storage key is derived server-side from the
   * org and project it verified, so no response field is ever echoed.
   */
  const uploadBytes = useCallback(async (file: File): Promise<string> => {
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
    /*
     * ONLY THE URL. The response still carries `storageKey`; sending it back
     * is what the API now refuses. The digest is enough — the server derives
     * the same key from it, and cannot be pointed at another org's prefix.
     */
    const { url } = await presign.json() as { url: string; storageKey: string };
    const put = await fetch(url, { method: 'PUT', body: file });
    if (!put.ok) throw new Error('The image did not finish uploading. Try again.');
    return digest;
  }, []);
  const uploadSketchImage = useCallback(async (view: SketchView, file: File) => {
    setUploadBusy(view);
    setUploadError(null);
    try {
      const digest = await uploadBytes(file);
      const updated = await json<MeasurementSpecificationDetail>(`/api/measurement-specs/${spec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [IMAGE_KEY_FIELD[view]]: digest }),
      });
      setSpec(updated);
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setUploadBusy(null);
    }
  }, [spec.id, uploadBytes]);
  /**
   * A REFERENCE PICTURE for a view (0069): the same bytes path, then a PUT to
   * the view's reference rather than a PATCH to the specification, because a
   * reference is a row of its own with the marks hanging off it. Throws rather
   * than setting `uploadError`: the workspace reports the failure beside the
   * picture it is about, and keeps the picture on screen for the session.
   */
  const uploadReferenceImage = useCallback(
    async (view: BodyView, file: File, source: ReferenceSource): Promise<void> => {
      const digest = await uploadBytes(file);
      const updated = await json<MeasurementSpecificationDetail>(
        `/api/measurement-specs/${spec.id}/references/${view}`,
        { method: 'PUT', body: JSON.stringify({ imageSha256: digest, source }) },
      );
      setSpec(updated);
    },
    [spec.id, uploadBytes],
  );

  /** Clears a view's reference photo back to the plain grid. The API
   * already accepts an explicit `null` here to clear the column — this was
   * simply never wired to a button; see `readImageKey`'s own comment on the
   * measurement-specs route for the "unchanged" vs `null` distinction that
   * makes this safe to send without touching the OTHER two views' images. */
  const removeSketchImage = useCallback((view: SketchView) => {
    saveHeaderNow({ [IMAGE_KEY_FIELD[view]]: null });
  }, [saveHeaderNow]);

  const deleteSpec = useCallback(async () => {
    setDeleteBusy(true);
    try {
      await fetch(`/api/measurement-specs/${spec.id}`, { method: 'DELETE' });
      router.push('/measurements/specs');
    } finally {
      setDeleteBusy(false);
    }
  }, [spec.id, router]);

  const statusText = justAdded
    ? 'Measurement added.'
    : !armed
      ? 'Add POM: click two points — value auto-fills from the grid. Override in the table if needed.'
      : pendingStart === null
        ? 'Click the first point.'
        : 'Click the second point.';

  return (
    <section className="spec-editor" data-testid="spec-editor" ref={editorRef}>
      <header className="spec-editor__head">
        <div className="spec-editor__mode" role="group" aria-label="Measurement mode">
          <span className="popover-anchor">
            <button
              type="button"
              className={`chip${!characterTable ? ' is-active' : ''}`}
              aria-pressed={!characterTable}
              data-testid="mode-generic"
              disabled={locked}
              onClick={requestGenericMode}
            >
              Generic Size Chart
            </button>
            <button
              type="button"
              className={`chip${characterTable ? ' is-active' : ''}`}
              aria-pressed={characterTable}
              data-testid="mode-character"
              disabled={locked || characters.length === 0}
              title={characters.length === 0 ? 'No characters in this project yet' : undefined}
              onClick={() => requestCharacterMode(spec.characterId ?? characters[0]?.id ?? '')}
            >
              Character Measurements
            </button>
            {characterMode && !characterTable ? (
              // The honest hybrid state: a character is tagged, but the table
              // is still a real multi-size chart — never claimed as
              // "Character Measurements" above, so this is the only place
              // that fact is visible.
              <span className="spec-editor__mode-note" data-testid="mode-tag-note">
                tagged to {spec.characterName ?? 'a character'}
              </span>
            ) : null}
            {confirmSwitch !== null ? (
              <div className="guide-popover guide-popover--wide" data-testid="mode-switch-confirm" role="dialog">
                <h3>
                  {confirmSwitch.to === 'character' ? 'Tag this specification to a character?' : 'Switch to Generic Size Chart?'}
                </h3>
                <p className="guide-popover__body">
                  {confirmSwitch.to === 'character'
                    ? `This specification already has a full size range with real measurement data. Tagging it to ${characters.find((c) => c.id === confirmSwitch.characterId)?.canonicalName ?? 'this character'} will not delete or collapse that data — it stays a size chart, now attributed to them.`
                    : `This holds ${spec.characterName ?? 'this character'}'s own measured values. Switching to Generic keeps that number as the base size and opens the full size range — nothing is deleted.`}
                </p>
                <div className="guide-popover__actions">
                  <button type="button" className="button button--ghost" data-testid="mode-switch-cancel" onClick={cancelModeSwitch}>
                    Cancel
                  </button>
                  <button type="button" className="button button--primary" data-testid="mode-switch-continue" onClick={confirmModeSwitch}>
                    Continue
                  </button>
                </div>
              </div>
            ) : null}
          </span>

          <span className="spec-editor__section-toggle" role="group" aria-label="Section">
            {(['upper', 'bottom'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`chip${spec.section === s ? ' is-active' : ''}`}
                aria-pressed={spec.section === s}
                data-testid={`section-${s}`}
                disabled={locked}
                onClick={() => {
                  const next: SpecificationSection | null = spec.section === s ? null : s;
                  setSpec((c) => ({ ...c, section: next }));
                  saveHeaderNow({ section: next });
                }}
              >
                {s === 'upper' ? 'Upper Body' : 'Bottom'}
              </button>
            ))}
          </span>

          <span className={`spec-editor__status-badge is-${spec.status}`} data-testid="spec-status">
            {spec.status === 'final' ? 'Finalized' : 'Draft'}
          </span>
          {locked ? (
            // Always visible next to the status itself, not buried only in
            // the canvas's own status bar — editing is disabled on purpose,
            // and reopening is what both re-enables it AND is what returns
            // this specification to Draft; see the Finalize button's own
            // doc comment for why that single action covers both.
            <span className="spec-editor__mode-note" data-testid="finalized-note">
              Reopen to edit — this returns it to Draft
            </span>
          ) : null}
        </div>

        <div className="meta-bar">
          <label className="field field--wide" htmlFor="spec-editor-name">
            <span className="field__label">Name</span>
            <span className="field__wrap">
              <input
                id="spec-editor-name"
                className="field__input"
                data-testid="spec-editor-name"
                value={spec.name}
                disabled={locked}
                onChange={(e) => {
                  const name = e.target.value;
                  setSpec((current) => ({ ...current, name }));
                  saveText(nameSave, { name });
                }}
                /*
                 * FLUSH ON BLUR. Leaving a field is the user finishing with it,
                 * so there is nothing left to coalesce — and it is what makes
                 * the printable link safe without intercepting it: the blur
                 * fires before navigation, so the PATCH is already on the wire.
                 *
                 * Intercepting the `<a target="_blank">` was the alternative and
                 * is worse: a popup opened after an `await` is outside the user
                 * gesture and browsers block it.
                 *
                 * WHAT THIS DOES NOT CLOSE. It shrinks the window from 700ms to
                 * NETWORK LATENCY — it does not remove it. The printable route
                 * reads the API at open time, so a sheet opened while the PATCH
                 * is still in flight can still render the old value. Narrower,
                 * not gone, and nobody should later read this as "the race is
                 * fixed".
                 */
                onBlur={() => nameSave.flush()}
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
                disabled={locked}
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
                  saveHeaderNow(patch);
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
            <span className="field__label">Character <em>(optional)</em></span>
            <span className="field__wrap">
              <select
                id="spec-editor-character"
                className="field__input"
                data-testid="spec-editor-character"
                value={spec.characterId ?? ''}
                disabled={locked}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id === '') { requestGenericMode(); return; }
                  requestCharacterMode(id);
                }}
              >
                <option value="">General size chart</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>{c.canonicalName}</option>
                ))}
              </select>
            </span>
          </label>

          <MeasurementStandardSelect
            value={standard}
            savedUnit={openedUnit}
            testIdPrefix="spec-unit"
            onChange={(next, nextUnit) => {
              setStandard(next);
              if (nextUnit === unit) return;
              setUnit(nextUnit);
              saveHeaderNow({ preferredUnit: nextUnit });
            }}
          />
          <StatusBadge state={headerState} testId="spec-header-save" />
        </div>

        <div className="meta-bar spec-editor__context">
          <label className="field field--wide" htmlFor="spec-editor-scene">
            <span className="field__label">Scene <em>(optional)</em></span>
            <ScenePicker
              projectId={spec.projectId}
              scripts={scripts}
              spec={spec}
              locked={locked}
              onSetScene={(sceneId) => {
                setSpec((c) => ({ ...c, sceneId, sceneSlug: null, sceneLocation: null }));
                saveHeaderNow({ sceneId });
              }}
            />
          </label>
          <label className="field field--wide" htmlFor="spec-editor-location">
            <span className="field__label">
              Location <em>{spec.sceneLocation !== null ? `(from scene: ${spec.sceneLocation})` : '(optional)'}</em>
            </span>
            <span className="field__wrap">
              <input
                id="spec-editor-location"
                className="field__input"
                data-testid="spec-editor-location"
                placeholder="Free text — works even with no scene"
                value={spec.locationNote ?? ''}
                disabled={locked}
                onChange={(e) => {
                  const locationNote = e.target.value === '' ? null : e.target.value;
                  setSpec((c) => ({ ...c, locationNote }));
                  saveText(locationSave, { locationNote });
                }}
                /*
                 * FLUSH ON BLUR. Leaving a field is the user finishing with it,
                 * so there is nothing left to coalesce — and it is what makes
                 * the printable link safe without intercepting it: the blur
                 * fires before navigation, so the PATCH is already on the wire.
                 *
                 * Intercepting the `<a target="_blank">` was the alternative and
                 * is worse: a popup opened after an `await` is outside the user
                 * gesture and browsers block it.
                 *
                 * WHAT THIS DOES NOT CLOSE. It shrinks the window from 700ms to
                 * NETWORK LATENCY — it does not remove it. The printable route
                 * reads the API at open time, so a sheet opened while the PATCH
                 * is still in flight can still render the old value. Narrower,
                 * not gone, and nobody should later read this as "the race is
                 * fixed".
                 */
                onBlur={() => locationSave.flush()}
              />
            </span>
          </label>
        </div>
      </header>

      {!characterTable ? (
        <div className="spec-editor__sizes">
          <span className="control-group__label">Size range · click a size to make it the base</span>
          <div className="chip-row" data-testid="size-chips">
            {spec.sizeLabels.map((label) => (
              <span key={label} className="size-chip-wrap">
                <button
                  type="button"
                  className={`chip${label === spec.baseSizeLabel ? ' is-active' : ''}`}
                  aria-pressed={label === spec.baseSizeLabel}
                  data-testid={`size-chip-${label}`}
                  disabled={locked}
                  onClick={() => setBase(label)}
                  title={label === spec.baseSizeLabel ? 'Base size' : 'Set as base size'}
                >
                  {label}
                  {label === spec.baseSizeLabel ? <span className="chip__base-tag"> (base)</span> : null}
                </button>
                {spec.sizeLabels.length > 1 && label !== spec.baseSizeLabel && !locked ? (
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
            {!locked ? (
              <>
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
              </>
            ) : null}
            <StatusBadge state={range.state} />
          </div>
        </div>
      ) : null}

      {/*
        ── ONE ACTOR WORKSPACE, FULL WIDTH, ABOVE EVERYTHING ──

        This used to be two sections: an actor reference here, and a "Body
        Simulation" panel down in the rail carrying its own photograph, its own
        tools and its own points. The rail is why the duplicate existed at all —
        a photograph somebody has to click precisely on cannot be 200px wide, so
        the second surface grew where there was room for it.

        Now the croquis is passed INTO the workspace as its Simulation mode, so
        both renderings share one selection, one view and one set of controls.
        The technical sketch below is a different subject — a garment, not a
        body — and stays where it is.
      */}
      <CollapsibleSection title="Actor Fitting & Measurement">
        <ActorReferenceWorkspace
          spec={spec}
          unit={unit}
          locked={locked}
          selectedPomId={selectedPomId}
          uploadBusy={uploadBusy}
          onSpecChanged={setSpec}
          onSelectPom={setSelectedPomId}
          onUploadPhoto={uploadSketchImage}
          onRemovePhoto={removeSketchImage}
          onUploadReference={uploadReferenceImage}
          /* The reference the anatomical landmarks sit on before anybody has
             uploaded anything. The SAME stand-in the projection falls back to,
             from the same constant — a second drawing for a second surface is
             two figures to keep in step. */
          standInImageUrl={standIn === null ? FALLBACK_ACTOR_IMAGE : standInSrc(standIn.figure, 'front')}
          {...(standIn === null ? {} : { standIn: {
            name: standInName(standIn.figure),
            why: STAND_IN_WHY[standIn.basis],
          } })}
          /* The empty Photo tab's subject until the actor's photograph is
             uploaded: the same figure, and the same choice of body, as Live Body. */
          standInFigure={standIn}
          {...(locked || spec.simulationBodyKind === 'kid' ? {} : { onChooseBodyKind: (k: 'woman' | 'man') => {
            setSpec((c) => ({ ...c, simulationBodyKind: k }));
            saveHeaderNow({ simulationBodyKind: k });
          } })}
          /* The SAME live measurements the croquis and the projection read,
             and the SAME write path the table uses. The numeric body panel
             holds no copy of a value that is stored elsewhere — one POM, one
             body, which is the rule lib/fit.ts exists to keep. */
          bodyPoms={livePoms}
          onSetBodyValue={locked ? undefined : setBodyValue}
          /* The before-picture Live Body compares against, so the photograph
             under the body model is projected against the same one. */
          photoReference={bodyReference}
          onPhotoReference={extendBodyReference}
          /* The photograph projected to the current measurements. `livePoms` —
             the same array the croquis and the table read — so the slider, the
             callout and the deformation are three renderings of one number. */
          bodySimulator={(imageUrl, view) => (
            <ActorBodySimulator
              /* The side the photograph shows: the back photograph on Back,
                 and the stand-in — never the front photograph — when that side
                 has none. */
              view={view}
              imageUrl={imageUrl ?? (standIn === null ? FALLBACK_ACTOR_IMAGE : standInSrc(standIn.figure, view))}
              /* The stand-in photograph's own bands and name; the mannequin has none. */
              {...(imageUrl === null && standInBySide !== null ? { standIn: standInBySide[view] } : {})}
              standInChooser={locked || spec.simulationBodyKind === 'kid' ? undefined : (
                <div className="actorws__group bodyphoto__choose" role="group" aria-label="Stand-in figure" data-testid="body-sim-standin-choose">
                  {standInOf === null
                    ? (['woman', 'man'] as const).map((k) => (
                      <button
                        key={k} type="button" className="actorws__seg" data-testid={`body-sim-standin-kind-${k}`}
                        onClick={() => {
                          /* The same setting the croquis's body selector writes: one choice, both drawings. */
                          setSpec((c) => ({ ...c, simulationBodyKind: k }));
                          saveHeaderNow({ simulationBodyKind: k });
                        }}
                      >
                        {`Show a ${KIND_LABEL[k].toLowerCase()}`}
                      </button>
                    ))
                    : standInsOf(standInOf).map((f) => (
                      <button
                        key={f.id} type="button" data-testid={`body-sim-standin-${f.id}`}
                        className={`actorws__seg${standIn?.figure.id === f.id ? ' is-active' : ''}`}
                        aria-pressed={standIn?.figure.id === f.id}
                        onClick={() => setStandInPick(f.id)}
                      >
                        {BUILD_LABEL[f.build]}
                      </button>
                    ))}
                </div>
              )}
              onImageFailed={refreshPhotoLinks}
              /* Whether what is on screen is THIS ACTOR or the stand-in, said
                 rather than left to be inferred from a picture. The fallback
                 exists so the surface is demonstrable before anybody uploads
                 anything; a drawing that is not labelled a drawing is the
                 prototype's stock-photo failure with an extra step. */
              isPhotograph={imageUrl !== null}
              saveIndicator={<SaveDot state={bodySave} />}
              reference={bodyReference}
              onCaptureReference={extendBodyReference}
              poms={livePoms}
              sizeLabel={spec.baseSizeLabel}
              unit={unit}
              readOnly={locked}
              /* Live Body never writes on its own (14g): its sliders move the
                 projection only, and "Save these as the measurements" sends
                 the changed values here, recorded as a projection. */
              projection={bodyProjection}
              onProjection={setBodyProjection}
              onSaveProjection={locked ? undefined : (writes) => {
                for (const w of writes) setBodyValue(w.pomId, w.valueCm, 'projection');
              }}
            />
          )}
          simulation={(view) => (
            <BodySimulationPanel
              bodyKind={spec.simulationBodyKind}
              onSelectBodyKind={(kind: SimulationBodyKind) => {
                setSpec((c) => ({ ...c, simulationBodyKind: kind }));
                saveHeaderNow({ simulationBodyKind: kind });
              }}
              poms={livePoms}
              baseSizeLabel={spec.baseSizeLabel}
              sizeLabels={spec.sizeLabels}
              unit={unit}
              selectedPomId={selectedPomId}
              onSelectPom={setSelectedPomId}
              section={spec.section}
              view={view}
              /*
               * ── THE COSTUME BELONGS TO THIS SPECIFICATION (§41) ──
               *
               * Resolved off `spec`, saved straight back onto it. One character
               * in two scenes is two specifications, so a garment added here
               * cannot reach the other one — there is no per-character costume
               * state for them to share, and that is a property of where these
               * rows live rather than a rule anything has to enforce.
               */
              garments={garments}
              activeGarmentId={activeGarmentId}
              readOnly={locked}
              onSelectGarment={setSelectedGarmentId}
              onAddGarment={addGarment}
              onRemoveGarment={removeGarment}
              onSetGarmentType={(id, garmentType) => saveGarment(id, { garmentType })}
              onSetFitProfile={(id, fitProfile) => saveGarment(id, { fitProfile })}
              /* Optimistic, because it is a view control: a checkbox that
                 stays ticked until a round trip completes reads as broken, and
                 the value it writes is a boolean nothing else can conflict
                 with. The response replaces the spec either way. */
              onSetVisible={(id, visible) => {
                setSpec((c) => ({
                  ...c,
                  garments: c.garments.map((g) => (g.id === id ? { ...g, visible } : g)),
                }));
                saveGarment(id, { visible });
              }}
              onRenameGarment={(id, name) => saveGarment(id, { name })}
              onSetEase={setEase}
              identities={identities}
              specificationId={spec.id}
              onSaveIdentity={saveIdentity}
              onSetIdentityEase={setIdentityEase}
              onLinkGarment={linkGarment}
            />
          )}
        />
      </CollapsibleSection>

      {/*
        The sketch stands alone now. It used to share a two-column grid with
        the body-simulation panel, and that RAIL is what made the duplicate
        actor surface possible — a 300px column beside the sketch is exactly
        the wrong shape for a photograph and exactly the right shape for a
        second, smaller copy of one. With the croquis moved into the workspace
        above, the grid would leave a 300px column of nothing.
      */}
      <CollapsibleSection title="Technical Sketch & Measurement Grid">
          <div className="spec-editor__canvas-block">
            <div className="canvas-layout-row">
              <div className="canvas-layout-row__group" role="group" aria-label="Layout">
                <span className="canvas-layout-row__label">Layout</span>
                {(['single', 'split', 'triple'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={`chip-sm${layout === l ? ' is-active' : ''}`}
                    aria-pressed={layout === l}
                    data-testid={`layout-${l}`}
                    onClick={() => setLayout(l)}
                  >
                    {l === 'single' ? 'Single' : l === 'split' ? 'Split' : 'Triple'}
                  </button>
                ))}
              </div>
              <div className="canvas-layout-row__group" role="group" aria-label="View">
                <span className="canvas-layout-row__label">View</span>
                {VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`chip-sm${activeViews.includes(v) ? ' is-active' : ''}`}
                    aria-pressed={activeViews.includes(v)}
                    disabled={layout === 'triple'}
                    data-testid={`view-${v}`}
                    onClick={() => toggleView(v)}
                  >
                    {v === 'front' ? 'Front' : v === 'side' ? 'Side' : 'Back'}
                  </button>
                ))}
              </div>
            </div>

            <div className="canvas-toolbar">
              <div className="canvas-toolbar__group" role="group" aria-label="Tool">
                <button
                  type="button"
                  className={`button ${!armed ? 'button--primary' : 'button--ghost'}`}
                  aria-pressed={!armed}
                  data-testid="select-tool"
                  onClick={() => { setArmed(false); setPendingStart(null); setCreateError(null); }}
                >
                  Select
                </button>

                <button
                  type="button"
                  className={`button ${armed ? 'button--primary' : 'button--ghost'}`}
                  aria-pressed={armed}
                  data-testid="arm-measure"
                  disabled={locked}
                  onClick={() => { setArmed((a) => !a); setPendingStart(null); setCreateError(null); }}
                >
                  {armed
                    ? (pendingStart === null ? 'Click the first point…' : 'Click the second point…')
                    : '+ Measure'}
                </button>

                {/*
                  WHAT AM I ABOUT TO MEASURE — chosen before the two clicks, so
                  the measurement is created already knowing its own region
                  rather than waiting to be named into one.

                  Defaults to "Untagged" deliberately. Pre-selecting a region
                  would be a guess stored as data, and an untagged measurement
                  is a legitimate thing to draw — it is simply one the body
                  cannot use yet, which the table and the panel both now say
                  out loud instead of silently ignoring it.
                */}
                <label className="canvas-toolbar__region">
                  <span className="visually-hidden">Body region for new measurements</span>
                  <select
                    className="field__input canvas-toolbar__region-select"
                    data-testid="measure-region"
                    disabled={locked}
                    value={draftRegion ?? ''}
                    onChange={(e) => setDraftRegion(
                      e.target.value === '' ? null : e.target.value as BodyRegion,
                    )}
                  >
                    <option value="">Untagged</option>
                    {BODY_REGIONS_HEAD_TO_TOE.map((r) => (
                      <option key={r} value={r}>{REGION_LABELS[r]}</option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  className={`button button--ghost toolbar-icon toolbar-icon--grid${gridVisible ? ' is-active' : ''}`}
                  data-testid="toggle-grid"
                  aria-pressed={gridVisible}
                  onClick={() => setGridVisible((v) => !v)}
                >
                  Grid
                </button>
              </div>

              <div className="canvas-toolbar__divider" />

              <div className="canvas-toolbar__group" role="group" aria-label="History">
                <button
                  type="button"
                  className="button button--ghost toolbar-icon toolbar-icon--undo"
                  data-testid="undo-canvas"
                  disabled={locked || past.length === 0}
                  title={past.length === 0 ? 'Nothing to undo' : 'Undo the last measurement or drag'}
                  onClick={undo}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="button button--ghost toolbar-icon toolbar-icon--redo"
                  data-testid="redo-canvas"
                  disabled={locked || future.length === 0}
                  title={future.length === 0 ? 'Nothing to redo' : 'Redo'}
                  onClick={redo}
                >
                  Redo
                </button>
              </div>

              <div className="canvas-toolbar__divider" />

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
                    disabled={locked}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (!Number.isFinite(value) || value <= 0) return;
                      setSpec((current) => ({ ...current, sketchScaleCmPerUnit: value }));
                      saveText(scaleSave, { sketchScaleCmPerUnit: value });
                    }}
                    /*
                     * FLUSH ON BLUR. Leaving a field is the user finishing with it,
                     * so there is nothing left to coalesce — and it is what makes
                     * the printable link safe without intercepting it: the blur
                     * fires before navigation, so the PATCH is already on the wire.
                     *
                     * Intercepting the `<a target="_blank">` was the alternative and
                     * is worse: a popup opened after an `await` is outside the user
                     * gesture and browsers block it.
                     *
                     * WHAT THIS DOES NOT CLOSE. It shrinks the window from 700ms to
                     * NETWORK LATENCY — it does not remove it. The printable route
                     * reads the API at open time, so a sheet opened while the PATCH
                     * is still in flight can still render the old value. Narrower,
                     * not gone, and nobody should later read this as "the race is
                     * fixed".
                     */
                    onBlur={() => scaleSave.flush()}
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

              <div className="canvas-toolbar__group">
                <span className="popover-anchor">
                  <button
                    type="button"
                    className="button button--ghost toolbar-icon toolbar-icon--help"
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
                    className="button button--ghost toolbar-icon toolbar-icon--help"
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
                    // Its Upload button is the control: hidden, the input was a second, unnamed stop for the keyboard and a screen reader.
                    tabIndex={-1}
                    aria-hidden="true"
                    disabled={locked}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = ''; // same file picked twice still fires onChange
                      if (file !== undefined) void uploadSketchImage(view, file);
                    }}
                  />
                  <button
                    type="button"
                    className="button button--ghost button--small toolbar-icon toolbar-icon--upload"
                    data-testid={`upload-sketch-image-${view}`}
                    disabled={locked || uploadBusy !== null}
                    onClick={() => fileInputFor(view).current?.click()}
                  >
                    {uploadBusy === view ? 'Uploading…' : `Upload ${view} photo`}
                  </button>
                  {imageUrlForView(spec, view) !== null ? (
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      data-testid={`remove-sketch-image-${view}`}
                      disabled={locked}
                      title={`Remove the ${view} reference photo — the grid stays`}
                      onClick={() => removeSketchImage(view)}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            {createError !== null ? <div className="editor__error">{createError}</div> : null}
            {uploadError !== null ? <div className="editor__error">{uploadError}</div> : null}

            <MeasurementCanvas
              views={activeViews}
              scaleCmPerUnit={spec.sketchScaleCmPerUnit}
              poms={spec.poms}
              unit={unit}
              imageUrls={{
                front: imageUrlForView(spec, 'front'),
                side: imageUrlForView(spec, 'side'),
                back: imageUrlForView(spec, 'back'),
              }}
              gridVisible={gridVisible}
              armed={armed && !locked}
              pendingStart={pendingStart}
              selectedPomId={selectedPomId}
              onCanvasClick={handleCanvasClick}
              onSelectPom={setSelectedPomId}
              onMovePoints={locked ? undefined : recordAndMove}
              onDragValue={locked ? undefined : (pomId, valueCm) => noteLiveEdit(pomId, { baseValueCm: valueCm })}
            />

            <div className="canvas-status-bar" data-testid="canvas-status-bar">
              {locked ? 'This specification is finalized — reopen it to keep measuring.' : statusText}
            </div>
          </div>
      </CollapsibleSection>

      <CollapsibleSection title="Measurement Table">
      <h2 className="spec-table__heading">
        {characterTable
          ? `Character Measurements — ${spec.characterName ?? 'Unnamed'}`
          : 'Point of Measure / Size Grading'}
      </h2>
      {/*
        WHY THE BODY IS NOT RESPONDING, SAID OUT LOUD.

        The defect this phase fixes was not that untagged measurements exist —
        it is that one could be drawn, land correctly in the table, and be
        ignored by the simulation with nothing anywhere explaining the gap.
        A count with a denominator is the honest form: it is a true sentence
        about work not yet done, and it goes to zero the moment somebody does
        it. Rendered only when there is something to report.
      */}
      {untaggedCount > 0 ? (
        <p className="spec-table__untagged" data-testid="untagged-note">
          <strong>{untaggedCount}</strong>
          {untaggedCount === 1 ? ' measurement has' : ' measurements have'} no body region —
          neither {untaggedCount === 1 ? 'its' : 'their'} own nor one from the POM library.
          The simulation can only fall back to matching {untaggedCount === 1 ? 'its' : 'their'} name.
          Set a region in the <em>Type / Region</em> column.
        </p>
      ) : null}
      <div className="table-wrap">
        <table className="spec-table" data-testid="spec-table">
          <thead>
            <tr>
              <th scope="col">Points</th>
              <th scope="col">POM</th>
              <th scope="col">Type / Region</th>
              {/*
                ── BODY, EASE, GARMENT — AND WHICH OF THE THREE IS TYPED ──

                Body is the actor's measurement and the only editable one of the
                three: a garment figure is derived, every time, and making it
                typeable would be inviting somebody to enter a number the
                allowance then contradicts.

                In the size chart the SIZE COLUMNS are the body values — one per
                size, each graded from the base — so the garment figure belongs
                inside each of those cells rather than in a column of its own,
                which would be five more columns for one fact. The allowance
                itself is per REGION and identical across sizes, so it appears
                once.
              */}
              {characterTable ? (
                <>
                  <th scope="col">Body ({unitLabel('length', unit)})</th>
                  {/* WHOSE allowance — but only once there is more than one
                      answer. With three garments on one body, "Ease" alone is a
                      column with no subject and its values change under the
                      reader when they pick a different garment. With one, the
                      subject is never in doubt and naming it would put "Not
                      set" under a heading on every unclassified specification,
                      which is most of them. */}
                  <th scope="col" title="Configured garment allowance for this region">
                    Ease
                    {garments.length > 1 ? (
                      <span className="spec-table__size-sub" data-testid="table-active-garment">
                        {activeGarment?.name}
                      </span>
                    ) : null}
                  </th>
                  <th scope="col" title="Body + ease — derived, never typed">Garment</th>
                  <th scope="col">Tolerance (±)</th>
                </>
              ) : (
                <>
                  <th scope="col">Base ({unitLabel('length', unit)})</th>
                  <th scope="col">Rules</th>
                  <th scope="col" title="Configured garment allowance for this region">
                    Ease
                    {garments.length > 1 ? (
                      <span className="spec-table__size-sub" data-testid="table-active-garment">
                        {activeGarment?.name}
                      </span>
                    ) : null}
                  </th>
                  <th scope="col">Tolerance (±)</th>
                  {spec.sizeLabels.map((label) => (
                    <th
                      key={label}
                      scope="col"
                      className={label === spec.baseSizeLabel ? 'spec-table__base-col' : ''}
                    >
                      {label}
                      <span className="spec-table__size-sub">body / garment</span>
                    </th>
                  ))}
                </>
              )}
              <th scope="col">Notes</th>
              <th scope="col"><span className="visually-hidden">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {spec.poms.length === 0 ? (
              <tr>
                <td colSpan={(characterTable ? 6 : spec.sizeLabels.length + 6) + 3} className="spec-table__empty" data-testid="no-poms">
                  <div className="spec-table__empty-title">No measurements yet</div>
                  <div className="spec-table__empty-detail">
                    Select &ldquo;+ Measure&rdquo; above, then click two points on the sketch.
                  </div>
                </td>
              </tr>
            ) : (
              /*
                ── THE ROW READS `spec.poms`; ITS DERIVED CELLS READ `livePoms` ──

                A keystroke has to move the Garment cell before its debounced
                PATCH lands (§13), and the figure and the table must never show
                two different bodies (§14). Both are satisfied by handing the
                row a `fitFor` closed over the LIVE pom — the same object the
                simulation is rendering — while the row's own INPUTS keep
                reading `spec.poms`.

                Handing `livePoms` to the row wholesale broke the Rules field,
                and instructively. Each input re-syncs from `pom` only while its
                own save is idle; a live edit moves `pom` DURING the save, so by
                the time the field is idle again the value has not changed and
                the effect never fires. The user's own "4" therefore never
                became the "+4" the server's confirmation renders. Nothing about
                that is specific to grading — it is what feeding a field its own
                unconfirmed value does to any re-sync gated on staleness.
              */
              spec.poms.map((pom) => (
                <PomRow
                  key={pom.id}
                  specId={spec.id}
                  pom={pom}
                  poms={poms}
                  sizeLabels={spec.sizeLabels}
                  baseSizeLabel={spec.baseSizeLabel}
                  unit={unit}
                  /* ONE call site for the arithmetic, parameterised by size —
                     the character row asks for the base size, and each size
                     cell of a chart asks for its own — and evaluated on the
                     LIVE pom, so a garment figure moves with the keystroke
                     rather than with the save. */
                  fitFor={(label) => fitForPom(liveById.get(pom.id) ?? pom, label, activeFit, regionCounts)}
                  isSelected={pom.id === selectedPomId}
                  locked={locked}
                  characterTable={characterTable}
                  onSelect={() => setSelectedPomId((current) => (current === pom.id ? null : pom.id))}
                  onChanged={replacePom}
                  onLiveEdit={noteLiveEdit}
                  onRemove={() => void removePom(pom.id)}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
      </CollapsibleSection>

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

        <div className="spec-editor__foot-actions">
          <span className="popover-anchor">
            <button
              type="button"
              className="button button--ghost"
              data-testid="finalize-spec"
              onClick={requestFinalize}
            >
              {locked ? 'Reopen' : 'Finalize'}
            </button>
            {confirmFinalize ? (
              <div className="guide-popover guide-popover--wide" data-testid="finalize-confirm" role="dialog">
                <h3>Finalize this measurement specification?</h3>
                <p className="guide-popover__body">
                  After finalizing, review the production sheet before sending it forward. Editing will be
                  disabled until you reopen it — reopening returns it to Draft, so nothing is locked for good.
                </p>
                <div className="guide-popover__actions">
                  <button type="button" className="button button--ghost" data-testid="finalize-cancel" onClick={cancelFinalize}>
                    Cancel
                  </button>
                  <button type="button" className="button button--primary" data-testid="finalize-continue" onClick={confirmFinalizeAction}>
                    Finalize
                  </button>
                </div>
              </div>
            ) : null}
          </span>
          <a
            className="button button--ghost"
            data-testid="generate-printable"
            href={hrefFor('specification', spec.id, { view: 'print' })}
            target="_blank"
            rel="noreferrer"
          >
            Generate Printable
          </a>
          <button
            type="button"
            className="button button--ghost"
            data-testid="export-json"
            onClick={() => downloadBlob(
              `${spec.name.replace(/[^a-z0-9]+/gi, '-')}.json`,
              JSON.stringify(spec, null, 2),
              'application/json',
            )}
          >
            Export JSON
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="export-csv"
            onClick={() => downloadBlob(
              `${spec.name.replace(/[^a-z0-9]+/gi, '-')}.csv`,
              specToCsv(spec, characterTable),
              'text/csv',
            )}
          >
            Export CSV
          </button>
        </div>
      </footer>
    </section>
  );
}

/**
 * WHY A ROW HAS NO GARMENT FIGURE, in the words a costume person would use.
 * The four reasons are genuinely different facts and a bare dash for all of
 * them would be the half-applied marker this repository has already paid for —
 * so each carries its own explanation, on the cell, where the dash is.
 */
const FIT_STATUS_NOTE: Record<FitStatus, string> = {
  applied: 'Covered by this costume.',
  uncovered: 'This costume does not cover this region, so it carries no allowance.',
  unregioned: 'No body region set, so there is no allowance to look up.',
  axis: 'This allowance is a girth, and this measurement is not — or the other way round.',
  no_body: 'No measurement recorded.',
};

/** A derived figure, or an em dash carrying the reason it is absent. Never a
 * zero standing in for "not applicable": an allowance of nothing and a region
 * this costume does not reach are different instructions to a cutter. */
function FitCell({
  cm, fit, unit, testId, className, marked = false,
}: {
  cm: number | null;
  fit: PomFit;
  unit: MeasurementUnit;
  testId: string;
  className?: string;
  /** Flag a hand-set allowance with an asterisk as well as with weight and
   * colour. A reader who cannot see the accent still has the mark, and the
   * production sheet — which is printed in black — carries the same one. */
  marked?: boolean;
}): React.ReactElement {
  const applied = fit.status === 'applied' && cm !== null;
  const override = marked && applied && fit.source === 'override';
  return (
    <td
      className={`spec-table__derived${className === undefined ? '' : ` ${className}`}${applied ? '' : ' is-na'}`}
      data-testid={testId}
      title={
        !applied ? FIT_STATUS_NOTE[fit.status]
          : override
            ? `Custom override — the configured default for this garment and fit is ${
              toDisplay(fit.profileCm, unit, 'length')}${unit}`
            : undefined
      }
    >
      {applied ? `${toDisplay(cm, unit, 'length')}${override ? '*' : ''}` : '—'}
    </td>
  );
}

function PomRow({
  specId, pom, poms, sizeLabels, baseSizeLabel, unit, isSelected, locked, characterTable, fitFor,
  onSelect, onChanged, onLiveEdit, onRemove,
}: {
  specId: string;
  pom: SpecificationPom;
  poms: PomDefinition[];
  sizeLabels: string[];
  baseSizeLabel: string;
  unit: MeasurementUnit;
  isSelected: boolean;
  locked: boolean;
  characterTable: boolean;
  /** This measurement's body/ease/garment at one size — see lib/fit.ts. The
   * row never adds a body to an ease itself. */
  fitFor: (sizeLabel: string) => PomFit;
  onSelect: () => void;
  onChanged: (pom: SpecificationPom) => void;
  /** Report a keystroke the moment it happens, so the body simulation can
   * render it without waiting for this row's debounced save. */
  onLiveEdit: (pomId: string, patch: LiveEdit) => void;
  onRemove: () => void;
}): React.ReactElement {
  const name = useAutosave<SpecificationPom>();
  const base = useAutosave<SpecificationPom>();
  const grade = useAutosave<SpecificationPom>();
  const tolerance = useAutosave<SpecificationPom>();
  const notes = useAutosave<SpecificationPom>();
  /** Type and region share one instance: they are two halves of the same
   * statement about what this measurement is, and both are discrete controls
   * with nothing to debounce — `triggerNow` sends on change. */
  const semantics = useAutosave<SpecificationPom>();

  const [nameText, setNameText] = useState(pom.pomName ?? '');
  const [baseText, setBaseText] = useState(toDisplay(pom.baseValueCm, unit, 'length'));
  const [gradeText, setGradeText] = useState(
    pom.gradeIncrementCm === null ? '' : formatSigned(toDisplay(pom.gradeIncrementCm, unit, 'length')),
  );
  const [toleranceText, setToleranceText] = useState(
    pom.toleranceCm === null ? '' : toDisplay(pom.toleranceCm, unit, 'length'),
  );
  /** Where the tolerance came from (0131); '' is "source not stated". */
  const [toleranceSource, setToleranceSource] = useState<ToleranceSource | ''>(pom.toleranceSource ?? '');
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
    setToleranceSource(pom.toleranceSource ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pom.toleranceCm, pom.toleranceSource, unit]);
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
   * The tolerance and its source, as ONE save (0131): a tolerance typed with
   * no reason chosen is `typed` on the server; a cleared tolerance clears its
   * source. Null while the typed text is not a number yet.
   */
  const tolerancePatch = (text: string, source: ToleranceSource | ''): Record<string, unknown> | null => {
    const raw = text.trim();
    const cm = raw === '' ? null : fromInput(raw, unit, 'length');
    if (cm !== null && Number.isNaN(cm)) return null;
    if (cm === null) return { toleranceCm: null };
    return source === '' ? { toleranceCm: cm } : { toleranceCm: cm, toleranceSource: source };
  };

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
  /** The base size's three numbers. In a character specification there is only
   * one size, so this simply IS the row. */
  const fit = fitFor(baseSizeLabel);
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
    /*
     * TWO TEST HANDLES, AND THE SECOND IS THE ONE THAT MEANS ANYTHING.
     *
     * `pom-row` counts rows, which is all it can honestly do. Reaching ONE row
     * through it means `nth(i)`, and the index a caller has is the API's array
     * order rather than the render's — this repo has already paid for that once
     * with a test that seeded one costume and clicked a different one.
     *
     * `row-${key}` is the same marker-label identity every other field in the
     * row already keys on, so a test names the row it means. Adding the
     * attribute is a smaller change than an assertion nobody can trust.
     */
    <tr
      data-testid="pom-row"
      data-row-key={testId}
      /* The row's own identity, not its marker labels: `data-row-key` is
         readable but a person can retype it, and anything writing to this
         measurement needs the handle the API takes. */
      data-pom-id={pom.id}
      className={isSelected ? 'is-selected' : ''}
      onClick={onSelect}
      /*
        THE THREE NUMBERS, IN CENTIMETRES, AT THE BASE SIZE — whatever the
        display unit is, and empty rather than zero where there is none.

        A size chart's other sizes carry their own on each cell; these describe
        the base size, which is the one the simulation draws. Stated rather than
        left to be parsed back out of a formatted string in whichever unit
        happened to be selected.
      */
      data-region={fit.region ?? ''}
      data-body-cm={fit.bodyCm === null ? '' : fit.bodyCm.toFixed(2)}
      data-ease-cm={fit.easeCm === null ? '' : fit.easeCm.toFixed(2)}
      data-garment-cm={fit.garmentCm === null ? '' : fit.garmentCm.toFixed(2)}
      data-ease-source={fit.source}
      data-fit-status={fit.status}
      data-shared={String(fit.shared)}
    >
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
        <SaveDot state={name.state} />
      </td>
      {/*
        THE SEMANTICS CELL — what this measurement IS, as data.

        Both controls write straight through to the row's own columns, so a
        correction here never edits the org-wide POM library entry that other
        specifications share. A row with no region shows "Needs region" rather
        than an innocuous blank: an untagged measurement is one the body
        simulation cannot use, and the whole defect this replaces was that
        nothing said so.
      */}
      <td className="spec-table__semantics">
        <select
          className="field__input spec-table__semantics-select"
          data-testid={`type-${testId}`}
          aria-label={`Measurement type for ${pom.pomName ?? key}`}
          disabled={locked}
          value={pom.measurementType}
          onChange={(e) => {
            const next = e.target.value as MeasurementType;
            semantics.triggerNow(() => patchPom({ measurementType: next }), onChanged);
          }}
        >
          {(Object.keys(MEASUREMENT_TYPE_LABELS) as MeasurementType[]).map((t) => (
            <option key={t} value={t}>{MEASUREMENT_TYPE_LABELS[t]}</option>
          ))}
        </select>
        <select
          className={`field__input spec-table__semantics-select${pom.bodyRegion === null ? ' is-untagged' : ''}`}
          data-testid={`region-${testId}`}
          aria-label={`Body region for ${pom.pomName ?? key}`}
          disabled={locked}
          value={pom.bodyRegion ?? ''}
          onChange={(e) => {
            const next = e.target.value === '' ? null : e.target.value as BodyRegion;
            /*
             * TAGGING AN UNTAGGED ROW ALSO PROPOSES ITS TYPE.
             *
             * A row created before anybody said where it was carries the
             * column's creation default, `point_to_point` — not a choice. Left
             * alone, tagging it `chest` produces a point-to-point chest, whose
             * girth allowance therefore cannot apply, and the fit columns go to
             * "N/A" on a row the user has just finished tagging.
             *
             * So the same `proposedTypeFor` the drawing path already uses fires
             * here, and ONLY on the null → region transition. Changing an
             * existing region never touches the type: that pair has been looked
             * at, and a convention does not get to overrule a bicep girth.
             */
            const patch = pom.bodyRegion === null && next !== null
              ? { bodyRegion: next, measurementType: proposedTypeFor(next) }
              : { bodyRegion: next };
            semantics.triggerNow(() => patchPom(patch), onChanged);
          }}
        >
          {/* One option, one meaning. Whether a legacy row currently resolves
              through its NAME is deliberately not restated here — that rule
              lives in BodySimulationPanel's `regionFor` and spelling it twice
              is how the two drift apart. The panel is where a person sees
              which regions are actually driven. */}
          <option value="">Needs region</option>
          {BODY_REGIONS_HEAD_TO_TOE.map((r) => (
            <option key={r} value={r}>{REGION_LABELS[r]}</option>
          ))}
        </select>
        <SaveDot state={semantics.state} />
        {/*
          THE ONE PLACE THE TABLE AND THE FIGURE LEGITIMATELY DIFFER, SAID OUT
          LOUD.

          The croquis has one chest. Two measurements tagged `chest` are
          therefore averaged into it, and this row shows its own value — so a
          reader comparing the number here with the shape beside it is looking
          at two different questions, not at a disagreement. Unmarked, that is
          indistinguishable from a bug.
        */}
        {fit.shared > 1 ? (
          <span className="spec-table__shared" data-testid={`shared-${testId}`}>
            {fit.shared} measurements here — the figure draws their average
          </span>
        ) : null}
      </td>
      {!characterTable ? (
        <>
          <td>
            <input
              className="field__input spec-table__num"
              data-testid={`base-${testId}`}
              value={baseText}
              disabled={locked}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                setBaseText(e.target.value);
                const cm = fromInput(e.target.value, unit, 'length');
                if (cm === null || Number.isNaN(cm)) return;
                onLiveEdit(pom.id, { baseValueCm: cm });
                base.trigger(() => patchPom({ baseValueCm: cm }), onChanged);
              }}
            />
            <SaveDot state={base.state} />
          </td>
          <td>
            <input
              className="field__input spec-table__num spec-table__num--wide"
              data-testid={`grade-${testId}`}
              placeholder="ungraded"
              title="Rules — the signed per-size grade increment"
              value={gradeText}
              disabled={locked}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                setGradeText(e.target.value);
                const raw = e.target.value.trim();
                const cm = raw === '' ? null : fromInput(raw, unit, 'length');
                if (cm !== null && Number.isNaN(cm)) return;
                onLiveEdit(pom.id, { gradeIncrementCm: cm });
                grade.trigger(() => patchPom({ gradeIncrementCm: cm }), onChanged);
              }}
            />
            <SaveDot state={grade.state} />
          </td>
          {/* One allowance for the region, identical at every size — so it is
              one column, and each size's garment figure lives in its own cell
              beside its own body value. */}
          <FitCell
            cm={fit.easeCm}
            fit={fit}
            unit={unit}
            testId={`ease-${testId}`}
            className={fit.source === 'override' ? 'is-override-ease' : undefined}
            marked
          />
        </>
      ) : null}
      {characterTable ? (
        <>
          {/* THE BODY VALUE — the actor's own measurement, and the one thing
              here anybody types. `data-testid` stays `value-…`: the field has
              always been the body measurement, and renaming its handle would
              rewrite every existing test to say the same thing. */}
          <td>
            <input
              className="field__input spec-table__num"
              data-testid={`value-${testId}`}
              value={baseText}
              disabled={locked}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                setBaseText(e.target.value);
                const cm = fromInput(e.target.value, unit, 'length');
                if (cm === null || Number.isNaN(cm)) return;
                onLiveEdit(pom.id, { baseValueCm: cm });
                base.trigger(() => patchPom({ baseValueCm: cm }), onChanged);
              }}
            />
            <SaveDot state={base.state} />
          </td>
          <FitCell
            cm={fit.easeCm}
            fit={fit}
            unit={unit}
            testId={`ease-${testId}`}
            className={fit.source === 'override' ? 'is-override-ease' : undefined}
            marked
          />
          <FitCell cm={fit.garmentCm} fit={fit} unit={unit} testId={`garment-${testId}`} className="is-garment" />
        </>
      ) : null}
      <td>
        <input
          className="field__input spec-table__num"
          data-testid={`tolerance-${testId}`}
          placeholder="none"
          value={toleranceText}
          disabled={locked}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setToleranceText(e.target.value);
            const patch = tolerancePatch(e.target.value, toleranceSource);
            if (patch === null) return;
            tolerance.trigger(() => patchPom(patch), onChanged);
          }}
        />
        {/* WHERE THE TOLERANCE CAME FROM (14g). One autosave with the number,
            and every save carries both, so a choice made here and a number
            typed straight after cannot replace one another. Only beside a
            tolerance: with none there is no source to state, and a select
            reading "source not stated" beside an empty field would suggest a
            tolerance that does not exist. An unstated one says so. */}
        {toleranceText.trim() === '' ? null : (
          <select
            className="field__input spec-table__tolerance-source"
            data-testid={`tolerance-source-${testId}`}
            aria-label={`Where the tolerance of ${pom.pomName ?? 'this measurement'} came from`}
            value={toleranceSource}
            disabled={locked}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const next = e.target.value as ToleranceSource;
              setToleranceSource(next);
              const patch = tolerancePatch(toleranceText, next);
              if (patch === null) return;
              tolerance.triggerNow(() => patchPom(patch), onChanged);
            }}
          >
            <option value="" disabled>{TOLERANCE_SOURCE_UNSTATED}</option>
            {TOLERANCE_SOURCES.map((source) => (
              <option key={source} value={source}>{TOLERANCE_SOURCE_LABELS[source]}</option>
            ))}
          </select>
        )}
        <SaveDot state={tolerance.state} />
      </td>
      {!characterTable ? sizeLabels.map((label) => (
        <PomCell
          key={label}
          specId={specId}
          pomId={pom.id}
          testId={testId}
          sizeLabel={label}
          isBase={label === baseSizeLabel}
          unit={unit}
          locked={locked}
          cell={pom.values[label]}
          fit={fitFor(label)}
          onLiveEdit={(valueCm) => onLiveEdit(pom.id, { cells: { [label]: valueCm } })}
          onChanged={(cell) => onChanged({ ...pom, values: { ...pom.values, [label]: cell } })}
        />
      )) : null}
      <td>
        <input
          className="field__input"
          data-testid={`notes-${testId}`}
          value={notesText}
          disabled={locked}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setNotesText(e.target.value);
            notes.trigger(() => patchPom({ notes: e.target.value }), onChanged);
          }}
        />
      </td>
      <td>
        {!locked ? (
          <button
            type="button"
            className="swatch-row__clear"
            aria-label={`Remove ${pom.pomName ?? key}`}
            data-testid={`remove-pom-${testId}`}
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
          >
            ×
          </button>
        ) : null}
      </td>
    </tr>
  );
}

function PomCell({
  specId, pomId, testId, sizeLabel, isBase, unit, locked, cell, fit, onLiveEdit, onChanged,
}: {
  specId: string;
  pomId: string;
  testId: string;
  sizeLabel: string;
  isBase: boolean;
  unit: MeasurementUnit;
  locked: boolean;
  cell: PomCellValue | undefined;
  /** THIS SIZE's body/ease/garment. Each size grades to its own body value and
   * therefore derives its own garment measurement — the allowance is the same
   * at every size, the body is not, so the sum is not either. */
  fit: PomFit;
  /** See PomRow's own `onLiveEdit` — reported per keystroke, in centimetres. */
  onLiveEdit: (valueCm: number) => void;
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
      data-body-cm={fit.bodyCm === null ? '' : fit.bodyCm.toFixed(2)}
      data-garment-cm={fit.garmentCm === null ? '' : fit.garmentCm.toFixed(2)}
      data-fit-status={fit.status}
    >
      <input
        className="field__input spec-table__num"
        data-testid={`cell-${testId}-${sizeLabel}`}
        value={text}
        disabled={locked}
        title={isOverride ? 'Manually overridden — reset to recalculate from base and grade' : 'Calculated'}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          setText(e.target.value);
          const cm = fromInput(e.target.value, unit, 'length');
          if (cm === null || Number.isNaN(cm)) return;
          onLiveEdit(cm);
          cellSave.trigger(
            () => json<PomCellValue>(url, { method: 'PATCH', body: JSON.stringify({ valueCm: cm }) }),
            onChanged,
          );
        }}
      />
      {isOverride && !locked ? (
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
      {/* The garment measurement for THIS size — derived, second, and quieter
          than the body value it comes from, so the column still reads as one
          editable number with a consequence under it rather than as two
          numbers of equal standing. */}
      <span
        className={`spec-table__cell-garment${fit.status === 'applied' && fit.garmentCm !== null ? '' : ' is-na'}`}
        data-testid={`garment-${testId}-${sizeLabel}`}
        title={fit.status === 'applied' ? 'Garment — body + ease' : FIT_STATUS_NOTE[fit.status]}
      >
        {fit.status === 'applied' && fit.garmentCm !== null ? toDisplay(fit.garmentCm, unit, 'length') : '—'}
      </span>
    </td>
  );
}
