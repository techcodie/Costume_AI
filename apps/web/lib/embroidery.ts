/**
 * ══ ARTWORK, READ AS THREAD ══
 *
 * ── WHAT THIS IS ──
 *
 * A model of what an embroidered version of an uploaded design would look
 * like: which threads it would be worked in, where each stitch would sit, and
 * which way each one would lie. `EmbroideryCanvas` draws it. Nothing here
 * touches the DOM, so every claim below is checkable without a browser.
 *
 * ── AND WHAT IT IS CAREFUL NOT TO CLAIM ──
 *
 * It is a PICTURE OF EMBROIDERY, not embroidery. A machine file — DST, PES,
 * EXP — is a stitch-by-stitch program with jump commands, trims, colour stops
 * and a needle order, validated against a hoop. This produces none of that and
 * must never be labelled as though it did. The word for what comes out of here
 * is "preview", it is said on the export control, and the distinction is the
 * same one the projection surface makes about photographs: a rendering that
 * does not say what it is gets read as the thing itself.
 *
 * What it IS honest about is the shape of the decision a costume department
 * actually makes at this stage — how many thread colours, which ones, how
 * dense, how the light will catch it — and those it answers from the artwork
 * rather than from a filter.
 *
 * ── WHY NOT A BLUR AND SOME NOISE ──
 *
 * Because that produces a fuzzy picture, and fuzzy is not stitched. Thread
 * reads as thread because of three things a blur cannot fake: the artwork
 * collapses to a SMALL SET OF SOLID COLOURS (you cannot buy a gradient), the
 * fill is made of DISCRETE SPANS lying in a direction, and every span is round
 * — lit on one side, shadowed on the other. So the pipeline is
 *
 *     dominant colours  →  thread assignment  →  region map  →  orientation
 *     field  →  stitch spans  →  outline
 *
 * and each stage is a separate, testable function.
 */

export type RGB = [number, number, number];

export interface Thread {
  key: string;
  name: string;
  hex: string;
  rgb: RGB;
}

function rgbOf(hex: string): RGB {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function thread(key: string, name: string, hex: string): Thread {
  return { key, name, hex, rgb: rgbOf(hex) };
}

/**
 * The thread box.
 *
 * Slightly off the primaries on purpose: a spool of black is not #000 and a
 * spool of white is not #fff, and rendering them as though they were is the
 * first thing that makes a preview look like clip art rather than cloth.
 */
export const THREADS: readonly Thread[] = [
  thread('black', 'Black', '#1f1c1a'),
  thread('white', 'White', '#f2eee4'),
  thread('red', 'Red', '#b3261f'),
  thread('blue', 'Blue', '#22407c'),
  thread('green', 'Green', '#1f6b43'),
  thread('gold', 'Gold', '#a9822c'),
  thread('yellow', 'Yellow', '#e0b23c'),
];

export function threadByKey(key: string): Thread {
  return THREADS.find((t) => t.key === key) ?? THREADS[0]!;
}

export type EmbroideryStyle = 'flat' | 'satin' | 'puff';
export type Density = 'low' | 'medium' | 'high';
export type StitchLength = 'short' | 'medium' | 'long';
export type Thickness = 'fine' | 'standard' | 'heavy';

/**
 * WHAT EACH SETTING MEANS IN PIXELS, at the working resolution below.
 *
 * Here rather than in the renderer because they are the definition of the
 * words on the controls, and a second copy in the drawing code would let the
 * label and the picture drift.
 *
 * A sentence here used to define "Heavy" as one absolute pixel width. It was
 * DELETED rather than corrected, and is described rather than quoted so a
 * grep for the old claim finds nothing — because `GAUGE` below is a multiple of
 * pitch and records why ("It was absolute, and that was wrong") — so heavy is
 * 1.45 x pitch, between 5.22px and 10.15px, and can never be 3.2px. Two
 * comments in one file disagreed about what one control means. Reconciling
 * them would have left two spellings of one fact, which is the thing this
 * repository bans everywhere else; GAUGE is the one that is true, so it is the
 * only one that remains.
 */
export const PITCH: Record<Density, number> = { low: 7, medium: 5, high: 3.6 };
/**
 * Stitch LENGTH, also as a multiple of the row spacing.
 *
 * Raised once the width became relative: a span 2.3× its own width reads as a
 * bead, not a stitch. Real satin runs roughly three to six times longer than
 * it is wide, and that ratio is most of what separates needlework from
 * beadwork at a glance.
 */
export const SPAN: Record<StitchLength, number> = { short: 2.4, medium: 3.4, long: 4.8 };
/**
 * Thread width AS A MULTIPLE OF THE ROW SPACING, not as an absolute.
 *
 * It was absolute, and that was wrong in a way only visible on a curve: a
 * 2.3px thread on a 5px pitch never touches its neighbour, so the fill showed
 * cloth between every row. On a straight edge that reads as texture. On the
 * outer rim of a ring, where radial spans splay apart, it reads as a fringe of
 * separate spikes — which is what the first render of a crest looked like.
 *
 * Real work relates the two: a denser fill is worked in finer thread, and the
 * rows are laid to touch. At `standard` they overlap slightly, which is what
 * makes satin read as a solid glossy surface rather than as hatching, and
 * `fine` still opens up enough to show the grain deliberately.
 */
/**
 * ══ HOW LONG A SPAN IS AGAINST HOW WIDE IT IS DRAWN ══
 *
 * `SPAN`'s comment states the rule: "a span 2.3x its own width reads as a
 * bead, not a stitch", and "real satin runs roughly three to six times longer
 * than it is wide".
 *
 * THAT RULE WAS A SENTENCE AND THE CONSTANTS DID NOT KEEP IT. Because span and
 * gauge are BOTH multiples of pitch, pitch cancels and the ratio is
 * SPAN/GAUGE — density-independent, so a designer cannot escape it by changing
 * density:
 *
 *              fine 0.85   standard 1.1   heavy 1.45
 *     short  2.4      2.82          2.18          1.66
 *     medium 3.4      4.00          3.09          2.34
 *     long   4.8      5.65          4.36          3.31
 *
 * Two of nine fall below 2.3 and FOUR of nine below 3.0, and the picker
 * offered all nine with nothing said at the point of choice.
 *
 * ── THE DEFECT IS IN THE PICKER, NOT THE MODEL ──
 *
 * Neither the constants nor the rule is wrong. What was missing is that the UI
 * never said where a combination lands, so a designer could pick beadwork
 * while believing they had picked needlework.
 *
 * ── WHY THIS WARNS AND REFUSES NOTHING ──
 *
 * The two numbers are different KINDS of claim. 2.3 is categorical: below it
 * the engine says the mark stops reading as a stitch at all. 3.0-6.0 is a band
 * of commercial practice: outside it the work is unusual, not wrong.
 *
 * Refusing would override a designer on an AESTHETIC question, for a surface
 * that renders the result perfectly well and produces a picture and a
 * specification rather than a machine program that would jam. A designer may
 * want a dense beaded look. What the tool owes is to say where the choice
 * lands, in the engine's own terms, at the moment of choosing — which is the
 * lesson of the 94-row provenance scar applied forward: mark the fact, do not
 * remove the option.
 */
export const ASPECT_BEAD = 2.3;
export const ASPECT_PRACTICE_LOW = 3;
export const ASPECT_PRACTICE_HIGH = 6;

export type AspectVerdict = 'bead' | 'below-practice' | 'commercial' | 'above-practice';

/** Span length over drawn width. Pitch cancels, so density never enters. */
export function aspectRatio(settings: Pick<EmbroiderySettings, 'stitchLength' | 'thickness'>): number {
  return SPAN[settings.stitchLength] / GAUGE[settings.thickness];
}

export function aspectVerdict(
  settings: Pick<EmbroiderySettings, 'stitchLength' | 'thickness'>,
): AspectVerdict {
  const r = aspectRatio(settings);
  if (r < ASPECT_BEAD) return 'bead';
  if (r < ASPECT_PRACTICE_LOW) return 'below-practice';
  if (r > ASPECT_PRACTICE_HIGH) return 'above-practice';
  return 'commercial';
}

/** What to say at the point of choice. Null where the combination sits inside
 * commercial practice and there is nothing to report. */
export function aspectNote(
  settings: Pick<EmbroiderySettings, 'stitchLength' | 'thickness'>,
): string | null {
  const r = aspectRatio(settings).toFixed(2);
  switch (aspectVerdict(settings)) {
    case 'bead':
      return `This stitch is ${r} times longer than it is wide. Below `
        + `${String(ASPECT_BEAD)} a span reads as a BEAD rather than a stitch. `
        + `Density will not change it — the ratio is length against width, and `
        + `density moves both.`;
    case 'below-practice':
      return `This stitch is ${r} times longer than it is wide. Real satin runs `
        + `${String(ASPECT_PRACTICE_LOW)} to ${String(ASPECT_PRACTICE_HIGH)} `
        + `times, so this is below commercial practice. Density will not change `
        + `it — the ratio is length against width, and density moves both.`;
    case 'above-practice':
      return `This stitch is ${r} times longer than it is wide, above the `
        + `${String(ASPECT_PRACTICE_HIGH)} where satin usually stops. Long spans `
        + `snag.`;
    default:
      return null;
  }
}

export const GAUGE: Record<Thickness, number> = { fine: 0.85, standard: 1.1, heavy: 1.45 };

/** The longest edge the artwork is resampled to before any of this runs. Big
 * enough that a stitch is a stitch rather than a pixel, small enough that the
 * whole plan rebuilds between two drags of a slider. */
export const WORKING_SIZE = 512;

/**
 * ══ THE FIELD THE WORKING IMAGE SPANS, AND THE SCALE THAT FOLLOWS ══
 *
 * THIS WAS PROSE AND NOTHING ELSE. The scale of this entire engine — every
 * millimetre anybody could derive from it — rested on one sentence inside
 * `SATIN_HALF_WIDTH`'s comment saying 512 spans "roughly 100mm". There was no
 * px-per-mm constant anywhere in the codebase: a repo-wide search for `5.12`,
 * `PER_MM` and `pxPerMm` returned nothing.
 *
 * So `WORKING_SIZE` could be changed for a performance reason by somebody who
 * had not read that comment, every physical claim downstream would silently
 * become wrong, and NOTHING WOULD FAIL. That is the shape of defect this
 * repository keeps finding: a fact held in one place and depended on in
 * another, with no link between them.
 *
 * ── WHY 100mm, AND HOW FIRM IT IS ──
 *
 * It is the design assumption the engine was tuned against: a chest motif of
 * about 100mm across. It is NOT a measurement of anybody's artwork, and it is
 * the reason `SATIN_HALF_WIDTH` = 26px lands exactly on the ~10mm column where
 * commercial practice stops satin and starts tatami — which is the one
 * independent check that the scale is the one that was intended.
 *
 * Every physical figure this module reports reads PX_PER_MM. A test pins the
 * relationship between all three constants so the derivation cannot be broken
 * by changing one of them.
 */
export const FIELD_MM = 100;

/** Working pixels per millimetre. 512 / 100 = 5.12. Derived, never typed. */
export const PX_PER_MM = WORKING_SIZE / FIELD_MM;

/** Millimetres per working pixel. The same fact, in the direction most of the
 * derivations below want it. */
export const MM_PER_PX = FIELD_MM / WORKING_SIZE;

export interface EmbroiderySettings {
  style: EmbroideryStyle;
  density: Density;
  stitchLength: StitchLength;
  thickness: Thickness;
  /** How hard to smooth small detail away, 0-3. Embroidery cannot hold a
   * two-pixel serif, so this is a real production decision rather than a
   * filter — but it is OPTIONAL, and the original is never overwritten. */
  simplify: number;
  removeBackground: boolean;
  /** Thread key per dominant colour, by index into `palette`. */
  threadKeys: string[];
}

export const DEFAULT_SETTINGS: EmbroiderySettings = {
  style: 'satin',
  density: 'medium',
  stitchLength: 'medium',
  thickness: 'standard',
  simplify: 1,
  removeBackground: true,
  threadKeys: [],
};

/** One colour the artwork is actually made of, and how much of it there is. */
export interface PaletteEntry {
  rgb: RGB;
  hex: string;
  /** Fraction of the opaque artwork, 0-1. Drives the ordering and the swatch
   * sizes, so a designer replaces the colour that matters first. */
  share: number;
}

function hexOf(rgb: RGB): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
}

function distance2(a: RGB, b: RGB): number {
  /* Weighted toward green, which is where the eye actually resolves
     difference. Plain Euclidean RGB puts navy and black further apart than a
     person does and merges two reds a person would not. */
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db;
}

export function nearestThreadKey(rgb: RGB, from: readonly Thread[] = THREADS): string {
  let best = from[0] ?? THREADS[0]!;
  let bestD = Number.POSITIVE_INFINITY;
  for (const t of from) {
    const d = distance2(rgb, t.rgb);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best.key;
}

/**
 * ── THE COLOURS THE ARTWORK IS ACTUALLY MADE OF ──
 *
 * A histogram over a coarse RGB cube, then the heaviest bins, then a merge of
 * any two that a person would call the same colour. Not k-means: k-means moves
 * its centroids toward the mean of what it captured, which on artwork with one
 * huge flat background drags every centroid into the background and returns
 * five shades of it. Population-ranked bins keep a small bright logo mark,
 * which is the thing being embroidered.
 *
 * Transparent pixels are skipped entirely — they are not a colour, and letting
 * them vote returns black for every PNG with a cut-out.
 */
export function dominantColours(image: ImageData, want: number): PaletteEntry[] {
  const bins = new Map<number, { count: number; r: number; g: number; b: number }>();
  const d = image.data;
  let opaque = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] ?? 0;
    if (a < 128) continue;
    opaque += 1;
    const r = d[i] ?? 0;
    const g = d[i + 1] ?? 0;
    const b = d[i + 2] ?? 0;
    /* 5 bits a channel: fine enough to keep two similar reds apart, coarse
       enough that anti-aliasing along an edge lands in its neighbours' bin
       rather than inventing a colour of its own. */
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const slot = bins.get(key);
    if (slot === undefined) bins.set(key, { count: 1, r, g, b });
    else { slot.count += 1; slot.r += r; slot.g += g; slot.b += b; }
  }
  if (opaque === 0) return [];

  const ranked = [...bins.values()]
    .sort((x, y) => y.count - x.count)
    .map((s) => ({
      rgb: [s.r / s.count, s.g / s.count, s.b / s.count] as RGB,
      count: s.count,
    }));

  /* MERGE WHAT A PERSON WOULD CALL ONE COLOUR. Anti-aliasing and JPEG ringing
     put thousands of near-duplicates around every real colour; without this,
     "six threads" is six shades of the same navy and the preview looks like a
     photograph again. */
  const MERGE = 1400;
  const kept: { rgb: RGB; count: number }[] = [];
  for (const candidate of ranked) {
    const near = kept.find((k) => distance2(k.rgb, candidate.rgb) < MERGE);
    if (near === undefined) {
      kept.push({ rgb: candidate.rgb, count: candidate.count });
      if (kept.length >= want) break;
    } else {
      near.count += candidate.count;
    }
  }

  /* DROP THE COLOURS THAT ARE NOT COLOURS. Anti-aliasing along every edge of a
     vector design leaves a scatter of blends that survive the merge as their
     own entries — measured on a six-colour crest, two of the six came back at
     0% and both were half-pixel fringes between the ring and its ground. A row
     offering a designer a thread for 0% of the artwork is a control that
     cannot do anything, and six of them is a thread box that looks broken. */
  return kept
    .map((k) => ({ rgb: k.rgb, hex: hexOf(k.rgb), share: k.count / opaque }))
    .filter((k) => k.share >= MIN_SHARE)
    .sort((x, y) => y.share - x.share);
}

/** Below this a "colour" is edge fringing rather than part of the design. */
const MIN_SHARE = 0.005;

/**
 * A region map: for every pixel, which palette entry it belongs to, or -1 for
 * "no thread here". This is the "simplified colour regions" the whole look
 * depends on — an embroiderer works in flat areas of one thread, so the
 * picture has to become flat areas before it can become stitches.
 */
export interface RegionMap {
  width: number;
  height: number;
  /** Palette index per pixel, -1 where nothing is stitched. */
  index: Int16Array<ArrayBuffer>;
}

export function buildRegions(
  image: ImageData, palette: PaletteEntry[], settings: EmbroiderySettings,
): RegionMap {
  const { width, height } = image;
  const index = new Int16Array(width * height).fill(-1);
  if (palette.length === 0) return { width, height, index };

  const d = image.data;
  for (let p = 0, i = 0; p < index.length; p += 1, i += 4) {
    if ((d[i + 3] ?? 0) < 128) continue;
    const rgb: RGB = [d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0];
    let best = 0;
    let bestD = Number.POSITIVE_INFINITY;
    for (let k = 0; k < palette.length; k += 1) {
      const entry = palette[k];
      if (entry === undefined) continue;
      const dist = distance2(rgb, entry.rgb);
      if (dist < bestD) { bestD = dist; best = k; }
    }
    index[p] = best;
  }

  /* ── SIMPLIFY ──
     A MAJORITY vote in a small window, not a blur. A blur invents colours
     between two threads and softens every edge; a majority vote can only ever
     return a colour already present, so it removes speckle and leaves the
     shapes with the hard boundaries embroidery actually has. */
  let map = index;
  for (let pass = 0; pass < Math.max(0, Math.min(3, Math.round(settings.simplify))); pass += 1) {
    map = majority(map, width, height, palette.length);
  }

  if (settings.removeBackground) removeBorderRegion(map, width, height);
  return { width, height, index: map };
}

/** One pass of a 3×3 modal filter over region indices. */
function majority(
  src: Int16Array<ArrayBuffer>, width: number, height: number, bands: number,
): Int16Array<ArrayBuffer> {
  const out = new Int16Array(src.length);
  const tally = new Int32Array(bands + 1);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      tally.fill(0);
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const v = src[yy * width + xx] ?? -1;
          tally[v + 1] = (tally[v + 1] ?? 0) + 1;
        }
      }
      let bestV = -1;
      let bestN = -1;
      for (let v = 0; v < tally.length; v += 1) {
        const n = tally[v] ?? 0;
        if (n > bestN) { bestN = n; bestV = v - 1; }
      }
      out[y * width + x] = bestV;
    }
  }
  return out;
}

/**
 * ── BACKGROUND REMOVAL, AND WHAT IT REFUSES TO PRETEND ──
 *
 * A flood fill inward from the frame edge, over the REGION MAP rather than
 * over the pixels: everything connected to the border and belonging to the
 * border's own colour stops being stitched.
 *
 * That is the whole of it, and it is chosen because its failure mode is
 * visible. On the artwork this is for — a logo or a mark on a flat ground — it
 * is exactly right. On a photograph it removes a corner or nothing at all, and
 * the user SEES that it did nothing, which is the honest outcome. The
 * alternative is a segmentation model that produces a confident, wrong cut-out
 * and a dependency to go with it.
 */
function removeBorderRegion(map: Int16Array<ArrayBuffer>, width: number, height: number): void {
  const border = new Map<number, number>();
  const note = (p: number): void => {
    const v = map[p] ?? -1;
    if (v < 0) return;
    border.set(v, (border.get(v) ?? 0) + 1);
  };
  for (let x = 0; x < width; x += 1) { note(x); note((height - 1) * width + x); }
  for (let y = 0; y < height; y += 1) { note(y * width); note(y * width + width - 1); }
  if (border.size === 0) return;

  let ground = -1;
  let most = 0;
  for (const [v, n] of border) if (n > most) { most = n; ground = v; }
  /* A border that is mostly not one colour is a border that is part of the
     picture. Refusing here is what stops this eating a full-bleed design. */
  const perimeter = 2 * (width + height) - 4;
  if (ground < 0 || most < perimeter * 0.55) return;

  const stack: number[] = [];
  const seen = new Uint8Array(map.length);
  const push = (p: number): void => {
    if (seen[p] === 1 || map[p] !== ground) return;
    seen[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < width; x += 1) { push(x); push((height - 1) * width + x); }
  for (let y = 0; y < height; y += 1) { push(y * width); push(y * width + width - 1); }

  while (stack.length > 0) {
    const p = stack.pop();
    if (p === undefined) break;
    map[p] = -1;
    const x = p % width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (p >= width) push(p - width);
    if (p < map.length - width) push(p + width);
  }
}

/**
 * ── WHICH WAY THE STITCHES LIE, AND HOW LONG EACH ONE IS ──
 *
 * The single strongest cue that something is stitched rather than printed, and
 * the one a filter cannot produce: real stitches run in a DIRECTION, and how
 * they run is decided by the SHAPE THEY ARE FILLING.
 *
 * ── WHY THIS IS A DISTANCE FIELD AND NOT A BLURRED MASK ──
 *
 * It used to be the gradient of a blurred coverage mask over the whole
 * stitched area, and that is wrong in two ways that only show on real artwork:
 *
 *   · the mask was the union of EVERY colour, so an internal boundary — green
 *     meeting red — contributed no gradient at all, and the red disc was
 *     filled at the fallback angle while the outer silhouette decided the
 *     direction of everything;
 *   · on a word, the blur merged separate letters into one blob, so the angle
 *     inside a stroke pointed at whatever was nearest and the letters came out
 *     shredded. That render is the reason this was rewritten.
 *
 * What a digitiser actually works from is the LOCAL WIDTH of the shape. So
 * this computes, for every pixel, the distance to the nearest pixel that is
 * not the same colour — its own half-thickness — plus which connected piece it
 * belongs to. That one field answers all three questions below, and it is
 * per-colour by construction because a colour boundary is a boundary.
 */
export interface ShapeField {
  width: number;
  height: number;
  /** Distance in pixels to the nearest pixel of a different colour: the local
   * HALF-WIDTH of the shape at that point. */
  dist: Float32Array<ArrayBuffer>;
  /** Which connected piece each pixel belongs to, -1 where nothing is
   * stitched. Per PIECE rather than per colour, because one thread can be
   * both a narrow band and a wide disc in the same design and those are worked
   * differently. */
  piece: Int32Array<ArrayBuffer>;
  /** Half-width at the thickest point of each piece. This is what decides
   * satin against fill. */
  thickness: Float32Array<ArrayBuffer>;
  /** The direction each piece is longest in — the way a fill is laid. */
  axis: Float32Array<ArrayBuffer>;
  pieces: number;
}

/**
 * THE WIDEST COLUMN THAT IS STILL WORKED AS SATIN, as a half-width in working
 * pixels.
 *
 * Not a number picked to make the picture look right. A satin stitch is one
 * unbroken span across a column, and thread that long snags and sags — so
 * commercial practice caps a satin column at about 10mm and TATAMI-FILLS
 * anything wider.
 *
 * DERIVED from PX_PER_MM now rather than typed as 26. The arithmetic the
 * comment above describes — 10mm x 5.12 = 51.2px, half 25.6, rounded to 26 —
 * is the code, so the value cannot drift away from the sentence that explains
 * it. At `WORKING_SIZE` = 512 across a chest motif of roughly
 * 100mm, one millimetre is about 5 working pixels, so 10mm is a 51px column
 * and its half-width is 26.
 *
 * The consequence is the whole reason the letters work now: a letter stroke is
 * far under it and gets satin across the stroke, while a filled disc is far
 * over it and gets a fill in one direction.
 */
/** Where commercial practice stops satin and starts tatami. */
export const SATIN_CAP_MM = 10;

export const SATIN_HALF_WIDTH = Math.round((SATIN_CAP_MM / 2) * PX_PER_MM);

/** Satin work is CHOSEN for its gloss, so it is used out to a wider column
 * than a fill-first job would — but not without limit. */
const SATIN_REACH: Record<EmbroideryStyle, number> = {
  /* An even fill in one direction, by definition: nothing is satin. */
  flat: 0,
  satin: SATIN_HALF_WIDTH,
  /* Puff IS satin, over a raised foam. Same geometry, deeper light. */
  puff: SATIN_HALF_WIDTH,
};

/** The angle a fill falls back to when its piece has no long axis worth
 * following — a disc, a square. 45° is what a digitiser sets by default, and
 * it is off both the weave and the frame, which is why. */
const DEFAULT_FILL_ANGLE = -Math.PI / 4;

/** The four phases a fill's rows step through. Not in order: 0, ½, ¼, ¾ puts
 * the greatest distance between consecutive rows, which is the point. */
const STAGGER = [0, 0.5, 0.25, 0.75];

/**
 * THE FIELD DEPENDS ONLY ON THE REGION MAP, so it is computed once per map.
 *
 * `buildPlan` re-runs on every settings change, and most of those change no
 * geometry at all — picking a different gold is a colour and nothing else. A
 * full distance transform and flood fill over a quarter of a million pixels
 * for that put 160ms between clicking a thread and seeing it, which is the
 * difference between a control that responds and one that lags.
 *
 * Keyed WEAKLY on the map itself, so it cannot go stale: a new region map is a
 * new key, and the old entry is collected with the map it belonged to. A cache
 * keyed on the settings that produced the map would be a second statement of
 * what the map depends on, and the two would drift.
 */
const FIELDS = new WeakMap<RegionMap, ShapeField>();

export function shapeField(region: RegionMap): ShapeField {
  const cached = FIELDS.get(region);
  if (cached !== undefined) return cached;
  const built = computeShapeField(region);
  FIELDS.set(region, built);
  return built;
}

function computeShapeField(region: RegionMap): ShapeField {
  const { width, height, index } = region;
  const n = width * height;
  const dist = new Float32Array(n);
  const piece = new Int32Array(n).fill(-1);

  /* ── 1 · every boundary pixel is half a pixel from the edge ──
     Seeded on a DIFFERENCE OF COLOUR, so the field is per-colour without ever
     being computed per colour. The frame counts as a difference: a shape run
     off the edge of the artwork is bounded there too. */
  const FAR = 1e9;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const here = index[p] ?? -1;
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
        || (index[p - 1] ?? -1) !== here
        || (index[p + 1] ?? -1) !== here
        || (index[p - width] ?? -1) !== here
        || (index[p + width] ?? -1) !== here;
      dist[p] = edge ? 0.5 : FAR;
    }
  }

  /* ── 2 · a two-pass chamfer, which is a distance transform in linear time ──
     3-4 chamfer weights (1 orthogonal, √2 diagonal). Exact enough: the error
     against a true Euclidean distance is under 4%, and nothing here reads the
     value to better than a stitch. */
  const D = 1.41421356;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      let d = dist[p] ?? FAR;
      if (d === 0.5) continue;
      if (y > 0) {
        d = Math.min(d, (dist[p - width] ?? FAR) + 1);
        if (x > 0) d = Math.min(d, (dist[p - width - 1] ?? FAR) + D);
        if (x < width - 1) d = Math.min(d, (dist[p - width + 1] ?? FAR) + D);
      }
      if (x > 0) d = Math.min(d, (dist[p - 1] ?? FAR) + 1);
      dist[p] = d;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const p = y * width + x;
      let d = dist[p] ?? FAR;
      if (d === 0.5) continue;
      if (y < height - 1) {
        d = Math.min(d, (dist[p + width] ?? FAR) + 1);
        if (x > 0) d = Math.min(d, (dist[p + width - 1] ?? FAR) + D);
        if (x < width - 1) d = Math.min(d, (dist[p + width + 1] ?? FAR) + D);
      }
      if (x < width - 1) d = Math.min(d, (dist[p + 1] ?? FAR) + 1);
      dist[p] = d;
    }
  }

  /* ── 3 · the connected pieces, and the moments of each ──
     An explicit stack rather than recursion: a flood fill over a quarter of a
     million pixels overflows the call stack, and it does it as a crash in the
     browser rather than as a slow render. */
  const thickness: number[] = [];
  const axis: number[] = [];
  const stack: number[] = [];
  let pieces = 0;
  for (let seed = 0; seed < n; seed += 1) {
    if ((index[seed] ?? -1) < 0 || piece[seed] !== -1) continue;
    const colour = index[seed];
    const id = pieces;
    pieces += 1;
    piece[seed] = id;
    stack.push(seed);
    let thickest = 0;
    let count = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    while (stack.length > 0) {
      const p = stack.pop() ?? 0;
      const x = p % width;
      const y = (p - x) / width;
      thickest = Math.max(thickest, dist[p] ?? 0);
      count += 1;
      sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x > 0 && (index[p - 1] ?? -1) === colour && piece[p - 1] === -1) { piece[p - 1] = id; stack.push(p - 1); }
      if (x < width - 1 && (index[p + 1] ?? -1) === colour && piece[p + 1] === -1) { piece[p + 1] = id; stack.push(p + 1); }
      if (y > 0 && (index[p - width] ?? -1) === colour && piece[p - width] === -1) { piece[p - width] = id; stack.push(p - width); }
      if (y < height - 1 && (index[p + width] ?? -1) === colour && piece[p + width] === -1) { piece[p + width] = id; stack.push(p + width); }
    }
    thickness.push(thickest);
    axis.push(principalAxis(count, sx, sy, sxx, syy, sxy));
  }

  return {
    width,
    height,
    dist,
    piece,
    thickness: Float32Array.from(thickness),
    axis: Float32Array.from(axis),
    pieces,
  };
}

/**
 * The direction a piece is longest in, from its second moments.
 *
 * A fill laid along the long axis of a shape reads as deliberate; laid across
 * it, the rows are short and the shape looks striped. Where a piece has no
 * long axis to speak of — a disc, a square — the two moments are equal, the
 * answer is arbitrary, and returning an arbitrary answer would put a seam of
 * stitches at a different angle in every round shape of the same design. So
 * near-isotropy falls back to one fixed angle, deliberately.
 */
function principalAxis(
  count: number, sx: number, sy: number, sxx: number, syy: number, sxy: number,
): number {
  if (count < 8) return DEFAULT_FILL_ANGLE;
  const mx = sx / count;
  const my = sy / count;
  const cxx = sxx / count - mx * mx;
  const cyy = syy / count - my * my;
  const cxy = sxy / count - mx * my;
  const trace = cxx + cyy;
  if (trace <= 1e-6) return DEFAULT_FILL_ANGLE;
  /*
   * How far from round, 0 to 1 — and the bar is deliberately high.
   *
   * For an ellipse this is (a² - b²) / (a² + b²), so 0.35 is a shape about
   * half again as long as it is wide. Under that, following the axis is worse
   * than not: a heart came out filled in horizontal rows because it is
   * marginally wider than it is tall, and a fill running along the sampling
   * grid shows the grid. A shape with no length worth following gets the 45°
   * every digitiser sets by default, which is off both the frame and the
   * weave — which is the reason it is the default.
   */
  const spread = Math.hypot(cxx - cyy, 2 * cxy) / trace;
  if (spread < 0.35) return DEFAULT_FILL_ANGLE;
  return offTheGrain(0.5 * Math.atan2(2 * cxy, cxx - cyy));
}

/**
 * NO FILL RUNS SQUARE TO THE CLOTH.
 *
 * A fill laid flat along the weave shows the weave: the rows line up with the
 * warp, the courses read as stripes, and a wide shape comes out looking woven
 * rather than stitched. Digitisers avoid a fill at 0° or 90° for that reason
 * and no other, so a shape whose own long axis lands there is turned the
 * smallest amount that clears it.
 */
function offTheGrain(angle: number): number {
  const TURN = (12 * Math.PI) / 180;
  /* Direction is modulo a half turn — a stitch laid at θ and at θ + π is the
     same stitch — so the two axes to clear are 0 and π/2. */
  const wrapped = ((angle % Math.PI) + Math.PI) % Math.PI;
  for (const axis of [0, Math.PI / 2, Math.PI]) {
    const off = wrapped - axis;
    if (Math.abs(off) < TURN) return angle + (off >= 0 ? TURN - off : -TURN - off);
  }
  return angle;
}

/**
 * WHICH WAY THE COLUMN RUNS AT ONE POINT — across it, not along it.
 *
 * A satin stitch crosses its column: the needle goes from one edge to the
 * other and the rows march along. The distance field rises fastest toward the
 * middle of a column, so its gradient points across — which is the answer.
 *
 * Sampled at a two-pixel radius rather than at one. A chamfer field goes up in
 * steps of one and a ±1 difference reads those steps as direction, which puts
 * a stitch at 45° next to one at 0° all the way down a straight edge.
 */
function acrossColumn(field: ShapeField, x: number, y: number): number | null {
  const { width, height, dist } = field;
  const at = (ax: number, ay: number): number =>
    dist[Math.max(0, Math.min(height - 1, ay)) * width + Math.max(0, Math.min(width - 1, ax))] ?? 0;
  const gx = at(x + 2, y) - at(x - 2, y);
  const gy = at(x, y + 2) - at(x, y - 2);
  if (Math.hypot(gx, gy) < 1e-3) return null;
  return Math.atan2(gy, gx);
}

/**
 * WHICH WAY A COLOUR BOUNDARY RUNS, read off the boundary itself.
 *
 * This used to be taken from the global orientation field and turned a right
 * angle, which is correct only where that field was describing this boundary.
 * At an INTERNAL boundary the field had no gradient at all, so the edging came
 * out at the fallback angle: a picket fence of teeth standing across the
 * border of every shape inside another one. It is visible in any render of a
 * design with a mark on a ground, and it was the loudest wrong thing left.
 *
 * A Sobel over "is this pixel the same colour as the one being edged" gives
 * the boundary's own normal, and the boundary runs at a right angle to that.
 */
function alongBoundary(
  region: RegionMap, x: number, y: number, colour: number, radius: number,
): number | null {
  const { width, height, index } = region;
  const same = (ax: number, ay: number): number => {
    const cx = Math.max(0, Math.min(width - 1, ax));
    const cy = Math.max(0, Math.min(height - 1, ay));
    return (index[cy * width + cx] ?? -1) === colour ? 1 : 0;
  };
  const r = Math.max(1, Math.round(radius));
  const gx = (same(x + r, y - r) + 2 * same(x + r, y) + same(x + r, y + r))
    - (same(x - r, y - r) + 2 * same(x - r, y) + same(x - r, y + r));
  const gy = (same(x - r, y + r) + 2 * same(x, y + r) + same(x + r, y + r))
    - (same(x - r, y - r) + 2 * same(x, y - r) + same(x + r, y - r));
  if (gx === 0 && gy === 0) return null;
  return Math.atan2(gy, gx) + Math.PI / 2;
}

/** One stitch: where it lies, which way, how long, and in which thread. */
export interface Stitch {
  x: number;
  y: number;
  angle: number;
  /**
   * ITS OWN LENGTH, IN WORKING PIXELS — not the plan's nominal span.
   *
   * A stitch cannot be longer than the shape it is filling. That is not a
   * style preference, it is the constraint, and ignoring it is what produced
   * the worst render this went through: a 17px span laid across a 14px letter
   * stroke sticks out at both ends, and with a hundred of them the word came
   * out looking shredded rather than stitched.
   *
   * So every stitch is cut to the room it actually has. In the middle of a
   * fill that is the full span; at the last row before an edge it is short,
   * which is exactly what the last row of a real fill does.
   */
  len: number;
  /** Index into the plan's `threads`. */
  thread: number;
}

export interface StitchPlan {
  width: number;
  height: number;
  threads: Thread[];
  stitches: Stitch[];
  /**
   * HOW MANY PIXELS OF THE ARTWORK CARRY THREAD, counted once.
   *
   * `coverage` is a byte per pixel and counting it is a quarter of a million
   * reads on a 512-square design. Every figure a workshop is told derives from
   * this number, and they are now computed PER PLACEMENT — up to twelve of
   * them on every render — so counting it in the measurement would make the
   * measurement quadratic in the thing that is already the slowest part of the
   * screen.
   *
   * It is placement-independent by definition: a design placed larger covers
   * more cloth, not more of itself.
   */
  coveredPx: number;
  /** Points on a colour boundary, with the direction the boundary RUNS —
   * the outline follows the shape, the way a real edging stitch does, rather
   * than being laid horizontally wherever the boundary happens to be. */
  outline: { x: number; y: number; thread: number; angle: number }[];
  /**
   * WHERE THREAD IS ALLOWED TO BE. 255 inside the artwork, 0 outside.
   *
   * Every stitch is centred on its cell and runs a full span, so at the edge
   * of a shape half of it hangs over the boundary. On a straight edge that is
   * invisible; on the outer curve of a ring the spans radiate and it fringes
   * the whole rim like a sunburst — clearly visible at any zoom, and the one
   * thing on the first render that did not look like work.
   *
   * Dilated by a couple of pixels rather than cut flush, because real
   * needlework does not have a razor edge either, and clipping exactly to the
   * silhouette trades a fringe for something that looks die-cut.
   */
  coverage: Uint8Array<ArrayBuffer>;
  span: number;
  gauge: number;
  style: EmbroideryStyle;
  /** How many separate pieces of the artwork the plan covers. */
  pieces: number;
  /**
   * HOW MANY OF THEM GOT NO STITCHES AT ALL — and it must be zero.
   *
   * This is the plan's own impossibility, reported rather than assumed. A
   * piece of the design receiving no stitch does not come out thin, it comes
   * out ABSENT, and nothing downstream can tell the difference between a shape
   * that was dropped and a shape that was never there. Counting it here is
   * what lets a test assert the guarantee instead of asserting that one
   * particular hairline in one particular fixture happened to survive.
   */
  unworked: number;
}

/**
 * THE PLAN. One stitch per cell of a grid whose spacing IS the density
 * setting, angled by the field, in the thread the designer chose for that
 * region.
 *
 * The rows are offset by half a pitch on alternate lines. Without it the
 * stitches line up into visible columns and the fill reads as a woven grid
 * rather than as needlework — a real fill staggers for exactly this reason.
 */
export function buildPlan(
  region: RegionMap, palette: PaletteEntry[], settings: EmbroiderySettings,
): StitchPlan {
  const pitch = PITCH[settings.density];
  const span = pitch * SPAN[settings.stitchLength];
  const gauge = pitch * GAUGE[settings.thickness];
  const shape = shapeField(region);
  const satinTo = SATIN_REACH[settings.style];
  const threads = palette.map((_, i) =>
    threadByKey(settings.threadKeys[i] ?? nearestThreadKey(palette[i]?.rgb ?? [0, 0, 0])));

  /* A flat fill is laid short and close, which is what makes it read as an
     even ground rather than as gloss. Satin and puff run the full span. */
  const reach = settings.style === 'flat' ? span * 0.78 : span;

  /*
   * ══ THE LATTICE IS pitch ACROSS AND span ALONG, NOT pitch BOTH WAYS ══
   *
   * This stepped by `pitch` on both axes, so the number of spans placed was
   * area / pitch^2 and STITCH LENGTH DID NOT ENTER IT AT ALL. Driving the
   * surface showed it directly: short, medium and long all reported 3,361.
   *
   * That is wrong independently of what any figure is called. A span is `span`
   * long; the next one along a row starts where the last one ended. At medium
   * density and medium length, span is 3.4x pitch — so every span was being
   * laid over 3.4 others, and a fixed area was taking 3.4x the spans it should.
   * Longer spans over a fixed area means FEWER of them, which is to say length
   * belongs in the denominator:
   *
   *     spans ≈ area / (pitch × span)        not  area / pitch²
   *
   * ── WHAT THIS LATTICE IS AND IS NOT ──
   *
   * ── AND THE STEP IS `span` ITSELF, NOT AN INTEGER MULTIPLE OF pitch ──
   *
   * The first version of this fix stepped an integer lattice by
   * `round(span / pitch)`, which is round(SPAN[stitchLength]) — 2, 3 and 5.
   * That quantisation is not a rounding detail, it is a FILL DEFECT:
   *
   *     setting   spacing     span length    result
   *     short     2 x pitch   2.4 x pitch    20% overlap
   *     medium    3 x pitch   3.4 x pitch    13% overlap
   *     long      5 x pitch   4.8 x pitch     4% GAP
   *
   * At `long` the spacing EXCEEDS the span, so the spans stop tiling their row
   * and the fill is silently sparser. Total thread laid fell about 20% from
   * short to long — the same cloth covered with less thread — which is a
   * defect a workshop finds on fabric, not on a screen.
   *
   * Stepping the position by `span` directly makes spans tile exactly
   * end-to-end at every setting. Total thread laid then depends on area and
   * pitch alone, and NOT on stitch length, which is the physical invariant:
   * the thread covers the same ground either way, and only the number of
   * penetrations changes.
   *
   * WHAT THIS LATTICE IS NOT: it stays axis-aligned while the stitch ANGLE
   * varies per point, so span spacing is exact for work running along x and
   * approximate elsewhere. That approximation was already here — the grid
   * never followed the angle field — and it does not affect DENSITY, which is
   * what every figure below depends on.
   */
  const rows = Math.max(1, Math.ceil(region.height / pitch));

  const stitches: Stitch[] = [];
  /** How many grid stitches each piece got. A piece that got none is one the
   * grid missed, whatever its measured thickness says. */
  const filled = new Int32Array(Math.max(1, shape.pieces));
  for (let cy = 0; cy < rows; cy += 1) {
    /*
     * ── A FOUR-STEP STAGGER, NOT A TWO ──
     *
     * Alternating rows by half a pitch is the obvious offset and it produces
     * BRICKWORK: every other row lines up, and on a large flat fill the eye
     * reads the courses immediately. It is the single thing that most made a
     * fill look printed rather than worked.
     *
     * A real tatami fill steps its rows through four phases for exactly this
     * reason — the pattern does not repeat until the fifth row, by which point
     * there is nothing for the eye to lock onto.
     */
    const stagger = (STAGGER[cy % 4] ?? 0) * pitch;
    for (let x = pitch / 2 + stagger; x < region.width; x += span) {
      const y = cy * pitch + pitch / 2;
      const px = Math.min(region.width - 1, Math.max(0, Math.round(x)));
      const py = Math.min(region.height - 1, Math.max(0, Math.round(y)));
      const p = py * region.width + px;
      const band = region.index[p] ?? -1;
      if (band < 0 || band >= threads.length) continue;

      /* ── SATIN ACROSS A COLUMN, OR A FILL ALONG A SHAPE ──
         Decided per PIECE and not per pixel, so there is no seam inside one
         shape where the answer changes. It is the decision a digitiser makes
         first and by eye: is this narrow enough to satin? */
      const id = shape.piece[p] ?? -1;
      const half = id < 0 ? 0 : shape.thickness[id] ?? 0;
      const across = half <= satinTo ? acrossColumn(shape, px, py) : null;
      const angle = across ?? (id < 0 ? DEFAULT_FILL_ANGLE : shape.axis[id] ?? DEFAULT_FILL_ANGLE);

      /* ── AND CUT TO THE ROOM IT HAS ──
         Twice the local half-width is the whole of the column at this point.
         The small addition is a real overhang: satin ends ON the edge, not a
         thread's width short of it, and stopping short leaves a pale rim. */
      const room = 2 * (shape.dist[p] ?? 0) + gauge * 0.7;
      const len = Math.max(gauge * 0.9, Math.min(reach, room));
      if (id >= 0) filled[id] = (filled[id] ?? 0) + 1;
      stitches.push({ x, y, angle, len, thread: band });
    }
  }

  /**
   * ── TOO THIN TO FILL IS WORKED AS A RUN, NOT LEFT OUT ──
   *
   * The fill above samples on a grid one pitch apart, so a shape NARROWER THAN
   * THAT can fall between two rows and receive no stitch at all. It does not
   * come out thin; it comes out ABSENT — a rule under a word disappeared
   * completely, and a shape silently vanishing is worse than a shape rendered
   * badly, because nothing on the screen says it happened.
   *
   * It is also the case with a real answer. A line too fine to fill is worked
   * as a RUN STITCH: one line of stitches following the shape, which is how a
   * hairline, a rule and very small lettering are actually digitised. So the
   * pixels along the middle of the shape — the ridge of the distance field,
   * which is its medial axis — carry a single run laid ALONG it.
   */
  const runGap = Math.max(2, span * 0.5);
  const runCols = Math.ceil(region.width / runGap);
  const runRows = Math.ceil(region.height / runGap);
  /**
   * SPACED PER PIECE, NOT ACROSS THE WHOLE DESIGN.
   *
   * The spacing grid was shared, so two separate thin shapes falling in one
   * cell collided and THE SECOND GOT NOTHING — on a word, two letters landed
   * in the same cell and one of them was simply not stitched. It is the exact
   * failure the run stitch exists to prevent, reintroduced by the thing that
   * spaces it out, and it does not show on a fixture whose thin shapes are far
   * apart. Keying by piece makes one shape's spacing another shape's business
   * never.
   */
  const cells = Math.max(1, runCols * runRows);
  const taken = new Set<number>();
  for (let y = 0; y < region.height; y += 1) {
    for (let x = 0; x < region.width; x += 1) {
      const p = y * region.width + x;
      const band = region.index[p] ?? -1;
      if (band < 0 || band >= threads.length) continue;
      const id = shape.piece[p] ?? -1;
      if (id < 0) continue;
      if ((shape.thickness[id] ?? 0) >= pitch && (filled[id] ?? 0) > 0) continue;

      /* The middle of the shape, and nowhere else: a pixel no lower than any
         of its four neighbours is on the ridge. On a bar five pixels across
         that is the centre line, which is exactly where a run belongs. */
      const d = shape.dist[p] ?? 0;
      if (x > 0 && (shape.dist[p - 1] ?? 0) > d) continue;
      if (x < region.width - 1 && (shape.dist[p + 1] ?? 0) > d) continue;
      if (y > 0 && (shape.dist[p - region.width] ?? 0) > d) continue;
      if (y < region.height - 1 && (shape.dist[p + region.width] ?? 0) > d) continue;

      const cell = id * cells + Math.floor(y / runGap) * runCols + Math.floor(x / runGap);
      if (taken.has(cell)) continue;
      taken.add(cell);

      /* Along the shape, which is a right angle from across it. */
      const across = acrossColumn(shape, x, y);
      const along = across === null
        ? shape.axis[id] ?? DEFAULT_FILL_ANGLE
        : across + Math.PI / 2;
      stitches.push({ x, y, angle: along, len: runGap * 1.25, thread: band });
    }
  }

  /* ── THE OUTLINE ──
     Where one thread meets another, or meets nothing. Real work is edged, and
     an un-edged fill reads as a printed shape however good the fill is. */
  const outline: { x: number; y: number; thread: number; angle: number }[] = [];
  const step = Math.max(1, Math.round(pitch * 0.6));
  /**
   * ── A SHAPE TOO SMALL TO EDGE IS LEFT UNEDGED ──
   *
   * An edging run is thread laid INSIDE the shape it edges, so a shape
   * narrower than the run has no room for one and the run simply replaces it.
   * That is not a subtle degradation: on a word set small, the counters of the
   * letters and the tips of a rule came out as grey and black blobs, because
   * every one of them was a shape a couple of pixels across wearing a border
   * six pixels wide. Half a gauge of half-width is the least a run can sit in.
   *
   * A shape under it still gets its FILL. It comes out thin and plain, which
   * is what a design element too fine to embroider actually looks like worked
   * — and is the honest answer rather than a decorated one.
   */
  const minEdged = gauge * 0.55;
  for (let y = 0; y < region.height; y += step) {
    for (let x = 0; x < region.width; x += step) {
      const p = y * region.width + x;
      const here = region.index[p] ?? -1;
      if (here < 0 || here >= threads.length) continue;
      const right = x + step < region.width ? region.index[p + step] ?? -1 : -1;
      const down = y + step < region.height ? region.index[p + step * region.width] ?? -1 : -1;
      if (right === here && down === here) continue;
      const id = shape.piece[p] ?? -1;
      if (id < 0 || (shape.thickness[id] ?? 0) < minEdged) continue;
      const along = alongBoundary(region, x, y, here, step);
      /* No readable normal means this is not a boundary a stitch could follow
         — a single stray pixel of another colour. Edging it would put one
         crossways tick in the middle of a clean fill. */
      if (along === null) continue;
      outline.push({ x, y, thread: here, angle: along });
    }
  }

  /* Counted over BOTH passes: the grid fill and the runs. */
  const worked = new Uint8Array(Math.max(1, shape.pieces));
  for (const st of stitches) {
    const px = Math.min(region.width - 1, Math.max(0, Math.round(st.x)));
    const py = Math.min(region.height - 1, Math.max(0, Math.round(st.y)));
    const id = shape.piece[py * region.width + px] ?? -1;
    if (id >= 0) worked[id] = 1;
  }
  let unworked = 0;
  for (let i = 0; i < shape.pieces; i += 1) if (worked[i] !== 1) unworked += 1;

  /* ONE PASS, HERE, because the mask is built here and read by every
     placement's measurement. See `StitchPlan.coveredPx`. */
  const coverage = coverageOf(region, 2);
  let coveredPx = 0;
  for (let i = 0; i < coverage.length; i += 1) if ((coverage[i] ?? 0) > 0) coveredPx += 1;

  return {
    width: region.width,
    height: region.height,
    threads,
    stitches,
    outline,
    coverage,
    coveredPx,
    span,
    gauge,
    style: settings.style,
    pieces: shape.pieces,
    unworked,
  };
}

/** The stitched area, grown by `grow` pixels. A separable pass each way, which
 * is what keeps it linear in the radius rather than quadratic. */
export function coverageOf(region: RegionMap, grow: number): Uint8Array<ArrayBuffer> {
  const { width, height, index } = region;
  let mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) mask[i] = (index[i] ?? -1) >= 0 ? 255 : 0;
  if (grow <= 0) return mask;

  for (const horizontal of [true, false]) {
    const out = new Uint8Array(mask.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let on = 0;
        for (let d = -grow; d <= grow && on === 0; d += 1) {
          const xx = horizontal ? x + d : x;
          const yy = horizontal ? y : y + d;
          if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue;
          if ((mask[yy * width + xx] ?? 0) > 0) on = 255;
        }
        out[y * width + x] = on;
      }
    }
    mask = out;
  }
  return mask;
}

/** Where the design sits on the garment. Fractions of the garment frame, so a
 * saved placement survives the preview being drawn at any size. */
export interface Placement {
  /**
   * A STABLE IDENTITY, MINTED ONCE AND NEVER DERIVED FROM A POSITION.
   *
   * Placements are added, removed and reordered while somebody works, so an
   * index is not an identity: it names a different placement the moment the
   * list changes, and it does so silently. CLAUDE.md records both halves of
   * what that costs — a test that seeded one costume and clicked another, and
   * a palette row whose React key was the word being typed, which unmounted
   * the input on every keystroke and kept only the first character.
   *
   * It is also the React key for the placement list, which is the reason it
   * must not be rebuilt from anything the user can change.
   */
  id: string;
  preset: PlacementPreset;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

/** See MAX_PLACEMENTS in apps/api/src/routes/costumes.ts — the cap is the
 * API's, and this is the copy the studio stops adding at. */
export const MAX_PLACEMENTS = 12;

/**
 * A fresh placement identity.
 *
 * `crypto.randomUUID` needs a secure context and the studio is behind a login,
 * but a preview rendered over plain http during development would throw. The
 * fallback is not security-sensitive: this id is compared for equality inside
 * one costume's list and is never a secret, a key or a database reference.
 */
export function newPlacementId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export type PlacementPreset =
  | 'left-chest' | 'right-chest' | 'centre-chest' | 'sleeve' | 'back' | 'custom';

export const PLACEMENT_PRESETS: { key: PlacementPreset; label: string; x: number; y: number; scale: number }[] = [
  { key: 'left-chest', label: 'Left chest', x: 0.375, y: 0.335, scale: 0.16 },
  { key: 'right-chest', label: 'Right chest', x: 0.625, y: 0.335, scale: 0.16 },
  { key: 'centre-chest', label: 'Centre chest', x: 0.5, y: 0.40, scale: 0.34 },
  { key: 'sleeve', label: 'Sleeve', x: 0.208, y: 0.325, scale: 0.11 },
  { key: 'back', label: 'Back', x: 0.5, y: 0.36, scale: 0.44 },
  { key: 'custom', label: 'Custom', x: 0.5, y: 0.45, scale: 0.28 },
];

/**
 * THE OPENING PLACEMENT, AS A FUNCTION RATHER THAN A CONSTANT.
 *
 * It was a shared constant, and it cannot stay one: every placement minted
 * from it would carry the SAME id, and two list entries with one identity are
 * one entry to React, to the per-placement figures and to anything that
 * removes one of them. The call site mints its own.
 */
export function defaultPlacement(): Placement {
  return { id: newPlacementId(), preset: 'left-chest', x: 0.375, y: 0.335, scale: 0.16, rotation: 0 };
}

/**
 * The stitch styles, with the names a costume department uses for them.
 *
 * This lives beside `PLACEMENT_PRESETS` rather than inside the studio because
 * the studio is no longer the only screen that names a style: the costume
 * specification names one too, and two tables would be two spellings of one
 * fact — the kind that agree until somebody renames a row in one of them.
 */
export const STYLE_OPTIONS: { key: EmbroideryStyle; label: string; note: string }[] = [
  { key: 'flat', label: 'Flat', note: 'Even fill, one direction' },
  { key: 'satin', label: 'Satin', note: 'Glossy, follows the shape' },
  { key: 'puff', label: '3D Puff', note: 'Raised, deeper shadow' },
];

export function styleLabel(style: EmbroideryStyle): string {
  return STYLE_OPTIONS.find((s) => s.key === style)?.label ?? style;
}

export function placementLabel(preset: PlacementPreset): string {
  return PLACEMENT_PRESETS.find((p) => p.key === preset)?.label ?? 'Custom';
}

/**
 * One line naming a saved design: what it is, how it is worked, in how many
 * threads, and where on the garment.
 *
 * The studio and the costume specification both say this, and they must say it
 * the same way — a supervisor reading "3D Puff" on one screen and "Puff" on the
 * other has to work out whether those are two settings.
 *
 * The space before "thread" is non-breaking: the count and its unit are one
 * word to a reader, and the specification panel is narrow enough to part them.
 */
export function describeDesign(design: {
  sourceName: string | null;
  style: EmbroideryStyle;
  threadKeys: string[];
  placements: { preset: PlacementPreset }[];
}): string {
  const threads = design.threadKeys.length;
  return [
    design.sourceName ?? 'A design',
    styleLabel(design.style),
    `${threads}\u00a0thread${threads === 1 ? '' : 's'}`,
    describePlacements(design.placements),
  ].join(' · ');
}

/**
 * WHERE THE DESIGN IS WORKED, IN THE ORDER THE LIST HOLDS.
 *
 * A single placement reads exactly as it did before this became a list, and
 * that is load-bearing rather than tidy: the sheet hub pins the entire summary
 * sentence with an anchored regex, so a lone placement rendering as "Left
 * chest, and 0 more" would be a behaviour change dressed as a format change.
 *
 * Joined with "+" because two placements are two pieces of work, not a list of
 * attributes — a comma reads as alternatives, and these are both being made.
 */
export function describePlacements(placements: { preset: PlacementPreset }[]): string {
  /* An empty list cannot come from the API, which always stores at least one.
     It can come from a half-built object in a test or a page mid-render, and
     "nowhere" is the honest word for it rather than an empty string that would
     leave a dangling separator. */
  if (placements.length === 0) return 'no placement';
  return placements.map((p) => placementLabel(p.preset)).join(' + ');
}

/**
 * Move a placement onto a preset, KEEPING ITS IDENTITY.
 *
 * The id is a required argument rather than minted here, because choosing
 * "Back" for an existing placement re-sites that placement — it does not
 * create a second one. Minting here would have made every preset click look
 * like a new placement to the list.
 */
export function presetPlacement(preset: PlacementPreset, id: string): Placement {
  const found = PLACEMENT_PRESETS.find((p) => p.key === preset) ?? PLACEMENT_PRESETS[0]!;
  return { id, preset, x: found.x, y: found.y, scale: found.scale, rotation: 0 };
}

/* ═══════════════════════════════════════════════════════════════════════════
   WHAT A WORKSHOP CAN BE TOLD, AND WHAT IT CANNOT
   ═══════════════════════════════════════════════════════════════════════════

   ── THE DIVIDING LINE, AND WHY IT IS WHERE IT IS ──

   `plan.stitches` is a BAG OF MARKS. Each element is a span — a centre, an
   angle and a length — and the bag is unordered and unconnected. There is no
   sequence, no travel between spans, no jump stitches, no tie-offs, no colour
   changes. A machine stitch count counts a PATH.

   NO SCALAR CONVERTS ONE INTO THE OTHER. They are different kinds of quantity,
   not the same quantity measured well and badly. So this module reports a
   machine-comparable stitch count NOWHERE, and reports no run time, because
   run time is a count divided by a machine's stitches-per-minute and the count
   does not exist.

   Quoting a tolerance on such a figure would be worse than quoting the figure:
   a tolerance says "this is the right kind of number, measured imprecisely",
   and it is not the right kind of number.

   ── WHAT SURVIVES THE ABSENCE OF A PATH ──

   Area, coverage and thread length are properties of the SET of spans. They do
   not care in what order the spans are worked, so they are exactly as true for
   a bag as for a path. Thread length is the strongest of the three: it is what
   a workshop actually buys against.
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * The garment measurement every placement is sized against.
 *
 * A placement's `scale` is a fraction of the GARMENT FRAME, which is a preview
 * image and has no real size. So a real millimetre figure needs one real
 * garment measurement, and this is it: the chest width the frame represents.
 *
 * 480mm is a mid-size adult chest width laid flat (a 96cm chest circumference,
 * halved). It is AN ASSUMPTION, it is the designer's to change, and every
 * figure derived from it moves when it does — which is why the screen states
 * it next to the figures rather than burying it here.
 */
export const GARMENT_CHEST_MM = 480;

/**
 * How much thread one needle penetration consumes beyond the surface path.
 *
 * The needle carries thread down through the fabric and back; the thread that
 * goes through is not on the face and is not in the span length. Two
 * penetrations per span, each pulling roughly one fabric thickness down and
 * one back.
 *
 * FABRIC_MM IS AN ASSUMPTION AND IS NAMED AS ONE. 0.5mm is a mid-weight woven
 * — a drill or a canvas is thicker, a shirting thinner. It is stated beside
 * the figure it moves, and a workshop that knows its cloth can discount it:
 * the surface path is reported separately for exactly that reason.
 */
export const FABRIC_MM = 0.5;
export const PENETRATION_MM = 4 * FABRIC_MM;

/** One colour's share of the work, in units a workshop buys and plans against. */
export interface ThreadConsumption {
  /*
   * ══ THE ROW'S IDENTITY, BECAUSE THE THREAD KEY COLLIDES ══
   *
   * `buildPlan` builds its threads with `palette.map`, so a plan thread index
   * IS a palette row index. `threadKey` is NOT an identity: two palette
   * colours can both be nearest the same spool, and the studio already knows
   * it — `threadCount` dedupes the keys to count spools. A UI row matched by
   * key would then render its NEIGHBOUR's thread length, silently, and only
   * for designs where two colours happen to land on one cone.
   */
  planThreadIndex: number;
  threadKey: string;
  threadName: string;
  /** Spans, NEVER called stitches. See the header. */
  spans: number;
  /** The path the needle traces on the FACE of the cloth. Exact, given scale. */
  surfaceMm: number;
  /** The allowance alone, so a workshop that knows its cloth can discount it. */
  penetrationMm: number;
  /** Surface path plus the penetration allowance. The buying figure. */
  totalMm: number;
  /** Area the thread actually covers, span length x drawn width. */
  areaMm2: number;
}

export interface DesignMeasurements {
  /** The placed size of the design on the garment. */
  widthMm: number;
  heightMm: number;
  /** The garment measurement everything was sized against, carried so the
   * screen can state the assumption beside the figures it produced. */
  garmentChestMm: number;
  /** The density this is modelled at, in real millimetres — held constant as
   * the design is placed larger, which is what re-digitising does. */
  pitchMm: number;
  spanMm: number;
  gaugeMm: number;
  /** The widest satin column AT THIS PLACEMENT. The plan decides satin in
   * design pixels, so this is where the engine's own 10mm cap is actually
   * tested. */
  satinColumnMm: number;
  exceedsSatinCap: boolean;
  perThread: ThreadConsumption[];
  totalSpans: number;
  totalSurfaceMm: number;
  totalPenetrationMm: number;
  totalThreadMm: number;
  totalAreaMm2: number;
  /** Covered area over the design's bounding box. A ratio, not a percentage of
   * anything a machine would recognise. */
  coverage: number;
}

/**
 * Measure a plan as placed.
 *
 * EVERY FIGURE SCALES WITH THE PLACEMENT, which is the second modelling error
 * this fixes. A sleeve badge at scale 0.11 and a back panel at 0.44 differ by
 * sixteen times in area, and before this they reported identical numbers.
 *
 * The arithmetic, in full:
 *
 *     widthMm   = placement.scale x garmentChestMm
 *     mmPerPx   = widthMm / plan.width
 *     surfaceMm = Σ span.len x mmPerPx
 *     totalMm   = surfaceMm + spans x PENETRATION_MM
 *     areaMm2   = Σ (span.len x gauge) x mmPerPx²
 *
 * `gauge` is the drawn width of a span. It is NOT a thread diameter — at
 * medium density it implies 1.07mm where 40wt thread is 0.30-0.40mm — so
 * `areaMm2` is the area the DRAWING covers, which is the honest reading of a
 * coverage figure taken off a picture.
 */
export function measureDesign(
  plan: StitchPlan,
  placement: { scale: number },
  settings: EmbroiderySettings,
  garmentChestMm: number = GARMENT_CHEST_MM,
): DesignMeasurements {
  const widthMm = Math.max(1, placement.scale * garmentChestMm);
  const mmPerPx = widthMm / Math.max(1, plan.width);
  const heightMm = plan.height * mmPerPx;

  /*
   * ══ THE DENSITY IS HELD IN REAL MILLIMETRES, NOT SCALED WITH THE PICTURE ══
   *
   * This is the correction that matters most on this branch, and it was found
   * by asking what the figures imply rather than by reading them.
   *
   * The earlier version derived thread from the preview's spans and scaled
   * them linearly, so a back panel at four times the width reported four times
   * the thread while covering SIXTEEN times the area — i.e. it claimed the
   * same design is filled sixteen times more sparsely when placed larger.
   * A workshop quoting from that RUNS SHORT, by about four times on a large
   * placement.
   *
   * THE ENGINE'S OWN CONSTANT SETTLES IT. SATIN_CAP_MM is 10mm because
   * commercial practice stops satin there. The plan decides satin in DESIGN
   * pixels, so the cap binds only at one particular size — and the rule is
   * exact, artwork-independent, and not a table of presets:
   *
   *     natural size  = plan.width x MM_PER_PX        the design at the engine's scale
   *     satin column  = 2 x SATIN_HALF_WIDTH x MM_PER_PX x (placed / natural)
   *                   = 10.156mm x (placed / natural)
   *
   * SO THE CAP IS PASSED WHENEVER THE DESIGN IS PLACED ABOVE 98.5% OF ITS OWN
   * NATURAL SIZE, and the amount over is exactly proportional. Verified against
   * five rendered readings across two artwork sizes, agreeing to the printed
   * digit; the preset table is in `docs/embroidery-production-2026-10-07.md`,
   * where the artwork size it is conditioned on is stated with it.
   *
   * Most presets place a design above its natural size, so a workshop would be
   * looking at satin columns two and three times the commercial limit. It will
   * not sew those; it RE-DIGITISES, which preserves density and re-decides
   * satin against tatami.
   *
   * So that is what these figures model. Row spacing and span length are held
   * at their real millimetre values — the design-space ones, which are the
   * intended density — and the counts follow from the AREA actually covered.
   * Everything then scales with area, which is the physics.
   */
  const pitchMm = PITCH[settings.density] * MM_PER_PX;
  const spanMm = PITCH[settings.density] * SPAN[settings.stitchLength] * MM_PER_PX;
  const gaugeMm = PITCH[settings.density] * GAUGE[settings.thickness] * MM_PER_PX;

  /* COVERED AREA FROM THE MASK, NOT FROM THE SPANS. Summing span x gauge
     double-counts wherever spans overlap, and they overlap wherever a shape is
     worked in more than one direction. The mask is one byte per pixel of the
     artwork, so this is exact — and it is counted once, in `buildPlan`,
     because this function now runs once per placement on every render. */
  const coveredMm2 = plan.coveredPx * mmPerPx * mmPerPx;

  /* Rows pitchMm apart across an area means total row length = area / pitchMm,
     and a row is covered end to end by spans, so that IS the surface thread. */
  const totalSurfaceMm = coveredMm2 / Math.max(0.001, pitchMm);
  const totalSpans = Math.round(coveredMm2 / Math.max(0.001, pitchMm * spanMm));

  /* PER COLOUR, APPORTIONED BY DRAWN SHARE. The mask does not carry a thread
     index, so each colour's share of the covered area is taken from its share
     of Σ(span length). The TOTAL is exact; the split is an apportionment and
     is named as one. */
  const byThread = new Map<number, number>();
  let lenAll = 0;
  for (const st of plan.stitches) {
    byThread.set(st.thread, (byThread.get(st.thread) ?? 0) + st.len);
    lenAll += st.len;
  }

  const perThread: ThreadConsumption[] = [];
  for (const [index, lenPx] of [...byThread.entries()].sort((a, b) => b[1] - a[1])) {
    const thread = plan.threads[index];
    if (thread === undefined) continue;
    const share = lenAll > 0 ? lenPx / lenAll : 0;
    const surfaceMm = totalSurfaceMm * share;
    const spans = Math.round(totalSpans * share);
    perThread.push({
      planThreadIndex: index,
      threadKey: thread.key,
      threadName: thread.name,
      spans,
      surfaceMm,
      penetrationMm: spans * PENETRATION_MM,
      totalMm: surfaceMm + spans * PENETRATION_MM,
      areaMm2: coveredMm2 * share,
    });
  }

  /* THE CAP, CHECKED WHERE IT ACTUALLY APPLIES. SATIN_HALF_WIDTH is a
     design-space pixel count; what matters is the column it becomes once
     placed. */
  const satinColumnMm = 2 * SATIN_HALF_WIDTH * mmPerPx;

  return {
    widthMm,
    heightMm,
    garmentChestMm,
    pitchMm,
    spanMm,
    gaugeMm,
    satinColumnMm,
    exceedsSatinCap: satinColumnMm > SATIN_CAP_MM,
    perThread,
    totalSpans,
    totalSurfaceMm,
    totalPenetrationMm: totalSpans * PENETRATION_MM,
    totalThreadMm: totalSurfaceMm + totalSpans * PENETRATION_MM,
    totalAreaMm2: coveredMm2,
    coverage: coveredMm2 / Math.max(1, widthMm * heightMm),
  };
}
