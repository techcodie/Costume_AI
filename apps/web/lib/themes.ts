/**
 * THE THEMES: preview36's six (layers 29–31) and Marigold, the new look
 * (Update 4, Phase 9). Prussian & Ochre is the default and carries no
 * attribute; the others are `html[data-theme="<key>"]` blocks in
 * `app/themes.css` that redefine the colour, type and corner tokens, with
 * Pastel's and Marigold's few backgrounds beside them. A theme is a per-viewer
 * preference, so it lives in this browser's storage: it is never sent to the
 * server and never shared.
 *
 * No React here, so a Playwright spec can import the list.
 *
 * ── NO FLASH ──
 *
 * The attribute is set by `THEME_BOOT` in the page's <head>, before the first
 * paint. A theme applied after hydration would show every page in the default
 * colours for a moment, which on Noir is a white flash.
 *
 * ── PRINT ──
 *
 * The theme blocks skip any page holding a `.print-sheet`: paper is printed in
 * the default colours whatever the screen is set to.
 */

export interface Theme {
  key: string;
  name: string;
  /** What the swatch says to a screen reader and in its tooltip. */
  description: string;
  /** The Google Fonts stylesheet the theme's type needs, or null when the default faces serve. */
  fonts: string | null;
}

export const THEMES: readonly Theme[] = [
  { key: 'prussian', name: 'Prussian & Ochre', description: 'Prussian blue and ochre on cream — the default', fonts: null },
  {
    key: 'studio', name: 'Studio', description: 'White, navy and red',
    fonts: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap',
  },
  {
    key: 'mist', name: 'Mist', description: 'Light grey, navy and red',
    fonts: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap',
  },
  {
    key: 'atelier', name: 'Atelier', description: 'Ivory and brown',
    fonts: 'https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600&family=Playfair+Display:wght@500;600;700&display=swap',
  },
  {
    key: 'noir', name: 'Noir', description: 'Dark',
    fonts: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&display=swap',
  },
  {
    key: 'pastel', name: 'Pastel', description: 'Pastel gradient',
    fonts: 'https://fonts.googleapis.com/css2?family=Nunito:wght@500;600;700;800&display=swap',
  },
  /* Update 4, Phase 9: the new look — modern, a little Bollywood. A theme
     first, so the teacher's look stays one click away; the default only once
     it is approved (D20). */
  {
    key: 'marigold', name: 'Marigold', description: 'Plum, marigold and rani pink on ivory — the new look',
    fonts: 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Poppins:wght@400;500;600;700&display=swap',
  },
];

export const DEFAULT_THEME = 'prussian';
export const THEME_STORAGE_KEY = 'costume-theme';
/** The sidebar folded to its icon rail on a wide screen. */
export const NAV_RAIL_STORAGE_KEY = 'costume-nav-rail';
/** Sidebar groups the viewer folded, by slug, space-separated. */
export const NAV_FOLDS_STORAGE_KEY = 'costume-nav-folds';
/**
 * His frame's side menu (components/studio/StudioShell.tsx), as the viewer last left it: 'off' when they closed it,
 * 'on' when they opened it. The boot script copies 'off' to <html data-studio-side="off"> before the first paint, and
 * app/studio-app.css folds the menu on it until React draws the frame's own class, so a menu left closed is already
 * closed when the page first shows instead of being drawn open and sliding shut once the page's code has run.
 */
export const STUDIO_SIDE_STORAGE_KEY = 'studio.side';
/**
 * Pages whose guide the viewer opened, by page key, space-separated. A guide is CLOSED unless opened (8 December
 * 2026): sir's 7 December pages carry only his head line, and the band stacked under it, with the crumbs and the
 * head, pushed a page's own work below the middle of the screen. The head line's Guide button opens it.
 */
export const GUIDES_SHOWN_STORAGE_KEY = 'costume-guides-shown';
export const THEME_FONT_LINK_ID = 'theme-fonts';

/** The pages whose guide is open, as the boot script set them on <html>. */
export function shownGuides(): Set<string> {
  const raw = document.documentElement.getAttribute('data-guides-shown') ?? '';
  return new Set(raw.split(' ').filter((s) => s !== ''));
}

/** Opens or closes one page's guide now, and remembers it where storage allows. */
export function setGuideShown(page: string, shown: boolean): void {
  const pages = shownGuides();
  if (shown) pages.add(page); else pages.delete(page);
  const value = [...pages].join(' ');
  if (value === '') document.documentElement.removeAttribute('data-guides-shown');
  else document.documentElement.setAttribute('data-guides-shown', value);
  try {
    if (value === '') window.localStorage.removeItem(GUIDES_SHOWN_STORAGE_KEY);
    else window.localStorage.setItem(GUIDES_SHOWN_STORAGE_KEY, value);
  } catch {
    /* Storage refused: open for this page view, not remembered. */
  }
  // The head line's Guide button follows a change made elsewhere (the band's Hide, the Help panel).
  window.dispatchEvent(new CustomEvent('costume-guides', { detail: { page, shown } }));
}

/** Hide (true) or bring back (false) one page's guide: the band's Hide and the Help panel's "Show this page's guide". */
export function setGuideHidden(page: string, hidden: boolean): void {
  setGuideShown(page, !hidden);
}

export function themeByKey(key: string | null | undefined): Theme | undefined {
  return THEMES.find((t) => t.key === key);
}

/**
 * Runs in <head> before the first paint: the theme, the folded rail, the
 * folded groups, the closed side menu of his frame and the hidden page guides,
 * read from this browser's storage.
 * Every read is guarded — storage can be blocked, and then the page simply
 * shows the default — and a stored value is applied only if it has the shape
 * this file writes.
 */
export const THEME_BOOT = `(function(){try{
var d=document.documentElement,ls=window.localStorage;
var fonts=${JSON.stringify(Object.fromEntries(THEMES.filter((t) => t.fonts !== null).map((t) => [t.key, t.fonts])))};
var t=ls.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
if(t&&Object.prototype.hasOwnProperty.call(fonts,t)){d.setAttribute('data-theme',t);
var l=document.createElement('link');l.rel='stylesheet';l.id=${JSON.stringify(THEME_FONT_LINK_ID)};l.href=fonts[t];document.head.appendChild(l);}
if(ls.getItem(${JSON.stringify(NAV_RAIL_STORAGE_KEY)})==='1')d.setAttribute('data-nav','rail');
var f=ls.getItem(${JSON.stringify(NAV_FOLDS_STORAGE_KEY)});if(f&&/^[a-z -]+$/.test(f))d.setAttribute('data-nav-folds',f);
if(ls.getItem(${JSON.stringify(STUDIO_SIDE_STORAGE_KEY)})==='off')d.setAttribute('data-studio-side','off');
var g=ls.getItem(${JSON.stringify(GUIDES_SHOWN_STORAGE_KEY)});if(g&&/^[a-z0-9 -]+$/.test(g))d.setAttribute('data-guides-shown',g);
}catch(e){}})();`;

/**
 * Puts back what THEME_BOOT set on <html>, wherever it is missing — the theme
 * (with its faces), the folded rail, the folded groups, the closed side menu,
 * the hidden guides.
 *
 * WHY THIS EXISTS (24 November 2026): when hydration fails, React rebuilds the
 * whole document on the client, and the rebuilt <html> carries none of the
 * attributes the boot script set before the first paint, so the viewer's theme
 * is gone for that page view. It was seen in menu-one-row's traces (React #418,
 * twice in about 45 loads, the page different only in <head>'s links). Called
 * from NavFrame's layout effect, which runs once React is up and before any
 * child reads these attributes; on every load without such a rebuild the
 * attributes are there and this changes nothing. Applied only in the shapes
 * THEME_BOOT accepts.
 */
export function restoreBootAttributes(): void {
  const d = document.documentElement;
  try {
    const ls = window.localStorage;
    const theme = themeByKey(ls.getItem(THEME_STORAGE_KEY));
    if (theme !== undefined && theme.fonts !== null && d.getAttribute('data-theme') === null) {
      d.setAttribute('data-theme', theme.key);
      if (document.getElementById(THEME_FONT_LINK_ID) === null) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.id = THEME_FONT_LINK_ID;
        link.href = theme.fonts;
        document.head.appendChild(link);
      }
    }
    if (ls.getItem(NAV_RAIL_STORAGE_KEY) === '1' && d.getAttribute('data-nav') === null) d.setAttribute('data-nav', 'rail');
    const folds = ls.getItem(NAV_FOLDS_STORAGE_KEY);
    if (folds !== null && /^[a-z -]+$/.test(folds) && d.getAttribute('data-nav-folds') === null) d.setAttribute('data-nav-folds', folds);
    if (ls.getItem(STUDIO_SIDE_STORAGE_KEY) === 'off' && d.getAttribute('data-studio-side') === null) d.setAttribute('data-studio-side', 'off');
    const guides = ls.getItem(GUIDES_SHOWN_STORAGE_KEY);
    if (guides !== null && /^[a-z0-9 -]+$/.test(guides) && d.getAttribute('data-guides-shown') === null) d.setAttribute('data-guides-shown', guides);
  } catch {
    /* Storage refused: the page shows the defaults, as the boot script would have. */
  }
}

/** Applies a theme now and remembers it; returns false when storage refused it. */
export function applyTheme(key: string): boolean {
  const theme = themeByKey(key);
  if (theme === undefined) return false;
  const root = document.documentElement;
  if (theme.key === DEFAULT_THEME) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme.key);
  document.getElementById(THEME_FONT_LINK_ID)?.remove();
  if (theme.fonts !== null) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.id = THEME_FONT_LINK_ID;
    link.href = theme.fonts;
    document.head.appendChild(link);
  }
  try {
    if (theme.key === DEFAULT_THEME) window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, theme.key);
    return true;
  } catch {
    return false;
  }
}

/** The theme the page is showing, read from the attribute the boot script set. */
export function currentTheme(): string {
  return document.documentElement.getAttribute('data-theme') ?? DEFAULT_THEME;
}
