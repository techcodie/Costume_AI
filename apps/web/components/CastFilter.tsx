/**
 * "WHICH SCENES IS SHE IN?" — Scene Studio's contact sheet, narrowed to one
 * character.
 *
 * The question a costume director asks of a breakdown more than any other is
 * one person's: every scene they are in, so their changes can be planned. The
 * contact sheet answered it only by reading every card. This narrows the
 * sheet to the scenes where the character has a cue and marks their lines in
 * the panel, and it links to their whole script on its own page.
 *
 * The cast and the counts are the parser's (lib/character-script.ts). The
 * count beside a name is SCENES, because that is what the filter changes; and
 * the summary repeats what this list cannot contain — a scene where they
 * appear without speaking — so a narrowed sheet never passes for complete.
 *
 * The script's own scene count above the sheet is NOT changed by a filter.
 * "5 scenes" is a fact about the script; "2 of 5" is a fact about the view,
 * and the two are said in two places so neither can be mistaken for the other.
 */
'use client';

import type { ScriptCharacter } from '../lib/character-script';

/** Chips before the rest go in a list. Six names fit a laptop row without wrapping twice. */
const CHIPS = 6;

export function CastFilter({
  characters, selectedKey, missingKey, shown, total, scriptId, disabled, onChoose,
}: {
  /** The draft's cast, most scenes first. */
  characters: readonly ScriptCharacter[];
  /** The character the sheet is narrowed to, or null for everyone. */
  selectedKey: string | null;
  /** A name asked for (from the URL) that this draft does not have, or null. */
  missingKey: string | null;
  /** Scenes on the sheet now, and the script's scenes. */
  shown: number;
  total: number;
  scriptId: string;
  /** While merging, the whole list must be on screen — adjacency is a property of all of it. */
  disabled: boolean;
  onChoose: (key: string | null) => void;
}): React.ReactElement | null {
  if (characters.length === 0) return null;
  const chips = characters.slice(0, CHIPS);
  const rest = characters.slice(CHIPS);
  const selected = selectedKey === null ? null : characters.find((c) => c.key === selectedKey) ?? null;
  const inRest = selected !== null && rest.some((c) => c.key === selected.key);
  const scriptsHref = `/scene/character?script=${encodeURIComponent(scriptId)}`;

  return (
    <div className="scene-cast" data-testid="cast-filter" data-selected={selected?.key ?? ''}>
      <span className="scene-cast__label" id="scene-cast-label">Scenes for</span>
      <div className="scene-cast__chips" role="group" aria-labelledby="scene-cast-label">
        <button
          type="button"
          className={`scene-cast__chip${selected === null ? ' is-on' : ''}`}
          aria-pressed={selected === null}
          data-testid="cast-filter-all"
          disabled={disabled}
          onClick={() => onChoose(null)}
        >
          Everyone
        </button>
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`scene-cast__chip${c.key === selected?.key ? ' is-on' : ''}`}
            aria-pressed={c.key === selected?.key}
            data-testid="cast-filter-chip"
            data-key={c.key}
            disabled={disabled}
            title={`${c.sceneIds.length} scene${c.sceneIds.length === 1 ? '' : 's'} · ${c.lines} line${c.lines === 1 ? '' : 's'}`}
            onClick={() => onChoose(c.key)}
          >
            {/* The name gives way, never the count: a 60-character cue is cut
                with "…" and its number of scenes stays on the chip. */}
            <span className="scene-cast__name">{c.name}</span>
            <span className="scene-cast__n">{c.sceneIds.length}</span>
          </button>
        ))}
        {rest.length > 0 ? (
          <select
            className={`scene-cast__more${inRest ? ' is-on' : ''}`}
            data-testid="cast-filter-more"
            aria-label="Everyone else in this draft"
            disabled={disabled}
            value={inRest && selected !== null ? selected.key : ''}
            onChange={(e) => onChoose(e.target.value === '' ? null : e.target.value)}
          >
            <option value="">{`+ ${rest.length} more`}</option>
            {rest.map((c) => (
              <option key={c.key} value={c.key}>
                {`${c.name} (${c.sceneIds.length})`}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {selected !== null ? (
        <span className="scene-cast__summary" data-testid="cast-filter-summary" role="status">
          <b>{shown}</b> of {total} scenes — the ones {selected.name} speaks in. A scene where
          they appear without a line is not detected.
          {' '}
          <a
            className="link"
            data-testid="cast-filter-script"
            href={`${scriptsHref}&character=${encodeURIComponent(selected.key)}`}
          >
            Read {selected.name}&rsquo;s script →
          </a>
        </span>
      ) : missingKey !== null ? (
        <span className="scene-cast__summary" data-testid="cast-filter-missing" role="status">
          Nobody called {missingKey} speaks in this draft, so every scene is shown.
        </span>
      ) : (
        <a className="link scene-cast__scripts" data-testid="to-character-scripts" href={scriptsHref}>
          Character scripts →
        </a>
      )}
    </div>
  );
}
