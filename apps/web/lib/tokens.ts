/**
 * Design tokens, extracted from the prototype.
 *
 * The prototype carried every value inline — `font-size:12.5px` appeared 595
 * times, `border-radius:2px` 543 times. That is not a stylesheet, it is 1,557
 * copies of one, and changing the accent colour there means 220 edits. This
 * file is the single place those values live; everything else references it.
 *
 * THE LOOK IS THE APPROVED DESIGN'S (preview22, unchanged in preview25, and
 * preview36's on the same colours): Prussian blue on cream, ochre as the
 * second colour, Fraunces and Inter, rounded cards, a light sidebar. Update 2's
 * Prompt 2b moved its values here. preview36's chrome — the steel pills, the
 * tinted icon tiles, the honey Proposal pill, the violet-to-amber AI pill — is
 * CHROME and PILL below (23–24 November 2026); the other themes are
 * `app/themes.css`. Where the design's own colour fails WCAG AA for small text
 * on its own ground, the value here is the same hue darkened just enough to
 * pass, and says so.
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
  /** Page ground. Warm cream, not white. */
  ground: '#efe8d8',
  /** Cards, panels, anything raised off the ground. */
  surface: '#fffdf5',
  /** Inset fields — inputs sit BELOW the surface, not on it. */
  inset: '#f5efe0',
  /** The generator panel and quiet bands, a shade warmer than a card. */
  panel: '#faf5e8',
  /** Text on the accent. */
  onAccent: '#fffdf5',

  ink: '#1b2a3a',
  inkSecondary: '#1b3a5c',
  /** Body text. */
  inkBody: '#3c4d60',
  /** Between body and tertiary. */
  inkMuted: '#545a5b',
  /** AA: the design's #7b7461 is below 4.5:1 for small text on its own
   *  ground; this is the same hue, darkened just enough to pass. */
  inkTertiary: '#6d6756',
  /** A label is a kicker: Inter 10.5px/700, uppercase, .08em, in this warm
   *  brown (Update 2, Prompt 2b, C.1) — AA on the ground and on a card. */
  inkLabel: '#7c6334',

  rule: '#d9c9a3',
  ruleStrong: '#c9b78e',
  ruleSoft: '#e0d3b4',
  ruleFaint: '#e7dcc2',

  /** Prussian blue: links, primary buttons, the current item. Flat — the
   *  design has no gradients, so both gradient stops are the accent itself. */
  accent: '#1b3a5c',
  accentHover: '#2d5179',
  accentGradientFrom: '#1b3a5c',
  accentGradientTo: '#1b3a5c',

  /** The sidebar is LIGHT: a panel-coloured rail with Prussian text. */
  navGround: '#faf5e8',
  navText: '#1b3a5c',
  navRule: '#d9c9a3',
  /** AA: the design's group-label ochre #a68b56 and its dimmer #8a6e3a are
   *  below 4.5:1 on the rail; these are the same hues, darker. */
  navMeta: '#816c43',
  navMetaDim: '#7c6334',
  navItem: '#254a75',

  /** From the prototype's intelligence ledger — the only semantic cell
   * treatments it defined. Reused for the warning strip, which is what they
   * were the right shape for all along. Errors and failures are `warnInk`. */
  warnBg: '#f7ece4',
  warnInk: '#9b3b22',
  goodBg: '#eef2e8',
  goodInk: '#3f6b4a',

  /** Ochre, the design's second colour: the active item's bar, kickers. */
  highlight: '#c48a2c',
  /** AA ochre for small text — section kickers, SOON tags, refusals (a
   *  refusal is a stated limit, not a fault and not a link). */
  highlightInk: '#875d1b',
  /** For the italic half of a 34px page title only: 3.76:1 passes for large
   *  text, and white on it is 4.59:1 (the Students corner button). */
  highlightTitle: '#9c6c1f',
  /** The banner and tag ground. */
  highlightSoft: '#f3e6cc',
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
  /** Follows the accent. */
  analyzed: '#1b3a5c',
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
 *   1. Legible on the page ground (#efe8d8) at 12px monospace. All but two
 *      clear 4.5:1 against it; tense and laughter are recorded below AA in
 *      tests/mood-contrast.spec.ts, and every one clears 3:1.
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
  /** Page titles, scene titles, ledger values. The editorial voice. Loaded
   *  with a true italic for the emphasised half of a title. */
  serif: "'Fraunces', serif",
  /** Body text, labels and UI chrome. */
  sans: "'Inter', sans-serif",
  /**
   * EVERY machine-generated value: scene numbers, page ranges, eighths,
   * statuses, moods, counts. If the parser produced it, it is monospace.
   * That is a real distinction in this product and not decoration — it tells
   * a reader at a glance which text is a measurement and which is prose.
   */
  mono: "'JetBrains Mono', monospace",
} as const;

/**
 * Kept at the prototype's values, half-pixels and all, except body (14px),
 * which is the approved design's.
 *
 * `meta` at 12.5px carries 595 of roughly 1,200 sized elements. Rounding it to
 * 12 or 13 would move the entire machine-generated layer, which is most of the
 * screen. A test guards `meta` and `bodyLg` on purpose.
 *
 * THE NEW LOOK'S TYPE SCALE (Update 5, Prompt 17.3): three display sizes, the
 * third being the page title (34px, which was 30px), h2 22px (was 24px) and h3
 * 18px (was 19px), and 15px for a page's one purpose line. `display` (30px)
 * went with the old page title: nothing rendered it.
 */
export const SIZE = {
  micro: '11.5px',
  meta: '12.5px',
  body: '14px',
  bodyLg: '13.5px',
  h4: '14px',
  /** A page's one purpose line under its title. */
  intro: '15px',
  title: '17px',
  ledger: '18px',
  h3: '18px',
  h2: '22px',
  /** The sign-in's headline. */
  display1: '48px',
  /** The sign-in's glass-panel title. */
  display2: '40px',
  /** The third display size. It carried the page title until preview36's look. */
  display3: '34px',
  /** The page title: Fraunces 30px/600, as preview36 draws `.page-title` (the look as preview36 draws it, 23–24 November 2026). */
  pageTitle: '30px',
  /** A KPI tile's figure: Fraunces 26px/600, preview36's `.dw-stat b`. */
  figure: '26px',
} as const;

export const WEIGHT = { normal: 400, medium: 500, semibold: 600, bold: 700 } as const;

/** Uppercase monospace labels carry .7px; mixed-case mono carries .5px. */
export const TRACKING = { label: '.7px', mono: '.5px', heading: '-.2px' } as const;

/* ─────────────────────────────────────────────────────────────────────────
 * GEOMETRY
 * ───────────────────────────────────────────────────────────────────────── */

/**
 * Rounded, as the approved design is: 10px on controls, 6px on tags, 16px on
 * cards and 18px on panels. (The first prototype was square — 2px on 543
 * elements — and the design that replaced it is not.)
 */
export const RADIUS = {
  sharp: '6px', base: '10px', card: '16px', panel: '18px', pill: '999px',
  /** The sign-in's glass panel (Update 5, Prompt 17.3). */
  hero: '28px',
} as const;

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
 * LAYOUT — 260 / fluid / 296
 * ───────────────────────────────────────────────────────────────────────── */

export const LAYOUT = {
  navWidth: '260px',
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
  scrim: 'rgba(15, 39, 67, .35)',
  /** The only shadow in the product: floating things alone (dialogs, the Help
   *  panel, the command palette, dropdown menus). Cards and buttons are flat. */
  shadow: '0 18px 48px -18px rgba(15, 39, 67, .35)',
} as const;

/* ─────────────────────────────────────────────────────────────────────────
 * THE NEW LOOK — Update 5, Prompt 17.3. ADDED, nothing above changed meaning
 * (the type scale's three moved sizes are noted on SIZE). Mirrored in the
 * first `:root` block of `app/globals.css`; Noir's dark variants are in
 * `app/themes.css`, and every other theme inherits these. Every text/ground
 * pair was measured before it was written (the pack's Appendix C) and is
 * measured again, in every theme, by `tests/themes.spec.ts`.
 * ───────────────────────────────────────────────────────────────────────── */

/**
 * The eight roles' colours: a pastel tile and an ink that clears AA on it and
 * on the surface (lowest 5.29:1, the freelancer's ink on its tile). A role's
 * colour appears only where that role is meant — a role card, a role's home —
 * never as decoration. `house` is the Production House (role key `production`).
 */
export const ROLE_COLOR = {
  house: { tile: '#fbf0d9', ink: '#80520f' },
  designer: { tile: '#fbe4ef', ink: '#9c1f5e' },
  tailor: { tile: '#e2f4e8', ink: '#1f6b3e' },
  freelancer: { tile: '#fde8dc', ink: '#a2431a' },
  cast: { tile: '#e1f1fb', ink: '#155e8c' },
  crew: { tile: '#e3edfb', ink: '#1d4f91' },
  director: { tile: '#eee6fb', ink: '#5a3aa0' },
  student: { tile: '#e8f3dc', ink: '#43661d' },
} as const;

/**
 * The brand panel: the sign-in's navy, emails, print covers. The same in every
 * theme — it is the brand, not a surface. Gold is 9.09:1 and ivory 13.55:1 on
 * the deep navy; the scrim sits over the sign-in's video so text over it
 * measures as text on navy (6.64:1 for gold at the scrim's lightest point).
 */
export const BRAND = {
  navyDeep: '#0e1a2b',
  navy: '#13263f',
  gold: '#e2b45c',
  ivory: '#e9e2d2',
  chipInk: '#f3e3bd',
  scrim: 'linear-gradient(180deg, rgba(14, 26, 43, .70) 0%, rgba(14, 26, 43, .82) 55%, rgba(14, 26, 43, .92) 100%)',
} as const;

/**
 * Glass, over a blurred picture. `solid` is the glass's effective colour over
 * the sign-in's lightened poster, and the panel's own ground where a browser
 * cannot blur behind it — so the text on the glass is measured against it.
 */
export const GLASS = {
  bg: 'rgba(255, 253, 245, .78)',
  border: 'rgba(255, 255, 255, .72)',
  blur: '20px',
  shadow: '0 30px 80px -30px rgba(14, 26, 43, .45)',
  solid: '#f4eee2',
} as const;

/**
 * The two pills. Gold marks THE one special action — "Prepare a proposal",
 * "Choose <plan>", the sign-in's primary — and nothing else; navy on it is
 * 7.24:1. (The Menu bar's Proposal pill and `.button--gold` are preview36's
 * honey gradient, CHROME.honey*; this gold stays the sign-in's.)
 *
 * THE AI PILL is preview36's: violet into magenta into amber, white text — the
 * research pill (`#crBtn`: 115deg from `aiDeep`, magenta at 60%) and the floating
 * helper and the care button (`#aiBtn`, `.ub-care`: from `aiFrom`, magenta at
 * 55–60%). preview36's amber end, #f59e0b, carries white text at 2.15:1; `aiTo`
 * is that amber darkened in lightness alone until white clears AA (4.50:1).
 * The other stops pass as drawn (8.98, 7.10 and 4.71:1).
 */
export const PILL = {
  goldBg: '#f2c66d',
  goldInk: '#1b3a5c',
  aiDeep: '#5b21b6',
  aiFrom: '#6d28d9',
  aiMid: '#c026d3',
  aiTo: '#a56a07',
} as const;

/**
 * THE CHROME AS PREVIEW36 DRAWS IT (the look as preview36 draws it, 23–24
 * November 2026). Every value is read from preview36's computed style after
 * all of its script layers run (`enterDemo('designer')`, 1440×900) — its own
 * mixes of prussian, ochre and green into white are written out as the colours
 * they compute to — except where a text colour fell below WCAG AA on its
 * ground: those are the same hue darkened in lightness alone, just enough, and
 * say so. Mirrored in `globals.css`'s first `:root`; Noir and the other themes
 * redefine them in `themes.css` from the same recipes.
 */
export const CHROME = {
  /** Cards, KPI tiles and the helper's tip: white — preview36's `--cw`, which its default theme never sets, so `#fff`. */
  card: '#ffffff',
  /** The Menu bar's tray: prussian 9% into the card ground, its edge 25%. */
  tray: '#eaedf0',
  trayEdge: '#c6ced6',
  /** The chrome pill — every Menu bar entry and every primary button: steel, top to bottom, with navy-black words (9.76:1 at the darker end). */
  pillFrom: '#dde1e8',
  pillTo: '#c6ccd6',
  pillEdge: '#aeb6c4',
  pillInk: '#14233b',
  pillHoverFrom: '#e6e9ef',
  pillHoverTo: '#cfd5de',
  /** The soft button — ghost buttons, Back, the guide's Ask and Hide: prussian 7% into the card ground, its edge 24%. */
  soft: '#eff1f4',
  softEdge: '#c8d0d8',
  /** The honey pill — the Menu bar's Proposal and `.button--gold` (6.45:1 at its darker end). */
  honeyFrom: '#f3d8a0',
  honeyTo: '#e0b565',
  honeyEdge: '#c99a42',
  honeyInk: '#4a2f06',
  /** The utility row under the Menu bar: Post a lead (prussian 10% into white), Library (ochre 18%), their edge (prussian 22%), and their words. */
  post: '#e8ebef',
  lib: '#f4ead9',
  utilEdge: '#cdd4db',
  utilInk: '#1b3a5c',
  /** The sidebar's item tiles, preview36's six tints in its order (`.sidebar .nav a:nth-of-type(6n+k) .ico`), and the ink on a tinted guide tile. */
  tile1: '#dbe7f7',
  tile2: '#fbe3d6',
  tile3: '#dff1e3',
  tile4: '#ece3f8',
  tile5: '#fbeec4',
  tile6: '#f9dfe6',
  tileInk: '#2b3445',
  /** A sidebar group's label: preview36's ochre-dk #9c6c1f is 4.21:1 on the rail; darkened to 4.55:1. */
  navLabel: '#95671e',
  /** A count pill: preview36's `--sur2` fallback, and its ochre-dk words (4.00:1) darkened to 4.54:1. */
  countBg: '#f6efdc',
  countInk: '#90641d',
  /** A tab bar: green 11% into the card ground, its edge 35%, and its 4px green rule on the left. */
  tabs: '#e8f1ed',
  tabsEdge: '#b6d2c6',
  tabsRule: '#2e7d5b',
  /** Muted words on a white card (preview36's `--muted`, 4.80:1 there). */
  muted: '#8a6e3a',
  /** The crumbs on the page's ground: preview36's `--muted` is 3.94:1 there; darkened to 4.51:1. */
  crumbInk: '#7f6535',
  /** The helper tip's "Ask ✦": preview36's ochre #c48a2c is 2.99:1 on white; darkened to 4.56:1. */
  askInk: '#9b6d23',
  /** A KPI tile's line of context, when it says how things moved: green up, rust down (6.28 and 6.04:1 on the card). */
  deltaUp: '#3a6b3a',
  deltaDown: '#a64426',
  /** The profile block's ground, and the role chip in it. */
  profile: '#f5f6f8',
  roleChip: '#e9eef8',
  roleChipEdge: '#c3d0e8',
  /** The white of an icon's bubble on a Menu bar pill — white in every theme, as preview36 draws it. */
  bubble: '#ffffff',
  /** A dropdown's sub-bar (`#tnSub`): ochre 14% into the card ground; its counts white on preview36's ochre, darkened from 2.99:1 to 4.56:1. */
  sub: '#f7efe1',
  countStrong: '#9b6d23',
  /** The sub-bar's close button (✕). */
  closeBg: '#fde8e8',
  closeInk: '#9b1c1c',
  closeEdge: '#d98a8a',
} as const;

/** Elevation: a card's hairline lift, a hover or a menu, a dialog. */
export const SHADOW = {
  one: '0 1px 2px rgba(27, 42, 58, .06), 0 1px 1px rgba(27, 42, 58, .04)',
  two: '0 10px 30px -12px rgba(27, 42, 58, .28)',
  three: '0 24px 60px -20px rgba(27, 42, 58, .35)',
} as const;

/**
 * The focus ring: navy on light (11:1). On the brand panel it is gold on the
 * deep navy. Never gold on ivory: that fails the 3:1 non-text contrast rule.
 */
export const FOCUS = {
  ring: '0 0 0 2px var(--surface), 0 0 0 4px var(--accent)',
  ringBrand: '0 0 0 2px var(--brand-navy-deep), 0 0 0 4px var(--brand-gold)',
} as const;

/** Motion explains — where something came from or went. 1ms each under reduced motion. */
export const MOTION = {
  ease: 'cubic-bezier(.2, .7, .2, 1)',
  dur1: '120ms',
  dur2: '200ms',
  dur3: '320ms',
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
