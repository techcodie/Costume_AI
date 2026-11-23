/**
 * "APPLY CHANGES WITH AI" — the AI request tab's action.
 *
 * Every figure on it comes from `edit-estimate`: the calls, the cost of each,
 * the total, this month's spend against the limit, and the provider state.
 * Nothing is computed here that the API did not state.
 *
 * One Idempotency-Key is minted per click and reused on a retry, so a retry
 * never pays twice. The click sends one request per side, in order, which is
 * what lets the screen say "Editing front..." and then "Editing back..."
 * truthfully; the API files both under the click's one run.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { newIdempotencyKey, type MoodboardEdit, type MoodboardEditEstimate, type MoodboardImage } from '../../lib/api';
import { versionLabel, versionName } from './Versions';

type Side = 'front' | 'back';

/**
 * No image provider is configured. Said in a person's words, as the Image
 * workspace and the hairstyle generator say it (before the deploy, 23 November
 * 2026): the API's own sentence names settings and a file only an operator
 * can change, and it stays in the API's log.
 */
const NOT_SET_UP = 'AI edits are not set up for this studio yet, so no picture can be edited.';

export function formatUsd(value: number): string {
  return value < 1 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

export function AiApply({
  boardId, front, back, edits, startFrom, setStartFrom, pinSignature, onRunFinished,
}: {
  boardId: string;
  front: MoodboardImage;
  back: MoodboardImage | null;
  edits: readonly MoodboardEdit[];
  startFrom: Record<Side, string | null>;
  setStartFrom: (side: Side, editId: string | null) => void;
  /** Changes whenever a pin changes, so the estimate is re-read. */
  pinSignature: string;
  onRunFinished: () => Promise<void>;
}): React.ReactElement {
  const [estimate, setEstimate] = useState<MoodboardEditEstimate | null | 'failed'>(null);
  const [chosen, setChosen] = useState<Record<Side, boolean>>({ front: true, back: true });
  const [status, setStatus] = useState<
    | { kind: 'idle' }
    | { kind: 'running'; side: Side; single: boolean }
    | { kind: 'done'; failed: Side[]; message: string | null }
    | { kind: 'error'; message: string; retry: (() => void) | null }
  >({ kind: 'idle' });

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/moodboards/${boardId}/images/${front.id}/edit-estimate`);
      setEstimate(response.ok ? await response.json() as MoodboardEditEstimate : 'failed');
    } catch {
      setEstimate('failed');
    }
  }, [boardId, front.id]);
  useEffect(() => { void load(); }, [load, pinSignature, edits.length]);

  if (estimate === null) return <p className="studio__empty" role="status">Reading the estimate…</p>;
  if (estimate === 'failed') {
    return (
      <p className="field__problem" role="alert">
        The estimate could not be read, so nothing can be sent. <button type="button" className="button button--ghost" onClick={() => void load()}>Retry</button>
      </p>
    );
  }

  const sides: { side: Side; image: MoodboardImage; view: MoodboardEditEstimate['views'][number] | undefined }[] = back === null
    ? [{ side: 'front', image: front, view: estimate.views[0] }]
    : [
      { side: 'front', image: front, view: estimate.views.find((v) => v.view === 'front') },
      { side: 'back', image: back, view: estimate.views.find((v) => v.view === 'back') },
    ];
  const selected = sides.filter((s) => chosen[s.side] && (s.view?.pinCount ?? 0) > 0);
  const runUsd = selected.reduce<number | null>((sum, s) => (sum === null || s.view?.costPerCallUsd == null ? null : sum + s.view.costPerCallUsd), 0);
  const gifBlocked = selected.some((s) => s.view?.editable === false && startFrom[s.side] === null);
  const overLimit = runUsd !== null && estimate.limit.spentUsd + runUsd > estimate.limit.ceilingUsd;
  const reason = status.kind === 'running' ? 'An edit is running.'
    : estimate.provider.state === 'unavailable' ? NOT_SET_UP
      : selected.length === 0 ? 'Place a pin on the picture first; a side with no pins is not sent.'
        : gifBlocked ? 'That picture is a GIF. Convert it to PNG or JPEG and upload it again.'
          : runUsd === null ? `${estimate.model} has no price on file, so the spending limit cannot protect it.`
            : overLimit ? `This month's AI edit limit is reached: ${formatUsd(estimate.limit.spentUsd)} of ${formatUsd(estimate.limit.ceilingUsd)} spent.`
              : null;

  const send = async (key: string, toSend: Side[]): Promise<void> => {
    const failed: Side[] = [];
    for (const side of toSend) {
      setStatus({ kind: 'running', side, single: back === null });
      const base = startFrom[side];
      let response: Response;
      try {
        response = await fetch(`/api/moodboards/${boardId}/images/${front.id}/edits`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'idempotency-key': key },
          body: JSON.stringify({ views: [side], ...(base === null ? {} : { base: { [side]: base } }) }),
        });
      } catch {
        setStatus({ kind: 'error', message: 'The connection dropped. Retrying sends the same request and never pays twice.', retry: () => void send(key, toSend.slice(toSend.indexOf(side))) });
        await onRunFinished();
        return;
      }
      const body = await readJson(response);
      if (response.status === 201 || response.status === 200) {
        const failedViews = Array.isArray(body['failedViews']) ? body['failedViews'] as Side[] : [];
        failed.push(...failedViews);
        continue;
      }
      if (response.status === 409 && body['error'] === 'edit_in_progress') {
        setStatus({ kind: 'error', message: 'An edit of this picture is already running. Retry in a moment.', retry: () => void send(key, toSend.slice(toSend.indexOf(side))) });
        await onRunFinished();
        return;
      }
      if (response.status === 502) { failed.push(side); break; }
      const message = body['error'] === 'image_provider_unavailable' ? NOT_SET_UP
        : typeof body['detail'] === 'string' ? body['detail']
        : body['error'] === 'ceiling_reached' ? `This month's AI edit limit is reached: ${formatUsd(Number(body['spentUsd']))} of ${formatUsd(Number(body['ceilingUsd']))} spent.`
          : typeof body['error'] === 'string' ? body['error'] : `The edit failed (${response.status}).`;
      setStatus({ kind: 'error', message, retry: null });
      await onRunFinished();
      return;
    }
    const remaining = toSend.filter((s) => !failed.includes(s));
    setStatus({
      kind: 'done',
      failed,
      message: failed.length === 0 ? null
        : remaining.length === 0 ? `The ${failed.join(' and ')} did not come back. Nothing was stored for it.`
          : `${remaining.map((s) => s[0]?.toUpperCase() + s.slice(1)).join(' and ')} done, ${failed.join(' and ')} failed.`,
    });
    await onRunFinished();
  };

  const providerLine = estimate.provider.state === 'fake'
    ? 'FAKE PROVIDER — results are placeholders, not made by a model.'
    : estimate.provider.state === 'unavailable'
      ? 'Not set up for this studio yet.'
      : `Model: ${estimate.provider.model} (${estimate.size}, quality ${estimate.quality})`;

  return (
    <section className="studio__apply" data-testid="studio-apply" aria-label="Apply changes with AI">
      <h3 className="studio__pin-group-title">Apply changes with AI</h3>
      <p className="studio__panel-note" data-testid="studio-provider-state" data-state={estimate.provider.state}>{providerLine}</p>
      {sides.map(({ side, image, view }) => {
        const pins = view?.pinCount ?? 0;
        const label = back === null ? 'The picture' : side === 'front' ? 'Front' : 'Back';
        const versions = edits.filter((e) => e.imageId === image.id).sort((a, b) => a.seq - b.seq);
        return (
          <div key={side} className="studio__apply-side">
            <label className="studio__check">
              <input
                type="checkbox"
                data-testid={`studio-apply-${side}`}
                checked={pins > 0 && chosen[side]}
                disabled={pins === 0}
                onChange={(e) => setChosen((c) => ({ ...c, [side]: e.target.checked }))}
              />
              {label}{pins === 0 ? ` — No pins on the ${back === null ? 'picture' : side}` : ` — ${pins} pin${pins === 1 ? '' : 's'}`}
            </label>
            {pins > 0 ? (
              <label className="field">
                <span className="field__label">Start from</span>
                <select
                  className="field__input"
                  data-testid={`studio-start-from-${side}`}
                  value={startFrom[side] ?? ''}
                  onChange={(e) => setStartFrom(side, e.target.value === '' ? null : e.target.value)}
                >
                  <option value="">Original (v1)</option>
                  {versions.map((v) => <option key={v.id} value={v.id}>{versionName(v)} · {versionLabel(v)}</option>)}
                </select>
              </label>
            ) : null}
            {pins > 0 && view?.costPerCallUsd != null ? (
              <p className="studio__panel-note" data-testid={`studio-cost-${side}`}>
                1 call · {formatUsd(view.costPerCallUsd)} estimated
              </p>
            ) : null}
          </div>
        );
      })}
      <p className="studio__panel-note" data-testid="studio-cost-total">
        {selected.length} call{selected.length === 1 ? '' : 's'} · total {runUsd === null ? 'unknown' : formatUsd(runUsd)} estimated (input tokens estimated; see the docs)
      </p>
      <p className="studio__panel-note" data-testid="studio-spend">
        {estimate.limit.includesFakeSpend ? 'Includes FAKE PROVIDER spend - no real money. ' : ''}
        Spent this month: {formatUsd(estimate.limit.spentUsd)} of {formatUsd(estimate.limit.ceilingUsd)}
      </p>
      <button
        type="button"
        className="button"
        data-testid="studio-apply-button"
        disabled={reason !== null}
        aria-describedby={reason === null ? undefined : 'studio-apply-reason'}
        onClick={() => void send(newIdempotencyKey(), selected.map((s) => s.side))}
      >
        Apply changes with AI
      </button>
      {reason !== null ? <p className="studio__panel-note" id="studio-apply-reason" data-testid="studio-apply-reason">{reason}</p> : null}
      {status.kind === 'running' ? (
        <p className="studio__panel-note" role="status" data-testid="studio-apply-status">
          {status.single ? 'Editing the picture...' : status.side === 'front' ? 'Editing front...' : 'Editing back...'}
        </p>
      ) : null}
      {status.kind === 'done' && status.message !== null ? (
        <div className="field__problem" role="alert" data-testid="studio-apply-partial">
          <p>{status.message}</p>
          {status.failed.map((side) => (
            <button key={side} type="button" className="button button--ghost" data-testid={`studio-retry-${side}`} onClick={() => void send(newIdempotencyKey(), [side])}>
              Retry {side}
            </button>
          ))}
        </div>
      ) : null}
      {status.kind === 'done' && status.message === null ? (
        <p className="studio__panel-note" role="status" data-testid="studio-apply-status">Done. The new version is in the strip under the picture.</p>
      ) : null}
      {status.kind === 'error' ? (
        <div className="field__problem" role="alert" data-testid="studio-apply-error">
          <p>{status.message}</p>
          {status.retry !== null ? <button type="button" className="button button--ghost" onClick={status.retry}>Retry</button> : null}
        </div>
      ) : null}
    </section>
  );
}
