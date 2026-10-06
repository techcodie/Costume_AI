/**
 * ══ THE THEME SWITCH ══
 *
 * techcodie asked for "more fun and funky" and then said: *"if we got it good
 * we can continue with that only."* That clause is why this control exists. The
 * deliverable is a COMPARISON, not a restyle, and a comparison needs both
 * options reachable on real screens with real data — without editing a file.
 *
 * ── WHAT IT DOES NOT DO ──
 *
 * It does not claim anything about the themes and it does not persuade. Two
 * names, one pressed. A control that said "Classic" and "Modern" would be
 * arguing for an answer; this is the comparison techcodie makes, not one this
 * session makes for him.
 *
 * ── WHY THE ATTRIBUTE AND NOT A CONTEXT ──
 *
 * The whole theme is custom properties under `:root[data-theme="funky"]`, so
 * ONE attribute on `<html>` switches every screen at once and no component is
 * aware of which theme is active. A React context would have meant threading a
 * provider through 67 components to achieve what the cascade already does, and
 * every component that read it would become theme-aware — which is the thing a
 * token system exists to prevent.
 *
 * The cost of that choice is honest and worth stating: anything applying colour
 * as an INLINE STYLE from a TypeScript constant is out of the cascade's reach.
 * `MOOD` is exactly that, in three components, so the mood palette is the one
 * part of this theme that could not be switched. See
 * `docs/theme-2026-10-07.md`.
 *
 * ── PERSISTENCE, AND THE FLASH IT WOULD OTHERWISE CAUSE ──
 *
 * The choice is remembered in `localStorage`. Reading it HERE would be too
 * late: the server renders without it, the browser paints the default, and then
 * this component mounts and swaps — a visible flash of the wrong theme on every
 * navigation. So the attribute is set by a blocking inline script in
 * `layout.tsx` before first paint, and this component only writes.
 *
 * It therefore renders from `document` on mount rather than from a prop, and
 * renders nothing until mounted. Showing "paper" as pressed while the document
 * is actually `funky` would be a control lying about the state it controls.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { DEFAULT_THEME, THEMES, THEME_STORAGE_KEY, type ThemeName } from '../lib/tokens';

function readTheme(): ThemeName {
  const found = document.documentElement.getAttribute('data-theme');
  return THEMES.includes(found as ThemeName) ? (found as ThemeName) : DEFAULT_THEME;
}

export function ThemeSwitch(): React.ReactElement | null {
  /* `null` until mounted. See the header: a control that renders a guess about
     its own state is worse than one that renders nothing for a frame. */
  const [theme, setTheme] = useState<ThemeName | null>(null);

  useEffect(() => { setTheme(readTheme()); }, []);

  const choose = useCallback((next: ThemeName) => {
    const root = document.documentElement;
    /*
     * THE DEFAULT REMOVES THE ATTRIBUTE RATHER THAN SETTING IT.
     *
     * `data-theme="paper"` and no attribute at all must mean the same thing,
     * because the default styles live on bare `:root`. Setting an explicit
     * "paper" would work today and quietly stop working the moment anybody
     * writes a `:root[data-theme]` rule meaning "a theme is active".
     */
    if (next === DEFAULT_THEME) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', next);

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* Private browsing, or storage disabled. The switch still works for this
         session; it just will not be remembered. Silently degrading is right
         here — a warning about a preference nobody lost is noise. */
    }
    setTheme(next);
  }, []);

  if (theme === null) return null;

  return (
    <div className="themeswitch" data-testid="theme-switch">
      <span className="themeswitch__label">THEME</span>
      <span className="themeswitch__set" role="group" aria-label="Theme">
        {THEMES.map((name) => (
          <button
            key={name}
            type="button"
            className={`themeswitch__opt${theme === name ? ' is-active' : ''}`}
            data-testid={`theme-${name}`}
            aria-pressed={theme === name}
            onClick={() => choose(name)}
          >
            {name}
          </button>
        ))}
      </span>
    </div>
  );
}
