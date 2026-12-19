'use client';

/**
 * "GENERATE IMAGES FROM MY NOTES" — at the foot of each mood board (0234).
 *
 * Sir: "mood boards are still on graphics, graphics won't work for a mood board. The remarks we write on mood
 * boards must become a proper prompt automatically, with a workflow behind it that gives images."
 *
 * The words are the board's own notes, change notes and pins, made into a prompt by the API — no model writes it,
 * and "See the prompt" shows exactly what would be sent before anything is spent. One click makes 1 to 4 pictures
 * (2 unless a person chooses otherwise, as sir's own design draws), one request per picture, each in its own
 * framing; the first failure stops the click and says how many were kept and why.
 *
 * Every picture says what made it and that it is AI-generated, and that anything the notes did not state was the
 * image service's choice — or, for a SAMPLE (no model ran), that nothing in it was chosen from the notes, and the
 * help line says so before the click. Pictures are keyed by their generation id. The board's
 * mark (ReferencePictures) covers them: they are reference-only, like everything on a board.
 */
import { useCallback, useMemo, useState } from 'react';

import {
  captionFor, clickSummary, DEFAULT_PER_CLICK, failureOf, framingsFor, helpLine, isSample, keptTotalOf, kindBadge,
  madeLine, MAX_PER_CLICK, mergePictures, NO_ANSWER, notesSummary, perClickLabel, pictureNote, progressSentence, promptSummary,
  serviceLine, shownTotal,
  type ClickFailure, type GeneratedPicture, type PromptPreview,
} from '../lib/board-generations';
import { isOff, type FeatureKey } from '../lib/features';
import { FeatureOff } from './FeatureOff';
import { ServerImage } from './ServerMedia';

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json(); } catch { return {}; }
}

type Preview = { kind: 'closed' } | { kind: 'loading' } | { kind: 'read'; preview: PromptPreview } | { kind: 'error'; message: string };

export function BoardGenerations({ boardId, generated, generatedTotal, features, imageService, onGenerated }: {
  boardId: string;
  /** The board's newest generated pictures, from the board list. */
  generated: readonly GeneratedPicture[];
  /** How many it has in all, counted by the API apart from the list's cap. */
  generatedTotal: number;
  features: Partial<Record<FeatureKey, boolean>>;
  /** Whether the image service can draw, from the board list; null when the list did not say. */
  imageService: { ready: boolean; fake: boolean; message: string | null } | null;
  /** Re-read the board list once a click has finished. */
  onGenerated: () => void;
}): React.ReactElement {
  const [perClick, setPerClick] = useState(DEFAULT_PER_CLICK);
  const [running, setRunning] = useState<{ drawing: number; total: number } | null>(null);
  const [result, setResult] = useState<{ summary: string; failure: ClickFailure | null } | null>(null);
  const [fresh, setFresh] = useState<GeneratedPicture[]>([]);
  /** The board's count in the newest kept picture's answer: it knows about this visit's pictures before the list does. */
  const [keptTotal, setKeptTotal] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview>({ kind: 'closed' });

  const off: 'aiImages' | 'aiBoardImages' | null = isOff(features, 'aiImages') ? 'aiImages' : isOff(features, 'aiBoardImages') ? 'aiBoardImages' : null;
  /** No image service on the server: said before anybody clicks, and the prompt can still be read. */
  const notSetUp = imageService !== null && !imageService.ready;
  const pictures = useMemo(() => mergePictures(fresh, generated), [fresh, generated]);
  const total = shownTotal(generatedTotal, fresh, generated, keptTotal);

  const togglePreview = useCallback(async () => {
    if (preview.kind !== 'closed') { setPreview({ kind: 'closed' }); return; }
    setPreview({ kind: 'loading' });
    const r = await fetch(`/api/moodboards/${boardId}/generations/prompt?framing=whole`, { cache: 'no-store' }).catch(() => null);
    if (r === null) { setPreview({ kind: 'error', message: 'The prompt could not be read. Check the connection and try again.' }); return; }
    const body = await readJson(r);
    if (!r.ok) { setPreview({ kind: 'error', message: failureOf(r.status, body).kind === 'off' ? 'This is turned off for now.' : `The prompt could not be read (the server answered ${r.status}).` }); return; }
    setPreview({ kind: 'read', preview: body as PromptPreview });
  }, [boardId, preview.kind]);

  const generate = useCallback(async () => {
    const framings = framingsFor(perClick);
    setResult(null);
    let kept = 0;
    let failure: ClickFailure | null = null;
    let unanswered = false;
    for (const [i, framing] of framings.entries()) {
      setRunning({ drawing: i + 1, total: framings.length });
      const r = await fetch(`/api/moodboards/${boardId}/generations`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ framing }),
      }).catch(() => null);
      if (r === null) { failure = { kind: 'unknown', message: NO_ANSWER }; unanswered = true; break; }
      const body = await readJson(r);
      if (r.status !== 201) {
        failure = failureOf(r.status, body);
        if (failure.kind === 'unknown') unanswered = true;
        break;
      }
      const picture = (body as { generation?: GeneratedPicture }).generation;
      if (picture === undefined) { failure = { kind: 'failed', message: 'The server answered without the picture it kept.' }; break; }
      kept += 1;
      setFresh((now) => [picture, ...now]);
      const counted = keptTotalOf(body);
      if (counted !== null) setKeptTotal((now) => Math.max(now ?? 0, counted));
    }
    setRunning(null);
    setResult({ summary: clickSummary(kept, framings.length, failure), failure });
    if (kept > 0 || unanswered) onGenerated();
  }, [boardId, perClick, onGenerated]);

  return (
    <section className="moodboards__gen" data-testid="board-generations" data-board={boardId} aria-label="Pictures from your notes">
      <h3 className="moodboards__gen-title">Pictures from your notes</h3>
      <p className="moodboards__gen-help">
        Your notes, change notes and pins on this board become the prompt — no model writes it.{' '}
        <span data-testid="board-generate-help">{helpLine(imageService?.fake === true)}</span>
      </p>

      {off !== null ? <FeatureOff feature={off} /> : (
        <div className="moodboards__gen-controls">
          {notSetUp ? (
            <p className="moodboards__gen-status is-problem" role="note" data-testid="board-generate-not-set-up">
              {imageService?.message ?? 'Image generation is not set up for this studio yet.'} The prompt can still be read.
            </p>
          ) : (
            <>
              <label className="field moodboards__gen-count">
                <span className="field__label">Pictures per click</span>
                <select
                  className="field__input"
                  data-testid="board-generate-count"
                  value={perClick}
                  disabled={running !== null}
                  onChange={(e) => setPerClick(Number(e.target.value))}
                >
                  {Array.from({ length: MAX_PER_CLICK }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{perClickLabel(n)}</option>)}
                </select>
              </label>
              <button
                type="button"
                className="button"
                data-testid="board-generate"
                disabled={running !== null}
                aria-busy={running !== null}
                onClick={() => { void generate(); }}
              >
                Generate images from my notes
              </button>
            </>
          )}
          <button
            type="button"
            className="button button--ghost"
            data-testid="board-generate-see-prompt"
            aria-expanded={preview.kind !== 'closed'}
            onClick={() => { void togglePreview(); }}
          >
            {preview.kind === 'closed' ? 'See the prompt' : 'Hide the prompt'}
          </button>
        </div>
      )}

      {running !== null ? (
        <p className="moodboards__gen-status" role="status" data-testid="board-generate-status" data-state="running">
          {progressSentence(running.drawing, running.total)}
        </p>
      ) : result !== null ? (
        <p
          className={`moodboards__gen-status${result.failure === null ? '' : ' is-problem'}`}
          role={result.failure === null ? 'status' : 'alert'}
          data-testid="board-generate-status"
          data-state={result.failure === null ? 'done' : result.failure.kind}
        >
          {result.summary}
        </p>
      ) : null}

      {preview.kind === 'loading' ? <p className="moodboards__gen-status" role="status">Reading the prompt…</p> : null}
      {preview.kind === 'error' ? <p className="moodboards__gen-status is-problem" role="alert">{preview.message}</p> : null}
      {preview.kind === 'read' ? (
        <div className="moodboards__gen-prompt" data-testid="board-generate-prompt">
          {preview.preview.prompt === null ? <p>{preview.preview.message}</p> : (
            <>
              <p className="moodboards__gen-summary" data-testid="board-generate-prompt-summary">{promptSummary(preview.preview)}</p>
              <pre className="moodboards__gen-words">{preview.preview.prompt}</pre>
              <p className="moodboards__gen-note">
                This is the first picture&apos;s prompt (whole costume); each further picture of a click changes only the framing sentence.
              </p>
            </>
          )}
          <p className="moodboards__gen-note" data-testid="board-generate-service">{serviceLine(preview.preview.imageService)}</p>
        </div>
      ) : null}

      {pictures.length > 0 ? (
        <>
          <p className="moodboards__gen-count-line" data-testid="board-generated-count">
            From your notes ({total}){pictures.length < total ? ` · the newest ${pictures.length} shown` : ''}
          </p>
          <div className="moodboards__gen-grid">
            {pictures.map((p) => {
              const caption = captionFor(p);
              return (
                <figure key={p.generationId} className="moodboards__gen-figure" data-testid="board-generated" data-generation={p.generationId} data-model={p.model} data-framing={p.framing}>
                  <ServerImage fileId={p.fileId} alt={caption} className="moodboards__gen-img" />
                  <figcaption className="moodboards__gen-caption">
                    <span data-testid="board-generated-caption">
                      <span className={`moodboards__gen-badge${isSample(p) ? ' is-sample' : ''}`} data-testid="board-generated-kind">{kindBadge(p)}</span>
                      {' · '}{madeLine(p)}
                    </span>
                    <span className="moodboards__gen-note" data-testid="board-generated-note">{pictureNote(p)}</span>
                    <span className="moodboards__gen-note">{notesSummary(p)}</span>
                    <details className="moodboards__gen-details">
                      <summary>The exact prompt sent</summary>
                      <pre className="moodboards__gen-words">{p.prompt}</pre>
                    </details>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}
