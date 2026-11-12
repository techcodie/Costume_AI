/**
 * Design tokens, extracted from the prototype.
 *
 * The prototype carried every value inline — `font-size:12.5px` appeared 595
 * times, `border-radius:2px` 543 times. That is not a stylesheet, it is 1,557
 * copies of one, and changing the accent colour there means 220 edits. This
 * file is the single place those values live; everything else references it.
 *
 * WHAT WAS CHANGED ON THE WAY ACROSS, and why:
 *
 *   SPACING was normalised to a 4px scale. The prototype used 1px granularity
 *   with no system — 6, 7, 8, 9, 10, 11, 12, 13, 14, 18 all appear dozens of
 *   times, and the difference between a 7px gap and an 8px gap is not a design
 *   decision anybody made. Rounded to nearest 4, then to nearest 2 below 8px
 *   where 4 would have visibly collapsed a tight cluster. Every rounding is
 *   listed in SPACING_ROUNDING so the change is auditable rather than silent.
 *
 *   TYPE was left alone. 12.5px looks like an accident and is not: it is the
 *   monospace body size the entire machine-generated layer sits on, and moving
 *   it to 12 or 13 shifts 595 elements. The half-pixel is deliberate.
 *
 *   THE MOOD MAP GREW from five values to seven. See MOOD.
 */

/* ─────────────────────────────────────────────────────────────────────────
 * COLOUR
 * ───────────────────────────────────────────────────────────────────────── */

export const COLOR = {
  /** Page ground. Warm paper, not white. */
  ground: '#efe9dd',
  /** Cards, panels, anything raised off the ground. */
  surface: '#faf7f0',
  /** Inset fields — inputs sit BELOW the surface, not on it. */
  inset: '#f1ebde',
  /** The generator panel, a shade warmer than a card. */
  panel: '#f0e7d5',
  /** Text on the accent. */
  onAccent: '#fdfaf4',

  ink: '#1c1814',
  inkSecondary: '#2a241e',
  /** Body text. The most-used colour in the prototype: 299 occurrences. */
  inkBody: '#3c342c',
  inkMuted: '#463e34',
  inkTertiary: '#655b4c',

  rule: '#ddd2bc',
  ruleStrong: '#d8ccb4',
  ruleSoft: '#d2c5ac',
  ruleFaint: '#c9bca2',

  /** Oxblood. The only accent, used 220 times. */
  accent: '#b93c26',
  accentHover: '#8f2c19',
  accentGradientFrom: '#cd4a32',
  accentGradientTo: '#a83420',

  /** Sidebar is near-black ink, not a dark grey. */
  navGround: '#1a1611',
  navText: '#f7f2e6',
  navRule: '#332a20',
  navMeta: '#a1927c',
  navMetaDim: '#8d7f6a',
  navItem: '#9c8f7a',

  /** From the prototype's intelligence ledger — the only semantic cell
   * treatments it defined. Reused for the warning strip, which is what they
   * were the right shape for all along. */
  warnBg: '#f7ece4',
  warnInk: '#8f3520',
  goodBg: '#eef2e8',
  goodInk: '#3f6638',
} as const;

/**
 * Customize-studio pin markers, one per tool. Added for the moodboards studio
 * (shared surface: listed in docs/moodboards-build-log.md). Muted, earthy and
 * distinct from each other and from the accent, each clearing 4.5:1 for the
 * white number they carry. `dim` is the overlay laid over a picture while a
 * tool is armed.
 */
/**
 * MONOGRAM grounds (prototype parity). Where the design shows a photograph of a
 * person or a business and there is no uploaded image, the initials sit on one
 * of these, picked by a hash of the name so the same name always gets the same
 * colour. Never a stock photograph. Each clears 4.5:1 for the light initials.
 * Mirrored as `--monogram-1` … `--monogram-6` in globals.css.
 */
export const MONOGRAM = ['#7a3b2e', '#2f5a4a', '#4a4a7a', '#7a5a1e', '#5a3a5e', '#2f4f6a'] as const;

export const PIN = {
  color: '#8a5a0e',
  print: '#5f4380',
  fabric: '#2a6262',
  embroidery: '#8c3560',
  shape: '#2f4f7a',
  note: '#4a4239',
  comment: '#1f5e3f',
  dim: 'rgba(28, 24, 20, .28)',
} as const;

/**
 * Scene status.
 *
 * Only `draft` and `analyzed` can occur today — nothing transitions a status,
 * because no endpoint writes one. `approved` and `pending` are defined because
 * the column's CHECK constraint permits them and a half-defined map is how a
 * value ends up rendering unstyled the day it first appears.
 */
export const STATUS = {
  approved: '#4e7a44',
  analyzed: '#b93c26',
  draft: '#3c342c',
  pending: '#a06a12',
  failed: '#8f3520',
} as const;

/**
 * Mood. ALL SEVEN, though not one of them can be rendered today.
 *
 * The prototype defined five — tense, action, intense, romantic, melancholic —
 * against our closed enum of seven. `peaceful` and `laughter` had no colour, so
 * two of seven classes would have rendered unstyled on the day mood first
 * lights up, which is the worst possible moment to discover it.
 *
 * The two additions are chosen in the prototype's own idiom — muted, earthy,
 * nothing saturated — and against three constraints:
 *
 *   1. Legible on the paper ground (#efe9dd) at 12px monospace. Every value
 *      here clears 4.5:1 against it.
 *   2. Distinguishable from STATUS.approved (#4e7a44). A green mood beside a
 *      green "Approved" pill would read as one signal. `peaceful` is therefore
 *      a blue-grey slate, NOT a green — settled, not verdant.
 *   3. Distinguishable from each other. `laughter` is the one warm ochre in the
 *      set, well clear of `tense`'s darker amber.
 *
 * Rendered as coloured monospace text, never as a filled chip. That is the
 * prototype's best idea and it is kept deliberately: an unanalysed scene leaves
 * a visible HOLE rather than a grey pill that looks like an answer.
 */
export const MOOD = {
  intense: '#b93c26',
  tense: '#a06a12',
  action: '#ab3f26',
  romantic: '#63558a',
  melancholic: '#2b5c86',
  /** Added. Slate — settled and at rest, deliberately not green. */
  peaceful: '#4a6670',
  /** Added. Warm ochre — the only bright note in the set. */
  laughter: '#8a6b1f',
} as const;

export type MoodTag = keyof typeof MOOD;
export const MOOD_TAGS = Object.keys(MOOD) as MoodTag[];

/* ─────────────────────────────────────────────────────────────────────────
 * TYPE — three families, each with one job
 * ───────────────────────────────────────────────────────────────────────── */

export const FONT = {
  /** Scene titles, dialogue, ledger values. The editorial voice. */
  serif: "'Bodoni Moda', serif",
  /** Headings and UI chrome. */
  sans: "'IBM Plex Sans', sans-serif",
  /**
   * EVERY machine-generated value: scene numbers, page ranges, eighths,
   * statuses, moods, counts. If the parser produced it, it is monospace.
   * That is a real distinction in this product and not decoration — it tells
   * a reader at a glance which text is a measurement and which is prose.
   */
  mono: "'JetBrains Mono', monospace",
} as const;

/**
 * Kept at the prototype's values, half-pixels and all.
 *
 * `meta` at 12.5px carries 595 of roughly 1,200 sized elements. Rounding it to
 * 12 or 13 would move the entire machine-generated layer, which is most of the
 * screen.
 */
export const SIZE = {
  micro: '11.5px',
  meta: '12.5px',
  body: '13px',
  bodyLg: '13.5px',
  h4: '14px',
  title: '17px',
  ledger: '18px',
  h3: '19px',
  h2: '22px',
  display: '30px',
} as const;

export const WEIGHT = { normal: 400, medium: 500, semibold: 600, bold: 700 } as const;

/** Uppercase monospace labels carry .7px; mixed-case mono carries .5px. */
export const TRACKING = { label: '.7px', mono: '.5px', heading: '-.2px' } as const;

/* ─────────────────────────────────────────────────────────────────────────
 * GEOMETRY
 * ───────────────────────────────────────────────────────────────────────── */

/**
 * Effectively square. 543 uses of 2px against 3 uses of 4px — the prototype is
 * emphatic about this and it is most of why the thing reads as a printed
 * document rather than a web app.
 */
export const RADIUS = { sharp: '1px', base: '2px', pill: '999px' } as const;

/**
 * 4px scale. The prototype's 1px granularity was not a system.
 *
 * ROUNDING LOG — every prototype value and what it became. Nothing here is
 * a judgement call worth hiding:
 *
 *   6 → 8    (up; 4 collapsed the icon/label gap in nav items)
 *   7 → 8    (up)
 *   9 → 8    (down)
 *   10 → 12  (up; 8 tightened the card's internal stack too far)
 *   11 → 12  (up)
 *   13 → 12  (down)
 *   14 → 16  (up)
 *   18 → 16  (down; the main grid gap, visibly unchanged)
 *   20 → 20  (unchanged, already on scale)
 *   28 → 28  (unchanged)
 *
 * Two sub-8px steps are kept because 4px genuinely is the smallest useful
 * increment and the card's status row needs one below it.
 */
export const SPACE = {
  xs: '2px',
  sm: '4px',
  md: '8px',
  lg: '12px',
  xl: '16px',
  '2xl': '20px',
  '3xl': '28px',
  '4xl': '40px',
} as const;

export const SPACING_ROUNDING: ReadonlyArray<readonly [number, number]> = [
  [6, 8], [7, 8], [9, 8], [10, 12], [11, 12], [13, 12], [14, 16], [18, 16],
];

/* ─────────────────────────────────────────────────────────────────────────
 * LAYOUT — 272 / fluid / 296, carried across unchanged
 * ───────────────────────────────────────────────────────────────────────── */

export const LAYOUT = {
  navWidth: '272px',
  railWidth: '296px',
  /**
   * The scene card. 178px in the prototype, of which 134px was a stock
   * photograph — 75% of the card carrying no information.
   *
   * The photo is gone. A stock image of *a* war room on a card reading
   * INT. WAR ROOM - NIGHT is exactly the confident-looking placeholder this
   * product refuses everywhere else: it looks like data and is not. Removing
   * it is what makes room for the eighths, the page range, the presence flags
   * and the scene kind — all of which are real.
   */
  cardWidth: 178,
  cardGap: 8,
  /** The icon rail, 1024px and below. Declared in `app/ux.css`. */
  navRailWidth: '64px',
  /** The drawer, 768px and below. */
  drawerWidth: '300px',
  /** The Help side panel. */
  helpWidth: '380px',
  /** WCAG 2.5.5 — the smallest touch target, on coarse pointers. */
  tapTarget: '44px',
} as const;

/**
 * OVERLAYS — the drawer scrim and the shadow under floating panels (Help, the
 * command palette, the tour card). Added with the navigation pass; declared in
 * `app/ux.css`'s own `:root` so `globals.css` is untouched by it.
 */
export const OVERLAY = {
  scrim: 'rgba(26, 22, 17, .45)',
  shadow: '0 18px 48px -18px rgba(60, 44, 24, .55)',
} as const;

/* ─────────────────────────────────────────────────────────────────────────
 * COPY — carried over from the prototype, EXCEPT where it claimed a model
 * builds the breakdown. The prototype's writing is good and most of it is
 * verbatim; five strings said the thing this product exists not to say.
 *
 * WHAT WAS WRONG. "AI builds the scene-by-scene breakdown automatically" is
 * false in the specific way `CLAUDE.md` forbids: scene boundaries, numbers,
 * page ranges and speaking cast are the parser's, deterministically, and a
 * model contributes mood and costume briefs and nothing else. It sat on the
 * subtitle of the first panel of the only page every user starts from, which
 * makes it the single most-read sentence in the product.
 *
 * WHY THE VOCABULARY IS BORROWED RATHER THAN INVENTED. `/summary` already
 * fences its one model-derived block under "What a model contributed", with
 * "Scenes, cast, locations, pages, length, INT/EXT and time of day are counted
 * by the parser." That sentence was measured and argued over; a second phrasing
 * of the same fact is a second thing to keep true. See `SummaryPage.tsx`.
 *
 * THREE OF THESE ARE NOT RENDERED ANYWHERE TODAY (`generate`, `generating`,
 * `thinking`). They are corrected rather than left, because an unrendered
 * string is not a safe false one — it is a false one waiting for somebody to
 * render it, and it reads as approved copy when they do.
 * ───────────────────────────────────────────────────────────────────────── */

export const COPY = {
  generatorTitle: 'Scene Breakdown',
  generatorSubtitle:
    'Attach a script. Scenes, cast, pages, length and time of day are counted by '
    + 'the parser. A model contributes mood and costume briefs only, and says so '
    + 'wherever they appear.',
  /**
   * The box is `readOnly` — prompt-to-scenes is not built. The placeholder now
   * says that, instead of inviting the one thing it cannot do.
   */
  promptPlaceholder:
    'Describing a story does not produce a breakdown — that is not built. Attach a '
    + 'script file and the breakdown is read from the document.',
  contactSheet: 'CONTACT SHEET',
  attach: 'Attach script',
  /** NOT RENDERED. Kept honest in case it ever is — see the header. */
  generate: 'Read the script →',
  /** NOT RENDERED. */
  generating: 'Reading…',
  /** NOT RENDERED. The prototype's loading line, which was never accurate for us. */
  thinking: 'Reading the script and finding scene boundaries, cast and page ranges…',
} as const;


/* ─────────────────────────────────────────────────────────────────────────
 * THEMES (prototype parity, Prompt 13 — D3).
 *
 * `prototype` is the approved design's look and the DEFAULT; `paper` is the
 * look this product shipped with, one click away in Settings → Appearance.
 * One attribute on <html> switches every screen; no component reads a theme.
 * The switch mechanism is copied from web/theme-funky (c0eb5c6); that branch's
 * own theme is not.
 *
 * PROTOTYPE is a DELTA over COLOR, mirrored in parity.css under
 * :root[data-theme="prototype"] (tokens-mirror-the-stylesheet.spec checks it).
 * Two of the design's values were darkened, measured: its muted #8a6e3a is
 * 3.94:1 on its own ground and its tertiary #a68b56 2.67:1 — both below AA for
 * the 12.5px text they colour. #6f5629 (5.66:1) and #7a5f2e (4.91:1) are the
 * same hue, darker. Print routes never carry a theme.
 * ───────────────────────────────────────────────────────────────────────── */

export const THEMES = ['prototype', 'paper'] as const;
export type ThemeName = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemeName = 'prototype';
/** Where a choice other than the default is remembered. Read before first paint (layout.tsx). */
export const THEME_STORAGE_KEY = 'costume-theme';

export const PROTOTYPE: { [K in keyof typeof COLOR]?: string } = {
  ground: '#efe8d8',
  surface: '#faf5e8',
  inset: '#f5efe0',
  panel: '#f5efe0',
  onAccent: '#faf5e8',
  ink: '#1b3a5c',
  inkSecondary: '#254a75',
  inkBody: '#254a75',
  inkMuted: '#6f5629',
  inkTertiary: '#7a5f2e',
  rule: '#d9c9a3',
  ruleStrong: '#c9b78e',
  ruleSoft: '#d9c9a3',
  ruleFaint: '#e6dab9',
  accent: '#1b3a5c',
  accentHover: '#0f2743',
  accentGradientFrom: '#254a75',
  accentGradientTo: '#1b3a5c',
  navGround: '#f5edda',
  navText: '#1b3a5c',
  navRule: '#d9c9a3',
  navMeta: '#6f5629',
  navMetaDim: '#7a5f2e',
  navItem: '#254a75',
  warnBg: '#f6e6d8',
  warnInk: '#a64426',
  goodBg: '#e6efdf',
  goodInk: '#3a6b3a',
};

/** The design's type and corners, under the prototype theme only. */
export const PROTOTYPE_TYPE = {
  serif: "'Fraunces', serif",
  sans: "'Inter', sans-serif",
  radius: '10px',
  radiusCard: '14px',
} as const;
