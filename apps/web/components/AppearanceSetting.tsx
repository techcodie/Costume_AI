'use client';

/**
 * Settings → Appearance: the design's Prototype look (the default) or the look
 * this product shipped with. One attribute on <html>; nothing else knows.
 */
import { useEffect, useState } from 'react';

import { THEME_STORAGE_KEY, type ThemeName } from '../lib/tokens';

export function AppearanceSetting(): React.ReactElement {
  const [theme, setTheme] = useState<ThemeName>('prototype');
  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'prototype' ? 'prototype' : 'paper');
  }, []);
  const choose = (t: ThemeName): void => {
    setTheme(t);
    if (t === 'prototype') document.documentElement.setAttribute('data-theme', 'prototype');
    else document.documentElement.removeAttribute('data-theme');
    try {
      if (t === 'paper') window.localStorage.setItem(THEME_STORAGE_KEY, 'paper');
      else window.localStorage.removeItem(THEME_STORAGE_KEY);
    } catch { /* not remembered; still applied for this page */ }
  };
  return (
    <section className="panel" data-testid="settings-appearance">
      <div className="panel__eyebrow">APPEARANCE</div>
      <fieldset className="dcreate__field">
        <legend>Look</legend>
        <label><input type="radio" name="theme" checked={theme === 'prototype'} data-testid="theme-prototype" onChange={() => choose('prototype')} /> Prototype — the approved design (default)</label>
        <label><input type="radio" name="theme" checked={theme === 'paper'} data-testid="theme-paper" onChange={() => choose('paper')} /> Paper — the original look</label>
      </fieldset>
      <p className="panel__detail panel__detail--soft">Printed sheets always use the paper look.</p>
    </section>
  );
}
