/**
 * "This breakdown predates the current parser." Offer to redo it.
 *
 * `parser_version` is stored precisely so this is answerable, and until this
 * existed nothing asked. A parser fix took an 85-page script from 1 scene to
 * 112; the stored breakdown kept its 1, the de-duplication rule correctly
 * refused to make a second script row on re-upload, and the user had no way to
 * reach the fix at all.
 */
'use client';

import { useState } from 'react';

import { parserVersionOrder } from '../lib/parser-version-order';

interface ReparsePreview {
  parserVersionNow: string; parserVersionAfter: string;
  sceneCountNow: number; sceneCountAfter: number;
  matched: { byFingerprint: number; bySlug: number; byPosition: number; unmatched: number };
  dropped: number; approvalsCarried: number;
  attached: { operations: number; analyses: number; tags: number; looks: number };
  analysesLosingTheirScene: number;
  recordsLosingTheirScene: { table: string; rows: number }[];
  operationsLosingTheirScene: { seq: number; pointsAt: string; named: string; says: string }[];
}

const count = (n: number, one: string, many: string): React.ReactElement => <><b>{n}</b> {n === 1 ? one : many}</>;

/**
 * What a re-parse would detach: saved work first, then every edit by name, because which ones is what a person
 * decides on. Renders nothing when nothing would be lost.
 */
export function WhatWouldBeLost({ preview }: {
  preview: Pick<ReparsePreview, 'analysesLosingTheirScene' | 'recordsLosingTheirScene' | 'operationsLosingTheirScene'>;
}): React.ReactElement | null {
  const analyses = preview.analysesLosingTheirScene;
  const edits = preview.operationsLosingTheirScene;
  const rowsIn = (table: string): number => preview.recordsLosingTheirScene.find((r) => r.table === table)?.rows ?? 0;
  const outfits = rowsIn('costume_looks');
  const garments = rowsIn('garment_choices');
  // Any table this screen has no word for still counts: a new one must not go unsaid.
  const others = preview.recordsLosingTheirScene
    .filter((r) => !['scene_analyses', 'costume_looks', 'garment_choices'].includes(r.table))
    .reduce((sum, r) => sum + r.rows, 0);
  if (analyses + outfits + garments + others + edits.length === 0) return null;
  return (
    <div data-testid="preview-losses">
      <p className="stale-banner__warn">⚠ Reading the script again would disconnect this saved work. It is not deleted, but it would no longer show on any scene or costume:</p>
      <ul>
        {analyses > 0 ? <li data-testid="preview-orphaned">{count(analyses, 'paid analysis', 'paid analyses')}</li> : null}
        {outfits > 0 ? <li data-testid="preview-lost-outfits">{count(outfits, 'outfit description', 'outfit descriptions')}</li> : null}
        {garments > 0 ? <li data-testid="preview-lost-garments">{count(garments, 'garment choice', 'garment choices')}</li> : null}
        {others > 0 ? <li data-testid="preview-lost-others">{count(others, 'other saved record', 'other saved records')}</li> : null}
        {edits.length > 0 ? (
          <li data-testid="preview-lost-edits">
            <details>
              <summary>{count(edits.length, 'edit', 'edits')}, listed here</summary>
              <ul>
                {/* An edit that kept only the scene's internal key has no name a person would know. */}
                {edits.map((e) => <li key={e.seq}>{e.named === e.pointsAt ? '' : `${e.named}: `}{e.says}</li>)}
              </ul>
            </details>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

export function StaleBanner({
  scriptId, parserVersion, currentParserVersion, onReparsed,
}: {
  scriptId: string;
  parserVersion: string;
  currentParserVersion: string;
  onReparsed: () => void;
}): React.ReactElement {
  const [state, setState] = useState<'idle' | 'running' | 'failed'>('idle');
  const [detail, setDetail] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReparsePreview | null>(null);
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const order = parserVersionOrder(parserVersion, currentParserVersion);

  /**
   * SHOW THE DIFF BEFORE THE BUTTON.
   *
   * A re-parse deletes every scene row and replaces the breakdown. It was the
   * only destructive action in the product with no preview, and it is the one
   * that lost 196 scenes of paid model output while a correct `conflicts: 0`
   * sat beside it. The preview shares `matchScenes` with the real thing and
   * writes nothing.
   */
  const look = async (): Promise<void> => {
    setPreviewState('loading');
    try {
      const response = await fetch(`/api/scripts/${scriptId}/reparse/preview`);
      if (!response.ok) { setPreviewState('failed'); return; }
      setPreview(await response.json() as ReparsePreview);
      setPreviewState('idle');
    } catch {
      setPreviewState('failed');
    }
  };

  return (
    <div className="stale-banner" data-testid="stale-banner" data-order={order} role="status">
      <span className="stale-banner__mark" aria-hidden="true">↻</span>
      <div className="stale-banner__body">
        {/* WHICH WAY THE VERSIONS DIFFER decides what may be said about them.
            "May have improved" is true only when the running parser is the
            later one; after a rollback it is the earlier one, and the same
            sentence would recommend a downgrade. lib/parser-version-order.ts.
            Each says, in plain words, WHAT HAPPENED and then WHAT YOU CAN DO:
            the versions stay, but as the detail, not as the message. */}
        {order === 'newer' ? (
          <>
            <p className="stale-banner__line">
              This breakdown was made by a newer version of our script reader
              (<b data-testid="stale-from">{parserVersion}</b>) than the one this site runs now
              (<b data-testid="stale-to">{currentParserVersion}</b>). Reading the script again now would
              use the older reader, and it can undo fixes made since.
            </p>
            <p className="stale-banner__line stale-banner__next">
              You can keep working with this breakdown as it is. To compare first, press
              “What would change?”.
            </p>
          </>
        ) : order === 'older' ? (
          <>
            <p className="stale-banner__line">
              This breakdown was made by an older version of our script reader
              (<b data-testid="stale-from">{parserVersion}</b>; this site now runs{' '}
              <b data-testid="stale-to">{currentParserVersion}</b>). The way it finds scenes may have
              improved since, so reading the script again could give a more accurate breakdown.
            </p>
            <p className="stale-banner__line stale-banner__next">
              Press “What would change?” to see the difference first. “Read the script again” uses the
              file you already uploaded and replaces this breakdown: there is nothing to upload.
            </p>
          </>
        ) : (
          <>
            <p className="stale-banner__line">
              This breakdown was made by a different version of our script reader
              (<b data-testid="stale-from">{parserVersion}</b>) from the one this site runs now
              (<b data-testid="stale-to">{currentParserVersion}</b>).
            </p>
            <p className="stale-banner__line stale-banner__next">
              Press “What would change?” to see the difference first. “Read the script again” uses the
              file you already uploaded and replaces this breakdown with one from the current version:
              there is nothing to upload.
            </p>
          </>
        )}
        {previewState === 'failed' ? (
          <p className="stale-banner__error" data-testid="preview-failed">
            We could not load what would change, so we cannot say yet whether anything would.
            Nothing has been changed. Press “What would change?” to try again.
          </p>
        ) : null}

        {preview !== null ? (
          <div className="stale-banner__preview" data-testid="reparse-preview">
            <p>
              <b data-testid="preview-scenes">
                {preview.sceneCountNow} scenes → {preview.sceneCountAfter}
              </b>
              {' · '}version {preview.parserVersionNow} → {preview.parserVersionAfter}
            </p>
            <ul>
              <li>
                {preview.matched.byFingerprint} found unchanged,{' '}
                {preview.matched.bySlug} matched by their heading,{' '}
                {preview.matched.byPosition} matched only by where they fall in the script,{' '}
                {preview.matched.unmatched} new
              </li>
              <li data-testid="preview-dropped">
                <b>{preview.dropped}</b> scene{preview.dropped === 1 ? '' : 's'} in this breakdown would
                have no match in the new one
              </li>
              <li>
                {preview.approvalsCarried} approval
                {preview.approvalsCarried === 1 ? '' : 's'} kept
              </li>
              {/*
                WHAT ELSE IS ATTACHED. The re-parse that lost 500 analyses
                reported only operation conflicts — correctly, and it was read
                as covering everything.
              */}
              <li data-testid="preview-attached">
                also linked to these scenes: {preview.attached.operations} edits,{' '}
                {preview.attached.analyses} analyses, {preview.attached.tags} tags,{' '}
                {preview.attached.looks} costume looks
              </li>
            </ul>
            <WhatWouldBeLost preview={preview} />
            <p className="stale-banner__note">This is only a preview: nothing has changed yet.</p>
          </div>
        ) : null}

        {state === 'failed' && detail !== null ? (
          <p className="stale-banner__error" data-testid="stale-error">
            {detail} Your breakdown has not changed.
          </p>
        ) : null}
      </div>
      {/* THE PREVIEW COMES FIRST, and it is a separate press. Loading it
          automatically would parse the file every time this banner renders,
          which is real work on a page nobody asked to preview from. */}
      {preview === null ? (
        <button
          type="button"
          className="button button--ghost"
          data-testid="reparse-preview-button"
          disabled={previewState === 'loading' || state === 'running'}
          onClick={() => { void look(); }}
        >
          {previewState === 'loading' ? 'Checking…' : 'What would change?'}
        </button>
      ) : null}
      <button
        type="button"
        className="button"
        data-testid="reparse"
        disabled={state === 'running'}
        onClick={() => {
          setState('running');
          setDetail(null);
          void fetch(`/api/scripts/${scriptId}/reparse`, { method: 'POST' })
            .then(async (r) => {
              if (r.ok) { onReparsed(); setState('idle'); return; }
              const body = await r.json().catch(() => ({}));
              setDetail(typeof body.message === 'string' ? body.message : 'Reading the script again did not work.');
              setState('failed');
            })
            .catch(() => {
              setDetail('Reading the script again could not be started.');
              setState('failed');
            });
        }}
      >
        {state === 'running' ? 'Reading the script…' : 'Read the script again'}
      </button>
    </div>
  );
}
