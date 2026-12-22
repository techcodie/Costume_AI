/**
 * Scene Studio. The one screen that is built, wired to the real API.
 *
 * The upload sequence, and why it is shaped this way:
 *
 *   1. sha256 IN THE BROWSER. It makes the storage key content-addressed, so
 *      the same file twice is the same object, and the server verifies it
 *      against the stored bytes before parsing — a client cannot claim a digest
 *      and collide with a colleague's script.
 *
 *   2. An Idempotency-Key minted WHEN THE FILE IS CHOSEN, not per request, and
 *      reused on every retry of that action. A key minted per request would be
 *      a different key on the retry, which is the same as having none — and
 *      what it prevents is two breakdowns and two bills from one double-click.
 *
 *   3. PUT straight to storage. The bytes never touch a Node process.
 *
 *   4. Then, and only then, tell the API the key.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { COPY } from '../lib/tokens';
import {
  newIdempotencyKey, sha256,
  type AnalysisEstimate, type ApiFailure, type BudgetResponse, type CostumeView,
  type ElementCategory, type LookEstimate, type Scene, type SceneTag,
  type Script,
} from '../lib/api';
import { SceneListingFailed, fetchAllScenes } from '../lib/scene-listing';
import { charactersOf } from '../lib/character-script';
import { cueIdentity } from '@costume/screenplay-parser/speech';
import { CastFilter } from './CastFilter';
import { ParseErrorPanel } from './ParseErrorPanel';
import { SceneStudioTabs } from './SceneStudioTabs';
import { announceScript } from './ScriptCrumb';
import { formatRate } from '@costume/screenplay-parser/rate';
import { StoryDayHeader } from './StoryDayHeader';
import { SAMPLE_SCRIPT } from '../lib/sample';
import { StoryDayCorrectionBar, type StoryDaySceneState } from './StoryDayCorrectionBar';
import {
  storyDayCandidates,
  type StoryDayCorrection,
  type StoryDayCorrectionKind,
} from '@costume/screenplay-parser/story-day';
import { ProfileStrip, WarningStrip } from './ProfileStrip';
import { DraftPicker, type Draft } from './DraftPicker';
import { ScenePanel } from './ScenePanel';
// ── ✎ Edit scene: heading corrections (correct_heading) ──
import { EditSceneControl } from './EditSceneForm';
import { HeadingWithMark } from './CorrectedMark';
import { UnresolvedHeadingCorrections } from './UnresolvedHeadingCorrections';
import { storyDayAt } from '../lib/edit-scene';
import { PropagationOffer, TagBar } from './TagBar';
import { SpendMeter } from './SpendMeter';
import { StaleBanner } from './StaleBanner';
import { SceneStrip } from './SceneStrip';
import { SceneFind } from './SceneFind';
import { PrintableContactSheet } from './SceneContactSheet';
import {
  NO_HEADING, addAfterRefusal, approveRefusal, frameLabel, locationCount, mergeRefusal, missingRefs, neighbours, operationName,
  readAddPreview, sceneMatches, spokenLabel, stepScene, type AddPreview,
} from '../lib/scene-frame';
import type { HeroFigures } from '../lib/scene-hero';
import { sceneChecks, scriptCheckCounts, type CheckRule } from '../lib/scene-checks';
import {
  budgetBreakdown, continuityRisk, sceneCast, sceneMoney, type BudgetMode, type SceneCast,
} from '../lib/scene-workspace';
import { MODEL_STEP_SLOT } from './ss/SceneHeroControls';
import { SceneFigures } from './ss/SceneFigures';
import { SceneWorkspace, type CostumeOp } from './ss/SceneWorkspace';
import { SceneBudgetOverview } from './ss/SceneBudgetOverview';
import { SceneChecks } from './ss/SceneChecks';
import { useWorkspaceData } from './ss/useWorkspaceData';

type Phase = 'empty' | 'uploading' | 'parsing' | 'ready' | 'error';

/** One change this page wrote: the server's seq for it, the request, and what it did in words. */
interface Written { seq: number; body: Record<string, unknown>; what: string }

/** A moods-and-briefs run as the server holds it (GET .../analyse/job), the fields this page reads. */
interface JobView {
  status: 'running' | 'done' | 'failed';
  scenesDone: number;
  scenesTotal: number;
  providerFailures: number;
  /** Scenes the AI service's own limits left unasked — written nowhere, their earlier moods and briefs kept. */
  limited?: number;
  /** Of those, scenes too long for one request. */
  tooLong?: number;
  /** Why, in the words the server built from the service's answer. */
  limitMessage?: string | null;
  startedAt: string;
  error: string | null;
}

/** What the last finished run did, in its own numbers. */
export interface RunOutcome {
  done: number; total: number; providerFailures: number;
  limited: number; tooLong: number; limitMessage: string | null;
}

/**
 * A load that failed. THROWN, so a caller cannot carry on by doing nothing.
 *
 * `rendered` says whether the failure already put a full panel on screen. When
 * it did, a caller that catches this must not ALSO raise a banner — two
 * descriptions of one failure read as two failures.
 */
class LoadFailed extends Error {
  readonly rendered: boolean;
  constructor(message: string, rendered = false) {
    super(message);
    this.name = 'LoadFailed';
    this.rendered = rendered;
  }
}

/** How a read that did not complete is held, so it cannot be mistaken for data. */
type ReadState = 'idle' | 'loaded' | 'failed';

export function SceneStudio({
  initialScript, initialScenes, initialDrafts, initialCharacter = null, initialSceneId = null, initialSample = false,
  initialView = 'workspace', initialFigures = null, dock = null,
}: {
  initialScript: Script | null;
  initialScenes: Scene[];
  initialDrafts: Draft[];
  /** `?character=` — narrow the sheet to this roster key on arrival. */
  initialCharacter?: string | null;
  /** `?scene=` — open on this scene, BY ID; ignored when this draft has no such scene. */
  initialSceneId?: string | null;
  /** `?sample=1` — upload the bundled sample script on arrival. Honoured only
   *  when the production has no script at all; see the effect below. */
  initialSample?: boolean;
  /** `?view=script` — open the selected scene's second view, "Full script & breakdown". */
  initialView?: 'workspace' | 'script';
  /** Sir's figures as the server read them, drawn under the tabs. Null where the page has none to give. */
  initialFigures?: HeroFigures | null;
  /** The dock of sections (SceneStudioSections), placed where sir puts it: after the checks, before the details. */
  dock?: React.ReactNode;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>(initialScript === null ? 'empty' : 'ready');
  const [script, setScript] = useState<Script | null>(initialScript);
  const [scenes, setScenes] = useState<Scene[]>(initialScenes);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>(initialDrafts);
  const [selectedId, setSelectedId] = useState<string | null>(
    (initialSceneId !== null && initialScenes.some((s) => s.id === initialSceneId)
      ? initialSceneId : null)
      ?? initialScenes[0]?.id ?? null,
  );
  /*
   * A LATER `?scene=` ON THE SAME PAGE is honoured too. The command palette
   * (and any link) can navigate /scene → /scene?scene=<id> without a remount;
   * the server passes the new id down, and the initial state above has
   * already been used. Matched by id against the scenes on screen, and
   * ignored when this draft has no such scene — same rule as on arrival.
   */
  useEffect(() => {
    if (initialSceneId !== null && scenes.some((s) => s.id === initialSceneId)) {
      setSelectedId(initialSceneId);
    }
    // Only when the link changes, not when the scene list is re-read: a
    // re-read must not yank the selection back to a link followed earlier.
  }, [initialSceneId]);

  /**
   * THE SHEET, NARROWED TO ONE CHARACTER — a roster key, or null for everyone.
   *
   * A link can carry any spelling (`?character=vesna`), so it is read through
   * the cue rule before it is looked up, the same as a printed cue.
   */
  const [castFilter, setCastFilter] = useState<string | null>(
    initialCharacter === null ? null : cueIdentity(initialCharacter) ?? initialCharacter,
  );
  /** Sir's "Find a scene or character" box: what is typed in it, as typed. */
  const [findQuery, setFindQuery] = useState('');

  /**
   * MERGE MODE. Null when the board is in normal mode.
   *
   * The checked set is scene IDS in the order the user ticked them; document
   * order is imposed when the request is sent, because the API's targets are
   * ordered and a selection made right-to-left must not become a different
   * operation from the same one made left-to-right.
   */
  const [merging, setMerging] = useState<string[] | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);

  /** The add-scene form, or null when it is closed. */
  const [adding, setAdding] = useState<{ slug: string; body: string } | null>(null);
  const [addPreview, setAddPreview] = useState<AddPreview | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  /**
   * THE PAGE'S ERROR SURFACE, and the reason it exists.
   *
   * `addError` renders only inside the add-scene form. A failed APPROVE — a
   * different button, elsewhere entirely — set it, and it had nowhere to
   * appear: the failure was detected, recorded, and invisible. An error needs a
   * home that is not one specific form.
   */
  const [notice, setNotice] = useState<string | null>(null);
  const [opBusy, setOpBusy] = useState(false);
  /**
   * SIR'S UNDO AND REDO, over what THIS PAGE wrote: merges, added scenes and
   * approvals. Each entry is the operation's own `seq`, as the server returned
   * it — never "the newest row in the log", which may be somebody else's.
   *
   * The log is append-only. Undo appends an `undo` naming that seq (the same
   * request the history page sends); an undo cannot itself be undone
   * (apply.ts refuses it), so Redo writes the original request again, and a
   * redone add is a NEW added scene. Both stacks belong to the script on the
   * page and empty when it changes.
   *
   * A RE-PARSE EMPTIES REDO, NOT UNDO. Undo names a log seq, and the log
   * survives a re-parse. Redo keeps the request as sent, and its scene ids are
   * row ids that a re-parse replaces — so a re-parse clears it, and Redo checks
   * every id it names is still on the page before sending anything.
   */
  const [done, setDone] = useState<Written[]>([]);
  const [undone, setUndone] = useState<Written[]>([]);

  /** What Analyze would do, fetched before it can be pressed. */
  const [estimate, setEstimate] = useState<AnalysisEstimate | null>(null);
  const [analyseScope, setAnalyseScope] = useState<'missing' | 'all'>('missing');
  /*
   * HOW MANY OF THE SCOPE'S SCENES THIS RUN ASKS: all, or the next 10 or 25.
   * On a free AI plan (one request a scene, 100 a day per model) a whole
   * script is most of a day and many minutes; the next ten is a run a person
   * can wait for, and "not written yet" picks up after it.
   */
  const [analyseLimit, setAnalyseLimit] = useState<number | null>(null);
  const [analysing, setAnalysing] = useState(false);
  /*
   * LIVE PROGRESS, POLLED. A minute of "Analysing…" is indistinguishable from
   * a hang, which is the difference between a wait a user tolerates and one
   * they reload through. Polled rather than streamed because the job endpoint
   * already exists and a second transport is not worth a progress counter.
   */
  const [progress, setProgress] = useState<
    { done: number; total: number; providerFailures: number } | null
  >(null);
  const [analyseError, setAnalyseError] = useState<string | null>(null);
  /*
   * WHAT THE LAST RUN DID, kept after it finishes. `progress` is cleared in the
   * `finally`, which is right for a live counter and leaves nothing on screen
   * to say a run happened at all — the bar simply stops saying "Analysing…".
   * This is the confirmation, and it is the run's own numbers rather than a
   * recount of the table afterwards.
   */
  const [lastRun, setLastRun] = useState<RunOutcome | null>(null);

  /* ── breakdown element tagging ────────────────────────────────────────
   *
   * TAGGED, NOT DETECTED. No convention exists for marking a musical number and
   * every scheduling tool treats these categories as manual, so the mechanism
   * is a person highlighting a span and picking a category. See §7.
   */
  const [categories, setCategories] = useState<ElementCategory[]>([]);
  const [tagsByScene, setTagsByScene] = useState<Record<string, SceneTag[]>>({});
  const [selection, setSelection] = useState<string | null>(null);
  const [tagBusy, setTagBusy] = useState(false);
  const [tagOffer, setTagOffer] =
    useState<{ category: string; text: string; sceneIds: string[] } | null>(null);

  /*
   * WHY A READ NEEDS THREE STATES AND NOT TWO.
   *
   * A read that failed is not a read that found nothing, and the difference has
   * to survive into the render or a dropped request becomes a statement about
   * the production. See CostumeWorkspace.tsx, which applies the same rule to
   * the budget it now owns.
   */
  const [tagsState, setTagsState] = useState<ReadState>('idle');

  /*
   * ── STORY-DAY CORRECTIONS ──
   *
   * The DERIVATION runs in the browser, in the parser package, over times the
   * parse already resolved. What the browser cannot do is resolve a stored
   * `p:`/`m:`/`a:` key against this parse, so the corrections are fetched
   * already resolved to scene ids and mapped to positions here — against the
   * very array the rule then reads, and nothing else.
   *
   * THREE STATES, same reason as the tags. An unread correction list rendered
   * as an empty one would show a settled transition as still open, and the
   * designer would answer it a second time — a failed READ producing a WRITE.
   */
  const [storyDayCorrections, setStoryDayCorrections] = useState<
    { seq: number; kind: StoryDayCorrectionKind; sceneId: string }[]
  >([]);
  const [storyDayOrphans, setStoryDayOrphans] = useState<
    { seq: number; pointsAt: string; says: string }[]
  >([]);
  const [storyDayState, setStoryDayState] = useState<ReadState>('idle');

  /**
   * Has React attached its handlers yet?
   *
   * THIS EXISTS BECAUSE THE FILE INPUT IS A LIE UNTIL IT DOES. The input is
   * server-rendered, so it is in the DOM and selectable immediately — but
   * setting a file on it dispatches a `change` event, and before hydration
   * there is no `onChange` listening. The event fires into nothing. The page
   * then sits in EMPTY forever, and the symptom is not a slow upload but an
   * upload that never happened: `scene-count` NEVER APPEARS, timing out at
   * whatever ceiling the caller set.
   *
   * That intermittent cost four sightings across local runs and CI before it
   * was diagnosed, precisely because "never appears" reads like a slow parse
   * and invites a longer timeout, which cannot help.
   *
   * A test asserting on `data-hydrated` is asserting the real precondition
   * rather than sleeping and hoping. It is exported to the DOM rather than kept
   * internal so the check is available without reaching into React.
   */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  /* THE HEADER NAMES WHAT IS ON SCREEN. It was rendered by the server before
     any upload or draft switch, so it is told — see ScriptCrumb.tsx. */
  useEffect(() => { announceScript(script?.filename ?? null, script?.id ?? null); }, [script]);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  /**
   * The selected scene is looked up in the FULL list, not among the rendered
   * cards. Virtualisation unmounts anything off screen, so selecting scene 60
   * and scrolling to the start would otherwise lose the panel — the id survives
   * in state, and the scene is found here regardless of what is mounted.
   */
  const selected = useMemo(
    () => scenes.find((s) => s.id === selectedId) ?? null,
    [scenes, selectedId],
  );
  /* What `loadScript` needs to keep the selection: it is one stable callback, so
     it reads these rather than closing over a render's copies. */
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  /* Undo and Redo belong to the script on the page. */
  const scriptKey = script?.id ?? null;
  useEffect(() => {
    setDone((list) => (list.length === 0 ? list : []));
    setUndone((list) => (list.length === 0 ? list : []));
  }, [scriptKey]);
  const selectedIndex = selected === null ? -1 : scenes.indexOf(selected);
  const previous = selectedIndex > 0 ? (scenes[selectedIndex - 1] ?? null) : null;
  /** Why "+ Add Scene" cannot add after the selected scene, or null when it can. */
  const addRefused = selected === null ? null : addAfterRefusal(selected);

  /*
   * ── THE CAST, AND THE SHEET NARROWED TO ONE OF THEM ──
   *
   * The cast and each person's scenes are the parser's (lib/character-script).
   * Narrowing is a VIEW: the scenes list itself is never filtered, so the
   * story day, merging, the counts and `previous` above all still read the
   * whole script. Only the strip and the arrow keys see the narrowed list.
   */
  const cast = useMemo(() => charactersOf(scenes), [scenes]);
  const narrowedTo = useMemo(
    () => (castFilter === null ? null : cast.find((c) => c.key === castFilter) ?? null),
    [cast, castFilter],
  );
  /** Does this script number its scenes at all? See SceneCard.showNumbers. */
  const showNumbers = scenes.some((s) => s.displayNumber !== null);
  /** How many places the parsed scenes are set in, for the strip's head. */
  const places = useMemo(() => locationCount(scenes), [scenes]);
  /** The sheet narrowed to one character, before any find. What the cast filter counts. */
  const castScenes = useMemo(() => {
    if (narrowedTo === null) return scenes;
    const ids = new Set(narrowedTo.sceneIds);
    return scenes.filter((s) => ids.has(s.id));
  }, [scenes, narrowedTo]);
  /** And then by the find box: the scenes whose label, heading or speakers hold what is typed. */
  const finding = findQuery.trim() !== '';
  const visibleScenes = useMemo(
    () => (finding ? castScenes.filter((s) => sceneMatches(s, findQuery, showNumbers)) : castScenes),
    [castScenes, finding, findQuery, showNumbers],
  );
  const visibleIndex = selected === null ? -1 : visibleScenes.indexOf(selected);
  /**
   * Sir's "+" and "⇄" between frames, only where the frame after a frame is the
   * scene after it: the whole script, in its own order, outside merge mode.
   */
  const gapsShown = merging === null && !finding && narrowedTo === null;
  /** The tops of the Undo and Redo stacks, for their buttons. */
  const lastDone = done[done.length - 1];
  const lastUndone = undone[undone.length - 1];
  /** The sheet's scenes by id: what stepping, Previous and Next move through. */
  const visibleIds = useMemo(() => visibleScenes.map((s) => s.id), [visibleScenes]);
  /** The panel's Previous and Next: the scenes either side ON THE SHEET, found by id. */
  const panelNav = useMemo(() => {
    const around = neighbours(visibleIds, selectedId);
    const byId = (id: string | null) => (id === null ? null : visibleScenes.find((s) => s.id === id) ?? null);
    return { prev: byId(around.prev), next: byId(around.next) };
  }, [visibleIds, visibleScenes, selectedId]);

  /*
   * THE PANEL FOLLOWS THE SHEET. A selection the narrowed sheet no longer
   * shows would leave the panel reading a scene the reader cannot see on the
   * strip above it, so it moves to their first scene instead. A find that
   * matches nothing keeps the scene the reader had: the strip says why it is
   * empty, and the next keystroke may bring the scene back.
   */
  useEffect(() => {
    if ((narrowedTo === null && !finding) || visibleIndex >= 0) return;
    const first = visibleScenes[0];
    if (first === undefined && finding) return;
    setSelectedId(first?.id ?? null);
  }, [narrowedTo, finding, visibleIndex, visibleScenes]);

  /** Narrow (or widen) the sheet, and record it in the URL so it can be sent and reloaded. */
  const chooseCharacter = useCallback((key: string | null) => {
    setCastFilter(key);
    const url = new URL(window.location.href);
    if (key === null) url.searchParams.delete('character');
    else url.searchParams.set('character', key);
    window.history.replaceState(null, '', url.toString());
  }, []);

  /*
   * BY IDENTITY FIRST, THEN ONE CONVERSION TO A POSITION, against the array the
   * rule is about to read. A correction whose scene is not in this render is
   * DROPPED here and reported by the API as an orphan — it is not silently
   * attached to whatever happens to sit at that index.
   */
  const placedCorrections = useMemo(() => {
    const out: StoryDayCorrection[] = [];
    for (const c of storyDayCorrections) {
      const at = scenes.findIndex((s) => s.id === c.sceneId);
      if (at < 0) continue;
      out.push({ sceneIndex: at, kind: c.kind, seq: c.seq });
    }
    return out;
  }, [scenes, storyDayCorrections]);

  const storyDay = useMemo(
    () => storyDayCandidates(scenes as never, placedCorrections),
    [scenes, placedCorrections],
  );

  /**
   * What this scene offers to correct. `none` renders nothing.
   *
   * Addressed by the scene's own position in the list the derivation ran over,
   * never by an index carried from another query.
   */
  const storyDaySceneState = useMemo((): StoryDaySceneState => {
    if (selectedIndex < 0) return 'none';
    if (storyDay.openTransitionScenes.includes(selectedIndex)) return 'open';
    if (storyDay.settledTransitionScenes.includes(selectedIndex)) return 'settled';
    const day = storyDay.days.find((d) => d.startsAtScene === selectedIndex);
    if (day === undefined || day.index === 1) return 'none';
    return day.provenance === 'chosen' ? 'chosen' : 'proposed';
  }, [storyDay, selectedIndex]);

  const storyDayAgrees = useMemo(() => {
    const day = storyDay.days.find((d) => d.startsAtScene === selectedIndex);
    return day?.provenance === 'chosen' && day.startedBy !== null;
  }, [storyDay, selectedIndex]);

  /** Scenes the user invented. Counted apart from the script's own. */
  const addedCount = useMemo(
    () => scenes.filter((s) => s.origin === 'added').length,
    [scenes],
  );
  const approvedCount = useMemo(
    () => scenes.filter((s) => s.approvedAt !== null).length,
    [scenes],
  );

  /*
   * ── THE SELECTED SCENE'S WORKSPACE, AND WHAT IT IS COMPUTED FROM ──
   *
   * Sir's main screen: the scene as a player card beside "Costume brief |
   * Scene intelligence", then the budget overview and the checks. Its data is
   * four reads the product already serves (ss/useWorkspaceData.ts), read again
   * whenever the scenes are — every write reads them back — and after a
   * costume split or join made here. The computing is lib/scene-workspace.ts
   * and lib/scene-checks.ts, pure and tested.
   *
   * `view` is the scene's two views: the workspace, and "Full script &
   * breakdown" (his ss-14) — the reading panel, unchanged. It is kept in the
   * URL as `?view=script`, so the reading view can be sent and reloaded.
   */
  const [view, setView] = useState<'workspace' | 'script'>(initialView);
  const chooseView = useCallback((next: 'workspace' | 'script') => {
    setView(next);
    const url = new URL(window.location.href);
    if (next === 'script') url.searchParams.set('view', 'script');
    else url.searchParams.delete('view');
    window.history.replaceState(null, '', url.toString());
    requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);
  const [wsBump, setWsBump] = useState(0);
  const [costumeBusy, setCostumeBusy] = useState(false);
  const ws = useWorkspaceData(script?.id ?? null, scenes, wsBump);
  const exportedScenes = ws.exported.state === 'loaded' ? ws.exported.body.scenes : null;
  const exportById = useMemo(
    () => new Map((exportedScenes ?? []).map((s) => [s.id, s] as const)),
    [exportedScenes],
  );
  const costumeViews = useMemo(
    () => new Map<string, CostumeView>(
      ws.budget.state === 'loaded' ? ws.budget.body.costumes.map((c) => [c.id, c] as const) : [],
    ),
    [ws.budget],
  );
  const planView = ws.plan.state === 'loaded' ? ws.plan.body : null;
  const scenesById = useMemo(() => new Map(scenes.map((s) => [s.id, s] as const)), [scenes]);
  /** Who is in a scene, on camera or heard off-screen, and the costume each wears there. Null until the export is read. */
  const castOf = useCallback((sceneId: string): SceneCast | null => {
    const scene = scenesById.get(sceneId);
    if (exportedScenes === null || scene === undefined) return null;
    return sceneCast(scene, exportById.get(sceneId), costumeViews, planView);
  }, [scenesById, exportedScenes, exportById, costumeViews, planView]);
  const selectedCast = useMemo(() => (selected === null ? null : castOf(selected.id)), [selected, castOf]);
  const selectedRisk = useMemo(
    () => (selected === null || selectedCast === null || exportedScenes === null ? [] : continuityRisk(selected.id, exportedScenes, selectedCast)),
    [selected, selectedCast, exportedScenes],
  );
  const selectedMoney = useMemo(() => (selectedCast === null ? null : sceneMoney(selectedCast.slides)), [selectedCast]);
  /*
   * RULES THAT CANNOT RUN SAY SO. Money checks over a plan that never arrived
   * would read as "everything is priced"; garment checks over costumes that
   * were not read, as "every costume is described".
   */
  const checksWaiting = useMemo(() => {
    const out: { rule: CheckRule; why: string }[] = [];
    if (ws.plan.state !== 'loaded') {
      out.push({ rule: 'not-priced', why: ws.plan.state === 'failed' ? 'the budget plan could not be read' : 'reading the budget plan…' });
    }
    return out;
  }, [ws.plan.state]);
  const selectedChecks = useMemo(() => {
    if (selected === null || selectedCast === null) return null;
    const skip = new Set(checksWaiting.map((w) => w.rule));
    return sceneChecks(selected, selectedCast).filter((c) => !skip.has(c.rule));
  }, [selected, selectedCast, checksWaiting]);
  const checkCounts = useMemo(() => {
    if (exportedScenes === null) return null;
    return scriptCheckCounts(scenes, (id) => castOf(id) ?? { slides: [], voiceOnly: [] });
  }, [exportedScenes, scenes, castOf]);
  const breakdownFor = useCallback((mode: BudgetMode) => {
    if (exportedScenes === null || ws.plan.state !== 'loaded') return null;
    return budgetBreakdown(mode, ws.plan.body, exportedScenes, (id) => {
      const scene = scenesById.get(id);
      return scene === undefined ? 'a scene' : `Scene ${frameLabel(scene, showNumbers).text}`;
    });
  }, [exportedScenes, ws.plan, scenesById, showNumbers]);
  /** What the approved scenes carry by the share rule — sir's "Allocated to approved scenes". */
  const approvedShare = useMemo(() => {
    if (exportedScenes === null || ws.plan.state !== 'loaded') return null;
    let minor = 0;
    let count = 0;
    let unpriced = 0;
    for (const scene of scenes) {
      if (scene.approvedAt === null) continue;
      count += 1;
      const cast = castOf(scene.id);
      if (cast === null) continue;
      const m = sceneMoney(cast.slides);
      minor += m.minor;
      unpriced += m.unpriced;
    }
    return { scenes: count, minor, atLeast: unpriced > 0, currency: ws.plan.body.totals.currency };
  }, [exportedScenes, ws.plan, scenes, castOf]);

  /*
   * HIS "✦ RUN AI ANALYSIS" SLOT. The model step is placed in the head's slot
   * (ss/SceneHeroControls.tsx), between Upload and Share, once the studio is
   * on screen. Found after mount: the head is drawn by the server, outside
   * this component. Without a head (a page that renders the studio alone) it
   * stays in the studio, at the top.
   */
  const [modelSlot, setModelSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setModelSlot(document.getElementById(MODEL_STEP_SLOT)); }, []);

  /**
   * WHICH SCENES CAN JOIN THE CURRENT SELECTION.
   *
   * Only adjacent scenes merge, so with something already ticked the only
   * candidates are the two scenes bracketing the run. Computed here rather
   * than in the card because adjacency is a property of the whole list and a
   * card cannot see its neighbours.
   *
   * This is a CONVENIENCE, not the rule. The rule lives in the API, which
   * refuses a non-adjacent merge by simulating it against the breakdown. If
   * these two ever disagree the API wins and says why — which is the failure
   * mode worth having, rather than a client that quietly permits something the
   * server will reject.
   */
  const mergeBlocked = useCallback((scene: Scene): string | null => {
    if (merging === null) return null;
    // Anything ticked can always be unticked.
    if (merging.includes(scene.id)) return null;
    const refused = mergeRefusal(scene);
    if (refused !== null) return refused;
    if (merging.length === 0) return null;
    const positions = merging
      .map((id) => scenes.findIndex((s) => s.id === id))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b);
    const lo = positions[0] ?? 0;
    const hi = positions[positions.length - 1] ?? 0;
    const at = scenes.findIndex((s) => s.id === scene.id);
    if (at === lo - 1 || at === hi + 1) return null;
    return 'not adjacent to the selection';
  }, [merging, scenes]);

  const toggleMerge = useCallback((scene: Scene) => {
    setMergeError(null);
    setMerging((current) => {
      if (current === null) return current;
      if (current.includes(scene.id)) return current.filter((id) => id !== scene.id);
      if (mergeBlocked(scene) !== null) return current;
      return [...current, scene.id];
    });
  }, [mergeBlocked]);


  /**
   * Left and right move between scenes — the scenes ON THE SHEET, so a
   * narrowed sheet steps through that character's scenes only.
   *
   * Ignored while a field has focus, so typing in the password box or the
   * prompt does not jump the selection out from under the cursor.
   */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (visibleIds.length === 0) return;
      event.preventDefault();
      // BY ID: the next scene on the sheet from the one selected, clamped at the ends.
      setSelectedId(stepScene(visibleIds, selectedRef.current, event.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visibleIds]);

  /** Clicking a card brings the panel to the reader rather than the reverse. */
  const select = useCallback((scene: Scene) => {
    setSelectedId(scene.id);
    // rAF so the panel has rendered the new scene before it is scrolled to.
    requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, []);

  /** Held across retries. See the header — this is the whole point of the key. */
  const pending = useRef<{ file: File; key: string } | null>(null);

  const send = useCallback(async (file: File, key: string, password?: string) => {
    setFailure(null);
    setPhase('uploading');
    try {
      const digest = await sha256(file);

      const presignResponse = await fetch('/api/uploads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sha256: digest }),
      });
      if (!presignResponse.ok) {
        const body = await presignResponse.json().catch(() => ({}));
        setFailure({
          status: presignResponse.status,
          code: 'UPLOAD_URL_FAILED',
          message: body.error ?? 'Could not get an upload URL.',
          retryable: true,
        });
        setPhase('error');
        return;
      }
      /*
       * ONLY THE URL IS USED. The response still carries `storageKey` — the
       * browser needs no part of it, and the create call below deliberately
       * does not send one back. The server derives the key from the digest,
       * so echoing it would be a second opinion the API now refuses.
       */
      const { url } = await presignResponse.json();

      // BROWSER STRAIGHT TO STORAGE. No API in this path.
      const put = await fetch(url, { method: 'PUT', body: file });
      if (!put.ok) {
        setFailure({
          status: put.status,
          code: 'UPLOAD_FAILED',
          message: 'The file did not finish uploading. The link may have expired.',
          retryable: true,
        });
        setPhase('error');
        return;
      }

      setPhase('parsing');
      const created = await fetch('/api/scripts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': key },
        body: JSON.stringify({
          sha256: digest,
          filename: file.name,
          mime: file.type === '' ? null : file.type,
          ...(password === undefined ? {} : { password }),
        }),
      });
      const body = await created.json().catch(() => ({}));

      if (!created.ok) {
        setFailure({
          status: created.status,
          code: typeof body.error === 'string' ? body.error : 'UNKNOWN',
          message: typeof body.message === 'string' ? body.message : String(body.error ?? ''),
          retryable: body.retryable !== false,
        });
        setPhase('error');
        return;
      }

      // Scenes are fetched FOR THIS SCRIPT. A project holds every draft ever
      // uploaded, so asking it for "its scenes" returned the union across
      // drafts — 84 from the first upload plus 1 from the second, while the
      // header read "1 scenes" from the script row. There is no longer an
      // endpoint that can express that question.
      // The load already put a failure on screen if it failed. Carrying on to
      // `ready` would replace that with an empty page claiming success.
      // Throws on failure, so `ready` below is unreachable when it fails. That
      // is the whole point of the throw: the old boolean had to be READ.
      await loadScript(body.scriptId);
      setDrafts(await fetch('/api/drafts').then((r) => r.json()).then((d) => d.scripts ?? []));
      setPhase('ready');
    } catch (error) {
      // A LoadFailed has already put its own panel on screen with the server's
      // wording. Relabelling it NETWORK here would replace a specific message
      // with a vaguer one.
      if (error instanceof LoadFailed) { if (!error.rendered) setNotice(error.message); return; }
      // Network-level failure. Still a state with a remedy, never a blank page.
      setFailure({
        status: 0,
        code: 'NETWORK',
        message: error instanceof Error ? error.message : String(error),
        retryable: true,
      });
      setPhase('error');
    }
  }, []);

  /**
   * Load one script and its own scenes. The only path that sets both.
   *
   * ── AN ERROR BODY IS NOT A SCRIPT ──
   *
   * This called `.json()` without looking at `r.ok`, so a 404's `{error: …}`
   * was stored as the script. Everything downstream then read fields that were
   * not there: `script.id` became `undefined` — visible in the network log as a
   * request to `/api/scripts/undefined/analyse` — and `ProfileStrip`'s
   * `profile === null` guard did not catch `undefined`, so it dereferenced it
   * and React replaced the entire page with "Application error: a client-side
   * exception has occurred".
   *
   * THAT IS THE INTERMITTENT. It failed roughly one run in seven for weeks and
   * was assumed to be a flaky selector, because the only symptom the suite
   * reported was `getByTestId('scene-count')` never appearing — which is what a
   * crashed page looks like from the outside. The trace kept on the first
   * failure after `preserveOutput: 'failures-only'` landed had the whole chain
   * in it: `/api/dev-login` 404, scenes 404, then the TypeError.
   *
   * The trigger is a race — the worker asks before the dev-login shim is
   * ready — and it will recur. What must not recur is a failed fetch becoming
   * state. A 404 is now a FAILURE with a remedy on screen, which is the same
   * treatment every other request in this file already gets.
   *
   * ── AND IT RETURNS WHETHER IT LOADED, WHICH THE FIRST VERSION DID NOT ──
   *
   * That fix introduced a second bug and the instrument caught it. Both callers
   * did `await loadScript(...)` and then `setPhase('ready')`. The early return
   * above RESOLVES rather than throwing, so on a failed fetch the caller
   * carried on and overwrote the error phase with `ready` — while `script` had
   * never been set.
   *
   * That is `phase=ready` with `NO SCRIPT LOADED`, the state the e2e diagnostic
   * named and the one nothing in the state machine should be able to produce.
   * A function that can fail without throwing has to say so in its return type,
   * or every caller silently assumes it succeeded.
   */
  const loadScript = useCallback(async (scriptId: string): Promise<void> => {
    /*
     * IT THROWS. It used to return `Promise<boolean>`, which was itself a fix
     * for an early return that resolved — and FOUR OF ITS SIX CALLERS dropped
     * the boolean without a word. A return type documents failure; it does not
     * enforce handling, and TypeScript will not complain about a discarded one.
     *
     * A throw is enforced by control flow instead: a caller that does not
     * handle it does not reach the line after it. See docs/parser-design.md §3.
     */
    let detailResponse: Response;
    let listed: Scene[] | SceneListingFailed;
    try {
      [detailResponse, listed] = await Promise.all([
        fetch(`/api/scripts/${scriptId}`),
        /*
         * EVERY PAGE, not `limit=500` in one request. The API caps a page at
         * 200, so a longer script reloaded as its first 200 scenes and the
         * count above the sheet agreed with the truncation. A refused page is
         * caught here as a VALUE so it reaches the same panel a refused detail
         * read does; a request that never completed still throws.
         */
        fetchAllScenes(scriptId).catch((error: unknown) => {
          if (error instanceof SceneListingFailed) return error;
          throw error;
        }),
      ]);
    } catch (error) {
      // The request never completed. Distinct from a refusal, and the message
      // has to say so — "not found" would be a claim about the script.
      throw new LoadFailed(
        `This script could not be reloaded: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const refuse = (status: number, raw: unknown): never => {
      const body = (raw ?? {}) as { error?: unknown; message?: unknown };
      const message = typeof body.message === 'string'
        ? body.message
        : `Could not load this script (${status}).`;
      setFailure({
        status,
        code: typeof body.error === 'string' ? body.error : 'LOAD_FAILED',
        message,
        retryable: true,
      });
      setPhase('error');
      // Thrown as well as rendered. The panel covers the case where this IS the
      // whole operation; the throw covers every caller that had more to do
      // afterwards and would otherwise have carried on.
      throw new LoadFailed(message, true);
    };
    if (!detailResponse.ok) {
      return refuse(detailResponse.status, await detailResponse.json().catch(() => ({})));
    }
    if (listed instanceof SceneListingFailed) return refuse(listed.status, listed.body);
    const detail = await detailResponse.json();
    setScript(detail);
    setScenes(listed);
    /*
     * THE PANEL STAYS ON THE SCENE BEING WORKED ON.
     *
     * Every edit reads the breakdown back through here, and this used to select
     * the first scene unconditionally. So approving a scene, tagging a word or
     * answering a story-day question threw the designer back to scene 1 and
     * hid the very thing they had just changed — the answer to "did a night
     * pass?" was written and never shown.
     *
     * Kept BY IDENTITY, against the list that just arrived. A scene absorbed
     * into a merge is followed to the merged scene through its fingerprint. Only
     * a selection this list has no trace of — another draft, a new upload — falls
     * back to the first scene.
     */
    const current = selectedRef.current;
    const stillHere = listed.some((s) => s.id === current);
    const was = scenesRef.current.find((s) => s.id === current);
    const absorbedInto = stillHere || was === undefined
      ? undefined
      : listed.find((s) => s.mergedFrom?.some((c) => c.fingerprint === was.fingerprint) === true);
    /* An undone merge: the merged scene is gone and its parts are back. Its
       first part, by fingerprint, is the scene being worked on. */
    const splitBackInto = stillHere || was === undefined || was.mergedFrom === null
      ? undefined
      : listed.find((s) => s.fingerprint === was.mergedFrom?.[0]?.fingerprint);
    /* An undone add: the added scene is gone. The nearest scene before it that
       is still here, by id, keeps the reader where they were. */
    const previousStill = stillHere || was === undefined ? undefined : (() => {
      const old = scenesRef.current;
      for (let i = old.findIndex((s) => s.id === current) - 1; i >= 0; i -= 1) {
        const id = old[i]?.id;
        if (id !== undefined && listed.some((s) => s.id === id)) return id;
      }
      return undefined;
    })();
    setSelectedId(
      stillHere ? current : absorbedInto?.id ?? splitBackInto?.id ?? previousStill ?? listed[0]?.id ?? null,
    );
  }, []);

  /**
   * Note what this page just wrote, by the seq the server gave it, so Undo can
   * take it back. Only merges, added scenes, approvals and heading corrections: the tag and
   * story-day controls carry their own way back. A write that is not a redo
   * starts a new line of history, so nothing undone before it can be redone.
   */
  const remember = useCallback((out: unknown, body: Record<string, unknown>, redoing: boolean) => {
    const kind = body['kind'];
    if (kind !== 'merge' && kind !== 'add' && kind !== 'approve' && kind !== 'correct_heading') return;
    const operation = typeof out === 'object' && out !== null ? (out as { operation?: { seq?: unknown } }).operation : undefined;
    const seq = operation?.seq;
    if (typeof seq !== 'number') {
      // SAID, not skipped: a change Undo silently cannot reach looks undoable.
      setNotice('Saved — but the server did not say which entry it was, so Undo cannot take it back here. The History page can.');
      return;
    }
    /* Named NOW, against the list it was written to: a merge's scenes are gone
       from the list once it lands, and Undo's description must still say which. */
    const before = scenesRef.current;
    const what = operationName(body, before, before.some((x) => x.displayNumber !== null));
    setDone((list) => [...list, { seq, body, what }]);
    if (!redoing) setUndone([]);
  }, []);

  /**
   * Append the merge, then reload from the server.
   *
   * The new breakdown is READ BACK rather than computed here. A client that
   * applies the merge locally is a second implementation of the merge rules,
   * free to disagree with the one that renders on the next load — and the
   * disagreement would look like a bug in the parser.
   */
  const confirmMerge = useCallback(async () => {
    if (script === null || merging === null || merging.length < 2) return;
    setMergeBusy(true);
    setMergeError(null);
    // Document order, whatever order they were ticked in.
    const ordered = scenes.filter((s) => merging.includes(s.id)).map((s) => s.id);
    try {
      const response = await fetch(`/api/scripts/${script.id}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'merge', sceneIds: ordered }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMergeError(
          typeof payload.message === 'string' ? payload.message
            : typeof payload.error === 'string' ? payload.error
              : `merge refused (${response.status})`,
        );
        return;
      }
      remember(payload, { kind: 'merge', sceneIds: ordered }, false);
      await loadScript(script.id);
      setMerging(null);
    } catch (error) {
      setMergeError(error instanceof Error ? error.message : String(error));
    } finally {
      setMergeBusy(false);
    }
  }, [script, merging, scenes, loadScript, remember]);

  /**
   * Append an operation and read the breakdown back.
   *
   * The refusal string is the API's own. Writing a friendlier one here would
   * be a second explanation of a rule this code does not implement, free to
   * drift from the one that actually refused.
   */
  const runOperation = useCallback(async (
    payload: Record<string, unknown>,
    /** True when Redo is writing an undone operation again: the rest of the redo stack stands. */
    redoing = false,
  ): Promise<boolean> => {
    if (script === null) return false;
    setOpBusy(true);
    try {
      const response = await fetch(`/api/scripts/${script.id}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = typeof out.message === 'string' ? out.message
          : typeof out.error === 'string' ? out.error
            : `refused (${response.status})`;
        // BOTH. The inline one is where a user working in the add form is
        // looking; the page-level one is the only place a failed approve — a
        // different control entirely — can appear at all.
        setAddError(message);
        setNotice(message);
        return false;
      }
      remember(out, payload, redoing);
      /*
       * A FAILED RELOAD IS STILL A FAILURE. The write landed; the read-back did
       * not, so the screen and the database now disagree and the screen is the
       * one being acted on. This used to be an unchecked `await`.
       */
      await loadScript(script.id);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setAddError(message);
      // A LoadFailed that already rendered a full panel does not also get a
      // banner — two descriptions of one failure read as two failures.
      if (!(error instanceof LoadFailed && error.rendered)) setNotice(message);
      return false;
    } finally {
      setOpBusy(false);
    }
  }, [script, loadScript, remember]);

  /**
   * Sir's "Use costume N" and "+ New costume" from the scene's costume brief:
   * the costume join and split the costume workspace already writes, at THIS
   * scene, for this character. The refusal is the API's own words. Scenes do
   * not change, so the workspace's reads are what is read again.
   */
  const costumeOp = useCallback(async (kind: CostumeOp, character: string, sceneId: string) => {
    if (script === null) return;
    setCostumeBusy(true);
    try {
      const response = await fetch(`/api/scripts/${script.id}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, character, sceneId }),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNotice(typeof out.message === 'string' ? out.message
          : typeof out.error === 'string' ? out.error : `refused (${response.status})`);
        return;
      }
      setWsBump((n) => n + 1);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setCostumeBusy(false);
    }
  }, [script]);

  /** Undo: take back the newest thing this page wrote, by its seq. */
  const undo = useCallback(async () => {
    const last = done[done.length - 1];
    if (script === null || last === undefined) return;
    setOpBusy(true);
    try {
      const response = await fetch(`/api/scripts/${script.id}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'undo', undoes: last.seq }),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        // The server's own words for why it refused.
        setNotice(typeof out.message === 'string' ? out.message
          : typeof out.error === 'string' ? out.error
            : `undo refused (${response.status})`);
        return;
      }
      setDone((list) => list.filter((e) => e.seq !== last.seq));
      setUndone((list) => [...list, last]);
      await loadScript(script.id);
    } catch (error) {
      if (!(error instanceof LoadFailed && error.rendered)) {
        setNotice(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setOpBusy(false);
    }
  }, [script, done, loadScript]);

  /** Redo: write the newest undone operation again. It gets a new seq, and Undo can take it back. */
  const redo = useCallback(async () => {
    const last = undone[undone.length - 1];
    if (last === undefined) return;
    /* THE SCENES IT NAMES MUST STILL BE HERE. Its ids are row ids; after a
       re-parse they name nothing, and the server's refusal would quote ids
       nobody can read. Said here, and the entry is dropped: it can never work. */
    if (missingRefs(last.body, scenesRef.current).length > 0) {
      setUndone((list) => list.filter((e) => e.seq !== last.seq));
      setNotice(
        `Redo cannot write ${last.what} again: the scenes it named are no longer on this page `
        + '(a re-parse replaces every scene). Nothing was written.',
      );
      return;
    }
    if (await runOperation(last.body, true)) setUndone((list) => list.filter((e) => e.seq !== last.seq));
  }, [undone, runOperation]);

  /**
   * The number the added scene would get, from the SERVER.
   *
   * Fetched rather than computed: "take the anchor's number and append A" is
   * the numbering rule reimplemented in a second place, and it gives the wrong
   * answer in exactly the case worth previewing — when 47A already exists.
   */
  useEffect(() => {
    if (script === null || adding === null) { setAddPreview(null); return; }
    let live = true;
    const anchor = selectedId ?? '';
    /* A REFUSAL IS NOT A NUMBER. Read with its status, so a 409's body is
       said in the server's words rather than shown as "will be undefined". */
    void fetch(`/api/scripts/${script.id}/operations/preview?afterSceneId=${encodeURIComponent(anchor)}`)
      .then(async (r) => readAddPreview(r.ok, r.status, await r.json().catch(() => null)))
      .then((preview) => { if (live) setAddPreview(preview); })
      .catch(() => {
        if (live) setAddPreview({ kind: 'none', message: 'the number could not be previewed: the request failed' });
      });
    return () => { live = false; };
  }, [script, adding !== null, selectedId]);

  /**
   * WHAT ANALYZE WOULD DO, fetched whenever the breakdown changes.
   *
   * The count and the cost are on screen BEFORE the button can be pressed. A
   * figure that only appears above some threshold teaches people that no
   * figure means free, so this shows a cent as readily as a dollar.
   */
  useEffect(() => {
    if (script === null) { setEstimate(null); return; }
    let live = true;
    void fetch(`/api/scripts/${script.id}/analyse?scope=${analyseScope}${analyseLimit === null ? '' : `&limit=${analyseLimit}`}`)
      .then((r) => r.json())
      .then((body) => { if (live && typeof body?.scenes === 'number') setEstimate(body); })
      .catch(() => { if (live) setEstimate(null); });
    return () => { live = false; };
  }, [script, scenes, analyseScope, analyseLimit]);

  /**
   * Emit a costume boundary operation, then quote what re-asking would cost.
   *
   * The looks are NOT re-asked automatically. A split changes which costumes
   * exist, so their outfits are stale — but spending on that without being
   * asked is the thing the analyse gate exists to prevent, and a split is
   * exactly when somebody is experimenting.
   */
  const analyse = useCallback(async (
    scope: 'missing' | 'all' | 'scene', sceneKey?: string, limit?: number | null,
  ): Promise<boolean> => {
    /*
     * Returns whether it landed. This used to exist so the caller could
     * NAVIGATE on success — `router.push('/costume')` — which took the
     * designer off the page at the exact moment the thing they asked for
     * appeared on it. The moods and briefs were written into the panel behind
     * them and they never saw one. The run's outcome is now reported here
     * instead, and nobody navigates.
     *
     * The boolean is kept because a refusal must still be distinguishable
     * from a completed run by the caller.
     */
    if (script === null) return false;
    setAnalysing(true);
    setProgress(null);
    setLastRun(null);
    const readJob = async (): Promise<JobView | null> => {
      // `/analyse` (no suffix) proxies to the ESTIMATE, not the job — polling it
      // returns a 200 forever and the count never moves. See analyse/job/route.ts.
      const r = await fetch(`/api/scripts/${script.id}/analyse/job`);
      if (!r.ok) return null;
      const body = await r.json() as { job?: JobView };
      return body.job ?? null;
    };
    // The run before this one, if the server still holds it: a later wait must not mistake it for this one.
    const before = await readJob().catch(() => null);
    /*
     * COUNT, NOT PERCENTAGE, NOT ESTIMATE. A percentage rounds to 100 while
     * work is outstanding; a time estimate this cannot support is worse than
     * no estimate at all. "N of M scenes" can only be read one way.
     */
    const poll = setInterval(() => {
      void readJob()
        .then((job) => {
          if (job === null || job.startedAt === before?.startedAt) return;
          setProgress({ done: job.scenesDone, total: job.scenesTotal, providerFailures: job.providerFailures });
        })
        .catch(() => { /* a missed poll is not a failure; the next one covers it */ });
    }, 1_000);
    setAnalyseError(null);
    /*
     * THE RUN OUTLIVES THE PAGE'S REQUEST. On a free AI plan a run waits out
     * the service's minute between scenes, so a whole script takes longer than
     * a proxy holds a request open — the request fails while the server keeps
     * writing. So when it fails that way (no answer, or a gateway's), this
     * waits on the job itself and reports what it did, rather than an error
     * over a run that is still going.
     */
    const waitForRun = async (): Promise<JobView | null> => {
      for (let i = 0; i < 1_800; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        const job = await readJob().catch(() => null);
        if (job === null || job.startedAt === before?.startedAt) continue;
        if (job.status !== 'running') return job;
      }
      return null;
    };
    try {
      const url = `/api/scripts/${script.id}/analyse?scope=${scope}`
        + (sceneKey === undefined ? '' : `&scene=${encodeURIComponent(sceneKey)}`)
        + (limit === undefined || limit === null ? '' : `&limit=${limit}`);
      let job: JobView | null = null;
      let response: Response | null = null;
      let out: Record<string, unknown> = {};
      try {
        response = await fetch(url, { method: 'POST' });
        out = await response.json().catch(() => ({})) as Record<string, unknown>;
      } catch {
        response = null;
      }
      const lostOnTheWay = response === null || (response.status >= 500 && typeof out['error'] !== 'string');
      if (lostOnTheWay) {
        job = await waitForRun();
        if (job === null) {
          setAnalyseError('The run did not report back. Reload the page to see what was written.');
          return false;
        }
        if (job.status === 'failed') {
          setAnalyseError(job.error ?? 'The run stopped with an error. Whatever was written before it is kept.');
          await loadScript(script.id);
          return false;
        }
      } else if (response !== null && !response.ok) {
        setAnalyseError(
          typeof out['detail'] === 'string' ? out['detail']
            : typeof out['error'] === 'string' ? out['error']
              : `analysis refused (${response.status})`,
        );
        return false;
      } else {
        job = (out as { job?: JobView }).job ?? null;
      }
      /*
       * THE RUN'S OWN NUMBERS, not a recomputed guess. The route answers 202
       * with the finished job, so `scenesDone` and `providerFailures` are what
       * actually happened. A run that completed 112 of 112 with 3 provider
       * failures did not analyse 112 scenes, and the confirmation must not say
       * it did — nor one that stopped at the AI service's allowance.
       */
      if (typeof job?.scenesDone === 'number' && typeof job.scenesTotal === 'number') {
        setLastRun({
          done: job.scenesDone,
          total: job.scenesTotal,
          providerFailures: typeof job.providerFailures === 'number' ? job.providerFailures : 0,
          limited: typeof job.limited === 'number' ? job.limited : 0,
          tooLong: typeof job.tooLong === 'number' ? job.tooLong : 0,
          limitMessage: typeof job.limitMessage === 'string' ? job.limitMessage : null,
        });
      }
      await loadScript(script.id);
      return true;
    } catch (error) {
      setAnalyseError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      clearInterval(poll);
      setProgress(null);
      setAnalysing(false);
    }
  }, [script, loadScript]);

  /** Switching drafts. The old one is not touched — it is still there to return to. */
  const pickDraft = useCallback((scriptId: string) => {
    // `ready` is set only on the success path; a throw skips it, and the
    // failure panel loadScript raised is what remains on screen.
    void loadScript(scriptId)
      .then(() => {
        setPhase('ready');
        /*
         * AND WRITE THE CHOICE INTO THE URL, so it can leave this page.
         *
         * The load above is client-side and is what makes switching drafts
         * instant; that stays. But a choice held only in this component's
         * state is a choice nothing else can see — the sidebar cannot carry
         * it, a colleague cannot be sent it, and reloading loses it. Every
         * other page in the product already answers "which script" with
         * `?script=`; this is Scene Studio joining them.
         *
         * `replaceState` rather than the router: a router navigation would
         * re-run the server component and re-fetch the script that has just
         * been fetched, and would push a history entry per draft switch. This
         * records where we already are.
         */
        const url = new URL(window.location.href);
        url.searchParams.set('script', scriptId);
        window.history.replaceState(null, '', url.toString());
      })
      .catch((error: unknown) => {
        if (error instanceof LoadFailed && error.rendered) return;
        setNotice(error instanceof Error ? error.message : String(error));
      });
  }, [loadScript]);

  /** The vocabulary. Fetched once — it is data and it does not change per script. */
  useEffect(() => {
    void fetch('/api/element-categories')
      .then((r) => (r.ok ? r.json() : { categories: [] }))
      .then((d) => setCategories(d.categories ?? []))
      .catch(() => setCategories([]));
  }, []);

  const loadTags = useCallback(async (scriptId: string) => {
    /*
     * AN UNREAD TAG LIST IS NOT AN EMPTY ONE.
     *
     * This returned void on `!ok`, leaving the previous map in place — usually
     * empty — so a scene that IS tagged rendered as untagged. The user then
     * applies the tag again and the append-only log gains a duplicate. A failed
     * READ causing a WRITE is the worst version of this shape.
     */
    try {
      const response = await fetch(`/api/scripts/${scriptId}/tags`);
      if (!response.ok) { setTagsState('failed'); return; }
      const body = await response.json() as { tags?: { sceneId: string; tags: SceneTag[] }[] };
      const next: Record<string, SceneTag[]> = {};
      for (const row of body.tags ?? []) next[row.sceneId] = row.tags;
      setTagsByScene(next);
      setTagsState('loaded');
    } catch {
      setTagsState('failed');
    }
  }, []);

  useEffect(() => {
    if (script === null) return;
    void loadTags(script.id);
  }, [script, loadTags]);

  /**
   * The story-day corrections, resolved against this parse by the API.
   *
   * ORPHANS COME BACK IN THE SAME RESPONSE and are rendered rather than
   * counted. A correction whose scene a re-parse removed is still in the log,
   * pointing at an identity no current scene has; the alternative — dropping it
   * silently — is `costume_looks.scene_keys` exactly, where 0 of 304 keys
   * resolved after one re-parse and nothing failed.
   */
  const loadStoryDay = useCallback(async (scriptId: string) => {
    try {
      const response = await fetch(`/api/scripts/${scriptId}/story-day`);
      if (!response.ok) { setStoryDayState('failed'); return; }
      const body = await response.json() as {
        corrections?: { seq: number; kind: StoryDayCorrectionKind; sceneId: string }[];
        orphaned?: { seq: number; pointsAt: string; says: string }[];
      };
      setStoryDayCorrections(body.corrections ?? []);
      setStoryDayOrphans(body.orphaned ?? []);
      setStoryDayState('loaded');
    } catch {
      setStoryDayState('failed');
    }
  }, []);

  useEffect(() => {
    if (script === null) return;
    void loadStoryDay(script.id);
  }, [script, loadStoryDay]);

  /**
   * Record a story-day correction, then read the corrections back.
   *
   * Through `runOperation`, so the refusal string is the API's own — the three
   * kinds are validated against the RULE there, and a friendlier message
   * written here would be a second explanation of a rule this file does not
   * implement.
   */
  const correctStoryDay = useCallback(async (kind: StoryDayCorrectionKind) => {
    if (script === null || selected === null) return;
    const ok = await runOperation({ kind, sceneId: selected.id });
    if (ok) await loadStoryDay(script.id);
  }, [script, selected, runOperation, loadStoryDay]);

  /**
   * Tag the selection, then OFFER the other occurrences.
   *
   * The offer writes nothing. Automatic propagation would be a detector wearing
   * a tag's clothes — it would put elements into a count nobody looked at,
   * which is the one thing this mechanism exists to prevent.
   */
  const tagSelection = useCallback(async (category: string, text: string) => {
    if (script === null || selected === null) return;
    setTagBusy(true);
    try {
      const ok = await runOperation({ kind: 'tag', category, text, sceneId: selected.id });
      if (!ok) return;
      await loadTags(script.id);
      setSelection(null);
      const found = await fetch(
        `/api/scripts/${script.id}/tags/propagate`
        + `?category=${encodeURIComponent(category)}&text=${encodeURIComponent(text)}`,
      ).then((r) => (r.ok ? r.json() : { sceneIds: [] })).catch(() => ({ sceneIds: [] }));
      const sceneIds = (found.sceneIds ?? []) as string[];
      if (sceneIds.length > 0) setTagOffer({ category, text, sceneIds });
    } finally {
      setTagBusy(false);
    }
  }, [script, selected, runOperation, loadTags]);

  const untagSelection = useCallback(async (category: string, text: string) => {
    if (script === null || selected === null) return;
    setTagBusy(true);
    try {
      if (await runOperation({ kind: 'untag', category, text, sceneId: selected.id })) {
        await loadTags(script.id);
      }
    } finally {
      setTagBusy(false);
    }
  }, [script, selected, runOperation, loadTags]);

  /** Accepting the offer writes ONE operation per scene, each marked propagated. */
  const acceptPropagation = useCallback(async () => {
    if (script === null || tagOffer === null) return;
    setTagBusy(true);
    try {
      /*
       * COUNT WHAT LANDED. This awaited `runOperation` once per scene, DISCARDED
       * every result, and then cleared the offer as though all of them had been
       * written. Seven offered, three written, offer gone, and nothing on screen
       * distinguishes that from success.
       *
       * It stops at the first failure rather than pressing on: the failures in
       * a propagation are overwhelmingly one cause — a refused operation, a
       * dropped connection — so continuing would produce N copies of one message
       * and N more chances to half-apply.
       */
      let applied = 0;
      for (const sceneId of tagOffer.sceneIds) {
        const ok = await runOperation({
          kind: 'tag', category: tagOffer.category, text: tagOffer.text,
          sceneId, propagated: true,
        });
        if (!ok) break;
        applied += 1;
      }
      await loadTags(script.id);
      if (applied === tagOffer.sceneIds.length) {
        setTagOffer(null);
      } else {
        // The offer STAYS, holding the scenes that did not get it, so the
        // remedy is to press it again rather than to work out what happened.
        setTagOffer({ ...tagOffer, sceneIds: tagOffer.sceneIds.slice(applied) });
        setNotice(
          `Tagged ${applied} of ${tagOffer.sceneIds.length} scenes. `
          + `${tagOffer.sceneIds.length - applied} were not tagged and are still offered.`,
        );
      }
    } finally {
      setTagBusy(false);
    }
  }, [script, tagOffer, runOperation, loadTags]);

  const onFile = useCallback((file: File) => {
    // One key per user action, minted HERE.
    const key = newIdempotencyKey();
    pending.current = { file, key };
    void send(file, key);
  }, [send]);

  /*
   * THE SAMPLE SCRIPT GOES THROUGH THE NORMAL UPLOAD, NOT A SIDE DOOR.
   *
   * Home's "Try a sample script" links here with `?sample=1`. The file is
   * fetched from `public/samples/` and handed to `onFile` — the same function
   * the file input calls — so it is hashed, presigned, PUT and parsed exactly
   * like a script a person chose, and fails with the same panels if it fails.
   * A seeded shortcut would be a second ingest path, and the first thing it
   * would demonstrate is a path no real script takes.
   *
   * Only on a production with NO script: the button that leads here appears
   * only then, and a stale link must not add a sample draft to a real one.
   * The ref makes it once per page load, so a re-render cannot upload twice.
   */
  const sampleStarted = useRef(false);
  useEffect(() => {
    if (!hydrated || !initialSample || sampleStarted.current) return;
    if (initialScript !== null || initialDrafts.length > 0) return;
    sampleStarted.current = true;
    void fetch(SAMPLE_SCRIPT.path)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`sample ${r.status}`))))
      .then((blob) => onFile(new File([blob], SAMPLE_SCRIPT.filename, { type: 'text/plain' })))
      .catch((error: unknown) => {
        setFailure({
          status: 0,
          code: 'NETWORK',
          message: `The sample script could not be loaded: ${error instanceof Error ? error.message : String(error)}`,
          retryable: true,
        });
        setPhase('error');
      });
  }, [hydrated, initialSample, initialScript, initialDrafts, onFile]);

  /* Every warning is a note (or there are none): nothing qualifies the scene
     boundaries, so the one-line "read as" summary need not sit above them. */
  const readClear = script !== null && script.warnings.every((w) => w.severity === 'info');
  /* How the file was read, and the place that says once that the script
     numbers nothing — which is what the `#` on every frame means. */
  const profileStrip = script === null ? null : (
    <ProfileStrip
      noSceneNumbers={scenes.length > 0 && !showNumbers}
      allClear={readClear}
      profile={script.parseProfile}
      sceneCount={script.sceneCount}
      pageCount={script.pageCount}
      sourceFormat={script.sourceFormat}
      mime={script.mime}
      onOverride={() => {
        /* Re-parse with a forced style is not built — PATCH /reparse is
           spec only. Surfaced as unavailable rather than silently doing
           nothing. */
      }}
    />
  );
  /* Ready with a breakdown on screen: the frames come straight after the tabs. */
  const frameReady = phase === 'ready' && script !== null;
  /* What reads the file, who counts what, and a way to attach another — one
     line once a breakdown exists. Rendered in exactly one of two places. */
  const generator = (
    <section className={`generator${script === null ? '' : ' generator--compact'}`} data-testid="generator">
      {phase === 'uploading' || phase === 'parsing' ? (
        <div className="generator__progress" aria-hidden="true" />
      ) : null}
      {/*
        NO SPARKLE. The ✨ is the universal "a model did this" mark, and this
        panel is where a deterministic parser reads a file. Removing it is
        part of the same correction as the subtitle — an icon makes the claim
        just as loudly as the sentence, and to the same reader.
      */}
      <div className="generator__title">
        <span>{COPY.generatorTitle}</span>
      </div>
      <p className="generator__subtitle">{COPY.generatorSubtitle}</p>

      <div className="generator__box">
        {/*
          Only while there is no script. The box is read-only — prompt-to-
          scenes is not built — and once a breakdown is on the page, a
          disabled box above it saying so is the first thing a reader meets
          and the least useful. The sentence above still says who counts what.
        */}
        {script === null ? (
          <textarea
            className="generator__textarea"
            placeholder={COPY.promptPlaceholder}
            data-testid="prompt"
            readOnly
            /* Read-only on purpose: prompt-to-scenes is not built. An enabled
               box that silently does nothing is the same over-claim as a mood
               badge with no analysis behind it. */
          />
        ) : null}
        <div className={`generator__actions${script === null ? '' : ' is-alone'}`}>
          <button
            type="button"
            className="button button--ghost"
            data-testid="attach"
            onClick={() => fileInput.current?.click()}
          >
            📄 {script === null ? COPY.attach : 'Attach another script'}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.fdx,.fountain,.txt,.docx"
            hidden
            data-testid="file-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file !== undefined) onFile(file);
            }}
          />
          <span className="generator__hint">.fdx gives an exact breakdown · Word (.docx), PDF, Fountain, text also read</span>
        </div>
      </div>
    </section>
  );

  /*
   * THE MODEL STEP — sir's "✦ Run AI analysis", named for what it writes.
   * What it will cover and what it will cost are beside the button before it
   * can be pressed; the same element is drawn in the head's slot or, with no
   * head, at the top of the studio (never both: it is one element).
   */
  /* The story-day question for the transition into the selected scene: in whichever view of it is drawn. */
  const storyDayBar = (
    <StoryDayCorrectionBar
      state={storyDaySceneState}
      busy={opBusy}
      agreesWithRule={storyDayAgrees}
      onSameNight={() => { void correctStoryDay('story_day_examined'); }}
      onNewDay={() => { void correctStoryDay('story_day_start'); }}
      onNotABoundary={() => { void correctStoryDay('story_day_continue'); }}
    />
  );

  /* ✎ Edit scene: one control for the selected scene, in whichever of its two views is drawn. */
  const editSceneControl = selected === null || script === null ? undefined : (
    <EditSceneControl
      key={selected.id}
      scriptId={script.id}
      scene={selected}
      scenes={scenes}
      hasSceneNumbers={showNumbers}
      storyDay={storyDayAt(storyDay.days, selectedIndex)}
      onSaved={async (out, payload) => { remember(out, payload, false); await loadScript(script.id); }}
    />
  );

  const modelStep = (): React.ReactElement => (
    <ModelStep
      estimate={estimate}
      scope={analyseScope}
      onScope={(next) => { setAnalyseScope(next); setAnalyseLimit(null); }}
      limit={analyseLimit}
      onLimit={setAnalyseLimit}
      busy={analysing}
      progress={progress}
      error={analyseError}
      approved={approvedCount}
      total={scenes.length}
      outcome={lastRun}
      onRun={() => { void analyse(analyseScope, undefined, analyseLimit); }}
    />
  );

  return (
    /*
      `data-phase` EXISTS FOR THE TEST SUITE, and it earns its place.

      When `scene-count` does not appear, every state looks the same from
      outside: "element(s) not found". That is what made the e2e intermittent
      unreadable for weeks — a crashed page, an error panel, an un-hydrated page
      and a slow parse all produce the identical failure message, and the suite
      cannot tell you which it met. Publishing the state machine costs one
      attribute and turns the next failure into a sentence.

      THE ROOT CLASS IS `scene-studio`, NOT `studio`. Another branch's
      full-screen moodboard editor styles `.studio` as `position: fixed;
      inset: 0`; combined with it, this page covered the sidebar and stopped
      scrolling, on the deployed site. A bare class name is a claim on every
      page at once. Tests find the root by its test id, not by a styling hook.
    */
    <div
      className="scene-studio"
      data-testid="scene-studio"
      data-hydrated={hydrated ? 'true' : 'false'}
      data-phase={phase}
    >
      {/* The views of this draft. Only once there is a draft to view. */}
      {phase === 'ready' && script !== null ? (
        <SceneStudioTabs active="sheet" scriptId={script.id} character={narrowedTo?.key ?? null} />
      ) : null}

      {/* Sir's figures, under the tabs (his order). Mounted in every phase: they follow the script on screen by
          listening for the studio's announcement, and one made while they were not mounted would be missed. */}
      {initialFigures !== null ? (
        <SceneFigures initial={initialFigures} filename={initialScript?.filename ?? null} />
      ) : null}

      {/* The model step: in the head's slot when there is one, else here. */}
      {phase === 'ready' && script !== null ? (
        modelSlot !== null ? createPortal(modelStep(), modelSlot) : modelStep()
      ) : null}

      {/* Before a breakdown exists, the upload box is the page. Once one is on
          screen it moves down into "About this breakdown", so the frames are
          the first thing below the tabs. */}
      {frameReady ? null : generator}

      {phase === 'uploading' || phase === 'parsing' ? (
        /**
         * LOADING, honest to our shape.
         *
         * A whole-screen state for about a second, not the streaming per-card
         * enrichment the prototype implied. Parsing is synchronous and takes
         * ~1s for 124 pages; there is nothing to stream. Per-card progress
         * arrives with the queue, which arrives with the LLM stage.
         */
        <section className="panel panel--loading" data-testid="loading">
          <div className="panel__dots"><span /><span /><span /></div>
          <p className="panel__headline">
            {phase === 'uploading' ? 'Uploading the script…' : 'Reading the script…'}
          </p>
          <p className="panel__detail">
            Finding scene boundaries, page ranges, lengths in eighths and speaking cast.
            Deterministic — no model involved. Usually about a second.
          </p>
        </section>
      ) : null}

      {/*
        THE PAGE'S ERROR SURFACE. Above everything, outside every panel and
        every form, and dismissible — because the failure it reports is often
        about a control that is nowhere near it.
      */}
      {notice !== null ? (
        <div className="page-error" role="alert" data-testid="page-error">
          <span className="page-error__mark" aria-hidden="true">⚠</span>
          <p>{notice}</p>
          <button
            type="button"
            className="page-error__dismiss"
            data-testid="page-error-dismiss"
            onClick={() => setNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {phase === 'error' && failure !== null ? (
        <ParseErrorPanel
          failure={failure}
          onRetry={() => { setPhase('empty'); setFailure(null); }}
          onPassword={(password) => {
            const p = pending.current;
            // SAME KEY. A retry of the same user action, now with a password.
            if (p !== null) void send(p.file, p.key, password);
          }}
        />
      ) : null}

      {phase === 'empty' ? (
        <section className="panel panel--empty" data-testid="empty">
          <div className="panel__eyebrow">NO SCRIPT YET</div>
          <h2 className="panel__headline">Upload a script to build the breakdown</h2>
          <p className="panel__detail">
            Every scene, its page range, its length in eighths and who speaks in it — before any
            AI is involved. Final Draft (.fdx) gives an exact breakdown; Word (.docx), a
            text-layer PDF, Fountain or plain text all work.
          </p>
        </section>
      ) : null}

      {phase === 'ready' && script !== null ? (
        <>
          {/* Before the profile strip and the scenes: a breakdown that predates
              the current parser is a fact about everything below it. */}
          {script.stale ? (
            <StaleBanner
              scriptId={script.id}
              parserVersion={script.parserVersion}
              currentParserVersion={script.currentParserVersion}
              onReparsed={() => {
                // Every scene row was replaced, so a request kept for Redo names
                // scenes that no longer exist. Undo names log seqs, which survive.
                setUndone([]);
                // A re-parse that succeeded and then failed to reload leaves the
                // OLD breakdown on screen under a banner saying it was replaced.
                // Silence there is the most misleading of the six.
                void loadScript(script.id)
                  .then(async () => {
                    setDrafts(await fetch('/api/drafts').then((r) => r.json())
                      .then((d) => d.scripts ?? []));
                  })
                  .catch((error: unknown) => {
                    if (error instanceof LoadFailed && error.rendered) return;
                    setNotice(
                      'The re-parse finished, but the new breakdown could not be loaded. '
                      + 'What is shown below is the PREVIOUS parse. Reload the page.',
                    );
                  });
              }}
            />
          ) : null}

          {/* WHAT QUALIFIES THE BOUNDARIES STAYS ABOVE THEM: the warnings, and —
              when any of them is more than a note — how the file was read. When
              nothing is wrong, "how it was read" is one quiet line and sits in
              About this breakdown, so the frames come straight after the tabs.
              A reading with no scenes opens the list: there it is the page. */}
          <WarningStrip warnings={script.warnings} startOpen={scenes.length === 0} />

          {readClear ? null : profileStrip}

          <div className="sheet-bar">
            <span className="sheet-bar__label">SCENES</span>
            {/* Read from the LOADED SCENES. The header strip's count comes
                from the script row — two different sources that must always
                agree. When they disagreed, the contact sheet was showing every
                draft in the project at once. */}
            {/* THE COUNT IS HONEST ABOUT WHAT IT IS COUNTING.
                "112 scenes" after you added one is a claim about the script
                that the script does not support. The added ones are counted
                separately, in the same breath. */}
            <span className="sheet-bar__count" data-testid="scene-count">
              {scenes.length - addedCount} {scenes.length - addedCount === 1 ? 'scene' : 'scenes'}
              {addedCount > 0 ? (
                <span className="sheet-bar__added" data-testid="scene-count-added">
                  {' '}+ {addedCount} added by you
                </span>
              ) : null}
            </span>
            {/* Sir's "Scenes · 64 · 12 locations": the places the parsed scenes
                are set in, as a second count beside the first. Nothing is said
                when the parser read no place. */}
            {places > 0 ? (
              <span className="sheet-bar__count" data-testid="location-count">
                {places} {places === 1 ? 'location' : 'locations'}
              </span>
            ) : null}
            {/* Sir's key to the column between frames, in his words, wherever it is drawn. */}
            {gapsShown && scenes.length > 0 ? (
              <span className="sheet-bar__gap-hint" data-testid="gap-hint">+ adds a scene, ⇄ merges neighbours</span>
            ) : null}
            <span className="sheet-bar__rule" />

            {/*
              ── STORY DAY, IN ALL FOUR REGIMES ──

              Rendered here because this strip exists whether or not a story day
              does, and two of the four regimes produce no day at all. A chip
              hung off a day would vanish exactly when a designer most needs
              telling why. `docs/story-day.md` §8.

              Derived at RENDER time from times the parse already resolved.
              Nothing is written, and none of migration 0056 is touched.
            */}
            <StoryDayHeader scenes={scenes} corrections={placedCorrections} />
            {/*
              AN UNREAD CORRECTION LIST IS NOT AN EMPTY ONE. Rendered as empty,
              a transition somebody already settled shows as still open and gets
              answered twice — a failed READ producing a WRITE, the same shape
              the tag list carries a banner for.
            */}
            {storyDayState === 'failed' ? (
              <span className="sheet-bar__unavailable" data-testid="story-day-unavailable">
                story-day corrections UNKNOWN — not none. Reload before recording one.
              </span>
            ) : null}
            {storyDayOrphans.length > 0 ? (
              /*
               * ORPHANED AND SHOWN. The operations are still in the log and
               * point at scenes this parse does not have. Named, not counted:
               * a designer deciding what to do about it cannot act on a number.
               */
              <span className="sheet-bar__unavailable" data-testid="story-day-orphans">
                {storyDayOrphans.length} story-day correction
                {storyDayOrphans.length === 1 ? '' : 's'} no longer point at a scene
                in this draft: {storyDayOrphans.map((o) => `#${o.seq} ${o.says}`).join('; ')}
              </span>
            ) : null}
            {script !== null ? <UnresolvedHeadingCorrections scriptId={script.id} reloadKey={scenes} /> : null}
            <span className="sheet-bar__rule" />

            {/* MERGE MODE. The board's only edit affordance today.
                The count above is the POST-MERGE count — it is read from the
                scenes actually rendered, so it cannot disagree with them. */}
            {merging === null ? (
              <>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="merge-start"
                  onClick={() => {
                    setMergeError(null);
                    setMerging([]);
                    // Adjacency is a property of the WHOLE list. A narrowed
                    // sheet would offer neighbours that are not neighbours.
                    if (castFilter !== null) chooseCharacter(null);
                    setFindQuery('');
                  }}
                >
                  Merge Scenes
                </button>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="add-start"
                  disabled={selected === null || addRefused !== null}
                  title={selected === null
                    ? 'Select the scene it follows first'
                    : addRefused === null
                      ? undefined
                      : `Cannot add after ${spokenLabel(frameLabel(selected, showNumbers))}: ${addRefused}`}
                  onClick={() => { setAddError(null); setAdding({ slug: '', body: '' }); }}
                >
                  + Add Scene
                </button>
                {/* Sir's Undo and Redo. What each would act on is its description. */}
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="undo"
                  disabled={lastDone === undefined || opBusy || analysing}
                  title={lastDone === undefined ? 'Nothing written on this page is left to undo' : `Undo ${lastDone.what}`}
                  onClick={() => { void undo(); }}
                >
                  <span aria-hidden="true">↶</span> Undo{done.length > 0 ? ` (${done.length})` : ''}
                </button>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="redo"
                  disabled={lastUndone === undefined || opBusy || analysing}
                  title={lastUndone === undefined ? 'Nothing undone to redo' : `Redo ${lastUndone.what}`}
                  onClick={() => { void redo(); }}
                >
                  <span aria-hidden="true">↷</span> Redo
                </button>
                {/* The sheet on paper: every frame the strip holds, none cut across a page. */}
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="print-frames"
                  disabled={visibleScenes.length === 0}
                  title="Print the frames shown here, none cut across a page"
                  onClick={() => window.print()}
                >
                  Print frames
                </button>
              </>
            ) : (
              <>
                <span className="sheet-bar__merge-hint" data-testid="merge-hint">
                  {merging.length === 0
                    ? 'Select two or more adjacent scenes'
                    : `${merging.length} selected`}
                </span>
                <button
                  type="button"
                  className="button button--sm"
                  data-testid="merge-confirm"
                  disabled={merging.length < 2 || mergeBusy}
                  onClick={() => { void confirmMerge(); }}
                >
                  {mergeBusy ? 'Merging…' : 'Confirm Merge'}
                </button>
                {/* Exits WITHOUT applying. Nothing has been written until
                    Confirm, so there is nothing to roll back. */}
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="merge-cancel"
                  disabled={mergeBusy}
                  onClick={() => { setMerging(null); setMergeError(null); }}
                >
                  Cancel Merge
                </button>
              </>
            )}
          </div>

          {/* The API's own words for why it refused. Not a second explanation
              written here, which could drift from the rule that ran. */}
          {mergeError !== null ? (
            <p className="sheet-bar__merge-error" data-testid="merge-error" role="alert">
              {mergeError}
            </p>
          ) : null}

          {/* ADD SCENE. Slugline and body, nothing else — everything a parser
              would derive is not derivable for a scene that is not in the
              script, and the form must not invite anyone to type it. */}
          {adding !== null && selected !== null ? (
            <form
              className="add-form"
              data-testid="add-form"
              onSubmit={(e) => {
                e.preventDefault();
                void runOperation({
                  kind: 'add',
                  afterSceneId: selected.id,
                  slug: adding.slug,
                  body: adding.body,
                }).then((ok) => { if (ok) setAdding(null); });
              }}
            >
              <div className="add-form__head">
                {/* The scene it follows, named as its frame and its "+" name it. */}
                <span className="add-form__title" data-testid="add-anchor">
                  New scene after {spokenLabel(frameLabel(selected, showNumbers))}
                  {' · '}
                  <HeadingWithMark scene={selected} empty={NO_HEADING} />
                </span>
                {/* THE NUMBER IT WILL GET, before committing. This is the part
                    a user checks, and checking it afterwards means undoing. */}
                <span className="add-form__number" data-testid="add-preview-number">
                  {addPreview === null
                    ? 'numbering…'
                    : addPreview.kind === 'none'
                      ? addPreview.message
                      : addPreview.displayNumber === null
                        ? 'no number — this script numbers nothing'
                        : `will be ${addPreview.displayNumber}`}
                </span>
              </div>
              <input
                className="add-form__slug"
                data-testid="add-slug"
                placeholder="INT. GENERATOR ROOM - NIGHT"
                value={adding.slug}
                onChange={(e) => setAdding({ ...adding, slug: e.target.value })}
                required
                /* Opened from a "+" in the strip, the form is above it: the
                   heading field takes focus so a keyboard reader lands in it. */
                autoFocus
              />
              <textarea
                className="add-form__body"
                data-testid="add-body"
                placeholder="What happens in the scene."
                rows={4}
                value={adding.body}
                onChange={(e) => setAdding({ ...adding, body: e.target.value })}
              />
              <div className="add-form__actions">
                <button type="submit" className="button button--sm" data-testid="add-confirm" disabled={opBusy}>
                  {opBusy ? 'Adding…' : 'Add Scene'}
                </button>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="add-cancel"
                  onClick={() => { setAdding(null); setAddError(null); }}
                >
                  Cancel
                </button>
                <span className="add-form__note">
                  Not in the script: no pages, no length, no cast.
                </span>
              </div>
              {addError !== null ? (
                <p className="sheet-bar__merge-error" data-testid="add-error" role="alert">{addError}</p>
              ) : null}
            </form>
          ) : null}

          <CastFilter
            characters={cast}
            selectedKey={narrowedTo?.key ?? null}
            missingKey={castFilter !== null && narrowedTo === null ? castFilter : null}
            shown={castScenes.length}
            total={scenes.length - addedCount}
            scriptId={script.id}
            disabled={merging !== null}
            onChoose={chooseCharacter}
          />

          {scenes.length === 0 ? (
            /* NO SCENES IS SAID, not drawn as an empty strip and a blank where
               the scene would be. Whatever the parser warned is above. */
            <section className="panel panel--empty ss-no-scenes" data-testid="no-scenes">
              <div className="panel__eyebrow">NO SCENES</div>
              <h2 className="panel__headline">No scenes were found in this script</h2>
              <p className="panel__detail">
                The parser read the file and found no scene to show. Any warning it raised is
                above; attaching the script again in another format may read it.
              </p>
            </section>
          ) : (
            <SceneFind
              value={findQuery}
              onChange={setFindQuery}
              matched={visibleScenes.length}
              disabled={merging !== null}
            />
          )}

          {scenes.length === 0 ? null : finding && visibleScenes.length === 0 ? (
            /* AN EMPTY FIND IS SAID, not drawn as an empty strip. */
            <p className="ss-find-none" data-testid="scene-find-none">
              The find looks at scene numbers, headings and who speaks
              {narrowedTo === null ? '' : `, in the scenes ${narrowedTo.name} speaks in`}. Clear it to see
              them all again.
            </p>
          ) : (
            <SceneStrip
              scenes={visibleScenes}
              selectedId={selectedId}
              onSelect={select}
              showNumbers={showNumbers}
              {...(merging !== null ? {} : {
                actions: {
                  busy: opBusy || analysing,
                  onApprove: (scene: Scene) => {
                    void runOperation({ kind: 'approve', sceneId: scene.id });
                  },
                  onReanalyse: (scene: Scene) => { void analyse('scene', scene.id); },
                },
              })}
              {...(merging === null ? {} : {
                merge: {
                  isChecked: (scene: Scene) => merging.includes(scene.id),
                  blockedReason: mergeBlocked,
                  onToggle: toggleMerge,
                },
              })}
              {...(!gapsShown ? {} : {
                gaps: {
                  busy: opBusy || analysing,
                  /* "+": the add form, anchored after THIS scene. Anything
                     already typed in an open form is kept. */
                  onAddAfter: (scene: Scene) => {
                    if (addAfterRefusal(scene) !== null) return;
                    setSelectedId(scene.id);
                    setAddError(null);
                    setAdding((current) => current ?? { slug: '', body: '' });
                  },
                  /* "⇄": merge mode with the two already ticked. Nothing is
                     written until Confirm Merge, exactly as when both are
                     ticked by hand. The first of the two is selected: the
                     column closes, every frame moves, and the strip follows
                     the selection — so it follows the pair, not a scene the
                     reader left behind. */
                  onMergeWithNext: (scene: Scene, next: Scene) => {
                    if (mergeRefusal(scene) !== null || mergeRefusal(next) !== null) return;
                    setSelectedId(scene.id);
                    setMergeError(null);
                    setMerging([scene.id, next.id]);
                  },
                },
              })}
            />
          )}

          {/* PRINTED, THE STRIP IS EVERY FRAME IT HOLDS. The strip mounts only
              the frames in view, so printing the page printed those, cut at the
              paper's edge; this copy exists only while the browser prints. */}
          {visibleScenes.length > 0 ? (
            <PrintableContactSheet
              scenes={visibleScenes}
              total={scenes.length}
              filename={script.filename}
              showNumbers={showNumbers}
              counts={{ scenes: scenes.length - addedCount, added: addedCount, places }}
              narrowedTo={narrowedTo?.name ?? null}
              query={findQuery}
            />
          ) : null}

          {/*
            THE SELECTED SCENE, IN ITS TWO VIEWS (sir's ss-05 and ss-14). The
            workspace — the player card beside "Costume brief | Scene
            intelligence | ✦ Look studio" — is the default; "Full script &
            breakdown" is the reading panel, unchanged, with its tags and
            selections. One is drawn at a time, so the story-day question (which
            both carry) is never on the page twice.
          */}
          <div ref={panelRef} className="sstudio-scene" data-view={view}>
            {selected === null ? null : view === 'workspace' ? (
              <SceneWorkspace
                scene={selected}
                hasSceneNumbers={showNumbers}
                nav={{ ...panelNav, onPick: (scene: Scene) => setSelectedId(scene.id) }}
                busy={opBusy || analysing}
                onApprove={() => { void runOperation({ kind: 'approve', sceneId: selected.id }); }}
                onOpenScript={() => chooseView('script')}
                editSlot={editSceneControl}
                storyDayBar={storyDayBar}
                exported={ws.exported.state === 'loaded'
                  ? { state: 'loaded', body: exportById.get(selected.id) }
                  : ws.exported}
                cast={selectedCast}
                moneyState={ws.plan.state}
                sceneMoney={selectedMoney}
                risk={selectedRisk}
                palette={ws.palette}
                costumeBusy={costumeBusy}
                onCostume={(kind, character, sceneId) => { void costumeOp(kind, character, sceneId); }}
              />
            ) : (
              <>
                <div className="sstudio-scene__back" data-testid="ws-script-bar">
                  <button type="button" data-testid="ws-back" onClick={() => chooseView('workspace')}>
                    <span aria-hidden="true">←</span> Back to the scene
                  </button>
                  <span className="sstudio-scene__what">Full script &amp; breakdown</span>
                  {selected.approvedAt === null ? (
                    <button
                      type="button"
                      className="ss-pri"
                      data-testid="ws-approve"
                      disabled={opBusy || analysing || approveRefusal(selected) !== null}
                      title={approveRefusal(selected) ?? undefined}
                      onClick={() => { void runOperation({ kind: 'approve', sceneId: selected.id }); }}
                    >
                      Approve
                    </button>
                  ) : (
                    <span className="sstudio-ws__flag is-ok" data-testid="ws-approved"><span aria-hidden="true">✓</span> Approved</span>
                  )}
                </div>
                <ScenePanel
                  scene={selected}
                  editScene={editSceneControl}
                  previous={previous}
                  nav={{ ...panelNav, onPick: (scene: Scene) => setSelectedId(scene.id) }}
                  hasSceneNumbers={showNumbers}
                  highlight={narrowedTo?.key ?? null}
                  onSelectText={setSelection}
                  storyDayBar={storyDayBar}
                  tagBar={(
                    <>
                      {/*
                        AN UNREAD TAG LIST IS NOT AN EMPTY ONE. Without this, a
                        scene that IS tagged renders as untagged, the user applies
                        the tag again, and the append-only log gains a duplicate —
                        a failed READ producing a WRITE.
                      */}
                      {tagsState === 'failed' ? (
                        <p className="tags-unavailable" role="alert" data-testid="tags-unavailable">
                          Tags could not be loaded, so this scene&apos;s tags are UNKNOWN — not
                          none. Do not re-apply one from here: it would be recorded twice.
                          Reload the page.
                        </p>
                      ) : null}
                      <TagBar
                        selection={selection}
                        categories={categories}
                        tags={tagsByScene[selected.id] ?? []}
                        busy={tagBusy || opBusy}
                        onTag={(c, t) => { void tagSelection(c, t); }}
                        onUntag={(c, t) => { void untagSelection(c, t); }}
                        onClearSelection={() => setSelection(null)}
                      />
                      <PropagationOffer
                        offer={tagOffer}
                        categoryLabel={categories.find((c) => c.key === tagOffer?.category)?.label}
                        busy={tagBusy || opBusy}
                        onAccept={() => { void acceptPropagation(); }}
                        onDismiss={() => setTagOffer(null)}
                      />
                    </>
                  )}
                />
              </>
            )}
          </div>

          {/* Sir's budget overview, under the scene at every width. */}
          <SceneBudgetOverview
            scriptId={script.id}
            filename={script.filename}
            plan={ws.plan}
            breakdownFor={breakdownFor}
            approved={approvedShare}
          />

          {/* His "✦ Recommendations", as plain rules with their texts beside what they found. */}
          <SceneChecks
            sceneName={selected === null ? 'this scene' : `Scene ${frameLabel(selected, showNumbers).text}`}
            checks={selectedChecks}
            counts={checkCounts}
            waiting={checksWaiting}
          />
        </>
      ) : null}

      {/*
        The dock: characters, costume flow, looks and the rest — after the
        checks, in his order. OUTSIDE the ready branch, at a slot of its own,
        so it is drawn with no script too and STAYS MOUNTED through an upload:
        it follows the script on screen by listening for the studio's
        announcement, and a dock unmounted while the new script is parsed
        misses it and comes back on the draft the server first loaded.
      */}
      {dock}

      {phase === 'ready' && script !== null ? (
        <>
          {/*
            ABOUT THIS BREAKDOWN: which draft this is, the other drafts, what
            has been generated from it, and what has been spent. Below the dock:
            nothing in it is folded or hidden, and none of it is what a designer
            opens the page for. The header already names the script on screen
            (ScriptCrumb), and whatever warned is above the frames.
          */}
          <section className="ss-about" data-testid="about-breakdown" aria-labelledby="ss-about-title">
            <h2 className="ss-about-title" id="ss-about-title">About this breakdown</h2>
            {readClear ? profileStrip : null}
            <DraftPicker drafts={drafts} currentId={script.id} onPick={pickDraft} />
            <MetadataStrip scenes={scenes} />
            {/* What has been spent on model calls, under what the calls wrote. */}
            <SpendMeter />
            {generator}
          </section>
        </>
      ) : null}
    </div>
  );
}

/**
 * What the metadata on screen IS, in one line.
 *
 * Derived from the scenes already loaded rather than fetched separately —
 * two views of one thing is how the header once said 1 scene while the contact
 * sheet showed 85.
 *
 * Three things it must never fail to say: whether anything was generated at
 * all, whether it came from a FAKE provider, and whether it is stale against
 * the parser or prompt now running. The last is reported, never resolved.
 */
function MetadataStrip({ scenes }: { scenes: Scene[] }): React.ReactElement | null {
  /* The generated rows themselves, so nothing below needs to assert one exists. */
  const withMeta = scenes.flatMap((s) => (s.metadata === null ? [] : [s.metadata]));
  if (scenes.length === 0) return null;
  const first = withMeta[0];
  if (first === undefined) {
    return (
      <div className="meta-strip" data-testid="metadata-strip" data-state="none">
        <span>No costume metadata generated for this draft.</span>
      </div>
    );
  }
  const providers = [...new Set(withMeta.map((m) => m.provider))];
  const prompts = [...new Set(withMeta.map((m) => m.promptVersion))];
  const parsers = [...new Set(withMeta.map((m) => m.parserVersion ?? 'unknown'))];
  const cost = withMeta.reduce<number | null>((sum, m) => {
    const c = m.costUsd;
    // null is UNKNOWN, and unknown poisons a total rather than counting as 0.
    return sum === null || c === null ? null : sum + Number(c);
  }, 0);
  const fake = providers.includes('fake');
  /*
   * ALL fake is a different fact from SOME fake.
   *
   * The fake provider charges nothing and there is nothing left to find out, so
   * "cost unknown" beside it is false in the direction that matters: UNKNOWN
   * means nobody looked, and it reads as broken rather than as free. Where the
   * scenes are a MIX, the real ones did cost something we have no price for,
   * and unknown is then the honest word.
   */
  const allFake = providers.length === 1 && fake;

  return (
    <div
      className={`meta-strip${fake ? ' is-fake' : ''}`}
      data-testid="metadata-strip"
      data-state={fake ? 'fake' : 'generated'}
    >
      {fake ? (
        <span className="meta-strip__fake" data-testid="metadata-fake">
          ⚠ FAKE PROVIDER — none of this was written by a model
        </span>
      ) : null}
      <span><b>{withMeta.length}</b> of {scenes.length} scenes analysed</span>
      <span>{providers.join(', ')} / {first.model}</span>
      <span>prompt <b>{prompts.join(', ')}</b></span>
      <span>parser <b>{parsers.join(', ')}</b></span>
      <span data-testid="metadata-cost">
        {allFake ? 'no spend — the fake provider charges nothing and writes nothing'
          : cost === null ? 'cost unknown'
            : <>cost <b>${cost.toFixed(4)}</b></>}
      </span>
      {prompts.length > 1 ? (
        <span className="meta-strip__stale" data-testid="metadata-stale-prompt">
          ⚠ mixed prompt versions
        </span>
      ) : null}
      {parsers.length > 1 ? (
        <span className="meta-strip__stale" data-testid="metadata-stale-parser">
          ⚠ generated against more than one parser version — boundaries may have moved
        </span>
      ) : null}
    </div>
  );
}

/**
 * The model step (it was "the analyze gate", last on the page; sir's file puts
 * it in the head, as "✦ Run AI analysis").
 *
 * ── WHAT IT IS CALLED ──
 *
 * "Write moods and costume briefs (model)": the two things a language model
 * writes here, and that a model writes them. Never "analysis" of the script —
 * the scenes, their numbers and who speaks are the parser's, and a button that
 * said otherwise would make the claim this product exists not to make.
 *
 * ── WHY THE COST IS ALWAYS SHOWN, EVEN AT A CENT ──
 *
 * A figure that appears only above some threshold teaches a reader that no
 * figure means free. It does not: it means nobody looked. So the projection is
 * rendered whenever there is one, at four decimal places, and `null` is
 * rendered as "not known" rather than as zero — the same rule the spend ledger
 * and `--max-cost` follow. A price declared 0 (a free AI plan) is said as
 * costing nothing, because it is.
 *
 * ── AND THE REQUESTS, BECAUSE ON A FREE PLAN THEY ARE THE SCARCE THING ──
 *
 * One request a scene, and a free plan allows 100 a day per model: the count
 * is shown before the run, with what the service last said is left today, and
 * a run may be cut to the next 10 or 25 scenes.
 *
 * ── AND WHY `missing` IS THE DEFAULT ──
 *
 * After a merge or an add, the affected scenes have no metadata. Regenerating
 * all 112 briefs to pick up two is money nobody agreed to spend, so the narrow
 * scope is the default and the wide one has to be chosen.
 */
export function ModelStep({
  estimate, scope, onScope, limit, onLimit, busy, error, approved, total, onRun, progress, outcome,
}: {
  estimate: AnalysisEstimate | null;
  scope: 'missing' | 'all';
  onScope: (s: 'missing' | 'all') => void;
  /** At most this many of the scope's scenes this run; null for all of them. */
  limit: number | null;
  onLimit: (n: number | null) => void;
  busy: boolean;
  error: string | null;
  approved: number;
  total: number;
  onRun: () => void;
  /** Live count while the run is in flight. Null when nothing is running. */
  progress: { done: number; total: number; providerFailures: number } | null;
  /** What the last completed run did. Null before the first run of this draft. */
  outcome: RunOutcome | null;
}): React.ReactElement | null {
  if (estimate === null) return null;
  const generated = estimate.totalScenes - estimate.missingScenes;
  const nothingToDo = estimate.scenes === 0;
  const inScope = scope === 'all' ? estimate.totalScenes : estimate.missingScenes;
  const requests = estimate.requests ?? estimate.scenes;
  const tooLong = estimate.tooLong ?? 0;
  const left = estimate.allowance?.requestsRemaining ?? null;
  const asOf = estimate.allowance === null || estimate.allowance === undefined ? null
    : new Date(estimate.allowance.readAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="sstudio-ms" data-testid="analyze-bar">
      <button
        type="button"
        className="ss-pri sstudio-ms__run"
        data-testid="analyze-run"
        disabled={busy || nothingToDo}
        title={nothingToDo ? 'Every scene in this breakdown already has a mood and a brief' : undefined}
        onClick={onRun}
      >
        {busy ? 'Writing…' : <><span aria-hidden="true">✦ </span>Write moods and costume briefs (model)</>}
      </button>

      <div className="sstudio-ms__meta">
        {/* What it covers and what it costs, before the button can be pressed. */}
        <span className="sstudio-ms__cost" data-testid="analyze-cost">
          <b>{estimate.scenes}</b> scene{estimate.scenes === 1 ? '' : 's'}
          {' · '}
          {estimate.isFake ? (
            /* A fake run spends nothing AND produces nothing worth reading.
               $0.0000 alone would read as "the model is free". */
            <span className="sstudio-ms__fake" data-testid="analyze-fake">
              FAKE provider — no spend, and nothing written by a model
            </span>
          ) : (
            <>
              <span data-testid="analyze-requests" title="One request a scene. A scene whose answer fails its checks is asked once more.">
                <b>{requests}</b> AI request{requests === 1 ? '' : 's'} (one more for any answer that fails its checks)
              </span>
              {' · '}
              {estimate.costUsd === null ? (
                <span data-testid="analyze-price">cost not known: no price is set for this model</span>
              ) : estimate.costUsd === 0 ? (
                <span data-testid="analyze-price">costs nothing (its prices are set to 0)</span>
              ) : (
                <span data-testid="analyze-price">est. <b>${estimate.costUsd.toFixed(4)}</b></span>
              )}
            </>
          )}
          <span className="sstudio-ms__model"> · {estimate.provider}/{estimate.model}</span>
          {tooLong > 0 ? (
            <span className="analyse-progress__failed" data-testid="analyze-too-long">
              {' · '}{tooLong} scene{tooLong === 1 ? ' is' : 's are'} too long for one request and will not be sent
            </span>
          ) : null}
        </span>
        {left === null || estimate.isFake ? null : (
          /* The service's own figure from its last answer, with when — never a forecast. */
          <span className="sstudio-ms__state" data-testid="analyze-allowance">
            {left} of {estimate.allowance?.requestsLimit ?? '?'} requests left today on this model{asOf === null ? '' : ` (as of ${asOf})`}
            {requests > left ? ' — this run needs more, so it will stop when they run out and keep what it wrote' : ''}
          </span>
        )}
        <label className="sstudio-ms__scope">
          <span className="sstudio-ms__visually-hidden">Which scenes</span>
          <select
            value={scope}
            data-testid="analyze-scope"
            onChange={(e) => onScope(e.target.value === 'all' ? 'all' : 'missing')}
          >
            <option value="missing">not written yet ({estimate.missingScenes})</option>
            <option value="all">every scene again ({estimate.totalScenes})</option>
          </select>
        </label>
        {inScope > 10 ? (
          <label className="sstudio-ms__scope">
            <span className="sstudio-ms__visually-hidden">How many this run</span>
            <select
              value={limit !== null && limit < inScope ? String(limit) : 'all'}
              data-testid="analyze-limit"
              onChange={(e) => onLimit(e.target.value === 'all' ? null : Number(e.target.value))}
            >
              <option value="all">all {inScope} this run</option>
              <option value="10">the first 10 this run</option>
              {inScope > 25 ? <option value="25">the first 25 this run</option> : null}
            </select>
          </label>
        ) : null}
        <span className="sstudio-ms__state" data-testid="analyze-generated">{generated} of {estimate.totalScenes} written</span>
        {/* A director working 112 scenes needs to see what is left at a glance. */}
        <span className="sstudio-ms__state" data-testid="analyze-approved">{approved} of {total} approved</span>
      </div>

      {/*
        THE COUNT, WITH ITS DENOMINATOR, through the shared formatter — "42 of
        112 scenes", never a bare 42 and never a percentage. A percentage
        reaches 100 while the last calls are still outstanding; a count cannot.
        No time estimate: one this cannot support is worse than none.
      */}
      {progress === null ? null : (
        <span className="analyse-progress" data-testid="analyse-progress">
          {formatRate(
            { numerator: progress.done, denominator: progress.total }, 'scenes',
          )} asked
          {progress.providerFailures > 0 ? (
            /*
             * FAILURES ARE NAMED WHILE IT RUNS, not discovered afterwards. A
             * run that finishes 112 of 112 with 3 provider failures did NOT
             * analyse 112 scenes, and the completed count must never be read
             * as the useful count.
             */
            <span className="analyse-progress__failed" data-testid="analyse-progress-failed">
              {' · '}{progress.providerFailures} failed so far
            </span>
          ) : null}
        </span>
      )}

      {/*
        THE RUN FINISHED, AND IT SAYS SO WHERE IT WAS STARTED. Shown only while
        nothing is running, so it cannot be confused with the live counter.
        `role="status"`: a completed run is not a problem. A run over a draft
        where every mood was declined writes nothing visible, and this line is
        what tells it apart from a button that did nothing.
      */}
      {outcome !== null && progress === null && !busy ? (
        <span className="analyse-outcome" data-testid="analyse-outcome" role="status">
          {formatRate(
            /* A scene the service's limits left unasked was not analysed, though its call "returned". */
            { numerator: Math.max(0, outcome.done - outcome.limited), denominator: outcome.total }, 'scenes',
          )} analysed
          {outcome.providerFailures > 0 ? (
            <span className="analyse-progress__failed" data-testid="analyse-outcome-failed">
              {' · '}{outcome.providerFailures} the provider refused
            </span>
          ) : null}
          {outcome.limited > 0 ? (
            /*
             * THE RUN STOPPED SHORT, AND SAYS WHY AND HOW MANY. Those scenes
             * keep whatever they had; "not written yet" picks up the ones that
             * had nothing.
             */
            <span className="analyse-progress__failed" data-testid="analyse-outcome-limited">
              {' · '}{outcome.limited} not asked{outcome.limitMessage === null ? '' : `: ${outcome.limitMessage}`}
            </span>
          ) : null}
          {' · the moods and briefs are on the scenes below'}
        </span>
      ) : null}

      {error !== null ? (
        <p className="sheet-bar__merge-error" data-testid="analyze-error" role="alert">{error}</p>
      ) : null}
    </div>
  );
}
