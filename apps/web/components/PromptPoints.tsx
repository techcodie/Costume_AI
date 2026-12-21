'use client';

/**
 * A PICTURE'S PROMPT, POINT BY POINT — sir, 20 December 2026: "When the AI gives its suggestion for an image — say
 * it has 3 points — and the user wants to change one of them, the user changes that point and then the image is
 * generated." Used by both picture flows: a mood board's notes (BoardGenerations) and a garment's costume record
 * (the Look studio's garments and the costume page's garment picture).
 *
 * Each point: where its words came from, its suggested words in a field a person may change, a mark when they have,
 * and "Back to suggested". The points come from the API, built by rule — the label says where from, never "AI".
 *
 * ROWS ARE KEYED BY THE POINT'S KEY, which the API derives from where the words came from. Never by the words: a key
 * built from the text being typed remounts the row on every keystroke and the field loses focus (the repo's identity rule).
 */
import { isChanged, pointProblem, type EditablePoint } from '../lib/prompt-points';

export function PromptPoints({
  points, drafts, pointMax, onChange, disabled, refused, idBase, label, className,
}: {
  points: readonly EditablePoint[];
  /** What a person typed, by point key. A key in here is a point being changed. */
  drafts: Readonly<Record<string, string>>;
  pointMax: number;
  /** A person's words for a point, or null to put back the suggestion. */
  onChange: (key: string, text: string | null) => void;
  disabled: boolean;
  /** The API's refusal of one point, by its key. */
  refused: { key: string; message: string } | null;
  /** A unique prefix for the fields' ids (React's useId), so two lists on one page never share one. */
  idBase: string;
  /** The list's accessible name. */
  label: string;
  className?: string;
}): React.ReactElement {
  return (
    <ol className={`prompt-points${className === undefined ? '' : ` ${className}`}`} data-testid="prompt-points" aria-label={label}>
      {points.map((point) => {
        const draft = drafts[point.key];
        const changed = isChanged(point.suggested, draft);
        const problem = pointProblem(draft, pointMax) ?? (refused?.key === point.key ? refused.message : null);
        const id = `${idBase}-${point.key}`;
        return (
          <li key={point.key} className={`prompt-points__item${changed ? ' is-changed' : ''}`} data-testid="prompt-point" data-key={point.key} data-changed={changed ? 'true' : 'false'}>
            <label className="prompt-points__label" htmlFor={id}>
              {point.label}
              {changed ? <span className="prompt-points__mark" data-testid="prompt-point-changed"> · changed by you</span> : null}
            </label>
            <textarea
              id={id}
              className="prompt-points__text"
              data-testid="prompt-point-text"
              rows={point.suggested.length > 70 ? 3 : 2}
              value={draft ?? point.suggested}
              disabled={disabled}
              aria-invalid={problem !== null}
              aria-describedby={problem === null ? undefined : `${id}-problem`}
              onChange={(e) => onChange(point.key, e.target.value)}
            />
            {problem === null ? null : (
              <p className="prompt-points__problem" id={`${id}-problem`} role="alert" data-testid="prompt-point-problem">{problem}</p>
            )}
            {draft === undefined ? null : (
              <button type="button" className="prompt-points__reset" data-testid="prompt-point-reset" disabled={disabled} onClick={() => onChange(point.key, null)}>
                Back to suggested
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
