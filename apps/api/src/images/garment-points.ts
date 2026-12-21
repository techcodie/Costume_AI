/**
 * A GARMENT PICTURE'S PROMPT, AS POINTS A PERSON MAY CHANGE (sir, 20 December 2026; 0239).
 *
 * Sir: "When the AI gives its suggestion for an image — say it has 3 points — and the user wants to change one of
 * them, the user changes that point and then the image is generated."
 *
 * The points are what `promptFor` actually assembles from the costume record, and nothing else:
 *
 *   garment   the thing drawn — the unit the look lists ("oilskin coat")
 *   script    what the script itself says about it, off the item's own words ("colour: navy; material: wool")
 *   chosen    what the costume department chose where the script says nothing ("colour: mustard")
 *   state     which condition state the picture is of ("bloodied"), on a state picture only
 *
 * Built here by rule, from the record — no model writes a point. (A `chosen` value may itself have been proposed
 * before a person kept it; the point says what the record holds, and is labelled as the record labels it.)
 *
 * A person's words for a point are checked here — a list, each point once, each one this garment has, cleaned as a
 * board note is, neither empty nor past GARMENT_POINT_MAX — and then handed to `promptFor`, which puts them inside
 * the same template. The product-shot framing, the exclusions and the swatch sentence are the template's and are not
 * points, so they cannot be changed or removed from here. Words equal to the suggestion are not a change.
 *
 * Pure: no database, no clock, no model.
 */
import { attributePhrase } from './attribute-block.js';
import { specifiedAttributes, type SpecifiedAttribute } from './attributes.js';
import { cleanNote } from './board-prompt.js';
import { promptFor, type GarmentPointWords } from './garment-image.js';

/** The four points a garment prompt can have, in the order the prompt states them. */
export const GARMENT_POINT_KEYS = ['garment', 'script', 'chosen', 'state'] as const;
export type GarmentPointKey = (typeof GARMENT_POINT_KEYS)[number];

const isPointKey = (v: unknown): v is GarmentPointKey => typeof v === 'string' && (GARMENT_POINT_KEYS as readonly string[]).includes(v);

/** What a person reads beside each point: where its words come from. Never "AI". */
export const GARMENT_POINT_LABELS: Readonly<Record<GarmentPointKey, string>> = {
  garment: 'Garment',
  script: 'From the script',
  chosen: 'Our choice — the script does not say',
  state: 'Condition',
};

/** The most characters one point may hold, after cleaning. Four points stay well inside `costume_images.prompt`'s 4,000. */
export const GARMENT_POINT_MAX = 300;
/** `costume_images_prompt_length` (0028): the whole prompt, as stored. */
export const GARMENT_PROMPT_MAX = 4000;

export interface GarmentPoint {
  key: GarmentPointKey;
  label: string;
  /** The words the record gives, as the prompt states them. */
  suggested: string;
}

/** What `promptFor` is called with: the same four arguments, so the points and the prompt come from one place. */
export interface GarmentPromptInput {
  item: string;
  chosen: readonly SpecifiedAttribute[];
  fromSwatch: boolean;
  state: string | null;
}

/** The points of one garment's prompt, in the order the prompt states them. A point with nothing to say is absent. */
export function garmentPoints(input: GarmentPromptInput): GarmentPoint[] {
  const out: GarmentPoint[] = [{ key: 'garment', label: GARMENT_POINT_LABELS.garment, suggested: input.item.trim() }];
  const script = attributePhrase(specifiedAttributes(input.item));
  if (script !== '') out.push({ key: 'script', label: GARMENT_POINT_LABELS.script, suggested: script });
  const chosen = attributePhrase(input.chosen);
  if (chosen !== '') out.push({ key: 'chosen', label: GARMENT_POINT_LABELS.chosen, suggested: chosen });
  const state = input.state?.trim() ?? '';
  if (state !== '') out.push({ key: 'state', label: GARMENT_POINT_LABELS.state, suggested: state });
  return out;
}

export type GarmentPointsRefusal =
  | 'points_malformed' | 'point_repeated' | 'point_empty' | 'point_too_long' | 'point_not_on_garment' | 'points_too_long';

/** Changed points that cannot be sent, and the sentence that says why. `key` names the point, when it is one point. */
export class GarmentPointsRefused extends Error {
  constructor(readonly code: GarmentPointsRefusal, message: string, readonly key: GarmentPointKey | null = null) {
    super(message);
    this.name = 'GarmentPointsRefused';
  }
}

/**
 * The shape of a request's changed points, checked before anything is read: absent is none; otherwise a list of
 * `{key, text}` of at most four, each key one of the four and named once, each text cleaned and neither empty nor
 * past GARMENT_POINT_MAX. Whether THIS garment has the point is `garmentPrompt`'s question.
 */
export function readGarmentPointEdits(raw: unknown): Partial<Record<GarmentPointKey, string>> {
  if (raw === undefined || raw === null) return {};
  if (!Array.isArray(raw) || raw.length > GARMENT_POINT_KEYS.length) {
    throw new GarmentPointsRefused('points_malformed', `points must be a list of at most ${GARMENT_POINT_KEYS.length} { key, text }, key one of ${GARMENT_POINT_KEYS.join(', ')}.`);
  }
  const out: Partial<Record<GarmentPointKey, string>> = {};
  for (const item of raw) {
    const entry = typeof item === 'object' && item !== null && !Array.isArray(item) ? item as Record<string, unknown> : null;
    const key = entry?.['key'];
    const text = entry?.['text'];
    if (!isPointKey(key) || typeof text !== 'string') {
      throw new GarmentPointsRefused('points_malformed', `points must be a list of at most ${GARMENT_POINT_KEYS.length} { key, text }, key one of ${GARMENT_POINT_KEYS.join(', ')}.`);
    }
    if (out[key] !== undefined) throw new GarmentPointsRefused('point_repeated', 'The same point was sent twice. Send each changed point once.', key);
    const cleaned = cleanNote(text);
    if (cleaned === '') {
      throw new GarmentPointsRefused('point_empty', `The “${GARMENT_POINT_LABELS[key]}” point is empty. Write what you want in it, or put back the suggested words.`, key);
    }
    if (cleaned.length > GARMENT_POINT_MAX) {
      throw new GarmentPointsRefused('point_too_long', `A point can hold at most ${GARMENT_POINT_MAX} characters; the “${GARMENT_POINT_LABELS[key]}” point has ${cleaned.length}. Shorten it.`, key);
    }
    out[key] = cleaned;
  }
  return out;
}

export interface GarmentPrompt {
  prompt: string;
  points: (GarmentPoint & { text: string; changed: boolean })[];
  /** The keys of the points a person changed, in the prompt's order. */
  changed: GarmentPointKey[];
}

/**
 * The prompt for one garment picture, from its points as they stand. With no change it is `promptFor`'s own text,
 * byte for byte. Throws GarmentPointsRefused when a changed point is one this garment does not have (its record
 * changed since the points were read), or the whole no longer fits what is stored.
 */
export function garmentPrompt(input: GarmentPromptInput, edits: Partial<Record<GarmentPointKey, string>> = {}): GarmentPrompt {
  const points = garmentPoints(input);
  const has = new Set(points.map((p) => p.key));
  for (const key of GARMENT_POINT_KEYS) {
    if (edits[key] !== undefined && !has.has(key)) {
      throw new GarmentPointsRefused('point_not_on_garment', 'This garment’s details changed since its points were read. Open the points again to see them as they are now.', key);
    }
  }
  const words: GarmentPointWords = {};
  const shown = points.map((p) => {
    const edit = edits[p.key];
    if (edit === undefined || edit === p.suggested) return { ...p, text: p.suggested, changed: false };
    words[p.key] = edit;
    return { ...p, text: edit, changed: true };
  });
  const prompt = promptFor(input.item, input.chosen, input.fromSwatch, input.state, words);
  if (prompt.length > GARMENT_PROMPT_MAX) {
    throw new GarmentPointsRefused('points_too_long', `Your points make the prompt ${(prompt.length - GARMENT_PROMPT_MAX).toLocaleString('en-IN')} characters longer than the ${GARMENT_PROMPT_MAX.toLocaleString('en-IN')} kept with a picture. Shorten a point.`);
  }
  return { prompt, points: shown, changed: shown.filter((p) => p.changed).map((p) => p.key) };
}
