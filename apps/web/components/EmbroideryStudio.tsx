/**
 * ══ EMBROIDERY STUDIO ══
 *
 * Upload a design, see it worked in thread, choose the threads, place it on a
 * garment, save it onto a costume, export a preview.
 *
 * ── WHERE THE WORK ACTUALLY HAPPENS ──
 *
 * Nowhere in this file. `lib/embroidery.ts` decides what is stitched,
 * `EmbroideryCanvas` draws it and `EmbroideryPlacement` composes it onto the
 * garment. This is the workspace around them: controls, upload, save, export.
 * The split is deliberate — every claim about colour, direction and density is
 * testable without a browser, and this file holds nothing a test would want to
 * reach into.
 *
 * ── NO SECOND SOURCE OF TRUTH ──
 *
 * The uploaded file lives in the browser until somebody saves. That is what
 * makes the preview instant: a design is stitched from the bytes the user just
 * dropped, with no round trip at all. On SAVE it goes through the SAME
 * presign-then-PUT path the actor reference photographs use, and the settings
 * land in `costumes.config` — the costume's own record, not a parallel table
 * that would then have to be kept in step with it.
 *
 * ── AND WHAT THE EXPORT IS NOT ──
 *
 * A PNG. Said on the button, said beside it, and said again in the filename.
 * A machine file is a stitch-by-stitch program with trims, jumps, colour stops
 * and a needle order; this is a picture. The distinction is the same one the
 * body projection makes about photographs, and it is worth the same care: a
 * costume department that sends this to a machine shop has been misled by us,
 * not by their supplier.
 */
'use client';

import { Why } from './Why';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import {
  EmbroideryCanvas, MAX_THREADS, renderStitchedLayer, type PreviewMode,
} from './EmbroideryCanvas';
import {
  EmbroideryPlacementView, composeOnGarment,
} from './EmbroideryPlacement';
import { explainedCostumeError } from '../lib/costume-errors';
import {
  DEFAULT_GARMENT, GARMENT_ASSETS, garmentAsset, garmentSrc, isGarmentAssetKey,
  type GarmentAssetKey, type GarmentSide,
  sideForPlacement,
} from '../lib/garment-assets';
import {
  DEFAULT_SETTINGS, PLACEMENT_PRESETS, STYLE_OPTIONS, THREADS,
  describeDesign, nearestThreadKey, placementLabel, presetPlacement, styleLabel, threadByKey,
  defaultPlacement, newPlacementId, MAX_PLACEMENTS,
  type Density, type EmbroiderySettings, type EmbroideryStyle, type PaletteEntry,
  type Placement, type PlacementPreset, type StitchLength, type StitchPlan, type Thickness,
} from '../lib/embroidery';
import {
  sha256,
  type Character, type Costume, type CostumeConfig, type CostumeEmbroidery,
} from '../lib/api';
import { hrefFor } from '../lib/entities';

const ACCEPT = 'image/png,image/jpeg,image/svg+xml,image/webp';
/** Big enough for any logo anybody hands a costume department, small enough
 * that a mis-drop of a RAW file is refused with a sentence rather than by
 * appearing to hang. */
const MAX_BYTES = 12 * 1024 * 1024;

type View = 'design' | 'garment';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * REAL PHOTOGRAPHED GARMENTS, PHASE 56 — alongside the generated t-shirt
 * guide (a placement GUIDE only, see its own caption text below),
 * two real, licensed t-shirt photographs (full source/licence record in
 * `docs/embroidery-garment-photo-licenses.md`), sourced one-per-colour
 * rather than one photo meant to be recoloured — which is what let this
 * succeed where the earlier, stricter photographic-garment effort
 * (`docs/photographic-garment-asset-brief.md`) stayed blocked: that one
 * needed a single photo with enough directional-lighting range to survive
 * being recoloured into every colour, and clean, freely-licensed
 * photography meeting that bar proved very hard to find. A photo that only
 * ever needs to look right in its OWN, already-correct colour has no such
 * requirement.
 * Composited through the SAME `composeOnGarment` the illustration already
 * uses — proven ghost-free and wash-free against real photos in Phases
 * 53-55 — so adding a real photo here needed no change to the compositor
 * itself, only a way to point at a different image.
 *
 * RE-SOURCED: the original white/black pair (both casual flat-lay/hanger
 * shots, one with strong directional window-light shadows) read as
 * amateur next to a true studio mockup. Both replaced with clean,
 * evenly-lit, plain-background studio photography — full source/licence
 * record, including why BLACK specifically was dropped rather than
 * replaced (nothing freely-licensed at this quality bar turned up after
 * checking three stock libraries), in
 * `docs/embroidery-garment-photo-licenses.md`.
 *
 * OFFERED ON THE T-SHIRT'S FRONT ONLY. Both photos are front views of a tee,
 * so on any other garment, or on the back, the generated surface is what
 * is drawn and the choice is not shown — a photo of the wrong garment would
 * be a picture of something this costume is not.
 */
type GarmentChoice = 'illustration' | 'white-tee' | 'grey-tee';
const GARMENT_CHOICES: { key: GarmentChoice; label: string; src: string | null }[] = [
  { key: 'illustration', label: 'Illustration guide', src: null },
  { key: 'white-tee', label: 'White tee (real photo)', src: '/embroidery/garment-photo-white-tee.png' },
  { key: 'grey-tee', label: 'Grey tee (real photo)', src: '/embroidery/garment-photo-grey-tee.png' },
];
const DENSITIES: { key: Density; label: string }[] = [
  { key: 'low', label: 'Low' }, { key: 'medium', label: 'Medium' }, { key: 'high', label: 'High' },
];
const LENGTHS: { key: StitchLength; label: string }[] = [
  { key: 'short', label: 'Short' }, { key: 'medium', label: 'Medium' }, { key: 'long', label: 'Long' },
];
const THICKNESSES: { key: Thickness; label: string }[] = [
  { key: 'fine', label: 'Fine' }, { key: 'standard', label: 'Standard' }, { key: 'heavy', label: 'Heavy' },
];

/** What a link asked for: read once, on the first render, and never again. */
export interface StudioDeepLink {
  characterId: string | null;
  costumeId: string | null;
}

/** Why a link could not be honoured — one sentence on screen, no selection. */
type LinkNote = 'character-unknown' | 'costume-not-theirs';

export interface EmbroideryStudioProps {
  /** The costume a link named, if any. Decided against `characters` — the
   * org-scoped cast — and against the character's own costume list, so a
   * link can never reach outside the organisation or across characters. */
  deepLink?: StudioDeepLink;
  characters: Character[];
}

/**
 * ══ THE PLACEMENTS, THEIR HISTORY, AND THE OPEN GESTURE: ONE STATE ══
 *
 * UNDO AND REDO ARE IN-SESSION DELIBERATELY. An undo that survives a reload is
 * a HISTORY — a different feature with a stored shape, a retention question and
 * a place in the record. Nothing here is written to the costume until Save, so
 * the whole stack is about work that has not been committed yet.
 *
 * OVER THE PLACEMENTS AND NOT THE SETTINGS. Dragging is destructive and
 * imprecise: a position nudged by accident is hard to put back by hand and
 * impossible to name. A density is one of three buttons with the previous value
 * still on screen, so a stack over it is a control nobody reaches for.
 *
 * ── WHY A REDUCER, WHICH IS THE PART THAT WAS LEARNED THE HARD WAY ──
 *
 * The first version held the list, the two stacks and the gesture as separate
 * `useState`s, and pushed history from a callback that closed over `placements`.
 * That is wrong in two directions at once and they pull against each other:
 *
 *   taking a VALUE   two clicks inside one React batch both compute from the
 *                    same stale array, so the second add is LOST. A test that
 *                    clicks once passes against it — the same shape as the
 *                    palette-row defect CLAUDE.md records, where a test typing
 *                    one character passed against a field that kept only the
 *                    first.
 *   taking an UPDATER the history push then has to happen inside a state
 *                    updater, which React is free to invoke twice, and a
 *                    doubled entry is an undo that appears to do nothing.
 *
 * A reducer has neither problem: every transition is computed from the state
 * React hands it, so nothing is stale, and it is pure, so a double invocation
 * produces the same answer. There is no third option that keeps them separate.
 *
 * THE GESTURE LABEL IS WHAT MAKES ONE DRAG ONE STEP. A pointer drag fires a
 * change per frame and a range input one per keypress; an entry per change is a
 * stack of two hundred nobody can use. A change carrying the label already open
 * extends that entry instead of adding one.
 *
 * It is a LABEL AND NOT A TIMER. A time window would make "one drag is one
 * step" true on a fast machine and false on a loaded one — CLAUDE.md is
 * explicit that a fix verified by what became fast is not verified. A gesture
 * ends when the pointer is released or another control is used, which is a fact
 * about what the user did rather than a duration.
 */
interface PlacementState {
  list: Placement[];
  past: Placement[][];
  future: Placement[][];
  /** The gesture in progress, or null. Lives in the state rather than a ref so
   * that it cannot disagree with the stacks it decides. */
  gesture: string | null;
}

type PlacementAction =
  | { kind: 'edit'; label: string | null; apply: (list: Placement[]) => Placement[] }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'endGesture' }
  /** A NEW DOCUMENT, not an edit. Clears both stacks: undo must not walk back
   * into another costume's design, or into one deliberately discarded. */
  | { kind: 'open'; list: Placement[] };

/**
 * WHERE A NEW PLACEMENT GOES: the first named place nothing is using.
 *
 * Not a duplicate of the selected one. Two placements at identical coordinates
 * draw exactly on top of each other, so the preview would be unchanged and the
 * only evidence of the click would be a second row — which reads as the button
 * having failed and invites a second click.
 *
 * `custom` once every named place is taken: it is the only preset that does not
 * name a position, so it cannot collide with one.
 */
function firstFreePreset(list: Placement[]): PlacementPreset {
  const taken = new Set(list.map((pl) => pl.preset));
  return PLACEMENT_PRESETS.find((pr) => pr.key !== 'custom' && !taken.has(pr.key))?.key ?? 'custom';
}

/** Fifty steps. Deep enough that a working session does not hit it, bounded so
 * a long session does not keep every intermediate list alive. */
const PLACEMENT_HISTORY = 50;

export function initialPlacements(): PlacementState {
  return { list: [defaultPlacement()], past: [], future: [], gesture: null };
}

export function reducePlacements(
  state: PlacementState, action: PlacementAction,
): PlacementState {
  switch (action.kind) {
    case 'edit': {
      const next = action.apply(state.list);
      /*
       * A CHANGE THAT CHANGES NOTHING IS NOT A STEP. `editPlacement` matches on
       * id, so a selection pointing at a placement that has just been removed
       * produces an identical list — and a history entry restoring the state
       * you are already in is an undo that appears to do nothing, which reads
       * as the button being broken.
       */
      if (JSON.stringify(next) === JSON.stringify(state.list)) return state;
      const extending = action.label !== null && state.gesture === action.label;
      return {
        list: next,
        past: extending ? state.past : [...state.past, state.list].slice(-PLACEMENT_HISTORY),
        /* Any edit abandons the redo branch. Keeping it would let a redo
           reinstate a placement the user has since edited past. */
        future: [],
        gesture: action.label,
      };
    }
    case 'undo': {
      const previous = state.past[state.past.length - 1];
      if (previous === undefined) return state;
      return {
        list: previous,
        past: state.past.slice(0, -1),
        future: [state.list, ...state.future],
        gesture: null,
      };
    }
    case 'redo': {
      const next = state.future[0];
      if (next === undefined) return state;
      return {
        list: next,
        past: [...state.past, state.list].slice(-PLACEMENT_HISTORY),
        future: state.future.slice(1),
        gesture: null,
      };
    }
    case 'endGesture':
      return state.gesture === null ? state : { ...state, gesture: null };
    case 'open':
      return { list: action.list, past: [], future: [], gesture: null };
  }
}

export function EmbroideryStudio({ characters, deepLink }: EmbroideryStudioProps): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<EmbroiderySettings>(DEFAULT_SETTINGS);
  const [palette, setPalette] = useState<PaletteEntry[]>([]);
  const [plan, setPlan] = useState<StitchPlan | null>(null);
  const [mode, setMode] = useState<PreviewMode>('split');
  const [split, setSplit] = useState(0.5);
  const [view, setView] = useState<View>('design');
  /*
   * ══ A DESIGN IS WORKED IN ONE OR MORE PLACES, AND ONE OF THEM IS SELECTED ══
   *
   * The list is the record. The SELECTION is a fact about this editing session
   * and is held as an ID rather than an index, because every operation that
   * makes a list worth having — add, remove, reorder — changes what an index
   * refers to without changing the index. CLAUDE.md has that mistake twice on
   * unrelated surfaces, and in both the code kept working and started being
   * wrong.
   *
   * `null` means "whichever is first", which is the opening state and the
   * state after a removal. Resolving it to a placement is `selected` below, so
   * no caller has to decide what a dangling selection means.
   */
  const [{ list: placements, past, future }, placeDispatch] =
    useReducer(reducePlacements, undefined, initialPlacements);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null);

  /*
   * ══ UNDO AND REDO, OVER THE PLACEMENTS, FOR THIS SESSION ONLY ══
   *
   * IN-SESSION DELIBERATELY. An undo that survives a reload is a HISTORY — a
   * different feature with a stored shape, a retention question and a place in
   * the record — and the thing that needs undoing here is a gesture somebody
   * just made with a mouse. Nothing is written to the costume until Save, so
   * the whole stack is about work that has not been committed yet.
   *
   * OVER THE PLACEMENTS AND NOT THE SETTINGS. Dragging is destructive and
   * imprecise: a position nudged by accident is hard to put back by hand and
   * impossible to name. A density is one of three buttons and the previous
   * value is still on screen, so an undo stack over it would be a control
   * nobody reaches for.
   */
  /* The list, the two stacks and the open gesture are ONE reducer — see
     `reducePlacements` below for why that is not an implementation detail. */
  const [garmentChoice, setGarmentChoice] = useState<GarmentChoice>('illustration');
  const [garmentImage, setGarmentImage] = useState<HTMLImageElement | null>(null);
  /**
   * WHICH SIDE THE GUIDE SHOWS. Chosen by the preset, and deliberately NOT
   * re-derived while dragging: nudging a back-placed motif turns the preset
   * into `custom`, and flipping the garment to the front mid-drag would move
   * the picture out from under the pointer.
   */
  const [garmentSide, setGarmentSide] = useState<GarmentSide>('front');
  /**
   * WHICH GARMENT THE DESIGN IS BEING PREVIEWED ON.
   *
   * A surface, not a costume relationship. It travels WITH the design — a
   * designer who approved a crest on a jacket has to find a jacket when they
   * reopen that costume — but it makes no claim that the costume IS a jacket:
   * a costume's own components are free text and say nothing about cut.
   */
  const [garment, setGarment] = useState<GarmentAssetKey>(DEFAULT_GARMENT);
  /* A photograph only where one exists: the tee's front. See GARMENT_CHOICES. */
  const photoApplies = garment === 'tshirt' && garmentSide === 'front';
  const photoSrc = photoApplies
    ? GARMENT_CHOICES.find((g) => g.key === garmentChoice)?.src ?? undefined
    : undefined;
  const [dropping, setDropping] = useState(false);
  const [zoom, setZoom] = useState(1);

  /*
   * ── THE LINK, HONOURED OR REFUSED ──
   *
   * A character the link names is chosen only if it is in this production's
   * cast — the list the server handed over under the session's own org, so
   * another organisation's id is simply not there. The costume it names is
   * chosen only if it turns out to be that character's (decided when the
   * character's costumes arrive, below). Anything else leaves the field
   * empty and puts one sentence beside it. It is NOT replaced with the first
   * costume in the list: that is somebody's costume, and not the one asked
   * for.
   */
  const linkedCharacter = deepLink?.characterId ?? null;
  const characterLinked = linkedCharacter !== null && characters.some((c) => c.id === linkedCharacter);
  const [characterId, setCharacterId] = useState<string>(characterLinked ? linkedCharacter : '');
  const [linkNote, setLinkNote] = useState<LinkNote | null>(
    linkedCharacter !== null && !characterLinked ? 'character-unknown' : null,
  );
  /** The costume the link asked for, consumed by the first costume list that
   * arrives and never consulted again — a later choice by hand is a choice. */
  const wantedCostume = useRef<string | null>(characterLinked ? (deepLink?.costumeId ?? null) : null);
  const [costumes, setCostumes] = useState<Costume[]>([]);
  const [costumeId, setCostumeId] = useState<string>('');
  const [save, setSave] = useState<SaveState>('idle');
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [onCostume, setOnCostume] = useState<CostumeEmbroidery | null>(null);
  /** Set only when a costume HAS stored artwork and it could not be fetched.
   * A costume with no artwork is an ordinary empty state, never this. */
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const objectUrl = useRef<string | null>(null);
  /**
   * THREAD CHOICES WAITING FOR THE ARTWORK THEY BELONG TO.
   *
   * A restored design knows it was worked in white, green and gold; it cannot
   * know which of the artwork's colours each of those was until the artwork is
   * open and its palette has been read. So they are held here and applied the
   * moment a palette of the same length arrives — which is what re-opening the
   * same file produces, and what re-opening a different one does not.
   */
  const pendingThreads = useRef<string[] | null>(null);

  /**
   * The current palette, reachable without depending on it.
   *
   * Clearing a costume needs the artwork's natural thread mapping, and the
   * costume load effect must not list `palette` among its dependencies — that
   * would re-fetch the costume every time an upload recomputed the colours and
   * re-apply the stored settings over whatever the user had just changed.
   */
  const paletteRef = useRef<PaletteEntry[]>([]);
  useEffect(() => { paletteRef.current = palette; }, [palette]);

  /**
   * WHICH COSTUME THE CURRENT SETTINGS BELONG TO, or null when they are the
   * user's own unsaved composition.
   *
   * This is what separates the two cases that both look like "selecting a
   * costume with no design". Composing a design and THEN choosing where to
   * save it must keep the work; arriving from a costume whose design was
   * loaded must not carry that costume's settings onto the next one. Without
   * the distinction, fixing the second breaks the first — the destination
   * picker would wipe whatever the designer had just set up.
   *
   * Set when a design is loaded from a costume, and when one is saved to it:
   * a save is what binds the configuration on screen to that costume.
   */
  const appliedFrom = useRef<string | null>(null);

  /**
   * THE THREADS FOLLOW THE ARTWORK UNTIL SOMEBODY OVERRIDES THEM.
   *
   * A new upload gets the nearest spool to each colour it is actually made of,
   * which is the answer a designer would have picked by hand nine times in
   * ten. Held as a list the same length as the palette so a change to one
   * colour cannot silently shift the rest.
   */
  useEffect(() => {
    /*
     * A design restored from a costume gets its own threads back, but only
     * onto artwork with the same number of colours. Anything else is a
     * different design wearing the last one's choices.
     *
     * THE REF IS READ AND CLEARED OUT HERE, NOT INSIDE THE UPDATER. React
     * invokes an updater more than once for a single update, and it keeps the
     * LAST result — so clearing the ref inside one meant the first pass
     * returned the restored threads, the second found the ref already empty
     * and returned the defaults, and the defaults won. The restore looked
     * like it had simply not happened.
     */
    const restored = pendingThreads.current;
    const useRestored = restored !== null && restored.length === palette.length
      && palette.length > 0;
    if (useRestored) pendingThreads.current = null;
    setSettings((s) => {
      if (s.threadKeys.length === palette.length && palette.length > 0) return s;
      if (useRestored && restored !== null) return { ...s, threadKeys: restored };
      return { ...s, threadKeys: palette.map((p) => nearestThreadKey(p.rgb)) };
    });
  }, [palette]);

  /**
   * ONE WAY IN FOR ARTWORK, whether a person chose it or a costume brought it
   * back. A second path would be a second set of rules about object URLs,
   * thread reconciliation and error text, and they would drift.
   *
   * `stillWanted` exists because decoding an image is ASYNC and a costume can
   * be changed while it runs. Without it, artwork requested for costume A can
   * land after costume B has loaded and appear on B — which is the leak this
   * studio has already had once, in a different form. The manual upload path
   * passes nothing and behaves exactly as before.
   */
  const openFile = useCallback((next: File | null, stillWanted?: () => boolean) => {
    if (next === null) return;
    setLoadError(null);
    if (!next.type.startsWith('image/')) {
      setLoadError('That is not an image. PNG, JPG, SVG or WebP.');
      return;
    }
    if (next.size > MAX_BYTES) {
      setLoadError('That file is larger than 12 MB. A logo rarely needs to be.');
      return;
    }
    if (objectUrl.current !== null) URL.revokeObjectURL(objectUrl.current);
    const url = URL.createObjectURL(next);
    objectUrl.current = url;
    const img = new Image();
    img.onload = () => {
      /* Superseded while it decoded: drop it, and take its URL with it rather
         than leaving one alive that nothing will ever draw. */
      if (stillWanted !== undefined && !stillWanted()) {
        URL.revokeObjectURL(url);
        if (objectUrl.current === url) objectUrl.current = null;
        return;
      }
      setImage(img);
      setFile(next);
      /* A NEW DESIGN IS A NEW SET OF COLOURS. Carrying the old thread list
         across would map this artwork's colours onto the last one's choices,
         silently. A design restored from a costume gets its own threads back
         through `pendingThreads`, which this emptying is what triggers. */
      setSettings((s) => ({ ...s, threadKeys: [] }));
      setSave('idle');
      setSaveNote(null);
    };
    img.onerror = () => {
      if (stillWanted !== undefined && !stillWanted()) return;
      setLoadError('That image could not be opened.');
    };
    img.src = url;
  }, []);

  useEffect(() => () => {
    if (objectUrl.current !== null) URL.revokeObjectURL(objectUrl.current);
  }, []);

  /* The costumes of whichever character is selected — fetched on demand, so
     the page does not carry the whole cast's wardrobe to render a picker. */
  useEffect(() => {
    if (characterId === '') { setCostumes([]); setCostumeId(''); return undefined; }
    let live = true;
    void fetch(`/api/characters/${characterId}/costumes`)
      .then((r) => (r.ok ? r.json() : { costumes: [] }))
      .then((body: { costumes?: Costume[] }) => {
        if (!live) return;
        const list = body.costumes ?? [];
        setCostumes(list);
        const wanted = wantedCostume.current;
        wantedCostume.current = null;
        if (wanted === null) {
          setCostumeId(list[0]?.id ?? '');
          return;
        }
        /* The link's costume, if it is this character's; otherwise nothing,
           and the note says so. Never the first one — see above. */
        const found = list.find((c) => c.id === wanted);
        setCostumeId(found?.id ?? '');
        setLinkNote(found === undefined ? 'costume-not-theirs' : null);
      })
      .catch(() => { if (live) setCostumes([]); });
    return () => { live = false; };
  }, [characterId]);

  /**
   * ── BRING BACK THE ARTWORK A COSTUME WAS SAVED WITH ──
   *
   * The bytes were always in storage; what was missing was a way to read them.
   * The costume read now mints a presigned URL from the key the SERVER derived,
   * so nothing here names an object and nothing here can reach outside the
   * organisation the costume belongs to.
   *
   * IT COMES BACK AS A `File`, NOT JUST AN IMAGE, and that is load-bearing.
   * `saveDesign` derives the artwork reference from the file it holds; an
   * image with no file behind it would make the next save send no digest at
   * all, and the normaliser would write `sourceKey: null` — a save that
   * silently DELETED the artwork it had just restored. Round-tripping the
   * bytes keeps one save path and re-derives the identical digest, so the key
   * does not move.
   *
   * A COSTUME WITH NO ARTWORK IS NOT AN ERROR. It returns having done nothing,
   * leaving whatever the person is working on alone — an unsaved composition
   * is their document, not the costume's.
   */
  /*
   * THE ADDRESS BAR FOLLOWS THE CHOICE. A studio opened on a costume can be
   * copied from the address bar and opened again on the same costume — and a
   * link that named the wrong costume stops claiming it once nothing is
   * chosen. `replaceState`, not a navigation: the server has nothing new to
   * render and the studio keeps its state.
   */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (characterId === '') {
      url.searchParams.delete('character');
      url.searchParams.delete('costume');
    } else {
      url.searchParams.set('character', characterId);
      if (costumeId === '') url.searchParams.delete('costume');
      else url.searchParams.set('costume', costumeId);
    }
    const next = `${url.pathname}${url.search}`;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [characterId, costumeId]);

  const restoreArtwork = useCallback(async (
    url: string | null, name: string | null, stillWanted: () => boolean,
  ): Promise<void> => {
    if (url === null) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`storage answered ${String(response.status)}`);
      const blob = await response.blob();
      if (!stillWanted()) return;
      openFile(
        new File([blob], name ?? 'artwork', { type: blob.type || 'image/png' }),
        stillWanted,
      );
    } catch {
      if (!stillWanted()) return;
      /*
       * THE WRONG ARTWORK IS WORSE THAN NONE. This costume has a design with
       * artwork we could not fetch; leaving the previous costume's picture on
       * screen beside THIS costume's settings would be a composition nobody
       * authored. So it is cleared and said, and every other control stays
       * usable.
       */
      if (objectUrl.current !== null) {
        URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = null;
      }
      setImage(null);
      setFile(null);
      setRestoreError('The saved artwork could not be opened. Its settings are still here — '
        + 'upload the file again to work on it.');
    }
  }, [openFile]);

  /**
   * ── WHAT IS ALREADY ON THIS COSTUME ──
   *
   * A save that lands in the database and leaves the screen blank on the next
   * visit is indistinguishable from a save that failed, and it is the worse of
   * the two because it looks fine at the time. So selecting a costume reads
   * its design back and puts every setting and the placement where they were.
   *
   * THE ARTWORK ITSELF IS NOT RESTORED, and the panel says so rather than
   * leaving somebody to work it out. Its bytes are in storage under a key this
   * costume holds, but reading them back needs a download route that does not
   * exist yet — so what can be restored is, and what cannot is stated.
   */
  useEffect(() => {
    if (costumeId === '') { setOnCostume(null); return undefined; }
    let live = true;
    void fetch(`/api/costumes/${costumeId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { config?: CostumeConfig; artworkUrl?: string | null } | null) => {
        if (!live) return;
        const saved = body?.config?.embroidery ?? null;
        setOnCostume(saved);
        setRestoreError(null);
        void restoreArtwork(body?.artworkUrl ?? null, saved?.sourceName ?? null, () => live);
        /*
         * ── A COSTUME WITH NO DESIGN SHOWS NO DESIGN ──
         *
         * This used to return here and leave every control where the LAST
         * costume put them: style, density, stitch length, thickness,
         * simplify, threads and the whole placement. The "already on this
         * costume" panel correctly vanished at the same time, so the studio
         * showed one look's configuration while stating that nothing was on
         * the other — and saving then wrote settings nobody had chosen onto
         * the second costume.
         *
         * The defaults come from the same two records the Reset control uses,
         * so there is one answer to "what does an unconfigured design look
         * like" rather than two that can drift. The ARTWORK is deliberately
         * kept: it is the document the user is working on, not something the
         * costume owns, and clearing it would throw away an upload every time
         * they compared two looks.
         */
        if (saved === null) {
          /* Only clear what belonged to ANOTHER costume. An unsaved
             composition is the user's own work and survives choosing where to
             put it. */
          if (appliedFrom.current !== null) {
            appliedFrom.current = null;
            pendingThreads.current = null;
            setSettings({
              ...DEFAULT_SETTINGS,
              threadKeys: paletteRef.current.map((p) => nearestThreadKey(p.rgb)),
            });
            placeDispatch({ kind: 'open', list: [defaultPlacement()] });
            setSelectedPlacementId(null);
            setGarmentSide('front');
            /* The surface is part of the other costume's design, so it goes
               back to the default with the rest of it. Leaving a jacket on
               screen would be the previous costume bleeding through in the one
               place a person would not think to check. */
            setGarment(DEFAULT_GARMENT);
            /* The previous costume's "Saved to this costume." must not stay on
               screen claiming a save that belongs somewhere else. */
            setSave('idle');
            setSaveNote(null);
          }
          return;
        }
        appliedFrom.current = costumeId;
        pendingThreads.current = saved.threadKeys;
        setSettings((s) => ({
          ...s,
          style: saved.style,
          density: saved.density,
          stitchLength: saved.stitchLength,
          thickness: saved.thickness,
          simplify: saved.simplify,
          removeBackground: saved.removeBackground,
        }));
        /* A design stored before 0076 reads back with `placements` anyway —
           the API normalises on write and the migration converted the rows —
           so there is no legacy branch here. An empty list cannot be stored,
           and the fallback is a placement rather than nothing because "worked
           nowhere" is not a state this editor can represent. */
        const restored = saved.placements.length > 0 ? saved.placements : [defaultPlacement()];
        /* Another costume's design is a different document, which is what
           `open` means: undo must not cross from this costume's placements
           into the last one's. */
        placeDispatch({ kind: 'open', list: restored });
        setSelectedPlacementId(null);
        setGarmentSide(sideForPlacement(restored[0]?.preset ?? 'left-chest'));
        /* A design saved before the surface existed has no garment on it; the
           default is the surface it was actually drawn against, so it is the
           honest fallback rather than a guess. */
        setGarment(isGarmentAssetKey(saved.garment) ? saved.garment : DEFAULT_GARMENT);
      })
      .catch(() => { if (live) setOnCostume(null); });
    return () => { live = false; };
  }, [costumeId]);

  /**
   * THE PLACEMENT THE CONTROLS ACT ON.
   *
   * Falls back to the first rather than to a fresh one: a fresh placement here
   * would be a fourth source of truth that the list does not contain, and the
   * sliders would edit something invisible. The list is guaranteed non-empty
   * by every writer below, and `defaultPlacement()` is the last resort only so
   * this has a total answer.
   */
  const placement = useMemo(
    () => placements.find((pl) => pl.id === selectedPlacementId)
      ?? placements[0]
      ?? defaultPlacement(),
    [placements, selectedPlacementId],
  );

  /**
   * THE PLACEMENTS ON THE FACE CURRENTLY SHOWING.
   *
   * One canvas is one side of a garment, so a back panel cannot be drawn on a
   * front view. Filtering is honest; drawing them all onto the front would put
   * a back panel on a chest. What must NOT happen is the count going unsaid —
   * the panel reports how many are on the other side, because a placement
   * silently missing from a preview is the absence failure this repo keeps
   * being bitten by.
   */
  const shownPlacements = useMemo(
    () => placements.filter((pl) => sideForPlacement(pl.preset) === garmentSide),
    [placements, garmentSide],
  );

  /**
   * THE ONE WRITE PATH FOR PLACEMENTS.
   *
   * Every change goes through here so that exactly one place decides what
   * lands in the history. `label` names the gesture in progress — see the
   * comment on `gesture` — and `null` means a discrete action that is its own
   * step: a click on a preset, an add, a remove.
   *
   * Takes a VALUE rather than an updater. An updater would mean pushing to the
   * history from inside a state updater, which React is free to run twice, and
   * a doubled history entry is an undo that appears to do nothing.
   */
  /**
   * THE ONE WRITE PATH FOR PLACEMENTS.
   *
   * Takes an UPDATER, which the reducer applies to the state React hands it.
   * That is what makes two clicks inside one render batch both land: the first
   * version of this took a value computed from a closed-over `placements`, and
   * the second click recomputed from the stale array and lost the first add.
   *
   * `label` names the gesture in progress; `null` is a discrete action that is
   * its own undo step — a preset click, an add, a remove.
   */
  const commit = useCallback((label: string | null, apply: (list: Placement[]) => Placement[]) => {
    placeDispatch({ kind: 'edit', label, apply });
  }, []);

  /** A gesture is over: the pointer came up, or another control was used. */
  const endGesture = useCallback(() => { placeDispatch({ kind: 'endGesture' }); }, []);

  /**
   * EDIT THE SELECTED PLACEMENT, MATCHED BY ID.
   *
   * Never `placements[i] = ...`. The id is the handle precisely because the
   * array's shape is free to change between a control being rendered and
   * being clicked.
   */
  const editPlacement = useCallback((patch: Partial<Placement>, label: string | null) => {
    commit(label, (list) => list.map((pl) => (pl.id === placement.id ? { ...pl, ...patch } : pl)));
  }, [commit, placement.id]);

  /**
   * STEP BACK, AND FORWARD.
   *
   * No selection fix-up. `placement` already falls back to the first entry, so
   * a selection naming a placement absent from the restored list resolves to a
   * real one rather than to nothing — one rule, in one place, rather than a
   * second copy of it here.
   */
  const undo = useCallback(() => { placeDispatch({ kind: 'undo' }); }, []);
  const redo = useCallback(() => { placeDispatch({ kind: 'redo' }); }, []);

  const set = useCallback(<K extends keyof EmbroiderySettings>(
    key: K, value: EmbroiderySettings[K],
  ) => { setSettings((s) => ({ ...s, [key]: value })); }, []);

  const setThread = useCallback((index: number, key: string) => {
    setSettings((s) => {
      const next = [...s.threadKeys];
      while (next.length <= index) next.push(THREADS[0]?.key ?? 'black');
      next[index] = key;
      return { ...s, threadKeys: next };
    });
  }, []);

  const choosePreset = useCallback((preset: PlacementPreset) => {
    /* The id is carried through: choosing "Back" MOVES this placement, it does
       not create a second one. `presetPlacement` takes the id as an argument
       for exactly that reason. */
    editPlacement(preset === 'custom'
      ? { preset }
      : { ...presetPlacement(preset, placement.id), rotation: placement.rotation }, null);
    /* `custom` is reached by dragging rather than by choosing, so it keeps
       whichever side is already showing. */
    if (preset === 'back') setGarmentSide('back');
    else if (preset !== 'custom') setGarmentSide('front');
    setView('garment');
  }, [editPlacement, placement.id, placement.rotation]);

  /**
   * PULL A GARMENT IN. One click, and the preview is already on it — no
   * second "apply" step, and no manual switch to the costume view, because
   * choosing a surface IS asking to see the design on it.
   */
  /**
   * ADD A PLACEMENT, PROPOSING A PLACE THE DESIGN IS NOT ALREADY WORKED.
   *
   * Not a duplicate of the selected one. Two placements at identical
   * coordinates draw exactly on top of each other, so the preview would be
   * unchanged and the only evidence of the click would be a second row — which
   * reads as the button having failed, and invites a second click.
   *
   * So it takes the first preset nothing is using, and falls back to `custom`
   * once every named place is taken.
   */
  const addPlacement = useCallback(() => {
    const id = newPlacementId();
    /*
     * CHOSEN TWICE, AND THAT IS DELIBERATE RATHER THAN SLOPPY.
     *
     * Once out here, because the side to switch the preview to has to be known
     * now; and again inside the updater, against the list the reducer actually
     * holds. Two clicks inside one render batch would otherwise both read this
     * render's `placements` and pick the same place — the second click re-picks
     * from a list that already contains the first addition, so both land and
     * neither is lost.
     *
     * The cap is checked INSIDE for the same reason: an outside check reads a
     * list that may already have grown.
     */
    const wanted = firstFreePreset(placements);
    commit(null, (list) => {
      if (list.length >= MAX_PLACEMENTS) return list;
      const preset = list.some((pl) => pl.preset === wanted) ? firstFreePreset(list) : wanted;
      return [...list, presetPlacement(preset, id)];
    });
    setSelectedPlacementId(id);
    /* Follow it to the side it is on, or the new placement is added to a view
       it cannot appear in and the click looks like it did nothing. */
    setGarmentSide(sideForPlacement(wanted));
    setView('garment');
  }, [commit, placements]);

  /**
   * REMOVE ONE, BY ID.
   *
   * The last one cannot be removed: "worked nowhere" is not a state the record
   * can hold — the API stores at least one placement — so a button that
   * emptied the list would be offering something that silently comes back as
   * one placement on the next read.
   */
  const removePlacement = useCallback((id: string) => {
    /* The "last one stays" rule is inside the updater, against the list the
       reducer holds, not against this render's copy of it. */
    commit(null, (list) => (list.length <= 1 ? list : list.filter((pl) => pl.id !== id)));
    /* The selection is cleared rather than moved to a neighbour. `null`
       resolves to the first, and guessing which survivor somebody meant is
       how a control ends up acting on a placement they were not looking at. */
    setSelectedPlacementId((current) => (current === id ? null : current));
  }, [commit]);

  const chooseGarment = useCallback((key: GarmentAssetKey) => {
    setGarment(key);
    setView('garment');
  }, []);

  /**
   * MOVE THE SELECTED PLACEMENT, AND TURN IT CUSTOM.
   *
   * `label` is the gesture: a canvas drag and a slider are each one undo step
   * however many changes they fire, and two different sliders are two steps
   * because their labels differ.
   */
  const nudge = useCallback((patch: Partial<Placement>, label: string | null = null) => {
    editPlacement({ ...patch, preset: 'custom' }, label);
  }, [editPlacement]);

  const resetAll = useCallback(() => {
    setSettings((s) => ({ ...DEFAULT_SETTINGS, threadKeys: palette.map((p) => nearestThreadKey(p.rgb)) }));
    /* Reset is not an edit, it is a new start, so there is nothing behind it.
       Leaving the stack would let undo walk back INTO the design that was just
       deliberately discarded. */
    placeDispatch({ kind: 'open', list: [defaultPlacement()] });
    setSelectedPlacementId(null);
    setGarmentSide('front');
    setGarment(DEFAULT_GARMENT);
    setMode('split');
    setSplit(0.5);
    setZoom(1);
    setView('design');
  }, [palette]);

  /**
   * EXPORT — the composed garment when that is what is on screen, the design
   * on its own otherwise, drawn through the SAME compose function rather than
   * a second implementation, at four times the preview's size.
   */
  const exportPng = useCallback(() => {
    // Guards the action itself, not only the button that triggers it — the
    // button's own `disabled` can be out of step with a programmatic click.
    if (plan === null || plan.stitches.length === 0) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;

    if (view === 'garment' && garmentImage !== null) {
      canvas.width = 1600;
      canvas.height = Math.round((garmentImage.height / garmentImage.width) * 1600);
      /* EVERY placement on the shown side, not just the selected one — the
         export is what somebody sends to a workshop, and a file showing one
         of three positions is a confidently wrong document. */
      for (const pl of shownPlacements) {
        composeOnGarment(ctx, garmentImage, plan, pl, canvas.width, canvas.height);
      }
    } else {
      const scale = 1600 / plan.width;
      canvas.width = Math.round(plan.width * scale);
      canvas.height = Math.round(plan.height * scale);
      /* No fabric behind it: a design exported on its own is wanted with a
         transparent ground, which is what anybody placing it in a layout
         needs. The fabric on screen is a preview aid, not part of the work. */
      ctx.drawImage(renderStitchedLayer(plan, scale), 0, 0);
    }
    download(canvas, file?.name ?? 'design');
  }, [plan, view, garmentImage, shownPlacements, file]);

  /**
   * SAVE — the artwork to storage, the settings onto the costume.
   *
   * THE READ-BACK IS NOT A SAFETY MECHANISM, AND USED TO BE DESCRIBED AS ONE.
   *
   * `PATCH /costumes/:id` replaces `config` wholesale rather than merging, and
   * this surface owns exactly one key of it. So it has to send the colours,
   * fabric and accessories back untouched, and it has to read them from
   * somewhere — that is what the read-back is for, and that reason has not
   * gone away.
   *
   * What it never did was make the write SAFE. A read followed by a write is
   * a read-modify-write whatever the gap between them; narrowing the gap to
   * milliseconds narrows the odds and changes nothing about the outcome when
   * it happens, which was a silent erasure with nothing on screen saying a
   * value went missing.
   *
   * The `version` carried below is what closes it: the server refuses a write
   * whose token no longer matches the stored row. So the read-back remains as
   * a way of getting the sibling keys — and, usefully, the freshest possible
   * token, which is why it is still done immediately before the write rather
   * than when the costume was selected.
   */
  const saveDesign = useCallback(async () => {
    if (costumeId === '' || plan === null || plan.stitches.length === 0) return;
    setSave('saving');
    setSaveNote(null);
    try {
      /*
       * THE DIGEST, NOT THE KEY. The presign response still carries a
       * `storageKey`; sending it back is what the API now refuses. The server
       * rebuilds the same key from the org and this costume's project, so an
       * artwork reference cannot be pointed at another organisation's object.
       */
      let sourceSha: string | null = null;
      if (file !== null) {
        const digest = await sha256(file);
        const presign = await fetch('/api/uploads', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sha256: digest }),
        });
        if (!presign.ok) throw new Error('Could not get an upload URL.');
        const { url } = await presign.json() as { url: string; storageKey: string };
        const put = await fetch(url, { method: 'PUT', body: file });
        if (!put.ok) throw new Error('The design did not finish uploading.');
        sourceSha = digest;
      }

      const current = await fetch(`/api/costumes/${costumeId}`);
      if (!current.ok) throw new Error('Could not read the costume.');
      const costume = await current.json() as { config?: CostumeConfig; version?: string };

      const patched = await fetch(`/api/costumes/${costumeId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          /* The token from the read above, not from when the costume was
             picked — a stale one here would refuse a save that is in fact
             perfectly current. */
          version: costume.version,
          config: {
            ...costume.config,
            embroidery: {
              sourceSha256: sourceSha,
              sourceName: file?.name ?? null,
              style: settings.style,
              density: settings.density,
              stitchLength: settings.stitchLength,
              thickness: settings.thickness,
              simplify: settings.simplify,
              removeBackground: settings.removeBackground,
              threadKeys: settings.threadKeys,
              garment,
              placements,
            },
          },
        }),
      });
      if (!patched.ok) {
        /*
         * THE SERVER'S REASON IS READ, LOGGED, AND ONLY THEN TRANSLATED.
         *
         * This used to throw the sentence below and never look at the body, so
         * the one refusal a person can actually act on was indistinguishable
         * from every other: `config.embroidery.sourceKey no longer accepted`
         * means the page loaded before the API stopped taking a storage key —
         * a tab left open across a rebuild, which is exactly the state a long
         * demo session gets into. Reloading genuinely fixes it, and
         * `costume-errors.ts` already had that sentence written; the studio
         * simply could not reach it, because the editor was the only caller of
         * this endpoint wired to the table.
         *
         * `explainedCostumeError` rather than `costumeErrorMessage`: the
         * fallback below is MORE specific than the generic costume sentence,
         * so this asks only for a remedy that beats it.
         */
        const refusal = await patched.json().catch(() => ({}));
        console.error('embroidery save refused', refusal.error);
        throw new Error(
          explainedCostumeError(refusal.error) ?? 'The costume did not accept the design.',
        );
      }
      /* The configuration on screen now belongs to this costume, so moving to
         one with no design clears it rather than carrying it across. */
      appliedFrom.current = costumeId;
      setSave('saved');
      setSaveNote('Saved to this costume.');
    } catch (cause) {
      setSave('error');
      /* The user is told what to do next, not what the stack said. */
      setSaveNote(cause instanceof Error ? cause.message : 'That did not save.');
    }
  }, [costumeId, plan, file, settings, placements, garment]);

  const ready = image !== null && plan !== null;
  /**
   * A PLAN CAN EXIST AND STILL BE NOTHING — `ready` alone does not say so.
   *
   * Background removal (`settings.removeBackground`, default on) flood-fills
   * any region matching the artwork's own border colour away; for artwork
   * that is one flat colour throughout, that is the ENTIRE image, and
   * `buildPlan` still returns a real, non-null `StitchPlan` — just one with
   * zero stitches. The plan's own `unworked` counter (see its definition in
   * `lib/embroidery.ts`) does not catch this either: `unworked` counts
   * pieces that got no stitches OUT OF the pieces `shapeField` found, and an
   * entirely-removed region has ZERO pieces, so `unworked` reads `0 of 0` —
   * satisfied, not because nothing was dropped, but because nothing was
   * there to check. `ready` was the one condition every action in this file
   * gated on, so Export produced a blank, successfully-downloading PNG and
   * Save persisted a design that shows nothing when reopened — both
   * reporting success for an embroidery nobody will ever see.
   */
  const hasStitches = plan !== null && plan.stitches.length > 0;

  /**
   * WHICH PALETTE COLOURS ACTUALLY ENDED UP AS STITCHES.
   *
   * Not every one does, and the commonest case is the one that matters: with
   * background removal on, the biggest colour in the artwork — the ground it
   * was drawn on — is deliberately not stitched at all. Offering a thread
   * picker for it is a control that cannot change the picture, and on the
   * first design put through this it was the row at the TOP of the list,
   * at 63%, which is the one a designer reaches for first.
   */
  const stitched = useMemo(() => {
    const seen = new Set<number>();
    for (const st of plan?.stitches ?? []) seen.add(st.thread);
    return seen;
  }, [plan]);

  /**
   * ── HOW MUCH OF THE WORK IS IN EACH THREAD, WHICH IS NOT THE SAME NUMBER ──
   *
   * The panel used to print the colour's share of the ARTWORK, and on a
   * wordmark that read "92% of the artwork · White" beside a picture with
   * essentially no white in it. Both facts were true and the sentence was not:
   * almost all of that white was the ground, lifted away, and what remained
   * worked in white was the inside of two letters.
   *
   * So the figure is now taken from the STITCHES — the thing the picture is
   * made of. A colour that is entirely ground has no stitches and says so
   * instead of showing a percentage.
   */
  const workedShare = useMemo(() => {
    const total = plan?.stitches.length ?? 0;
    const per = new Map<number, number>();
    for (const st of plan?.stitches ?? []) per.set(st.thread, (per.get(st.thread) ?? 0) + 1);
    return (i: number): number => (total === 0 ? 0 : (per.get(i) ?? 0) / total);
  }, [plan]);
  const threadCount = new Set(
    [...stitched].map((i) => settings.threadKeys[i] ?? ''),
  ).size;

  /**
   * WHAT THE SETTINGS ADD UP TO, IN WORDS.
   *
   * A teacher reading "Satin · 3 threads · Medium density · 2,188 stitches"
   * understands what was decided; the same facts spread across four segmented
   * controls read as four unrelated switches. Every figure comes off the plan
   * that was actually drawn, so it cannot describe settings the picture does
   * not have.
   */
  const summary = plan === null ? null : {
    threads: threadCount,
    style: styleLabel(settings.style),
    density: DENSITIES.find((x) => x.key === settings.density)?.label ?? settings.density,
    stitches: plan.stitches.length,
  };

  const dropzone = (
    <label
      className={`emb__drop${dropping ? ' is-over' : ''}${image === null ? '' : ' is-loaded'}`}
      data-testid="emb-dropzone"
      onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        openFile(e.dataTransfer.files.item(0));
      }}
    >
      {/*
        NOT RENDERED UNTIL HYDRATED — apps/web/README.md rule 7. A server-
        rendered file input that receives a change before React attaches
        loses it: the event is not queued. Scene Studio solved this with a
        marker; here the input simply does not exist until it can listen, so
        anything choosing a file (a person, or a test's setInputFiles) waits
        for it. The page's shell grew more client code in the ease-of-use
        pass, which widened this window enough for the suite to fall into it.
      */}
      {hydrated ? (
        <input
          type="file"
          accept={ACCEPT}
          className="emb__file"
          data-testid="emb-file"
          onChange={(e) => openFile(e.target.files?.item(0) ?? null)}
        />
      ) : null}
      <span className="emb__drop-mark" aria-hidden="true">✚</span>
      <span className="emb__drop-title">
        {image === null ? 'Upload a design' : (file?.name ?? 'Design loaded')}
      </span>
      <span className="emb__drop-note">
        {image === null
          ? 'Drop a file here, or choose one — PNG, JPG or SVG, up to 12 MB'
          : 'Drop another file here, or choose one, to replace it'}
      </span>
    </label>
  );

  return (
    <div className="emb" data-testid="embroidery-studio">
      <div className="emb__layout">
        {/* ── LEFT · what the design is and how it is worked ── */}
        <aside className="emb__rail">
          {/* THE UPLOAD MOVES. Empty, it is the whole middle of the screen and
              this rail only names the step; loaded, the picture takes the
              middle and the control shrinks to a row that says what is open.
              A drop target competing with the work for attention is a drop
              target that has already done its job. */}
          <section className="emb__block">
            <Step n={1} label="Artwork" />
            {image === null ? (
              <p className="emb__muted">
                Start by dropping artwork into the panel in the middle — a logo, a
                crest, a wordmark.
              </p>
            ) : dropzone}
            {loadError !== null ? (
              <p className="emb__warn" data-testid="emb-upload-error">{loadError}</p>
            ) : null}
            {/* A SAVED ARTWORK THAT WOULD NOT OPEN. Not the same thing as a
                file the person just picked being unreadable, and not the same
                thing as a costume having no artwork at all. */}
            {restoreError !== null ? (
              <p className="emb__warn" data-testid="emb-restore-error">{restoreError}</p>
            ) : null}
          </section>

          <section className="emb__block">
            <Step n={2} label="Garment" />
            {/*
              ── GARMENT ASSETS ──

              A view over `GARMENT_PATTERNS`, which is the product's own
              garment vocabulary and is enforced by a CHECK on
              `measurement_specifications.garment_type`. Nothing here is a new
              catalogue: the labels, the notes and the cuts are the ones the
              rest of the application already stores.

              Upper-body only, and the note says why — every placement preset
              below names a place on a torso, so a waistband is not a surface
              this vocabulary can describe.
            */}
            <ul className="emb__garments" data-testid="emb-garments">
              {GARMENT_ASSETS.map((g) => (
                <li key={g.key}>
                  <button
                    type="button"
                    className={`emb__garment${garment === g.key ? ' is-active' : ''}`}
                    aria-pressed={garment === g.key}
                    data-testid={`emb-garment-${g.key}`}
                    title={g.note}
                    onClick={() => chooseGarment(g.key)}
                  >
                    <img
                      className="emb__garment-art"
                      src={garmentSrc(g.key, 'front')}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                    />
                    <span className="emb__garment-name">{g.label}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="emb__field-note" data-testid="emb-garment-note">
              {garmentAsset(garment).note}
            </p>
            <p className="emb__field-note emb__garment-scope">
              Upper body only — every placement below names a place on a torso.
            </p>
          </section>

          <section className="emb__block">
            <Step n={3} label="Style" />
            <div className="emb__styles" role="group" aria-label="Embroidery style">
              {STYLE_OPTIONS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={`emb__style${settings.style === s.key ? ' is-active' : ''}`}
                  aria-pressed={settings.style === s.key}
                  data-testid={`emb-style-${s.key}`}
                  onClick={() => set('style', s.key)}
                >
                  <span className="emb__style-name">{s.label}</span>
                  <span className="emb__style-note">{s.note}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="emb__block">
            <Step n={4} label="Placement" />
            {/* NOT OFFERED BEFORE THERE IS ANYTHING TO PLACE. Four live
                sliders reading 16%, 0°, 38%, 34% against an empty stage are
                four numbers about nothing, and they are the loudest thing on
                the panel while the eye is looking for where to start. */}
            {ready ? null : (
              <p className="emb__muted" data-testid="emb-placement-idle">
                Once a design is loaded you can drop it on the chest, a sleeve or
                the back, then drag it into place.
              </p>
            )}
            {/*
              ══ EVERY PLACE THE DESIGN IS WORKED, AND WHICH ONE IS SELECTED ══

              Keyed on the placement's own id, never the index. CLAUDE.md's
              third shape of the positional rule is precisely this list: a
              palette editor keyed its rows on mutable content, React unmounted
              the row on the first keystroke, and the field kept one character.

              THE STITCH FIGURE IS ON EVERY ROW AND LABELLED ON EVERY ROW. A
              partially applied marker is worse than none — the master
              breakdown marked one scene reference "(position)" and left the
              identical figure unmarked beside it on 94 rows, which taught the
              reader that unmarked meant the production's own number.

              And the figure is the SAME on every row, because the count does
              not change with scale. That is a known defect in one direction,
              not a measurement, so the note below says it rather than leaving
              a reader to conclude that a sleeve badge and a back panel really
              do take identical work.
            */}
            {ready ? (
              <>
                <ul className="emb__places" data-testid="emb-placements">
                  {placements.map((pl) => (
                    <li
                      key={pl.id}
                      className={`emb__place${pl.id === placement.id ? ' is-active' : ''}`}
                      data-testid="emb-placement-row"
                      data-placement-id={pl.id}
                    >
                      <button
                        type="button"
                        className="emb__place-pick"
                        data-testid="emb-placement-select"
                        aria-pressed={pl.id === placement.id}
                        onClick={() => setSelectedPlacementId(pl.id)}
                      >
                        <span className="emb__place-where">{placementLabel(pl.preset)}</span>
                        <span className="emb__place-side">
                          {sideForPlacement(pl.preset) === 'back' ? 'back' : 'front'}
                        </span>
                        {summary === null ? null : (
                          <span className="emb__place-count" data-testid="emb-placement-stitches">
                            {summary.stitches.toLocaleString()}{' '}
                            <span data-testid="emb-placement-stitch-qualifier">
                              preview stitches
                            </span>
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        className="emb__place-drop"
                        data-testid="emb-placement-remove"
                        disabled={placements.length <= 1}
                        aria-label={`Remove the ${placementLabel(pl.preset).toLowerCase()} placement`}
                        onClick={() => removePlacement(pl.id)}
                      >&times;</button>
                    </li>
                  ))}
                </ul>
                <div className="emb__place-tools">
                  <button
                    type="button"
                    className="emb__ghost"
                    data-testid="emb-placement-add"
                    disabled={placements.length >= MAX_PLACEMENTS}
                    onClick={addPlacement}
                  >Add a placement</button>
                  {/* IN-SESSION ONLY, and the title says so rather than
                      letting somebody rely on it across a reload. Disabled
                      rather than hidden: a control that appears when it
                      becomes usable moves everything beside it. */}
                  <button
                    type="button"
                    className="emb__ghost"
                    data-testid="emb-placement-undo"
                    disabled={past.length === 0}
                    title="Undo the last placement change. This session only."
                    onClick={undo}
                  >Undo</button>
                  <button
                    type="button"
                    className="emb__ghost"
                    data-testid="emb-placement-redo"
                    disabled={future.length === 0}
                    title="Redo. This session only."
                    onClick={redo}
                  >Redo</button>
                  {placements.length >= MAX_PLACEMENTS ? (
                    <span className="emb__muted" data-testid="emb-placement-cap">
                      {`${String(MAX_PLACEMENTS)} is as many as one design records.`}
                    </span>
                  ) : null}
                </div>
                {placements.length > 1 ? (
                  <p className="emb__muted" data-testid="emb-placements-note">
                    {`${String(placements.length)} placements, `}
                    <b>{(summary?.stitches ?? 0) * placements.length > 0
                      ? ((summary?.stitches ?? 0) * placements.length).toLocaleString()
                      : '0'}</b>
                    {' preview stitches in total. '}
                    Every placement reports the same figure because the count does
                    not change with size — a sleeve badge and a back panel are
                    both this number. It is a preview figure, not a quote.
                  </p>
                ) : null}
                {shownPlacements.length !== placements.length ? (
                  <p className="emb__muted" data-testid="emb-placements-elsewhere">
                    {`${String(placements.length - shownPlacements.length)} not shown here — `}
                    one view is one side of the garment. Switch sides to see them.
                  </p>
                ) : null}
              </>
            ) : null}
            {/* THE PRESETS ARE ALSO THE KEYBOARD PATH. Dragging is a mouse
                gesture and a dragged position is a number nobody can say out
                loud; "Left chest" is something a tailor can be told over the
                phone. Both are kept, and the preset's name survives in the
                record when one is chosen. */}
            <div className="emb__presets" role="group" aria-label="Placement">
              {PLACEMENT_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`emb__preset${placement.preset === p.key ? ' is-active' : ''}`}
                  aria-pressed={placement.preset === p.key}
                  data-testid={`emb-placement-${p.key}`}
                  disabled={!ready}
                  onClick={() => choosePreset(p.key)}
                >{p.label}</button>
              ))}
            </div>
            {/*
              THE ONE THING A SAVED PLACEMENT CANNOT SAY.

              A position is stored as a preset plus fractions, and dragging
              turns the preset into `custom` — which records WHERE the motif
              sits but not WHICH SIDE it sits on. So a custom position
              re-opens against the front. Rather than let that look like a
              decision somebody made, it says so, and names the control that
              does record a side.
            */}
            {ready && placement.preset === 'custom' ? (
              <p className="emb__muted" data-testid="emb-placement-custom-note">
                A dragged position is saved without a side, so it re-opens on the
                front. Use <b>Back</b> if the design belongs on the back.
              </p>
            ) : null}
            <Slider
              label="Size" testId="emb-scale" min={0.05} max={0.8} step={0.01}
              value={placement.scale} disabled={!ready}
              display={`${Math.round(placement.scale * 100)}%`}
              onChange={(v) => nudge({ scale: v }, `scale:${placement.id}`)}
            />
            <Slider
              label="Rotation" testId="emb-rotation" min={-180} max={180} step={1}
              value={placement.rotation} disabled={!ready}
              display={`${Math.round(placement.rotation)}°`}
              onChange={(v) => nudge({ rotation: v }, `rotation:${placement.id}`)}
            />
            <Slider
              label="Across" testId="emb-x" min={0.04} max={0.96} step={0.005}
              value={placement.x} disabled={!ready}
              display={`${Math.round(placement.x * 100)}%`}
              onChange={(v) => nudge({ x: v }, `x:${placement.id}`)}
            />
            <Slider
              label="Down" testId="emb-y" min={0.04} max={0.96} step={0.005}
              value={placement.y} disabled={!ready}
              display={`${Math.round(placement.y * 100)}%`}
              onChange={(v) => nudge({ y: v }, `y:${placement.id}`)}
            />
          </section>

          <section className="emb__block">
            <Step n={5} label="Save to costume" />
            <label className="emb__field">
              <span className="emb__field-label">Character</span>
              <select
                className="emb__select" data-testid="emb-character"
                value={characterId}
                onChange={(e) => { setLinkNote(null); setCharacterId(e.target.value); }}
              >
                <option value="">Choose a character…</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>{c.canonicalName}</option>
                ))}
              </select>
            </label>
            <label className="emb__field">
              <span className="emb__field-label">Costume</span>
              <select
                className="emb__select" data-testid="emb-costume"
                value={costumeId}
                disabled={costumes.length === 0}
                onChange={(e) => { setLinkNote(null); setCostumeId(e.target.value); }}
              >
                {costumes.length === 0 || costumeId === '' ? <option value="">{costumes.length === 0 ? 'No costumes yet' : 'Choose a costume'}</option> : null}
                {costumes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.variationLabel === null ? '' : ` · ${c.variationLabel}`}
                  </option>
                ))}
              </select>
            </label>
            {/*
              ── A DEAD END IS NOT AN EMPTY STATE ──

              A design can only be saved ONTO a costume, and a character has no
              costume until somebody makes one. Until then the select is
              disabled, Save is disabled, and the only thing on screen is the
              phrase "No costumes yet" — which states the fact and withholds
              the one thing the reader needs: that costumes are made on the
              character's own page, and that going there takes a moment. Every
              other gate in this product says where to go. This one did not,
              and it sits on the step the whole panel exists for, so the panel
              read as a feature that does not work rather than one not yet
              reached.

              ONLY ONCE A CHARACTER IS CHOSEN. Before that, "no costumes" is
              not a state anybody is in — nothing has been asked — and a note
              would answer a question the reader has not got to.
            */}
            {linkNote !== null ? (
              <span className="emb__field-note emb__warn" data-testid="emb-link-note">
                {linkNote === 'character-unknown'
                  ? 'The link named a character who is not in this production. Choose one above.'
                  : `The link named a costume that is not ${
                    characters.find((c) => c.id === characterId)?.canonicalName ?? 'this character'
                  }’s. Choose one of theirs, or open the right character.`}
              </span>
            ) : null}
            {characterId !== '' && costumes.length === 0 ? (
              <span className="emb__field-note" data-testid="emb-no-costumes">
                This character has no costume to attach a design to yet. Costumes are made
                on the character&rsquo;s own page —{' '}
                <a href={hrefFor('character', characterId)}>
                  open {characters.find((c) => c.id === characterId)?.canonicalName
                    ?? 'the character'}
                </a>{' '}
                and add one, then come back and choose it here.
              </span>
            ) : null}
            {/* WHAT IS ALREADY THERE, BEFORE ANYTHING IS OVERWRITTEN. Saving
                replaces the costume's design outright, and a teacher clicking
                Save should be able to see what that is going to displace. */}
            {onCostume === null ? null : (
              <div className="emb__saved" data-testid="emb-saved">
                <span className="emb__saved-head">Already on this costume</span>
                <span className="emb__saved-body">{describeDesign(onCostume)}</span>
                <span className="emb__saved-note">
                  {/* WAS A LIMITATION, IS NOW A FACT. This said the artwork was
                      not re-opened; it is, so the sentence had to go rather
                      than survive as a stale disclaimer. */}
                  Its artwork, settings and placement are all restored above.
                </span>
              </div>
            )}
            <button
              type="button"
              className="emb__primary emb__primary--block"
              data-testid="emb-save"
              disabled={!ready || !hasStitches || costumeId === '' || save === 'saving'}
              onClick={() => { void saveDesign(); }}
            >
              {save === 'saving' ? 'Saving…' : 'Save design'}
            </button>
            {saveNote !== null ? (
              <p
                className={save === 'error' ? 'emb__warn' : 'emb__good'}
                data-testid="emb-save-note"
              >{saveNote}</p>
            ) : null}
            {/* WHERE THE DESIGN ENDS UP. The costume sheet is the page that
                shows this design on the costume beside its garments and the
                actor's measurements — the thing to open after a save. Only
                once a costume is chosen: there is no sheet for no costume. */}
            {characterId !== '' && costumeId !== '' ? (
              <a
                className="emb__sheet-link"
                data-testid="emb-sheet-link"
                href={hrefFor('costume', costumeId, { parent: characterId })}
              >
                Open this costume’s sheet →
              </a>
            ) : null}
          </section>
        </aside>

        {/* ── CENTRE · the work, and it gets the room ── */}
        <section className="emb__centre">
          <div className="emb__viewbar">
            {/* NOT A NUMBERED STEP. The preview is the stage every step acts
                on, not a thing a person does fifth. Numbering it made the rail
                read 1-2-3-4 and then jump the centre column. */}
            <h2 className="emb__eyebrow emb__eyebrow--stage">Preview</h2>
            <div className="emb__views">
              <div className="actorws__group" role="group" aria-label="Compare">
                {(['original', 'embroidery', 'split'] as PreviewMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`actorws__seg${view === 'design' && mode === m ? ' is-active' : ''}`}
                    aria-pressed={view === 'design' && mode === m}
                    data-testid={`emb-mode-${m}`}
                    onClick={() => { setMode(m); setView('design'); }}
                  >
                    {m === 'original' ? 'Original' : m === 'embroidery' ? 'Embroidery' : 'Side by side'}
                  </button>
                ))}
              </div>
              {view === 'design' ? (
                <div className="actorws__group" role="group" aria-label="Zoom">
                  {([[1, 'Fit'], [2, '2×'], [3, '3×']] as const).map(([z, label]) => (
                    <button
                      key={z}
                      type="button"
                      className={`actorws__seg${zoom === z ? ' is-active' : ''}`}
                      aria-pressed={zoom === z}
                      data-testid={`emb-zoom-${z}`}
                      onClick={() => setZoom(z)}
                    >{label}</button>
                  ))}
                </div>
              ) : null}
              <span className="emb__views-then" aria-hidden="true">then</span>
              <div className="actorws__group" role="group" aria-label="Costume">
                <button
                  type="button"
                  className={`actorws__seg${view === 'garment' ? ' is-active' : ''}`}
                  aria-pressed={view === 'garment'}
                  data-testid="emb-view-garment"
                  onClick={() => setView('garment')}
                >On the costume</button>
              </div>
              {view === 'garment' && photoApplies ? (
                <div className="actorws__group" role="group" aria-label="Garment photo" data-testid="emb-photo-choices">
                  {GARMENT_CHOICES.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      className={`actorws__seg${garmentChoice === g.key ? ' is-active' : ''}`}
                      aria-pressed={garmentChoice === g.key}
                      data-testid={`emb-photo-${g.key}`}
                      onClick={() => setGarmentChoice(g.key)}
                    >{g.label}</button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="emb__hero">
            {image === null ? (
              <div className="emb__welcome" data-testid="emb-no-design">
                {dropzone}
                <p className="emb__welcome-note">
                  Your artwork is read here in the browser and redrawn as thread —
                  colours reduced to a working set of spools, laid as stitches that
                  follow the shapes.
                </p>
              </div>
            ) : view === 'design' ? (
              <EmbroideryCanvas
                image={image}
                settings={settings}
                mode={mode}
                split={split}
                onSplit={setSplit}
                zoom={zoom}
                onPalette={setPalette}
                onPlan={setPlan}
              />
            ) : (
              <EmbroideryPlacementView
                side={garmentSide}
                garment={garment}
                plan={plan}
                placement={placement}
                placements={shownPlacements}
                onMove={(x, y) => nudge({ x, y }, `drag:${placement.id}`)}
                onMoveEnd={endGesture}
                onGarmentReady={setGarmentImage}
                photoSrc={photoSrc}
              />
            )}
          </div>

          <p className="emb__stagenote">
            {image === null
              ? 'Nothing is uploaded anywhere until you save the design onto a costume.'
              : view === 'design'
                ? mode === 'split'
                  ? 'Drag the divider to compare the artwork with the embroidery.'
                  : 'Adjust the style and stitch settings on the left; the preview follows.'
                : photoSrc !== undefined
                  ? 'Drag the design to move it. This is a real photographed garment — shown here for placement only; the choice itself is not yet saved as part of this costume’s own record.'
                  : 'Drag the design to move it. The garment is a plain guide for size and position — not this costume’s own pattern.'}
          </p>

          {/* ── WHAT WAS DECIDED, AND THE WAY OUT ── */}
          <div className="emb__bottom">
            {summary === null ? (
              <p className="emb__bottom-note">No design yet.</p>
            ) : (
              <ul className="emb__facts" data-testid="emb-summary">
                <li><b>{summary.threads}</b> thread{summary.threads === 1 ? '' : 's'}</li>
                <li>{summary.style} stitch</li>
                <li>{summary.density} density</li>
                {/*
                  THE COUNT SAYS WHOSE IT IS.

                  It was a bare bolded number beside the threads and the style,
                  and a stitch count is what a workshop QUOTES ON. This one is
                  not a machine stitch count and is wrong as one in two
                  independent ways, both in the same direction:

                    · the preview is laid ~2.4x more open than real fill —
                      PITCH medium is 5px at the engine's own 5.12px/mm, so
                      0.98mm between rows where real fill runs about 0.4mm.
                      WORKING_SIZE's comment says why that is right for a
                      PICTURE: at true density the rows would be 2px apart and
                      the preview would be mush.

                    · it does not move when the design is scaled. `buildPlan`
                      takes no placement and `EmbroiderySettings` has no scale,
                      so the same artwork on a sleeve (0.11 of the garment) and
                      across a back (0.44 — sixteen times the area) reports the
                      SAME figure.

                  This is departure 2's shape in a different unit: the model
                  does not cost the wardrobe because its itemisation measured
                  half an outfit and a systematic error does not average out. A
                  tailor who quotes against this under-quotes, always.

                  So it is labelled where it is read, not only on the export
                  control below.
                */}
                <li>
                  <b>{summary.stitches.toLocaleString()}</b>{' '}
                  <span data-testid="emb-stitch-qualifier">preview stitches</span>
                </li>
              </ul>
            )}
            {/* A PLAN EXISTS BUT NOTHING WAS LAID — the fact above already
             * says "0 stitches" honestly, but a bare number sitting among
             * three ordinary facts does not read as a problem, and gives no
             * way out. This names the likely cause (background removal ran
             * over everything) and the real control that can fix it
             * (the "Flat background" choice, always reachable, never gated
             * on `ready`). */}
            {summary !== null && summary.stitches === 0 ? (
              <p className="emb__warn" data-testid="emb-empty-plan">
                Nothing will actually be stitched from this artwork — likely
                the whole image was lifted away as background. Try &quot;Keep&quot;
                under Flat background, or different artwork. Export and Save
                are off until something is worked.
              </p>
            ) : null}
            <span className="emb__bottom-tools">
              <button
                type="button" className="emb__ghost" data-testid="emb-reset"
                onClick={resetAll} disabled={!ready}
              >Reset</button>
              <button
                type="button" className="emb__primary" data-testid="emb-export"
                onClick={exportPng} disabled={!ready || !hasStitches}
              >Export Preview PNG</button>
            </span>
          </div>
          <p className="emb__caption">
            <b>Preview PNG — not a DST/PES machine file.</b>{' '}
            <span data-testid="emb-count-caveat">
              The stitch count above is this preview&rsquo;s, not a
              machine&rsquo;s: the fill is drawn more openly than it would be
              sewn, and it does not change when the design is scaled. Do not
              quote from it.
            </span>
          </p>
          <Why>
            A machine file is a separate digitising step this does not do, so the export must not
            be sent to a machine shop as though it were one.
          </Why>
        </section>

        {/* ── RIGHT · the threads, the placement, the costume ── */}
        <aside className="emb__rail">
          <section className="emb__block emb__block--refine">
            <h3 className="emb__refine-head">Refine</h3>
            <p className="emb__refine-note">
              How the stitching is worked. The defaults suit most artwork.
            </p>
          </section>

          <section className="emb__block">
            <h4 className="emb__sub">Stitch</h4>
            <Choice
              label="Density" value={settings.density} options={DENSITIES}
              onPick={(v) => set('density', v as Density)} testId="emb-density"
              note="How close the rows are laid."
            />
            <Choice
              label="Stitch length" value={settings.stitchLength} options={LENGTHS}
              onPick={(v) => set('stitchLength', v as StitchLength)} testId="emb-length"
            />
            <Choice
              label="Thread thickness" value={settings.thickness} options={THICKNESSES}
              onPick={(v) => set('thickness', v as Thickness)} testId="emb-thickness"
            />
          </section>

          <section className="emb__block">
            <h4 className="emb__sub">Artwork</h4>
            <label className="emb__field">
              <span className="emb__field-head">
                <span className="emb__field-label">Simplify</span>
                <span className="emb__field-value" data-testid="emb-simplify-value">
                  {['None', 'Light', 'Medium', 'Strong'][settings.simplify] ?? 'Light'}
                </span>
              </span>
              <input
                type="range" min={0} max={3} step={1}
                value={settings.simplify}
                className="emb__range"
                data-testid="emb-simplify"
                aria-label="Simplify"
                onChange={(e) => set('simplify', Number(e.target.value))}
              />
              <span className="emb__field-note">
                Drops detail too small to stitch. Very fine strokes stay rough however
                this is set — thread has a minimum size. The original is never changed.
              </span>
            </label>
            <Choice
              label="Flat background"
              value={settings.removeBackground ? 'remove' : 'keep'}
              options={[{ key: 'remove', label: 'Remove' }, { key: 'keep', label: 'Keep' }]}
              onPick={(v) => set('removeBackground', v === 'remove')}
              testId="emb-background"
              /* SAYS WHAT IT ACTUALLY DOES. It lifts a plain ground away from
                 the edges of the artwork — it is not a cut-out tool, and a
                 label that let somebody expect one on a photograph would be
                 promising something this does not do. */
              note="Lifts a plain ground away from the artwork's edges. It cannot cut a subject out of a photograph."
            />
          </section>

          <section className="emb__block">
            <h4 className="emb__sub">Thread palette</h4>
            {palette.length === 0 ? (
              <p className="emb__muted" data-testid="emb-no-palette">
                The colours your artwork is made of appear here, each paired with the
                spool it would be worked in.
              </p>
            ) : (
              <ul className="emb__threads" data-testid="emb-threads">
                {palette.slice(0, MAX_THREADS).map((entry, i) => {
                  const chosen = settings.threadKeys[i] ?? nearestThreadKey(entry.rgb);
                  const worked = stitched.has(i);
                  const spool = threadByKey(chosen);
                  return (
                    <li
                      key={entry.hex + String(i)}
                      className={`emb__thread-row${worked ? '' : ' is-unworked'}`}
                      data-testid={`emb-thread-row-${i}`}
                      data-worked={worked ? 'true' : 'false'}
                    >
                      <span className="emb__thread-head">
                        <span
                          className="emb__thread-from"
                          style={{ background: entry.hex }}
                          aria-hidden="true"
                        />
                        <span className="emb__thread-share">
                          {worked
                            ? `${Math.max(1, Math.round(workedShare(i) * 100))}% of the stitching`
                            : `${Math.round(entry.share * 100)}% of the artwork`}
                        </span>
                        {worked ? (
                          /* THE SPOOL HAS A NAME. A ring around one of eight
                             identical dots says WHICH is chosen and never says
                             WHAT it is, and "the gold one" is how a costume
                             department actually refers to it. */
                          <span className="emb__thread-name" data-testid={`emb-thread-name-${i}`}>
                            {spool.name}
                          </span>
                        ) : (
                          <span className="emb__thread-off" data-testid={`emb-thread-off-${i}`}>
                            ground — lifted away
                          </span>
                        )}
                      </span>
                      {worked ? (
                        <span className="emb__thread-picks">
                          {THREADS.map((t) => (
                            <button
                              key={t.key}
                              type="button"
                              className={`emb__swatch${chosen === t.key ? ' is-active' : ''}`}
                              style={{ background: t.hex }}
                              title={t.name}
                              aria-label={`${t.name} thread for the colour that is ${Math.max(1, Math.round(workedShare(i) * 100))} per cent of the stitching`}
                              aria-pressed={chosen === t.key}
                              data-testid={`emb-thread-${i}-${t.key}`}
                              onClick={() => setThread(i, t.key)}
                            />
                          ))}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

/**
 * The step number on a panel heading.
 *
 * Numbered because the order is real — you cannot choose a thread before there
 * is artwork to choose it for — and a first-time user who reads the rails left
 * to right, top to bottom, has done the job in the right order without being
 * told. The numeral is decorative to a screen reader, which gets the heading
 * text; a "1" announced before every heading is noise, not structure.
 */
function Step({ n, label }: { n: number; label: string }): React.ReactElement {
  return (
    <h2 className="emb__eyebrow">
      <span className="emb__step" aria-hidden="true">{n}</span>
      {label}
    </h2>
  );
}

function download(canvas: HTMLCanvasElement, name: string): void {
  canvas.toBlob((blob) => {
    if (blob === null) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    /* The filename says what it is, so a file that has left this screen still
       says it when somebody finds it in a downloads folder a week later. */
    a.download = `${name.replace(/\.[^.]+$/, '')}-embroidery-preview.png`;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

function Choice({ label, value, options, onPick, testId, note }: {
  label: string;
  value: string;
  options: { key: string; label: string }[];
  onPick: (key: string) => void;
  testId: string;
  note?: string;
}): React.ReactElement {
  return (
    <div className="emb__field">
      <span className="emb__field-label">{label}</span>
      <div className="emb__choice" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            className={`emb__chip${value === o.key ? ' is-active' : ''}`}
            aria-pressed={value === o.key}
            data-testid={`${testId}-${o.key}`}
            onClick={() => onPick(o.key)}
          >{o.label}</button>
        ))}
      </div>
      {note === undefined ? null : <span className="emb__field-note">{note}</span>}
    </div>
  );
}

function Slider({ label, value, min, max, step, display, onChange, testId, disabled }: {
  label: string; value: number; min: number; max: number; step: number;
  display: string; onChange: (v: number) => void; testId: string; disabled?: boolean;
}): React.ReactElement {
  return (
    <label className={`emb__field${disabled === true ? ' is-idle' : ''}`}>
      <span className="emb__field-head">
        <span className="emb__field-label">{label}</span>
        <span className="emb__field-value" data-testid={`${testId}-value`}>{display}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        className="emb__range" data-testid={testId} aria-label={label}
        aria-valuetext={display} disabled={disabled === true}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
