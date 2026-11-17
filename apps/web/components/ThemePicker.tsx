'use client';

/**
 * THE THEME SWATCHES (preview36 layer 31: "theme swatches in sidebar, above
 * New Project"). Six buttons, one per theme in `lib/themes.ts`; the pressed
 * one is the theme on screen. A choice is applied at once and kept in this
 * browser only.
 *
 * Each swatch's accessible name is the theme's name and description, the
 * same words as its tooltip: the swatch itself carries no text, so the two
 * names are the only names it has, and they agree.
 *
 * Disabled until hydrated: a click before React attaches would go nowhere.
 */
import { useEffect, useState } from 'react';

import { DEFAULT_THEME, THEMES, applyTheme, currentTheme } from '../lib/themes';

export function ThemePicker(): React.ReactElement {
  /* Null until the attribute the boot script set has been read. */
  const [theme, setTheme] = useState<string | null>(null);
  useEffect(() => { setTheme(currentTheme()); }, []);

  return (
    <div className="ntheme" role="group" aria-label="Theme" data-testid="theme-picker">
      {THEMES.map((t) => {
        const on = (theme ?? DEFAULT_THEME) === t.key;
        const name = `${t.name}: ${t.description}`;
        return (
          <button
            key={t.key}
            type="button"
            className={`ntheme__swatch ntheme__swatch--${t.key}${on ? ' is-on' : ''}`}
            aria-pressed={on}
            aria-label={name}
            title={name}
            data-testid={`theme-${t.key}`}
            disabled={theme === null}
            onClick={() => {
              applyTheme(t.key);
              setTheme(t.key);
            }}
          >
            <span className="ntheme__fill" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
