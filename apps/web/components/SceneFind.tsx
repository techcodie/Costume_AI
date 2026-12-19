'use client';

/**
 * SIR'S "FIND A SCENE OR CHARACTER" BOX, from the head of his Scene Studio
 * carousel (2 and 10 December 2026).
 *
 * It narrows the strip to the scenes whose label, heading or speaking cast
 * holds the words typed (lib/scene-frame.ts `sceneMatches`). Like the cast
 * filter it is a VIEW: the scenes themselves, the counts, the story day and
 * merging all still read the whole script, and merging clears it.
 */
import React from 'react';

export function SceneFind({ value, onChange, matched, disabled }: {
  value: string;
  onChange: (value: string) => void;
  /** How many scenes on the sheet answer the find. Said only once something is typed. */
  matched: number;
  disabled: boolean;
}): React.ReactElement {
  const typed = value.trim();
  return (
    <div className="ss-find" data-testid="scene-find">
      {/* Labelled by id, not by wrapping: a label around a text box folds what
          is typed into the box's name, and the name is "Find". */}
      <label className="ss-find-label" htmlFor="scene-find-input">Find</label>
      <input
        id="scene-find-input"
        type="search"
        className="ss-find-input"
        data-testid="scene-find-input"
        value={value}
        placeholder="Find a scene or character"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && value !== '') { e.preventDefault(); onChange(''); } }}
      />
      <span className="ss-find-result" role="status" data-testid="scene-find-result">
        {typed === '' ? '' : matched === 0
          ? `No scene matches “${typed}”`
          : `${matched} ${matched === 1 ? 'scene matches' : 'scenes match'}`}
      </span>
      {typed === '' ? null : (
        <button
          type="button"
          className="button button--ghost button--sm"
          data-testid="scene-find-clear"
          onClick={() => onChange('')}
        >
          Clear
        </button>
      )}
    </div>
  );
}
