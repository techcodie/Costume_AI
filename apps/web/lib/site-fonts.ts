/**
 * WEBSITE FONTS (sir's 7 December file, Resources → Website fonts): the
 * site's house faces, his catalogue of alternatives, and a replacement that
 * changes the whole site for the person who picks it.
 *
 * His page keeps the replacements in the browser (`localStorage`) and applies
 * them by overriding the faces' custom properties and every stylesheet rule
 * that names the face outright. This does the same: a preference of this
 * browser, like the theme (lib/themes.ts), not a change for every visitor.
 *
 * His "Used fonts" tab counts sizes and occurrences measured on his own
 * prototype. Those counts are not this site's, so they are not shown; the
 * tab names each house face, what it is used for and what replaces it.
 */

/** A house face of the site, and the custom properties that carry it (his `VARS`, plus the app's own tokens). */
export interface HouseFace {
  face: string;
  /** His `WHERE`: what the face is used for. */
  where: string;
  /** His `SYS` line, where he wrote one. */
  note: string;
  vars: readonly string[];
  generic: 'sans-serif' | 'serif' | 'monospace';
}

export const HOUSE_FACES: readonly HouseFace[] = [
  { face: 'Inter', where: 'body text, buttons, forms', note: 'The clean everyday text of the whole site.', vars: ['--sv-fb', '--font-sans'], generic: 'sans-serif' },
  { face: 'JetBrains Mono', where: 'menus and small labels', note: 'Used in uppercase for navigation and tiny captions.', vars: ['--sv-fm', '--font-mono'], generic: 'monospace' },
  { face: 'Instrument Serif', where: 'titles and headlines', note: 'The editorial voice for page titles and section headings.', vars: ['--sv-sf'], generic: 'serif' },
  { face: 'Antonio', where: 'brand, sidebar names, big numbers', note: 'Tall condensed capitals for the brand and the big figures.', vars: ['--sv-fd'], generic: 'sans-serif' },
];

export interface FontCategory { name: string; text: string; generic: 'sans-serif' | 'serif' | 'cursive'; fonts: readonly (readonly [string, string])[] }

/** His `AV`: the alternatives, by category, each with his one-line character. */
export const FONT_CATEGORIES: readonly FontCategory[] = [
  {
    name: 'Corporate and clean', text: 'Clear, trustworthy sans-serifs for body text and buttons (like Inter and Manrope).', generic: 'sans-serif',
    fonts: [['Manrope', 'Crisp and slightly wide'], ['Plus Jakarta Sans', 'Modern, friendly geometric'], ['DM Sans', 'Calm, low-contrast geometric'], ['Work Sans', 'Sturdy and neutral'],
      ['IBM Plex Sans', 'Engineered and serious'], ['Poppins', 'Round geometric, very popular'], ['Montserrat', 'Urban and confident'], ['Outfit', 'Clean and contemporary'],
      ['Sora', 'Tech-forward, open'], ['Lexend', 'Extra readable'], ['Figtree', 'Friendly and neat'], ['Albert Sans', 'Quiet and refined'], ['Nunito Sans', 'Soft rounded corners'],
      ['Source Sans 3', 'Plain and professional'], ['Rubik', 'Slightly rounded, warm']],
  },
  {
    name: 'Editorial, typewriter, period and luxury', text: 'Titles with a magazine voice, plus typewriter, old-world and luxury looks (like Instrument Serif).', generic: 'serif',
    fonts: [['Playfair Display', 'High-contrast, couture'], ['Cormorant Garamond', 'Delicate and luxurious'], ['DM Serif Display', 'Bold, poster-like'], ['Fraunces', 'Soft and characterful'],
      ['Libre Baskerville', 'Classic book feel'], ['Special Elite', 'Typewriter, worn script pages'], ['Courier Prime', 'Typewriter, screenplay standard'],
      ['Old Standard TT', 'Period, 19th-century print'], ['IM Fell English', 'Period, antique printing'], ['EB Garamond', 'Period, Renaissance book'], ['Cinzel', 'Luxury, Roman capitals'],
      ['Bodoni Moda', 'Luxury, fashion-magazine'], ['Marcellus', 'Luxury, flared and calm'], ['Italiana', 'Luxury, thin and elegant'], ['Abril Fatface', 'Luxury, heavy fashion display']],
  },
  {
    name: 'Handwriting and cursive', text: 'Personal touches: taglines, signatures, sketch notes (like Caveat).', generic: 'cursive',
    fonts: [['Caveat', 'Quick sketchbook note'], ['Dancing Script', 'Flowing script'], ['Pacifico', 'Retro brush'], ['Kalam', 'Neat marker pen'], ['Great Vibes', 'Formal calligraphy'],
      ['Satisfy', 'Casual signature'], ['Sacramento', 'Thin monoline script'], ['Allura', 'Elegant invitation script'], ['Courgette', 'Friendly cursive'], ['Patrick Hand', 'Neat everyday handwriting'],
      ['Indie Flower', 'Playful and loose'], ['Shadows Into Light', 'Light pen sketch'], ['Gloria Hallelujah', 'Bouncy marker'], ['Reenie Beanie', 'Scribbled note'], ['Homemade Apple', 'Natural pen on paper']],
  },
  {
    name: 'Condensed display and mono', text: 'Strong caps and technical labels (like Antonio, JetBrains Mono, Space Mono and Fira Code).', generic: 'sans-serif',
    fonts: [['Space Mono', 'Quirky monospace'], ['Fira Code', 'Clean coding mono'], ['IBM Plex Mono', 'Engineered mono'], ['Roboto Mono', 'Neutral, familiar mono'], ['DM Mono', 'Soft, light mono'],
      ['Source Code Pro', 'Clear, tidy mono'], ['Inconsolata', 'Slim, classic mono'], ['Oswald', 'Condensed caps, closest to Antonio'], ['Bebas Neue', 'Tall poster capitals'],
      ['Barlow Condensed', 'Compact and neat'], ['Anton', 'Heavy condensed headline'], ['Fjalla One', 'Compact and strong'], ['Teko', 'Sporty and narrow'], ['Archivo Narrow', 'Narrow and readable'],
      ['Saira Condensed', 'Techy condensed']],
  },
];

/** His `MONO`: the monospaced alternatives, whose fallback is monospace whatever their category. */
const MONO = new Set(['Space Mono', 'Fira Code', 'Special Elite', 'Courier Prime', 'IBM Plex Mono', 'Roboto Mono', 'DM Mono', 'Source Code Pro', 'Inconsolata']);
/** His `SW`: faces Google Fonts serves in one weight only, asked for without a weight range. */
const SINGLE_WEIGHT = new Set(['Pacifico', 'Bebas Neue', 'Great Vibes', 'DM Serif Display', 'Satisfy', 'Sacramento', 'Allura', 'Courgette', 'Patrick Hand', 'Indie Flower',
  'Shadows Into Light', 'Gloria Hallelujah', 'Reenie Beanie', 'Homemade Apple', 'Special Elite', 'IM Fell English', 'Marcellus', 'Italiana', 'Abril Fatface', 'DM Mono', 'Anton', 'Fjalla One']);

export const FONT_COUNT = FONT_CATEGORIES.reduce((n, c) => n + c.fonts.length, 0);
const ALTERNATIVES = new Set(FONT_CATEGORIES.flatMap((c) => c.fonts.map(([f]) => f)));

/** His `GEN`: the generic family a face falls back to. */
export function genericOf(font: string): string {
  if (MONO.has(font)) return 'monospace';
  return FONT_CATEGORIES.find((c) => c.fonts.some(([f]) => f === font))?.generic ?? 'sans-serif';
}

/** His `FAMF`: the font-family value for a face. */
export function familyOf(font: string): string {
  return `'${font}',${genericOf(font)}`;
}

/** His `loadF` address: the face's stylesheet on Google Fonts (allowed by lib/csp.ts). */
export function fontHref(font: string): string {
  return `https://fonts.googleapis.com/css2?family=${font.replace(/ /g, '+')}${SINGLE_WEIGHT.has(font) ? '' : ':wght@400;700'}&display=swap`;
}

export const FONT_STORAGE_KEY = 'costume-font-replacements';

/** Replacements by house face. Only a house face and a catalogue font are kept: anything else in storage is dropped. */
export type FontReplacements = Readonly<Record<string, string>>;

export function parseReplacements(raw: string | null): FontReplacements {
  if (raw === null || raw === '') return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [face, font] of Object.entries(value as Record<string, unknown>)) {
    if (HOUSE_FACES.some((h) => h.face === face) && typeof font === 'string' && ALTERNATIVES.has(font)) out[face] = font;
  }
  return out;
}

/** His `setRep`: picking the face already chosen takes it back off. */
export function toggleReplacement(current: FontReplacements, face: string, font: string): FontReplacements {
  const next: Record<string, string> = { ...current };
  if (next[face] === font) delete next[face];
  else next[face] = font;
  return next;
}

const STYLE_ID = 'font-replacements';

/**
 * His `apply`: each replaced face's custom properties are overridden, and every
 * rule of the page's stylesheets that names the face outright is overridden
 * too (many of his rules write 'Instrument Serif' rather than a variable).
 */
export function applyReplacements(rep: FontReplacements): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (style === null) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  const out: string[] = [];
  for (const [face, font] of Object.entries(rep)) {
    const house = HOUSE_FACES.find((h) => h.face === face);
    if (house === undefined) continue;
    const id = `font-${font.replace(/\W/g, '')}`;
    if (document.getElementById(id) === null) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = fontHref(font);
      document.head.appendChild(link);
    }
    const family = familyOf(font);
    out.push(`:root,.sv-root,.sv-root *{${house.vars.map((v) => `${v}:${family}!important`).join(';')}}`);
    const named = new RegExp(face.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const walk = (rules: CSSRuleList): void => {
      for (const r of Array.from(rules)) {
        if (r instanceof CSSStyleRule) {
          if (named.test(r.style.fontFamily)) out.push(`${r.selectorText}{font-family:${family}!important}`);
        } else if ('cssRules' in r) {
          walk((r as CSSGroupingRule).cssRules);
        }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      if (sheet.ownerNode === style) continue;
      try { walk(sheet.cssRules); } catch { /* a cross-origin sheet (Google Fonts) cannot be read, and names no house face */ }
    }
    out.push(`[style*="${face}"]{font-family:${family}!important}`);
  }
  style.textContent = out.join('\n');
}

export function readReplacements(): FontReplacements {
  try { return parseReplacements(window.localStorage.getItem(FONT_STORAGE_KEY)); } catch { return {}; }
}

export function saveReplacements(rep: FontReplacements): void {
  try {
    if (Object.keys(rep).length === 0) window.localStorage.removeItem(FONT_STORAGE_KEY);
    else window.localStorage.setItem(FONT_STORAGE_KEY, JSON.stringify(rep));
  } catch { /* storage refused (a private window): the change still shows until the page is left */ }
}
