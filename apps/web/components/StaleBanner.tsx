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
            sentence would recommend a downgrade. lib/parser-version-order.ts. */}
        {order === 'newer' ? (
          <p className="stale-banner__line">
            This breakdown was made with parser <b data-testid="stale-from">{parserVersion}</b>,
            a later version than the one this site runs now,{' '}
            <b data-testid="stale-to">{currentParserVersion}</b>. Re-parsing would read the
            file with the earlier parser and replace the breakdown, so it can undo fixes made
            since. Nothing needs uploading again.
          </p>
        ) : order === 'older' ? (
          <p className="stale-banner__line">
            This breakdown was made with parser <b data-testid="stale-from">{parserVersion}</b>;
            the current one is <b data-testid="stale-to">{currentParserVersion}</b>. Scene
            boundaries may have improved since — re-parsing reads the file we already have and
            replaces the breakdown. Nothing needs uploading again.
          </p>
        ) : (
          <p className="stale-banner__line">
            This breakdown was made with parser <b data-testid="stale-from">{parserVersion}</b>;
            the current one is <b data-testid="stale-to">{currentParserVersion}</b>. Re-parsing
            reads the file we already have with the current parser and replaces the breakdown.
            Nothing needs uploading again.
          </p>
        )}
        {previewState === 'failed' ? (
          <p className="stale-banner__error" data-testid="preview-failed">
            The preview could not be loaded. That is a failed request, not a statement that
            nothing would change — do not read it as a green light.
          </p>
        ) : null}

        {preview !== null ? (
          <div className="stale-banner__preview" data-testid="reparse-preview">
            <p>
              <b data-testid="preview-scenes">
                {preview.sceneCountNow} scenes → {preview.sceneCountAfter}
              </b>
              {' · '}parser {preview.parserVersionNow} → {preview.parserVersionAfter}
            </p>
            <ul>
              <li>
                {preview.matched.byFingerprint} matched exactly,{' '}
                {preview.matched.bySlug} by heading,{' '}
                {preview.matched.byPosition} by position only,{' '}
                {preview.matched.unmatched} new
              </li>
              <li data-testid="preview-dropped">
                <b>{preview.dropped}</b> existing scene{preview.dropped === 1 ? '' : 's'} would
                have no counterpart
              </li>
              <li>
                {preview.approvalsCarried} approval
                {preview.approvalsCarried === 1 ? '' : 's'} carried forward
              </li>
              {/*
                WHAT ELSE IS ATTACHED. The re-parse that lost 500 analyses
                reported only operation conflicts — correctly, and it was read
                as covering everything.
              */}
              <li data-testid="preview-attached">
                also attached: {preview.attached.operations} edits,{' '}
                {preview.attached.analyses} analyses, {preview.attached.tags} tags,{' '}
                {preview.attached.looks} costume looks
              </li>
              {preview.analysesLosingTheirScene > 0 ? (
                <li className="stale-banner__warn" data-testid="preview-orphaned">
                  ⚠ <b>{preview.analysesLosingTheirScene}</b> paid{' '}
                  analys{preview.analysesLosingTheirScene === 1 ? 'is' : 'es'} would lose the
                  scene they describe. The rows survive — nothing deletes them — but they stop
                  matching anything and become invisible.
                </li>
              ) : null}
            </ul>
            <p className="stale-banner__note">Nothing has been written. This is a preview.</p>
          </div>
        ) : null}

        {state === 'failed' && detail !== null ? (
          <p className="stale-banner__error" data-testid="stale-error">
            {detail} The existing breakdown is untouched.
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
              setDetail(typeof body.message === 'string' ? body.message : 'The re-parse failed.');
              setState('failed');
            })
            .catch(() => {
              setDetail('The re-parse could not be started.');
              setState('failed');
            });
        }}
      >
        {state === 'running' ? 'Re-parsing…' : 'Re-parse with the current parser'}
      </button>
    </div>
  );
}
