/**
 * Movie Merchandise — collections of products, each customisable and
 * saveable as a design. See packages/db migrations 0080/0082/0083 for the
 * full schema reasoning; it is not repeated here. packages/db and apps/api
 * are Ritik's; this is a proposal nobody merges today, not a change made
 * on his behalf without saying so — same discipline moodboards.ts recorded
 * for itself.
 *
 * ── THE PRINT SOURCE IS A MOODBOARD IMAGE OR A GENERATED CONCEPT, NEVER A
 *    NEW UPLOAD PATH — AND NOW INDEPENDENT PER VIEW (0083) ──
 *
 * `POST`/`PATCH .../designs` take an OPTIONAL `printSourceMoodboardImageId`
 * OR `printSourceDesignRequestConceptId` for the FRONT view, and the
 * identical pair prefixed `back` for the back — each pair mutually
 * exclusive within itself, each resolved against its own table in THIS org
 * (RLS enforces the tenancy boundary the same way it does everywhere else)
 * — never a fresh file. A reference a designer already has becomes a print
 * by naming its row, not by uploading it a second time through a second
 * path this codebase would then have to keep in step with the first.
 *
 * ── THE CONCEPT'S OWN ROW IS NEVER MUTATED ──
 *
 * Saving a design with a concept as either view's print source only ever
 * writes a `merchandise_designs` row naming the concept's id;
 * `design_request_concepts` stays append-only and untouched, exactly as it
 * is when nothing has printed from it.
 *
 * ── EMBROIDERY: THE SAME PERSISTENCE `costumes.ts` ALREADY BUILT, REUSED
 *    RATHER THAN REINVENTED ──
 *
 * `config.embroidery.{front,back}` is validated and normalised by
 * `normalizeEmbroidery`, IMPORTED from `costumes.ts` rather than
 * reimplemented — the same settings vocabulary, the same rule that a
 * `sourceKey` is NEVER taken from the request (the client sends
 * `sourceSha256`; the key is rebuilt here from the caller's org and THIS
 * product's project, so an artwork reference cannot be pointed at another
 * organisation's object). The one piece that function's own home does not
 * yet have — reading the artwork back once it is saved — is built here
 * instead (`resolveEmbroideryForView`): a `storage.head`/`presignDownload`
 * check, the same mechanism the print-source concept already uses. This
 * phase does not touch `costumes.ts` to add it there; Embroidery Studio's
 * own gap is unchanged and still documented in its own file.
 *
 * ── CONFIG IS NO LONGER FULLY OPAQUE, AND HERE IS EXACTLY WHY ──
 *
 * `costumes.config` and this table's `config` both stop short of being
 * opaque at exactly one point: a field that names a storage object. Every
 * other key (view, sleeve note, placement) stays a free-form trade the
 * database does not validate, same as before — only the embroidery
 * artwork reference is deep-validated, and only because trusting it would
 * mean trusting a client-supplied pointer into storage.
 *
 * ── BACKWARD COMPATIBILITY: A DESIGN SAVED BEFORE THIS PHASE STILL READS ──
 *
 * The old flat shape (`printPlacement`, `embroideryPlacement`,
 * `embroideryApplied: boolean`, no per-view split) is read as the FRONT
 * view's data by `normalizeMerchandiseConfig`, which always WRITES the new
 * per-view shape back on the next save. An old row's `embroideryApplied:
 * true` with no artwork ever persisted (that capability did not exist yet)
 * becomes `legacyEmbroideryApplied: true` — a recorded fact ("something was
 * once applied here") rather than a silently dropped one, since the actual
 * artwork cannot be recovered from nothing.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import {
  normalizeEmbroidery, RETIRED_EMBROIDERY_FIELD,
  type EmbroideryDesign, type EmbroideryPlacement, type KeyScope,
} from './costumes.js';

/**
 * MERCHANDISE WORKS ONE PLACEMENT PER VIEW.
 *
 * The costume studio's design carries a LIST of placements and the garment
 * surface it was composed on. A merchandise design is one motif per view on
 * its own product — the product decides the surface — and its customizer
 * edits exactly one `placement`. So this table keeps that shape, and
 * `toMerchEmbroidery` reduces what `normalizeEmbroidery` returns to it rather
 * than storing a list the merchandise screen cannot show, or a surface it
 * does not use.
 */
type MerchEmbroideryDesign = Omit<EmbroideryDesign, 'garment' | 'placements'> & {
  placement: Omit<EmbroideryPlacement, 'id'>;
};

function toMerchEmbroidery(design: EmbroideryDesign | null): MerchEmbroideryDesign | null {
  if (design === null) return null;
  // Never empty by construction (see `normalizePlacements`); defaulted anyway
  // rather than asserted, so a change there cannot become a crash here.
  const first = design.placements[0];
  return {
    sourceKey: design.sourceKey,
    sourceName: design.sourceName,
    style: design.style,
    density: design.density,
    stitchLength: design.stitchLength,
    thickness: design.thickness,
    simplify: design.simplify,
    removeBackground: design.removeBackground,
    threadKeys: design.threadKeys,
    placement: first === undefined
      ? { preset: 'left-chest', x: 0.375, y: 0.335, scale: 0.16, rotation: 0 }
      : { preset: first.preset, x: first.x, y: first.y, scale: first.scale, rotation: first.rotation },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME = 120;
const MAX_DESCRIPTION = 2000;
const HEX = /^#[0-9a-f]{6}$/i;

/* Caps, mugs and posters since 0135 (preview36's merchandise studio). */
const PRODUCT_TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag', 'cap', 'mug', 'poster'] as const;
type ProductType = (typeof PRODUCT_TYPES)[number];
/** No sleeve exists to draw a sleeve placement at. */
const HAS_NO_SLEEVES: ReadonlySet<string> = new Set(['bag', 'cap', 'mug', 'poster']);

const PRINT_SOURCE_KINDS = ['moodboard_image', 'design_request_concept'] as const;
type PrintSourceKind = (typeof PRINT_SOURCE_KINDS)[number];

const MERCH_VIEWS = ['front', 'back'] as const;
type MerchView = (typeof MERCH_VIEWS)[number];

/** Garment silhouette length — a designer's NOTE. No template draws a
 * second silhouette per value yet (see `lib/merch-garments.ts`'s single
 * body path per product type), so this is recorded, never rendered as a
 * different garment shape — the brief's own rule against fabricating a
 * render the assets do not support. */
const SLEEVE_STYLES = ['Short', 'Long', 'Sleeveless', 'Raglan'] as const;

/** The same closed placement vocabulary `apps/web/lib/embroidery.ts`
 * exports for Embroidery Studio and this product's own embroidery UI —
 * duplicated as plain data here rather than imported (api does not import
 * web code), same convention `PRODUCT_TYPES`/annotation vocabularies
 * already follow across layers in this codebase. Identical to
 * `costumes.ts`'s own (unexported) `EMBROIDERY_PLACEMENTS`. */
const PLACEMENT_PRESETS = ['left-chest', 'right-chest', 'centre-chest', 'sleeve', 'back', 'custom'] as const;

/** The remaining embroidery-settings vocabulary `costumes.ts` keeps
 * private — duplicated here ONLY for the read-side reconstruction below
 * (`readEmbroideryDesign`), which cannot call `normalizeEmbroidery` itself
 * (see that function's own comment on why). Values identical to
 * `costumes.ts`'s own, so a setting accepted on write reads back as the
 * same setting, never silently coerced to a different one. */
const EMBROIDERY_STYLES = ['flat', 'satin', 'puff'] as const;
const EMBROIDERY_DENSITIES = ['low', 'medium', 'high'] as const;
const EMBROIDERY_LENGTHS = ['short', 'medium', 'long'] as const;
const EMBROIDERY_THICKNESSES = ['fine', 'standard', 'heavy'] as const;
const MAX_THREAD_KEYS = 8;

function readString(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' || trimmed.length > max ? null : trimmed;
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/** A finite number inside a range, or the fallback — same rule
 * `costumes.ts`'s own `clamped` states: a stored coordinate that is not a
 * number puts the design nowhere, which renders as a silently absent
 * element, so NaN/Infinity take the fallback rather than being clamped
 * into something plausible-looking. */
function clamped(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

/**
 * Region key vocabulary is OWNED by `apps/web/lib/merch-garments.ts` (it is
 * the thing that knows which SVG path exists per product type), not
 * duplicated here as a closed `oneOf` the way `sleeve`/`view` are — a new
 * garment region would otherwise need a matching apps/api edit just to stop
 * being silently dropped. So this validates the SHAPE (a short slug key, a
 * real `#rrggbb` value, a bounded count) and leaves "is `hood` meaningful
 * for a tee" to the renderer, same trust boundary `print`/`embroidery`
 * placement already cross — this file's own header calls that kind of
 * field "a free-form trade the database does not validate". A malformed
 * entry is dropped, not a 400, consistent with every other field in this
 * config.
 *
 * FLAGGED FOR RITIK'S REVIEW — a new field on an existing route's `config`
 * shape, same discipline as this file's own opening comment ("a proposal
 * nobody merges today, not a change made on his behalf without saying
 * so"). Additive and backward-compatible: an old client that never sends
 * `regionColors` gets `{}` back, same as if this code did not exist.
 */
const MAX_REGION_COLORS = 8;
const REGION_KEY = /^[a-z][a-z0-9_-]{0,19}$/;

function normalizeRegionColors(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!REGION_KEY.test(key) || typeof value !== 'string' || !HEX.test(value)) continue;
    out[key] = value;
    if (Object.keys(out).length >= MAX_REGION_COLORS) break;
  }
  return out;
}

interface PrintPlacement {
  preset: (typeof PLACEMENT_PRESETS)[number];
  x: number; y: number; scale: number; rotation: number;
}

const DEFAULT_PRINT_PLACEMENT: Record<MerchView, PrintPlacement> = {
  front: { preset: 'centre-chest', x: 0.5, y: 0.42, scale: 0.4, rotation: 0 },
  back: { preset: 'back', x: 0.5, y: 0.36, scale: 0.44, rotation: 0 },
};

function normalizePrintPlacement(raw: unknown, fallback: PrintPlacement): PrintPlacement {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    preset: oneOf(input['preset'], PLACEMENT_PRESETS, fallback.preset),
    x: clamped(input['x'], 0, 1, fallback.x),
    y: clamped(input['y'], 0, 1, fallback.y),
    scale: clamped(input['scale'], 0.05, 1, fallback.scale),
    rotation: clamped(input['rotation'], -180, 180, fallback.rotation),
  };
}

/**
 * ── PER-REGION PRINT, PHASE 25 — A DIFFERENT TRUST BOUNDARY FROM
 *    `regionColors`, ON PURPOSE ──
 *
 * `regionColors` (above) is free-form: a key is a short slug, a value is a
 * hex string, and a malformed entry is silently dropped, because nothing in
 * it is a REFERENCE — a bad hex cannot read or imply anything about another
 * project's data. A region's PRINT SOURCE is a moodboard-image id, which is
 * exactly the shape `resolvePrintSourceInput` already exists to guard for
 * the top-level front/back print: an unvalidated id here would let a caller
 * learn whether a given uuid names an image in ANOTHER project (by whether
 * the save succeeds), or worse, attach another project's reference image to
 * this one's saved design. So a region print entry is validated the SAME
 * way the top-level print source is — a real `tx` lookup joined through
 * `moodboards` to THIS design's own `projectId`, a precise 400 on anything
 * that fails it — never silently dropped like a bad colour would be.
 *
 * FLAGGED FOR RITIK'S REVIEW — a new field on an existing route's `config`
 * shape and a new async validation step in both POST and PATCH, same
 * discipline as this file's own opening comment and as `regionColors`'
 * own header above. Additive and backward-compatible: an old client (or
 * an old saved design) that never sends `config.regionPrint` reads back
 * `{ front: {}, back: {} }`, identical to today.
 *
 * ── PHASE 26 — GENERATED-CONCEPT SOURCES, THE SAME TWO-KIND SHAPE
 *    `resolvePrintSourceInput` ALREADY USES FOR THE TOP-LEVEL PRINT ──
 *
 * Phase 25 deliberately shipped moodboard-image sources only, reasoning
 * that a concept source would need the same `storage.head`/presign
 * resolution `resolveConceptPrintSource` already does for the top-level
 * print. That resolution already exists and is reused VERBATIM below
 * (`resolveConceptPrintSource`, unchanged) — the only new work is the
 * SAME project-scoped write-time validation `resolvePrintSourceInput`'s
 * own concept branch already has (`design_request_concepts` joined to
 * `design_requests` on `project_id`), extended to a bounded per-region
 * map instead of one slot. Not a call to `resolvePrintSourceInput`
 * itself — its error messages are camelCase-concatenated onto a single
 * field name prefix (`printSourceMoodboardImageId`), which would not
 * produce the dotted `config.regionPrint.<view>.<region>.moodboardImageId`
 * messages this route's existing tests already assert on; the query
 * shape is copied, the message shape is this function's own.
 */
const MAX_REGION_PRINTS_PER_VIEW = 8;

interface RegionPrint {
  kind: PrintSourceKind;
  moodboardImageId: string | null;
  conceptId: string | null;
  placement: PrintPlacement;
}

type RegionPrintMap = Record<MerchView, Record<string, RegionPrint>>;

function emptyRegionPrintMap(): RegionPrintMap {
  return { front: {}, back: {} };
}

/**
 * ROUTE-LEVEL, ASYNC — the same shape `resolvePrintSourceInput` already
 * has, generalised from ONE slot to a bounded map of them, and from one
 * source kind to the same two `resolvePrintSourceInput` already supports.
 * Called BEFORE `normalizeMerchandiseConfig` (which is synchronous and
 * cannot itself hit the database), exactly how the top-level `front`/
 * `back` print source is already resolved outside the config normaliser.
 * An entry naming NEITHER `moodboardImageId` NOR `conceptId` is skipped,
 * not an error — "nothing to validate here", the same as omitting the
 * region entirely.
 */
async function resolveRegionPrintInput(
  tx: OrgTx, projectId: string, raw: unknown,
): Promise<{ ok: true; value: RegionPrintMap } | { ok: false; error: string }> {
  const out = emptyRegionPrintMap();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: true, value: out };
  const input = raw as Record<string, unknown>;
  for (const view of MERCH_VIEWS) {
    const viewIn = input[view];
    if (typeof viewIn !== 'object' || viewIn === null || Array.isArray(viewIn)) continue;
    let count = 0;
    for (const [region, entryRaw] of Object.entries(viewIn as Record<string, unknown>)) {
      if (!REGION_KEY.test(region)) continue;
      if (count >= MAX_REGION_PRINTS_PER_VIEW) break;
      if (typeof entryRaw !== 'object' || entryRaw === null) continue;
      const entry = entryRaw as Record<string, unknown>;
      const moodboardImageId = entry['moodboardImageId'];
      const conceptId = entry['conceptId'];
      const fieldPath = `config.regionPrint.${view}.${region}`;
      const moodboardGiven = moodboardImageId !== undefined && moodboardImageId !== null;
      const conceptGiven = conceptId !== undefined && conceptId !== null;
      if (moodboardGiven && conceptGiven) {
        return { ok: false, error: `${fieldPath}.moodboardImageId and ${fieldPath}.conceptId are mutually exclusive` };
      }
      if (moodboardGiven) {
        if (typeof moodboardImageId !== 'string' || !UUID.test(moodboardImageId)) {
          return { ok: false, error: `${fieldPath}.moodboardImageId must be a uuid` };
        }
        // SAME QUERY SHAPE as `resolvePrintSourceInput`'s own moodboard
        // branch — a match from another project reads identically to "does
        // not exist", for the same reason that function's own comment states.
        const found = await tx<{ id: string }[]>`
          select mi.id from moodboard_images mi join moodboards m on m.id = mi.moodboard_id
          where mi.id = ${moodboardImageId}::uuid and m.project_id = ${projectId}::uuid`;
        if (found[0] === undefined) {
          return { ok: false, error: `${fieldPath}.moodboardImageId does not name a reference image in this project` };
        }
        out[view][region] = {
          kind: 'moodboard_image', moodboardImageId, conceptId: null,
          placement: normalizePrintPlacement(entry['placement'], DEFAULT_PRINT_PLACEMENT[view]),
        };
        count += 1;
        continue;
      }
      if (conceptGiven) {
        if (typeof conceptId !== 'string' || !UUID.test(conceptId)) {
          return { ok: false, error: `${fieldPath}.conceptId must be a uuid` };
        }
        // SAME QUERY SHAPE as `resolvePrintSourceInput`'s own concept
        // branch — a concept has no `project_id` of its own, only its
        // design request's.
        const found = await tx<{ id: string }[]>`
          select c.id from design_request_concepts c join design_requests dr on dr.id = c.design_request_id
          where c.id = ${conceptId}::uuid and dr.project_id = ${projectId}::uuid`;
        if (found[0] === undefined) {
          return { ok: false, error: `${fieldPath}.conceptId does not name a generated concept in this project` };
        }
        out[view][region] = {
          kind: 'design_request_concept', moodboardImageId: null, conceptId,
          placement: normalizePrintPlacement(entry['placement'], DEFAULT_PRINT_PLACEMENT[view]),
        };
        count += 1;
      }
    }
  }
  return { ok: true, value: out };
}

/**
 * READ-SIDE, SYNC — mirrors `resolveRegionPrintInput`'s own shape parsing
 * with no database lookup, the same relationship `readEmbroideryDesign` has
 * to `normalizeEmbroidery`: this table's own `config` column was already
 * validated at WRITE time, so reading it back only needs to reconstruct
 * the shape, never re-check a reference that was already confirmed.
 */
function readRegionPrint(raw: unknown): RegionPrintMap {
  const out = emptyRegionPrintMap();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const input = raw as Record<string, unknown>;
  for (const view of MERCH_VIEWS) {
    const viewIn = input[view];
    if (typeof viewIn !== 'object' || viewIn === null || Array.isArray(viewIn)) continue;
    let count = 0;
    for (const [region, entryRaw] of Object.entries(viewIn as Record<string, unknown>)) {
      if (!REGION_KEY.test(region) || count >= MAX_REGION_PRINTS_PER_VIEW) continue;
      if (typeof entryRaw !== 'object' || entryRaw === null) continue;
      const entry = entryRaw as Record<string, unknown>;
      const placement = normalizePrintPlacement(entry['placement'], DEFAULT_PRINT_PLACEMENT[view]);
      if (typeof entry['moodboardImageId'] === 'string' && UUID.test(entry['moodboardImageId'])) {
        out[view][region] = { kind: 'moodboard_image', moodboardImageId: entry['moodboardImageId'], conceptId: null, placement };
        count += 1;
      } else if (typeof entry['conceptId'] === 'string' && UUID.test(entry['conceptId'])) {
        out[view][region] = { kind: 'design_request_concept', moodboardImageId: null, conceptId: entry['conceptId'], placement };
        count += 1;
      }
    }
  }
  return out;
}

interface MerchandiseConfig {
  view: MerchView;
  sleeve: (typeof SLEEVE_STYLES)[number];
  legacyEmbroideryApplied: boolean;
  print: Record<MerchView, PrintPlacement>;
  embroidery: Record<MerchView, MerchEmbroideryDesign | null>;
  /** Per-region garment-colour overrides (`{ collar: '#...', hood: '#...' }`)
   * — same hex vocabulary as `garmentColorHex`, keyed by a region this
   * product's SVG template actually draws as a separate path. Applies to
   * BOTH views identically (a collar is the same collar front and back),
   * same as `garmentColorHex` itself. Not view-scoped, unlike `print`. */
  regionColors: Record<string, string>;
  /** Per-region, PER-VIEW print assignments — see `resolveRegionPrintInput`'s
   * own header for the full trust-boundary reasoning. Unlike `regionColors`,
   * this IS view-scoped: a region's print is independent front vs back,
   * same as the top-level `print` field already is. */
  regionPrint: RegionPrintMap;
}

/** Thrown only for the one case that must fail loudly rather than
 * normalise quietly — see `costumes.ts`'s own identical refusal and its
 * reasoning, repeated verbatim for this table. */
export class RetiredEmbroideryFieldError extends Error {
  constructor(readonly view: MerchView) {
    super(
      `config.embroidery.${view}.sourceKey no longer accepted. Send config.embroidery.${view}.sourceSha256 `
      + 'instead. The storage key is derived from your organisation and this product\'s project; it is not yours to name.',
    );
    this.name = 'RetiredEmbroideryFieldError';
  }
}

/** Refuses a request naming a raw storage key directly, for either view,
 * BEFORE any normalisation runs — checked inline in the route, same place
 * `costumes.ts`'s own POST/PATCH check it, not buried inside the
 * normaliser where a caller could miss why a 400 happened. */
function assertNoRetiredEmbroideryField(raw: unknown): void {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const embroideryIn = (typeof input['embroidery'] === 'object' && input['embroidery'] !== null
    ? input['embroidery'] : {}) as Record<string, unknown>;
  for (const view of MERCH_VIEWS) {
    const design = embroideryIn[view];
    if (typeof design === 'object' && design !== null
        && (design as Record<string, unknown>)[RETIRED_EMBROIDERY_FIELD] !== undefined) {
      throw new RetiredEmbroideryFieldError(view);
    }
  }
}

/** The view/sleeve/print/legacy-flag parsing is identical whether the input
 * is fresh client JSON (write) or this table's own already-normalised
 * `config` column (read) — only the EMBROIDERY half differs between the
 * two, which is why it is not parsed here. See the two callers below. */
function parseConfigCommon(input: Record<string, unknown>): {
  view: MerchView; sleeve: (typeof SLEEVE_STYLES)[number];
  print: Record<MerchView, PrintPlacement>; hadNewEmbroideryShape: boolean; legacyEmbroideryApplied: boolean;
  regionColors: Record<string, string>;
} {
  const view = oneOf(input['view'], MERCH_VIEWS, 'front');
  const sleeve = oneOf(input['sleeve'], SLEEVE_STYLES, 'Short');
  const printIn = (typeof input['print'] === 'object' && input['print'] !== null
    ? input['print'] : {}) as Record<string, unknown>;
  const legacyPrintPlacement = input['printPlacement'];
  const hadNewEmbroideryShape = input['embroidery'] !== undefined;
  return {
    view,
    sleeve,
    print: {
      front: normalizePrintPlacement(printIn['front'] ?? legacyPrintPlacement, DEFAULT_PRINT_PLACEMENT.front),
      back: normalizePrintPlacement(printIn['back'], DEFAULT_PRINT_PLACEMENT.back),
    },
    hadNewEmbroideryShape,
    // A pre-0083 row only ever recorded a boolean, never an artwork
    // reference (that storage path did not exist). Recorded as a fact
    // about history, not re-derived from the (now always null, for such a
    // row) embroidery design itself.
    legacyEmbroideryApplied: !hadNewEmbroideryShape && input['embroideryApplied'] === true,
    regionColors: normalizeRegionColors(input['regionColors']),
  };
}

/**
 * Normalise CLIENT INPUT into the exact config shape to be STORED — every
 * branch has a defined answer, same discipline `costumes.ts`'s own
 * `normalizeConfig` states for itself. READS THE OLD FLAT SHAPE AS THE
 * FRONT VIEW'S, so a design saved before this phase still opens with its
 * print placement intact rather than reset to the default. Always WRITES
 * the new per-view shape, with `sourceKey` freshly DERIVED from whatever
 * `sourceSha256` this call was given — see `normalizeEmbroidery`.
 *
 * NEVER CALL THIS ON A ROW'S OWN STORED `config` — its output has no
 * `sourceSha256` for `normalizeEmbroidery` to re-derive from, so a second
 * pass would silently null out every `sourceKey` it just wrote. That
 * regression shipped and was caught by this phase's own round-trip test;
 * `readMerchandiseConfig` below is what reads a stored config back.
 *
 * `regionPrint` is NOT read from `raw` here — it is the caller's job to
 * validate it first (`resolveRegionPrintInput`, which needs a `tx` this
 * synchronous function cannot have) and pass the ALREADY-VALIDATED result
 * straight through, the same reason `front`/`back` print source resolution
 * happens at the route level rather than inside this function.
 */
export function normalizeMerchandiseConfig(
  raw: unknown, scope: KeyScope, regionPrint: RegionPrintMap,
): MerchandiseConfig {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const common = parseConfigCommon(input);
  const embroideryIn = (typeof input['embroidery'] === 'object' && input['embroidery'] !== null
    ? input['embroidery'] : {}) as Record<string, unknown>;
  return {
    view: common.view, sleeve: common.sleeve, print: common.print,
    legacyEmbroideryApplied: common.legacyEmbroideryApplied,
    regionColors: common.regionColors,
    regionPrint,
    embroidery: {
      // The legacy flat `embroideryPlacement` carried no artwork reference
      // at all, so there is nothing to feed `normalizeEmbroidery` for an
      // old row beyond what it already defaults to — `legacyEmbroideryApplied`
      // already reports that history honestly without inventing a design
      // object for it.
      front: toMerchEmbroidery(normalizeEmbroidery(embroideryIn['front'], scope)),
      back: toMerchEmbroidery(normalizeEmbroidery(embroideryIn['back'], scope)),
    },
  };
}

/**
 * The read-side mirror of `normalizeEmbroidery` — identical field-by-field
 * defaulting, EXCEPT `sourceKey` is read back VERBATIM from storage rather
 * than re-derived from a `sourceSha256` that no longer travels with a
 * stored row (it was consumed at write time). This is the fix for the
 * regression described on `normalizeMerchandiseConfig` above.
 */
function readEmbroideryDesign(raw: unknown): MerchEmbroideryDesign | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  /* `placement` is what this table stores; the first of a `placements` list
     is read too, so a row written in the costume studio's shape still opens
     where it was put rather than at the default. */
  const listed: unknown = Array.isArray(input['placements']) ? input['placements'][0] : undefined;
  const placeIn = (typeof input['placement'] === 'object' && input['placement'] !== null
    ? input['placement']
    : typeof listed === 'object' && listed !== null ? listed : {}) as Record<string, unknown>;
  const threadsIn = Array.isArray(input['threadKeys']) ? input['threadKeys'] : [];
  return {
    sourceKey: typeof input['sourceKey'] === 'string' ? input['sourceKey'] : null,
    sourceName: readString(input['sourceName'], 200),
    style: oneOf(input['style'], EMBROIDERY_STYLES, 'satin'),
    density: oneOf(input['density'], EMBROIDERY_DENSITIES, 'medium'),
    stitchLength: oneOf(input['stitchLength'], EMBROIDERY_LENGTHS, 'medium'),
    thickness: oneOf(input['thickness'], EMBROIDERY_THICKNESSES, 'standard'),
    simplify: Math.round(clamped(input['simplify'], 0, 3, 1)),
    removeBackground: input['removeBackground'] !== false,
    threadKeys: threadsIn.map((k) => readString(k, 40)).filter((k): k is string => k !== null).slice(0, MAX_THREAD_KEYS),
    placement: {
      preset: oneOf(placeIn['preset'], PLACEMENT_PRESETS, 'left-chest'),
      x: clamped(placeIn['x'], 0, 1, 0.375),
      y: clamped(placeIn['y'], 0, 1, 0.335),
      scale: clamped(placeIn['scale'], 0.02, 1, 0.16),
      rotation: clamped(placeIn['rotation'], -180, 180, 0),
    },
  };
}

/** Reads this table's OWN already-normalised `config` column back into the
 * typed shape — no `KeyScope`, because nothing here derives a storage key;
 * it only reads one back, verbatim, via `readEmbroideryDesign`. */
function readMerchandiseConfig(raw: unknown): MerchandiseConfig {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const common = parseConfigCommon(input);
  const embroideryIn = (typeof input['embroidery'] === 'object' && input['embroidery'] !== null
    ? input['embroidery'] : {}) as Record<string, unknown>;
  return {
    view: common.view, sleeve: common.sleeve, print: common.print,
    legacyEmbroideryApplied: common.legacyEmbroideryApplied,
    regionColors: common.regionColors,
    regionPrint: readRegionPrint(input['regionPrint']),
    embroidery: {
      front: readEmbroideryDesign(embroideryIn['front']),
      back: readEmbroideryDesign(embroideryIn['back']),
    },
  };
}

interface CollectionRow {
  id: string; project_id: string; name: string; description: string | null;
  created_at: Date | string; updated_at: Date | string;
}
interface ProductRow {
  id: string; collection_id: string; product_type: string; name: string;
  pack_size: number; created_at: Date | string;
}
interface DesignRow {
  id: string; product_id: string; name: string; garment_color_hex: string;
  print_source_kind: string | null;
  print_source_moodboard_image_id: string | null;
  print_source_design_request_concept_id: string | null;
  back_print_source_kind: string | null;
  back_print_source_moodboard_image_id: string | null;
  back_print_source_design_request_concept_id: string | null;
  config: unknown;
  created_at: Date | string; updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toCollectionShape(row: CollectionRow): {
  id: string; projectId: string; name: string; description: string | null;
  createdAt: string; updatedAt: string;
} {
  return {
    id: row.id, projectId: row.project_id, name: row.name, description: row.description,
    createdAt: toIso(row.created_at), updatedAt: toIso(row.updated_at),
  };
}

function toProductShape(row: ProductRow): {
  id: string; collectionId: string; productType: string; name: string;
  packSize: number; createdAt: string;
} {
  return {
    id: row.id, collectionId: row.collection_id, productType: row.product_type,
    name: row.name, packSize: row.pack_size, createdAt: toIso(row.created_at),
  };
}

interface ResolvedConceptPrintSource {
  kind: 'design_request_concept'; available: boolean; url: string | null; orphaned: boolean;
  /**
   * BACKWARD PROVENANCE — Phase 7, the P1 gap Phase 6's own workflow audit
   * found: a saved design had no way to point back to the Design Request
   * that produced its print concept, even though the column needed to do
   * it (`design_request_concepts.design_request_id`) already existed and
   * was already being read one hop further out (`GET /v1/design-requests/
   * concepts/:id` has always returned it) — it just was never selected
   * HERE, the one place a saved design's own print source gets resolved.
   * No new column, no new table: the identity already existed, it was
   * only not being read.
   *
   * `null` ONLY when the concept itself has been deleted (`orphaned:
   * true`) — once that row is gone, its `design_request_id` is gone with
   * it, and nothing else on `merchandise_designs` names which request
   * produced it. That is an honest limit of the data that exists, not a
   * bug: the design request itself is NOT deleted, only the generated
   * image is, and this table never stored the request id directly
   * (correctly — storing it twice would be the exact duplicate-identity
   * mistake this codebase's own CLAUDE.md warns against).
   */
  designRequestId: string | null;
}

/**
 * The moodboard-image print source is still resolved the way it always
 * was — the web layer matches the id against the project's already-loaded
 * moodboards. A concept has no equivalent whole-project list already on
 * the page, so its print source is resolved HERE instead, honestly:
 * `available`/`url` reflect a real `storage.head` check, not an
 * assumption, and a concept whose row was deleted (the FK's own `ON DELETE
 * SET NULL`) reports `orphaned: true` rather than silently reading as "no
 * print" — the "collect, do not apply" rule `design-requests.ts` and
 * `moodboards.ts` already follow for their own orphans. Shared by both
 * views (0083) — called once per view, independently.
 */
async function resolveConceptPrintSource(
  tx: OrgTx, storage: Storage, kind: string | null, conceptId: string | null,
): Promise<ResolvedConceptPrintSource | null> {
  if (kind !== 'design_request_concept') return null;
  if (conceptId === null) {
    return { kind: 'design_request_concept', available: false, url: null, orphaned: true, designRequestId: null };
  }
  const concept = await tx<{ storage_key: string; design_request_id: string }[]>`
    select storage_key, design_request_id from design_request_concepts where id = ${conceptId}::uuid`;
  const found = concept[0];
  if (found === undefined) {
    // Should not happen — the FK would have gone NULL first — but a
    // dangling reference is reported, never assumed away.
    return { kind: 'design_request_concept', available: false, url: null, orphaned: true, designRequestId: null };
  }
  const head = await storage.head(found.storage_key);
  const available = head !== null;
  return {
    kind: 'design_request_concept',
    available,
    url: available ? storage.presignDownload(found.storage_key).url : null,
    orphaned: false,
    designRequestId: found.design_request_id,
  };
}

interface ResolvedEmbroidery {
  design: Omit<MerchEmbroideryDesign, 'sourceKey'> & {
    /**
     * The digest alone — never the full key (which would also disclose the
     * org/project path segments, needlessly). Given back so an EDIT that
     * does not touch the artwork can resend THIS SAME value and keep the
     * reference, instead of needing the original file bytes again (which
     * the client does not keep around) or silently losing it. Extracted
     * from `sourceKey`, which is always `.../<sha256>` by construction
     * (`storageKeyFor`) — never itself a second source of truth, since it
     * is derived fresh from the key on every read.
     */
    sourceSha256: string | null;
  };
  available: boolean;
  sourceUrl: string | null;
}

/**
 * The piece Embroidery Studio's own file says does not exist yet: reading
 * an uploaded artwork back by its stored key. `sourceKey` itself is never
 * sent to the client (same discipline every other storage key in this
 * codebase follows) — only whether it currently resolves, a presigned URL
 * when it does, and the bare digest so an edit can keep it without
 * re-uploading.
 */
async function resolveEmbroideryForView(
  storage: Storage, design: MerchEmbroideryDesign | null,
): Promise<ResolvedEmbroidery | null> {
  if (design === null) return null;
  const { sourceKey, ...rest } = design;
  const sourceSha256 = sourceKey === null ? null : (sourceKey.split('/').pop() ?? null);
  if (sourceKey === null) return { design: { ...rest, sourceSha256 }, available: false, sourceUrl: null };
  const head = await storage.head(sourceKey);
  const available = head !== null;
  return {
    design: { ...rest, sourceSha256 },
    available,
    sourceUrl: available ? storage.presignDownload(sourceKey).url : null,
  };
}

interface PublicDesignShape {
  id: string; productId: string; name: string; garmentColorHex: string;
  printSourceMoodboardImageId: string | null;
  printSourceDesignRequestConceptId: string | null;
  printSource: ResolvedConceptPrintSource | null;
  /** True whenever a print source WAS chosen for this view and its target
   * row no longer resolves — for EITHER kind. Before this, only the
   * concept kind reported this (inside `printSource.orphaned`); a deleted
   * moodboard image read identically to "never had a print source",
   * which is the same "collect, do not apply" gap this field closes. */
  printSourceOrphaned: boolean;
  backPrintSourceMoodboardImageId: string | null;
  backPrintSourceDesignRequestConceptId: string | null;
  backPrintSource: ResolvedConceptPrintSource | null;
  backPrintSourceOrphaned: boolean;
  view: MerchView;
  sleeve: (typeof SLEEVE_STYLES)[number];
  legacyEmbroideryApplied: boolean;
  print: Record<MerchView, PrintPlacement>;
  embroidery: Record<MerchView, ResolvedEmbroidery | null>;
  regionColors: Record<string, string>;
  /** Each entry's REFERENCE was already validated at WRITE time
   * (`resolveRegionPrintInput`); a moodboard-kind entry is a verbatim
   * passthrough, unchanged since Phase 25 — the client already has every
   * reference image's own URL from the project's already-loaded
   * moodboards, so there is nothing further to resolve. A concept-kind
   * entry (Phase 26) DOES need a second, READ-TIME resolution, the exact
   * same call the top-level `printSource` above already makes
   * (`resolveConceptPrintSource`) — a concept's own storage row can be
   * deleted independently of this design, same "collect, do not apply"
   * reasoning `printSourceOrphaned` already states for the top-level
   * field, now per-region via each entry's own `concept.orphaned`. */
  regionPrint: PublicRegionPrintMap;
  createdAt: string; updatedAt: string;
}

interface PublicRegionPrintEntry {
  kind: PrintSourceKind;
  moodboardImageId: string | null;
  conceptId: string | null;
  /** Non-null only when `kind` is `'design_request_concept'` — the SAME
   * resolved shape `printSource`/`backPrintSource` above already carry. */
  concept: ResolvedConceptPrintSource | null;
  placement: PrintPlacement;
}
type PublicRegionPrintMap = Record<MerchView, Record<string, PublicRegionPrintEntry>>;

/** One extra resolution per concept-kind entry, same call the top-level
 * print source already makes — bounded by `MAX_REGION_PRINTS_PER_VIEW`
 * (8) per view, so at most 16 extra lookups on a design that uses every
 * slot, which in practice is far fewer since most designs use none. */
async function resolvePublicRegionPrint(tx: OrgTx, storage: Storage, map: RegionPrintMap): Promise<PublicRegionPrintMap> {
  const out: PublicRegionPrintMap = { front: {}, back: {} };
  for (const view of MERCH_VIEWS) {
    for (const [region, entry] of Object.entries(map[view])) {
      const concept = entry.kind === 'design_request_concept'
        ? await resolveConceptPrintSource(tx, storage, entry.kind, entry.conceptId)
        : null;
      out[view][region] = { ...entry, concept };
    }
  }
  return out;
}

/** Orphan status for one view's print source, for EITHER kind — a kind
 * was chosen and its matching id column has since gone NULL (the FK's own
 * `ON DELETE SET NULL`). The concept kind's own resolution already
 * computes this (`resolveConceptPrintSource`'s `orphaned`); the moodboard
 * kind gets the identical check here, directly from the row, since there
 * is no equivalent per-row resolution call for it (the web layer
 * resolves an AVAILABLE moodboard image client-side, but "it used to be
 * set and now is not" is a fact this route can and should state plainly). */
function printSourceOrphaned(kind: string | null, moodboardImageId: string | null, conceptId: string | null): boolean {
  if (kind === 'moodboard_image') return moodboardImageId === null;
  if (kind === 'design_request_concept') return conceptId === null;
  return false;
}

async function toDesignShape(tx: OrgTx, storage: Storage, row: DesignRow): Promise<PublicDesignShape> {
  const config = readMerchandiseConfig(row.config);
  const [frontPrintSource, backPrintSource, frontEmbroidery, backEmbroidery, regionPrint] = await Promise.all([
    resolveConceptPrintSource(tx, storage, row.print_source_kind, row.print_source_design_request_concept_id),
    resolveConceptPrintSource(tx, storage, row.back_print_source_kind, row.back_print_source_design_request_concept_id),
    resolveEmbroideryForView(storage, config.embroidery.front),
    resolveEmbroideryForView(storage, config.embroidery.back),
    resolvePublicRegionPrint(tx, storage, config.regionPrint),
  ]);
  return {
    id: row.id, productId: row.product_id, name: row.name,
    garmentColorHex: row.garment_color_hex,
    printSourceMoodboardImageId: row.print_source_moodboard_image_id,
    printSourceDesignRequestConceptId: row.print_source_design_request_concept_id,
    printSource: frontPrintSource,
    printSourceOrphaned: printSourceOrphaned(
      row.print_source_kind, row.print_source_moodboard_image_id, row.print_source_design_request_concept_id,
    ),
    backPrintSourceMoodboardImageId: row.back_print_source_moodboard_image_id,
    backPrintSourceDesignRequestConceptId: row.back_print_source_design_request_concept_id,
    backPrintSource,
    backPrintSourceOrphaned: printSourceOrphaned(
      row.back_print_source_kind, row.back_print_source_moodboard_image_id, row.back_print_source_design_request_concept_id,
    ),
    view: config.view,
    sleeve: config.sleeve,
    legacyEmbroideryApplied: config.legacyEmbroideryApplied,
    print: config.print,
    embroidery: { front: frontEmbroidery, back: backEmbroidery },
    regionColors: config.regionColors,
    regionPrint,
    createdAt: toIso(row.created_at), updatedAt: toIso(row.updated_at),
  };
}

/**
 * PROJECT-SCOPED (Phase 20), NOT ONLY ORG-SCOPED. Before this phase, every
 * route resolving a collection, product or bundle by id trusted RLS's ORG
 * boundary only — the identical gap Phase 10/18/19 already closed on
 * `design-requests.ts` and this file's own saved-design routes. A
 * required `projectId` is filtered directly into each lookup (joining
 * outward to `merchandise_collections` where the resource itself carries
 * no `project_id`, the same join shape `resolvePrintSourceInput` already
 * established for the identical reason), so a mismatch reads IDENTICALLY
 * to "does not exist."
 */
async function resolveCollection(
  tx: OrgTx, id: string, projectId: string,
): Promise<CollectionRow | null> {
  if (!UUID.test(id)) return null;
  const rows = await tx<CollectionRow[]>`
    select id, project_id, name, description, created_at, updated_at
    from merchandise_collections where id = ${id}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

async function resolveProduct(tx: OrgTx, id: string, projectId: string): Promise<ProductRow | null> {
  if (!UUID.test(id)) return null;
  const rows = await tx<ProductRow[]>`
    select mp.id, mp.collection_id, mp.product_type, mp.name, mp.pack_size, mp.created_at
    from merchandise_products mp
    join merchandise_collections mc on mc.id = mp.collection_id
    where mp.id = ${id}::uuid and mc.project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

const DESIGN_SELECT = `id, product_id, name, garment_color_hex, print_source_kind,
  print_source_moodboard_image_id, print_source_design_request_concept_id,
  back_print_source_kind, back_print_source_moodboard_image_id,
  back_print_source_design_request_concept_id, config, created_at, updated_at`;

/**
 * PROJECT-SCOPED (Phase 19), NOT ONLY ORG-SCOPED. Before this phase, the
 * three routes resolving a design BY ID ALONE (`GET`/`PATCH`/`DELETE
 * /v1/merchandise/designs/:id`) trusted RLS's org boundary only — the
 * identical gap Phase 10/18 found and closed on `design-requests.ts`'s own
 * sibling routes, unaudited here until now. The saved design is the
 * TERMINAL, persisted artifact of the whole AI-customisation journey (a
 * design embeds its print source, embroidery config, and garment colour);
 * `DELETE` here is real, irreversible data loss across a project boundary,
 * and `PATCH` is a silent cross-project overwrite — more severe than the
 * read-only exposure `GET` carries alone. `projectId` is a REQUIRED query
 * parameter, the identical shape used on `GET
 * /v1/design-requests/concepts/:id` and the three `design-requests.ts`
 * routes: this route's URL carries no project id, and there is no
 * `Membership.projectId` either. Filtered directly into the row fetch, so
 * a project mismatch reads IDENTICALLY to "does not exist."
 */
async function resolveDesign(
  tx: OrgTx, id: string, projectId: string,
): Promise<{ row: DesignRow; projectId: string; productType: string } | null> {
  if (!UUID.test(id)) return null;
  const rows = await tx<(DesignRow & { project_id: string; product_type: string })[]>`
    select d.id, d.product_id, d.name, d.garment_color_hex, d.print_source_kind,
           d.print_source_moodboard_image_id, d.print_source_design_request_concept_id,
           d.back_print_source_kind, d.back_print_source_moodboard_image_id,
           d.back_print_source_design_request_concept_id, d.config, d.created_at, d.updated_at,
           mc.project_id, mp.product_type
    from merchandise_designs d
    join merchandise_products mp on mp.id = d.product_id
    join merchandise_collections mc on mc.id = mp.collection_id
    where d.id = ${id}::uuid and mc.project_id = ${projectId}::uuid`;
  const row = rows[0];
  return row === undefined ? null : { row, projectId: row.project_id, productType: row.product_type };
}

/** Reads and validates the required `projectId` query parameter shared by
 * all three `/v1/merchandise/designs/:id` routes below. An OPTIONAL check
 * would not be a boundary — the same lesson `sleevePlacementError` and
 * `design-requests.ts`'s own `projectId` checks already drew — so absence
 * is 400, never a silent fall-back to org-only. */
function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

/**
 * THE SERVER'S OWN CHECK, NOT ONLY THE UI'S — a `'sleeve'` placement is
 * geometrically meaningless on a `bag` (no sleeve exists to draw it at;
 * see `placementPresetsFor` in `MerchandiseCustomizer.tsx`, which already
 * hides the option there). Hiding a button is not a boundary: a client
 * that sends `preset: 'sleeve'` for a bag directly must be refused here
 * too, or the UI's own honesty about what a bag supports becomes
 * decorative rather than real.
 */
function sleevePlacementError(config: MerchandiseConfig, productType: string): string | null {
  if (!HAS_NO_SLEEVES.has(productType)) return null;
  const offenders: string[] = [];
  for (const v of MERCH_VIEWS) {
    if (config.print[v].preset === 'sleeve') offenders.push(`print.${v}`);
    if (config.embroidery[v]?.placement.preset === 'sleeve') offenders.push(`embroidery.${v}`);
  }
  if (offenders.length === 0) return null;
  return `a 'sleeve' placement is not valid on a ${productType} (no sleeve exists): ${offenders.join(', ')}`;
}

/**
 * Either print-source pair for ONE view, validated and resolved to a kind
 * + the one id that matched — shared by front and back, and by create and
 * edit, so the trust boundary cannot drift between the four call sites.
 *
 * PROJECT-SCOPED, NOT ONLY ORG-SCOPED (Phase 8 — Phase 6's own workflow
 * audit flagged this as P2). An earlier version resolved each source
 * against `tx` alone and trusted RLS's org boundary as the only check — its
 * own comment said so explicitly: "this codebase does not enforce
 * project-level isolation on a print source, only org-level". That was
 * true and was a real gap: two projects in the SAME org are two different
 * movies/shows, and a member of one has no business pointing a design in
 * project B at a reference image or generated concept that lives in
 * project A, even though both are visible to their shared org's RLS
 * policies. The fix is the SAME join-and-filter pattern
 * `design-requests.ts` already established for this exact shape
 * (`moodboardImageId`/`targetMerchandiseProductId`/`targetScriptId`, each
 * joined to its own project-bearing table and filtered by the project in
 * scope) — extended here rather than reinvented, so the trust boundary is
 * one pattern across both routes, not two.
 *
 * `moodboard_images` carries no `project_id` of its own (only via its
 * board); `design_request_concepts` carries no `project_id` of its own
 * either (only via its request) — both joins mirror the schema's actual
 * shape, not a shortcut around it.
 */
async function resolvePrintSourceInput(
  tx: OrgTx, projectId: string, moodboardRaw: unknown, conceptRaw: unknown, fieldPrefix: string,
): Promise<
  | { ok: true; kind: PrintSourceKind | null; moodboardImageId: string | null; conceptId: string | null }
  | { ok: false; error: string }
> {
  if (moodboardRaw !== undefined && moodboardRaw !== null && conceptRaw !== undefined && conceptRaw !== null) {
    return {
      ok: false,
      error: `${fieldPrefix}MoodboardImageId and ${fieldPrefix}DesignRequestConceptId are mutually exclusive`,
    };
  }
  if (moodboardRaw !== undefined && moodboardRaw !== null) {
    if (typeof moodboardRaw !== 'string' || !UUID.test(moodboardRaw)) {
      return { ok: false, error: `${fieldPrefix}MoodboardImageId must be a uuid` };
    }
    // RLS still scopes this to the org first; the join+filter narrows it
    // further to THIS design's own project. A match from another project —
    // same org or not — comes back exactly like a nonexistent id: the
    // 400 below never distinguishes "wrong project" from "does not exist
    // at all", so a caller learns nothing about what lives elsewhere.
    const found = await tx<{ id: string }[]>`
      select mi.id from moodboard_images mi join moodboards m on m.id = mi.moodboard_id
      where mi.id = ${moodboardRaw}::uuid and m.project_id = ${projectId}::uuid`;
    if (found[0] === undefined) {
      return { ok: false, error: `${fieldPrefix}MoodboardImageId does not name a reference image in this project` };
    }
    return { ok: true, kind: 'moodboard_image', moodboardImageId: moodboardRaw, conceptId: null };
  }
  if (conceptRaw !== undefined && conceptRaw !== null) {
    if (typeof conceptRaw !== 'string' || !UUID.test(conceptRaw)) {
      return { ok: false, error: `${fieldPrefix}DesignRequestConceptId must be a uuid` };
    }
    // SAME TRUST BOUNDARY AS THE MOODBOARD CASE, one join further: a
    // concept has no project_id of its own, only its design request's.
    const found = await tx<{ id: string }[]>`
      select c.id from design_request_concepts c join design_requests dr on dr.id = c.design_request_id
      where c.id = ${conceptRaw}::uuid and dr.project_id = ${projectId}::uuid`;
    if (found[0] === undefined) {
      return {
        ok: false,
        error: `${fieldPrefix}DesignRequestConceptId does not name a generated concept in this project`,
      };
    }
    return { ok: true, kind: 'design_request_concept', moodboardImageId: null, conceptId: conceptRaw };
  }
  return { ok: true, kind: null, moodboardImageId: null, conceptId: null };
}

export function registerMerchandise(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /* ── collections ── */

  app.post('/v1/projects/:id/merchandise/collections', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });
    const description = body['description'] === undefined || body['description'] === null
      ? null : readString(body['description'], MAX_DESCRIPTION);
    if (body['description'] !== undefined && body['description'] !== null && description === null) {
      return reply.code(400).send({ error: `description must be 1-${MAX_DESCRIPTION} characters` });
    }

    const [row] = await tx<CollectionRow[]>`
      insert into merchandise_collections (org_id, project_id, name, description, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${name}, ${description}, ${membership.userId}::uuid)
      returning id, project_id, name, description, created_at, updated_at`;
    if (row === undefined) throw new Error('merchandise collection insert returned no row');
    return reply.code(201).send(toCollectionShape(row));
  }));

  app.get('/v1/projects/:id/merchandise/collections', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const collections = await tx<CollectionRow[]>`
      select id, project_id, name, description, created_at, updated_at
      from merchandise_collections where project_id = ${projectId}::uuid
      order by updated_at desc, id desc`;
    const ids = collections.map((c) => c.id);
    const counts = ids.length === 0 ? [] : await tx<{ collection_id: string; n: number }[]>`
      select collection_id, count(*)::int as n from merchandise_products
      where collection_id = any(${ids}::uuid[]) group by collection_id`;
    const countById = new Map(counts.map((c) => [c.collection_id, c.n]));

    return {
      projectId,
      collections: collections.map((row) => ({
        ...toCollectionShape(row),
        productCount: countById.get(row.id) ?? 0,
      })),
    };
  }));

  /**
   * THE STUDIO FRONT PAGE (preview36 17928–17975), from saved records only.
   *
   * Per product type, for this production: how many saved designs there are;
   * the lowest cost per piece recorded on one of them, per currency — the
   * design's "from" price, which its file invented per template; here it is
   * a figure somebody typed into a saved design's production details, or
   * nothing at all; the sizes any of them has pieces planned in; and the
   * newest three saved designs in the designs list's own shape, for the
   * version thumbnails, with the character a design was tagged for.
   *
   * A product type with no saved design is absent; the screen draws its
   * template with no versions and no price.
   */
  app.get('/v1/projects/:id/merchandise/studio', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const counts = await tx<{ product_type: string; designs: number }[]>`
      select p.product_type, count(d.id)::int as designs
      from merchandise_designs d
      join merchandise_products p on p.id = d.product_id
      join merchandise_collections c on c.id = p.collection_id
      where c.project_id = ${projectId}::uuid
      group by p.product_type`;
    // bigint arrives as a string; a cost in minor units is a whole number.
    const costs = await tx<{ product_type: string; currency: string; lowest: string }[]>`
      select p.product_type, m.currency, min(m.unit_cost_minor)::text as lowest
      from merch_design_production m
      join merchandise_designs d on d.id = m.design_id
      join merchandise_products p on p.id = d.product_id
      join merchandise_collections c on c.id = p.collection_id
      where c.project_id = ${projectId}::uuid and m.unit_cost_minor is not null
      group by p.product_type, m.currency
      order by m.currency`;
    const sizes = await tx<{ product_type: string; size: string }[]>`
      select distinct p.product_type, s.key as size
      from merch_design_production m
      join merchandise_designs d on d.id = m.design_id
      join merchandise_products p on p.id = d.product_id
      join merchandise_collections c on c.id = p.collection_id
      cross join lateral jsonb_each(m.sizes) s
      -- CASE, not AND: SQL does not promise to test the type before the cast, and a
      -- size somebody stored as a string would otherwise fail the whole page.
      where c.project_id = ${projectId}::uuid
        and (case when jsonb_typeof(s.value) = 'number' then (s.value)::text::numeric else 0 end) > 0`;
    const newest = await tx<{ id: string; product_type: string; product_id: string; product_name: string; collection_id: string; character_name: string | null }[]>`
      select ranked.id, ranked.product_type, ranked.product_id, ranked.product_name, ranked.collection_id, ranked.character_name
      from (
        select d.id, p.product_type, p.id as product_id, p.name as product_name, p.collection_id,
               ch.canonical_name as character_name, d.updated_at,
               row_number() over (partition by p.product_type order by d.updated_at desc, d.id desc) as rank
        from merchandise_designs d
        join merchandise_products p on p.id = d.product_id
        join merchandise_collections c on c.id = p.collection_id
        left join merch_design_production m on m.design_id = d.id
        left join characters ch on ch.id = m.character_id
        where c.project_id = ${projectId}::uuid
      ) ranked
      where ranked.rank <= 3
      order by ranked.product_type, ranked.updated_at desc, ranked.id desc`;
    const ids = newest.map((n) => n.id);
    const rows = ids.length === 0 ? [] : await tx<DesignRow[]>`
      select ${tx.unsafe(DESIGN_SELECT)} from merchandise_designs where id = any(${ids}::uuid[])`;
    const rowById = new Map(rows.map((r) => [r.id, r]));

    const versions: { productType: string; productId: string; productName: string; collectionId: string; characterName: string | null; design: PublicDesignShape }[] = [];
    for (const n of newest) {
      const row = rowById.get(n.id);
      if (row === undefined) throw new Error(`impossible: design ${n.id} was ranked and is not readable`);
      versions.push({
        productType: n.product_type, productId: n.product_id, productName: n.product_name,
        collectionId: n.collection_id, characterName: n.character_name,
        design: await toDesignShape(tx, storage, row),
      });
    }
    return {
      projectId,
      products: counts.map((c) => ({
        productType: c.product_type,
        designs: c.designs,
        from: costs.filter((x) => x.product_type === c.product_type).map((x) => ({ currency: x.currency, amountMinor: Number(x.lowest) })),
        sizes: sizes.filter((x) => x.product_type === c.product_type).map((x) => x.size),
      })),
      versions,
    };
  }));

  /* ── products ── */

  app.post('/v1/merchandise/collections/:id/products', orgRoute(async ({ tx, membership, request, reply }) => {
    const collectionId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const collection = await resolveCollection(tx, collectionId, projectId);
    if (collection === null) return reply.code(404).send({ error: 'collection not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });
    const productType = body['productType'];
    if (typeof productType !== 'string' || !(PRODUCT_TYPES as readonly string[]).includes(productType)) {
      return reply.code(400).send({ error: `productType must be one of ${PRODUCT_TYPES.join(', ')}` });
    }
    const packSizeRaw = body['packSize'];
    const packSize = packSizeRaw === undefined ? 1 : packSizeRaw;
    if (typeof packSize !== 'number' || !Number.isInteger(packSize) || packSize < 1 || packSize > 24) {
      return reply.code(400).send({ error: 'packSize must be an integer from 1 to 24' });
    }

    const [row] = await tx<ProductRow[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, pack_size, created_by)
      values (${membership.orgId}::uuid, ${collectionId}::uuid, ${productType as ProductType}, ${name},
              ${packSize}, ${membership.userId}::uuid)
      returning id, collection_id, product_type, name, pack_size, created_at`;
    if (row === undefined) throw new Error('merchandise product insert returned no row');
    return reply.code(201).send(toProductShape(row));
  }));

  app.get('/v1/merchandise/collections/:id/products', orgRoute(async ({ tx, request, reply }) => {
    const collectionId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const collection = await resolveCollection(tx, collectionId, projectId);
    if (collection === null) return reply.code(404).send({ error: 'collection not found' });

    const products = await tx<ProductRow[]>`
      select id, collection_id, product_type, name, pack_size, created_at
      from merchandise_products where collection_id = ${collectionId}::uuid
      order by created_at asc, id asc`;
    return { collection: toCollectionShape(collection), products: products.map(toProductShape) };
  }));

  /** One product with its collection and project context, for a customiser
   * page's initial load — the breadcrumb a person reads to know where they
   * are (Movie / Collection / Product) comes from this, not three round trips. */
  app.get('/v1/merchandise/products/:id', orgRoute(async ({ tx, request, reply }) => {
    const productId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const product = await resolveProduct(tx, productId, projectId);
    if (product === null) return reply.code(404).send({ error: 'product not found' });
    const collection = await resolveCollection(tx, product.collection_id, projectId);
    if (collection === null) {
      // Cascade means this should not happen, but a dangling reference is
      // reported, never assumed away.
      return reply.code(404).send({ error: 'this product\'s collection no longer exists' });
    }
    const [project] = await tx<{ id: string; title: string }[]>`
      select id, title from projects where id = ${collection.project_id}::uuid`;
    return {
      product: toProductShape(product),
      collection: toCollectionShape(collection),
      project: project === undefined ? null : { id: project.id, title: project.title },
    };
  }));

  /* ── designs ── */

  app.post('/v1/merchandise/products/:id/designs', orgRoute(async ({ tx, membership, request, reply }) => {
    const productId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const product = await resolveProduct(tx, productId, projectId);
    if (product === null) return reply.code(404).send({ error: 'product not found' });
    const collection = await resolveCollection(tx, product.collection_id, projectId);
    if (collection === null) return reply.code(404).send({ error: 'this product\'s collection no longer exists' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const colorRaw = body['garmentColorHex'];
    const garmentColorHex = colorRaw === undefined ? '#f6f2ea' : colorRaw;
    if (typeof garmentColorHex !== 'string' || !HEX.test(garmentColorHex)) {
      return reply.code(400).send({ error: 'garmentColorHex must be a #rrggbb hex colour' });
    }

    const front = await resolvePrintSourceInput(
      tx, collection.project_id, body['printSourceMoodboardImageId'], body['printSourceDesignRequestConceptId'], 'printSource',
    );
    if (!front.ok) return reply.code(400).send({ error: front.error });
    const back = await resolvePrintSourceInput(
      tx, collection.project_id, body['backPrintSourceMoodboardImageId'], body['backPrintSourceDesignRequestConceptId'],
      'backPrintSource',
    );
    if (!back.ok) return reply.code(400).send({ error: back.error });

    const config = body['config'];
    if (config !== undefined && (typeof config !== 'object' || config === null || Array.isArray(config))) {
      return reply.code(400).send({ error: 'config must be an object' });
    }
    const configIn = (typeof config === 'object' && config !== null ? config : {}) as Record<string, unknown>;
    const regionPrint = await resolveRegionPrintInput(tx, collection.project_id, configIn['regionPrint']);
    if (!regionPrint.ok) return reply.code(400).send({ error: regionPrint.error });
    let normalizedConfig;
    try {
      assertNoRetiredEmbroideryField(config);
      normalizedConfig = normalizeMerchandiseConfig(
        config, { orgId: membership.orgId, projectId: collection.project_id }, regionPrint.value,
      );
    } catch (error) {
      if (error instanceof RetiredEmbroideryFieldError) {
        return reply.code(400).send({ error: 'config.embroidery.sourceKey no longer accepted', detail: error.message });
      }
      throw error;
    }
    const sleeveError = sleevePlacementError(normalizedConfig, product.product_type);
    if (sleeveError !== null) return reply.code(400).send({ error: sleeveError });

    const [row] = await tx<DesignRow[]>`
      insert into merchandise_designs
        (org_id, product_id, name, garment_color_hex, print_source_kind,
         print_source_moodboard_image_id, print_source_design_request_concept_id,
         back_print_source_kind, back_print_source_moodboard_image_id,
         back_print_source_design_request_concept_id, config, created_by)
      values (${membership.orgId}::uuid, ${productId}::uuid, ${name}, ${garmentColorHex}, ${front.kind},
              ${front.moodboardImageId}, ${front.conceptId},
              ${back.kind}, ${back.moodboardImageId}, ${back.conceptId},
              ${tx.json(normalizedConfig as never)}, ${membership.userId}::uuid)
      returning ${tx.unsafe(DESIGN_SELECT)}`;
    if (row === undefined) throw new Error('merchandise design insert returned no row');
    return reply.code(201).send(await toDesignShape(tx, storage, row));
  }));

  app.get('/v1/merchandise/products/:id/designs', orgRoute(async ({ tx, membership, request, reply }) => {
    const productId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const product = await resolveProduct(tx, productId, projectId);
    if (product === null) return reply.code(404).send({ error: 'product not found' });
    const collection = await resolveCollection(tx, product.collection_id, projectId);
    if (collection === null) return reply.code(404).send({ error: 'this product\'s collection no longer exists' });

    const designs = await tx<DesignRow[]>`
      select ${tx.unsafe(DESIGN_SELECT)}
      from merchandise_designs where product_id = ${productId}::uuid
      order by updated_at desc, id desc`;
    return {
      product: toProductShape(product),
      designs: await Promise.all(designs.map((row) => toDesignShape(tx, storage, row))),
    };
  }));

  /** One saved design, for opening it to edit — the same shape the list
   * already returns per item, available without re-fetching the whole
   * product's list. */
  app.get('/v1/merchandise/designs/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const found = await resolveDesign(tx, id, projectId);
    if (found === null) return reply.code(404).send({ error: 'design not found' });
    return toDesignShape(tx, storage, found.row);
  }));

  /**
   * EDIT A SAVED DESIGN IN PLACE — the thing `POST .../designs` cannot do:
   * open a design, change it, save it back onto the SAME row rather than
   * minting a new one.
   *
   * TRUE PARTIAL-UPDATE SEMANTICS: a field ABSENT from the body is left
   * UNCHANGED; a field PRESENT replaces it (wholesale, for `config` —
   * there is no field-level merge inside it). This is the actual
   * convention `PATCH /v1/costumes/:id` uses (every column there is a
   * `body[x] === undefined ? tx\`x\` : ...` ternary) — an earlier version
   * of THIS route claimed that same convention in its own comment while
   * actually defaulting every omitted field instead, which would have let
   * any caller sending a partial body (a plain rename, say) silently
   * reset the colour to its default and WIPE the print source and all
   * embroidery back to empty. Caught in review before being exploited by
   * anything other than this route's own (always-complete) web caller.
   */
  app.patch('/v1/merchandise/designs/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const queryProjectId = requireProjectId(request);
    if (queryProjectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const found = await resolveDesign(tx, id, queryProjectId);
    if (found === null) return reply.code(404).send({ error: 'design not found' });
    const scope = { orgId: membership.orgId, projectId: found.projectId };

    const body = (request.body ?? {}) as Record<string, unknown>;

    // NAME: present-but-empty is 400 ("you asked to change it to nothing");
    // absent means unchanged.
    const nameProvided = body['name'] !== undefined;
    if (nameProvided && readString(body['name'], MAX_NAME) === null) {
      return reply.code(400).send({ error: 'name cannot be empty' });
    }
    const name = nameProvided ? (readString(body['name'], MAX_NAME) as string) : null;

    // COLOUR: present-but-invalid is 400; absent means unchanged.
    const colorProvided = body['garmentColorHex'] !== undefined;
    if (colorProvided && (typeof body['garmentColorHex'] !== 'string' || !HEX.test(body['garmentColorHex']))) {
      return reply.code(400).send({ error: 'garmentColorHex must be a #rrggbb hex colour' });
    }
    const garmentColorHex = colorProvided ? (body['garmentColorHex'] as string) : null;

    // PRINT SOURCE, per view: "provided" means EITHER half of the pair was
    // named — the pair is replaced together, same mutual-exclusivity rule
    // as create. Neither named at all means unchanged, not cleared.
    const frontProvided = body['printSourceMoodboardImageId'] !== undefined
      || body['printSourceDesignRequestConceptId'] !== undefined;
    const front = frontProvided ? await resolvePrintSourceInput(
      tx, found.projectId, body['printSourceMoodboardImageId'], body['printSourceDesignRequestConceptId'], 'printSource',
    ) : null;
    if (front !== null && !front.ok) return reply.code(400).send({ error: front.error });
    const backProvided = body['backPrintSourceMoodboardImageId'] !== undefined
      || body['backPrintSourceDesignRequestConceptId'] !== undefined;
    const back = backProvided ? await resolvePrintSourceInput(
      tx, found.projectId, body['backPrintSourceMoodboardImageId'], body['backPrintSourceDesignRequestConceptId'],
      'backPrintSource',
    ) : null;
    if (back !== null && !back.ok) return reply.code(400).send({ error: back.error });

    // CONFIG: present replaces it WHOLESALE (no key-level merge — the
    // client always sends its complete config when it sends one at all,
    // same as `costumes.ts`'s own `PATCH`); absent leaves the stored
    // config untouched.
    const configProvided = body['config'] !== undefined;
    const config = body['config'];
    if (configProvided && (typeof config !== 'object' || config === null || Array.isArray(config))) {
      return reply.code(400).send({ error: 'config must be an object' });
    }
    let normalizedConfig: MerchandiseConfig | null = null;
    if (configProvided) {
      // WHOLESALE, same as every other key inside `config`: a region print
      // not named in this request is gone from the next read, not merged
      // with whatever the row had before — the client always sends its
      // complete config when it sends one at all (see the comment above).
      const configIn = (typeof config === 'object' && config !== null ? config : {}) as Record<string, unknown>;
      const regionPrint = await resolveRegionPrintInput(tx, found.projectId, configIn['regionPrint']);
      if (!regionPrint.ok) return reply.code(400).send({ error: regionPrint.error });
      try {
        assertNoRetiredEmbroideryField(config);
        normalizedConfig = normalizeMerchandiseConfig(config, scope, regionPrint.value);
      } catch (error) {
        if (error instanceof RetiredEmbroideryFieldError) {
          return reply.code(400).send({ error: 'config.embroidery.sourceKey no longer accepted', detail: error.message });
        }
        throw error;
      }
      const sleeveError = sleevePlacementError(normalizedConfig, found.productType);
      if (sleeveError !== null) return reply.code(400).send({ error: sleeveError });
    }

    const [row] = await tx<DesignRow[]>`
      update merchandise_designs set
        name = ${nameProvided ? name : tx`name`},
        garment_color_hex = ${colorProvided ? garmentColorHex : tx`garment_color_hex`},
        print_source_kind = ${frontProvided && front?.ok === true ? front.kind : tx`print_source_kind`},
        print_source_moodboard_image_id = ${
          frontProvided && front?.ok === true ? front.moodboardImageId : tx`print_source_moodboard_image_id`
        },
        print_source_design_request_concept_id = ${
          frontProvided && front?.ok === true ? front.conceptId : tx`print_source_design_request_concept_id`
        },
        back_print_source_kind = ${backProvided && back?.ok === true ? back.kind : tx`back_print_source_kind`},
        back_print_source_moodboard_image_id = ${
          backProvided && back?.ok === true ? back.moodboardImageId : tx`back_print_source_moodboard_image_id`
        },
        back_print_source_design_request_concept_id = ${
          backProvided && back?.ok === true ? back.conceptId : tx`back_print_source_design_request_concept_id`
        },
        config = ${configProvided ? tx.json(normalizedConfig as never) : tx`config`},
        updated_at = now()
      where id = ${id}::uuid
      returning ${tx.unsafe(DESIGN_SELECT)}`;
    if (row === undefined) throw new Error('merchandise design update returned no row');
    return toDesignShape(tx, storage, row);
  }));

  /** Explicit delete — a designer removing a saved design they no longer
   * want, not something anything else cascades into. */
  app.delete('/v1/merchandise/designs/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const found = await resolveDesign(tx, id, projectId);
    if (found === null) return reply.code(404).send({ error: 'design not found' });
    await tx`delete from merchandise_designs where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /* ── themed bundles (Phase 11) — a named grouping of several DIFFERENT
   * products within one collection. See migration 0084's own header for
   * the full reasoning: NOT `packSize` (N identical units of ONE product)
   * and not a replacement for it; membership is a PRODUCT, not a design,
   * so a product can be bundled before it has ever been customised. */

  registerMerchandiseBundles(app, orgRoute);
}

interface BundleRow {
  id: string; collection_id: string; name: string; description: string | null;
  created_at: Date | string; updated_at: Date | string;
}
interface BundleItemRow {
  id: string; bundle_id: string; product_id: string; position: number; created_at: Date | string;
}
interface BundleMemberDesignRow { product_id: string; id: string; name: string; garment_color_hex: string }

function toBundleShape(row: BundleRow): {
  id: string; collectionId: string; name: string; description: string | null;
  createdAt: string; updatedAt: string;
} {
  return {
    id: row.id, collectionId: row.collection_id, name: row.name, description: row.description,
    createdAt: toIso(row.created_at), updatedAt: toIso(row.updated_at),
  };
}

async function resolveBundle(tx: OrgTx, id: string, projectId: string): Promise<BundleRow | null> {
  if (!UUID.test(id)) return null;
  const rows = await tx<BundleRow[]>`
    select mb.id, mb.collection_id, mb.name, mb.description, mb.created_at, mb.updated_at
    from merchandise_bundles mb
    join merchandise_collections mc on mc.id = mb.collection_id
    where mb.id = ${id}::uuid and mc.project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

/**
 * Every member of one bundle, in display order, each carrying its
 * product's own name/type/pack size and — "where available" — the
 * product's most recently updated saved design. NEVER claims a product
 * has a saved design when none exists; `design` is `null` in that case,
 * not an invented placeholder. A product can legitimately be bundled
 * before it has ever been customised (see this file's own Phase 11
 * header note) — this is the honest read-side statement of that.
 */
async function resolveBundleItems(tx: OrgTx, bundleId: string): Promise<{
  itemId: string; productId: string; productName: string; productType: string; packSize: number;
  position: number; design: { id: string; name: string; garmentColorHex: string } | null;
}[]> {
  const items = await tx<(BundleItemRow & ProductRow)[]>`
    select bi.id, bi.bundle_id, bi.product_id, bi.position, bi.created_at,
           mp.product_type, mp.name, mp.pack_size
    from merchandise_bundle_items bi
    join merchandise_products mp on mp.id = bi.product_id
    where bi.bundle_id = ${bundleId}::uuid
    order by bi.position asc, bi.created_at asc, bi.id asc`;
  const productIds = items.map((i) => i.product_id);
  const designs = productIds.length === 0 ? [] : await tx<BundleMemberDesignRow[]>`
    select distinct on (product_id) product_id, id, name, garment_color_hex
    from merchandise_designs
    where product_id = any(${productIds}::uuid[])
    order by product_id, updated_at desc`;
  const designByProduct = new Map(designs.map((d) => [d.product_id, d]));
  return items.map((item) => {
    const design = designByProduct.get(item.product_id) ?? null;
    return {
      itemId: item.id, productId: item.product_id, productName: item.name,
      productType: item.product_type, packSize: item.pack_size, position: item.position,
      design: design === null ? null : { id: design.id, name: design.name, garmentColorHex: design.garment_color_hex },
    };
  });
}

function registerMerchandiseBundles(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.post('/v1/merchandise/collections/:id/bundles', orgRoute(async ({ tx, membership, request, reply }) => {
    const collectionId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const collection = await resolveCollection(tx, collectionId, projectId);
    if (collection === null) return reply.code(404).send({ error: 'collection not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });
    const description = body['description'] === undefined || body['description'] === null
      ? null : readString(body['description'], MAX_DESCRIPTION);
    if (body['description'] !== undefined && body['description'] !== null && description === null) {
      return reply.code(400).send({ error: `description must be 1-${MAX_DESCRIPTION} characters` });
    }

    const [row] = await tx<BundleRow[]>`
      insert into merchandise_bundles (org_id, collection_id, name, description, created_by)
      values (${membership.orgId}::uuid, ${collectionId}::uuid, ${name}, ${description}, ${membership.userId}::uuid)
      returning id, collection_id, name, description, created_at, updated_at`;
    if (row === undefined) throw new Error('merchandise bundle insert returned no row');
    return reply.code(201).send({ ...toBundleShape(row), items: [] });
  }));

  app.get('/v1/merchandise/collections/:id/bundles', orgRoute(async ({ tx, request, reply }) => {
    const collectionId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const collection = await resolveCollection(tx, collectionId, projectId);
    if (collection === null) return reply.code(404).send({ error: 'collection not found' });

    const bundles = await tx<BundleRow[]>`
      select id, collection_id, name, description, created_at, updated_at
      from merchandise_bundles where collection_id = ${collectionId}::uuid
      order by updated_at desc, id desc`;
    const ids = bundles.map((b) => b.id);
    const counts = ids.length === 0 ? [] : await tx<{ bundle_id: string; n: number }[]>`
      select bundle_id, count(*)::int as n from merchandise_bundle_items
      where bundle_id = any(${ids}::uuid[]) group by bundle_id`;
    const countById = new Map(counts.map((c) => [c.bundle_id, c.n]));

    return {
      collection: toCollectionShape(collection),
      bundles: bundles.map((row) => ({ ...toBundleShape(row), itemCount: countById.get(row.id) ?? 0 })),
    };
  }));

  app.get('/v1/merchandise/bundles/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const bundle = await resolveBundle(tx, id, projectId);
    if (bundle === null) return reply.code(404).send({ error: 'bundle not found' });
    const items = await resolveBundleItems(tx, id);
    return { ...toBundleShape(bundle), items };
  }));

  /** Rename / re-describe — true partial-update semantics, the same
   * convention `PATCH /v1/merchandise/designs/:id` already uses: a field
   * absent from the body is unchanged, present replaces it. Membership
   * changes go through the dedicated item routes below, never through
   * this one — two different concerns, two different endpoints, the
   * same split `costumes.ts` already draws between a record's own
   * fields and its related rows. */
  app.patch('/v1/merchandise/bundles/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const bundle = await resolveBundle(tx, id, projectId);
    if (bundle === null) return reply.code(404).send({ error: 'bundle not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const nameProvided = body['name'] !== undefined;
    if (nameProvided && readString(body['name'], MAX_NAME) === null) {
      return reply.code(400).send({ error: 'name cannot be empty' });
    }
    const name = nameProvided ? (readString(body['name'], MAX_NAME) as string) : null;

    const descriptionProvided = body['description'] !== undefined;
    let description: string | null = null;
    if (descriptionProvided) {
      if (body['description'] === null) {
        description = null;
      } else {
        description = readString(body['description'], MAX_DESCRIPTION);
        if (description === null) {
          return reply.code(400).send({ error: `description must be 1-${MAX_DESCRIPTION} characters` });
        }
      }
    }

    const [row] = await tx<BundleRow[]>`
      update merchandise_bundles set
        name = ${nameProvided ? name : tx`name`},
        description = ${descriptionProvided ? description : tx`description`},
        updated_at = now()
      where id = ${id}::uuid
      returning id, collection_id, name, description, created_at, updated_at`;
    if (row === undefined) throw new Error('merchandise bundle update returned no row');
    const items = await resolveBundleItems(tx, id);
    return { ...toBundleShape(row), items };
  }));

  /** Explicit delete — removes the bundle and its OWN membership rows
   * (`ON DELETE CASCADE`, 0084). Never touches the member products or
   * their saved designs, proved by `constraints.test.ts`'s own cascade
   * test, not merely asserted here. */
  app.delete('/v1/merchandise/bundles/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const bundle = await resolveBundle(tx, id, projectId);
    if (bundle === null) return reply.code(404).send({ error: 'bundle not found' });
    await tx`delete from merchandise_bundles where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /**
   * ADD A MEMBER. The cross-table invariant a CHECK cannot state (0084's
   * own header): the product's own collection must match the bundle's.
   * Checked here, by joining to the product's own row — the exact same
   * "resolved against an explicit scope, not merely against this org"
   * discipline Phase 8 already applied to print sources, one level
   * further in (collection, not project — project agreement is implied,
   * since a collection already belongs to exactly one project).
   */
  app.post('/v1/merchandise/bundles/:id/items', orgRoute(async ({ tx, membership, request, reply }) => {
    const bundleId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const bundle = await resolveBundle(tx, bundleId, projectId);
    if (bundle === null) return reply.code(404).send({ error: 'bundle not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const productId = body['productId'];
    if (typeof productId !== 'string' || !UUID.test(productId)) {
      return reply.code(400).send({ error: 'productId must be a uuid' });
    }
    const product = await tx<{ id: string }[]>`
      select id from merchandise_products where id = ${productId}::uuid and collection_id = ${bundle.collection_id}::uuid`;
    if (product[0] === undefined) {
      return reply.code(400).send({ error: 'productId does not name a product in this bundle\'s own collection' });
    }
    const already = await tx<{ id: string }[]>`
      select id from merchandise_bundle_items
      where bundle_id = ${bundleId}::uuid and product_id = ${productId}::uuid`;
    if (already[0] !== undefined) {
      return reply.code(400).send({ error: 'this product is already in the bundle' });
    }

    const [positionRow] = await tx<{ next_position: number }[]>`
      select coalesce(max(position) + 1, 0) as next_position from merchandise_bundle_items
      where bundle_id = ${bundleId}::uuid`;
    const nextPosition = positionRow?.next_position ?? 0;
    await tx`
      insert into merchandise_bundle_items (org_id, bundle_id, product_id, position)
      values (${membership.orgId}::uuid, ${bundleId}::uuid, ${productId}::uuid, ${nextPosition})`;
    const items = await resolveBundleItems(tx, bundleId);
    return reply.code(201).send({ items });
  }));

  /** Remove a member — never deletes the product or any of its designs,
   * only this one membership row. */
  app.delete('/v1/merchandise/bundles/:id/items/:productId', orgRoute(async ({ tx, request, reply }) => {
    const { id: bundleId, productId } = request.params as { id: string; productId: string };
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const bundle = await resolveBundle(tx, bundleId, projectId);
    if (bundle === null) return reply.code(404).send({ error: 'bundle not found' });
    if (!UUID.test(productId)) return reply.code(400).send({ error: 'productId must be a uuid' });

    const deleted = await tx<{ id: string }[]>`
      delete from merchandise_bundle_items
      where bundle_id = ${bundleId}::uuid and product_id = ${productId}::uuid
      returning id`;
    if (deleted[0] === undefined) return reply.code(404).send({ error: 'this product is not a member of this bundle' });
    const items = await resolveBundleItems(tx, bundleId);
    return { items };
  }));

  /**
   * REORDER. Takes the COMPLETE list of this bundle's own product ids, in
   * the desired display order — never a single index move, which is how
   * a partial reorder silently drops whichever member the client forgot
   * to include. Rejects a list that does not name EXACTLY this bundle's
   * current members (no add, no remove, no duplicate) — reordering is
   * one concern, membership is another, the same split `PATCH .../
   * bundles/:id` already draws for name/description versus items.
   */
  app.patch('/v1/merchandise/bundles/:id/items/order', orgRoute(async ({ tx, request, reply }) => {
    const bundleId = (request.params as { id: string }).id;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const bundle = await resolveBundle(tx, bundleId, projectId);
    if (bundle === null) return reply.code(404).send({ error: 'bundle not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const order = body['productIds'];
    if (!Array.isArray(order) || !order.every((v) => typeof v === 'string' && UUID.test(v))) {
      return reply.code(400).send({ error: 'productIds must be an array of uuids' });
    }
    const current = await tx<{ product_id: string }[]>`
      select product_id from merchandise_bundle_items where bundle_id = ${bundleId}::uuid`;
    const currentSet = new Set(current.map((r) => r.product_id));
    const orderSet = new Set(order as string[]);
    const sameMembers = currentSet.size === orderSet.size && [...currentSet].every((id) => orderSet.has(id));
    if (!sameMembers) {
      return reply.code(400).send({
        error: 'productIds must name exactly this bundle\'s current members, no more and no fewer',
      });
    }

    for (let i = 0; i < order.length; i += 1) {
      await tx`
        update merchandise_bundle_items set position = ${i}
        where bundle_id = ${bundleId}::uuid and product_id = ${order[i] as string}::uuid`;
    }
    const items = await resolveBundleItems(tx, bundleId);
    return { items };
  }));
}
