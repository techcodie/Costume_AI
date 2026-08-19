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

import { COPY } from '../lib/tokens';
import {
  newIdempotencyKey, sha256,
  type AnalysisEstimate, type ApiFailure, type BudgetResponse, type CostumeView,
  type ElementCategory, type LookEstimate, type Scene, type SceneTag,
  type Script,
} from '../lib/api';
import { ParseErrorPanel } from './ParseErrorPanel';
import { ProfileStrip, WarningStrip } from './ProfileStrip';
import { DraftPicker, type Draft } from './DraftPicker';
import { ScenePanel } from './ScenePanel';
import { PropagationOffer, TagBar } from './TagBar';
import { StaleBanner } from './StaleBanner';
import { SceneStrip } from './SceneStrip';
import { BudgetPanel } from './BudgetPanel';
import { RateCardForm } from './RateCardForm';

type Phase = 'empty' | 'uploading' | 'parsing' | 'ready' | 'error';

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
  initialScript, initialScenes, initialDrafts,
}: {
  initialScript: Script | null;
  initialScenes: Scene[];
  initialDrafts: Draft[];
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>(initialScript === null ? 'empty' : 'ready');
  const [script, setScript] = useState<Script | null>(initialScript);
  const [scenes, setScenes] = useState<Scene[]>(initialScenes);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>(initialDrafts);
  const [selectedId, setSelectedId] = useState<string | null>(initialScenes[0]?.id ?? null);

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
  const [addPreview, setAddPreview] = useState<{ displayNumber: string | null } | null>(null);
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

  /** What Analyze would do, fetched before it can be pressed. */
  const [estimate, setEstimate] = useState<AnalysisEstimate | null>(null);
  const [analyseScope, setAnalyseScope] = useState<'missing' | 'all'>('missing');
  const [analysing, setAnalysing] = useState(false);
  const [analyseError, setAnalyseError] = useState<string | null>(null);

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

  /** The wardrobe budget, and whether the rate-card form is open. */
  const [budget, setBudget] = useState<BudgetResponse | null>(null);
  /*
   * WHY A READ NEEDS THREE STATES AND NOT TWO.
   *
   * `budget === null` used to mean both "not loaded yet" and "the load
   * failed", and the panel simply did not render for either — which on screen
   * is indistinguishable from "this script has no wardrobe". A dropped request
   * must not be able to produce a statement about the production.
   */
  const [budgetState, setBudgetState] = useState<ReadState>('idle');
  const [tagsState, setTagsState] = useState<ReadState>('idle');
  const [ratesOpen, setRatesOpen] = useState(false);
  /** After a split, the sub-spans need looks. Cost first, then the button. */
  const [lookQuote, setLookQuote] = useState<
  { keys: string[]; estimate: LookEstimate } | null>(null);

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
  const selectedIndex = selected === null ? -1 : scenes.indexOf(selected);
  const previous = selectedIndex > 0 ? (scenes[selectedIndex - 1] ?? null) : null;

  /** Does this script number its scenes at all? See SceneCard.showNumbers. */
  const showNumbers = scenes.some((s) => s.displayNumber !== null);

  /** Scenes the user invented. Counted apart from the script's own. */
  const addedCount = useMemo(
    () => scenes.filter((s) => s.origin === 'added').length,
    [scenes],
  );
  const approvedCount = useMemo(
    () => scenes.filter((s) => s.approvedAt !== null).length,
    [scenes],
  );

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
    if (merging === null || merging.length === 0) return null;
    if (merging.includes(scene.id)) return null;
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
   * Left and right move between scenes.
   *
   * Ignored while a field has focus, so typing in the password box or the
   * prompt does not jump the selection out from under the cursor.
   */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (scenes.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const from = selectedIndex < 0 ? (step === 1 ? -1 : scenes.length) : selectedIndex;
      const next = Math.min(scenes.length - 1, Math.max(0, from + step));
      setSelectedId(scenes[next]?.id ?? null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scenes, selectedIndex]);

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
      const { url, storageKey } = await presignResponse.json();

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
          storageKey,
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
    let listResponse: Response;
    try {
      [detailResponse, listResponse] = await Promise.all([
        fetch(`/api/scripts/${scriptId}`),
        fetch(`/api/scripts/${scriptId}/scenes?limit=500`),
      ]);
    } catch (error) {
      // The request never completed. Distinct from a refusal, and the message
      // has to say so — "not found" would be a claim about the script.
      throw new LoadFailed(
        `This script could not be reloaded: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!detailResponse.ok || !listResponse.ok) {
      const bad = detailResponse.ok ? listResponse : detailResponse;
      const body = (await bad.json().catch(() => ({}))) as {
        error?: unknown; message?: unknown;
      };
      const message = typeof body.message === 'string'
        ? body.message
        : `Could not load this script (${bad.status}).`;
      setFailure({
        status: bad.status,
        code: typeof body.error === 'string' ? body.error : 'LOAD_FAILED',
        message,
        retryable: true,
      });
      setPhase('error');
      // Thrown as well as rendered. The panel covers the case where this IS the
      // whole operation; the throw covers every caller that had more to do
      // afterwards and would otherwise have carried on.
      throw new LoadFailed(message, true);
    }
    const [detail, list] = await Promise.all([detailResponse.json(), listResponse.json()]);
    setScript(detail);
    setScenes(list.scenes ?? []);
    setSelectedId(list.scenes?.[0]?.id ?? null);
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
      await loadScript(script.id);
      setMerging(null);
    } catch (error) {
      setMergeError(error instanceof Error ? error.message : String(error));
    } finally {
      setMergeBusy(false);
    }
  }, [script, merging, scenes, loadScript]);

  /**
   * Append an operation and read the breakdown back.
   *
   * The refusal string is the API's own. Writing a friendlier one here would
   * be a second explanation of a rule this code does not implement, free to
   * drift from the one that actually refused.
   */
  const runOperation = useCallback(async (payload: Record<string, unknown>): Promise<boolean> => {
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
  }, [script, loadScript]);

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
    void fetch(`/api/scripts/${script.id}/operations/preview?afterSceneId=${encodeURIComponent(anchor)}`)
      .then((r) => r.json())
      .then((body) => { if (live) setAddPreview(body); })
      .catch(() => { if (live) setAddPreview(null); });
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
    void fetch(`/api/scripts/${script.id}/analyse?scope=${analyseScope}`)
      .then((r) => r.json())
      .then((body) => { if (live && typeof body?.scenes === 'number') setEstimate(body); })
      .catch(() => { if (live) setEstimate(null); });
    return () => { live = false; };
  }, [script, scenes, analyseScope]);

  const loadBudget = useCallback(async (scriptId: string) => {
    /*
     * A FAILED FETCH IS NOT A FINDING ABOUT THE RATE CARD.
     *
     * This used to be `.catch(() => null)` into `setBudget(null)`, and null is
     * also "no data yet" — so the panel vanished, which on screen says "this
     * script has no wardrobe". CANNOT ESTIMATE is a state this codebase chose
     * deliberately over rendering zero, three separate times; nothing on the
     * page can be believed if a dropped request can reach any of its states.
     */
    try {
      const response = await fetch(`/api/scripts/${scriptId}/budget`);
      if (!response.ok) { setBudgetState('failed'); setBudget(null); return; }
      const body = await response.json() as unknown;
      if (typeof (body as { budget?: unknown }).budget !== 'object') {
        setBudgetState('failed');
        setBudget(null);
        return;
      }
      setBudget(body as BudgetResponse);
      setBudgetState('loaded');
    } catch {
      setBudgetState('failed');
      setBudget(null);
    }
  }, []);

  useEffect(() => {
    if (script === null) { setBudget(null); return; }
    void loadBudget(script.id);
  }, [script, scenes, loadBudget]);

  /**
   * Emit a costume boundary operation, then quote what re-asking would cost.
   *
   * The looks are NOT re-asked automatically. A split changes which costumes
   * exist, so their outfits are stale — but spending on that without being
   * asked is the thing the analyse gate exists to prevent, and a split is
   * exactly when somebody is experimenting.
   */
  const costumeBoundary = useCallback(async (
    kind: 'costume_split' | 'costume_join', character: string, sceneId: string,
  ) => {
    if (script === null) return;
    setOpBusy(true);
    setAddError(null);
    try {
      const response = await fetch(`/api/scripts/${script.id}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, character, sceneId }),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAddError(typeof out.message === 'string' ? out.message
          : typeof out.error === 'string' ? out.error : `refused (${response.status})`);
        return;
      }
      const fresh = await fetch(`/api/scripts/${script.id}/budget`).then((r) => r.json());
      setBudget(fresh);
      // Which costumes now have no outfit? Those are what a re-ask would cover.
      const stale = (fresh?.costumes ?? [])
        .filter((c: CostumeView) => c.lookStatus === null)
        .map((c: CostumeView) => c.id);
      if (stale.length === 0) { setLookQuote(null); return; }
      const estimate = await fetch(
        `/api/scripts/${script.id}/looks?costumes=${encodeURIComponent(stale.join(','))}`,
      ).then((r) => r.json());
      setLookQuote(typeof estimate?.costumes === 'number' ? { keys: stale, estimate } : null);
    } catch (error) {
      setAddError(error instanceof Error ? error.message : String(error));
    } finally {
      setOpBusy(false);
    }
  }, [script]);

  const runLooksFor = useCallback(async (keys: string[]) => {
    if (script === null) return;
    setOpBusy(true);
    try {
      const response = await fetch(
        `/api/scripts/${script.id}/looks?costumes=${encodeURIComponent(keys.join(','))}`,
        { method: 'POST' },
      );
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAddError(typeof out.message === 'string' ? out.message
          : typeof out.error === 'string' ? out.error : `refused (${response.status})`);
        return;
      }
      setLookQuote(null);
      // Through loadBudget, which knows the difference between "no budget" and
      // "the budget did not load". This used to store whatever came back,
      // including an error body, as if it were a budget.
      await loadBudget(script.id);
    } finally {
      setOpBusy(false);
    }
  }, [script, loadBudget]);

  const analyse = useCallback(async (scope: 'missing' | 'all' | 'scene', sceneKey?: string) => {
    if (script === null) return;
    setAnalysing(true);
    setAnalyseError(null);
    try {
      const url = `/api/scripts/${script.id}/analyse?scope=${scope}`
        + (sceneKey === undefined ? '' : `&scene=${encodeURIComponent(sceneKey)}`);
      const response = await fetch(url, { method: 'POST' });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAnalyseError(
          typeof out.detail === 'string' ? out.detail
            : typeof out.error === 'string' ? out.error
              : `analysis refused (${response.status})`,
        );
        return;
      }
      await loadScript(script.id);
    } catch (error) {
      setAnalyseError(error instanceof Error ? error.message : String(error));
    } finally {
      setAnalysing(false);
    }
  }, [script, loadScript]);

  /** Switching drafts. The old one is not touched — it is still there to return to. */
  const pickDraft = useCallback((scriptId: string) => {
    // `ready` is set only on the success path; a throw skips it, and the
    // failure panel loadScript raised is what remains on screen.
    void loadScript(scriptId)
      .then(() => { setPhase('ready'); })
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

  return (
    /*
      `data-phase` EXISTS FOR THE TEST SUITE, and it earns its place.

      When `scene-count` does not appear, every state looks the same from
      outside: "element(s) not found". That is what made the e2e intermittent
      unreadable for weeks — a crashed page, an error panel, an un-hydrated page
      and a slow parse all produce the identical failure message, and the suite
      cannot tell you which it met. Publishing the state machine costs one
      attribute and turns the next failure into a sentence.
    */
    <div
      className="studio"
      data-hydrated={hydrated ? 'true' : 'false'}
      data-phase={phase}
    >
      <section className="generator" data-testid="generator">
        {phase === 'uploading' || phase === 'parsing' ? (
          <div className="generator__progress" aria-hidden="true" />
        ) : null}
        <div className="generator__title">
          <span aria-hidden="true">✨</span>
          <span>{COPY.generatorTitle}</span>
        </div>
        <p className="generator__subtitle">{COPY.generatorSubtitle}</p>

        <div className="generator__box">
          <textarea
            className="generator__textarea"
            placeholder={COPY.promptPlaceholder}
            data-testid="prompt"
            readOnly
            /* Read-only on purpose: prompt-to-scenes is not built. An enabled
               box that silently does nothing is the same over-claim as a mood
               badge with no analysis behind it. */
          />
          <div className="generator__actions">
            <button
              type="button"
              className="button button--ghost"
              data-testid="attach"
              onClick={() => fileInput.current?.click()}
            >
              📄 {COPY.attach}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.fdx,.fountain,.txt"
              hidden
              data-testid="file-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file !== undefined) onFile(file);
              }}
            />
            <span className="generator__hint">.fdx gives an exact breakdown · PDF, Fountain, text also read</span>
          </div>
        </div>
      </section>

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
            AI is involved. Final Draft (.fdx) gives an exact breakdown; a text-layer PDF,
            Fountain or plain text all work.
          </p>
        </section>
      ) : null}

      {phase === 'ready' && script !== null ? (
        <>
          <DraftPicker drafts={drafts} currentId={script.id} onPick={pickDraft} />

          {/* Before the profile strip and the scenes: a breakdown that predates
              the current parser is a fact about everything below it. */}
          {script.stale ? (
            <StaleBanner
              scriptId={script.id}
              parserVersion={script.parserVersion}
              currentParserVersion={script.currentParserVersion}
              onReparsed={() => {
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

          <ProfileStrip
            noSceneNumbers={scenes.length > 0 && !showNumbers}
            profile={script.parseProfile}
            sceneCount={script.sceneCount}
            pageCount={script.pageCount}
            sourceFormat={script.sourceFormat}
            onOverride={() => {
              /* Re-parse with a forced style is not built — PATCH /reparse is
                 spec only. Surfaced as unavailable rather than silently doing
                 nothing. */
            }}
          />

          <div className="sheet-bar">
            <span className="sheet-bar__label">{COPY.contactSheet}</span>
            {/* Read from the LOADED SCENES. The header strip's count comes
                from the script row — two different sources that must always
                agree. When they disagreed, the contact sheet was showing every
                draft in the project at once. */}
            {/* THE COUNT IS HONEST ABOUT WHAT IT IS COUNTING.
                "112 scenes" after you added one is a claim about the script
                that the script does not support. The added ones are counted
                separately, in the same breath. */}
            <span className="sheet-bar__count" data-testid="scene-count">
              {scenes.length - addedCount} scenes
              {addedCount > 0 ? (
                <span className="sheet-bar__added" data-testid="scene-count-added">
                  {' '}+ {addedCount} added by you
                </span>
              ) : null}
            </span>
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
                  onClick={() => { setMergeError(null); setMerging([]); }}
                >
                  Merge Scenes
                </button>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  data-testid="add-start"
                  disabled={selected === null}
                  title={selected === null ? 'Select the scene it follows first' : undefined}
                  onClick={() => { setAddError(null); setAdding({ slug: '', body: '' }); }}
                >
                  + Add Scene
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
                <span className="add-form__title">
                  New scene after {selected.displayNumber ?? selected.slug}
                </span>
                {/* THE NUMBER IT WILL GET, before committing. This is the part
                    a user checks, and checking it afterwards means undoing. */}
                <span className="add-form__number" data-testid="add-preview-number">
                  {addPreview === null
                    ? 'numbering…'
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

          {/* THE ANALYZE GATE. Parse, then review and edit, THEN ask for the
              model. What it will cover and what it will cost are on screen
              before the button can be pressed. */}
          <AnalyzeBar
            estimate={estimate}
            scope={analyseScope}
            onScope={setAnalyseScope}
            busy={analysing}
            error={analyseError}
            approved={approvedCount}
            total={scenes.length}
            onRun={() => { void analyse(analyseScope); }}
          />

          <MetadataStrip scenes={scenes} />

          <WarningStrip warnings={script.warnings} />

          <SceneStrip
            scenes={scenes}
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
          />

          {/*
            THE WARDROBE. Read-only, and it says so on its own header.

            THREE STATES. `failed` is not `null`: a panel that simply vanishes
            says "this script has no wardrobe", which is a claim, and a dropped
            request must not be able to make one.
          */}
          {budgetState === 'failed' ? (
            <section className="panel panel--error" data-testid="budget-unavailable">
              <div className="panel__eyebrow">WARDROBE</div>
              <h2 className="panel__headline">The wardrobe could not be loaded</h2>
              <p className="panel__detail">
                This is a failed request, not a finding about the production. Nothing here is
                cached or guessed — reload the page. If it keeps failing, the API is not
                reachable from this browser.
              </p>
              <button
                type="button"
                className="button button--ghost"
                data-testid="budget-retry"
                onClick={() => { if (script !== null) void loadBudget(script.id); }}
              >
                Try again
              </button>
            </section>
          ) : null}

          {budgetState === 'loaded' && budget !== null ? (
            <BudgetPanel
              data={budget}
              busy={opBusy}
              onEnterRates={() => setRatesOpen(true)}
              onSplit={(costume, sceneKey) => {
                void costumeBoundary('costume_split', costume.character, sceneKey);
              }}
              onJoin={(costume) => {
                // Joining means "this scene no longer starts a costume", so the
                // boundary named is this costume's FIRST scene.
                const first = costume.sceneKeys[0];
                if (first !== undefined) {
                  void costumeBoundary('costume_join', costume.character, first);
                }
              }}
              quote={lookQuote}
              onRunLooks={() => { if (lookQuote !== null) void runLooksFor(lookQuote.keys); }}
              onDismissQuote={() => setLookQuote(null)}
            />
          ) : null}
          {ratesOpen && script !== null ? (
            <RateCardForm
              current={budget?.rateCard ?? null}
              onClose={() => setRatesOpen(false)}
              onSaved={() => { setRatesOpen(false); void loadBudget(script.id); }}
            />
          ) : null}

          <div ref={panelRef}>
            {selected !== null ? (
              <ScenePanel
                scene={selected}
                previous={previous}
                hasSceneNumbers={showNumbers}
                onSelectText={setSelection}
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
                      busy={tagBusy || opBusy}
                      onAccept={() => { void acceptPropagation(); }}
                      onDismiss={() => setTagOffer(null)}
                    />
                  </>
                )}
              />
            ) : null}
          </div>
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
  const withMeta = scenes.filter((s) => s.metadata !== null);
  if (scenes.length === 0) return null;
  if (withMeta.length === 0) {
    return (
      <div className="meta-strip" data-testid="metadata-strip" data-state="none">
        <span>No costume metadata generated for this draft.</span>
      </div>
    );
  }
  const first = withMeta[0]!.metadata!;
  const providers = [...new Set(withMeta.map((s) => s.metadata!.provider))];
  const prompts = [...new Set(withMeta.map((s) => s.metadata!.promptVersion))];
  const parsers = [...new Set(withMeta.map((s) => s.metadata!.parserVersion ?? 'unknown'))];
  const cost = withMeta.reduce<number | null>((sum, s) => {
    const c = s.metadata!.costUsd;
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
 * The analyze gate.
 *
 * ── WHY THE COST IS ALWAYS SHOWN, EVEN AT A CENT ──
 *
 * A figure that appears only above some threshold teaches a reader that no
 * figure means free. It does not: it means nobody looked. So the projection is
 * rendered whenever there is one, at four decimal places, and `null` is
 * rendered as UNKNOWN rather than as zero — the same rule the spend ledger and
 * `--max-cost` follow.
 *
 * ── AND WHY `missing` IS THE DEFAULT ──
 *
 * After a merge or an add, the affected scenes have no metadata. Regenerating
 * all 112 briefs to pick up two is money nobody agreed to spend, so the narrow
 * scope is the default and the wide one has to be chosen.
 */
function AnalyzeBar({
  estimate, scope, onScope, busy, error, approved, total, onRun,
}: {
  estimate: AnalysisEstimate | null;
  scope: 'missing' | 'all';
  onScope: (s: 'missing' | 'all') => void;
  busy: boolean;
  error: string | null;
  approved: number;
  total: number;
  onRun: () => void;
}): React.ReactElement | null {
  if (estimate === null) return null;
  const generated = estimate.totalScenes - estimate.missingScenes;
  const nothingToDo = estimate.scenes === 0;

  return (
    <div className="analyze-bar" data-testid="analyze-bar">
      <div className="analyze-bar__state">
        <span className="analyze-bar__generated" data-testid="analyze-generated">
          {generated} of {estimate.totalScenes} analysed
        </span>
        {/* A director working 112 scenes needs to see what is left at a glance. */}
        <span className="analyze-bar__approved" data-testid="analyze-approved">
          {approved} of {total} approved
        </span>
      </div>

      <div className="analyze-bar__scope">
        <label>
          <input
            type="radio"
            name="analyse-scope"
            checked={scope === 'missing'}
            onChange={() => onScope('missing')}
            data-testid="scope-missing"
          />
          {' '}not yet analysed ({estimate.missingScenes})
        </label>
        <label>
          <input
            type="radio"
            name="analyse-scope"
            checked={scope === 'all'}
            onChange={() => onScope('all')}
            data-testid="scope-all"
          />
          {' '}everything again ({estimate.totalScenes})
        </label>
      </div>

      <div className="analyze-bar__cost" data-testid="analyze-cost">
        <b>{estimate.scenes}</b> scene{estimate.scenes === 1 ? '' : 's'}
        {' · '}
        {estimate.isFake ? (
          /* A fake run spends nothing AND produces nothing worth reading.
             $0.0000 alone would read as "the model is free". */
          <span className="analyze-bar__fake" data-testid="analyze-fake">
            FAKE provider — no spend, and nothing written by a model
          </span>
        ) : estimate.costUsd === null ? (
          <span title="No price on file for this model">cost UNKNOWN</span>
        ) : (
          <>est. <b>${estimate.costUsd.toFixed(4)}</b></>
        )}
        <span className="analyze-bar__model"> {estimate.provider}/{estimate.model}</span>
      </div>

      <button
        type="button"
        className="button button--sm"
        data-testid="analyze-run"
        disabled={busy || nothingToDo}
        title={nothingToDo ? 'Every scene in this breakdown already has metadata' : undefined}
        onClick={onRun}
      >
        {busy ? 'Analysing…' : 'Analyze'}
      </button>

      {error !== null ? (
        <p className="sheet-bar__merge-error" data-testid="analyze-error" role="alert">{error}</p>
      ) : null}
    </div>
  );
}
