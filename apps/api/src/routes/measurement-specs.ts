/**
 * Garment measurement specifications — POM, sizing, grading, tolerance.
 *
 * A DIFFERENT feature from `characters.ts`'s measurements endpoints, on
 * purpose: those store a person's body; this stores a garment's pattern,
 * at every size it is cut in. See the header comment on the schema tables
 * in packages/db/src/schema.ts for the full reasoning — it is not repeated
 * here.
 *
 * THE CALCULATION IS NEVER DONE TWICE. Every mutation that could invalidate a
 * calculated cell — adding a POM, changing its base or grade, changing the
 * spec's size range or base size — calls into measurement-grading.ts rather
 * than recomputing inline. One place decides what a cell should read; this
 * file only decides WHEN that place needs to run.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import {
  calibrationCmPerUnit, distanceCm, nextMarkerLabels, recalculateAllPomsForSpecification,
  recalculatePomValues, relabelSketchPoms,
} from '../measurement-grading.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { recordActivity } from '../activity.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME = 200;
const MAX_SIZE_LABEL = 20;
const MAX_SIZES = 20;
const UNIQUE_VIOLATION = '23505';
const VIEWS = ['front', 'side', 'back'] as const;
type SketchView = (typeof VIEWS)[number];
/** Grid units, not cm — a generous canvas bound, not a garment-size limit. */
const MAX_GRID = 500;

function readString(raw: unknown, max = MAX_NAME): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed.slice(0, max);
}

/** Ordered, deduplicated, bounded. Empty or oversized input is rejected outright. */
function readSizeLabels(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SIZES) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return null;
    const trimmed = item.trim();
    if (trimmed === '' || trimmed.length > MAX_SIZE_LABEL) return null;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out.length === 0 ? null : out;
}

function readRequiredNumber(raw: unknown, min: number, max: number): number | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return 'invalid';
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || n < min || n > max) return 'invalid';
  return n;
}

/** Present-but-empty and absent both mean "not set". Only an unparseable
 * present value is a client error — mirrors characters.ts's readNumeric. */
function readOptionalNumber(
  raw: unknown, min: number, max: number,
): { ok: true; value: number | null } | { ok: false } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || n < min || n > max) return { ok: false };
  return { ok: true, value: n };
}

function readView(raw: unknown): SketchView | 'invalid' {
  if (raw === undefined) return 'front';
  return typeof raw === 'string' && (VIEWS as readonly string[]).includes(raw) ? (raw as SketchView) : 'invalid';
}

/**
 * ══ PROJECT SCOPING, THE SAME PATTERN AS characters.ts AND scripts.ts ══
 *
 * Every route below takes a specification id, a garment id, a POM id or a
 * garment-identity id from the URL — never a project id — and there is no
 * `Membership.projectId` on a session to fall back on. RLS stops another
 * ORGANISATION's row being reached; it does nothing about another PROJECT in
 * the SAME org, because every one of these tables carries `org_id` and RLS is
 * written against that column alone.
 *
 * So a caller who is a legitimate member of this org, but of a DIFFERENT
 * production within it, could read, edit, re-grade, or permanently delete
 * another production's garment measurement spec, its POMs, its calibration
 * photographs, or its garment identities — just by supplying that
 * production's own ids, which are not secrets and appear in ordinary URLs and
 * API responses throughout the app.
 *
 * The fix is the one already used for characters, moodboards, merchandise and
 * scripts: a REQUIRED `projectId` query parameter, checked directly against
 * the resource's own `project_id` in SQL. A mismatch reads IDENTICALLY to "not
 * found" — never a different status or message that would leak the row's
 * existence in another project.
 */
function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

async function resolveSpecificationInProject(
  tx: OrgTx, specId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from measurement_specifications
    where id = ${specId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

async function resolveGarmentIdentityInProject(
  tx: OrgTx, identityId: string, projectId: string,
): Promise<{ id: string } | null> {
  const rows = await tx<{ id: string }[]>`
    select id from garment_identities
    where id = ${identityId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

/**
 * What kind of measurement a POM is. Stored on the measurement itself rather
 * than inferred from its name or from a hardcoded set of region names in the
 * renderer — see migration 0058 for why.
 */
const MEASUREMENT_TYPES = ['point_to_point', 'circumference'] as const;
type MeasurementType = (typeof MEASUREMENT_TYPES)[number];

/** Absent means "unchanged / use the column default", which is why this
 * returns `undefined` rather than defaulting to a value here: a POST omitting
 * it takes the column's own default, and a PATCH omitting it leaves the
 * stored value alone. Only an explicitly supplied value is validated. */
function readMeasurementType(raw: unknown): MeasurementType | undefined | 'invalid' {
  if (raw === undefined) return undefined;
  return typeof raw === 'string' && (MEASUREMENT_TYPES as readonly string[]).includes(raw)
    ? (raw as MeasurementType)
    : 'invalid';
}

const SECTIONS = ['upper', 'bottom'] as const;
/**
 * WHAT the costume is. Must stay in step with the CHECK on
 * `measurement_specifications.garment_type` (0061) and with `GARMENT_TYPES` in
 * the web client, which is where the per-type ease defaults live.
 *
 * NOT a duplicate of `measurement_categories`. A category is free text a
 * department invents to organise its own specs; this decides which body
 * regions get an allowance at all, which free text cannot answer.
 */
const GARMENT_TYPES = [
  'top', 'tshirt', 'blouse', 'jacket', 'dress', 'trousers', 'skirt', 'shorts',
  'costume_top', 'costume_bottom', 'custom',
] as const;
/** HOW MUCH room. NOT NULL in the database with a default of 'regular'. */
const FIT_PROFILES = ['fitted', 'regular', 'relaxed', 'oversized'] as const;

/**
 * What to call a garment carried across from a specification's own columns.
 *
 * The user-facing labels live in the web app; these are the same words, needed
 * here only so a promoted garment arrives with a name a person recognises
 * rather than `costume_top`. A garment NAME is free text a costume person
 * chooses, so this is a starting point they can immediately rewrite — not a
 * second vocabulary anything computes from.
 */
const GARMENT_TYPE_LABELS: Record<string, string> = {
  top: 'Shirt / Top', tshirt: 'T-Shirt', blouse: 'Blouse', jacket: 'Jacket / Coat',
  dress: 'Dress', trousers: 'Trousers / Pants', skirt: 'Skirt', shorts: 'Shorts',
  costume_top: 'Costume Top', costume_bottom: 'Costume Bottom', custom: 'Custom',
};

/** A garment's name: present, trimmed, and short enough to sit in a list. The
 * CHECK in 0062 refuses the same things; this turns a would-be 500 into a 400
 * that says what was wrong. */
function readName(raw: unknown): string | 'invalid' {
  if (typeof raw !== 'string') return 'invalid';
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.length > 120) return 'invalid';
  return trimmed;
}
/**
 * A fit profile, or NULL meaning "the piece answers this" (0063).
 *
 * `null` is a REAL value here and not an absence: a fitting that stores no fit
 * of its own inherits the piece's default, and inheriting is something a caller
 * asks for by name. `undefined` — the field not sent at all — is a different
 * thing again and is decided at each call site, because it means "leave it" on
 * a PATCH and "use the ordinary answer" on a POST.
 */
function readFitProfile(raw: unknown): (typeof FIT_PROFILES)[number] | null | 'invalid' {
  if (raw === null) return null;
  if (typeof raw !== 'string' || !(FIT_PROFILES as readonly string[]).includes(raw)) return 'invalid';
  return raw as (typeof FIT_PROFILES)[number];
}

/** Free text a costume person writes about a piece or about one scene's use of
 * it. Empty is stored as NULL so "written and then cleared" and "never written"
 * are one state rather than two that render the same. */
function readNotes(raw: unknown): string | null | 'invalid' {
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 500) return 'invalid';
  return raw;
}

/** The sanity band `specification_ease_overrides_in_range` enforces. Repeated
 * here so a bad value comes back as a named 400 rather than a raw
 * constraint-violation 500 — the same reason `readCoordinates` mirrors
 * `specification_poms_coords_complete`. */
const EASE_MIN_CM = 0;
const EASE_MAX_CM = 60;
const BODY_KINDS = ['man', 'woman', 'kid'] as const;
const STATUSES = ['draft', 'final'] as const;

/**
 * THE SCENE A SPECIFICATION'S `scene_key` NAMES, AS AT MOST ONE ROW.
 *
 * Correlated on `s`, the specification, and used as
 * `left join lateral (...) sc on true`. A fingerprint is the scene's content,
 * so every upload of a script repeats it (and so does the same script in
 * another production of the org). A plain join returned one row per copy.
 * This keeps to the specification's own production and takes the newest
 * upload that still has the scene — the newest-upload order the connected
 * panels use (connections/production.ts), except that an upload without the
 * scene is passed over rather than read as "no scene".
 */
const NEWEST_SCENE = `select sc.slug, sc.location, sc.display_number, sc.scene_index
  from scenes sc join scripts sp on sp.id = sc.script_id
  where sp.project_id = s.project_id and ('p:' || sc.fingerprint) = s.scene_key
  order by sp.created_at desc, sp.id desc, sc.scene_index asc, sc.id asc
  limit 1`;

/** WHERE ON A BODY a measurement is taken. Must stay in step with the CHECK on
 * both `pom_definitions.body_region` and `specification_poms.body_region`
 * (0054, 0058, widened by 0060) and with `BodyRegion` in the web client.
 *
 * `knee` and `ankle` are measured constantly and the croquis can resize
 * neither; the figure narrows this list to what it can draw rather than this
 * list shrinking to what the figure knows. See 0060. Exported for the
 * glossary's own edit (routes/tailor-sends.ts), so there is one list. */
export const BODY_REGIONS = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'inseam', 'thigh',
  'knee', 'ankle', 'length',
  /* 0068. Where a tape goes — height is stature, the bust bands are the
     ribcage above and below the chest. None of the three is a shape the
     croquis resizes; the web client narrows `SimulationRegion` to say so. */
  'height', 'upper-bust', 'under-bust',
] as const;

/**
 * The bendable edges, mirroring the catalogue in `apps/web/lib/body-curves.ts`
 * and the CHECK in 0065.
 *
 * Three spellings of one closed set is two more than this file would like, and
 * the alternative — the API importing from the web app — is worse. The
 * CONSTRAINT is the one that actually refuses a bad row; this list exists so a
 * wrong key comes back as a 400 naming the vocabulary rather than as a 500
 * from Postgres.
 *
 * Which VIEWS show a curve is deliberately not decided here: an `outline`
 * curve is one edge seen from either side, and that belongs where the drawing
 * happens.
 */
const BODY_CURVE_KEYS = [
  'shoulder-slope', 'bust-side', 'waist-side', 'hip-side', 'thigh-side',
  'under-bust-line', 'blade-line', 'seat-line',
] as const;

/**
 * ── THE BODY'S ANATOMICAL LANDMARKS (0067) ──
 *
 * The catalogue in `apps/web/lib/body-points.ts`, and the same closed set
 * 0067 enforces. Restated here for the reason `BODY_CURVE_KEYS` gives: the
 * alternative is the API importing from the web app.
 *
 * A landmark nobody moved is ABSENT, not stored at its default — so there is
 * no "reset" payload, only a DELETE.
 */
const LANDMARK_KEYS = [
  'neck', 'upper-bust', 'bust', 'under-bust', 'waist', 'body-centre',
  'left-shoulder', 'right-shoulder', 'left-upper-arm', 'right-upper-arm',
  'left-elbow', 'right-elbow', 'left-wrist', 'right-wrist',
  'left-hip', 'right-hip', 'left-thigh', 'right-thigh',
  'left-knee', 'right-knee', 'left-ankle', 'right-ankle',
] as const;

/*
 * ── THE REFERENCE PERSON, AS THE DATABASE WILL TAKE IT (0069) ──
 *
 * A picture per view — the front/back landmark model has no side view — with
 * a label a person chose for it, and the marks on it: the twenty-two
 * landmarks plus the two ends of the stature, which are LEVELS (a height, no
 * x). The same closed sets 0069 enforces; see `BODY_CURVE_KEYS` for why they
 * are spelled here rather than imported from the web app.
 */
const REFERENCE_VIEWS = ['front', 'back'] as const;
const REFERENCE_SOURCES = ['person', 'ai-image', 'other'] as const;
const REFERENCE_LEVELS = ['crown', 'floor'] as const;
const REFERENCE_MARK_KEYS = [...LANDMARK_KEYS, ...REFERENCE_LEVELS] as const;

/** A fraction of the picture: a finite number from 0 to 1 inclusive. */
function unitFraction(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : null;
}

/*
 * ── A CUSTOM BODY POINT, AS THE DATABASE WILL TAKE IT (0066) ──
 *
 * The same closed sets as `apps/web/lib/body-custom-points.ts` and the same
 * ones 0066 enforces, for the reason `BODY_CURVE_KEYS` above already gives:
 * the alternative is the API importing from the web app.
 *
 * VALIDATED HERE SO A BAD POINT IS A NAMED 400 AND NOT A CONSTRAINT-VIOLATION
 * 500. That matters more for this table than for most: the browser autosaves
 * as a designer drags, so a rejected write has to arrive as something the
 * surface can render as "not stored" rather than as a server error.
 */
const CUSTOM_POINT_VIEWS = ['front', 'side', 'back'] as const;
const CUSTOM_SYMMETRIES = ['symmetric', 'left', 'right', 'centre'] as const;
/** The torso-and-leg column a `body` attachment hangs between two levels of.
 * The last entry of the chain starts no bracket and is not in this list. */
const CUSTOM_BODY_LEVELS = [
  'neck', 'left-shoulder', 'upper-bust', 'bust', 'under-bust', 'waist',
  'left-hip', 'left-thigh', 'left-knee',
] as const;
/** Above this many entries in, the body still has a width. Below it there are
 * only legs, so the centre line is the only place on "the body". */
const TORSO_LEVELS = 6;
const CUSTOM_LIMB_JOINTS = ['upper-arm', 'elbow', 'wrist', 'thigh', 'knee', 'ankle'] as const;
const CUSTOM_MEASUREMENT_KINDS = [
  'width', 'circumference', 'half-circumference', 'height', 'vertical', 'point-to-point',
] as const;
const CUSTOM_LABEL_MAX = 48;
const CUSTOM_MEASUREMENT_MIN_CM = 0.5;
const CUSTOM_MEASUREMENT_MAX_CM = 300;
const CUSTOM_POINT_KEY = /^custom-[A-Za-z0-9-]{1,64}$/;

interface CustomPointColumns {
  label: string;
  view: string;
  symmetry: string;
  attachOn: string;
  attachFrom: string | null;
  attachSide: string | null;
  attachJoint: string | null;
  attachDx: number | null;
  attachDy: number | null;
  attachT: number | null;
  attachU: number | null;
  attachV: number | null;
  measurementKind: string | null;
  measurementValueCm: number | null;
}

function bounded(raw: unknown, limit: number): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw) <= limit ? raw : null;
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[]): T | null {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

/** Which side of the axis an attachment puts its point on — the same reading
 * `body-custom-points.ts` takes, so the two cannot disagree about a point. */
function customPointSide(a: CustomPointColumns): 'left' | 'right' | 'centre' {
  if (a.attachOn === 'limb') return a.attachSide === 'right' ? 'right' : 'left';
  const across = a.attachOn === 'head' ? a.attachDx : a.attachV;
  if (across === null || across === 0) return 'centre';
  return across < 0 ? 'left' : 'right';
}

/**
 * READ A POINT, or say in one sentence what is wrong with it.
 *
 * A string back is the 400's message. Nothing here clamps or repairs: a
 * coordinate moved to 0 is a point in the corner of the frame, and nobody can
 * tell that from one somebody put there.
 */
function readCustomPoint(body: Record<string, unknown>): CustomPointColumns | string {
  const rawLabel = body['label'];
  if (typeof rawLabel !== 'string') return 'label must be a string';
  const label = rawLabel.trim().replace(/\s+/g, ' ');
  if (label === '') return 'a point needs a name';
  if (label.length > CUSTOM_LABEL_MAX) return `a name may be at most ${String(CUSTOM_LABEL_MAX)} characters`;

  const view = oneOf(body['view'], CUSTOM_POINT_VIEWS);
  if (view === null) return `view must be one of ${CUSTOM_POINT_VIEWS.join(', ')}`;
  const symmetry = oneOf(body['symmetry'], CUSTOM_SYMMETRIES);
  if (symmetry === null) return `symmetry must be one of ${CUSTOM_SYMMETRIES.join(', ')}`;

  const rawAttachment = body['attachment'];
  if (typeof rawAttachment !== 'object' || rawAttachment === null || Array.isArray(rawAttachment)) {
    return 'attachment must be an object';
  }
  const a = rawAttachment as Record<string, unknown>;
  const empty = {
    label, view, symmetry,
    attachFrom: null, attachSide: null, attachJoint: null,
    attachDx: null, attachDy: null, attachT: null, attachU: null, attachV: null,
  };
  let point: CustomPointColumns;
  if (a['on'] === 'head') {
    const dx = bounded(a['dx'], 1);
    const dy = bounded(a['dy'], 1);
    if (dx === null || dy === null) return 'a head offset must be a number between -1 and 1';
    point = { ...empty, attachOn: 'head', attachDx: dx, attachDy: dy, measurementKind: null, measurementValueCm: null };
  } else if (a['on'] === 'body') {
    const from = oneOf(a['from'], CUSTOM_BODY_LEVELS);
    if (from === null) return `a body attachment must hang from one of ${CUSTOM_BODY_LEVELS.join(', ')}`;
    const t = bounded(a['t'], 20);
    const v = bounded(a['v'], 100);
    if (t === null || v === null) return 'a body position must be a number within range';
    /* Below the hips `v` has nothing to be a fraction of — there is no body
       width down there, only legs — so the centre line is the only place. */
    if (CUSTOM_BODY_LEVELS.indexOf(from) >= TORSO_LEVELS && v !== 0) {
      return 'below the hips a body point must be on the centre line';
    }
    point = { ...empty, attachOn: 'body', attachFrom: from, attachT: t, attachV: v, measurementKind: null, measurementValueCm: null };
  } else if (a['on'] === 'limb') {
    const side = oneOf(a['side'], ['left', 'right'] as const);
    if (side === null) return "a limb attachment's side must be 'left' or 'right'";
    const joint = oneOf(a['joint'], CUSTOM_LIMB_JOINTS);
    if (joint === null) return `a limb joint must be one of ${CUSTOM_LIMB_JOINTS.join(', ')}`;
    const u = bounded(a['u'], 20);
    const v = bounded(a['v'], 100);
    if (u === null || v === null) return 'a limb position must be a number within range';
    point = {
      ...empty, attachOn: 'limb', attachSide: side, attachJoint: joint, attachU: u, attachV: v,
      measurementKind: null, measurementValueCm: null,
    };
  } else {
    return "attachment.on must be 'head', 'body' or 'limb'";
  }

  /* A symmetric point stores ONE attachment, its left marker's; the right is
     the mirror and has no row. So a stored point that sits on the wrong side
     of its own setting would be drawn where its name says it is not. */
  const side = customPointSide(point);
  const allowed: Record<string, readonly string[]> = {
    symmetric: ['left', 'centre'], left: ['left', 'centre'],
    right: ['right', 'centre'], centre: ['centre'],
  };
  if (!(allowed[symmetry] ?? []).includes(side)) {
    return `a ${symmetry} point cannot be attached on the ${side}`;
  }
  if (symmetry === 'centre' && point.attachOn === 'limb') return 'a centre point cannot be on a limb';

  const rawMeasurement = body['measurement'];
  if (rawMeasurement !== null && rawMeasurement !== undefined) {
    if (typeof rawMeasurement !== 'object' || Array.isArray(rawMeasurement)) {
      return 'measurement must be an object or null';
    }
    const m = rawMeasurement as Record<string, unknown>;
    const kind = oneOf(m['kind'], CUSTOM_MEASUREMENT_KINDS);
    if (kind === null) return `measurement kind must be one of ${CUSTOM_MEASUREMENT_KINDS.join(', ')}`;
    const rawValue = m['valueCm'];
    /* A kind with no value is a REAL state — "this is a vertical distance and
       nobody has taken it yet" — and is not the same fact as zero. */
    if (rawValue === null || rawValue === undefined) {
      point = { ...point, measurementKind: kind, measurementValueCm: null };
    } else {
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
        return 'a measurement must be a number, or null if it has not been taken';
      }
      if (rawValue < CUSTOM_MEASUREMENT_MIN_CM || rawValue > CUSTOM_MEASUREMENT_MAX_CM) {
        return `a measurement must be between ${String(CUSTOM_MEASUREMENT_MIN_CM)}cm and ${String(CUSTOM_MEASUREMENT_MAX_CM)}cm`;
      }
      point = { ...point, measurementKind: kind, measurementValueCm: Math.round(rawValue * 10) / 10 };
    }
  }
  return point;
}

/** `null` clears an optional enum field back to "ungrouped" — the same
 * explicit-null-clears convention `readImageKey` already uses. */
function readNullableEnum<T extends string>(raw: unknown, allowed: readonly T[]): T | null | 'invalid' {
  if (raw === null || raw === undefined) return null;
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : 'invalid';
}

/**
 * THE DIGEST, NOT THE KEY. `null` clears the reference photo.
 *
 * ── WHAT THIS USED TO BE, AND WHY IT WAS WRONG ──
 *
 * It used to take a storage KEY straight from the browser, checked only for
 * being a non-empty string under 500 characters, and its own comment said so:
 * "the same trust boundary `scripts.storage_key` already crosses". That
 * boundary turned out to be a hole rather than a boundary, and this inherited
 * it — with a worse read path. A spec's stored key is handed to
 * `storage.presignDownload`, so a caller who wrote another organisation's key
 * into its own spec got back a working signed URL for that object. No digest
 * needed, no parsing step, just a link.
 *
 * So the key is no longer an input anywhere. The browser sends the digest it
 * already computed to get its presigned PUT, and the server rebuilds the same
 * key from the org it verified and the project the spec belongs to.
 */
function readImageSha256(raw: unknown): string | null | 'invalid' {
  if (raw === null) return null;
  if (typeof raw !== 'string') return 'invalid';
  const trimmed = raw.trim().toLowerCase();
  return SHA256_HEX.test(trimmed) ? trimmed : 'invalid';
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** Retired with the change above. Named so a stale caller fails loudly. */
const RETIRED_IMAGE_FIELDS = ['frontImageKey', 'sideImageKey', 'backImageKey'] as const;

/** All four present and each a finite number in grid bounds, or all four
 * absent — mirrors the `specification_poms_coords_complete` DB check so a
 * partial set is rejected here with a field name rather than a raw
 * constraint-violation 500. */
function readCoordinates(
  body: Record<string, unknown>,
): { present: false } | { present: true; startX: number; startY: number; endX: number; endY: number } | 'invalid' {
  const keys = ['startX', 'startY', 'endX', 'endY'] as const;
  const providedCount = keys.filter((k) => body[k] !== undefined).length;
  if (providedCount === 0) return { present: false };
  if (providedCount !== keys.length) return 'invalid';

  const values: Record<string, number> = {};
  for (const key of keys) {
    const n = readRequiredNumber(body[key], 0, MAX_GRID);
    if (n === 'invalid') return 'invalid';
    values[key] = n;
  }
  return { present: true, startX: values['startX'] ?? 0, startY: values['startY'] ?? 0, endX: values['endX'] ?? 0, endY: values['endY'] ?? 0 };
}

/**
 * The four ACTOR-SPACE anchors, all four or none — mirrors
 * `specification_poms_anchors_complete` so a half-anchored request is refused
 * here with a field name rather than as a raw constraint violation.
 *
 * `null` on all four CLEARS the anchors, which is how a measurement stops
 * being attached to the photograph without being deleted. That is distinct
 * from omitting them, which leaves the stored pair alone.
 *
 * Range is [0,1]: these are normalised to the reference image, never pixels.
 */
type AnchorRead =
  | { present: false }
  | { present: true; clear: true }
  | { present: true; clear: false; ax: number; ay: number; bx: number; by: number };

function readAnchors(body: Record<string, unknown>): AnchorRead | 'invalid' {
  const keys = ['anchorAx', 'anchorAy', 'anchorBx', 'anchorBy'] as const;
  const provided = keys.filter((k) => body[k] !== undefined);
  if (provided.length === 0) return { present: false };
  if (provided.length !== keys.length) return 'invalid';
  if (keys.every((k) => body[k] === null)) return { present: true, clear: true };

  const values: Record<string, number> = {};
  for (const key of keys) {
    const n = readRequiredNumber(body[key], 0, 1);
    if (n === 'invalid') return 'invalid';
    values[key] = n;
  }
  return {
    present: true, clear: false,
    ax: values['anchorAx'] ?? 0, ay: values['anchorAy'] ?? 0,
    bx: values['anchorBx'] ?? 0, by: values['anchorBy'] ?? 0,
  };
}

/** The calibration for one view, or null when that view has none yet. */
async function loadCalibration(
  tx: OrgTx, specificationId: string, view: string,
): Promise<{ ax: number; ay: number; bx: number; by: number; knownCm: number } | null> {
  const [row] = await tx<{ ax: string; ay: string; bx: string; by: string; known_cm: string }[]>`
    select ax, ay, bx, by, known_cm from specification_calibrations
    where specification_id = ${specificationId}::uuid and view = ${view}`;
  if (row === undefined) return null;
  return {
    ax: Number(row.ax), ay: Number(row.ay), bx: Number(row.bx), by: Number(row.by),
    knownCm: Number(row.known_cm),
  };
}

/** 0131's vocabularies, as the CHECKs on specification_poms state them. */
export const VALUE_SOURCES: readonly string[] = ['typed', 'sketch', 'preset', 'projection', 'copied'];
export const TOLERANCE_SOURCES: readonly string[] = ['house', 'block', 'fabric', 'fitting', 'typed'];

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null
    && (error as { code?: string }).code === UNIQUE_VIOLATION;
}

/* ── measurement categories: reusable, org-scoped labels ── */

/**
 * A RECURRING COSTUME PIECE as the client sees it (0063).
 *
 * `usage` is what makes the piece answer the question it exists for — where
 * else is this jacket worn — and it is a plain list rather than a count,
 * because a count cannot be shown to somebody who then asks "which ones".
 */
interface GarmentIdentityUsage {
  specificationId: string;
  specificationName: string;
  sceneId: string | null;
  sceneSlug: string | null;
  /** The number AS PRINTED in the script, or null. Never a position: a spec
   * script has none, and inventing one puts a scene number on a costume sheet
   * that exists nowhere in the production's paperwork. */
  sceneDisplayNumber: string | null;
}

interface GarmentIdentity {
  id: string;
  projectId: string;
  name: string;
  garmentType: string | null;
  defaultFitProfile: string;
  notes: string | null;
  /** Only the regions somebody set on the PIECE. Absent means the fit profile
   * answers — the same convention, and the same reason, as everywhere else. */
  easeDefaults: Record<string, number>;
  usage: GarmentIdentityUsage[];
}

interface CategoryRow { id: string; name: string }
interface PomDefinitionRow {
  id: string; name: string; code: string; description: string | null;
  categoryId: string | null; categoryName: string | null;
  bodyRegion: string | null;
}

export function registerMeasurementSpecs(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage,
): void {
  /**
   * The one field the printable production sheet needs that lives outside
   * this file's own tables — the org's own name, "Production House Name" in
   * the reference format. No dedicated orgs route existed anywhere in this
   * codebase; adding a whole new route module for one read-only field would
   * be more ceremony than the need, so it lives here, next to the other
   * endpoint the print view calls. RLS already scopes `orgs` to the caller's
   * own row — there is exactly one to read.
   */
  app.get('/v1/orgs/current', orgRoute(async ({ tx, membership }) => {
    // `source` (0077): 'demo' marks the whole org as sample data, so the printed
    // sheets this route serves can say so. The fallback keeps 'user' — an org
    // with no row is not thereby a demo.
    const rows = await tx<{ id: string; name: string; source: string }[]>`
      select id, name, source from orgs where id = ${membership.orgId}::uuid`;
    return rows[0] ?? { id: membership.orgId, name: 'Production House', source: 'user' };
  }));

  app.get('/v1/measurement-categories', orgRoute(async ({ tx }) => {
    const rows = await tx<CategoryRow[]>`
      select id, name from measurement_categories order by name asc`;
    return { categories: rows };
  }));

  /** Idempotent create: the same name twice returns the existing row rather
   * than erroring, so the frontend can "create if needed" without a lookup
   * round trip first. */
  app.post('/v1/measurement-categories', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], 80);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const [row] = await tx<CategoryRow[]>`
      insert into measurement_categories (org_id, name)
      values (${membership.orgId}::uuid, ${name})
      on conflict (org_id, name) do update set name = excluded.name
      returning id, name`;
    if (row === undefined) throw new Error('category insert returned no row');
    return reply.code(201).send(row);
  }));

  /* ── POM library: reusable, org-scoped ── */

  /** Ordered category-first so the frontend's picker can group in one pass
   * without a second sort — nulls (uncategorized) last, then alphabetical
   * within and across groups. */
  app.get('/v1/pom-definitions', orgRoute(async ({ tx }) => {
    const rows = await tx<PomDefinitionRow[]>`
      select p.id, p.name, p.code, p.description, p.category_id as "categoryId", c.name as "categoryName",
             p.body_region as "bodyRegion"
      from pom_definitions p
      left join measurement_categories c on c.id = p.category_id
      order by c.name asc nulls last, p.name asc`;
    return { poms: rows };
  }));

  /** Same find-or-create idempotency as categories, keyed on the normalised
   * `code` rather than the display name — "Chest" and "chest " resolve to the
   * same library entry, which is what makes a custom POM immediately reusable
   * rather than a near-duplicate of one already there. `categoryId` and
   * `bodyRegion` are both optional and, on conflict, only ever ADD a value to
   * an unset row — neither ever blanks out one a previous call already set. */
  app.post('/v1/pom-definitions', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], 80);
    if (name === null) return reply.code(400).send({ error: 'name is required' });
    const code = slugify(name);
    if (code === '') return reply.code(400).send({ error: 'name must contain a letter or digit' });
    const description = readString(body['description'], 300);
    const categoryId = await resolveCategoryId(tx, body['categoryId']);
    if (categoryId === 'invalid') return reply.code(400).send({ error: 'categoryId must be a uuid or null' });
    if (categoryId === 'not-found') return reply.code(400).send({ error: 'categoryId does not name a category' });
    const bodyRegion = readNullableEnum(body['bodyRegion'], BODY_REGIONS);
    if (bodyRegion === 'invalid') return reply.code(400).send({ error: 'bodyRegion is not a recognised region' });

    const [row] = await tx<PomDefinitionRow[]>`
      with upserted as (
        insert into pom_definitions (org_id, name, code, description, category_id, body_region)
        values (${membership.orgId}::uuid, ${name}, ${code}, ${description}, ${categoryId}, ${bodyRegion})
        on conflict (org_id, code) do update set
          name = excluded.name,
          category_id = coalesce(pom_definitions.category_id, excluded.category_id),
          body_region = coalesce(pom_definitions.body_region, excluded.body_region)
        returning id, name, code, description, category_id, body_region
      )
      select u.id, u.name, u.code, u.description, u.category_id as "categoryId", c.name as "categoryName",
             u.body_region as "bodyRegion"
      from upserted u left join measurement_categories c on c.id = u.category_id`;
    if (row === undefined) throw new Error('pom definition insert returned no row');
    return reply.code(201).send(row);
  }));

  /* ── specifications ── */

  app.get('/v1/projects/:id/measurement-specifications', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const rows = await tx<SpecListRow[]>`
      select s.id, s.name, s.size_labels, s.base_size_label, s.preferred_unit,
             s.category_id, c.name as category_name,
             s.character_id, ch.canonical_name as character_name,
             -- Aliased back to scene_id: the wire shape and every mapper below
             -- are unchanged, only the join key is (see resolveSceneKey).
             s.scene_key as scene_id, sc.slug as scene_slug,
             s.location_note, s.section, s.simulation_body_kind, s.status,
             (select count(*)::int from specification_poms p where p.specification_id = s.id) as pom_count,
             s.updated_at
      from measurement_specifications s
      left join measurement_categories c on c.id = s.category_id
      left join characters ch on ch.id = s.character_id
      -- Joined on the derived key, not the row id — s.scene_key survives a
      -- re-parse, s.scene_id (dropped from this query) does not.
      --
      -- ONE scene, from this specification's own production. A fingerprint is
      -- the scene's CONTENT, so every upload of a script repeats it, and a plain
      -- join listed a specification once per copy of its scene: an inflated
      -- "N specifications" and two rows with one id. NEWEST_SCENE picks the
      -- newest upload that still has the scene (see its comment).
      left join lateral (${tx.unsafe(NEWEST_SCENE)}) sc on true
      where s.project_id = ${projectId}::uuid
      order by s.updated_at desc, s.id desc`;

    return { projectId, specifications: rows.map(toSpecSummary) };
  }));

  app.post('/v1/projects/:id/measurement-specifications', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name']);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const sizeLabels = readSizeLabels(body['sizeLabels']);
    if (sizeLabels === null) {
      return reply.code(400).send({
        error: `sizeLabels must be 1-${MAX_SIZES} non-empty strings`,
      });
    }
    const baseSizeLabel = readString(body['baseSizeLabel'], MAX_SIZE_LABEL);
    if (baseSizeLabel === null || !sizeLabels.includes(baseSizeLabel)) {
      return reply.code(400).send({ error: 'baseSizeLabel must be one of sizeLabels' });
    }

    const categoryId = await resolveCategoryId(tx, body['categoryId']);
    if (categoryId === 'invalid') return reply.code(400).send({ error: 'categoryId must be a uuid or null' });
    if (categoryId === 'not-found') return reply.code(400).send({ error: 'categoryId does not name a category' });

    const characterId = await resolveCharacterId(tx, body['characterId'], projectId);
    if (characterId === 'invalid') return reply.code(400).send({ error: 'characterId must be a uuid or null' });
    if (characterId === 'not-found') {
      return reply.code(400).send({ error: 'characterId does not name a character in this project' });
    }

    const sceneKey = await resolveSceneKey(tx, body['sceneId'], projectId);
    if (sceneKey === 'invalid') return reply.code(400).send({ error: 'sceneId must be a uuid or null' });
    if (sceneKey === 'not-found') return reply.code(400).send({ error: 'sceneId does not name a scene in this project' });

    const locationNote = readString(body['locationNote'], 200);

    const section = readNullableEnum(body['section'], SECTIONS);
    if (section === 'invalid') return reply.code(400).send({ error: "section must be 'upper', 'bottom', or null" });

    const simulationBodyKind = readNullableEnum(body['simulationBodyKind'], BODY_KINDS);
    if (simulationBodyKind === 'invalid') {
      return reply.code(400).send({ error: "simulationBodyKind must be 'man', 'woman', 'kid', or null" });
    }

    const garmentType = readNullableEnum(body['garmentType'], GARMENT_TYPES);
    if (garmentType === 'invalid') {
      return reply.code(400).send({ error: `garmentType must be one of ${GARMENT_TYPES.join(', ')}, or null` });
    }
    /**
     * `fit_profile` is NOT NULL in the database, so an omitted one takes the
     * column's own default rather than being written as null — which is why
     * this reads the raw value instead of going through `readNullableEnum`,
     * whose whole convention is that an absent field CLEARS the column.
     */
    let fitProfile: (typeof FIT_PROFILES)[number] = 'regular';
    if (body['fitProfile'] !== undefined && body['fitProfile'] !== null) {
      if (typeof body['fitProfile'] !== 'string'
        || !(FIT_PROFILES as readonly string[]).includes(body['fitProfile'])) {
        return reply.code(400).send({ error: `fitProfile must be one of ${FIT_PROFILES.join(', ')}` });
      }
      fitProfile = body['fitProfile'] as (typeof FIT_PROFILES)[number];
    }

    let sketchScaleCmPerUnit = 10;
    if (body['sketchScaleCmPerUnit'] !== undefined) {
      const parsed = readRequiredNumber(body['sketchScaleCmPerUnit'], 0.01, 999);
      if (parsed === 'invalid') {
        return reply.code(400).send({ error: 'sketchScaleCmPerUnit must be a positive number' });
      }
      sketchScaleCmPerUnit = parsed;
    }

    const [row] = await tx<{ id: string }[]>`
      insert into measurement_specifications (
        org_id, project_id, category_id, character_id, scene_key, location_note, section,
        simulation_body_kind, name, size_labels, base_size_label, sketch_scale_cm_per_unit,
        garment_type, fit_profile
      ) values (
        ${membership.orgId}::uuid, ${projectId}::uuid, ${categoryId}, ${characterId}, ${sceneKey},
        ${locationNote}, ${section}, ${simulationBodyKind},
        ${name}, ${tx.array(sizeLabels)}, ${baseSizeLabel}, ${sketchScaleCmPerUnit},
        ${garmentType}, ${fitProfile}
      ) returning id`;
    if (row === undefined) throw new Error('specification insert returned no row');

    // Update 5, Prompt 15e: "created", in this transaction.
    await recordActivity(tx, {
      orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'created',
      entityKind: 'specification', entityIdentity: row.id, summary: `Created the specification ${name}`,
    }, request);
    return reply.code(201).send(await loadSpecDetail(tx, row.id, storage));
  }));

  app.get('/v1/measurement-specifications/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
      return reply.code(404).send({ error: 'specification not found' });
    }
    const detail = await loadSpecDetail(tx, id, storage);
    if (detail === null) return reply.code(404).send({ error: 'specification not found' });
    return detail;
  }));

  /**
   * A size-range or base-size change invalidates every POM's calculated
   * cells at once, so this is the one handler in the file that fans out to
   * `recalculateAllPomsForSpecification` rather than a single POM's
   * recalculation.
   */
  app.patch('/v1/measurement-specifications/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const existing = await tx<{
      id: string; project_id: string; size_labels: string[]; base_size_label: string;
    }[]>`
      select id, project_id, size_labels, base_size_label
      from measurement_specifications where id = ${id}::uuid and project_id = ${projectId}::uuid`;
    const found = existing[0];
    if (found === undefined) return reply.code(404).send({ error: 'specification not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    if (body['name'] !== undefined && readString(body['name']) === null) {
      return reply.code(400).send({ error: 'name cannot be empty' });
    }
    if (body['preferredUnit'] !== undefined
      && body['preferredUnit'] !== 'cm' && body['preferredUnit'] !== 'in') {
      return reply.code(400).send({ error: "preferredUnit must be 'cm' or 'in'" });
    }
    /**
     * Deliberately does NOT retroactively rescale existing sketch POMs. A
     * measurement's `baseValueCm` is only recomputed from its coordinates at
     * the moment it is created or DRAGGED — never because the spec's scale
     * changed later. Cascading a scale correction through every existing
     * point would silently move a number someone may have hand-corrected,
     * which is exactly the "recalculation clobbers an edit" failure the
     * override mechanism exists to prevent elsewhere. Only new measurements
     * use a changed scale.
     */
    let sketchScaleCmPerUnit: number | 'unchanged' = 'unchanged';
    if (body['sketchScaleCmPerUnit'] !== undefined) {
      const parsed = readRequiredNumber(body['sketchScaleCmPerUnit'], 0.01, 999);
      if (parsed === 'invalid') {
        return reply.code(400).send({ error: 'sketchScaleCmPerUnit must be a positive number' });
      }
      sketchScaleCmPerUnit = parsed;
    }

    /*
     * REFUSED BY NAME, not ignored. A caller still sending a storage key would
     * otherwise get a 200 while the server dropped it, and the photo would
     * silently never attach. Loud is the only honest option for a field whose
     * meaning changed rather than merely moved.
     */
    const retired = RETIRED_IMAGE_FIELDS.filter((f) => body[f] !== undefined);
    if (retired.length > 0) {
      return reply.code(400).send({
        error: `${retired.join(', ')} no longer accepted`,
        detail:
          'Send the sha256 you uploaded under instead — frontImageSha256, sideImageSha256 ' +
          'or backImageSha256. The storage key is derived from your organisation and this ' +
          'specification\'s project; it is not yours to name.',
      });
    }

    /*
     * One PATCH field per view — the DIGEST the browser uploaded under, using
     * the same `/v1/projects/:id/uploads` presign scripts already use. `null`
     * removes the reference photo and falls back to the plain grid.
     *
     * The key is derived below, once the spec's project is known, so that a
     * digest can only ever resolve inside this org's own prefix.
     */
    let frontImageSha: string | null | 'unchanged' = 'unchanged';
    if (body['frontImageSha256'] !== undefined) {
      frontImageSha = readImageSha256(body['frontImageSha256']);
      if (frontImageSha === 'invalid') return reply.code(400).send({ error: 'frontImageSha256 must be a 64-character hex digest or null' });
    }
    let sideImageSha: string | null | 'unchanged' = 'unchanged';
    if (body['sideImageSha256'] !== undefined) {
      sideImageSha = readImageSha256(body['sideImageSha256']);
      if (sideImageSha === 'invalid') return reply.code(400).send({ error: 'sideImageSha256 must be a 64-character hex digest or null' });
    }
    let backImageSha: string | null | 'unchanged' = 'unchanged';
    if (body['backImageSha256'] !== undefined) {
      backImageSha = readImageSha256(body['backImageSha256']);
      if (backImageSha === 'invalid') return reply.code(400).send({ error: 'backImageSha256 must be a 64-character hex digest or null' });
    }

    /*
     * DERIVED HERE. `membership.orgId` is the org this caller is a verified
     * member of and `found.project_id` is the project THIS SPEC belongs to —
     * both server-side facts. There is no arrangement of the request body that
     * produces another organisation's prefix.
     */
    const imageKey = (sha: string | null | 'unchanged'): string | null | 'unchanged' =>
      (sha === 'unchanged' || sha === null
        ? sha
        : storageKeyFor(membership.orgId, found.project_id, sha));
    const frontImageKey = imageKey(frontImageSha);
    const sideImageKey = imageKey(sideImageSha);
    const backImageKey = imageKey(backImageSha);

    let sizeLabels = found.size_labels;
    if (body['sizeLabels'] !== undefined) {
      const parsed = readSizeLabels(body['sizeLabels']);
      if (parsed === null) {
        return reply.code(400).send({ error: `sizeLabels must be 1-${MAX_SIZES} non-empty strings` });
      }
      sizeLabels = parsed;
    }

    let baseSizeLabel = found.base_size_label;
    if (body['baseSizeLabel'] !== undefined) {
      const parsed = readString(body['baseSizeLabel'], MAX_SIZE_LABEL);
      if (parsed === null) return reply.code(400).send({ error: 'baseSizeLabel cannot be empty' });
      baseSizeLabel = parsed;
    }
    if (!sizeLabels.includes(baseSizeLabel)) {
      return reply.code(400).send({ error: 'baseSizeLabel must be one of sizeLabels' });
    }

    let categoryId: string | null | 'unchanged' = 'unchanged';
    if (body['categoryId'] !== undefined) {
      categoryId = await resolveCategoryId(tx, body['categoryId']);
      if (categoryId === 'invalid') return reply.code(400).send({ error: 'categoryId must be a uuid or null' });
      if (categoryId === 'not-found') return reply.code(400).send({ error: 'categoryId does not name a category' });
    }

    let characterId: string | null | 'unchanged' = 'unchanged';
    if (body['characterId'] !== undefined) {
      characterId = await resolveCharacterId(tx, body['characterId'], found.project_id);
      if (characterId === 'invalid') return reply.code(400).send({ error: 'characterId must be a uuid or null' });
      if (characterId === 'not-found') {
        return reply.code(400).send({ error: 'characterId does not name a character in this project' });
      }
    }

    let sceneKey: string | null | 'unchanged' = 'unchanged';
    if (body['sceneId'] !== undefined) {
      sceneKey = await resolveSceneKey(tx, body['sceneId'], found.project_id);
      if (sceneKey === 'invalid') return reply.code(400).send({ error: 'sceneId must be a uuid or null' });
      if (sceneKey === 'not-found') return reply.code(400).send({ error: 'sceneId does not name a scene in this project' });
    }

    let locationNote: string | null | 'unchanged' = 'unchanged';
    if (body['locationNote'] !== undefined) {
      locationNote = readString(body['locationNote'], 200);
    }

    let section: (typeof SECTIONS)[number] | null | 'unchanged' | 'invalid' = 'unchanged';
    if (body['section'] !== undefined) {
      section = readNullableEnum(body['section'], SECTIONS);
      if (section === 'invalid') return reply.code(400).send({ error: "section must be 'upper', 'bottom', or null" });
    }

    let simulationBodyKind: (typeof BODY_KINDS)[number] | null | 'unchanged' | 'invalid' = 'unchanged';
    if (body['simulationBodyKind'] !== undefined) {
      simulationBodyKind = readNullableEnum(body['simulationBodyKind'], BODY_KINDS);
      if (simulationBodyKind === 'invalid') {
        return reply.code(400).send({ error: "simulationBodyKind must be 'man', 'woman', 'kid', or null" });
      }
    }

    let garmentType: (typeof GARMENT_TYPES)[number] | null | 'unchanged' | 'invalid' = 'unchanged';
    if (body['garmentType'] !== undefined) {
      garmentType = readNullableEnum(body['garmentType'], GARMENT_TYPES);
      if (garmentType === 'invalid') {
        return reply.code(400).send({ error: `garmentType must be one of ${GARMENT_TYPES.join(', ')}, or null` });
      }
    }

    /** NOT NULL in the database, so unlike every neighbour here an explicit
     * null is a bad request rather than a clear. There is no "no fit". */
    let fitProfile: (typeof FIT_PROFILES)[number] | 'unchanged' = 'unchanged';
    if (body['fitProfile'] !== undefined) {
      if (typeof body['fitProfile'] !== 'string'
        || !(FIT_PROFILES as readonly string[]).includes(body['fitProfile'])) {
        return reply.code(400).send({ error: `fitProfile must be one of ${FIT_PROFILES.join(', ')}` });
      }
      fitProfile = body['fitProfile'] as (typeof FIT_PROFILES)[number];
    }

    let status: (typeof STATUSES)[number] | 'unchanged' = 'unchanged';
    if (body['status'] !== undefined) {
      if (typeof body['status'] !== 'string' || !(STATUSES as readonly string[]).includes(body['status'])) {
        return reply.code(400).send({ error: "status must be 'draft' or 'final'" });
      }
      status = body['status'] as (typeof STATUSES)[number];
    }

    const rangeChanged = body['sizeLabels'] !== undefined || body['baseSizeLabel'] !== undefined;

    await tx`
      update measurement_specifications set
        name = ${body['name'] === undefined ? tx`name` : readString(body['name'])},
        category_id = ${categoryId === 'unchanged' ? tx`category_id` : categoryId},
        character_id = ${characterId === 'unchanged' ? tx`character_id` : characterId},
        scene_key = ${sceneKey === 'unchanged' ? tx`scene_key` : sceneKey},
        location_note = ${locationNote === 'unchanged' ? tx`location_note` : locationNote},
        section = ${section === 'unchanged' ? tx`section` : section},
        simulation_body_kind = ${simulationBodyKind === 'unchanged' ? tx`simulation_body_kind` : simulationBodyKind},
        garment_type = ${garmentType === 'unchanged' ? tx`garment_type` : garmentType},
        fit_profile = ${fitProfile === 'unchanged' ? tx`fit_profile` : fitProfile},
        status = ${status === 'unchanged' ? tx`status` : status},
        size_labels = ${tx.array(sizeLabels)},
        base_size_label = ${baseSizeLabel},
        preferred_unit = ${body['preferredUnit'] === undefined ? tx`preferred_unit` : String(body['preferredUnit'])},
        sketch_scale_cm_per_unit = ${sketchScaleCmPerUnit === 'unchanged' ? tx`sketch_scale_cm_per_unit` : sketchScaleCmPerUnit},
        front_image_key = ${frontImageKey === 'unchanged' ? tx`front_image_key` : frontImageKey},
        side_image_key = ${sideImageKey === 'unchanged' ? tx`side_image_key` : sideImageKey},
        back_image_key = ${backImageKey === 'unchanged' ? tx`back_image_key` : backImageKey},
        updated_at = now()
      where id = ${id}::uuid`;

    if (rangeChanged) {
      await recalculateAllPomsForSpecification(tx, {
        orgId: membership.orgId, specificationId: id, sizeLabels, baseSizeLabel,
      });
    }

    return await loadSpecDetail(tx, id, storage);
  }));

  app.delete('/v1/measurement-specifications/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const rows = await tx<{ id: string }[]>`
      delete from measurement_specifications
      where id = ${id}::uuid and project_id = ${projectId}::uuid
      returning id`;
    if (rows[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── garment identities: the costume pieces a production owns ── */

  /**
   * ══ THE WARDROBE OF ONE PRODUCTION ══
   *
   * Project-scoped, not org-scoped, and the read path a picker uses. A jacket
   * recurs across the scenes of one film; org scope would put one production's
   * wardrobe in another production's list.
   */
  app.get('/v1/projects/:id/garment-identities', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const rows = await tx<{ id: string }[]>`
      select id from garment_identities where project_id = ${projectId}::uuid
      order by name asc, id asc`;
    const loaded = await loadIdentities(tx, rows.map((r) => r.id));
    /* Ordered by the QUERY and read back by id, not by whatever order the map
       happens to iterate in — the list a person reads is the list SQL sorted. */
    const identities = rows
      .map((r) => loaded.get(r.id))
      .filter((v): v is GarmentIdentity => v !== undefined);
    return { projectId, identities };
  }));

  app.post('/v1/projects/:id/garment-identities', orgRoute(async ({
    tx, membership, request, reply,
  }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readName(body['name']);
    if (name === 'invalid') {
      return reply.code(400).send({ error: 'name must be a non-empty string of at most 120 characters' });
    }
    const garmentType = readNullableEnum(body['garmentType'], GARMENT_TYPES);
    if (garmentType === 'invalid') {
      return reply.code(400).send({ error: `garmentType must be one of ${GARMENT_TYPES.join(', ')}, or null` });
    }
    const fit = body['defaultFitProfile'] === undefined
      ? 'regular' : readFitProfile(body['defaultFitProfile']);
    if (fit === 'invalid' || fit === null) {
      return reply.code(400).send({ error: `defaultFitProfile must be one of ${FIT_PROFILES.join(', ')}` });
    }
    const notes = body['notes'] === undefined ? null : readNotes(body['notes']);
    if (notes === 'invalid') {
      return reply.code(400).send({ error: 'notes must be a string of at most 500 characters, or null' });
    }
    /*
     * NO NAME MATCHING. Two pieces in one production may genuinely both be
     * called "Leather Jacket" — a hero and its stunt double, a clean one and a
     * distressed one — and refusing the second would force somebody to invent a
     * name for a real piece. Reuse is made EASY by the picker; it is never made
     * compulsory by guessing that two strings are one object.
     */
    const rows = await tx<{ id: string }[]>`
      insert into garment_identities
        (org_id, project_id, name, garment_type, default_fit_profile, notes)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${name}, ${garmentType},
              ${fit}, ${notes})
      returning id`;
    const loaded = await loadIdentities(tx, [rows[0]?.id ?? '']);
    return reply.code(201).send(loaded.get(rows[0]?.id ?? '') ?? null);
  }));

  /**
   * The piece itself: its name, its type, its default fit, its notes.
   *
   * A rename here reaches every scene by being the only place the name is
   * stored — no propagation step exists to be missed, because a fitting of a
   * piece keeps no name of its own.
   */
  app.patch('/v1/garment-identities/:identityId', orgRoute(async ({ tx, request, reply }) => {
    const { identityId } = request.params as { identityId: string };
    if (!UUID.test(identityId)) return reply.code(400).send({ error: 'identity id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveGarmentIdentityInProject(tx, identityId, projectId)) === null) {
      return reply.code(404).send({ error: 'garment not found' });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;

    if (body['name'] !== undefined) {
      const name = readName(body['name']);
      if (name === 'invalid') {
        return reply.code(400).send({ error: 'name must be a non-empty string of at most 120 characters' });
      }
      await tx`update garment_identities set name = ${name}, updated_at = now()
               where id = ${identityId}::uuid`;
    }
    if (body['garmentType'] !== undefined) {
      const garmentType = readNullableEnum(body['garmentType'], GARMENT_TYPES);
      if (garmentType === 'invalid') {
        return reply.code(400).send({ error: `garmentType must be one of ${GARMENT_TYPES.join(', ')}, or null` });
      }
      /*
       * CHANGING THE TYPE CHANGES WHAT THE PIECE COVERS, in every scene at
       * once — a jacket has chest ease and a skirt does not. The API does not
       * refuse it: a piece genuinely misclassified has to be correctable. What
       * it does is make the blast radius legible, by returning the usage list
       * with the answer, so the client can say "this changes 3 scenes" BEFORE
       * asking rather than after.
       */
      await tx`update garment_identities set garment_type = ${garmentType}, updated_at = now()
               where id = ${identityId}::uuid`;
    }
    if (body['defaultFitProfile'] !== undefined) {
      const fit = readFitProfile(body['defaultFitProfile']);
      if (fit === 'invalid' || fit === null) {
        return reply.code(400).send({ error: `defaultFitProfile must be one of ${FIT_PROFILES.join(', ')}` });
      }
      /* Moves every fitting that INHERITS and no fitting that does not — which
         is a property of where the value is read, not of an update written
         carefully here. A fitting with its own `fit_profile` is not touched by
         this statement because this statement does not mention that table. */
      await tx`update garment_identities set default_fit_profile = ${fit}, updated_at = now()
               where id = ${identityId}::uuid`;
    }
    if (body['notes'] !== undefined) {
      const notes = readNotes(body['notes']);
      if (notes === 'invalid') {
        return reply.code(400).send({ error: 'notes must be a string of at most 500 characters, or null' });
      }
      await tx`update garment_identities set notes = ${notes}, updated_at = now()
               where id = ${identityId}::uuid`;
    }
    const loaded = await loadIdentities(tx, [identityId]);
    return loaded.get(identityId) ?? null;
  }));

  /**
   * A PIECE'S OWN ALLOWANCE FOR ONE REGION — the tier between a scene's
   * override and the fit profile's table.
   *
   * A PUT per region for the same reason every other ease route is one: two
   * fields edited inside one autosave window must not overwrite each other.
   * `easeCm: null` clears it, which returns the region to the profile's answer
   * — a different state from `0`, which is a deliberate "no allowance here".
   */
  app.put('/v1/garment-identities/:identityId/ease/:region', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { identityId, region } = request.params as { identityId: string; region: string };
    if (!UUID.test(identityId)) return reply.code(400).send({ error: 'identity id must be a uuid' });
    if (!(BODY_REGIONS as readonly string[]).includes(region)) {
      return reply.code(400).send({ error: `region must be one of ${BODY_REGIONS.join(', ')}` });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveGarmentIdentityInProject(tx, identityId, projectId)) === null) {
      return reply.code(404).send({ error: 'garment not found' });
    }

    const raw = ((request.body ?? {}) as Record<string, unknown>)['easeCm'];
    if (raw === null) {
      await tx`
        delete from garment_identity_ease
        where identity_id = ${identityId}::uuid and body_region = ${region}`;
    } else {
      const easeCm = readRequiredNumber(raw, EASE_MIN_CM, EASE_MAX_CM);
      if (easeCm === 'invalid') {
        return reply.code(400).send({
          error: `easeCm must be a number between ${EASE_MIN_CM} and ${EASE_MAX_CM}, or null to clear it`,
        });
      }
      await tx`
        insert into garment_identity_ease (org_id, identity_id, body_region, ease_cm)
        values (${membership.orgId}::uuid, ${identityId}::uuid, ${region}, ${easeCm})
        on conflict (identity_id, body_region)
          do update set ease_cm = excluded.ease_cm, updated_at = now()`;
    }
    const loaded = await loadIdentities(tx, [identityId]);
    return loaded.get(identityId) ?? null;
  }));

  /**
   * Retiring a piece, and REFUSING to when scenes still use it.
   *
   * The FK is `ON DELETE restrict`, so the database refuses this on its own;
   * the route's job is to turn a raw 23503 into a message naming the scenes,
   * because "cannot delete" without "these three scenes wear it" sends somebody
   * hunting through a production for the fittings they would have to remove.
   */
  app.delete('/v1/garment-identities/:identityId', orgRoute(async ({ tx, request, reply }) => {
    const { identityId } = request.params as { identityId: string };
    if (!UUID.test(identityId)) return reply.code(400).send({ error: 'identity id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveGarmentIdentityInProject(tx, identityId, projectId)) === null) {
      return reply.code(404).send({ error: 'garment not found' });
    }

    const loaded = await loadIdentities(tx, [identityId]);
    const usage = loaded.get(identityId)?.usage ?? [];
    if (usage.length > 0) {
      return reply.code(409).send({
        error: 'this garment is still used in a costume',
        usage,
      });
    }
    await tx`delete from garment_identities where id = ${identityId}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /* ── garments: the pieces of one costume ── */

  /**
   * ── PROMOTION, AND WHY ADDING A GARMENT SOMETIMES ADDS TWO ──
   *
   * A specification with no garment rows wears the one its own
   * `garment_type`/`fit_profile` describe. The moment it gains a row, those
   * columns stop being read — so adding a jacket to a specification that was
   * already a shirt would make the shirt vanish, along with any allowance
   * somebody had set on it.
   *
   * So the existing garment is carried across first, in the same transaction,
   * and its overrides come with it. This is not a backfill: it runs only for
   * the specification the user is acting on, only when there is something to
   * lose, and it leaves `garment_type`/`fit_profile` exactly where they are.
   *
   * "Something to lose" is a chosen costume OR a hand-set allowance. A
   * specification with neither has nothing to carry — its base layer is a
   * default, not a decision — and promoting it would put a garment nobody asked
   * for at the top of an empty list.
   */
  async function promoteLegacyGarment(
    tx: OrgTx, orgId: string, specId: string,
  ): Promise<void> {
    const existing = await tx<{ n: number }[]>`
      select count(*)::int as n from specification_garments
      where specification_id = ${specId}::uuid`;
    if ((existing[0]?.n ?? 0) > 0) return;

    const rows = await tx<{ garment_type: string | null; fit_profile: string }[]>`
      select garment_type, fit_profile from measurement_specifications
      where id = ${specId}::uuid`;
    const spec = rows[0];
    if (spec === undefined) return;
    const overrides = await tx<{ n: number }[]>`
      select count(*)::int as n from specification_ease_overrides
      where specification_id = ${specId}::uuid and garment_id is null`;
    const worthKeeping = spec.garment_type !== null || (overrides[0]?.n ?? 0) > 0;
    if (!worthKeeping) return;

    const name = spec.garment_type === null
      ? 'Base layer'
      : GARMENT_TYPE_LABELS[spec.garment_type] ?? 'Costume';
    const created = await tx<{ id: string }[]>`
      insert into specification_garments
        (org_id, specification_id, name, garment_type, fit_profile, sort_order)
      values (${orgId}::uuid, ${specId}::uuid, ${name}, ${spec.garment_type},
              ${spec.fit_profile}, 0)
      returning id`;
    const promotedId = created[0]?.id;
    if (promotedId === undefined) return;
    /* The allowances follow the garment they were always about. */
    await tx`
      update specification_ease_overrides set garment_id = ${promotedId}::uuid, updated_at = now()
      where specification_id = ${specId}::uuid and garment_id is null`;
  }

  /**
   * A piece id from the request, checked against the SPECIFICATION'S OWN
   * PRODUCTION.
   *
   * RLS already stops another organisation's piece being reached at all. This
   * is the tighter question underneath it: a piece belongs to one production,
   * and a costume in this film must not be able to point at a jacket from
   * another one on the same account. `undefined` means the field was not sent.
   */
  async function resolveIdentityId(
    tx: OrgTx, raw: unknown, specId: string,
  ): Promise<string | null | 'invalid' | 'not-found'> {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';
    const rows = await tx<{ id: string }[]>`
      select i.id from garment_identities i
      join measurement_specifications s on s.project_id = i.project_id
      where i.id = ${raw}::uuid and s.id = ${specId}::uuid`;
    return rows[0] === undefined ? 'not-found' : raw;
  }

  /** The next free slot, so a new garment lands at the bottom of the list
   * rather than colliding with an existing one and being ordered by a tiebreak
   * nobody chose. */
  async function nextSortOrder(tx: OrgTx, specId: string): Promise<number> {
    const rows = await tx<{ next: number | null }[]>`
      select max(sort_order) + 1 as next from specification_garments
      where specification_id = ${specId}::uuid`;
    return Math.min(999, Math.max(0, rows[0]?.next ?? 0));
  }

  app.post('/v1/measurement-specifications/:id/garments', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
      return reply.code(404).send({ error: 'specification not found' });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;

    /*
     * ══ TWO WAYS TO ADD A GARMENT, AND THEY ARE NOT THE SAME ACT ══
     *
     * With an `identityId`, this scene starts using a piece the production
     * ALREADY OWNS. Nothing is created but the fitting: the name, the type and
     * the default fit stay where they are, so adding the leather jacket to a
     * fourth scene leaves one jacket and not four.
     *
     * Without one, this is a garment that exists only here — Phase 8's
     * behaviour, unchanged, and still the right answer for a piece nobody
     * expects to see again.
     */
    const identityId = await resolveIdentityId(tx, body['identityId'], id);
    if (identityId === 'invalid') {
      return reply.code(400).send({ error: 'identityId must be a uuid, or null' });
    }
    if (identityId === 'not-found') {
      return reply.code(404).send({ error: 'garment not found in this production' });
    }

    const fit = body['fitProfile'] === undefined ? undefined : readFitProfile(body['fitProfile']);
    if (fit === 'invalid') {
      return reply.code(400).send({ error: `fitProfile must be one of ${FIT_PROFILES.join(', ')}, or null to follow the garment` });
    }

    let name: string | null = null;
    let garmentType: string | null = null;
    if (identityId === null) {
      const read = readName(body['name']);
      if (read === 'invalid') {
        return reply.code(400).send({ error: 'name must be a non-empty string of at most 120 characters' });
      }
      name = read;
      const type = readNullableEnum(body['garmentType'], GARMENT_TYPES);
      if (type === 'invalid') {
        return reply.code(400).send({ error: `garmentType must be one of ${GARMENT_TYPES.join(', ')}, or null` });
      }
      garmentType = type;
    }
    /* A fitting of a piece stores no fit unless this scene wants a different
       one; a garment of its own has nowhere to inherit from and must have one.
       The CHECK in 0063 refuses the other combination outright. */
    const fitProfile = identityId === null ? (fit ?? 'regular') : (fit ?? null);

    await promoteLegacyGarment(tx, membership.orgId, id);
    const sortOrder = await nextSortOrder(tx, id);
    await tx`
      insert into specification_garments
        (org_id, specification_id, identity_id, name, garment_type, fit_profile, sort_order)
      values (${membership.orgId}::uuid, ${id}::uuid, ${identityId}, ${name}, ${garmentType},
              ${fitProfile}, ${sortOrder})`;
    return await loadSpecDetail(tx, id, storage);
  }));

  app.patch('/v1/measurement-specifications/:id/garments/:garmentId', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, garmentId } = request.params as { id: string; garmentId: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(garmentId)) return reply.code(400).send({ error: 'garment id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
      return reply.code(404).send({ error: 'specification not found' });
    }
    const found = await tx<{ id: string }[]>`
      select id from specification_garments
      where id = ${garmentId}::uuid and specification_id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'garment not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    /*
     * ══ LINKING AND UNLINKING, DONE FIRST ══
     *
     * Before anything else in this request, because linking NULLS OUT the
     * fitting's own name and type — the piece owns both from that moment — and
     * a `name` sent in the same PATCH would otherwise be written and then
     * silently erased, or erased and then written, depending on statement
     * order. Deciding it here makes the order irrelevant: after this block the
     * row's shape is settled and the rest of the request is refused if it
     * disagrees with it.
     */
    if (body['identityId'] !== undefined) {
      if (body['identityId'] === null) {
        /* Unlinking has to LEAVE SOMETHING BEHIND. The fitting stops being a
           use of a piece and becomes a garment of its own, so the piece's name,
           type and effective fit are written into it — the values it was
           already showing, now stored where they are read from. Without this
           the row would satisfy nothing: 0063's two CHECKs refuse a garment
           that answers nothing and inherits from nowhere. */
        await tx`
          update specification_garments g
          set identity_id = null,
              name = coalesce(g.name, i.name),
              garment_type = coalesce(g.garment_type, i.garment_type),
              fit_profile = coalesce(g.fit_profile, i.default_fit_profile),
              updated_at = now()
          from garment_identities i
          where g.id = ${garmentId}::uuid and i.id = g.identity_id`;
      } else {
        const linked = await resolveIdentityId(tx, body['identityId'], id);
        if (linked === 'invalid') {
          return reply.code(400).send({ error: 'identityId must be a uuid, or null' });
        }
        if (linked === 'not-found' || linked === null) {
          return reply.code(404).send({ error: 'garment not found in this production' });
        }
        /* The fitting's own name and type GO, because the piece answers both
           now and two spellings of one name is the failure this phase exists to
           remove. Its fit is kept only where it DISAGREES with the piece's
           default: an equal value is stored as an inheritance instead, which
           changes no number today and means a later change to the default
           reaches this scene as it should. */
        await tx`
          update specification_garments g
          set identity_id = ${linked}::uuid,
              name = null,
              garment_type = null,
              fit_profile = case when g.fit_profile = i.default_fit_profile then null
                                 else g.fit_profile end,
              updated_at = now()
          from garment_identities i
          where g.id = ${garmentId}::uuid and i.id = ${linked}::uuid`;
      }
    }

    /* What the row is NOW — after any link above, not as the request found it.
       Every check below is about the settled shape. */
    const [current] = await tx<{ identity_id: string | null }[]>`
      select identity_id from specification_garments where id = ${garmentId}::uuid`;
    const linkedNow = (current?.identity_id ?? null) !== null;

    if (body['name'] !== undefined) {
      if (linkedNow) {
        return reply.code(409).send({
          error: 'this garment is named by the costume piece it is; rename the piece instead',
        });
      }
      const name = readName(body['name']);
      if (name === 'invalid') {
        return reply.code(400).send({ error: 'name must be a non-empty string of at most 120 characters' });
      }
      await tx`update specification_garments set name = ${name}, updated_at = now()
               where id = ${garmentId}::uuid`;
    }
    if (body['garmentType'] !== undefined) {
      /* A jacket is a jacket in every scene it appears in. A scene needing a
         genuinely different type needs a different piece — allowing this would
         let one costume be a jacket in scene 12 and a skirt in scene 14, which
         is two pieces wearing one name. */
      if (linkedNow) {
        return reply.code(409).send({
          error: 'this garment takes its type from the costume piece it is; change the piece instead',
        });
      }
      const garmentType = readNullableEnum(body['garmentType'], GARMENT_TYPES);
      if (garmentType === 'invalid') {
        return reply.code(400).send({ error: `garmentType must be one of ${GARMENT_TYPES.join(', ')}, or null` });
      }
      await tx`update specification_garments set garment_type = ${garmentType}, updated_at = now()
               where id = ${garmentId}::uuid`;
    }
    if (body['fitProfile'] !== undefined) {
      const fit = readFitProfile(body['fitProfile']);
      if (fit === 'invalid') {
        return reply.code(400).send({ error: `fitProfile must be one of ${FIT_PROFILES.join(', ')}, or null to follow the garment` });
      }
      /* NULL is "follow the piece", and a garment with no piece has nothing to
         follow. 0063's CHECK refuses it; this turns that into a sentence. */
      if (fit === null && !linkedNow) {
        return reply.code(400).send({
          error: 'this garment has no costume piece to follow, so it needs a fit of its own',
        });
      }
      await tx`update specification_garments set fit_profile = ${fit}, updated_at = now()
               where id = ${garmentId}::uuid`;
    }
    if (body['visible'] !== undefined) {
      if (typeof body['visible'] !== 'boolean') {
        return reply.code(400).send({ error: 'visible must be a boolean' });
      }
      await tx`update specification_garments set visible = ${body['visible']}, updated_at = now()
               where id = ${garmentId}::uuid`;
    }
    if (body['notes'] !== undefined) {
      const notes = readNotes(body['notes']);
      if (notes === 'invalid') {
        return reply.code(400).send({ error: 'notes must be a string of at most 500 characters, or null' });
      }
      /* THIS SCENE'S note, never the piece's. "Sleeves rolled" is true of one
         use of a jacket and false of the others, so it belongs on the fitting
         — and writing it here cannot reach `garment_identities.notes`. */
      await tx`update specification_garments set notes = ${notes}, updated_at = now()
               where id = ${garmentId}::uuid`;
    }
    if (body['sortOrder'] !== undefined) {
      const order = body['sortOrder'];
      if (typeof order !== 'number' || !Number.isInteger(order) || order < 0 || order > 999) {
        return reply.code(400).send({ error: 'sortOrder must be an integer between 0 and 999' });
      }
      await tx`update specification_garments set sort_order = ${order}, updated_at = now()
               where id = ${garmentId}::uuid`;
    }
    return await loadSpecDetail(tx, id, storage);
  }));

  app.delete('/v1/measurement-specifications/:id/garments/:garmentId', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, garmentId } = request.params as { id: string; garmentId: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(garmentId)) return reply.code(400).send({ error: 'garment id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
      return reply.code(404).send({ error: 'specification not found' });
    }
    /*
     * The garment and its allowances, and nothing else. The FK cascade takes
     * the overrides; the POMs, the calibrations, the character, the scene and
     * the specification are all untouched, because none of them belongs to a
     * garment — the body is measured once and worn by all of them.
     */
    const rows = await tx<{ id: string }[]>`
      delete from specification_garments
      where id = ${garmentId}::uuid and specification_id = ${id}::uuid
      returning id`;
    if (rows[0] === undefined) return reply.code(404).send({ error: 'garment not found' });
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * ONE GARMENT'S ALLOWANCE FOR ONE REGION.
   *
   * The same shape as the specification-level route below it and for the same
   * reason — a PUT per region, so two ease fields edited inside one autosave
   * window cannot overwrite each other. What differs is only WHOSE allowance it
   * is: a shirt's chest and a jacket's chest are two numbers about one chest,
   * and 0062's partial unique index is what keeps them apart.
   */
  app.put('/v1/measurement-specifications/:id/garments/:garmentId/ease/:region', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, garmentId, region } = request.params as
      { id: string; garmentId: string; region: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(garmentId)) return reply.code(400).send({ error: 'garment id must be a uuid' });
    if (!(BODY_REGIONS as readonly string[]).includes(region)) {
      return reply.code(400).send({ error: `region must be one of ${BODY_REGIONS.join(', ')}` });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
      return reply.code(404).send({ error: 'specification not found' });
    }
    const found = await tx<{ id: string }[]>`
      select id from specification_garments
      where id = ${garmentId}::uuid and specification_id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'garment not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const raw = body['easeCm'];
    if (raw === null) {
      await tx`
        delete from specification_ease_overrides
        where garment_id = ${garmentId}::uuid and body_region = ${region}`;
      return await loadSpecDetail(tx, id, storage);
    }
    const easeCm = readRequiredNumber(raw, EASE_MIN_CM, EASE_MAX_CM);
    if (easeCm === 'invalid') {
      return reply.code(400).send({
        error: `easeCm must be a number between ${EASE_MIN_CM} and ${EASE_MAX_CM}, or null to clear it`,
      });
    }
    await tx`
      insert into specification_ease_overrides
        (org_id, specification_id, garment_id, body_region, ease_cm)
      values (${membership.orgId}::uuid, ${id}::uuid, ${garmentId}::uuid, ${region}, ${easeCm})
      on conflict (garment_id, body_region) where garment_id is not null
        do update set ease_cm = excluded.ease_cm, updated_at = now()`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * ── ONE REGION'S EASE, WRITTEN ON ITS OWN ──
   *
   * A PUT per region rather than an `easeOverrides` object on the spec PATCH,
   * and the difference is not stylistic. A merged-object PATCH means every
   * control has to send the WHOLE map, so two ease fields edited inside one
   * autosave window each send their own snapshot and the later one silently
   * discards the earlier one's change. Addressing the region directly makes
   * that impossible rather than unlikely — the same reason the per-size cell
   * values are their own PUT and not a column on the POM.
   *
   * `easeCm: null` DELETES the override, which is how a user returns a region
   * to the fit profile's own answer. That is a different state from `0`, which
   * is a deliberate "no allowance here" — and both are storable, so the two
   * can never be confused.
   */
  app.put('/v1/measurement-specifications/:id/ease/:region', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, region } = request.params as { id: string; region: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(BODY_REGIONS as readonly string[]).includes(region)) {
      return reply.code(400).send({ error: `region must be one of ${BODY_REGIONS.join(', ')}` });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
      return reply.code(404).send({ error: 'specification not found' });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const raw = body['easeCm'];
    if (raw === null) {
      await tx`
        delete from specification_ease_overrides
        where specification_id = ${id}::uuid and body_region = ${region}
          and garment_id is null`;
      return await loadSpecDetail(tx, id, storage);
    }
    const easeCm = readRequiredNumber(raw, EASE_MIN_CM, EASE_MAX_CM);
    if (easeCm === 'invalid') {
      return reply.code(400).send({
        error: `easeCm must be a number between ${EASE_MIN_CM} and ${EASE_MAX_CM}, or null to clear it`,
      });
    }
    /*
     * `garment_id is null` on both the row and the arbiter — this route is the
     * SPECIFICATION's own allowance, which 0062 named as the legacy garment's.
     * The index it conflicts on is partial, so the predicate is not decoration:
     * without it Postgres has no arbiter and the statement is a 42P10.
     */
    await tx`
      insert into specification_ease_overrides (org_id, specification_id, body_region, ease_cm)
      values (${membership.orgId}::uuid, ${id}::uuid, ${region}, ${easeCm})
      on conflict (specification_id, body_region) where garment_id is null
        do update set ease_cm = excluded.ease_cm, updated_at = now()`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * ── ONE CURVE'S BEND ──
   *
   * Addressed individually, like an ease override and for the same reason: a
   * designer bends one edge at a time with one control, so the write is a PUT
   * on that edge rather than a rewrite of every curve at once. Two handles
   * moved in quick succession cannot then lose each other, and a save that
   * only touches the waist cannot erase the hip.
   *
   * `bend: null` DELETES, because a curve at rest has no row — the schema
   * refuses a stored zero so that "returned to its natural shape" and "nobody
   * ever touched this" stay different facts.
   *
   * The per-curve stops live in the client's catalogue and are applied on the
   * way in; this refuses only what is not a bend at all, which is the same
   * division the CHECK constraint makes.
   */
  app.put('/v1/measurement-specifications/:id/curves/:curveKey', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, curveKey } = request.params as { id: string; curveKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(BODY_CURVE_KEYS as readonly string[]).includes(curveKey)) {
      return reply.code(400).send({ error: `curve must be one of ${BODY_CURVE_KEYS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const raw = body['bend'];
    if (raw === null) {
      await tx`
        delete from specification_body_curves
        where specification_id = ${id}::uuid and curve_key = ${curveKey}`;
      return await loadSpecDetail(tx, id, storage);
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < -1 || raw > 1) {
      return reply.code(400).send({
        error: 'bend must be a number between -1 and 1, or null to return the curve to its natural shape',
      });
    }
    /* A zero IS a reset, and the schema refuses to store one. Treated as the
       delete it means rather than refused with an error a person cannot act
       on: dragging a handle back to the middle is exactly this request. */
    if (raw === 0) {
      await tx`
        delete from specification_body_curves
        where specification_id = ${id}::uuid and curve_key = ${curveKey}`;
      return await loadSpecDetail(tx, id, storage);
    }
    await tx`
      insert into specification_body_curves (org_id, specification_id, curve_key, bend)
      values (${membership.orgId}::uuid, ${id}::uuid, ${curveKey}, ${raw})
      on conflict (specification_id, curve_key)
        do update set bend = excluded.bend, updated_at = now()`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /* ── The points a designer added to the body themselves (0066) ── */

  /**
   * WRITE ONE POINT. Addressed by the id the browser minted for it, so a save
   * that touches one point cannot erase another — the same reason a curve is a
   * PUT per curve rather than a map on the specification PATCH. A designer
   * moves one marker at a time and the surface autosaves as they drag; a
   * merged-list write is exactly where the second snapshot discards the first.
   *
   * Idempotent: re-sending a point replaces its row, so the debounce coalescing
   * three drags into one write is correct rather than merely cheap.
   */
  app.put('/v1/measurement-specifications/:id/custom-points/:pointKey', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, pointKey } = request.params as { id: string; pointKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!CUSTOM_POINT_KEY.test(pointKey)) {
      return reply.code(400).send({ error: 'point id must be one the browser minted' });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });

    const point = readCustomPoint((request.body ?? {}) as Record<string, unknown>);
    if (typeof point === 'string') return reply.code(400).send({ error: point });

    /**
     * A NAME IS UNIQUE ON A VIEW, case-insensitively — the rule the panel
     * states and the browser's reader enforces, so a stored pair would lose
     * the second point on the next load. Answered here as a 400 a person can
     * act on rather than as the unique index's 500.
     */
    const clash = await tx<{ point_key: string }[]>`
      select point_key from specification_custom_points
      where specification_id = ${id}::uuid and view = ${point.view}
        and lower(label) = lower(${point.label}) and point_key <> ${pointKey}`;
    if (clash[0] !== undefined) {
      return reply.code(400).send({ error: 'a point on this view already has that name' });
    }

    await tx`
      insert into specification_custom_points (
        org_id, specification_id, point_key, label, view, symmetry, attach_on,
        attach_from, attach_side, attach_joint,
        attach_dx, attach_dy, attach_t, attach_u, attach_v,
        measurement_kind, measurement_value_cm
      ) values (
        ${membership.orgId}::uuid, ${id}::uuid, ${pointKey}, ${point.label}, ${point.view},
        ${point.symmetry}, ${point.attachOn},
        ${point.attachFrom}, ${point.attachSide}, ${point.attachJoint},
        ${point.attachDx}, ${point.attachDy}, ${point.attachT}, ${point.attachU}, ${point.attachV},
        ${point.measurementKind}, ${point.measurementValueCm}
      )
      on conflict (specification_id, point_key) do update set
        label = excluded.label, view = excluded.view, symmetry = excluded.symmetry,
        attach_on = excluded.attach_on, attach_from = excluded.attach_from,
        attach_side = excluded.attach_side, attach_joint = excluded.attach_joint,
        attach_dx = excluded.attach_dx, attach_dy = excluded.attach_dy,
        attach_t = excluded.attach_t, attach_u = excluded.attach_u, attach_v = excluded.attach_v,
        measurement_kind = excluded.measurement_kind,
        measurement_value_cm = excluded.measurement_value_cm,
        updated_at = now()`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * REMOVE ONE POINT, and only the one named. There is no bulk delete here
   * because the panel has no bulk delete: a custom point is removed one at a
   * time, by its own row's control, and a route that could clear the list is a
   * route that can be called by mistake.
   *
   * Deleting a point that is not there is NOT an error. The browser writes
   * what its dirty set holds, and a point created and removed inside one
   * debounce window has no row to delete — answering 404 would put the surface
   * into a failed-save state over work that is correctly absent.
   */
  app.delete('/v1/measurement-specifications/:id/custom-points/:pointKey', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, pointKey } = request.params as { id: string; pointKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!CUSTOM_POINT_KEY.test(pointKey)) {
      return reply.code(400).send({ error: 'point id must be one the browser minted' });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    await tx`
      delete from specification_custom_points
      where specification_id = ${id}::uuid and point_key = ${pointKey}`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /* ── Where a designer moved the body's landmarks (0067) ── */

  /**
   * MOVE ONE LANDMARK. Addressed per landmark for the reason a curve and a
   * custom point are: dragging the axis moves twenty-two of them at once and
   * the browser writes whichever are dirty, so a write that touches the neck
   * cannot erase the waist.
   *
   * There is no payload that means "reset". A landmark at its standard
   * position has no row, so putting it back is a DELETE — see below.
   */
  app.put('/v1/measurement-specifications/:id/landmarks/:landmarkKey', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, landmarkKey } = request.params as { id: string; landmarkKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(LANDMARK_KEYS as readonly string[]).includes(landmarkKey)) {
      return reply.code(400).send({ error: `landmark must be one of ${LANDMARK_KEYS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const x = body['x'];
    const y = body['y'];
    /* Refused rather than clamped. A landmark silently moved to the edge of
       the frame is indistinguishable from one somebody put there. */
    if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1
      || typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y > 1) {
      return reply.code(400).send({
        error: 'x and y must be numbers between 0 and 1 — fractions of the model frame',
      });
    }

    await tx`
      insert into specification_landmarks (org_id, specification_id, landmark_key, x, y)
      values (${membership.orgId}::uuid, ${id}::uuid, ${landmarkKey}, ${x}, ${y})
      on conflict (specification_id, landmark_key)
        do update set x = excluded.x, y = excluded.y, updated_at = now()`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * PUT ONE LANDMARK BACK TO STANDARD, which is to remove its row.
   *
   * Deleting a landmark that has no row is NOT an error. Resetting the whole
   * body sends twenty-two of these and most of them will have had nothing
   * stored; answering 404 would put the surface into a failed state over work
   * that is correctly absent.
   */
  app.delete('/v1/measurement-specifications/:id/landmarks/:landmarkKey', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, landmarkKey } = request.params as { id: string; landmarkKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(LANDMARK_KEYS as readonly string[]).includes(landmarkKey)) {
      return reply.code(400).send({ error: `landmark must be one of ${LANDMARK_KEYS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    await tx`
      delete from specification_landmarks
      where specification_id = ${id}::uuid and landmark_key = ${landmarkKey}`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /* ── The reference person: a picture per view, and what is on it (0069) ── */

  /**
   * PUT A PICTURE ON A VIEW. The body carries the file's DIGEST — the same one
   * the browser hashed to get its presigned upload — and the key is derived
   * here from the org this caller was verified into and the project the
   * specification belongs to, exactly as the actor photographs' keys are.
   * There is no arrangement of the body that names another org's object.
   *
   * A NEW PICTURE IS A NEW REFERENCE, even when the bytes are the same: the
   * old row is deleted and its marks go with it (ON DELETE CASCADE), in this
   * one transaction. The surface resets its marks the moment a picture is
   * chosen, and the store agrees with the surface rather than quietly keeping
   * marks a person watched disappear.
   */
  app.put('/v1/measurement-specifications/:id/references/:view', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, view } = request.params as { id: string; view: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(REFERENCE_VIEWS as readonly string[]).includes(view)) {
      return reply.code(400).send({ error: `view must be one of ${REFERENCE_VIEWS.join(', ')}` });
    }
    const found = await tx<{ id: string; project_id: string }[]>`
      select id, project_id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const sha = readImageSha256(body['imageSha256']);
    if (sha === null || sha === 'invalid') {
      return reply.code(400).send({ error: 'imageSha256 must be the 64-character hex digest of the uploaded picture' });
    }
    const source = body['source'] === undefined ? 'person' : readNullableEnum(body['source'], REFERENCE_SOURCES);
    if (source === null || source === 'invalid') {
      return reply.code(400).send({ error: `source must be one of ${REFERENCE_SOURCES.join(', ')}` });
    }
    const imageKey = storageKeyFor(membership.orgId, found[0].project_id, sha);
    await tx`
      delete from specification_references
      where specification_id = ${id}::uuid and view = ${view}`;
    await tx`
      insert into specification_references (org_id, specification_id, view, image_key, source)
      values (${membership.orgId}::uuid, ${id}::uuid, ${view}, ${imageKey}, ${source})`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /** RELABEL THE PICTURE — what the person says it is — without touching the
   * picture or anything on it. */
  app.patch('/v1/measurement-specifications/:id/references/:view', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, view } = request.params as { id: string; view: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(REFERENCE_VIEWS as readonly string[]).includes(view)) {
      return reply.code(400).send({ error: `view must be one of ${REFERENCE_VIEWS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const source = readNullableEnum(body['source'], REFERENCE_SOURCES);
    if (source === null || source === 'invalid') {
      return reply.code(400).send({ error: `source must be one of ${REFERENCE_SOURCES.join(', ')}` });
    }
    const updated = await tx<{ id: string }[]>`
      update specification_references set source = ${source}, updated_at = now()
      where specification_id = ${id}::uuid and view = ${view} returning id`;
    if (updated[0] === undefined) {
      return reply.code(404).send({ error: 'no reference picture on this view' });
    }
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * TAKE THE PICTURE OFF A VIEW. Its marks and its face go with it, in the
   * same statement. Removing a view that has no picture is NOT an error: the
   * surface may clear a slot that was never stored, and answering 404 would
   * put it into a failed state over work that is correctly absent.
   */
  app.delete('/v1/measurement-specifications/:id/references/:view', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, view } = request.params as { id: string; view: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!(REFERENCE_VIEWS as readonly string[]).includes(view)) {
      return reply.code(400).send({ error: `view must be one of ${REFERENCE_VIEWS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    await tx`
      delete from specification_references
      where specification_id = ${id}::uuid and view = ${view}`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * THE MARKS AND THE FACE ARE ADDRESSED BY THE PICTURE'S ROW, not by the view.
   *
   * A view is a slot; a row is one particular picture. A write that arrives
   * for a picture that has since been replaced finds no row and is refused —
   * so last week's shoulders cannot land on this week's photograph through a
   * flush that was already on the wire when the picture changed.
   */
  const findReference = async (
    tx: OrgTx, specId: string, referenceId: string,
  ): Promise<{ id: string } | undefined> => {
    const rows = await tx<{ id: string }[]>`
      select id from specification_references
      where id = ${referenceId}::uuid and specification_id = ${specId}::uuid`;
    return rows[0];
  };

  /** WHERE THE FACE IS ON THIS PICTURE: an ellipse, centre inside the picture,
   * a size above zero. Refused rather than clamped. */
  app.put('/v1/measurement-specifications/:id/references/:referenceId/face', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, referenceId } = request.params as { id: string; referenceId: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(referenceId)) return reply.code(400).send({ error: 'reference id must be a uuid' });
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    if (await findReference(tx, id, referenceId) === undefined) {
      return reply.code(404).send({ error: 'reference picture not found — it may have been replaced' });
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const cx = unitFraction(body['cx']);
    const cy = unitFraction(body['cy']);
    const rx = unitFraction(body['rx']);
    const ry = unitFraction(body['ry']);
    if (cx === null || cy === null || rx === null || ry === null || rx <= 0 || ry <= 0) {
      return reply.code(400).send({
        error: 'cx, cy, rx and ry must be numbers between 0 and 1 — fractions of the picture — with rx and ry above zero',
      });
    }
    await tx`
      update specification_references
      set face_cx = ${cx}, face_cy = ${cy}, face_rx = ${rx}, face_ry = ${ry}, updated_at = now()
      where id = ${referenceId}::uuid`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /** PUT THE FACE BACK WHERE THE MARKS PUT IT: four NULLs. A face that was
   * never moved is already there, and that is not an error. */
  app.delete('/v1/measurement-specifications/:id/references/:referenceId/face', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, referenceId } = request.params as { id: string; referenceId: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(referenceId)) return reply.code(400).send({ error: 'reference id must be a uuid' });
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    if (await findReference(tx, id, referenceId) === undefined) {
      return reply.code(404).send({ error: 'reference picture not found — it may have been replaced' });
    }
    await tx`
      update specification_references
      set face_cx = null, face_cy = null, face_rx = null, face_ry = null, updated_at = now()
      where id = ${referenceId}::uuid`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /**
   * MOVE OR PLACE ONE MARK ON THIS PICTURE. Per mark, for the reason a
   * landmark is: dragging a pair moves two, dragging the axis moves
   * twenty-two, and the browser writes whichever are dirty.
   *
   * `placed` is a fact of its own — an unplaced mark is never read — so it is
   * carried explicitly rather than inferred from the position. The crown and
   * the floor are levels: a `y` and no `x`.
   */
  app.put('/v1/measurement-specifications/:id/references/:referenceId/marks/:markKey', orgRoute(async ({
    tx, request, reply, membership,
  }) => {
    const { id, referenceId, markKey } = request.params as { id: string; referenceId: string; markKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(referenceId)) return reply.code(400).send({ error: 'reference id must be a uuid' });
    if (!(REFERENCE_MARK_KEYS as readonly string[]).includes(markKey)) {
      return reply.code(400).send({ error: `mark must be one of ${REFERENCE_MARK_KEYS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    if (await findReference(tx, id, referenceId) === undefined) {
      return reply.code(404).send({ error: 'reference picture not found — it may have been replaced' });
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const isLevel = (REFERENCE_LEVELS as readonly string[]).includes(markKey);
    const y = unitFraction(body['y']);
    const placed = body['placed'];
    const rawX = body['x'];
    const x = isLevel ? null : unitFraction(rawX);
    if (y === null || typeof placed !== 'boolean'
      || (isLevel ? rawX !== undefined && rawX !== null : x === null)) {
      return reply.code(400).send({
        error: isLevel
          ? 'a level takes y — a number between 0 and 1, a fraction of the picture — and placed, and no x'
          : 'x and y must be numbers between 0 and 1 — fractions of the picture — and placed must be true or false',
      });
    }
    await tx`
      insert into specification_reference_marks (org_id, reference_id, mark_key, x, y, placed)
      values (${membership.orgId}::uuid, ${referenceId}::uuid, ${markKey}, ${x}, ${y}, ${placed})
      on conflict (reference_id, mark_key)
        do update set x = excluded.x, y = excluded.y, placed = excluded.placed, updated_at = now()`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /** PUT ONE MARK BACK TO ITS STARTING PLACE, unplaced — which is to remove
   * its row. A mark with no row is already there, and that is not an error:
   * Reset marks sends twenty-four of these. */
  app.delete('/v1/measurement-specifications/:id/references/:referenceId/marks/:markKey', orgRoute(async ({
    tx, request, reply,
  }) => {
    const { id, referenceId, markKey } = request.params as { id: string; referenceId: string; markKey: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
    if (!UUID.test(referenceId)) return reply.code(400).send({ error: 'reference id must be a uuid' });
    if (!(REFERENCE_MARK_KEYS as readonly string[]).includes(markKey)) {
      return reply.code(400).send({ error: `mark must be one of ${REFERENCE_MARK_KEYS.join(', ')}` });
    }
    const found = await tx<{ id: string }[]>`
      select id from measurement_specifications where id = ${id}::uuid`;
    if (found[0] === undefined) return reply.code(404).send({ error: 'specification not found' });
    if (await findReference(tx, id, referenceId) === undefined) {
      return reply.code(404).send({ error: 'reference picture not found — it may have been replaced' });
    }
    await tx`
      delete from specification_reference_marks
      where reference_id = ${referenceId}::uuid and mark_key = ${markKey}`;
    return await loadSpecDetail(tx, id, storage);
  }));

  /* ── POM rows within a specification ── */

  /**
   * The primary creation path: two sketch points, nothing else. `baseValueCm`
   * is DERIVED — grid distance between the points, times the spec's own
   * scale — never asked for. Naming happens afterward, via PATCH: a POM
   * created here has `pomDefinitionId: null` until the user assigns one,
   * which is what makes "click, click, row appears, THEN name it" possible
   * instead of a form gating the click.
   */
  app.post('/v1/measurement-specifications/:id/poms', orgRoute(async ({ tx, membership, request, reply }) => {
    const specificationId = (request.params as { id: string }).id;
    if (!UUID.test(specificationId)) {
      return reply.code(400).send({ error: 'specification id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const spec = await tx<{
      id: string; size_labels: string[]; base_size_label: string; sketch_scale_cm_per_unit: string;
    }[]>`
      select id, size_labels, base_size_label, sketch_scale_cm_per_unit
      from measurement_specifications
      where id = ${specificationId}::uuid and project_id = ${projectId}::uuid`;
    const found = spec[0];
    if (found === undefined) return reply.code(404).send({ error: 'specification not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    const view = readView(body['view']);
    if (view === 'invalid') return reply.code(400).send({ error: "view must be 'front', 'side', or 'back'" });

    /**
     * TWO WAYS TO PLACE A MEASUREMENT, AND EXACTLY ONE IS REQUIRED.
     *
     * Sketch coordinates put it on the drawn grid; actor anchors put it on the
     * reference photograph. They are different coordinate spaces with
     * different scales, and neither is derived from the other — the lossy
     * `bodyPointToGrid` round-trip this replaces is why. A request carries one
     * or the other, never both.
     */
    const anchors = readAnchors(body);
    if (anchors === 'invalid') {
      return reply.code(400).send({
        error: 'anchorAx, anchorAy, anchorBx and anchorBy must all be provided together, each between 0 and 1',
      });
    }
    const anchored = anchors.present && !anchors.clear;

    const coords = readCoordinates(body);
    if (coords === 'invalid' || (!coords.present && !anchored)) {
      return reply.code(400).send({
        error: 'a measurement is two points — send startX/startY/endX/endY, or anchorAx/anchorAy/anchorBx/anchorBy',
      });
    }
    if (coords.present && anchored) {
      return reply.code(400).send({
        error: 'send sketch coordinates or actor anchors, not both — they are different coordinate spaces',
      });
    }

    /**
     * Semantics, supplied at creation. Both are optional on the wire so the
     * two-click path still works exactly as before — omitting them takes the
     * column default ('point_to_point') and leaves the region untagged. The
     * editor sends both, which is what makes a new measurement drive its
     * region without anyone naming it first.
     */
    const measurementType = readMeasurementType(body['measurementType']);
    if (measurementType === 'invalid') {
      return reply.code(400).send({ error: "measurementType must be 'point_to_point' or 'circumference'" });
    }
    const bodyRegion = readNullableEnum(body['bodyRegion'], BODY_REGIONS);
    if (bodyRegion === 'invalid') {
      return reply.code(400).send({ error: `bodyRegion must be one of: ${BODY_REGIONS.join(', ')}` });
    }

    /**
     * THE VALUE COMES FROM WHICHEVER SPACE THE POINTS ARE IN.
     *
     * Sketch points use the spec's grid scale. Actor anchors use THIS VIEW's
     * calibration, because a front photograph and a side photograph are taken
     * at different distances and one scale cannot describe both.
     *
     * An uncalibrated view is not an error and does not block the mark: the
     * anchors are stored and the value is 0 until a calibration exists, at
     * which point re-deriving is a single explicit action. Refusing the click
     * would mean losing the one thing the user actually observed — where the
     * shoulder is — over a number that can be supplied later.
     */
    let baseValueCm: number;
    if (coords.present) {
      baseValueCm = distanceCm(
        Number(found.sketch_scale_cm_per_unit),
        coords.startX, coords.startY, coords.endX, coords.endY,
      );
    } else if (anchors.present && !anchors.clear) {
      const calibration = await loadCalibration(tx, specificationId, view);
      baseValueCm = calibration === null
        ? 0
        : distanceCm(
          calibrationCmPerUnit(
            calibration.ax, calibration.ay, calibration.bx, calibration.by, calibration.knownCm,
          ),
          anchors.ax, anchors.ay, anchors.bx, anchors.by,
        );
    } else {
      // The guard above returns 400 unless exactly one space is present, so
      // reaching here means that guard stopped agreeing with this branch.
      // Continuing would store a value derived from nothing, which is the
      // throw case: a measurement that is confidently wrong about its size.
      throw new Error('impossible: a POM reached value derivation with neither sketch points nor anchors');
    }
    if (baseValueCm > 999) {
      return reply.code(400).send({
        error: 'that measurement is longer than this spec can store — check the two points',
      });
    }

    /**
     * Marker labels (A/B, C/D, ...) are the queue position of a PLACED
     * measurement, and an actor-anchored one is placed just as much as a
     * sketch one is — a person needs to be able to say "point C" about a mark
     * on a photograph. So the count spans both, keyed on having any geometry
     * rather than on having sketch geometry specifically.
     */
    const placedCountRows = await tx<{ placed_count: number }[]>`
      select count(*)::int as placed_count from specification_poms
      where specification_id = ${specificationId}::uuid and start_label is not null`;
    const labels = nextMarkerLabels(placedCountRows[0]?.placed_count ?? 0);

    const [row] = await tx<{ id: string }[]>`
      insert into specification_poms (
        org_id, specification_id, base_value_cm, sort_order,
        view, start_x, start_y, end_x, end_y, start_label, end_label,
        measurement_type, body_region,
        anchor_ax, anchor_ay, anchor_bx, anchor_by, value_source
      ) values (
        ${membership.orgId}::uuid, ${specificationId}::uuid, ${baseValueCm},
        (select coalesce(max(sort_order), -1) + 1 from specification_poms
         where specification_id = ${specificationId}::uuid),
        ${view},
        ${coords.present ? coords.startX : null}, ${coords.present ? coords.startY : null},
        ${coords.present ? coords.endX : null}, ${coords.present ? coords.endY : null},
        ${labels.start}, ${labels.end},
        ${measurementType ?? 'point_to_point'}, ${bodyRegion},
        ${anchored ? anchors.ax : null}, ${anchored ? anchors.ay : null},
        ${anchored ? anchors.bx : null}, ${anchored ? anchors.by : null},
        'sketch'
      ) returning id`;
    if (row === undefined) throw new Error('specification pom insert returned no row');

    await recalculatePomValues(tx, {
      orgId: membership.orgId,
      specificationPomId: row.id,
      sizeLabels: found.size_labels,
      baseSizeLabel: found.base_size_label,
      baseValueCm,
      gradeIncrementCm: null,
    });

    return reply.code(201).send(await loadPomRow(tx, row.id));
  }));

  app.patch(
    '/v1/measurement-specifications/:specId/poms/:pomId',
    orgRoute(async ({ tx, membership, request, reply }) => {
      const { specId, pomId } = request.params as { specId: string; pomId: string };
      if (!UUID.test(specId) || !UUID.test(pomId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }

      const rows = await tx<{
        id: string; base_value_cm: string; grade_increment_cm: string | null;
        size_labels: string[]; base_size_label: string; sketch_scale_cm_per_unit: string;
        view: string;
      }[]>`
        select p.id, p.base_value_cm, p.grade_increment_cm, p.view,
               s.size_labels, s.base_size_label, s.sketch_scale_cm_per_unit
        from specification_poms p
        join measurement_specifications s on s.id = p.specification_id
        where p.id = ${pomId}::uuid and p.specification_id = ${specId}::uuid
          and s.project_id = ${projectId}::uuid`;
      const found = rows[0];
      if (found === undefined) return reply.code(404).send({ error: 'specification pom not found' });

      const body = (request.body ?? {}) as Record<string, unknown>;

      /**
       * Renaming — assigning or changing which POM definition this
       * measurement represents. Independent of everything else below: it
       * never touches base/grade/tolerance/coordinates, so naming a
       * measurement and grading it are two separate autosaved edits, exactly
       * like the rest of this row's fields.
       */
      let pomDefinitionUpdate: { set: true; value: string } | { set: false } = { set: false };
      if (body['pomDefinitionId'] !== undefined || body['pomName'] !== undefined) {
        const resolved = await resolvePomDefinitionId(tx, membership.orgId, body);
        if (resolved === 'invalid') {
          return reply.code(400).send({ error: 'pomDefinitionId or pomName is required to rename a measurement' });
        }
        if (resolved === 'not-found') {
          return reply.code(400).send({ error: 'pomDefinitionId does not name a POM in this org' });
        }
        pomDefinitionUpdate = { set: true, value: resolved };
        /**
         * Checked HERE, before the UPDATE runs, rather than caught from the
         * UPDATE's own unique-index violation. `tx` runs inside `sql.begin()`
         * (see withOrgContext), and once ANY statement on that connection
         * errors, Postgres marks the transaction aborted — every later
         * statement fails the same way, including the commit `orgRoute`
         * issues once this handler returns. Catching the violation here and
         * returning a 409 does not recover from that: the transaction is
         * still aborted, so the deferred reply never gets a chance to send
         * before the commit itself fails, and the caller sees a 500 instead
         * of the 409 this code returns. A pre-check is the only fix that
         * keeps the transaction healthy either way.
         */
        const clash = await tx<{ id: string }[]>`
          select id from specification_poms
          where specification_id = ${specId}::uuid and pom_definition_id = ${resolved}::uuid
            and id <> ${pomId}::uuid`;
        if (clash[0] !== undefined) {
          return reply.code(409).send({ error: 'this POM is already on the specification' });
        }
      }

      /**
       * Dragging an endpoint. Coordinates always WIN over an explicit
       * `baseValueCm` in the same request — the two are different ways of
       * saying where the measurement's length comes from, and the frontend
       * only ever sends one or the other (a drag sends points, typing the
       * Base field sends a number), never both.
       */
      const coords = readCoordinates(body);
      if (coords === 'invalid') {
        return reply.code(400).send({ error: 'startX, startY, endX and endY must all be provided together' });
      }

      /**
       * MOVING AN ANCHOR MOVES THE MEASUREMENT, exactly as dragging a sketch
       * endpoint does — the geometry is what the value means, so a drag on the
       * photograph re-derives from this view's calibration. Sending all four
       * as null detaches the measurement from the photograph without deleting
       * it; the row, its value and its semantics survive.
       */
      const anchors = readAnchors(body);
      if (anchors === 'invalid') {
        return reply.code(400).send({
          error: 'anchorAx, anchorAy, anchorBx and anchorBy must all be provided together, each between 0 and 1',
        });
      }

      let view: SketchView | 'unchanged' = 'unchanged';
      if (body['view'] !== undefined) {
        const parsed = readView(body['view']);
        if (parsed === 'invalid') return reply.code(400).send({ error: "view must be 'front', 'side', or 'back'" });
        view = parsed;
      }

      let baseValueCm = Number(found.base_value_cm);
      if (coords.present) {
        baseValueCm = distanceCm(
          Number(found.sketch_scale_cm_per_unit), coords.startX, coords.startY, coords.endX, coords.endY,
        );
        if (baseValueCm > 999) {
          return reply.code(400).send({ error: 'that measurement is longer than this spec can store' });
        }
      } else if (anchors.present && !anchors.clear) {
        // The view being moved TO, if this request also changes it — a mark
        // dragged onto the side photograph is measured by the side's scale,
        // not by the one it used to have.
        const effectiveView = view === 'unchanged' ? found.view : view;
        const calibration = await loadCalibration(tx, specId, effectiveView);
        /*
         * NO RULER MEANS NO NEW ANSWER — NOT AN ANSWER OF ZERO.
         *
         * This used to write 0 when the view had no calibration, so marking a
         * measurement onto an uncalibrated photograph DESTROYED the number
         * somebody had already entered. It destroyed it silently, and 0cm is
         * not an absence: it is a confident claim that a chest measures
         * nothing, and it propagates — the region drops out of the body
         * aggregate, the figure stops responding to it, and no error is raised
         * anywhere along the way.
         *
         * Keeping the stored value is the honest outcome of "the points moved
         * and we cannot yet convert them": the anchors are still saved, so the
         * mark is on the photograph and re-derives the moment a calibration
         * exists.
         */
        baseValueCm = calibration === null
          ? Number(found.base_value_cm)
          : distanceCm(
            calibrationCmPerUnit(
              calibration.ax, calibration.ay, calibration.bx, calibration.by, calibration.knownCm,
            ),
            anchors.ax, anchors.ay, anchors.bx, anchors.by,
          );
        if (baseValueCm > 999) {
          return reply.code(400).send({ error: 'that measurement is longer than this spec can store' });
        }
      } else if (body['baseValueCm'] !== undefined) {
        const parsed = readRequiredNumber(body['baseValueCm'], 0, 999);
        if (parsed === 'invalid') {
          return reply.code(400).send({ error: 'baseValueCm must be a number between 0 and 999' });
        }
        baseValueCm = parsed;
      }
      let gradeIncrementCm = found.grade_increment_cm === null ? null : Number(found.grade_increment_cm);
      if (body['gradeIncrementCm'] !== undefined) {
        const parsed = readOptionalNumber(body['gradeIncrementCm'], -100, 100);
        if (!parsed.ok) {
          return reply.code(400).send({ error: 'gradeIncrementCm must be a number between -100 and 100' });
        }
        gradeIncrementCm = parsed.value;
      }
      let toleranceUpdate: { set: true; value: number | null } | { set: false } = { set: false };
      if (body['toleranceCm'] !== undefined) {
        const parsed = readOptionalNumber(body['toleranceCm'], 0, 50);
        if (!parsed.ok) return reply.code(400).send({ error: 'toleranceCm must be a number between 0 and 50' });
        toleranceUpdate = { set: true, value: parsed.value };
      }
      if (body['notes'] !== undefined && typeof body['notes'] !== 'string') {
        return reply.code(400).send({ error: 'notes must be a string' });
      }

      /**
       * Correcting semantics. Independent of everything above, like naming:
       * changing a measurement's region never touches its value or its
       * points, so retagging and re-grading are separate autosaved edits.
       *
       * `bodyRegion: null` explicitly CLEARS the tag back to untagged, which
       * is a state a person can legitimately want — it is different from
       * omitting the key, which leaves the stored value alone.
       */
      const measurementType = readMeasurementType(body['measurementType']);
      if (measurementType === 'invalid') {
        return reply.code(400).send({ error: "measurementType must be 'point_to_point' or 'circumference'" });
      }
      let bodyRegionUpdate: { set: true; value: string | null } | { set: false } = { set: false };
      if (body['bodyRegion'] !== undefined) {
        const parsed = readNullableEnum(body['bodyRegion'], BODY_REGIONS);
        if (parsed === 'invalid') {
          return reply.code(400).send({ error: `bodyRegion must be one of: ${BODY_REGIONS.join(', ')}` });
        }
        bodyRegionUpdate = { set: true, value: parsed };
      }

      /*
       * WHERE THE NEW NUMBER CAME FROM (0131), decided with the number: points
       * moved on the grid or the photograph are a `sketch`; a value sent as a
       * number is what the caller says it is — `typed` unless it names `preset`
       * (a body type), `projection` (saved from Live Body) or `copied` — and a
       * request that leaves the value alone leaves its source alone too.
       */
      let valueSource: { set: true; value: string } | { set: false } = { set: false };
      if (coords.present || (anchors.present && !anchors.clear)) {
        valueSource = { set: true, value: 'sketch' };
      } else if (body['baseValueCm'] !== undefined) {
        const named = body['valueSource'];
        if (named !== undefined && (typeof named !== 'string' || !VALUE_SOURCES.includes(named))) {
          return reply.code(400).send({ error: `valueSource must be one of: ${VALUE_SOURCES.join(', ')}` });
        }
        valueSource = { set: true, value: typeof named === 'string' ? named : 'typed' };
      }
      /*
       * And where the tolerance came from: the source the caller names, or
       * `typed` for a tolerance typed with no reason given; clearing the
       * tolerance clears its source. The source may also be set on its own.
       */
      let toleranceSource: { set: true; value: string | null } | { set: false } = { set: false };
      const namedTolerance = body['toleranceSource'];
      if (namedTolerance !== undefined && namedTolerance !== null
        && (typeof namedTolerance !== 'string' || !TOLERANCE_SOURCES.includes(namedTolerance))) {
        return reply.code(400).send({ error: `toleranceSource must be one of: ${TOLERANCE_SOURCES.join(', ')}` });
      }
      if (toleranceUpdate.set) {
        toleranceSource = {
          set: true,
          value: toleranceUpdate.value === null ? null : typeof namedTolerance === 'string' ? namedTolerance : 'typed',
        };
      } else if (namedTolerance !== undefined) {
        toleranceSource = { set: true, value: namedTolerance as string | null };
      }

      const recalcNeeded = coords.present || (anchors.present && !anchors.clear)
        || body['baseValueCm'] !== undefined || body['gradeIncrementCm'] !== undefined;

      try {
        await tx`
          update specification_poms set
            pom_definition_id = ${pomDefinitionUpdate.set ? pomDefinitionUpdate.value : tx`pom_definition_id`},
            base_value_cm = ${baseValueCm},
            grade_increment_cm = ${gradeIncrementCm},
            tolerance_cm = ${toleranceUpdate.set ? toleranceUpdate.value : tx`tolerance_cm`},
            notes = ${body['notes'] === undefined ? tx`notes` : readString(body['notes'], 500)},
            sort_order = ${body['sortOrder'] === undefined ? tx`sort_order` : Number(body['sortOrder'])},
            view = ${view === 'unchanged' ? tx`view` : view},
            start_x = ${coords.present ? coords.startX : tx`start_x`},
            start_y = ${coords.present ? coords.startY : tx`start_y`},
            end_x = ${coords.present ? coords.endX : tx`end_x`},
            end_y = ${coords.present ? coords.endY : tx`end_y`},
            anchor_ax = ${anchors.present ? (anchors.clear ? null : anchors.ax) : tx`anchor_ax`},
            anchor_ay = ${anchors.present ? (anchors.clear ? null : anchors.ay) : tx`anchor_ay`},
            anchor_bx = ${anchors.present ? (anchors.clear ? null : anchors.bx) : tx`anchor_bx`},
            anchor_by = ${anchors.present ? (anchors.clear ? null : anchors.by) : tx`anchor_by`},
            measurement_type = ${measurementType ?? tx`measurement_type`},
            body_region = ${bodyRegionUpdate.set ? bodyRegionUpdate.value : tx`body_region`},
            value_source = ${valueSource.set ? valueSource.value : tx`value_source`},
            tolerance_source = ${toleranceSource.set ? toleranceSource.value : tx`tolerance_source`},
            updated_at = now()
          where id = ${pomId}::uuid`;
      } catch (error) {
        // Belt and braces: the pre-check above against `clash` is what actually
        // keeps this path working (see its comment — a 409 returned from
        // inside a caught unique-violation here would come back to the caller
        // as a 500, because the transaction is already aborted by that point).
        // This still names the constraint if the pre-check's own SELECT ever
        // raced a concurrent write, rather than letting an unlabelled 500 out.
        if (isUniqueViolation(error)) {
          return reply.code(409).send({ error: 'this POM is already on the specification' });
        }
        throw error;
      }

      if (recalcNeeded) {
        await recalculatePomValues(tx, {
          orgId: membership.orgId,
          specificationPomId: pomId,
          sizeLabels: found.size_labels,
          baseSizeLabel: found.base_size_label,
          baseValueCm,
          gradeIncrementCm,
        });
      }

      return await loadPomRow(tx, pomId);
    }),
  );

  app.delete(
    '/v1/measurement-specifications/:specId/poms/:pomId',
    orgRoute(async ({ tx, request, reply }) => {
      const { specId, pomId } = request.params as { specId: string; pomId: string };
      if (!UUID.test(specId) || !UUID.test(pomId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }
      if ((await resolveSpecificationInProject(tx, specId, projectId)) === null) {
        return reply.code(404).send({ error: 'specification not found' });
      }
      const rows = await tx<{ id: string }[]>`
        delete from specification_poms
        where id = ${pomId}::uuid and specification_id = ${specId}::uuid
        returning id`;
      if (rows[0] === undefined) return reply.code(404).send({ error: 'specification pom not found' });
      // Close the gap: the queue re-sequences so a deleted "C-D" does not
      // leave "A-B, E-F" behind it.
      await relabelSketchPoms(tx, specId);
      return reply.code(204).send(undefined);
    }),
  );

  /* ── Calibration: what one centimetre is, on one view's photograph ── */

  /**
   * PUT the calibration for ONE view. Idempotent by (specification, view):
   * re-calibrating replaces the row rather than accumulating history, because
   * a photograph has one true scale and an old wrong one is not evidence of
   * anything.
   *
   * RE-DERIVING EXISTING MEASUREMENTS IS PART OF THE WRITE, not a follow-up.
   * Every anchored measurement on this view was measured with the OLD scale;
   * leaving them would mean the table and the photograph disagree, silently,
   * with no way for a person to tell which rows are stale. So they are
   * recomputed here and the response says how many moved.
   */
  app.put(
    '/v1/measurement-specifications/:id/calibrations/:view',
    orgRoute(async ({ tx, membership, request, reply }) => {
      const { id, view: rawView } = request.params as { id: string; view: string };
      if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
      const view = readView(rawView);
      if (view === 'invalid') return reply.code(400).send({ error: "view must be 'front', 'side', or 'back'" });
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }

      const spec = await tx<{ id: string; size_labels: string[]; base_size_label: string }[]>`
        select id, size_labels, base_size_label from measurement_specifications
        where id = ${id}::uuid and project_id = ${projectId}::uuid`;
      const found = spec[0];
      if (found === undefined) return reply.code(404).send({ error: 'specification not found' });

      const body = (request.body ?? {}) as Record<string, unknown>;
      const coords: Record<string, number> = {};
      for (const key of ['ax', 'ay', 'bx', 'by'] as const) {
        const n = readRequiredNumber(body[key], 0, 1);
        if (n === 'invalid') {
          return reply.code(400).send({ error: `${key} must be a number between 0 and 1` });
        }
        coords[key] = n;
      }
      const knownCm = readRequiredNumber(body['knownCm'], 0.1, 999);
      if (knownCm === 'invalid') {
        return reply.code(400).send({ error: 'knownCm must be a number between 0.1 and 999' });
      }
      const ax = coords['ax'] ?? 0; const ay = coords['ay'] ?? 0;
      const bx = coords['bx'] ?? 0; const by = coords['by'] ?? 0;
      /**
       * Refused HERE as well as by the CHECK, because this is the one a person
       * can actually cause: clicking the same spot twice. The constraint stops
       * it reaching the table; this stops it reaching the constraint, so the
       * caller gets a sentence instead of a 500. `calibrationCmPerUnit` would
       * otherwise divide by zero.
       */
      if (ax === bx && ay === by) {
        return reply.code(400).send({
          error: 'the two calibration points are the same spot — click two different places',
        });
      }

      await tx`
        insert into specification_calibrations (org_id, specification_id, view, ax, ay, bx, by, known_cm)
        values (${membership.orgId}::uuid, ${id}::uuid, ${view}, ${ax}, ${ay}, ${bx}, ${by}, ${knownCm})
        on conflict (specification_id, view) do update set
          ax = excluded.ax, ay = excluded.ay, bx = excluded.bx, by = excluded.by,
          known_cm = excluded.known_cm, updated_at = now()`;

      const cmPerUnit = calibrationCmPerUnit(ax, ay, bx, by, knownCm);

      const anchored = await tx<{
        id: string; anchor_ax: string; anchor_ay: string; anchor_bx: string; anchor_by: string;
        grade_increment_cm: string | null;
      }[]>`
        select id, anchor_ax, anchor_ay, anchor_bx, anchor_by, grade_increment_cm
        from specification_poms
        where specification_id = ${id}::uuid and view = ${view} and anchor_ax is not null`;

      let remeasured = 0;
      for (const pom of anchored) {
        const valueCm = distanceCm(
          cmPerUnit,
          Number(pom.anchor_ax), Number(pom.anchor_ay), Number(pom.anchor_bx), Number(pom.anchor_by),
        );
        if (valueCm > 999) continue;
        await tx`update specification_poms set base_value_cm = ${valueCm}, value_source = 'sketch', updated_at = now()
                 where id = ${pom.id}::uuid`;
        await recalculatePomValues(tx, {
          orgId: membership.orgId,
          specificationPomId: pom.id,
          sizeLabels: found.size_labels,
          baseSizeLabel: found.base_size_label,
          baseValueCm: valueCm,
          gradeIncrementCm: pom.grade_increment_cm === null ? null : Number(pom.grade_increment_cm),
        });
        remeasured += 1;
      }

      return reply.code(200).send({ view, ax, ay, bx, by, knownCm, cmPerUnit, remeasured });
    }),
  );

  /**
   * Remove one view's calibration. The anchors STAY — where a shoulder is on a
   * photograph is an observation, and it does not stop being true because
   * nobody has said how big the photograph is. Their values are left as last
   * derived rather than zeroed, and re-calibrating recomputes them.
   */
  app.delete(
    '/v1/measurement-specifications/:id/calibrations/:view',
    orgRoute(async ({ tx, request, reply }) => {
      const { id, view: rawView } = request.params as { id: string; view: string };
      if (!UUID.test(id)) return reply.code(400).send({ error: 'specification id must be a uuid' });
      const view = readView(rawView);
      if (view === 'invalid') return reply.code(400).send({ error: "view must be 'front', 'side', or 'back'" });
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }
      if ((await resolveSpecificationInProject(tx, id, projectId)) === null) {
        return reply.code(404).send({ error: 'specification not found' });
      }
      const rows = await tx<{ id: string }[]>`
        delete from specification_calibrations
        where specification_id = ${id}::uuid and view = ${view} returning id`;
      if (rows[0] === undefined) return reply.code(404).send({ error: 'no calibration for that view' });
      return reply.code(204).send(undefined);
    }),
  );

  /**
   * PATCH one cell — the autosave endpoint. `{ valueCm }` sets an override;
   * `{ reset: true }` clears one and recomputes it from the POM's current
   * base and grade. Nothing else on the row changes, which is what makes
   * this safe to call on every debounced keystroke without touching the
   * base/grade the user is not editing right now.
   */
  app.patch(
    '/v1/measurement-specifications/:specId/poms/:pomId/values/:sizeLabel',
    orgRoute(async ({ tx, membership, request, reply }) => {
      const { specId, pomId, sizeLabel } = request.params as {
        specId: string; pomId: string; sizeLabel: string;
      };
      if (!UUID.test(specId) || !UUID.test(pomId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }

      const rows = await tx<{
        id: string; base_value_cm: string; grade_increment_cm: string | null;
        size_labels: string[]; base_size_label: string;
      }[]>`
        select p.id, p.base_value_cm, p.grade_increment_cm, s.size_labels, s.base_size_label
        from specification_poms p
        join measurement_specifications s on s.id = p.specification_id
        where p.id = ${pomId}::uuid and p.specification_id = ${specId}::uuid
          and s.project_id = ${projectId}::uuid`;
      const found = rows[0];
      if (found === undefined) return reply.code(404).send({ error: 'specification pom not found' });
      if (!found.size_labels.includes(sizeLabel)) {
        return reply.code(400).send({ error: 'sizeLabel is not part of this specification' });
      }

      const body = (request.body ?? {}) as Record<string, unknown>;

      if (body['reset'] === true) {
        // recalculatePomValues only ever writes 'calculated' rows and never
        // touches an 'override' one — the whole point of this endpoint is to
        // CLEAR the override FIRST, which a plain recalculation cannot do on
        // its own.
        await tx`
          delete from specification_pom_values
          where specification_pom_id = ${pomId}::uuid and size_label = ${sizeLabel} and source = 'override'`;
        await recalculatePomValues(tx, {
          orgId: membership.orgId,
          specificationPomId: pomId,
          sizeLabels: found.size_labels,
          baseSizeLabel: found.base_size_label,
          baseValueCm: Number(found.base_value_cm),
          gradeIncrementCm: found.grade_increment_cm === null ? null : Number(found.grade_increment_cm),
        });
        const [cell] = await tx<CellRow[]>`
          select size_label, value_cm, source from specification_pom_values
          where specification_pom_id = ${pomId}::uuid and size_label = ${sizeLabel}`;
        return cell === undefined ? reply.code(404).send({ error: 'value not found' }) : toCell(cell);
      }

      const value = readRequiredNumber(body['valueCm'], 0, 999);
      if (value === 'invalid') return reply.code(400).send({ error: 'valueCm must be a number between 0 and 999' });

      const [cell] = await tx<CellRow[]>`
        insert into specification_pom_values (org_id, specification_pom_id, size_label, value_cm, source)
        values (${membership.orgId}::uuid, ${pomId}::uuid, ${sizeLabel}, ${value}, 'override')
        on conflict (specification_pom_id, size_label) do update set
          value_cm = excluded.value_cm, source = 'override', updated_at = now()
        returning size_label, value_cm, source`;
      if (cell === undefined) throw new Error('value upsert returned no row');
      return toCell(cell);
    }),
  );
}

/* ── shared loaders and mappers ── */

interface SpecListRow {
  id: string; name: string; size_labels: string[]; base_size_label: string; preferred_unit: string;
  category_id: string | null; category_name: string | null;
  character_id: string | null; character_name: string | null;
  scene_id: string | null; scene_slug: string | null;
  location_note: string | null; section: string | null; simulation_body_kind: string | null;
  status: string;
  pom_count: number; updated_at: Date | string;
}

function toSpecSummary(row: SpecListRow) {
  return {
    id: row.id,
    name: row.name,
    sizeLabels: row.size_labels,
    baseSizeLabel: row.base_size_label,
    preferredUnit: row.preferred_unit,
    categoryId: row.category_id,
    categoryName: row.category_name,
    characterId: row.character_id,
    characterName: row.character_name,
    sceneId: row.scene_id,
    sceneSlug: row.scene_slug,
    locationNote: row.location_note,
    section: row.section,
    simulationBodyKind: row.simulation_body_kind,
    status: row.status,
    pomCount: row.pom_count,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

interface PomRow {
  id: string; pom_definition_id: string | null; pom_name: string | null; pom_code: string | null;
  pom_body_region: string | null;
  base_value_cm: string; grade_increment_cm: string | null; tolerance_cm: string | null;
  notes: string | null; sort_order: number;
  view: string; start_x: string | null; start_y: string | null; end_x: string | null; end_y: string | null;
  start_label: string | null; end_label: string | null;
  measurement_type: string; body_region: string | null;
  anchor_ax: string | null; anchor_ay: string | null;
  anchor_bx: string | null; anchor_by: string | null;
  value_source: string | null; tolerance_source: string | null;
}
interface CellRow { size_label: string; value_cm: string; source: string }

function toCell(row: CellRow) {
  return { sizeLabel: row.size_label, valueCm: Number(row.value_cm), source: row.source };
}

/** null only for `numeric` columns that are themselves nullable — a plain
 * `Number(null)` would silently become 0, which is a real measurement. */
function toNullableNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}

async function loadPomRow(tx: OrgTx, pomId: string) {
  const [pom] = await tx<PomRow[]>`
    select p.id, p.pom_definition_id, d.name as pom_name, d.code as pom_code, d.body_region as pom_body_region,
           p.base_value_cm, p.grade_increment_cm, p.tolerance_cm, p.notes, p.sort_order,
           p.view, p.start_x, p.start_y, p.end_x, p.end_y, p.start_label, p.end_label,
           p.measurement_type, p.body_region,
           p.anchor_ax, p.anchor_ay, p.anchor_bx, p.anchor_by,
           p.value_source, p.tolerance_source
    from specification_poms p
    left join pom_definitions d on d.id = p.pom_definition_id
    where p.id = ${pomId}::uuid`;
  if (pom === undefined) return null;
  const cells = await tx<CellRow[]>`
    select size_label, value_cm, source from specification_pom_values
    where specification_pom_id = ${pomId}::uuid`;
  return {
    id: pom.id,
    pomDefinitionId: pom.pom_definition_id,
    pomName: pom.pom_name,
    pomCode: pom.pom_code,
    pomBodyRegion: pom.pom_body_region,
    baseValueCm: Number(pom.base_value_cm),
    gradeIncrementCm: pom.grade_increment_cm === null ? null : Number(pom.grade_increment_cm),
    toleranceCm: pom.tolerance_cm === null ? null : Number(pom.tolerance_cm),
    notes: pom.notes,
    sortOrder: pom.sort_order,
    view: pom.view,
    startX: toNullableNumber(pom.start_x),
    startY: toNullableNumber(pom.start_y),
    endX: toNullableNumber(pom.end_x),
    endY: toNullableNumber(pom.end_y),
    startLabel: pom.start_label,
    endLabel: pom.end_label,
    /**
     * The measurement's OWN semantics, as data. `bodyRegion` is what the body
     * simulation reads first; `pomBodyRegion` above is the library entry's
     * default and stays in the payload so an untagged legacy row can still
     * resolve through it. See migration 0058.
     */
    measurementType: pom.measurement_type,
    bodyRegion: pom.body_region,
    /**
     * Where this measurement sits on the reference PHOTOGRAPH, normalised to
     * that image. Independent of `startX`..`endY` above, which are grid units
     * on the drawn sketch — a measurement has one or the other, and neither is
     * projected into the other. `view` says which image these belong to.
     */
    anchorAx: toNullableNumber(pom.anchor_ax),
    anchorAy: toNullableNumber(pom.anchor_ay),
    anchorBx: toNullableNumber(pom.anchor_bx),
    anchorBy: toNullableNumber(pom.anchor_by),
    /**
     * WHERE THE NUMBER AND ITS TOLERANCE CAME FROM (0131). NULL on rows written
     * before 0131: the sheet prints "source not recorded" / "source not stated"
     * rather than guessing one.
     */
    valueSource: pom.value_source,
    toleranceSource: pom.tolerance_source,
    values: Object.fromEntries(cells.map((c) => [c.size_label, { valueCm: Number(c.value_cm), source: c.source }])),
  };
}

/** Everything the specification editor needs in one round trip, same shape
 * as `GET /v1/characters/:id` bundling measurements+costumes+appearances.
 *
 * Image URLs are computed HERE, at read time, never stored — a presigned
 * URL carries its own expiry, and a URL saved in 2024 would already be dead
 * by the time anyone reads this row. The column holds the key; this
 * function is where the key becomes something a browser can load. */
/**
 * ══ A RECURRING COSTUME PIECE, AND EVERY SCENE IT IS IN (0063) ══
 *
 * Three queries rather than one join, and deliberately: a piece's allowances
 * and its usages are both one-to-many off the same row, so a single join
 * would multiply them together and leave the caller de-duplicating a cross
 * product. Two extra round trips is the cheaper end of that trade.
 *
 * The usage list carries the scene's SLUG and its PRINTED number, and never a
 * position. A spec script has no scene numbers at all — the parser refuses to
 * invent them — so `#{index + 1}` here would put a number on a costume sheet
 * that exists nowhere in the production's own paperwork.
 */
async function loadIdentities(tx: OrgTx, ids: readonly string[]) {
  const out = new Map<string, GarmentIdentity>();
  if (ids.length === 0) return out;

  const rows = await tx<{
    id: string; project_id: string; name: string; garment_type: string | null;
    default_fit_profile: string; notes: string | null;
  }[]>`
    select id, project_id, name, garment_type, default_fit_profile, notes
    from garment_identities where id = any(${ids as string[]}::uuid[])`;
  for (const row of rows) {
    out.set(row.id, {
      id: row.id,
      projectId: row.project_id,
      name: row.name,
      garmentType: row.garment_type,
      defaultFitProfile: row.default_fit_profile,
      notes: row.notes,
      easeDefaults: {},
      usage: [],
    });
  }

  /* The piece's own allowances — the tier between a scene's override and the
     fit profile's table. Absent means "the profile answers", exactly as on a
     specification, so only the regions somebody set come back. */
  const easeRows = await tx<{ identity_id: string; body_region: string; ease_cm: string }[]>`
    select identity_id, body_region, ease_cm from garment_identity_ease
    where identity_id = any(${ids as string[]}::uuid[]) order by body_region asc`;
  for (const row of easeRows) {
    const identity = out.get(row.identity_id);
    if (identity !== undefined) identity.easeDefaults[row.body_region] = Number(row.ease_cm);
  }

  const usageRows = await tx<{
    identity_id: string; specification_id: string; specification_name: string;
    scene_id: string | null; scene_slug: string | null; scene_display_number: string | null;
    scene_index: number | null;
  }[]>`
    select g.identity_id, g.specification_id, s.name as specification_name,
           -- Aliased back to scene_id: see the list endpoint above.
           s.scene_key as scene_id, sc.slug as scene_slug, sc.display_number as scene_display_number,
           sc.scene_index
    from specification_garments g
    join measurement_specifications s on s.id = g.specification_id
    -- Joined on the derived key, one scene per specification — see the list
    -- endpoint above for why.
    left join lateral (${tx.unsafe(NEWEST_SCENE)}) sc on true
    where g.identity_id = any(${ids as string[]}::uuid[])
    order by sc.scene_index asc nulls last, s.name asc, g.id asc`;
  for (const row of usageRows) {
    const identity = out.get(row.identity_id);
    if (identity === undefined) continue;
    identity.usage.push({
      specificationId: row.specification_id,
      specificationName: row.specification_name,
      sceneId: row.scene_id,
      sceneSlug: row.scene_slug,
      sceneDisplayNumber: row.scene_display_number,
    });
  }
  return out;
}

/** One view's reference person, as the browser restores it. */
interface SpecificationReferenceDetail {
  id: string;
  /** Presigned, short-lived — minted on every read, never stored. */
  imageUrl: string;
  source: string;
  face: { cx: number; cy: number; rx: number; ry: number } | null;
  marks: Record<string, { x: number | null; y: number; placed: boolean }>;
}

async function loadSpecDetail(tx: OrgTx, id: string, storage: Storage) {
  const rows = await tx<{
    id: string; project_id: string; name: string; size_labels: string[]; base_size_label: string;
    preferred_unit: string; category_id: string | null; category_name: string | null;
    character_id: string | null; character_name: string | null; sketch_scale_cm_per_unit: string;
    front_image_key: string | null; side_image_key: string | null; back_image_key: string | null;
    scene_id: string | null; scene_slug: string | null; scene_location: string | null;
    location_note: string | null; section: string | null; simulation_body_kind: string | null;
    status: string; garment_type: string | null; fit_profile: string;
  }[]>`
    select s.id, s.project_id, s.name, s.size_labels, s.base_size_label, s.preferred_unit,
           s.category_id, c.name as category_name, s.character_id, ch.canonical_name as character_name,
           s.sketch_scale_cm_per_unit, s.front_image_key, s.side_image_key, s.back_image_key,
           -- Aliased back to scene_id: see the list endpoint above.
           s.scene_key as scene_id, sc.slug as scene_slug, sc.location as scene_location,
           s.location_note, s.section, s.simulation_body_kind, s.status,
           s.garment_type, s.fit_profile
    from measurement_specifications s
    left join measurement_categories c on c.id = s.category_id
    left join characters ch on ch.id = s.character_id
    -- Joined on the derived key, one scene per specification — see the list
    -- endpoint above for why. Without it this read took rows[0] of however
    -- many copies of the scene the production held.
    left join lateral (${tx.unsafe(NEWEST_SCENE)}) sc on true
    where s.id = ${id}::uuid`;
  const spec = rows[0];
  if (spec === undefined) return null;

  const pomRows = await tx<{ id: string }[]>`
    select id from specification_poms where specification_id = ${id}::uuid order by sort_order asc, id asc`;
  const poms = [];
  for (const p of pomRows) {
    const loaded = await loadPomRow(tx, p.id);
    if (loaded !== null) poms.push(loaded);
  }

  /**
   * Calibrations come back with the derived scale ALONGSIDE the evidence, not
   * instead of it. The browser needs `cmPerUnit` to draw a live length while
   * somebody is dragging; a person needs the two points and the distance they
   * entered in order to check or correct it. Deriving it here rather than in
   * the client keeps one definition of the rule — the same reason grading
   * lives in measurement-grading.ts.
   */
  const calibrationRows = await tx<{
    view: string; ax: string; ay: string; bx: string; by: string; known_cm: string;
  }[]>`
    select view, ax, ay, bx, by, known_cm from specification_calibrations
    where specification_id = ${id}::uuid`;
  const calibrations = calibrationRows.map((c) => {
    const ax = Number(c.ax); const ay = Number(c.ay);
    const bx = Number(c.bx); const by = Number(c.by);
    const knownCm = Number(c.known_cm);
    return {
      view: c.view, ax, ay, bx, by, knownCm,
      cmPerUnit: calibrationCmPerUnit(ax, ay, bx, by, knownCm),
    };
  });

  /**
   * ONLY THE CURVES SOMEBODY BENT. A curve at rest has no row — the schema
   * refuses a stored zero — so an absent key means "its natural shape" rather
   * than "deliberately flat", and the client fills the rest from the
   * catalogue. Sending all eight with zeros would erase that distinction on
   * the wire, the same way a full ease map would.
   *
   * No `view`: a bend belongs to the curve, not to a side. `body-curves.ts`
   * decides which views show which curve.
   */
  const curveRows = await tx<{ curve_key: string; bend: string }[]>`
    select curve_key, bend from specification_body_curves
    where specification_id = ${id}::uuid order by curve_key asc`;
  const bodyCurves: Record<string, number> = {};
  for (const row of curveRows) bodyCurves[row.curve_key] = Number(row.bend);

  /**
   * ONLY THE LANDMARKS SOMEBODY MOVED.
   *
   * A landmark at its standard position has no row, so an absent key means
   * "where the model puts it" rather than "deliberately at the default" — the
   * same distinction the curves draw, and the client fills the rest from
   * `DEFAULT_POSITIONS`. Sending all twenty-two with their defaults would
   * erase that on the wire and freeze a catalogue the client owns.
   */
  const landmarkRows = await tx<{ landmark_key: string; x: string; y: string }[]>`
    select landmark_key, x, y from specification_landmarks
    where specification_id = ${id}::uuid order by landmark_key asc`;
  const landmarks: Record<string, { x: number; y: number }> = {};
  for (const row of landmarkRows) {
    landmarks[row.landmark_key] = { x: Number(row.x), y: Number(row.y) };
  }

  /**
   * THE REFERENCE PERSON, PER VIEW (0069): the picture as a presigned read,
   * the label, the face region (null = where the marks put it) and ONLY the
   * marks somebody moved or placed, keyed by mark. Absence is the starting
   * place; the client fills the rest from `DEFAULT_REFERENCE_MARKS`.
   */
  const referenceRows = await tx<{
    id: string; view: string; image_key: string; source: string;
    face_cx: string | null; face_cy: string | null; face_rx: string | null; face_ry: string | null;
  }[]>`
    select id, view, image_key, source, face_cx, face_cy, face_rx, face_ry
    from specification_references where specification_id = ${id}::uuid`;
  const references: {
    front: SpecificationReferenceDetail | null; back: SpecificationReferenceDetail | null;
  } = { front: null, back: null };
  for (const row of referenceRows) {
    const markRows = await tx<{ mark_key: string; x: string | null; y: string; placed: boolean }[]>`
      select mark_key, x, y, placed from specification_reference_marks
      where reference_id = ${row.id}::uuid order by mark_key asc`;
    const marks: Record<string, { x: number | null; y: number; placed: boolean }> = {};
    for (const m of markRows) {
      marks[m.mark_key] = { x: m.x === null ? null : Number(m.x), y: Number(m.y), placed: m.placed };
    }
    const detail: SpecificationReferenceDetail = {
      id: row.id,
      imageUrl: storage.presignDownload(row.image_key).url,
      source: row.source,
      face: row.face_cx === null || row.face_cy === null || row.face_rx === null || row.face_ry === null
        ? null
        : { cx: Number(row.face_cx), cy: Number(row.face_cy), rx: Number(row.face_rx), ry: Number(row.face_ry) },
      marks,
    };
    if (row.view === 'front') references.front = detail;
    else if (row.view === 'back') references.back = detail;
  }

  /**
   * THE POINTS A DESIGNER PUT THERE THEMSELVES, in the shape the browser's own
   * reader takes — one object per point, its attachment nested, ordered by the
   * name so a fitting sheet reads the same way twice.
   *
   * A row per point rather than one document, so that editing or deleting one
   * cannot touch another. The nulls are not padding: only one attachment shape
   * uses each column, and which are present is what says which shape it is.
   */
  const customRows = await tx<{
    point_key: string; label: string; view: string; symmetry: string;
    attach_on: string; attach_from: string | null; attach_side: string | null;
    attach_joint: string | null;
    attach_dx: string | null; attach_dy: string | null; attach_t: string | null;
    attach_u: string | null; attach_v: string | null;
    measurement_kind: string | null; measurement_value_cm: string | null;
  }[]>`
    select point_key, label, view, symmetry, attach_on, attach_from, attach_side,
           attach_joint, attach_dx, attach_dy, attach_t, attach_u, attach_v,
           measurement_kind, measurement_value_cm
    from specification_custom_points
    where specification_id = ${id}::uuid
    order by label asc, point_key asc`;
  const customPoints = customRows.map((row) => {
    const attachment = row.attach_on === 'head'
      ? { on: 'head', dx: Number(row.attach_dx), dy: Number(row.attach_dy) }
      : row.attach_on === 'body'
        ? { on: 'body', from: row.attach_from, t: Number(row.attach_t), v: Number(row.attach_v) }
        : {
          on: 'limb', side: row.attach_side, joint: row.attach_joint,
          u: Number(row.attach_u), v: Number(row.attach_v),
        };
    return {
      id: row.point_key,
      origin: 'custom',
      label: row.label,
      view: row.view,
      symmetry: row.symmetry,
      attachment,
      measurement: row.measurement_kind === null ? null : {
        kind: row.measurement_kind,
        valueCm: row.measurement_value_cm === null ? null : Number(row.measurement_value_cm),
      },
    };
  });

  /**
   * Only the regions somebody has actually overridden come back. An ABSENT
   * region means "use the profile's answer", which is a different fact from
   * "zero ease" — and zero is a legal, storable override. Sending a full
   * eleven-region map with the profile's values filled in would erase that
   * distinction on the wire and leave the client unable to say which numbers a
   * person chose.
   */
  const overrideRows = await tx<{ garment_id: string | null; body_region: string; ease_cm: string }[]>`
    select garment_id, body_region, ease_cm from specification_ease_overrides
    where specification_id = ${id}::uuid order by body_region asc`;
  /**
   * `garment_id is null` is the SPECIFICATION's own garment — the one described
   * by its `garment_type`/`fit_profile` columns and having no row of its own.
   * Every override written before 0062 is that, and always was, so this split
   * is not a migration of meaning; it is the meaning made addressable.
   */
  const easeOverrides: Record<string, number> = {};
  const overridesByGarment = new Map<string, Record<string, number>>();
  for (const row of overrideRows) {
    if (row.garment_id === null) { easeOverrides[row.body_region] = Number(row.ease_cm); continue; }
    const bucket = overridesByGarment.get(row.garment_id) ?? {};
    bucket[row.body_region] = Number(row.ease_cm);
    overridesByGarment.set(row.garment_id, bucket);
  }

  /**
   * EVERY GARMENT OF THIS COSTUME, IN LAYER ORDER.
   *
   * Ordered in SQL by the index's own columns, and broken on `created_at` then
   * `id` so two garments sharing a sort order still come back in one fixed
   * sequence rather than whichever the planner reached first. An empty array is
   * the ordinary case and means the specification's own two columns describe
   * its one garment — `resolveGarments` on the client is the single place that
   * is turned back into a garment.
   */
  const garmentRows = await tx<{
    id: string; identity_id: string | null; name: string | null;
    garment_type: string | null; fit_profile: string | null;
    sort_order: number; visible: boolean; notes: string | null;
  }[]>`
    select id, identity_id, name, garment_type, fit_profile, sort_order, visible, notes
    from specification_garments
    where specification_id = ${id}::uuid
    order by sort_order asc, created_at asc, id asc`;

  /**
   * THE PIECE EACH FITTING POINTS AT, AND EVERY SCENE THAT PIECE IS IN (0063).
   *
   * Sent WITH the fitting rather than as a separate top-level list, because
   * every consumer needs them together: a fitting whose `name` is NULL is
   * unreadable without its piece, and `resolveGarments` is the one place either
   * is turned into a garment. Two fittings of one piece each carry a copy of
   * it, which is a few hundred bytes and removes a join from every caller.
   */
  const identityIds = [...new Set(garmentRows
    .map((r) => r.identity_id)
    .filter((v): v is string => v !== null))];
  const identities = await loadIdentities(tx, identityIds);

  const garments = garmentRows.map((row) => ({
    id: row.id,
    identityId: row.identity_id,
    identity: row.identity_id === null ? null : identities.get(row.identity_id) ?? null,
    name: row.name,
    garmentType: row.garment_type,
    fitProfile: row.fit_profile,
    sortOrder: row.sort_order,
    visible: row.visible,
    notes: row.notes,
    easeOverrides: overridesByGarment.get(row.id) ?? {},
  }));

  const imageUrl = (key: string | null): string | null =>
    key === null ? null : storage.presignDownload(key).url;

  return {
    id: spec.id,
    projectId: spec.project_id,
    calibrations,
    name: spec.name,
    sizeLabels: spec.size_labels,
    baseSizeLabel: spec.base_size_label,
    preferredUnit: spec.preferred_unit,
    categoryId: spec.category_id,
    categoryName: spec.category_name,
    characterId: spec.character_id,
    characterName: spec.character_name,
    sceneId: spec.scene_id,
    sceneSlug: spec.scene_slug,
    sceneLocation: spec.scene_location,
    locationNote: spec.location_note,
    section: spec.section,
    simulationBodyKind: spec.simulation_body_kind,
    status: spec.status,
    garmentType: spec.garment_type,
    fitProfile: spec.fit_profile,
    easeOverrides,
    bodyCurves,
    customPoints,
    landmarks,
    garments,
    references,
    sketchScaleCmPerUnit: Number(spec.sketch_scale_cm_per_unit),
    frontImageUrl: imageUrl(spec.front_image_key),
    sideImageUrl: imageUrl(spec.side_image_key),
    backImageUrl: imageUrl(spec.back_image_key),
    poms,
  };
}

async function resolveCategoryId(
  tx: OrgTx, raw: unknown,
): Promise<string | null | 'invalid' | 'not-found'> {
  if (raw === null || raw === '' || raw === undefined) return null;
  if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';
  const rows = await tx<{ id: string }[]>`select id from measurement_categories where id = ${raw}::uuid`;
  return rows[0] === undefined ? 'not-found' : raw;
}

async function resolveCharacterId(
  tx: OrgTx, raw: unknown, projectId: string,
): Promise<string | null | 'invalid' | 'not-found'> {
  if (raw === null || raw === '' || raw === undefined) return null;
  if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';
  const rows = await tx<{ id: string }[]>`
    select id from characters where id = ${raw}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] === undefined ? 'not-found' : raw;
}

/**
 * A scene belongs to a script, which belongs to the project — one join to
 * confirm a scene picked in the UI is actually reachable from THIS project,
 * the same trust boundary `resolveCharacterId` already checks for characters.
 *
 * Returns the scene's DERIVED key (`p:<fingerprint>`), never the row uuid the
 * caller passed in. `scenes` rows are deleted and re-inserted whole on every
 * re-parse (reparse.ts), so `raw` is only ever a LOOKUP handle here — never
 * the value that gets stored. See CLAUDE.md, "NEVER STORE A REFERENCE TO A
 * ROW THAT CAN BE REGENERATED."
 */
async function resolveSceneKey(
  tx: OrgTx, raw: unknown, projectId: string,
): Promise<string | null | 'invalid' | 'not-found'> {
  if (raw === null || raw === '' || raw === undefined) return null;
  if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';
  const rows = await tx<{ id: string; fingerprint: string }[]>`
    select sc.id, sc.fingerprint from scenes sc
    join scripts sp on sp.id = sc.script_id
    where sc.id = ${raw}::uuid and sp.project_id = ${projectId}::uuid`;
  const found = rows[0];
  return found === undefined ? 'not-found' : breakdownKeyOf(found);
}

/**
 * Either an existing library entry (by id, org-checked) or a new/reused one
 * created by name — the "custom POM" path collapses into the same
 * find-or-create `pom_definitions` write the standalone POST endpoint uses.
 */
async function resolvePomDefinitionId(
  tx: OrgTx, orgId: string, body: Record<string, unknown>,
): Promise<string | 'invalid' | 'not-found'> {
  const explicitId = body['pomDefinitionId'];
  if (typeof explicitId === 'string' && explicitId !== '') {
    if (!UUID.test(explicitId)) return 'invalid';
    const rows = await tx<{ id: string }[]>`select id from pom_definitions where id = ${explicitId}::uuid`;
    return rows[0] === undefined ? 'not-found' : explicitId;
  }

  const name = readString(body['pomName'], 80);
  if (name === null) return 'invalid';
  const code = slugify(name);
  if (code === '') return 'invalid';

  const [row] = await tx<{ id: string }[]>`
    insert into pom_definitions (org_id, name, code)
    values (${orgId}::uuid, ${name}, ${code})
    on conflict (org_id, code) do update set name = excluded.name
    returning id`;
  if (row === undefined) throw new Error('pom definition insert returned no row');
  return row.id;
}
