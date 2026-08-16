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
  type ApiFailure, type Scene, type Script,
} from '../lib/api';
import { ParseErrorPanel } from './ParseErrorPanel';
import { ProfileStrip, WarningStrip } from './ProfileStrip';
import { DraftPicker, type Draft } from './DraftPicker';
import { ScenePanel } from './ScenePanel';
import { StaleBanner } from './StaleBanner';
import { SceneStrip } from './SceneStrip';

type Phase = 'empty' | 'uploading' | 'parsing' | 'ready' | 'error';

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
      await loadScript(body.scriptId);
      setDrafts(await fetch('/api/drafts').then((r) => r.json()).then((d) => d.scripts ?? []));
      setPhase('ready');
    } catch (error) {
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

  /** Load one script and its own scenes. The only path that sets both. */
  const loadScript = useCallback(async (scriptId: string) => {
    const [detail, list] = await Promise.all([
      fetch(`/api/scripts/${scriptId}`).then((r) => r.json()),
      fetch(`/api/scripts/${scriptId}/scenes?limit=500`).then((r) => r.json()),
    ]);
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

  /** Switching drafts. The old one is not touched — it is still there to return to. */
  const pickDraft = useCallback((scriptId: string) => {
    void loadScript(scriptId).then(() => setPhase('ready'));
  }, [loadScript]);

  const onFile = useCallback((file: File) => {
    // One key per user action, minted HERE.
    const key = newIdempotencyKey();
    pending.current = { file, key };
    void send(file, key);
  }, [send]);

  return (
    <div className="studio" data-hydrated={hydrated ? 'true' : 'false'}>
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
                void loadScript(script.id).then(async () => {
                  setDrafts(await fetch('/api/drafts').then((r) => r.json())
                    .then((d) => d.scripts ?? []));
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
            <span className="sheet-bar__count" data-testid="scene-count">
              {scenes.length} scenes
            </span>
            <span className="sheet-bar__rule" />

            {/* MERGE MODE. The board's only edit affordance today.
                The count above is the POST-MERGE count — it is read from the
                scenes actually rendered, so it cannot disagree with them. */}
            {merging === null ? (
              <button
                type="button"
                className="button button--ghost button--sm"
                data-testid="merge-start"
                onClick={() => { setMergeError(null); setMerging([]); }}
              >
                Merge Scenes
              </button>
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

          <MetadataStrip scenes={scenes} />

          <WarningStrip warnings={script.warnings} />

          <SceneStrip
            scenes={scenes}
            selectedId={selectedId}
            onSelect={select}
            showNumbers={showNumbers}
            {...(merging === null ? {} : {
              merge: {
                isChecked: (scene: Scene) => merging.includes(scene.id),
                blockedReason: mergeBlocked,
                onToggle: toggleMerge,
              },
            })}
          />

          <div ref={panelRef}>
            {selected !== null ? (
              <ScenePanel scene={selected} previous={previous} hasSceneNumbers={showNumbers} />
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
      <span>{cost === null ? 'cost unknown' : <>cost <b>${cost.toFixed(4)}</b></>}</span>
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
