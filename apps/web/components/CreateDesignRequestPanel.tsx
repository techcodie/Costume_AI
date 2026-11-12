/**
 * Create a Design Request from a reference and its pins. Moved here from
 * MoodboardsWorkspace.tsx unchanged so the Customize studio can offer it too.
 */
'use client';

import { useState } from 'react';

import type { Moodboard, MoodboardImage } from '../lib/api';

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

/**
 * STRUCTURED, EDITABLE, AND NOTHING IS GENERATED YET. Seeds `requestedChanges`
 * from the checked annotations' own comments — a starting point the
 * designer edits, never saved verbatim without being seen. A costume board
 * already names a real costume (`scriptId` + `costumeKey`), so targeting it
 * needs no picker; a merchandise target is refined afterward on the
 * request's own page rather than fetching every collection here.
 */
export function CreateDesignRequestPanel({ board, image, onCreated, onCancel }: {
  board: Moodboard;
  image: MoodboardImage;
  onCreated: (id: string) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [checked, setChecked] = useState<Set<string>>(new Set(image.annotations.map((a) => a.id)));
  const [changes, setChanges] = useState(
    () => image.annotations.map((a) => `${a.label}: ${a.comment}`).join('\n'),
  );
  const [targetCostume, setTargetCostume] = useState(board.subjectKind === 'costume');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string): void => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const create = async (): Promise<void> => {
    setError(null);
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        moodboardImageId: image.id,
        annotationIds: [...checked],
        requestedChanges: changes,
      };
      if (targetCostume && board.subjectKind === 'costume') {
        payload['targetKind'] = 'costume';
        payload['targetScriptId'] = board.scriptId;
        payload['targetCostumeKey'] = board.costumeKey;
      }
      const response = await fetch('/api/design-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setError(typeof body['error'] === 'string' ? body['error'] : 'Could not create the design request.');
        return;
      }
      onCreated(body['id'] as string);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="moodboards__design-request-form" data-testid="moodboards-design-request-form">
      {image.annotations.length > 0 ? (
        <fieldset className="field">
          <legend className="field__label">Include annotations</legend>
          {image.annotations.map((a, i) => (
            <label key={a.id} className="moodboards__design-request-checkbox">
              <input
                type="checkbox"
                checked={checked.has(a.id)}
                onChange={() => toggle(a.id)}
              />
              {i + 1}. {a.label} — {a.comment}
            </label>
          ))}
        </fieldset>
      ) : null}
      <label className="field">
        <span className="field__label">Requested changes</span>
        <textarea
          className="field__input"
          data-testid="moodboards-design-request-changes"
          value={changes}
          maxLength={4000}
          onChange={(e) => setChanges(e.target.value)}
        />
      </label>
      {board.subjectKind === 'costume' ? (
        <label className="moodboards__design-request-checkbox">
          <input type="checkbox" checked={targetCostume} onChange={(e) => setTargetCostume(e.target.checked)} />
          Target this costume ({board.costumeKey})
        </label>
      ) : null}
      {error !== null ? <p className="field__problem" role="alert">{error}</p> : null}
      <div className="moodboards__annotation-form-actions">
        <button
          type="button"
          className="button"
          data-testid="moodboards-design-request-submit"
          disabled={creating}
          onClick={() => void create()}
        >
          {creating ? 'Creating…' : 'Create Design Request'}
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
