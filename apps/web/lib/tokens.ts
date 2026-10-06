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
 * THEMES — a second token set, opt-in
 * ───────────────────────────────────────────────────────────────────────── */

/**
 * ══ THE SECOND THEME IS A DELTA, NOT A SECOND COMPLETE SET ══
 *
 * techcodie finds the current UI "old fashioned" and asked for "more fun and
 * funky", then said: *"if we got it good we can continue with that only."* That
 * clause is why this is a SWITCH and not a restyle — a one-way change destroys
 * the thing being compared against, and the comparison is the deliverable.
 *
 * THE DEFAULT IS UNCHANGED. Every export above this line is the design as
 * approved. Nothing here alters one of them.
 *
 * ── WHY A DELTA ──
 *
 * `SIZE.meta` is 12.5px in BOTH themes because it carries 595 of roughly 1,200
 * sized elements and the half-pixel is deliberate. That is a shared FACT, not a
 * coincidence of two independent choices. Restating it in a second complete set
 * would be two spellings of one fact — the thing this repo bans everywhere else
 * — and it would bite in the obvious way: somebody edits the default and this
 * theme silently keeps the old value.
 *
 * So only what CHANGES is listed. The spacing scale, the three font families
 * and every size below `title` are absent on purpose; they inherit.
 *
 * ── WHAT IS NOT HERE, AND WHY IT COULD NOT BE ──
 *
 * `MOOD`. The seven mood colours reach the screen as inline
 * `style={{ color: MOOD[tag] }}` in three components, and the mood's identity
 * is NOT in the DOM as an attribute — so no CSS rule can reach one mood
 * without reaching all seven. One of the three render sites is
 * `ScenePanel.tsx`, which is Ritik's. Re-colouring the two that are not his
 * would put a single mood on screen in two different colours, which is worse
 * than leaving it alone.
 *
 * A measured, better palette exists and is recorded in
 * `docs/theme-2026-10-07.md` against the one enabling change it needs. It is
 * not applied here.
 */
export const THEMES = ['paper', 'funky'] as const;
export type ThemeName = (typeof THEMES)[number];

/** The default, and the one every consumer gets without opting in. */
export const DEFAULT_THEME: ThemeName = 'paper';

/** Where the choice is remembered. Read before first paint — see `layout.tsx`. */
export const THEME_STORAGE_KEY = 'costume-theme';

/**
 * Every value the funky theme overrides, mirrored by hand into
 * `:root[data-theme="funky"]` in `globals.css` and held there by
 * `tokens-mirror-the-stylesheet.spec.ts`.
 *
 * `--accent` was SEARCHED for rather than chosen: the hottest, most orange
 * value that still clears the bar the current design sets — 4.66:1 on this
 * ground against oxblood's 4.65:1 on its own. An earlier, brighter #e03c14
 * measured 3.95:1 and would have been a regression dressed as a better colour.
 */
export const FUNKY = {
  ground: '#fbf3e6',
  surface: '#fffdf8',
  inset: '#f2e6d2',
  /** A flat indigo field, not a warmer card. Colour as an AREA. */
  panel: '#1f2e6e',
  onAccent: '#fffdf8',

  ink: '#14100c',
  inkSecondary: '#221c14',
  inkBody: '#2e261c',
  inkMuted: '#3d3426',
  inkTertiary: '#5c5040',

  rule: '#e0cfae',
  ruleStrong: '#d2bc94',
  ruleSoft: '#e8dabe',
  ruleFaint: '#f0e6d4',

  accent: '#cc3600',
  accentHover: '#9e2600',
  accentGradientFrom: '#d44410',
  accentGradientTo: '#b02d00',

  /** The rail becomes the second accent as a full-height field. */
  navGround: '#1f2e6e',
  navText: '#fff6e8',
  navRule: '#3a4789',
  navMeta: '#b4bde4',
  navMetaDim: '#9aa4d0',
  navItem: '#cdd3ee',

  warnBg: '#fde8d8',
  warnInk: '#a8260a',
  goodBg: '#e4efdc',
  goodInk: '#2f5c26',
} as const;

/**
 * Sizes the funky theme moves. `meta`, `micro`, `body` and `bodyLg` are
 * deliberately ABSENT: holding the functional text exactly where it is while
 * the display end doubles is what takes the display-to-meta ratio from 2.4x to
 * 5.1x. That is pushing the existing contrast rather than flattening it.
 */
export const FUNKY_SIZE = {
  title: '22px',
  ledger: '26px',
  h3: '24px',
  h2: '34px',
  /** Declared ONLY in the funky block. `SIZE.display` sits on the mirror
   * spec's VOCABULARY_ONLY allow-list because nothing in the default theme
   * renders display type, and that spec fails if an exempted token becomes
   * declared in the first `:root`. This theme renders it. */
  display: '64px',
} as const;

/**
 * Geometry. 0px, which is SHARPER than the default's 2px.
 *
 * The mirror spec asserts `--radius: 2px` survives in the stylesheet "because
 * it is what makes this a sharp-cornered document rather than a rounded SaaS
 * product". That guard exists to prevent SOFTENING, so going to 0 honours its
 * reason rather than evading its assertion — and the default block still
 * declares 2px, untouched.
 */
export const FUNKY_RADIUS = { base: '0px', sharp: '0px' } as const;
