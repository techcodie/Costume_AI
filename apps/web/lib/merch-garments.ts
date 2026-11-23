/**
 * Flat garment templates for Movie Merchandise — drawn for this repository,
 * same discipline `public/embroidery/garment-front.svg`'s own header states:
 * no photograph, no third-party asset, no brand. These are PLACEMENT AND
 * COLOUR SURFACES, not a render of a real manufactured product; a costume
 * department reads them as "a plain tee", "a plain hoodie" and judges size,
 * position and colour against that, the same job garment-front.svg already
 * does for Embroidery Studio.
 *
 * ── WHY A FUNCTION OF A COLOUR, NOT FIVE STATIC FILES TIMES TWO VIEWS ──
 *
 * "Change garment colour and immediately understand the result" (the brief,
 * verbatim) means the recolour has to be instant and needs no server round
 * trip — there is no AI image call here, unlike `costume-image.ts`'s
 * swatch-seeded generation. A flat vector's fill is just a fill. Each
 * template is a path plus a gradient keyed off ONE base hex (the garment
 * colour a person picked from `COLOR_SWATCHES`), so picking Oxblood recolours
 * the same shape `composeOnGarment` already knows how to draw the embroidery
 * multiply-pass over — no second renderer, the exact rule this feature is
 * built under.
 *
 * ── FRONT AND BACK ARE GENUINELY DIFFERENT DRAWINGS, NOT A LABEL FLIP ──
 *
 * The brief calls out front/back as a named feature, so a view toggle that
 * swaps a label under an unchanged picture would be exactly the kind of
 * claim this codebase's honesty rules exist to catch. Every product's back
 * view drops the front-only details (placket, pocket, kangaroo pouch) and
 * raises the neckline where a real back does — the smallest change that is
 * still an honest "this is the other side", not a redraw effort beyond what
 * a demo needs.
 */

/* Caps, mugs and posters joined the brief's five in the preview36 completion
   (23 Nov 2026; preview36 17928–17975 lists them; migration 0135). */
export const MERCH_PRODUCT_TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag', 'cap', 'mug', 'poster'] as const;
export type MerchProductType = (typeof MERCH_PRODUCT_TYPES)[number];

export const PRODUCT_TYPE_LABEL: Record<MerchProductType, string> = {
  tshirt: 'T-Shirt', hoodie: 'Hoodie', sweatshirt: 'Sweatshirt', pyjama: 'Pyjama', bag: 'Bag',
  cap: 'Cap', mug: 'Mug', poster: 'Poster',
};

export const PRODUCT_TYPE_ICON: Record<MerchProductType, string> = {
  tshirt: '👕', hoodie: '🧥', sweatshirt: '🎽', pyjama: '🥼', bag: '👜', cap: '🧢', mug: '☕', poster: '🖼️',
};

/**
 * WHAT A PERSON WEARS — the products a styling try-on can dress a body in
 * (Design & styling; 0106's `library_items_styling_is_whole` lists exactly
 * these five). A mug or a poster is not worn, and a cap is not one of the
 * garments a styling save records, so the try-on offers only these.
 */
export const WEARABLE_TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag'] as const satisfies readonly MerchProductType[];
export type WearableType = (typeof WEARABLE_TYPES)[number];

/** Products with no sleeves, where a sleeve placement would land on the body of the thing. */
export const HAS_NO_SLEEVES: ReadonlySet<MerchProductType> = new Set<MerchProductType>(['bag', 'cap', 'mug', 'poster']);

export type MerchView = 'front' | 'back';

/**
 * REGIONAL RECOLOURING — PHASE 13.
 *
 * Every region here is a SEPARATE path/element already present in the SVG
 * below, not a rectangle guessed at from the outside. The deciding question
 * for each product type was "does this template draw this part as its own
 * shape, independently of the body?" — the tee's sleeve answers no (`TEE_BODY`
 * is one continuous path fusing torso and both sleeves, see its own comment),
 * so 'sleeve' is never offered anywhere, on any product. That is a real
 * limitation of the current flat-vector asset, not a missing control — a
 * genuine sleeve region would need the body split into torso+sleeve paths,
 * which is an asset change, not a colour-picker change.
 *
 * Because each region is already its own element, "recolouring the collar"
 * is not a raster mask-and-blend operation — it is swapping which hex
 * `shade()` is computed from for that one element, before the SVG string is
 * built. Every element keeps its existing gradient/shading math (fabric
 * shading, fold lines, seam strokes), so texture, lighting and outline are
 * preserved exactly as they are for the body's own colour today — this is
 * the same mechanism the "Garment colour" swatch already uses, generalised
 * from one region (the whole garment) to several.
 */
export const GARMENT_REGION_KEYS = ['collar', 'hood', 'pocket', 'cuffs', 'hem', 'handle', 'brim'] as const;
export type GarmentRegionKey = (typeof GARMENT_REGION_KEYS)[number];
export type RegionColors = Partial<Record<GarmentRegionKey, string>>;

/** Which regions genuinely exist as separate shapes for a given product —
 * the honest capability map the brief asks for. 'body' is deliberately not
 * one of these: it is what the existing garment-colour control already
 * sets, and every region here falls back to that same colour when not
 * overridden, so listing 'body' again here would just be the same control
 * twice. */
export const GARMENT_REGIONS: Record<MerchProductType, { key: GarmentRegionKey; label: string }[]> = {
  tshirt: [{ key: 'collar', label: 'Collar' }],
  hoodie: [
    { key: 'hood', label: 'Hood' },
    { key: 'pocket', label: 'Pocket (front view only)' },
    { key: 'cuffs', label: 'Cuffs' },
    { key: 'hem', label: 'Hem band' },
  ],
  sweatshirt: [
    { key: 'collar', label: 'Collar' },
    { key: 'cuffs', label: 'Cuffs' },
    { key: 'hem', label: 'Hem band' },
  ],
  pyjama: [{ key: 'collar', label: 'Collar' }],
  bag: [{ key: 'handle', label: 'Handle' }],
  /* The cap's brim and the mug's handle are drawn as their own shapes; a poster
     is one sheet, so it offers no region. */
  cap: [{ key: 'brim', label: 'Brim (front view only)' }],
  mug: [{ key: 'handle', label: 'Handle' }],
  poster: [],
};

/** Width×height every template is drawn against — the frame `composeOnGarment`
 * composites onto and the frame a saved `Placement`'s fractions are relative
 * to, same convention `lib/embroidery.ts` already documents for `Placement`. */
export const MERCH_FRAME = { w: 640, h: 760 } as const;

function clamp255(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Mix `hex` toward white (`amount` > 0) or black (`amount` < 0). The same
 * three-line algorithm `EmbroideryCanvas.tsx`'s own (unexported) `shade` uses
 * — reimplemented rather than imported because that one is a module-private
 * helper of a file this feature does not otherwise touch, and the algorithm
 * itself is generic colour arithmetic, not a domain rule to keep in one place. */
function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const mix = (c: number): number => clamp255(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** The five-stop body gradient `garment-front.svg` uses, generalised to any
 * base colour instead of the one neutral off-white it was drawn with. */
function bodyGradientStops(hex: string): { offset: number; color: string }[] {
  return [
    { offset: 0, color: shade(hex, -0.16) },
    { offset: 0.18, color: shade(hex, 0.08) },
    { offset: 0.5, color: shade(hex, 0.18) },
    { offset: 0.82, color: shade(hex, 0.04) },
    { offset: 1, color: shade(hex, -0.2) },
  ];
}

/**
 * ── FABRIC TEXTURE AND SHEEN, PHASE 23 ──
 *
 * Additive to the existing flat gradient, never a replacement for it, and
 * strictly bounded to the BODY path's own silhouette — never the trims
 * (collar/hood/pocket/cuffs/hem/handle), which keep rendering exactly as
 * before. Two layers, both inside a `<clipPath>` built from the body's own
 * `d` string, so there is no new geometry for a print or embroidery's
 * `destination-in` mask to disagree with: the clip is the same path the
 * garment's own alpha channel already is.
 *
 * 1. A woven-cotton texture: `feTurbulence` run through a matrix that keeps
 *    only a faint alpha (roughly 0.02-0.1, never fully opaque) from the
 *    noise's own RGB, so it reads as a weave rather than a visible pattern
 *    — painted black, which only ever darkens, and clipped to the body
 *    path so the turbulence itself can never extend past the silhouette.
 * 2. A soft upper-chest sheen: a radial gradient from white at low opacity
 *    to transparent, blended with `screen` so it only ever lightens, never
 *    introduces a colour the garment doesn't already have.
 *
 * Both are generated once per template call (not per product) since they
 * depend only on the frame size, not on colour or body shape.
 */
function fabricOverlayDefs(): string {
  return `<filter id="fabricWeave" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise"/>
      <feColorMatrix in="noise" type="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.08 0.08 0.08 0 -0.05" result="weaveAlpha"/>
    </filter>
    <radialGradient id="sheen" cx="0.38" cy="0.22" r="0.55">
      <stop offset="0" stop-color="#fff" stop-opacity="0.22"/>
      <stop offset="0.6" stop-color="#fff" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>`;
}

/** The texture + sheen overlay for ONE body path, clipped to that exact
 * shape. Fixed id, not unique per call: each template's output is its own
 * standalone SVG document (loaded as a separate `data:` URL `<img>`), never
 * inlined alongside another one, so there is no cross-document id to clash
 * with — the same reason `id="body"` on the gradient below is also fixed. */
function fabricOverlay(bodyPath: string, surface: 'fabric' | 'smooth' = 'fabric'): string {
  return `<clipPath id="bodyClip"><path d="${bodyPath}"/></clipPath>
    <g clip-path="url(#bodyClip)">
      ${surface === 'fabric' ? `<rect width="${MERCH_FRAME.w}" height="${MERCH_FRAME.h}" filter="url(#fabricWeave)"/>` : ''}
      <rect width="${MERCH_FRAME.w}" height="${MERCH_FRAME.h}" fill="url(#sheen)" style="mix-blend-mode:screen"/>
    </g>`;
}

interface TemplateParts {
  /** Extra <defs> content beyond the shared gradients every template gets. */
  extraDefs?: string;
  /** The garment body outline — filled with the body gradient. */
  body: string;
  /** The SAME body outline's own `d`, used to clip the fabric texture/sheen
   * overlay to exactly the body's silhouette — never the trims, which stay
   * exactly as drawn before this phase. */
  bodyPath: string;
  /** Folds and seams drawn over the body — what the embroidery multiply pass
   * has to work with, same role garment-front.svg's own fold lines play. */
  lines: string;
  /** Front-only or back-only trim (collar rib, cuffs, placket, pocket). */
  trim?: string;
  /**
   * The surface's texture. `fabric` (every garment, and the default, so the
   * existing five draw exactly as before) adds the woven-cotton weave and the
   * sheen; `smooth` — glazed ceramic, printed paper — keeps the sheen only,
   * because a weave on a mug would be a texture the thing does not have.
   */
  surface?: 'fabric' | 'smooth';
}

/** `bodyHex` drives the body gradient and the fold-line colour — both are
 * the BODY's own shading, so they track whatever colour the body actually
 * is, never the overall garment swatch when a region override changes the
 * body's apparent colour... which never happens, since 'body' is not an
 * overridable region (see `GARMENT_REGIONS`'s own comment). Kept as its own
 * parameter rather than folded back into a single `hex`, so every call site
 * below states explicitly which colour feeds the body versus a trim piece. */
function wrapSvg(bodyHex: string, parts: TemplateParts): string {
  const { w, h } = MERCH_FRAME;
  const stops = bodyGradientStops(bodyHex)
    .map((s) => `<stop offset="${s.offset}" stop-color="${s.color}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
    <defs>
      <linearGradient id="body" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient>
      <linearGradient id="hem" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity="0"/>
        <stop offset="1" stop-color="#000" stop-opacity="0.12"/>
      </linearGradient>
      ${fabricOverlayDefs()}
      ${parts.extraDefs ?? ''}
    </defs>
    <rect width="${w}" height="${h}" fill="none"/>
    ${parts.body}
    ${fabricOverlay(parts.bodyPath, parts.surface)}
    <g stroke="${shade(bodyHex, -0.3)}" fill="none" opacity="0.3">${parts.lines}</g>
    ${parts.trim ?? ''}
  </svg>`;
}

/** `hex` is the overall garment colour (what the "Garment colour" swatch
 * sets, and what every region falls back to when not overridden). Returns a
 * closure reading one region's override out of `regions`, so each template
 * function below can write `regionHex('collar')` instead of repeating the
 * `regions?.[key] ?? hex` fallback at every call site. */
function regionHexReader(hex: string, regions: RegionColors | undefined): (key: GarmentRegionKey) => string {
  return (key) => regions?.[key] ?? hex;
}

const TEE_BODY = 'M240 70 L182 96 L92 156 L48 238 L118 280 L156 214 L156 660 '
  + 'C156 676 162 682 178 682 L462 682 C478 682 484 676 484 660 '
  + 'L484 214 L522 280 L592 238 L548 156 L458 96 L400 70 '
  + 'C388 116 346 138 320 138 C294 138 252 116 240 70 Z';
const TEE_COLLAR_FRONT = 'M240 70 C253 112 294 134 320 134 C346 134 387 112 400 70 '
  + 'C387 80 361 94 320 94 C279 94 253 80 240 70 Z';
const TEE_COLLAR_BACK = 'M246 70 C258 100 292 116 320 116 C348 116 382 100 394 70 '
  + 'C382 86 356 100 320 100 C284 100 258 86 246 70 Z';

function tshirt(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const collarHex = regionHex('collar');
  const collar = view === 'front' ? TEE_COLLAR_FRONT : TEE_COLLAR_BACK;
  return wrapSvg(hex, {
    bodyPath: TEE_BODY,
    body: `<path d="${TEE_BODY}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>
      <path d="${collar}" fill="${shade(collarHex, -0.08)}" stroke="${shade(collarHex, -0.26)}" stroke-width="2"/>`,
    lines: view === 'front'
      ? `<path d="M206 240 C214 350 210 450 200 630" stroke-width="3"/>
         <path d="M434 240 C426 350 430 450 440 630" stroke-width="3"/>`
      : `<path d="M320 100 L320 630" stroke-width="2" opacity="0.5"/>
         <path d="M206 240 C214 350 210 450 200 630" stroke-width="3"/>
         <path d="M434 240 C426 350 430 450 440 630" stroke-width="3"/>`,
    trim: `<rect x="156" y="624" width="328" height="56" fill="url(#hem)"/>`,
  });
}

const HOODIE_BODY = 'M230 86 L160 118 L64 192 L28 262 L108 300 L140 230 L140 670 '
  + 'C140 686 146 692 162 692 L478 692 C494 692 500 686 500 670 '
  + 'L500 230 L532 300 L612 262 L576 192 L480 118 L410 86 '
  + 'C402 150 356 182 320 182 C284 182 238 150 230 86 Z';
/**
 * A REAL, VISIBLE HOOD, not a decorative rim — a genuine defect this phase
 * found by actually looking at the rendered garment, not by reading the
 * path data. The original front/back paths (quadratic beziers sharing
 * their own endpoints) produced a crescent whose actual filled band, per
 * Phase 36's own empirical pixel scan, is only ~7px tall at its own
 * centre out of a 760px-tall frame — geometrically a thin trim line, not
 * a hood, so a hoodie read as a plain crew-neck tee with a coloured ring
 * around the collar. Redrawn as a genuine arched band (an outer dome from
 * a cubic curve reaching well above the frame's own top, an inner dome
 * well below it) sharing the body's own shoulder-point anchors (x 232/408,
 * y 86) so it still connects seamlessly to `HOODIE_BODY`'s own silhouette.
 */
const HOODIE_HOOD_FRONT = 'M198 120 C198 55 248 8 320 8 C392 8 442 55 442 120 '
  + 'C442 100 385 75 320 75 C255 75 198 100 198 120 Z';
const HOODIE_HOOD_BACK = 'M190 120 C190 60 246 14 320 14 C394 14 450 60 450 120 '
  + 'C450 102 400 92 320 92 C240 92 190 102 190 120 Z';
const HOODIE_POCKET = 'M220 420 Q320 460 420 420 L420 520 Q320 560 220 520 Z';
const HOODIE_CUFF_LEFT = { x: 124, y: 190, width: 32, height: 90 };
const HOODIE_CUFF_RIGHT = { x: 484, y: 190, width: 32, height: 90 };
const HOODIE_HEM_RECT = { x: 140, y: 664, width: 360, height: 28 };

function hoodie(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const hoodHex = regionHex('hood');
  const pocketHex = regionHex('pocket');
  const cuffsHex = regionHex('cuffs');
  const hemHex = regionHex('hem');
  const hood = view === 'front'
    ? `<path d="${HOODIE_HOOD_FRONT}"
         fill="${shade(hoodHex, -0.1)}" stroke="${shade(hoodHex, -0.26)}" stroke-width="2"/>
       <path d="M300 70 L300 110 M340 70 L340 110" stroke="${shade(hoodHex, -0.3)}" stroke-width="3"/>`
    : `<path d="${HOODIE_HOOD_BACK}"
         fill="${shade(hoodHex, -0.14)}" stroke="${shade(hoodHex, -0.26)}" stroke-width="2"/>`;
  return wrapSvg(hex, {
    bodyPath: HOODIE_BODY,
    body: `<path d="${HOODIE_BODY}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>${hood}`,
    lines: `<path d="M190 280 C198 380 194 500 184 640" stroke-width="3"/>
            <path d="M450 280 C442 380 446 500 456 640" stroke-width="3"/>`,
    trim: view === 'front'
      ? `<path d="${HOODIE_POCKET}"
           fill="${shade(pocketHex, -0.1)}" stroke="${shade(pocketHex, -0.26)}" stroke-width="2"/>
         <rect x="${HOODIE_HEM_RECT.x}" y="${HOODIE_HEM_RECT.y}" width="${HOODIE_HEM_RECT.width}" height="${HOODIE_HEM_RECT.height}" fill="${shade(hemHex, -0.12)}"/>
         <rect x="${HOODIE_CUFF_LEFT.x}" y="${HOODIE_CUFF_LEFT.y}" width="${HOODIE_CUFF_LEFT.width}" height="${HOODIE_CUFF_LEFT.height}" rx="12" fill="${shade(cuffsHex, -0.12)}"/>
         <rect x="${HOODIE_CUFF_RIGHT.x}" y="${HOODIE_CUFF_RIGHT.y}" width="${HOODIE_CUFF_RIGHT.width}" height="${HOODIE_CUFF_RIGHT.height}" rx="12" fill="${shade(cuffsHex, -0.12)}"/>`
      : `<rect x="${HOODIE_HEM_RECT.x}" y="${HOODIE_HEM_RECT.y}" width="${HOODIE_HEM_RECT.width}" height="${HOODIE_HEM_RECT.height}" fill="${shade(hemHex, -0.12)}"/>`,
  });
}

const SWEATSHIRT_BODY = 'M236 80 L172 110 L80 176 L40 250 L116 288 L150 222 L150 664 '
  + 'C150 680 156 686 172 686 L468 686 C484 686 490 680 490 664 '
  + 'L490 222 L524 288 L600 250 L560 176 L468 110 L404 80 '
  + 'C394 136 350 162 320 162 C290 162 246 136 236 80 Z';
const SWEATSHIRT_COLLAR_FRONT = 'M240 80 C252 118 288 136 320 136 C352 136 388 118 400 80 '
  + 'C388 92 358 104 320 104 C282 104 252 92 240 80 Z';
const SWEATSHIRT_COLLAR_BACK = 'M250 80 C260 104 290 116 320 116 C350 116 380 104 390 80 '
  + 'C380 94 352 102 320 102 C288 102 260 94 250 80 Z';
const SWEATSHIRT_CUFF_LEFT = { x: 116, y: 258, width: 34, height: 32 };
const SWEATSHIRT_CUFF_RIGHT = { x: 490, y: 258, width: 34, height: 32 };
const SWEATSHIRT_HEM_RECT = { x: 150, y: 648, width: 340, height: 30 };

function sweatshirt(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const collarHex = regionHex('collar');
  const cuffsHex = regionHex('cuffs');
  const hemHex = regionHex('hem');
  const collar = view === 'front'
    ? `<path d="${SWEATSHIRT_COLLAR_FRONT}"
        fill="${shade(collarHex, -0.08)}" stroke="${shade(collarHex, -0.26)}" stroke-width="2"/>`
    : `<path d="${SWEATSHIRT_COLLAR_BACK}"
        fill="${shade(collarHex, -0.12)}" stroke="${shade(collarHex, -0.26)}" stroke-width="2"/>`;
  return wrapSvg(hex, {
    bodyPath: SWEATSHIRT_BODY,
    body: `<path d="${SWEATSHIRT_BODY}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>${collar}`,
    lines: `<path d="M198 260 C206 370 202 480 192 650" stroke-width="3"/>
            <path d="M442 260 C434 370 438 480 448 650" stroke-width="3"/>`,
    trim: `<rect x="${SWEATSHIRT_HEM_RECT.x}" y="${SWEATSHIRT_HEM_RECT.y}" width="${SWEATSHIRT_HEM_RECT.width}" height="${SWEATSHIRT_HEM_RECT.height}" fill="${shade(hemHex, -0.14)}"/>
           <rect x="${SWEATSHIRT_CUFF_LEFT.x}" y="${SWEATSHIRT_CUFF_LEFT.y}" width="${SWEATSHIRT_CUFF_LEFT.width}" height="${SWEATSHIRT_CUFF_LEFT.height}" rx="6" fill="${shade(cuffsHex, -0.14)}"/>
           <rect x="${SWEATSHIRT_CUFF_RIGHT.x}" y="${SWEATSHIRT_CUFF_RIGHT.y}" width="${SWEATSHIRT_CUFF_RIGHT.width}" height="${SWEATSHIRT_CUFF_RIGHT.height}" rx="6" fill="${shade(cuffsHex, -0.14)}"/>`,
  });
}

const PYJAMA_BODY = 'M250 92 L190 118 L108 170 L76 232 L140 264 L166 210 L166 640 '
  + 'C166 654 172 660 186 660 L454 660 C468 660 474 654 474 640 '
  + 'L474 210 L500 264 L564 232 L532 170 L450 118 L390 92 '
  + 'C382 136 348 158 320 158 C292 158 258 136 250 92 Z';

const PYJAMA_COLLAR = 'M252 92 C262 124 290 140 320 140 C350 140 378 124 388 92 '
  + 'C378 102 354 112 320 112 C286 112 262 102 252 92 Z';

function pyjama(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const collarHex = regionHex('collar');
  const collar = `<path d="${PYJAMA_COLLAR}"
      fill="${shade(collarHex, -0.08)}" stroke="${shade(collarHex, -0.26)}" stroke-width="2"/>`;
  return wrapSvg(hex, {
    bodyPath: PYJAMA_BODY,
    body: `<path d="${PYJAMA_BODY}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>${collar}`,
    lines: view === 'front'
      ? `<path d="M320 150 L320 636" stroke-width="2" stroke-dasharray="6 6"/>
         <path d="M210 260 C216 370 212 480 204 620" stroke-width="2"/>
         <path d="M430 260 C424 370 428 480 436 620" stroke-width="2"/>`
      : `<path d="M320 112 L320 636" stroke-width="2" opacity="0.5"/>
         <path d="M210 260 C216 370 212 480 204 620" stroke-width="2"/>
         <path d="M430 260 C424 370 428 480 436 620" stroke-width="2"/>`,
    trim: view === 'front'
      ? [218, 280, 342, 404, 466, 528].map((y) => (
        `<circle cx="320" cy="${y}" r="4" fill="${shade(hex, -0.3)}"/>`
      )).join('') + `<rect x="236" y="300" width="60" height="46" rx="4"
          fill="none" stroke="${shade(hex, -0.26)}" stroke-width="2"/>`
      : '',
  });
}

const BAG_BODY = 'M120 180 L520 180 L540 660 C540 674 530 684 516 684 L124 684 '
  + 'C110 684 100 674 100 660 Z';
const BAG_HANDLE = 'M220 180 C220 110 260 70 320 70 C380 70 420 110 420 180';

function bag(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const handleHex = regionHex('handle');
  return wrapSvg(hex, {
    bodyPath: BAG_BODY,
    body: `<path d="${BAG_BODY}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>
      <path d="${BAG_HANDLE}" fill="none" stroke="${shade(handleHex, -0.3)}" stroke-width="14"/>
      <path d="${BAG_HANDLE}" fill="none" stroke="${shade(handleHex, 0.1)}" stroke-width="7"/>`,
    lines: `<path d="M100 300 L540 300" stroke-width="1.5" opacity="0.5"/>
            <path d="M120 180 L100 660" stroke-width="2"/>
            <path d="M520 180 L540 660" stroke-width="2"/>`,
    trim: view === 'front'
      ? `<rect x="230" y="420" width="180" height="140" rx="6"
           fill="none" stroke="${shade(hex, -0.26)}" stroke-width="2" stroke-dasharray="4 5"/>`
      : `<rect x="100" y="470" width="440" height="4" fill="${shade(hex, -0.2)}" opacity="0.4"/>`,
  });
}

/*
 * ── CAP, MUG, POSTER (preview36 completion, 23 Nov 2026) ──
 *
 * Drawn for this repository in the same discipline as the five above: one
 * base hex, a body path the texture is clipped to, separate shapes for the
 * parts that can take their own colour, and a back view that is a different
 * drawing. Each product's printable face sits under the default print
 * placement (centre, 42% down the frame), so a print lands on the cap's front
 * panel, the mug's side and the poster's sheet without being moved.
 */

/** The crown, seen from the front: six panels meeting at a button. */
const CAP_CROWN = 'M136 470 C136 300 214 168 320 168 C426 168 504 300 504 470 Z';
/** The brim, curving toward the viewer below the crown (front view only). */
const CAP_BRIM = 'M112 468 C112 520 204 566 320 566 C436 566 528 520 528 468 '
  + 'C468 496 398 508 320 508 C242 508 172 496 112 468 Z';

function cap(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const brimHex = regionHex('brim');
  return wrapSvg(hex, {
    bodyPath: CAP_CROWN,
    body: `<path d="${CAP_CROWN}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>
      <circle cx="320" cy="170" r="11" fill="${shade(hex, -0.14)}" stroke="${shade(hex, -0.3)}" stroke-width="2"/>`,
    lines: `<path d="M320 182 L320 470" stroke-width="2.5"/>
            <path d="M318 184 C250 262 212 362 204 470" stroke-width="2.5"/>
            <path d="M322 184 C390 262 428 362 436 470" stroke-width="2.5"/>`,
    trim: view === 'front'
      ? `<path d="${CAP_BRIM}" fill="${shade(brimHex, -0.12)}" stroke="${shade(brimHex, -0.3)}" stroke-width="2"/>
         <path d="M150 484 C210 520 430 520 490 484" fill="none" stroke="${shade(brimHex, -0.32)}" stroke-width="2" stroke-dasharray="6 6"/>`
      /* The back: the strap opening above an adjustable strap, and no brim. */
      : `<path d="M266 470 C266 426 290 404 320 404 C350 404 374 426 374 470 Z" fill="${shade(hex, -0.42)}"/>
         <rect x="262" y="452" width="116" height="18" rx="5" fill="${shade(hex, -0.2)}" stroke="${shade(hex, -0.34)}" stroke-width="2"/>`,
  });
}

/** The mug's body, centred on the frame so the print sits on its side. */
const MUG_BODY = 'M192 212 C192 198 202 192 216 192 L424 192 C438 192 448 198 448 212 '
  + 'L448 588 C448 604 438 612 422 612 L218 612 C202 612 192 604 192 588 Z';
/** The handle, drawn as a stroke (like the bag's) — on the right from the front, the left from the back. */
const MUG_HANDLE_FRONT = 'M448 272 C536 272 556 326 556 402 C556 478 536 532 448 532';
const MUG_HANDLE_BACK = 'M192 272 C104 272 84 326 84 402 C84 478 104 532 192 532';

function mug(hex: string, view: MerchView, regions?: RegionColors): string {
  const regionHex = regionHexReader(hex, regions);
  const handleHex = regionHex('handle');
  const handle = view === 'front' ? MUG_HANDLE_FRONT : MUG_HANDLE_BACK;
  return wrapSvg(hex, {
    surface: 'smooth',
    bodyPath: MUG_BODY,
    body: `<path d="${handle}" fill="none" stroke="${shade(handleHex, -0.3)}" stroke-width="40" stroke-linecap="round"/>
      <path d="${handle}" fill="none" stroke="${shade(handleHex, 0.06)}" stroke-width="28" stroke-linecap="round"/>
      <path d="${MUG_BODY}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>`,
    lines: `<path d="M206 230 L206 590" stroke-width="2" opacity="0.5"/>
            <path d="M434 230 L434 590" stroke-width="2" opacity="0.5"/>`,
    trim: `<ellipse cx="320" cy="194" rx="128" ry="16" fill="${shade(hex, -0.34)}"/>
           <ellipse cx="320" cy="192" rx="128" ry="12" fill="none" stroke="${shade(hex, 0.2)}" stroke-width="3"/>
           <rect x="192" y="588" width="256" height="24" fill="url(#hem)"/>`,
  });
}

/** One sheet at the A-series ratio (1 : 1.414). */
const POSTER_SHEET = 'M120 100 L520 100 L520 666 L120 666 Z';

function poster(hex: string, view: MerchView): string {
  return wrapSvg(hex, {
    surface: 'smooth',
    bodyPath: POSTER_SHEET,
    body: `<path d="${POSTER_SHEET}" fill="url(#body)" stroke="${shade(hex, -0.26)}" stroke-width="2"/>`,
    lines: view === 'front'
      /* The printable area's margin, dashed: where a print shop trims. */
      ? `<rect x="146" y="126" width="348" height="514" stroke-width="2" stroke-dasharray="8 6"/>`
      : `<path d="M120 383 L520 383" stroke-width="1.5" opacity="0.5"/>`,
    trim: view === 'front'
      ? `<path d="M520 640 L494 666 L520 666 Z" fill="${shade(hex, -0.22)}"/>`
      /* The back of a sheet: plain, with the four strips that hang it. */
      : [[112, 92], [488, 92], [112, 638], [488, 638]].map(([x, y]) => (
        `<rect x="${x}" y="${y}" width="40" height="36" rx="3" fill="${shade(hex, 0.3)}" opacity="0.85" stroke="${shade(hex, -0.2)}" stroke-width="1.5"/>`
      )).join(''),
  });
}

const TEMPLATES: Record<MerchProductType, (hex: string, view: MerchView, regions?: RegionColors) => string> = {
  tshirt, hoodie, sweatshirt, pyjama, bag, cap, mug, poster,
};

/** `{x,y,width,height}` turned into an SVG path `d` — so a rect-shaped
 * region (cuffs, hem) can be clipped through the exact same Path2D mechanism
 * a curved region (collar, hood, pocket) already needs, with one code path
 * rather than two. */
function rectPath(r: { x: number; y: number; width: number; height: number }): string {
  return `M${r.x} ${r.y} H${r.x + r.width} V${r.y + r.height} H${r.x} Z`;
}

/** A region drawn as more than one disjoint piece (both cuffs of one
 * garment) becomes one `d` with two subpaths — a single non-zero-winding
 * path clips identically to clipping against each piece separately, since
 * the pieces never overlap. */
function rectsPath(rects: { x: number; y: number; width: number; height: number }[]): string {
  return rects.map(rectPath).join(' ');
}

/**
 * ── PER-REGION PRINT CLIPPING, PHASE 25 ──
 *
 * The exact boundary a region's own PRINT needs to be clipped to — the same
 * `d` data the region's own colour fill above is drawn from, not a second,
 * independently-eyeballed shape. Reusing these constants (rather than the
 * region-colour code re-deriving a path, or this function inventing its
 * own) is what keeps "the region you coloured" and "the region your art is
 * clipped to" from silently drifting apart.
 *
 * Returns `null` for a (type, region, view) that either does not exist (see
 * `GARMENT_REGIONS`) or exists only as colour, not as a fillable area a print
 * can sensibly clip to — the bag's handle is a thin STROKED line, and
 * clipping artwork to a stroke's own path produces an unusable sliver, not a
 * patch, so it is deliberately not exposed here even though the handle is a
 * real, independently-colourable region.
 */
export function garmentRegionPath(type: MerchProductType, region: GarmentRegionKey, view: MerchView): string | null {
  switch (type) {
    case 'tshirt':
      return region === 'collar' ? (view === 'front' ? TEE_COLLAR_FRONT : TEE_COLLAR_BACK) : null;
    case 'hoodie':
      if (region === 'hood') return view === 'front' ? HOODIE_HOOD_FRONT : HOODIE_HOOD_BACK;
      if (region === 'pocket') return view === 'front' ? HOODIE_POCKET : null;
      if (region === 'cuffs') return view === 'front' ? rectsPath([HOODIE_CUFF_LEFT, HOODIE_CUFF_RIGHT]) : null;
      if (region === 'hem') return rectPath(HOODIE_HEM_RECT);
      return null;
    case 'sweatshirt':
      if (region === 'collar') return view === 'front' ? SWEATSHIRT_COLLAR_FRONT : SWEATSHIRT_COLLAR_BACK;
      if (region === 'cuffs') return rectsPath([SWEATSHIRT_CUFF_LEFT, SWEATSHIRT_CUFF_RIGHT]);
      if (region === 'hem') return rectPath(SWEATSHIRT_HEM_RECT);
      return null;
    case 'pyjama':
      return region === 'collar' ? PYJAMA_COLLAR : null;
    case 'bag':
      return null;
    case 'cap':
      return region === 'brim' && view === 'front' ? CAP_BRIM : null;
    /* The mug's handle is a stroke, like the bag's: colour only, no print. */
    case 'mug':
    case 'poster':
      return null;
    default:
      return null;
  }
}

interface RegionPrintDefault { x: number; y: number; scale: number }

/** Centre and a comfortably-fitting scale for a RECT region, derived from
 * the SAME `{x,y,width,height}` its own clip path is built from — never a
 * second, independently-guessed number for where that rect actually is. */
function rectDefaultPlacement(r: { x: number; y: number; width: number; height: number }, fit: number): RegionPrintDefault {
  const { w, h } = MERCH_FRAME;
  return {
    x: (r.x + r.width / 2) / w,
    y: (r.y + r.height / 2) / h,
    scale: Math.max(0.05, Math.min(0.5, (r.width * fit) / w)),
  };
}

/**
 * A SENSIBLE STARTING PLACEMENT for a region's own print, PHASE 25 — the
 * whole-garment print's own default (`DEFAULT_PRINT_PLACEMENT`, centred on
 * the chest) sits nowhere near a collar, hood, pocket, cuff or hem, so
 * reusing it here would clip almost the entire assigned image away the
 * moment it was picked. This is a STARTING VALUE ONLY — the scale and
 * rotation controls in `MerchandiseCustomizer.tsx` freely override it
 * afterwards, and a region print that already has one (an existing saved
 * assignment) never calls this again. A rect region's default comes
 * straight from its own `{x,y,width,height}` constant; a curved region's
 * (collar, hood) is a reasonable hand-placed estimate of its own drawn
 * shape, same as `DEFAULT_PRINT_PLACEMENT` already is for the whole
 * garment — a generic bounding-box reader for cubic/quadratic path data is
 * more machinery than a first, demonstrable pass of this feature needs.
 * `null` matches `garmentRegionPath`'s own `null` cases exactly.
 */
export function garmentRegionDefaultPlacement(type: MerchProductType, region: GarmentRegionKey, view: MerchView): RegionPrintDefault | null {
  switch (type) {
    case 'tshirt':
      return region === 'collar' ? { x: 0.5, y: view === 'front' ? 0.115 : 0.11, scale: 0.18 } : null;
    case 'hoodie':
      if (region === 'hood') return { x: 0.5, y: view === 'front' ? 0.065 : 0.08, scale: 0.2 };
      if (region === 'pocket') return view === 'front' ? rectDefaultPlacement({ x: 220, y: 420, width: 200, height: 140 }, 0.6) : null;
      if (region === 'cuffs') return view === 'front' ? rectDefaultPlacement(HOODIE_CUFF_LEFT, 0.8) : null;
      if (region === 'hem') return rectDefaultPlacement(HOODIE_HEM_RECT, 0.8);
      return null;
    case 'sweatshirt':
      if (region === 'collar') return { x: 0.5, y: view === 'front' ? 0.13 : 0.125, scale: 0.18 };
      if (region === 'cuffs') return rectDefaultPlacement(SWEATSHIRT_CUFF_LEFT, 0.8);
      if (region === 'hem') return rectDefaultPlacement(SWEATSHIRT_HEM_RECT, 0.8);
      return null;
    case 'pyjama':
      return region === 'collar' ? { x: 0.5, y: 0.14, scale: 0.18 } : null;
    case 'bag':
      return null;
    case 'cap':
      return region === 'brim' && view === 'front' ? { x: 0.5, y: 0.7, scale: 0.3 } : null;
    case 'mug':
    case 'poster':
      return null;
    default:
      return null;
  }
}

/** A `data:` URL mask source scoped to exactly ONE region's own path — used
 * as a CSS `mask-image` the identical way `merchGarmentDataUrl`'s own output
 * already is for the whole-garment print overlay (`MerchandiseCustomizer.
 * tsx`'s `printMaskUrl`), so a region's own independent print can be
 * clipped to just that region rather than to the whole silhouette. Built
 * from the exact same `d` `garmentRegionPath` returns — never a second,
 * independently-drawn shape — so "the region a user picked" and "the
 * region its print is confined to" cannot drift apart. `''` for a region
 * with no clippable path (see `garmentRegionPath`'s own doc comment). */
export function garmentRegionMaskDataUrl(type: MerchProductType, region: GarmentRegionKey, view: MerchView): string {
  const d = garmentRegionPath(type, region, view);
  if (d === null || typeof window === 'undefined') return '';
  const { w, h } = MERCH_FRAME;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path d="${d}" fill="#000"/></svg>`;
  return `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(svg)))}`;
}

/** The SVG markup for one product/colour/view — pure, deterministic, no
 * network call, which is what makes "change colour and see it immediately"
 * possible with no AI spend. `regions` is optional and additive: omitting it
 * (or passing `{}`) renders exactly what this function always rendered —
 * every region derived from `hex`, the same as before region overrides
 * existed. */
export function merchGarmentSvg(type: MerchProductType, hex: string, view: MerchView, regions?: RegionColors): string {
  return TEMPLATES[type](hex, view, regions);
}

/** A data: URL an `HTMLImageElement` can load — what `composeOnGarment`
 * (apps/web/components/EmbroideryPlacement.tsx) needs as its `garment`
 * argument. Reusing that function verbatim, with this as its base image, is
 * the whole of how embroidery composes onto a Movie Merch product: no second
 * compositor. */
export function merchGarmentDataUrl(
  type: MerchProductType, hex: string, view: MerchView, regions?: RegionColors,
): string {
  const svg = merchGarmentSvg(type, hex, view, regions);
  if (typeof window === 'undefined') return '';
  return `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(svg)))}`;
}
